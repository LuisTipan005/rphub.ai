import uuid

from app.api import account_safety
from app.models.account_safety import ParentalControl
from app.models.post import Post
from app.models.post_comment import PostComment
from tests.conftest import PASSWORD

ROOT = "/api/account-safety"


def create(client, resource, **data):
    response = client.post(f"/api/{resource}/", json=data)
    assert response.is_success, response.text
    return response.json()["id"]


def test_blocks_are_mutual_and_reversible(alice, bob, make_user, session):
    carol = make_user("carol")
    alice_character = create(alice.client, "characters", name="Alice", visibility="public")
    bob_character = create(bob.client, "characters", name="Bob", visibility="public")
    book = create(bob.client, "lorebooks", name="Bob's lore", visibility="public")
    mission = create(bob.client, "scenarios", name="Bob's mission", visibility="unlisted", opening_scenario="Start.")
    carol_character = create(carol.client, "characters", name="Carol", visibility="public")
    bob_persona = create(bob.client, "personas", name="Bob persona")
    bob_post = Post(character_id=uuid.UUID(bob_character), content="Post de Bob.")
    carol_post = Post(character_id=uuid.UUID(carol_character), content="Post de Carol.")
    hidden_comment = PostComment(
        post_id=carol_post.id, persona_id=uuid.UUID(bob_persona),
        author_user_id=bob.id, content="Comentario de Bob.",
    )
    reply = PostComment(post_id=carol_post.id, parent_comment_id=hidden_comment.id, is_bot_reply=True, content="Respuesta.")
    session.add_all([bob_post, carol_post])
    session.commit()
    session.add(hidden_comment)
    session.commit()
    session.add(reply)
    session.commit()

    alice_persona = create(alice.client, "personas", name="Alice persona")
    chat = create(alice.client, "chats", character_id=bob_character, persona_id=alice_persona)
    assert alice.client.get("/api/chats/").json()[0]["character_name"] == "Bob"

    assert alice.client.post(f"{ROOT}/blocks", json={"username": "alice"}).status_code == 400
    assert alice.client.post(f"{ROOT}/blocks", json={"username": "bob"}).status_code == 201
    assert alice.client.post(f"{ROOT}/blocks", json={"username": "bob"}).status_code == 201
    assert alice.client.get(f"{ROOT}/blocks").json() == [{"id": str(bob.id), "username": "bob"}]
    assert bob.client.get(f"{ROOT}/blocks").json() == []
    ids = [item["id"] for item in alice.client.get("/api/characters/?public_only=true").json()]
    assert bob_character not in ids and alice_character in ids and carol_character in ids
    assert bob.client.get(f"/api/characters/{alice_character}").status_code == 404
    recent = alice.client.get("/api/chats/").json()
    assert len(recent) == 1 and recent[0]["id"] == chat
    assert recent[0]["character_name"] is None and recent[0]["character_avatar_url"] is None
    assert alice.client.get(f"/api/characters/{bob_character}/posts").status_code == 404
    assert alice.client.post(f"/api/posts/{bob_post.id}/likes").status_code == 404
    assert alice.client.get(f"/api/posts/{carol_post.id}/comments").json() == []
    assert carol.client.get(f"/api/posts/{carol_post.id}/comments").json()[0]["content"] == "Comentario de Bob."
    assert bob.client.delete(f"/api/personas/{bob_persona}").is_success
    assert alice.client.get(f"/api/posts/{carol_post.id}/comments").json() == []
    assert alice.client.get("/api/lorebooks/?scope=public").json() == []
    assert alice.client.get(f"/api/lorebooks/{book}/entries").status_code == 404
    assert alice.client.get(f"/api/scenarios/{mission}").status_code == 404
    assert alice.client.delete(f"{ROOT}/blocks/{bob.id}").status_code == 204
    assert bob.client.get(f"/api/characters/{alice_character}").status_code == 200
    assert alice.client.get(f"/api/scenarios/{mission}").status_code == 200
    assert alice.client.get("/api/chats/").json()[0]["character_name"] == "Bob"


def test_parental_restrictions_apply_on_other_sessions(alice, bob, login_again, make_chat, session):
    own = create(alice.client, "characters", name="Mine", visibility="public")
    foreign = create(bob.client, "characters", name="Other", visibility="public")
    own_actions = alice.client.get(f"/api/characters/{own}").json()["actions"]
    assert own_actions == {
        "edit": {"href": f"/api/characters/{own}", "method": "PATCH"},
        "delete": {"href": f"/api/characters/{own}", "method": "DELETE"},
        "start_chat": {"href": "/api/chats/", "method": "POST"},
    }
    foreign_actions = alice.client.get(f"/api/characters/{foreign}").json()["actions"]
    assert foreign_actions == {"start_chat": own_actions["start_chat"]}
    persona = create(alice.client, "personas", name="Viajero")
    chat = make_chat(alice)
    with login_again(alice) as other_device:
        controls = {"enabled": True, "password": PASSWORD, "new_pin": "183507", "restrict_community": True, "restrict_generation": True}
        assert alice.client.put(f"{ROOT}/parental", json=controls).json() == {
            "enabled": True, "restrict_community": True, "restrict_generation": True,
        }
        stored = session.get(ParentalControl, alice.id)
        assert stored.pin_hash != "183507"
        characters = other_device.get("/api/characters/?public_only=true").json()
        assert [item["id"] for item in characters] == [own]
        assert set(characters[0]["actions"]) == {"edit", "delete"}
        assert other_device.get(f"/api/characters/{foreign}").status_code == 404
        assert other_device.post("/api/chats/", json={"character_id": own, "persona_id": persona}).status_code == 403
        assert other_device.post(f"/api/chats/{chat}/messages", json={"content": "Hola"}).status_code == 403
        assert other_device.get(f"/api/chats/{chat}/messages").status_code == 200
        assert other_device.put(f"{ROOT}/parental", json={"enabled": False, "password": PASSWORD}).status_code == 400
        assert other_device.put(f"{ROOT}/parental", json={"enabled": False, "current_pin": "183507"}).json()["enabled"] is False
        assert other_device.get(f"/api/characters/{foreign}").status_code == 200


