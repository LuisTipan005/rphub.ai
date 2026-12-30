"""Exercise summary coverage and the real generation context with a deterministic summarizer."""

import re

from app.models.chat import Chat
from app.models.message import Message, RoleEnum
from app.models.message_variant import MessageVariant
from app.schemas.message_schema import MessageCreate
from app.services import message_service
from app.services.llm_client import Completion, TokenUsage
from sqlmodel import select


summarize = message_service._summarize_chat_if_needed
FACT_POSITIONS = (4, 18, 36, 52, 60, 64, 70, 78, 84, 94, 106, 118)


def add_messages(session, chat_id, start, stop):
    for position in range(start, stop):
        message = Message(
            chat_id=chat_id, position=position,
            role=RoleEnum.user if position % 2 == 0 else RoleEnum.assistant,
        )
        session.add(message)
        session.add(MessageVariant(message_id=message.id, content=f"FACT-{position:03}" if position in FACT_POSITIONS else "Filler."))
    session.commit()


def test_generation_context_covers_all_facts_at_60_turns(alice, make_chat, session, monkeypatch):
    chat_id = make_chat(alice)
    calls = []

    def summarize_facts(**kwargs):
        source = kwargs["messages"][0]["content"]
        calls.append(source)
        return Completion(" ".join(re.findall(r"FACT-\d+", source)), "stop")

    monkeypatch.setattr(message_service, "generate_character_response", summarize_facts)
    add_messages(session, chat_id, 0, 70)
    summarize(chat_id)
    add_messages(session, chat_id, 70, 110)
    summarize(chat_id)
    add_messages(session, chat_id, 110, 120)
    summarize(chat_id)

    session.expire_all()
    assert session.get(Chat, chat_id).summary_next_position == 80
    assert len(calls) == 2
    assert "FACT-004" in calls[1].split("New transcript:")[0]
    job = message_service.prepare_send_message(session, alice.id, chat_id, MessageCreate(content="What do you remember?"))
    combined = job.system_prompt + "\n" + "\n".join(item["content"] for item in job.history)
    recovered = sum(f"FACT-{position:03}" in combined for position in FACT_POSITIONS)
    # Previous summary stopped at position 58. Its raw window began at 91 for the next request.
    previous_coverage = sum(position < 59 or position >= 91 for position in FACT_POSITIONS)
    print(f"Context coverage after 60 turns: {previous_coverage}/12 before, {recovered}/12 after")
    assert previous_coverage == 7
    assert recovered == len(FACT_POSITIONS)
    assert "FACT-084" in [item["content"] for item in job.history]
    assert "FACT-078" not in [item["content"] for item in job.history]


def test_legacy_summary_without_coverage_preserves_raw_history(alice, make_chat, session):
    chat_id = make_chat(alice)
    add_messages(session, chat_id, 0, 64)
    legacy = session.get(Chat, chat_id)
    legacy.context_summary = "LEGACY-UNTRACKED"
    session.add(legacy)
    session.commit()
    job = message_service.prepare_send_message(session, alice.id, chat_id, MessageCreate(content="Continue."))
    assert "LEGACY-UNTRACKED" not in job.system_prompt
    assert [entry["content"] for entry in job.history[:6]][4] == "FACT-004"


def test_edit_invalidates_summary_and_blocks_a_stale_background_write(alice, make_chat, session, monkeypatch):
    chat_id = make_chat(alice)
    add_messages(session, chat_id, 0, 70)
    monkeypatch.setattr(message_service, "generate_character_response", lambda **kwargs: Completion("First summary", "stop"))
    summarize(chat_id)
    add_messages(session, chat_id, 70, 110)
    old_message = session.exec(select(Message).where(Message.chat_id == chat_id, Message.position == 4)).one()

    def edit_during_summary(**kwargs):
        response = alice.client.patch(f"/api/chats/{chat_id}/messages/{old_message.id}", json={"content": "Corrected fact."})
        assert response.status_code == 200
        return Completion("STALE-RESULT", "stop")

    monkeypatch.setattr(message_service, "generate_character_response", edit_during_summary)
    summarize(chat_id)
    session.expire_all()
    chat = session.get(Chat, chat_id)
    assert chat.context_summary is None
    assert chat.summary_next_position is None
    assert any(item["content"] == "Corrected fact." for item in message_service.build_message_history(
        session, chat_id, keep_unsummarized=True,
    ))


def test_failed_summary_keeps_messages_since_last_success(alice, make_chat, session, monkeypatch):
    chat_id = make_chat(alice)
    add_messages(session, chat_id, 0, 70)
    monkeypatch.setattr(message_service, "generate_character_response", lambda **kwargs: Completion("FACT-004", "stop"))
    summarize(chat_id)
    add_messages(session, chat_id, 70, 120)

    def provider_unavailable(**kwargs):
        raise RuntimeError("Synthetic provider failure")

    monkeypatch.setattr(message_service, "generate_character_response", provider_unavailable)
    summarize(chat_id)
    session.expire_all()
    assert session.get(Chat, chat_id).summary_next_position == 40

    job = message_service.prepare_send_message(session, alice.id, chat_id, MessageCreate(content="Continue."))
    assert "FACT-004" in job.system_prompt
    assert "FACT-060" in [entry["content"] for entry in job.history]


