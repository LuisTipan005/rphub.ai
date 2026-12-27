import json
from pathlib import Path

from app.core import file_utils
from tests.helpers import sse_events


def save_book(client, *, entries, lorebook_id=None, photo=None):
    data = {"draft": json.dumps({"name": "Reino de la Costa", "scan_depth": 3, "entries": entries})}
    if lorebook_id:
        data["lorebook_id"] = lorebook_id
    return client.post("/api/lorebooks/editor", data=data, files={"photo": photo} if photo else None)


def test_draft_preview_uses_whole_words_history_and_budget(alice):
    entries = [
        {"title": "Ley", "content": "x" * 5990, "activation_mode": "always"},
        {"title": "Faro", "content": "Es una torre costera.", "keywords": "fáro"},
        {"title": "Mar", "content": "Está junto al mar.", "keywords": "mar"},
        {"title": "Apagada", "content": "Oculta.", "activation_mode": "always", "enabled": False},
    ]
    response = alice.client.post("/api/lorebooks/preview", json={
        "entries": entries, "messages": ["Vamos al FARO.", "¿Volvemos el martes?"],
    })
    assert response.status_code == 200, response.text
    assert [(entry["title"], entry["outcome"]) for entry in response.json()] == [
        ("Ley", "included"), ("Faro", "context_limit"),
    ]
    assert response.json()[1]["message_offset"] == 1
    assert alice.client.get("/api/lorebooks/").json() == []


def test_editor_saves_multiple_entries_and_reuses_photo_on_edit(alice, bob, monkeypatch, tmp_path: Path):
    monkeypatch.setattr(file_utils, "UPLOAD_DIR", tmp_path)
    entries = [
        {"title": "Magia", "content": "La magia cuesta.", "activation_mode": "always"},
        {"title": "Torre", "content": "Torre vacía.", "keywords": "faro"},
    ]
    bad = save_book(alice.client, entries=entries, photo=("invalid.png", b"invalid", "image/png"))
    assert bad.status_code == 400
    assert alice.client.get("/api/lorebooks/").json() == []
    created = save_book(alice.client, entries=entries, photo=("faro.gif", b"GIF89aIMAGE", "image/gif"))
    assert created.status_code == 200, created.text
    book = created.json()
    uploaded = tmp_path / "lorebooks" / book["image_url"].split("/")[-1]
    assert uploaded.read_bytes() == b"GIF89aIMAGE"
    assert book["entries_count"] == 2
    url = f"/api/lorebooks/{book['id']}"
    stored = alice.client.get(f"{url}/entries").json()
    assert [entry["title"] for entry in stored] == ["Magia", "Torre"]
    assert stored[1]["keywords"] == "faro"
    forbidden = save_book(bob.client, entries=[], lorebook_id=book["id"])
    assert forbidden.status_code == 403
    saved = save_book(alice.client, entries=[{**stored[1], "keywords": None}], lorebook_id=book["id"])
    assert saved.status_code == 200, saved.text
    assert saved.json()["image_url"] == book["image_url"]
    remaining = alice.client.get(f"{url}/entries").json()
    assert len(remaining) == 1 and remaining[0]["id"] == stored[1]["id"] and remaining[0]["keywords"] is None
    assert alice.client.delete(url).status_code == 200
    assert not uploaded.exists()


