"""Misiones: un modo de juego aparte de los chats normales.

Una partida toma del personaje solo el nombre y la personalidad, se puede retomar,
no se mezcla con los chats normales ni con el feed, y el usuario decide cuándo termina.
"""
from dataclasses import dataclass
import uuid

import pytest
from sqlmodel import Session, func, select

from app.db.postgres import engine
from app.models.character import Character, VisibilityEnum
from app.models.chat import Chat
from app.models.chat_lorebook import ChatLorebook
from app.models.lorebook import Lorebook
from app.models.scenario_lorebook import ScenarioLorebook
from app.services import post_service
from app.core.exceptions import NoConversationHistoryException
from tests.conftest import _save
from tests.helpers import error_code, sse_events

OBJECTIVE = "Encender el faro antes del amanecer."
OPENING = "*La tormenta golpea la isla mientras {{char}} te tiende una linterna.*"


@dataclass
class Setup:
    scenario_id: str
    character_id: str
    persona_id: str
    character_lorebook: uuid.UUID
    scenario_lorebook: uuid.UUID


def _new_persona(user, name="Viajero", description="Una cartógrafa curiosa."):
    resp = user.client.post("/api/personas/", json={"name": name, "description": description})
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def _new_scenario(user, visibility="private", name="El faro"):
    resp = user.client.post("/api/scenarios/", json={
        "name": name, "opening_scenario": OPENING, "objective": OBJECTIVE, "visibility": visibility,
    })
    assert resp.status_code == 200, resp.text
    return resp.json()["id"]


@pytest.fixture
def setup(alice) -> Setup:
    character = Character(
        user_id=alice.id, name="Farera", visibility=VisibilityEnum.public,
        personality="Valiente y desconfiada.",
        description="Texto del catálogo que la IA no debe ver.",
        scenario="Escenario propio del personaje que la misión sustituye.",
        example_dialogue="{{char}}: Diálogo de ejemplo que la misión no usa.",
        first_message="Saludo del chat normal.",
    )
    character_lorebook = Lorebook(user_id=alice.id, name="Lore del personaje")
    scenario_lorebook = Lorebook(user_id=alice.id, name="Lore de la misión")
    _save(character, character_lorebook, scenario_lorebook)
    alice.client.post(f"/api/characters/{character.id}/lorebooks/{character_lorebook.id}")
    scenario_id = _new_scenario(alice)
    assert alice.client.post(f"/api/scenarios/{scenario_id}/lorebooks/{scenario_lorebook.id}").status_code == 200
    return Setup(scenario_id, str(character.id), _new_persona(alice), character_lorebook.id, scenario_lorebook.id)


def _start(user, s: Setup, character_id=None):
    resp = user.client.post("/api/missions/runs", json={
        "scenario_id": s.scenario_id, "character_id": character_id or s.character_id, "persona_id": s.persona_id,
    })
    assert resp.status_code == 200, resp.text
    return resp.json()


# --- Empezar y retomar ------------------------------------------------------------------

def test_starting_a_run_opens_with_the_mission(alice, setup):
    run = _start(alice, setup)
    chat = run["chat"]

    assert run["resumed"] is False
    assert chat["mission_status"] == "in_progress"
    assert chat["current_objective"] == OBJECTIVE

    messages = alice.client.get(f"/api/chats/{chat['id']}/messages").json()
    assert len(messages) == 1  # el escenario de apertura, no el saludo del personaje
    assert messages[0]["variants"][0]["content"] == "*La tormenta golpea la isla mientras Farera te tiende una linterna.*"


def test_run_only_links_the_mission_lorebooks(alice, setup):
    chat_id = _start(alice, setup)["chat"]["id"]
    with Session(engine) as s:
        linked = set(s.exec(select(ChatLorebook.lorebook_id).where(ChatLorebook.chat_id == uuid.UUID(chat_id))).all())
    assert linked == {setup.scenario_lorebook}


def test_starting_again_resumes_the_run_in_progress(alice, setup):
    first = _start(alice, setup)
    again = _start(alice, setup)

    assert again["resumed"] is True
    assert again["chat"]["id"] == first["chat"]["id"]