def test_long_chat_respects_both_budgets_and_retries_truncated_summary(alice, make_chat, session, monkeypatch):
    from types import SimpleNamespace as Data
    from app.core.llm_budget import prompt_cost
    from app.services import llm_client
    from tests.conftest import _save

    chat_id = make_chat(alice)
    rows = []
    for position in range(650):
        message = Message(chat_id=chat_id, position=position, role=RoleEnum.user if position % 2 == 0 else RoleEnum.assistant)
        content = f"HITO-{position:03} " + "Los viajeros consultan el cuaderno y los mapas del río. " * 12
        rows.extend((message, MessageVariant(message_id=message.id, content=content)))
    _save(*rows)
    chat = session.get(Chat, chat_id)
    chat.context_summary = "Resumen previo."
    chat.summary_next_position = 2
    session.add(chat)
    session.commit()
    session.close()

    seen = []
    finish_reasons = iter(("length", "stop"))
    provider_usage = Data(prompt_tokens=90, completion_tokens=10, total_tokens=100)

    def provider(**kwargs):
        prompt, *messages = kwargs["messages"]
        size = prompt_cost(prompt["content"], messages)
        seen.append((size, kwargs))
        if kwargs.get("stream"):
            return iter_stream()
        finish = next(finish_reasons)
        usage = Data(**vars(provider_usage), cost=0.000125 if finish == "length" else None)
        return Data(
            choices=[Data(message=Data(content="Resumen nuevo."), finish_reason=finish)],
            usage=usage, model=kwargs["model"], id=f"gen-summary-{finish}",
        )

    def iter_stream():
        yield Data(choices=[Data(delta=Data(content="Respuesta guardada."))], usage=None,
                   model="meta-llama/llama-3.3-70b-instruct", id="gen-chat")
        yield Data(choices=[], usage=Data(**vars(provider_usage), cost=0))

    monkeypatch.setattr(llm_client.client.chat.completions, "create", provider)
    monkeypatch.setattr(message_service, "generate_character_response_stream", llm_client.generate_character_response_stream)
    monkeypatch.setattr(message_service, "CHAT_INPUT_TOKEN_BUDGET", 8000)
    monkeypatch.setattr(message_service, "SUMMARY_INPUT_TOKEN_BUDGET", 12000)

    summarize(chat_id)
    chat = session.get(Chat, chat_id)
    assert chat.context_summary == "Resumen previo."
    assert chat.summary_next_position == 2
    session.close()

    summarize(chat_id)
    chat = session.get(Chat, chat_id)
    assert chat.context_summary == "Resumen nuevo."
    first_size, first_request = seen[0]
    assert first_request["messages"] == seen[1][1]["messages"]
    transcript = first_request["messages"][1]["content"]
    covered = [int(position) for position in re.findall(r"HITO-(\d+)", transcript)]
    assert 2 == min(covered) < max(covered) < 81
    assert chat.summary_next_position == max(covered) + 1
    session.close()

    response = alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "Volvamos al río."})
    assert response.is_success and "Respuesta guardada." in response.text
    chat_size, chat_request = seen[2]
    history = chat_request["messages"][1:]
    assert 0 < len(history) < 31
    assert history[-1]["content"] == "Volvamos al río."
    assert "HITO-649" in history[-2]["content"]
    assert first_size <= 12000 and chat_size <= 8000
    assert first_request["max_tokens"] == 600 and chat_request["max_tokens"] == 700
    print(f"650 messages: summary={first_size}/12000, chat={chat_size}/8000, history={len(history)}, covered={max(covered) + 1}")

    rejected = alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "á" * 7000})
    assert rejected.status_code == 422
    assert rejected.json()["error"]["code"] == "MESSAGE_TOO_LONG"
    assert len(seen) == 3

    usage = alice.client.get("/api/users/me/usage").json()
    assert usage["total_tokens_used"] == 300
    assert usage["by_kind"] == [
        {"kind": "chat", "calls": 1, "input_tokens": 90, "output_tokens": 10, "total_tokens": 100},
        {"kind": "summary", "calls": 2, "input_tokens": 180, "output_tokens": 20, "total_tokens": 200},
    ]
    chat_billing, summary_billing = usage["billing"]
    assert chat_billing["model"] == "meta-llama/llama-3.3-70b-instruct"
    assert chat_billing["calls"] == chat_billing["priced_calls"] == 1
    assert float(chat_billing["cost_usd"]) == 0
    assert summary_billing["model"] == "deepseek/deepseek-chat"
    assert (summary_billing["calls"], summary_billing["priced_calls"]) == (2, 1)
    assert float(summary_billing["cost_usd"]) == 0.000125


def test_long_individual_message_is_covered_only_after_all_segments(alice, make_chat, session, monkeypatch):
    from app.core.llm_budget import prompt_cost

    chat_id = make_chat(alice)
    add_messages(session, chat_id, 0, 70)
    first = session.exec(select(Message).where(Message.chat_id == chat_id, Message.position == 0)).one()
    first.variants[0].content = "Comienzo. " + "Una línea extensa del diario. " * 180 + " Último dato."
    session.commit()
    session.close()

    seen = []
    reasons = iter(("stop", "length"))
    def fake(**kwargs):
        seen.append(kwargs)
        return Completion("Resumen parcial.", next(reasons), TokenUsage(700, 100, 800))

    monkeypatch.setattr(message_service, "SUMMARY_INPUT_TOKEN_BUDGET", 4096)
    monkeypatch.setattr(message_service, "generate_character_response", fake)
    summarize(chat_id)
    assert session.get(Chat, chat_id).summary_next_position is None
    session.close()

    reasons = iter(("stop", "stop"))
    summarize(chat_id)
    assert session.get(Chat, chat_id).summary_next_position == 1
    assert "Último dato." in seen[-1]["messages"][0]["content"]
    assert all(prompt_cost(item["system_prompt"], item["messages"]) <= 4096 for item in seen)
