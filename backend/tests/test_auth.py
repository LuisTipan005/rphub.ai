"""Registro, login, refresh, logout y revocación de sesiones."""
from fastapi.testclient import TestClient

from app.main import app
from tests.conftest import PASSWORD
from tests.helpers import error_code


# --- Registro y login -------------------------------------------------

def test_register_returns_user_without_password(make_user):
    client = TestClient(app)
    resp = client.post("/api/auth/register", json={"email": "nuevo@test.com", "username": "nuevo", "password": PASSWORD})
    assert resp.status_code == 200
    body = resp.json()
    assert body["email"] == "nuevo@test.com"
    assert "password" not in body and "password_hash" not in body


def test_register_rejects_duplicate_email_and_username(alice):
    client = TestClient(app)
    resp = client.post("/api/auth/register", json={"email": alice.email, "username": "otro", "password": PASSWORD})
    assert resp.status_code == 400 and error_code(resp) == "EMAIL_EXISTS"
    resp = client.post("/api/auth/register", json={"email": "otro@test.com", "username": "alice", "password": PASSWORD})
    assert resp.status_code == 400 and error_code(resp) == "USERNAME_EXISTS"


def test_login_sets_httponly_refresh_cookie(alice):
    client = TestClient(app)
    resp = client.post("/api/auth/login", json={"email": alice.email, "password": PASSWORD})
    assert resp.status_code == 200
    assert resp.json()["token_type"] == "bearer" and resp.json()["access_token"]
    set_cookie = resp.headers["set-cookie"].lower()
    assert "refresh_token=" in set_cookie
    assert "httponly" in set_cookie
    assert "samesite=lax" in set_cookie


def test_login_with_wrong_password_fails(alice):
    resp = TestClient(app).post("/api/auth/login", json={"email": alice.email, "password": "incorrecta"})
    assert resp.status_code == 401 and error_code(resp) == "INVALID_CREDENTIALS"


def test_login_with_unknown_email_gives_same_error(alice):
    """No debe revelar si el email existe."""
    resp = TestClient(app).post("/api/auth/login", json={"email": "nadie@test.com", "password": PASSWORD})
    assert resp.status_code == 401 and error_code(resp) == "INVALID_CREDENTIALS"


# --- Endpoints protegidos ---------------------------------------------

def test_protected_endpoint_requires_token():
    resp = TestClient(app).get("/api/users/me")
    assert resp.status_code in (401, 403)  # HTTPBearer sin cabecera; el frontend trata ambos igual


def test_protected_endpoint_rejects_invalid_token():
    resp = TestClient(app).get("/api/users/me", headers={"Authorization": "Bearer basura"})
    assert resp.status_code == 401 and error_code(resp) == "INVALID_TOKEN"


def test_protected_endpoint_accepts_valid_token(alice):
    resp = alice.client.get("/api/users/me")
    assert resp.status_code == 200 and resp.json()["email"] == alice.email


# --- Refresh ----------------------------------------------------------

def test_refresh_with_cookie_returns_working_token(alice):
    resp = alice.client.post("/api/auth/refresh")
    assert resp.status_code == 200
    new_token = resp.json()["access_token"]
    me = TestClient(app).get("/api/users/me", headers={"Authorization": f"Bearer {new_token}"})
    assert me.status_code == 200


def test_refresh_without_cookie_fails():
    resp = TestClient(app).post("/api/auth/refresh")
    assert resp.status_code == 401


def test_refresh_with_unknown_cookie_fails():
    client = TestClient(app)
    client.cookies.set("refresh_token", "no-existe")
    assert client.post("/api/auth/refresh").status_code == 401


# --- Logout y revocación (el access token deja de valer al instante) --

def test_logout_invalidates_refresh_and_access_token(alice):
    old_token = alice.access_token
    assert alice.client.post("/api/auth/logout").status_code == 200

    assert alice.client.post("/api/auth/refresh").status_code == 401  # la cookie se borró
    resp = TestClient(app).get("/api/users/me", headers={"Authorization": f"Bearer {old_token}"})
    assert resp.status_code == 401 and error_code(resp) == "SESSION_REVOKED"


def test_revoking_one_session_kills_only_that_session(alice, login_again):
    laptop = login_again(alice)
    sessions = alice.client.get("/api/auth/sessions").json()
    assert len(sessions) == 2

    # Desde el cliente original, revoca la sesión del "portátil"
    laptop_session = next(s for s in sessions if s["id"] != _current_session_id(alice))
    assert alice.client.delete(f"/api/auth/sessions/{laptop_session['id']}").status_code == 200

    assert laptop.get("/api/users/me").status_code == 401
    assert alice.client.get("/api/users/me").status_code == 200


def test_revoke_all_sessions(alice, login_again):
    laptop = login_again(alice)
    assert alice.client.delete("/api/auth/sessions").status_code == 200
    assert laptop.get("/api/users/me").status_code == 401
    assert alice.client.get("/api/users/me").status_code == 401


def test_cannot_revoke_another_users_session(alice, bob):
    bob_session_id = bob.client.get("/api/auth/sessions").json()[0]["id"]
    resp = alice.client.delete(f"/api/auth/sessions/{bob_session_id}")
    assert resp.status_code == 404
    assert bob.client.get("/api/users/me").status_code == 200


def test_change_password_keeps_current_session_and_revokes_others(alice, login_again):
    laptop = login_again(alice)
    resp = alice.client.patch("/api/auth/change-password",
                              json={"current_password": PASSWORD, "new_password": "nueva-clave-456"})
    assert resp.status_code == 200

    assert alice.client.get("/api/users/me").status_code == 200
    assert laptop.get("/api/users/me").status_code == 401

    client = TestClient(app)
    assert client.post("/api/auth/login", json={"email": alice.email, "password": PASSWORD}).status_code == 401
    assert client.post("/api/auth/login", json={"email": alice.email, "password": "nueva-clave-456"}).status_code == 200


def test_change_password_requires_current_password(alice):
    resp = alice.client.patch("/api/auth/change-password",
                              json={"current_password": "incorrecta", "new_password": "x"})
    assert resp.status_code == 400 and error_code(resp) == "INVALID_PASSWORD"


def _current_session_id(user) -> str:
    from app.core.security import decode_access_token
    return str(decode_access_token(user.access_token)["session_id"])
