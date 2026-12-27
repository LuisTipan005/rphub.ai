"""Envío de mensajes y swipe por SSE (punto 6: sin conexiones retenidas durante el stream)."""
from datetime import datetime, timedelta, timezone
from threading import Event
import uuid

from sqlmodel import select

from app.models.message_variant import MessageVariant
from app.models.user import User
from app.schemas.message_schema import MessageCreate
from app.services import message_service
from tests.helpers import error_code, sse_events


def _variant(session, variant_id) -> MessageVariant:
    session.expire_all()
    return session.get(MessageVariant, uuid.UUID(str(variant_id)))


def test_send_message_streams_and_saves(alice, make_chat, session):
    chat_id = make_chat(alice)
    resp = alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"})

    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/event-stream")
    events = sse_events(resp)
    assert [e["type"] for e in events] == ["user_msg", "chunk", "chunk", "assistant_msg"]
    assert events[0]["message"]["variants"][0]["content"] == "hola"

    final = events[-1]["message"]["variants"][0]
    assert final["content"] == "Hola mundo" and final["status"] == "completed"
    saved = _variant(session, final["id"])
    assert saved.content == "Hola mundo" and saved.status.value == "completed"


def test_send_message_adds_used_tokens(alice, make_chat, session):
    chat_id = make_chat(alice)
    alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"})
    session.expire_all()
    assert session.get(User, alice.id).total_tokens_used == 42


def test_no_db_connection_is_held_while_llm_streams(alice, make_chat, fake_llm):
    chat_id = make_chat(alice)
    events = sse_events(alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"}))
    alice.client.post(f"/api/chats/{chat_id}/messages/{events[-1]['message']['id']}/swipe")

    assert fake_llm.db_connections_during_stream == [0, 0]


def test_history_is_sent_to_llm(alice, make_chat, fake_llm, monkeypatch):
    seen_histories = []
    original = fake_llm.stream

    def recording_stream(model, system_prompt, history, temperature):
        seen_histories.append(history)
        return original(model, system_prompt, history, temperature)

    monkeypatch.setattr(message_service, "generate_character_response_stream", recording_stream)
    chat_id = make_chat(alice)
    alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "primero"})
    alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "segundo"})

    assert [m["content"] for m in seen_histories[-1]] == ["primero", "Hola mundo", "segundo"]