def test_chat_persists_context_for_each_variant(alice, make_chat, fake_llm):
    entries = [
        {"title": "Magia", "content": "La magia cuesta.", "activation_mode": "always"},
        {"title": "Faro", "content": "La torre está vacía.", "keywords": "faro"},
        {"title": "Bosque", "content": "El bosque está lejos.", "keywords": "bosque"},
    ]
    book = save_book(alice.client, entries=entries).json()
    chat = make_chat(alice)
    base = f"/api/chats/{chat}"
    assert alice.client.post(f"{base}/lorebooks", json={"lorebook_id": book["id"]}).status_code == 201
    alice.client.post(f"{base}/messages", json={"content": "Vamos al faro."})
    sent = alice.client.post(f"{base}/messages", json={"content": "¿Quién vive allí?"})
    version = sse_events(sent)[-1]["message"]
    trace = version["variants"][0]["lorebook_trace"]
    assert [entry["title"] for entry in trace] == ["Magia", "Faro"]
    assert trace[1]["message_offset"] == 1
    assert "La torre está vacía." in fake_llm.system_prompts[-1]
    assert "El bosque está lejos." not in fake_llm.system_prompts[-1]

    stored_entries = alice.client.get(f"/api/lorebooks/{book['id']}/entries").json()
    stored_entries[1]["title"] = "Faro actualizado"
    assert save_book(alice.client, entries=stored_entries, lorebook_id=book["id"]).status_code == 200
    retry = alice.client.post(f"{base}/messages/{version['id']}/swipe")
    assert sse_events(retry)[-1]["message"]["variants"][0]["lorebook_trace"][1]["title"] == "Faro actualizado"
    messages = alice.client.get(f"{base}/messages").json()
    variants = next(message["variants"] for message in messages if message["id"] == version["id"])
    assert variants[0]["lorebook_trace"] == trace
    assert variants[1]["lorebook_trace"][1]["title"] == "Faro actualizado"


def test_editor_saves_own_character_links_atomically(alice, bob, make_character):
    current = make_character(alice)
    replacement = make_character(alice)
    foreign = make_character(bob)

    def save(name, changes, book_id=None):
        form = {"draft": json.dumps({"name": name, "entries": [], "character_links": changes})}
        if book_id:
            form["lorebook_id"] = book_id
        return alice.client.post("/api/lorebooks/editor", data=form)

    def linked(book_id):
        return {item["id"] for item in alice.client.get(f"/api/lorebooks/{book_id}/characters").json()}

    created = save("Costa", {str(current): True})
    assert created.status_code == 200, created.text
    book = created.json()
    book_id = book["id"]
    assert linked(book_id) == {str(current)}
    denied = save("Nombre descartado", {str(current): False, str(foreign): True}, book_id)
    assert denied.status_code == 422
    assert linked(book_id) == {str(current)}
    assert alice.client.get("/api/lorebooks/").json()[0]["name"] == "Costa"
    updated = save("Costa actualizada", {str(current): False, str(replacement): True}, book_id)
    assert updated.status_code == 200, updated.text
    assert linked(book_id) == {str(replacement)}
    assert save("Costa actualizada", {str(replacement): True}, book_id).status_code == 200
    assert len(alice.client.get(f"/api/lorebooks/{book_id}/characters").json()) == 1


def test_lorebook_actions_depend_on_owner_and_character_link(alice, bob, make_character):
    character_id = make_character(alice)
    created = alice.client.post("/api/lorebooks/", json={"name": "Guía", "visibility": "public"}).json()
    book_id = created["id"]
    assert set(created["actions"]) == {"edit", "delete"}
    public_book = bob.client.get("/api/lorebooks/?scope=public").json()[0]
    assert public_book["actions"] == {}

    candidates = alice.client.get("/api/lorebooks/", params={"include_public": True, "character_id": character_id}).json()
    action = candidates[0]["actions"]["link"]
    assert action == {"href": f"/api/characters/{character_id}", "method": "PATCH"}

    editor_char = alice.client.get("/api/characters/", params={"mine": True, "lorebook_editor": book_id}).json()[0]
    edit = created["actions"]["edit"]
    assert editor_char["lorebook_actions"] == {"link": edit}
    assert bob.client.get("/api/characters/", params={"lorebook_editor": book_id}).status_code == 403

    assert alice.client.request(action["method"], action["href"], json={"lorebook_links": {book_id: True}}).is_success
    linked = alice.client.get(f"/api/characters/{character_id}/lorebooks").json()[0]
    assert linked["actions"]["unlink"] == action
    assert "link" not in linked["actions"]
    editor_char = alice.client.get("/api/characters/", params={"mine": True, "lorebook_editor": book_id}).json()[0]
    assert editor_char["lorebook_actions"] == {"unlink": edit}
    assert alice.client.request(action["method"], action["href"], json={"lorebook_links": {book_id: False}}).is_success
    assert alice.client.get(f"/api/characters/{character_id}/lorebooks").json() == []
