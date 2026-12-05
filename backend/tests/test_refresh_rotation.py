"""Refresh tokens: solo se guarda su hash y cambian en cada uso (rotación con detección de reutilización)."""
import hashlib
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.db.postgres import engine
from app.main import app
from app.models.session import UserSession
from app.repositories import session_repository
from app.services import auth_service
from tests.helpers import error_code


def _sha256(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _sessions_of(user) -> list[UserSession]:
    with Session(engine) as s:
        return list(s.exec(select(UserSession).where(UserSession.user_id == user.id)).all())


def _client_with_cookie(token: str) -> TestClient:
    client = TestClient(app)
    client.cookies.set("refresh_token", token)
    return client


def _age_last_rotation(user, seconds: int) -> None:
    """Simula que la última rotación ocurrió hace `seconds` segundos."""
    with Session(engine) as s:
        for us in s.exec(select(UserSession).where(UserSession.user_id == user.id)).all():
            # Un instante con zona: la columna lo guarda como tal
            us.rotated_at = datetime.now(timezone.utc) - timedelta(seconds=seconds)
            s.add(us)
        s.commit()


# --- Hash en la base de datos ---------------------------------------------------------

def test_database_stores_only_the_hash_of_the_refresh_token(alice):
    token = alice.client.cookies.get("refresh_token")
    [user_session] = _sessions_of(alice)

    assert user_session.refresh_token_hash == _sha256(token)
    assert token not in user_session.refresh_token_hash


def test_a_leaked_hash_cannot_be_used_as_a_cookie(alice):
    [user_session] = _sessions_of(alice)
    stolen = _client_with_cookie(user_session.refresh_token_hash)
    assert stolen.post("/api/auth/refresh").status_code == 401


# --- Rotación ------------------------------------------------------------------------

def test_refresh_rotates_the_cookie(alice):
    old = alice.client.cookies.get("refresh_token")

    resp = alice.client.post("/api/auth/refresh")
    assert resp.status_code == 200
    new = alice.client.cookies.get("refresh_token")

    assert new and new != old
    [user_session] = _sessions_of(alice)
    assert user_session.refresh_token_hash == _sha256(new)
    assert user_session.previous_refresh_token_hash == _sha256(old)

    # El token nuevo sigue funcionando para el siguiente refresh
    assert alice.client.post("/api/auth/refresh").status_code == 200


def test_rotated_cookie_expires_with_the_session_not_later(alice):
    resp = alice.client.post("/api/auth/refresh")
    set_cookie = resp.headers["set-cookie"].lower()
    assert "httponly" in set_cookie
    max_age = int(set_cookie.split("max-age=")[1].split(";")[0])
    assert 0 < max_age <= auth_service.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 3600


def test_concurrent_refresh_within_grace_period_is_not_treated_as_theft(alice):
    """Dos pestañas refrescan a la vez con el mismo token: la segunda llega ya rotado."""
    old = alice.client.cookies.get("refresh_token")
    assert alice.client.post("/api/auth/refresh").status_code == 200  # primera pestaña: rota

    second_tab = _client_with_cookie(old)
    resp = second_tab.post("/api/auth/refresh")

    assert resp.status_code == 200
    assert "set-cookie" not in resp.headers  # no se emite otro token: el navegador ya tiene el nuevo
    me = second_tab.get("/api/users/me", headers={"Authorization": f"Bearer {resp.json()['access_token']}"})
    assert me.status_code == 200
    assert not _sessions_of(alice)[0].is_revoked


def test_reusing_a_rotated_token_after_grace_period_revokes_the_session(alice):
    stolen = alice.client.cookies.get("refresh_token")
    assert alice.client.post("/api/auth/refresh").status_code == 200  # el dueño rota
    _age_last_rotation(alice, auth_service.REFRESH_REUSE_GRACE_SECONDS + 5)

    resp = _client_with_cookie(stolen).post("/api/auth/refresh")  # el ladrón usa el token viejo
    assert resp.status_code == 401

    [user_session] = _sessions_of(alice)
    assert user_session.is_revoked
    # Se corta la sesión entera: tampoco vale el token nuevo ni el access token del dueño
    assert alice.client.post("/api/auth/refresh").status_code == 401
    me = alice.client.get("/api/users/me")
    assert me.status_code == 401
    assert error_code(me) == "SESSION_REVOKED"


def test_reuse_detection_only_affects_that_session(alice, login_again):
    other_device = login_again(alice)
    stolen = alice.client.cookies.get("refresh_token")
    alice.client.post("/api/auth/refresh")
    _age_last_rotation(alice, auth_service.REFRESH_REUSE_GRACE_SECONDS + 5)

    assert _client_with_cookie(stolen).post("/api/auth/refresh").status_code == 401

    assert other_device.post("/api/auth/refresh").status_code == 200
    other_device.close()


def test_revoked_session_cannot_refresh_even_with_previous_token(alice):
    old = alice.client.cookies.get("refresh_token")
    alice.client.post("/api/auth/refresh")
    alice.client.post("/api/auth/logout")

    assert _client_with_cookie(old).post("/api/auth/refresh").status_code == 401


def test_logout_after_rotation_revokes_the_session(alice):
    alice.client.post("/api/auth/refresh")
    assert alice.client.post("/api/auth/logout").status_code == 200
    assert _sessions_of(alice)[0].is_revoked


def test_optional_refresh_with_rotated_and_expired_grace_token_returns_204(alice):
    old = alice.client.cookies.get("refresh_token")
    alice.client.post("/api/auth/refresh")
    _age_last_rotation(alice, auth_service.REFRESH_REUSE_GRACE_SECONDS + 5)

    resp = _client_with_cookie(old).post("/api/auth/refresh", params={"optional": True})
    assert resp.status_code == 204


# --- Carrera entre dos rotaciones simultáneas -------------------------------------------

def test_conditional_rotation_never_overwrites_a_newer_token(alice):
    [user_session] = _sessions_of(alice)
    original = user_session.refresh_token_hash
    now = datetime.now(timezone.utc)

    with Session(engine) as s:
        assert session_repository.rotate_refresh_token(s, user_session.id, original, "hash-A", now)
        # La segunda petición llegó con el mismo token original: pierde y no pisa "hash-A"
        assert not session_repository.rotate_refresh_token(s, user_session.id, original, "hash-B", now)

    [user_session] = _sessions_of(alice)
    assert user_session.refresh_token_hash == "hash-A"
    assert user_session.previous_refresh_token_hash == original


def test_losing_a_rotation_race_still_returns_an_access_token(alice, monkeypatch):
    monkeypatch.setattr(session_repository, "rotate_refresh_token", lambda *args, **kwargs: False)

    resp = alice.client.post("/api/auth/refresh")

    assert resp.status_code == 200
    assert "set-cookie" not in resp.headers
    assert not _sessions_of(alice)[0].is_revoked


def test_refresh_cannot_switch_the_tab_to_another_account(alice, bob):
    bob_cookie = bob.client.cookies.get("refresh_token")
    before = _sessions_of(bob)[0].refresh_token_hash
    with _client_with_cookie(bob_cookie) as tab:
        result = tab.post("/api/auth/refresh", params={"optional": True, "expected_user_id": str(alice.id)})
        assert result.status_code == 409
        assert error_code(result) == "SESSION_ACCOUNT_CHANGED"
        assert "set-cookie" not in result.headers
        assert _sessions_of(bob)[0].refresh_token_hash == before

        result = tab.post("/api/auth/logout", params={"expected_user_id": str(alice.id)})
        assert result.status_code == 200 and "set-cookie" not in result.headers
        assert not _sessions_of(bob)[0].is_revoked

        result = tab.post("/api/auth/refresh", params={"expected_user_id": str(bob.id)})
        assert result.status_code == 200
