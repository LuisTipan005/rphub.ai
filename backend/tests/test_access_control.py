"""Control de acceso: variantes de mensajes (punto 1) y lorebooks (punto 2)."""
import uuid

import pytest

from app.models.character import VisibilityEnum
from app.models.lorebook import Lorebook
from tests.helpers import sse_events

PRIVATE, PUBLIC, UNLISTED = VisibilityEnum.private, VisibilityEnum.public, VisibilityEnum.unlisted


# --- 1. Variantes de mensajes -----------------------------------------

@pytest.fixture
def alice_message(alice, make_chat):
    """Un chat de Alice con una respuesta del asistente. Devuelve (chat_id, message_id)."""
    chat_id = make_chat(alice)
    events = sse_events(alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "secreto de Alice"}))
    return chat_id, events[-1]["message"]["id"]


def test_owner_can_read_variants(alice, alice_message):
    chat_id, message_id = alice_message
    resp = alice.client.get(f"/api/chats/{chat_id}/messages/{message_id}/variants")
    assert resp.status_code == 200
    assert [v["content"] for v in resp.json()] == ["Hola mundo"]


def test_other_user_cannot_read_variants_through_owners_chat(bob, alice_message):
    chat_id, message_id = alice_message
    assert bob.client.get(f"/api/chats/{chat_id}/messages/{message_id}/variants").status_code == 404


def test_other_user_cannot_read_variants_through_own_chat(bob, make_chat, alice_message):
    """El ataque original: usar un chat propio con el message_id de otra persona."""
    _, message_id = alice_message
    bob_chat_id = make_chat(bob)
    assert bob.client.get(f"/api/chats/{bob_chat_id}/messages/{message_id}/variants").status_code == 404


def test_other_user_cannot_read_messages_of_foreign_chat(bob, alice_message):
    chat_id, _ = alice_message
    assert bob.client.get(f"/api/chats/{chat_id}/messages").status_code == 404


# --- 2. Vincular lorebooks --------------------------------------------
# Regla: se puede usar un lorebook propio o uno que no sea privado.

@pytest.fixture
def link(bob, make_character, make_chat, make_scenario):
    """Intenta vincular `lorebook_id` a un personaje, chat o escenario de Bob. Devuelve el status HTTP."""
    def _link(target: str, lorebook_id: uuid.UUID) -> int:
        if target == "character":
            return bob.client.post(f"/api/characters/{make_character(bob)}/lorebooks/{lorebook_id}").status_code
        if target == "chat":
            return bob.client.post(f"/api/chats/{make_chat(bob)}/lorebooks", json={"lorebook_id": str(lorebook_id)}).status_code
        if target == "scenario":
            return bob.client.post(f"/api/scenarios/{make_scenario(bob)}/lorebooks/{lorebook_id}").status_code
        raise ValueError(target)
    return _link


TARGETS = ["character", "chat", "scenario"]


@pytest.mark.parametrize("target", TARGETS)
def test_cannot_link_someone_elses_private_lorebook(target, alice, link, make_lorebook):
    assert link(target, make_lorebook(alice, PRIVATE)) == 404


@pytest.mark.parametrize("target", TARGETS)
@pytest.mark.parametrize("visibility", [PUBLIC, UNLISTED])
def test_can_link_someone_elses_shared_lorebook(target, visibility, alice, link, make_lorebook):
    assert link(target, make_lorebook(alice, visibility)) in (200, 201)


@pytest.mark.parametrize("target", TARGETS)
def test_can_link_own_private_lorebook(target, bob, link, make_lorebook):
    assert link(target, make_lorebook(bob, PRIVATE)) in (200, 201)


@pytest.mark.parametrize("target", TARGETS)
def test_cannot_link_nonexistent_lorebook(target, link):
    assert link(target, uuid.uuid4()) == 404


