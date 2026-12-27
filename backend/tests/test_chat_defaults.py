"""Valores por defecto que cuidan la voz del personaje: temperatura e idioma."""
import pytest

from app.core.llm_models import AVAILABLE_MODELS, DEFAULT_CHAT_MODEL, FALLBACK_TEMPERATURE, default_temperature
from app.models.character import Character
from app.services.post_service import _build_comment_system_prompt, _build_post_system_prompt
from app.services.prompt_builder import build_system_prompt
from tests.conftest import _save


def _start_chat(user, **extra):
    character = Character(user_id=user.id, name="Farera", personality="Valiente y desconfiada.")
    _save(character)
    persona = user.client.post("/api/personas/", json={"name": "Viajero"}).json()["id"]
    resp = user.client.post("/api/chats/", json={"character_id": str(character.id), "persona_id": persona, **extra})
    assert resp.status_code in (200, 201), resp.text
    return resp.json()


# --- Temperatura -------------------------------------------------------------------------

def test_un_chat_nuevo_usa_la_temperatura_recomendada_del_modelo(alice):
    chat = _start_chat(alice)  # modelo por defecto del frontend: DeepSeek
    assert chat["model"] == DEFAULT_CHAT_MODEL == "deepseek/deepseek-chat"
    assert chat["temperature"] == AVAILABLE_MODELS[DEFAULT_CHAT_MODEL].recommended_temperature == 0.7


@pytest.mark.parametrize("model", list(AVAILABLE_MODELS))
def test_cada_modelo_empieza_con_su_temperatura_recomendada(alice, model):
    assert _start_chat(alice, model=model)["temperature"] == AVAILABLE_MODELS[model].recommended_temperature


def test_si_el_usuario_elige_temperatura_se_respeta(alice):
    assert _start_chat(alice, temperature=1.2)["temperature"] == 1.2


def test_un_modelo_desconocido_usa_una_temperatura_moderada():
    assert default_temperature("otro/modelo") == FALLBACK_TEMPERATURE == 0.8
    assert all(config.recommended_temperature <= 0.85 for config in AVAILABLE_MODELS.values())


# --- Idioma ------------------------------------------------------------------------------

def test_el_chat_pide_responder_en_el_idioma_del_usuario():
    character = Character(user_id="00000000-0000-0000-0000-000000000001", name="Farera", personality="Valiente.")
    prompt = build_system_prompt(character)
    rules = prompt[prompt.index("## Rules"):]
    assert "Always write in the language" in rules and "Spanish" in rules


def test_posts_y_comentarios_siguen_el_idioma_de_la_conversacion():
    character = Character(user_id="00000000-0000-0000-0000-000000000001", name="Farera", personality="Valiente.")
    assert "language of the recent conversation" in _build_post_system_prompt(character)
    assert "same language as the comment" in _build_comment_system_prompt(character, "Hola", "Hola", "Ana")


# --- Cambiar de persona a mitad del chat -----------------------------------------------------

def _persona(user, name):
    return user.client.post("/api/personas/", json={"name": name, "description": f"Descripción de {name}."}).json()["id"]


def test_cambiar_de_persona_se_nota_en_el_siguiente_mensaje(alice, make_chat, fake_llm):
    chat_id = make_chat(alice)
    ana, beto = _persona(alice, "Ana"), _persona(alice, "Beto")
    assert alice.client.patch(f"/api/chats/{chat_id}", json={"persona_id": ana}).status_code == 200
    alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"})
    assert alice.client.patch(f"/api/chats/{chat_id}", json={"persona_id": beto}).status_code == 200
    alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "sigo"})

    assert "Descripción de Ana" in fake_llm.system_prompts[0] and "Descripción de Beto" not in fake_llm.system_prompts[0]
    assert "Descripción de Beto" in fake_llm.system_prompts[1] and "Descripción de Ana" not in fake_llm.system_prompts[1]


