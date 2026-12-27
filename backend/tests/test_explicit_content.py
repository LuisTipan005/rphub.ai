"""«Preferencia de contenido explícito»: desactivada, el prompt añade un límite de contenido;
activada, RPHub.ai no añade ninguna restricción. Se aplica a chats, misiones, posts y comentarios."""
import pytest
from sqlmodel import Session, select

from app.db.postgres import engine
from app.models.chat import Chat
from app.models.persona import Persona
from app.models.character import Character
from app.models.post import Post
from app.services import post_service
from app.services.prompt_builder import CONTENT_LIMIT_RULE, build_system_prompt
from tests.conftest import _save

MARK = "do not write sexually explicit content"


def _set_explicit(user, enabled: bool):
    resp = user.client.patch("/api/users/me/settings", json={"nsfw_enabled": enabled})
    assert resp.status_code == 200, resp.text


def _send(user, chat_id):
    assert user.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"}).status_code == 200


# --- Prompt -----------------------------------------------------------------------------------

def test_el_prompt_pone_el_limite_solo_si_no_se_permite_el_contenido_explicito():
    character = Character(user_id="00000000-0000-0000-0000-000000000001", name="Farera", personality="Valiente.")
    restricted = build_system_prompt(character, allow_explicit=False)
    open_prompt = build_system_prompt(character, allow_explicit=True)

    assert CONTENT_LIMIT_RULE in restricted and MARK in restricted
    assert "sexually" not in open_prompt and "gore" not in open_prompt
    # El límite va con las reglas finales, donde el modelo más obedece
    assert restricted.index(MARK) > restricted.index("## Rules")


def test_por_defecto_hay_limite():
    character = Character(user_id="00000000-0000-0000-0000-000000000001", name="Farera")
    assert MARK in build_system_prompt(character)


# --- Chats --------------------------------------------------------------------------------------

def test_un_usuario_nuevo_tiene_el_limite_en_sus_chats(alice, make_chat, fake_llm):
    _send(alice, make_chat(alice))
    assert MARK in fake_llm.system_prompts[-1]


def test_con_la_preferencia_activada_el_chat_no_lleva_limite(alice, make_chat, fake_llm):
    _set_explicit(alice, True)
    _send(alice, make_chat(alice))
    assert MARK not in fake_llm.system_prompts[-1]


def test_el_cambio_se_aplica_al_siguiente_mensaje_del_mismo_chat(alice, make_chat, fake_llm):
    chat_id = make_chat(alice)
    _set_explicit(alice, True)
    _send(alice, chat_id)
    _set_explicit(alice, False)
    _send(alice, chat_id)

    assert [MARK in p for p in fake_llm.system_prompts] == [False, True]


def test_la_preferencia_es_de_cada_usuario(alice, bob, make_chat, fake_llm):
    _set_explicit(alice, True)
    _send(bob, make_chat(bob))
    assert MARK in fake_llm.system_prompts[-1]


@pytest.mark.parametrize("allowed, expect_limit", [(False, True), (True, False)])
def test_las_misiones_tambien_la_respetan(alice, make_character, fake_llm, allowed, expect_limit):
    _set_explicit(alice, allowed)
    scenario = alice.client.post("/api/scenarios/", json={
        "name": "El faro", "opening_scenario": "Llueve.", "objective": "Encender el faro.",
    }).json()["id"]
    persona = alice.client.post("/api/personas/", json={"name": "Viajero"}).json()["id"]
    run = alice.client.post("/api/missions/runs", json={
        "scenario_id": scenario, "character_id": str(make_character(alice)), "persona_id": persona,
    }).json()["chat"]["id"]

    _send(alice, run)

    assert (MARK in fake_llm.system_prompts[-1]) is expect_limit


def test_leer_la_preferencia_no_crea_ajustes(alice, session):
    from app.models.user_settings import UserSettings
    from app.services import user_service

    assert user_service.is_explicit_content_allowed(session, alice.id) is False
    assert session.exec(select(UserSettings).where(UserSettings.user_id == alice.id)).first() is None


# --- Posts y comentarios --------------------------------------------------------------------------

@pytest.fixture
def post_prompts(monkeypatch):
    seen = []

    def fake(model, system_prompt, messages, temperature):
        seen.append(system_prompt)
        from app.services.llm_client import Completion, TokenUsage
        return Completion("Una publicación de prueba.", "stop", TokenUsage(3, 2, 5))

    monkeypatch.setattr(post_service, "generate_character_response", fake)
    return seen


def _chat_with_history(user, make_chat):
    chat_id = make_chat(user)
    _send(user, chat_id)
    with Session(engine) as s:
        return chat_id, s.get(Chat, chat_id).character_id


@pytest.mark.parametrize("allowed, expect_limit", [(False, True), (True, False)])
def test_los_posts_siguen_la_preferencia(alice, make_chat, post_prompts, allowed, expect_limit):
    _set_explicit(alice, allowed)
    chat_id, character_id = _chat_with_history(alice, make_chat)

    resp = alice.client.post(f"/api/characters/{character_id}/posts", json={"chat_id": str(chat_id)})

    assert resp.status_code == 201, resp.text
    assert (MARK in post_prompts[-1]) is expect_limit
    usage = alice.client.get("/api/users/me/usage").json()
    assert usage["total_tokens_used"] == 47
    assert usage["by_kind"][-1] == {
        "kind": "feed_post", "calls": 1, "input_tokens": 3, "output_tokens": 2, "total_tokens": 5,
    }


@pytest.mark.parametrize("allowed, expect_limit", [(False, True), (True, False)])
def test_los_comentarios_siguen_la_preferencia(alice, make_chat, post_prompts, allowed, expect_limit):
    chat_id, character_id = _chat_with_history(alice, make_chat)
    post = Post(character_id=character_id, content="Hola, mundo.")
    persona = Persona(user_id=alice.id, name="Ana")
    _save(post, persona)
    _set_explicit(alice, allowed)

    resp = alice.client.post(
        f"/api/posts/{post.id}/comments",
        json={"persona_id": str(persona.id), "chat_id": str(chat_id), "content": "Qué bien"},
    )

    assert resp.status_code == 201, resp.text
    assert (MARK in post_prompts[-1]) is expect_limit
    usage = alice.client.get("/api/users/me/usage").json()
    assert usage["total_tokens_used"] == 47
    assert usage["by_kind"][-1] == {
        "kind": "feed_comment", "calls": 1, "input_tokens": 3, "output_tokens": 2, "total_tokens": 5,
    }