def test_parental_wrong_pin_locks_account(alice):
    assert alice.client.put(f"{ROOT}/parental", json={
        "enabled": True, "password": PASSWORD, "new_pin": "246810", "restrict_generation": True,
    }).status_code == 200
    for _ in range(5):
        assert alice.client.put(f"{ROOT}/parental", json={"enabled": False, "current_pin": "111111"}).status_code == 400
    denied = alice.client.put(f"{ROOT}/parental", json={"enabled": False, "current_pin": "246810"})
    assert denied.status_code == 429
    assert int(denied.headers["Retry-After"]) > 0


def test_problem_reports_are_private_and_support_can_resolve(alice, bob, monkeypatch):
    monkeypatch.setattr(account_safety, "SUPPORT_ADMIN_USER_IDS", {bob.id})
    assert alice.client.post(f"{ROOT}/reports", json={"subject": "   ", "description": "No funciona."}).status_code == 422
    response = alice.client.post(f"{ROOT}/reports", json={"subject": "No abre el perfil", "description": "Ocurre al pulsar en el avatar."})
    assert response.status_code == 201
    report = response.json()
    assert report["resolved"] is False and "user_id" not in report
    assert alice.client.get(f"{ROOT}/reports").json() == [report]
    assert bob.client.get(f"{ROOT}/reports").json() == []
    assert alice.client.get(f"{ROOT}/support/access").json() == {"can_review": False}
    assert alice.client.get(f"{ROOT}/support/reports").status_code == 403
    assert alice.client.patch(f"{ROOT}/support/reports/{report['id']}", json={"resolved": True}).status_code == 403
    assert bob.client.get(f"{ROOT}/support/access").json() == {"can_review": True}
    assert bob.client.get(f"{ROOT}/support/reports?resolved=false").json()[0]["user_id"] == str(alice.id)
    assert bob.client.patch(f"{ROOT}/support/reports/{report['id']}", json={"resolved": True}).status_code == 200
    assert alice.client.get(f"{ROOT}/reports").json()[0]["resolved"] is True


def test_report_notifies_authorized_support_and_tracks_reads_per_recipient(alice, bob, make_user, monkeypatch):
    carol = make_user("carol")
    monkeypatch.setattr(account_safety, "SUPPORT_ADMIN_USER_IDS", {bob.id, carol.id})
    feed = f"{ROOT}/support/notifications"
    assert bob.client.get(feed).json() == {"unread_count": 0, "items": []}
    submitted = alice.client.post(f"{ROOT}/reports", json={
        "subject": "No se abre un chat", "description": "El problema ocurre al seleccionar una conversación.",
    })
    assert submitted.status_code == 201, submitted.text
    report = submitted.json()
    direct = f"{ROOT}/support/reports/{report['id']}"
    read = f"{feed}/{report['id']}/read"

    assert alice.client.get(feed).status_code == 403
    assert alice.client.get(direct).status_code == 403
    assert alice.client.put(read).status_code == 403
    item = {"report_id": report["id"], "subject": report["subject"], "read": False}
    assert bob.client.get(feed).json() == {"unread_count": 1, "items": [item]}
    assert bob.client.get(direct).json() == {**report, "user_id": str(alice.id)}
    assert bob.client.put(read).status_code == 204
    assert bob.client.put(read).status_code == 204
    assert bob.client.get(feed).json() == {"unread_count": 0, "items": [{**item, "read": True}]}
    assert carol.client.get(feed).json() == {"unread_count": 1, "items": [item]}


def test_report_author_receives_resolution_and_can_open_own_report(alice, bob, make_user, monkeypatch):
    carol = make_user("carol")
    monkeypatch.setattr(account_safety, "SUPPORT_ADMIN_USER_IDS", {bob.id})
    report = alice.client.post(f"{ROOT}/reports", json={
        "subject": "Problema en el editor", "description": "El selector no responde al hacer clic.",
    }).json()
    report_id = report["id"]
    edit = f"{ROOT}/support/reports/{report_id}"
    detail = f"{ROOT}/reports/{report_id}"
    feed = f"{ROOT}/notifications"
    read = f"{feed}/{report_id}/resolved/read"
    assert alice.client.get(feed).json() == {"unread_count": 0, "items": []}
    assert bob.client.patch(edit, json={"resolved": True}).status_code == 200
    item = {"report_id": report_id, "subject": report["subject"], "read": False, "kind": "resolved"}
    assert alice.client.get(feed).json() == {"unread_count": 1, "items": [item]}
    assert alice.client.get(detail).json() == {**report, "resolved": True}
    assert carol.client.get(detail).status_code == 404
    assert carol.client.put(read).status_code == 404
    assert alice.client.put(read).status_code == 204
    assert bob.client.patch(edit, json={"resolved": True}).status_code == 200
    assert alice.client.get(feed).json() == {"unread_count": 0, "items": [{**item, "read": True}]}
    assert bob.client.patch(edit, json={"resolved": False}).status_code == 200
    assert alice.client.get(feed).json()["unread_count"] == 0
    assert bob.client.patch(edit, json={"resolved": True}).status_code == 200
    assert alice.client.get(feed).json() == {"unread_count": 1, "items": [item]}