@pytest.mark.parametrize("bad", ["ajena", "inexistente", None])
def test_no_se_puede_poner_una_persona_ajena_inexistente_o_vacia(alice, bob, make_chat, bad):
    import uuid
    chat_id = make_chat(alice)
    own = _persona(alice, "Ana")
    alice.client.patch(f"/api/chats/{chat_id}", json={"persona_id": own})
    value = {"ajena": lambda: _persona(bob, "Ajena"), "inexistente": lambda: str(uuid.uuid4()), None: lambda: None}[bad]()

    resp = alice.client.patch(f"/api/chats/{chat_id}", json={"persona_id": value})

    assert resp.status_code == 404
    # El chat sigue con su persona y se puede seguir usando
    assert alice.client.get(f"/api/chats/{chat_id}").json()["persona_id"] == own
    assert alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "hola"}).status_code == 200


def test_chat_pagination_links_preserve_filters_and_stop_at_an_exact_boundary(alice):
    chat = _start_chat(alice)
    filters = {"archived": False, "character_id": chat["character_id"], "persona_id": chat["persona_id"]}
    for _ in range(2):
        created = alice.client.post("/api/chats/", json={
            "character_id": chat["character_id"], "persona_id": chat["persona_id"],
        })
        assert created.status_code == 201
    archived = created.json()["id"]
    assert alice.client.patch(f"/api/chats/{archived}/archive").status_code == 200

    path = "/api/chats/"
    first = alice.client.get(path, params={**filters, "limit": 1})
    assert len(first.json()) == 1
    target, relation = first.headers["Link"].split(">; ")
    assert relation == 'rel="next"'
    second = alice.client.get(path + target.removeprefix("<"))
    assert len(second.json()) == 1
    assert first.json()[0]["id"] != second.json()[0]["id"]
    assert archived not in {first.json()[0]["id"], second.json()[0]["id"]}
    target, relation = second.headers["Link"].split(">; ")
    assert relation == 'rel="prev"'
    assert alice.client.get(path + target.removeprefix("<")).json() == first.json()


def test_chat_actions_follow_archive_state_and_ownership(alice, bob, make_chat):
    chat_id = make_chat(alice)
    url = f"/api/chats/{chat_id}"
    detail = alice.client.get(url)
    actions = detail.json()["actions"]
    assert actions == {
        "archive": {"href": f"{url}/archive?archived=true", "method": "PATCH"},
        "delete": {"href": url, "method": "DELETE"},
    }
    assert bob.client.get(url).status_code == 404
    assert alice.client.get("/api/chats/").json()[0]["actions"] == actions

    archive = actions["archive"]
    for _ in range(2):
        assert alice.client.request(archive["method"], archive["href"]).json()["is_archived"] is True
    assert alice.client.get("/api/chats/").json() == []
    actions = alice.client.get("/api/chats/?archived=true").json()[0]["actions"]
    assert "archive" not in actions
    assert actions["unarchive"] == {"href": f"{url}/archive?archived=false", "method": "PATCH"}
    assert alice.client.patch(actions["unarchive"]["href"]).json()["is_archived"] is False

    assert alice.client.delete(actions["delete"]["href"]).is_success
    assert alice.client.get(url).status_code == 404


def test_persona_actions_follow_ownership_and_default_state(alice, bob):
    first = alice.client.post("/api/personas/", json={"name": "Primera"}).json()
    second = alice.client.post("/api/personas/", json={"name": "Segunda"}).json()
    assert set(first["actions"]) == {"edit", "delete"}
    assert set(second["actions"]) == {"edit", "delete", "set_default"}

    target = second["actions"]["set_default"]
    assert bob.client.request(target["method"], target["href"]).status_code == 404
    promoted = alice.client.request(target["method"], target["href"])
    assert promoted.is_success and promoted.json()["is_default"]
    assert "set_default" not in promoted.json()["actions"]
    listed = {persona["id"]: persona for persona in alice.client.get("/api/personas/").json()}
    assert not listed[first["id"]]["is_default"]
    assert "set_default" in listed[first["id"]]["actions"]

    edit = second["actions"]["edit"]
    updated = alice.client.request(edit["method"], edit["href"], json={"name": "Viajera"})
    assert updated.json()["name"] == "Viajera"
    assert updated.json()["is_default"]
    delete = first["actions"]["delete"]
    assert alice.client.request(delete["method"], delete["href"]).is_success