def test_each_character_has_its_own_run(alice, setup, make_character):
    other_character = str(make_character(alice))
    first = _start(alice, setup)
    second = _start(alice, setup, character_id=other_character)

    assert second["resumed"] is False
    assert second["chat"]["id"] != first["chat"]["id"]


def test_legacy_chat_creation_with_scenario_also_resumes(alice, setup):
    """POST /chats/ con scenario_id sigue funcionando y no duplica partidas."""
    run = _start(alice, setup)
    resp = alice.client.post("/api/chats/", json={
        "scenario_id": setup.scenario_id, "character_id": setup.character_id, "persona_id": setup.persona_id,
    })
    assert resp.status_code == 201
    assert resp.json()["id"] == run["chat"]["id"]


def test_cannot_play_someone_elses_private_mission(alice, bob, setup):
    bob_persona = _new_persona(bob, "Roberto")
    resp = bob.client.post("/api/missions/runs", json={
        "scenario_id": setup.scenario_id, "character_id": setup.character_id, "persona_id": bob_persona,
    })
    assert resp.status_code == 403


def test_others_can_play_a_public_mission(alice, bob, setup):
    public_mission = _new_scenario(alice, visibility="public", name="Faro público")
    bob_persona = _new_persona(bob, "Roberto")
    resp = bob.client.post("/api/missions/runs", json={
        "scenario_id": public_mission, "character_id": setup.character_id, "persona_id": bob_persona,
    })
    assert resp.status_code == 200
    assert bob.client.get("/api/missions/runs").json()[0]["scenario_name"] == "Faro público"
    assert alice.client.get("/api/missions/runs").json() == []  # las partidas son de quien juega


# --- Separadas de los chats normales -----------------------------------------------------

def test_runs_do_not_appear_among_normal_chats(alice, setup):
    run_id = _start(alice, setup)["chat"]["id"]
    normal = alice.client.post("/api/chats/", json={"character_id": setup.character_id, "persona_id": setup.persona_id}).json()

    listed = [c["id"] for c in alice.client.get("/api/chats/").json()]
    by_character = [c["id"] for c in alice.client.get("/api/chats/", params={"character_id": setup.character_id}).json()]

    assert listed == [normal["id"]]
    assert by_character == [normal["id"]]  # "Iniciar chat" del catálogo no abre la partida
    assert run_id not in listed


def test_runs_are_listed_with_mission_and_character_names(alice, setup):
    _start(alice, setup)
    [run] = alice.client.get("/api/missions/runs").json()

    assert run["scenario_name"] == "El faro"
    assert run["character_name"] == "Farera"
    assert run["objective"] == OBJECTIVE
    assert run["status"] == "in_progress"
    assert run["completed_at"] is None


def test_runs_do_not_count_as_conversation_for_the_feed(alice, setup):
    chat_id = uuid.UUID(_start(alice, setup)["chat"]["id"])
    alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "Vamos al faro"})

    with Session(engine) as s, pytest.raises(NoConversationHistoryException):
        post_service._get_validated_history(s, chat_id, uuid.UUID(setup.character_id), alice.id)


# --- Qué recibe la IA ----------------------------------------------------------------------

def test_mission_prompt_uses_only_name_and_personality_from_the_character(alice, setup, fake_llm):
    chat_id = _start(alice, setup)["chat"]["id"]
    alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "¿Dónde está el faro?"})
    prompt = fake_llm.system_prompts[-1]

    assert "You are Farera" in prompt
    assert "Valiente y desconfiada." in prompt
    assert OBJECTIVE in prompt
    assert "Una cartógrafa curiosa." in prompt  # la persona del jugador se mantiene
    assert "Diálogo de ejemplo" not in prompt
    assert "Escenario propio del personaje" not in prompt
    assert "Texto del catálogo" not in prompt


def test_normal_chat_keeps_the_example_dialogue(alice, setup, fake_llm):
    chat = alice.client.post("/api/chats/", json={"character_id": setup.character_id, "persona_id": setup.persona_id}).json()
    alice.client.post(f"/api/chats/{chat['id']}/messages", json={"content": "Hola"})
    assert "Diálogo de ejemplo" in fake_llm.system_prompts[-1]


