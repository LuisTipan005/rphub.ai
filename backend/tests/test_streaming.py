"""Envío de mensajes y swipe por SSE (punto 6: sin conexiones retenidas durante el stream)."""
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


def test_client_disconnect_does_not_leave_variant_pending(alice, make_chat, session):
    chat_id = make_chat(alice)
    job = message_service.prepare_send_message(session, alice.id, chat_id, MessageCreate(content="hola"))

    stream = message_service.stream_generation(job)
    next(stream)  # user_msg
    next(stream)  # primer chunk
    stream.close()  # el cliente cierra la conexión

    saved = _variant(session, job.variant_id)
    assert saved.status.value == "failed"
    assert saved.content == "Hola "
