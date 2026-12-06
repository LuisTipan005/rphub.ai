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