def test_other_user_cannot_edit_shared_lorebook(alice, bob, make_lorebook):
    """Poder usar un lorebook público no da permiso para modificarlo."""
    lorebook_id = make_lorebook(alice, PUBLIC)
    assert bob.client.patch(f"/api/lorebooks/{lorebook_id}", json={"name": "hackeado"}).status_code == 403
    assert bob.client.delete(f"/api/lorebooks/{lorebook_id}").status_code == 403


# --- 2b. Opción A: un lorebook que pasa a privado deja de inyectarse ----

def test_lorebook_made_private_stops_reaching_the_prompt(alice, bob, make_chat, make_lorebook, session, fake_llm):
    lorebook_id = make_lorebook(alice, PUBLIC, entry_text="El dragón duerme bajo la montaña.", keyword="dragón")
    chat_id = make_chat(bob)
    assert bob.client.post(f"/api/chats/{chat_id}/lorebooks", json={"lorebook_id": str(lorebook_id)}).status_code == 201

    bob.client.post(f"/api/chats/{chat_id}/messages", json={"content": "¿Dónde está el dragón?"})
    assert "El dragón duerme bajo la montaña." in fake_llm.system_prompts[-1]

    lorebook = session.get(Lorebook, lorebook_id)
    lorebook.visibility = PRIVATE
    session.add(lorebook)
    session.commit()

    bob.client.post(f"/api/chats/{chat_id}/messages", json={"content": "¿Y el dragón?"})
    assert "El dragón duerme bajo la montaña." not in fake_llm.system_prompts[-1]


def test_own_private_lorebook_reaches_the_prompt(bob, make_chat, make_lorebook, fake_llm):
    lorebook_id = make_lorebook(bob, PRIVATE, entry_text="La contraseña del castillo es 'grifo'.", keyword="castillo")
    chat_id = make_chat(bob)
    bob.client.post(f"/api/chats/{chat_id}/lorebooks", json={"lorebook_id": str(lorebook_id)})

    bob.client.post(f"/api/chats/{chat_id}/messages", json={"content": "Llego al castillo"})
    assert "La contraseña del castillo es 'grifo'." in fake_llm.system_prompts[-1]


def test_community_character_uses_added_lorebooks_only_in_the_selected_chat(alice, bob, make_lorebook, fake_llm):
    inherited = str(make_lorebook(alice, PUBLIC, "El faro abre al alba.", "faro"))
    public = str(make_lorebook(alice, PUBLIC, "El puerto tiene tres muelles.", "puerto"))
    own = str(make_lorebook(bob, PRIVATE, "El faro guarda un mapa privado.", "faro"))
    character = alice.client.post("/api/characters/", json={
        "name": "Farera", "visibility": "public", "lorebook_ids": [inherited],
    })
    assert character.status_code == 201, character.text
    character_id = character.json()["id"]
    persona = bob.client.post("/api/personas/", json={"name": "Viajero"}).json()

    def create_chat():
        response = bob.client.post("/api/chats/", json={
            "character_id": character_id, "persona_id": persona["id"],
        })
        assert response.status_code == 201, response.text
        return f"/api/chats/{response.json()['id']}"

    chat = create_chat()
    for lorebook_id in (own, public):
        response = bob.client.post(f"{chat}/lorebooks", json={"lorebook_id": lorebook_id})
        assert response.status_code == 201, response.text
    duplicate = bob.client.post(f"{chat}/lorebooks", json={"lorebook_id": public})
    assert duplicate.status_code == 400
    links = bob.client.get(f"{chat}/lorebooks").json()
    assert {link["lorebook_id"] for link in links if link["is_active"]} == {inherited, own, public}

    other_chat = create_chat()
    assert other_chat != chat
    assert [link["lorebook_id"] for link in bob.client.get(f"{other_chat}/lorebooks").json()] == [inherited]
    creator_links = alice.client.get(f"/api/characters/{character_id}/lorebooks").json()
    assert [book["id"] for book in creator_links] == [inherited]

    for target in (chat, other_chat):
        response = bob.client.post(f"{target}/messages", json={"content": "Recorro el puerto y el faro."})
        assert response.is_success
        prompt = fake_llm.system_prompts[-1]
        assert "El faro abre al alba." in prompt
        assert ("El faro guarda un mapa privado." in prompt) == (target == chat)
        assert ("El puerto tiene tres muelles." in prompt) == (target == chat)