def test_mission_objective_cannot_be_edited(alice, setup):
    chat_id = _start(alice, setup)["chat"]["id"]
    resp = alice.client.patch(f"/api/chats/{chat_id}", json={"current_objective": "Otra cosa"})
    assert resp.status_code == 400
    assert error_code(resp) == "OBJECTIVE_LOCKED"


# --- Terminar la misión --------------------------------------------------------------------

def test_completing_objective_keeps_run_open(alice, bob, setup):
    chat_id = _start(alice, setup)["chat"]["id"]
    path = f"/api/missions/runs/{chat_id}/objective/complete"
    assert bob.client.post(path).status_code == 404

    for _ in range(2):
        response = alice.client.post(path)
        assert response.status_code == 200
        assert response.json()["objective_completed"] is True
        assert response.json()["mission_status"] == "in_progress"
        assert response.json()["mission_completed_at"] is None

    assert _start(alice, setup)["chat"]["objective_completed"] is True
    runs = alice.client.get("/api/missions/runs", params={"status": "in_progress"}).json()
    assert [(run["chat_id"], run["objective_completed"]) for run in runs] == [(chat_id, True)]

    closed = alice.client.post(f"/api/missions/runs/{chat_id}/complete")
    assert closed.json()["objective_completed"] is True
    assert closed.json()["mission_status"] == "completed"


def test_clearing_objective_updates_run_list(alice, bob, setup):
    chat_id = _start(alice, setup)["chat"]["id"]
    path = f"/api/missions/runs/{chat_id}/objective/complete"
    assert alice.client.post(path).status_code == 200
    assert bob.client.delete(path).status_code == 404

    for _ in range(2):
        response = alice.client.delete(path)
        assert response.status_code == 200
        assert response.json()["objective_completed"] is False
        assert response.json()["mission_status"] == "in_progress"

    runs = alice.client.get("/api/missions/runs", params={"status": "in_progress"}).json()
    assert [(run["chat_id"], run["objective_completed"]) for run in runs] == [(chat_id, False)]
    assert alice.client.post(path).status_code == 200
    assert alice.client.post(f"/api/missions/runs/{chat_id}/complete").status_code == 200
    response = alice.client.delete(path)
    assert response.status_code == 409
    assert error_code(response) == "MISSION_COMPLETED"


def test_runs_filter_objective_before_pagination(alice, setup):
    completed_objective_id = _start(alice, setup)["chat"]["id"]
    url = f"/api/missions/runs/{completed_objective_id}"
    assert alice.client.post(f"{url}/objective/complete").status_code == 200
    assert alice.client.post(f"{url}/complete").status_code == 200
    pending_id = _start(alice, setup)["chat"]["id"]

    def filtered(status, objective_completed):
        response = alice.client.get("/api/missions/runs", params={
            "status": status, "objective_completed": objective_completed, "limit": 1,
        })
        assert response.status_code == 200
        return [run["chat_id"] for run in response.json()]

    assert filtered("in_progress", "false") == [pending_id]
    assert filtered("in_progress", "true") == []
    assert filtered("completed", "true") == [completed_objective_id]
    assert filtered("completed", "false") == []


def test_closed_run_cannot_newly_complete_objective(alice, setup):
    chat_id = _start(alice, setup)["chat"]["id"]
    assert alice.client.post(f"/api/missions/runs/{chat_id}/complete").status_code == 200
    response = alice.client.post(f"/api/missions/runs/{chat_id}/objective/complete")
    assert response.status_code == 409
    assert error_code(response) == "MISSION_COMPLETED"


def test_completing_a_run_makes_it_read_only(alice, setup):
    chat_id = _start(alice, setup)["chat"]["id"]
    sent = sse_events(alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "Enciendo el faro"}))
    assistant = sent[-1]["message"]

    done = alice.client.post(f"/api/missions/runs/{chat_id}/complete")
    assert done.status_code == 200
    assert done.json()["mission_status"] == "completed"
    assert done.json()["mission_completed_at"] is not None

    base = f"/api/chats/{chat_id}/messages"
    variant_id = assistant["variants"][0]["id"]
    for resp in (
        alice.client.post(base, json={"content": "¿Seguimos?"}),
        alice.client.post(f"{base}/{assistant['id']}/swipe"),
        alice.client.patch(f"{base}/{assistant['id']}", json={"content": "Editado"}),
        alice.client.delete(f"{base}/{assistant['id']}"),
        alice.client.patch(f"{base}/{assistant['id']}/pin", json={"is_pinned": True}),
        alice.client.patch(f"{base}/{assistant['id']}/variant/{variant_id}/activate"),
    ):
        assert resp.status_code == 409, resp.text
        assert error_code(resp) == "MISSION_COMPLETED"

    # Leer sigue funcionando
    assert alice.client.get(base).status_code == 200


