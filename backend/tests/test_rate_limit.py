"""Límites de peticiones: login/registro por IP y endpoints del LLM por usuario."""
import time

from fastapi.testclient import TestClient

from app.core import rate_limit
from app.main import app
from tests.conftest import PASSWORD
from tests.helpers import error_code


# --- Login y registro (por IP) ----------------------------------------

def test_login_is_limited_after_5_attempts_per_minute(alice):
    rate_limit.login_per_ip.reset()  # el fixture alice ya inició sesión una vez
    client = TestClient(app)
    for _ in range(5):
        assert client.post("/api/auth/login", json={"email": alice.email, "password": "mala"}).status_code == 401

    resp = client.post("/api/auth/login", json={"email": alice.email, "password": PASSWORD})
    assert resp.status_code == 429 and error_code(resp) == "RATE_LIMITED"
    assert 1 <= int(resp.headers["Retry-After"]) <= 60
    # Ni siquiera con la contraseña correcta: no se puede seguir probando


def test_login_limit_frees_up_after_the_window(alice, monkeypatch):
    rate_limit.login_per_ip.reset()
    client = TestClient(app)
    for _ in range(5):
        client.post("/api/auth/login", json={"email": alice.email, "password": "mala"})
    assert client.post("/api/auth/login", json={"email": alice.email, "password": PASSWORD}).status_code == 429

    real_monotonic = time.monotonic
    monkeypatch.setattr(rate_limit.time, "monotonic", lambda: real_monotonic() + 61)
    assert client.post("/api/auth/login", json={"email": alice.email, "password": PASSWORD}).status_code == 200


def test_register_is_limited_per_ip():
    client = TestClient(app)
    for i in range(5):
        resp = client.post("/api/auth/register", json={"email": f"u{i}@test.com", "username": f"u{i}", "password": PASSWORD})
        assert resp.status_code == 200
    resp = client.post("/api/auth/register", json={"email": "u9@test.com", "username": "u9", "password": PASSWORD})
    assert resp.status_code == 429


def test_rejected_attempts_are_not_counted_twice():
    """Un intento rechazado por el límite no debe alargar el bloqueo."""
    client = TestClient(app)
    for _ in range(5):
        client.post("/api/auth/login", json={"email": "x@test.com", "password": "mala"})
    for _ in range(10):
        client.post("/api/auth/login", json={"email": "x@test.com", "password": "mala"})
    assert len(rate_limit.login_per_ip._hits["testclient"]) == 5


# --- LLM (por usuario) ------------------------------------------------

def test_llm_messages_are_limited_per_user(alice, make_chat, monkeypatch):
    monkeypatch.setattr(rate_limit.llm_per_user_minute, "limit", 2)
    chat_id = make_chat(alice)
    for _ in range(2):
        assert alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"}).status_code == 200

    resp = alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"})
    assert resp.status_code == 429 and error_code(resp) == "RATE_LIMITED"
    assert "Retry-After" in resp.headers


def test_llm_limit_is_independent_per_user(alice, bob, make_chat, monkeypatch):
    monkeypatch.setattr(rate_limit.llm_per_user_minute, "limit", 1)
    alice_chat, bob_chat = make_chat(alice), make_chat(bob)
    assert alice.client.post(f"/api/chats/{alice_chat}/messages", json={"content": "hola"}).status_code == 200
    assert alice.client.post(f"/api/chats/{alice_chat}/messages", json={"content": "hola"}).status_code == 429
    assert bob.client.post(f"/api/chats/{bob_chat}/messages", json={"content": "hola"}).status_code == 200


def test_swipe_shares_the_llm_budget(alice, make_chat, monkeypatch):
    monkeypatch.setattr(rate_limit.llm_per_user_minute, "limit", 1)
    chat_id = make_chat(alice)
    resp = alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"})
    message_id = [line for line in resp.text.splitlines() if '"assistant_msg"' in line][0].split('"id": "')[1].split('"')[0]
    assert alice.client.post(f"/api/chats/{chat_id}/messages/{message_id}/swipe").status_code == 429


def test_daily_llm_limit(alice, make_chat, monkeypatch):
    monkeypatch.setattr(rate_limit.llm_per_user_day, "limit", 1)
    chat_id = make_chat(alice)
    assert alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"}).status_code == 200
    assert alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"}).status_code == 429


def test_rate_limit_can_be_disabled(alice, make_chat, monkeypatch):
    monkeypatch.setattr(rate_limit, "RATE_LIMIT_ENABLED", False)
    monkeypatch.setattr(rate_limit.llm_per_user_minute, "limit", 1)
    chat_id = make_chat(alice)
    for _ in range(3):
        assert alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"}).status_code == 200


def test_unauthenticated_llm_request_is_401_not_429(make_chat, alice):
    chat_id = make_chat(alice)
    resp = TestClient(app).post(f"/api/chats/{chat_id}/messages", json={"content": "hola"})
    assert resp.status_code in (401, 403)


def test_post_generation_and_comments_share_the_llm_budget(alice, make_chat, monkeypatch):
    """Generar posts y comentar (el personaje responde con el LLM) también gastan del límite."""
    import uuid
    monkeypatch.setattr(rate_limit.llm_per_user_minute, "limit", 1)
    chat_id = make_chat(alice)
    assert alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"}).status_code == 200

    resp = alice.client.post(f"/api/characters/{uuid.uuid4()}/posts", json={"chat_id": str(chat_id)})
    assert resp.status_code == 429
    resp = alice.client.post(f"/api/posts/{uuid.uuid4()}/comments",
                             json={"content": "hola", "persona_id": str(uuid.uuid4()), "chat_id": str(chat_id)})
    assert resp.status_code == 429