def test_create_chat_inherits_scenario_lorebook(alice, make_character, make_scenario, make_lorebook):
    character_id = make_character(alice)
    scenario_id = make_scenario(alice)
    lorebook_id = make_lorebook(alice, PRIVATE)
    persona = alice.client.post("/api/personas/", json={"name": "Viajero"})
    assert persona.status_code == 201, persona.text
    link = alice.client.post(f"/api/scenarios/{scenario_id}/lorebooks/{lorebook_id}")
    assert link.status_code == 200, link.text

    response = alice.client.post("/api/chats/", json={
        "character_id": str(character_id),
        "persona_id": persona.json()["id"],
        "scenario_id": str(scenario_id),
    })

    assert response.status_code == 201, response.text
    chat = response.json()
    assert chat["scenario_id"] == str(scenario_id)
    lorebooks = alice.client.get(f"/api/chats/{chat['id']}/lorebooks")
    assert lorebooks.status_code == 200, lorebooks.text
    assert [link["lorebook_id"] for link in lorebooks.json()] == [str(lorebook_id)]


def test_create_character_links_selected_lorebooks(alice, bob, make_lorebook):
    own = str(make_lorebook(alice, PRIVATE))
    shared = str(make_lorebook(bob, PUBLIC))

    response = alice.client.post("/api/characters/", json={
        "name": "Farera",
        "lorebook_ids": [own, shared, own],
    })

    assert response.status_code == 201, response.text
    character_id = response.json()["id"]
    links = alice.client.get(f"/api/characters/{character_id}/lorebooks")
    assert links.status_code == 200, links.text
    assert sorted(book["id"] for book in links.json()) == sorted([own, shared])


def test_create_character_with_private_lorebook_leaves_no_character(alice, bob, make_lorebook):
    own = str(make_lorebook(alice, PRIVATE))
    other = str(make_lorebook(bob, PRIVATE))

    response = alice.client.post("/api/characters/", json={
        "name": "Farera",
        "lorebook_ids": [own, other],
    })

    assert response.status_code == 404
    characters = alice.client.get("/api/characters/", params={"mine": True})
    assert characters.status_code == 200
    assert characters.json() == []


def test_update_character_applies_lorebooks_with_other_changes(alice, bob, make_character, make_lorebook):
    old = str(make_lorebook(alice, PRIVATE))
    new = str(make_lorebook(alice, PRIVATE))
    forbidden = str(make_lorebook(bob, PRIVATE))
    path = f"/api/characters/{make_character(alice)}"

    def linked_ids():
        response = alice.client.get(f"{path}/lorebooks")
        assert response.status_code == 200, response.text
        return [book["id"] for book in response.json()]

    assert alice.client.patch(path, json={"lorebook_ids": [old]}).status_code == 200
    assert alice.client.patch(path, json={"name": "Farera"}).status_code == 200
    assert linked_ids() == [old]

    invalid = alice.client.patch(path, json={"name": "Cambio fallido", "lorebook_ids": [new, forbidden]})
    assert invalid.status_code == 404
    assert alice.client.get(path).json()["name"] == "Farera"
    assert linked_ids() == [old]

    saved = alice.client.patch(path, json={"name": "Farera del norte", "lorebook_ids": [new, new]})
    assert saved.status_code == 200, saved.text
    assert saved.json()["name"] == "Farera del norte"
    assert linked_ids() == [new]

    assert alice.client.patch(path, json={"lorebook_ids": []}).status_code == 200
    assert linked_ids() == []