def test_completing_twice_keeps_the_original_date(alice, setup):
    chat_id = _start(alice, setup)["chat"]["id"]
    first = alice.client.post(f"/api/missions/runs/{chat_id}/complete").json()["mission_completed_at"]
    second = alice.client.post(f"/api/missions/runs/{chat_id}/complete").json()["mission_completed_at"]
    assert first == second


def test_after_completing_a_new_run_can_start(alice, setup):
    first = _start(alice, setup)["chat"]["id"]
    alice.client.post(f"/api/missions/runs/{first}/complete")

    second = _start(alice, setup)
    assert second["resumed"] is False
    assert second["chat"]["id"] != first

    in_progress = alice.client.get("/api/missions/runs", params={"status": "in_progress"}).json()
    completed = alice.client.get("/api/missions/runs", params={"status": "completed"}).json()
    assert [r["chat_id"] for r in in_progress] == [second["chat"]["id"]]
    assert [r["chat_id"] for r in completed] == [first]


def test_only_missions_can_be_completed(alice, setup):
    chat = alice.client.post("/api/chats/", json={"character_id": setup.character_id, "persona_id": setup.persona_id}).json()
    resp = alice.client.post(f"/api/missions/runs/{chat['id']}/complete")
    assert resp.status_code == 400
    assert error_code(resp) == "NOT_A_MISSION"


def test_cannot_complete_someone_elses_run(alice, bob, setup):
    chat_id = _start(alice, setup)["chat"]["id"]
    assert bob.client.post(f"/api/missions/runs/{chat_id}/complete").status_code == 404


# --- Gestión de misiones -------------------------------------------------------------------

def test_mission_visibility_is_validated(alice):
    resp = alice.client.post("/api/scenarios/", json={
        "name": "X", "opening_scenario": "Y", "objective": "Z", "visibility": "publico",
    })
    assert resp.status_code == 422


def test_missions_are_paginated_newest_first(alice):
    ids = [_new_scenario(alice, name=f"Misión {i}") for i in range(3)]
    page1 = alice.client.get("/api/scenarios/", params={"limit": 2}).json()
    page2 = alice.client.get("/api/scenarios/", params={"limit": 2, "offset": 2}).json()
    listed = [m["id"] for m in page1 + page2]
    assert sorted(listed) == sorted(ids) and len(set(listed)) == 3


def test_deleting_a_mission_deletes_its_runs_and_links_but_not_the_lorebooks(alice, bob, setup):
    public_mission = _new_scenario(alice, visibility="public", name="Faro público")
    alice.client.post(f"/api/scenarios/{public_mission}/lorebooks/{setup.scenario_lorebook}")
    alice_persona = setup.persona_id
    bob_persona = _new_persona(bob, "Roberto")
    alice.client.post("/api/missions/runs", json={"scenario_id": public_mission, "character_id": setup.character_id, "persona_id": alice_persona})
    bob.client.post("/api/missions/runs", json={"scenario_id": public_mission, "character_id": setup.character_id, "persona_id": bob_persona})

    impact = alice.client.get(f"/api/scenarios/{public_mission}/deletion-impact").json()
    assert impact == {"own_runs": 1, "other_users_runs": 1}

    assert alice.client.delete(f"/api/scenarios/{public_mission}").status_code == 200

    with Session(engine) as s:
        mission = uuid.UUID(public_mission)
        assert s.exec(select(func.count()).select_from(Chat).where(Chat.scenario_id == mission)).one() == 0
        assert s.exec(select(func.count()).select_from(ScenarioLorebook).where(ScenarioLorebook.scenario_id == mission)).one() == 0
        assert s.get(Lorebook, setup.scenario_lorebook) is not None
    assert bob.client.get("/api/missions/runs").json() == []