def test_llm_error_marks_variant_failed_and_keeps_partial_text(alice, make_chat, session, fake_llm):
    fake_llm.fail_after_first_chunk = True
    chat_id = make_chat(alice)
    events = sse_events(alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"}))

    assert [e["type"] for e in events] == ["user_msg", "chunk", "error", "assistant_msg"]
    final = events[-1]["message"]["variants"][0]
    assert final["status"] == "failed" and final["content"] == "Hola "
    assert _variant(session, final["id"]).status.value == "failed"


def test_provider_error_details_are_not_sent_to_the_browser(alice, make_chat, fake_llm, monkeypatch):
    """El texto interno del proveedor (status, claves, URLs...) solo va al log."""
    from app.core.exceptions import LLMProviderException

    def failing_stream(*args, **kwargs):
        try:
            raise Exception("Error code: 503 - {'error': 'upstream overloaded', 'key': 'sk-or-v1-secreto'}")
        except Exception as e:
            raise LLMProviderException() from e
        yield  # pragma: no cover  (lo convierte en generador)

    monkeypatch.setattr(message_service, "generate_character_response_stream", failing_stream)
    chat_id = make_chat(alice)
    resp = alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"})

    # Se busca "Error code: 503" y no solo "503": un UUID aleatorio de la respuesta puede contenerlo.
    assert "Error code: 503" not in resp.text and "sk-or" not in resp.text and "overloaded" not in resp.text
    error = next(e for e in sse_events(resp) if e["type"] == "error")
    assert error["content"] == "Error del proveedor de IA."


def test_unexpected_errors_get_a_generic_message(alice, make_chat, fake_llm):
    fake_llm.fail_after_first_chunk = True  # lanza Exception("API Error: 503 overloaded")
    chat_id = make_chat(alice)
    resp = alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"})
    error = next(e for e in sse_events(resp) if e["type"] == "error")
    assert error["content"] == message_service.GENERIC_LLM_ERROR
    assert "API Error: 503" not in resp.text and "overloaded" not in resp.text


def test_swipe_creates_new_active_variant(alice, make_chat, session):
    chat_id = make_chat(alice)
    first = sse_events(alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"}))[-1]["message"]
    resp = alice.client.post(f"/api/chats/{chat_id}/messages/{first['id']}/swipe")

    events = sse_events(resp)
    assert [e["type"] for e in events] == ["chunk", "chunk", "assistant_msg"]
    assert events[-1]["message"]["variants"][0]["swipe_index"] == 1

    variants = session.exec(
        select(MessageVariant).where(MessageVariant.message_id == uuid.UUID(first["id"])).order_by(MessageVariant.swipe_index)
    ).all()
    assert [v.is_active for v in variants] == [False, True]
    usage = alice.client.get("/api/users/me/usage").json()
    assert usage["total_tokens_used"] == 84
    assert [(item["kind"], item["total_tokens"]) for item in usage["by_kind"]] == [("chat", 42), ("swipe", 42)]


def test_swipe_on_user_message_is_rejected(alice, make_chat):
    chat_id = make_chat(alice)
    user_msg = sse_events(alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"}))[0]["message"]
    resp = alice.client.post(f"/api/chats/{chat_id}/messages/{user_msg['id']}/swipe")
    assert resp.status_code == 400 and error_code(resp) == "INVALID_ROLE"


def test_validation_errors_are_plain_http_errors_not_broken_streams(alice, bob, make_chat):
    """Antes, un chat ajeno devolvía 200 y cortaba el stream; ahora es un 404 normal."""
    chat_id = make_chat(alice)
    resp = bob.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"})
    assert resp.status_code == 404 and error_code(resp) == "CHAT_NOT_FOUND"

    resp = alice.client.post(f"/api/chats/{chat_id}/messages/{uuid.uuid4()}/swipe")
    assert resp.status_code == 404 and error_code(resp) == "MESSAGE_NOT_FOUND"


def test_failed_validation_does_not_leave_orphan_user_message(alice, bob, make_chat):
    chat_id = make_chat(alice)
    bob.client.post(f"/api/chats/{chat_id}/messages", json={"content": "intruso"})
    assert alice.client.get(f"/api/chats/{chat_id}/messages").json() == []


def test_disconnect_keeps_generating_and_holds_per_user_and_global_slots(alice, bob, make_chat, session, monkeypatch):
    release = Event()
    done = Event()
    original_run = message_service._run_generation

    def gated_stream(*args):
        yield "Hola ", None
        assert release.wait(5)
        yield "mundo", None

    def tracked_run(*args):
        try:
            original_run(*args)
        finally:
            done.set()

    monkeypatch.setattr(message_service, "generate_character_response_stream", gated_stream)
    monkeypatch.setattr(message_service, "_run_generation", tracked_run)
    monkeypatch.setattr(message_service, "CHAT_MAX_ACTIVE_GENERATIONS", 1)
    first_chat, second_chat, other_user_chat = make_chat(alice), make_chat(alice), make_chat(bob)
    job = message_service.prepare_send_message(session, alice.id, first_chat, MessageCreate(content="hola"))
    session.close()
    stream = message_service.stream_generation(job)
    try:
        next(stream)  # user_msg
        next(stream)  # first checkpoint
        stream.close()

        saved = _variant(session, job.variant_id)
        assert saved.status.value == "pending"
        assert saved.content == "Hola "
        session.close()

        same_user = alice.client.post(f"/api/chats/{second_chat}/messages", json={"content": "otro"})
        assert same_user.status_code == 409 and error_code(same_user) == "GENERATION_IN_PROGRESS"
        different_user = bob.client.post(f"/api/chats/{other_user_chat}/messages", json={"content": "otro"})
        assert different_user.status_code == 503 and error_code(different_user) == "GENERATION_CAPACITY"
        assert alice.client.get(f"/api/chats/{second_chat}/messages").json() == []
        assert bob.client.get(f"/api/chats/{other_user_chat}/messages").json() == []
    finally:
        release.set()
        assert done.wait(5)

    saved = _variant(session, job.variant_id)
    assert saved.status.value == "completed"
    assert saved.content == "Hola mundo"
    session.close()
    assert bob.client.post(f"/api/chats/{other_user_chat}/messages", json={"content": "otro"}).status_code == 200


def test_checkpoint_saves_buffer_during_provider_pause(alice, make_chat, session, monkeypatch):
    release = Event()
    checkpointed = Event()
    original_update = message_service._update_generation

    def paused_stream(*args):
        yield "Hola ", None
        yield "mundo", None
        assert release.wait(5)
        yield "!", None

    def observe_update(variant_id, **values):
        saved = original_update(variant_id, **values)
        if saved and values.get("content") == "Hola mundo":
            checkpointed.set()
        return saved

    monkeypatch.setattr(message_service, "CHECKPOINT_INTERVAL", 0.01)
    monkeypatch.setattr(message_service, "_update_generation", observe_update)
    monkeypatch.setattr(message_service, "generate_character_response_stream", paused_stream)
    chat_id = make_chat(alice)
    job = message_service.prepare_send_message(session, alice.id, chat_id, MessageCreate(content="hola"))
    session.close()
    stream = message_service.stream_generation(job)
    try:
        next(stream)  # user_msg
        assert "Hola " in next(stream)
        assert "mundo" in next(stream)
        assert checkpointed.wait(5)
        saved = _variant(session, job.variant_id)
        assert saved.content == "Hola mundo"
        assert saved.status.value == "pending"
        session.close()
    finally:
        release.set()
        list(stream)

    assert _variant(session, job.variant_id).content == "Hola mundo!"


def test_shutdown_saves_buffer_before_next_checkpoint(alice, make_chat, session, monkeypatch):
    release = Event()

    def paused_stream(*args):
        yield "Hola ", None
        yield "mundo", None
        assert release.wait(5)
        yield " Este fragmento llega después del apagado", None

    monkeypatch.setattr(message_service, "CHECKPOINT_INTERVAL", 60)
    monkeypatch.setattr(message_service, "generate_character_response_stream", paused_stream)
    chat_id = make_chat(alice)
    job = message_service.prepare_send_message(session, alice.id, chat_id, MessageCreate(content="hola"))
    session.close()
    stream = message_service.stream_generation(job)
    try:
        next(stream)  # user_msg
        assert "Hola " in next(stream)
        assert "mundo" in next(stream)
        message_service.interrupt_active_generations()
    finally:
        release.set()
        assert list(stream) == []

    saved = _variant(session, job.variant_id)
    assert saved.status.value == "failed"
    assert saved.content == "Hola mundo"


def test_expired_generation_recovers_checkpoint_and_retries_same_message(alice, make_chat, session):
    chat_id = make_chat(alice)
    job = message_service.prepare_send_message(session, alice.id, chat_id, MessageCreate(content="hola"))
    saved = _variant(session, job.variant_id)
    saved.content = "Fragmento guardado"
    saved.generation_heartbeat_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    session.commit()
    session.close()

    messages = alice.client.get(f"/api/chats/{chat_id}/messages").json()
    assert len(messages) == 2
    failed = messages[1]["variants"][0]
    assert failed["status"] == "failed" and failed["content"] == "Fragmento guardado"

    retry = alice.client.post(f"/api/chats/{chat_id}/messages/{job.message_id}/swipe")
    assert retry.status_code == 200
    final = sse_events(retry)[-1]["message"]
    assert final["id"] == str(job.message_id)
    assert final["variants"][0]["status"] == "completed"

    messages = alice.client.get(f"/api/chats/{chat_id}/messages").json()
    assert len(messages) == 2
    assert messages[0]["variants"][0]["content"] == "hola"
    assert [variant["status"] for variant in messages[1]["variants"]] == ["failed", "completed"]


def test_variants_always_come_in_swipe_order_even_after_one_is_updated(alice, make_chat, session):
    chat_id = make_chat(alice)
    events = sse_events(alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"}))
    message_id = events[-1]["message"]["id"]
    for _ in range(2):
        assert alice.client.post(f"/api/chats/{chat_id}/messages/{message_id}/swipe").status_code == 200

    # Actualizar la primera variante la cambia de sitio en disco (en PostgreSQL pasa al final)
    first = session.exec(select(MessageVariant).where(
        MessageVariant.message_id == uuid.UUID(message_id), MessageVariant.swipe_index == 0)).one()
    first.content = "Editada"
    session.commit()

    for _ in range(3):
        reply = alice.client.get(f"/api/chats/{chat_id}/messages").json()[1]
        assert [variant["swipe_index"] for variant in reply["variants"]] == [0, 1, 2]