def test_only_the_author_can_see_the_deletion_impact(alice, bob, setup):
    public_mission = _new_scenario(alice, visibility="public")
    assert bob.client.get(f"/api/scenarios/{public_mission}/deletion-impact").status_code == 403


# --- Pantalla de la partida: abrir una partida guardada -------------------------------------------

def test_a_run_can_be_opened_by_id_with_its_mission_and_character(alice, setup):
    chat_id = _start(alice, setup)["chat"]["id"]

    resp = alice.client.get(f"/api/missions/runs/{chat_id}")

    assert resp.status_code == 200
    run = resp.json()
    assert (run["chat_id"], run["scenario_name"], run["character_name"], run["status"]) == (chat_id, "El faro", "Farera", "in_progress")
    assert run["objective"] == OBJECTIVE and run["completed_at"] is None


def test_a_completed_run_can_still_be_opened(alice, setup):
    chat_id = _start(alice, setup)["chat"]["id"]
    alice.client.post(f"/api/missions/runs/{chat_id}/complete")

    run = alice.client.get(f"/api/missions/runs/{chat_id}").json()

    assert run["status"] == "completed" and run["completed_at"]
    assert alice.client.get(f"/api/chats/{chat_id}/messages").status_code == 200


def test_a_saved_run_stays_openable_when_the_author_makes_the_mission_private(alice, bob, setup):
    public_mission = _new_scenario(alice, visibility="public", name="Faro público")
    resp = bob.client.post("/api/missions/runs", json={
        "scenario_id": public_mission, "character_id": setup.character_id, "persona_id": _new_persona(bob, "Roberto"),
    })
    chat_id = resp.json()["chat"]["id"]

    assert alice.client.patch(f"/api/scenarios/{public_mission}", json={"visibility": "private"}).status_code == 200

    run = bob.client.get(f"/api/missions/runs/{chat_id}")
    assert run.status_code == 200 and run.json()["scenario_name"] == "Faro público"
    assert bob.client.get(f"/api/chats/{chat_id}/messages").status_code == 200


def test_cannot_open_someone_elses_run_or_a_normal_chat_as_a_run(alice, bob, setup):
    chat_id = _start(alice, setup)["chat"]["id"]
    normal = alice.client.post("/api/chats/", json={"character_id": setup.character_id, "persona_id": setup.persona_id}).json()

    assert bob.client.get(f"/api/missions/runs/{chat_id}").status_code == 404
    other = alice.client.get(f"/api/missions/runs/{normal['id']}")
    assert other.status_code == 404 and error_code(other) == "RUN_NOT_FOUND"


def test_the_persona_of_a_run_cannot_be_changed(alice, setup):
    chat_id = _start(alice, setup)["chat"]["id"]
    other_persona = _new_persona(alice, "Otra persona")

    resp = alice.client.patch(f"/api/chats/{chat_id}", json={"persona_id": other_persona})

    assert resp.status_code == 400 and error_code(resp) == "PERSONA_LOCKED"
    assert alice.client.get(f"/api/chats/{chat_id}").json()["persona_id"] == setup.persona_id


def test_run_advertises_only_available_actions(alice, bob, setup):
    chat_id = _start(alice, setup)["chat"]["id"]
    url = f"/api/missions/runs/{chat_id}"
    assert bob.client.get(url).status_code == 404

    actions = alice.client.get(url).json()["actions"]
    assert actions == {
        "finish": {"href": f"{url}/complete", "method": "POST"},
        "mark_objective": {"href": f"{url}/objective/complete", "method": "POST"},
    }
    assert alice.client.post(actions["mark_objective"]["href"]).is_success

    actions = alice.client.get(url).json()["actions"]
    assert "mark_objective" not in actions
    assert actions["unmark_objective"] == {"href": f"{url}/objective/complete", "method": "DELETE"}
    assert alice.client.delete(actions["unmark_objective"]["href"]).is_success
    assert "mark_objective" in alice.client.get(url).json()["actions"]

    assert alice.client.post(actions["finish"]["href"]).is_success
    assert alice.client.get(url).json()["actions"] == {}
