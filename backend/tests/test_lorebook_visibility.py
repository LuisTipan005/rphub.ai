"""Publicar lorebooks: el dueño elige la visibilidad y los demás pueden encontrar los públicos."""
import pytest

from app.models.character import VisibilityEnum

PRIVATE, PUBLIC, UNLISTED = VisibilityEnum.private, VisibilityEnum.public, VisibilityEnum.unlisted


def test_new_lorebook_is_private_by_default(alice):
    resp = alice.client.post("/api/lorebooks/", json={"name": "Mi mundo"})
    assert resp.status_code == 201 and resp.json()["visibility"] == "private"


@pytest.mark.parametrize("visibility", ["private", "unlisted", "public"])
def test_owner_can_create_with_visibility(alice, visibility):
    resp = alice.client.post("/api/lorebooks/", json={"name": "Mundo", "visibility": visibility})
    assert resp.status_code == 201 and resp.json()["visibility"] == visibility


def test_invalid_visibility_is_rejected(alice):
    assert alice.client.post("/api/lorebooks/", json={"name": "Mundo", "visibility": "todos"}).status_code == 422


def test_owner_can_publish_and_unpublish(alice):
    lorebook_id = alice.client.post("/api/lorebooks/", json={"name": "Mundo"}).json()["id"]

    resp = alice.client.patch(f"/api/lorebooks/{lorebook_id}", json={"visibility": "public"})
    assert resp.status_code == 200 and resp.json()["visibility"] == "public"

    resp = alice.client.patch(f"/api/lorebooks/{lorebook_id}", json={"visibility": "private"})
    assert resp.status_code == 200 and resp.json()["visibility"] == "private"


def test_explicit_null_does_not_break_required_fields(alice):
    lorebook_id = alice.client.post("/api/lorebooks/", json={"name": "Mundo", "visibility": "public"}).json()["id"]
    resp = alice.client.patch(f"/api/lorebooks/{lorebook_id}", json={"name": None, "visibility": None})
    assert resp.status_code == 200
    assert resp.json()["name"] == "Mundo" and resp.json()["visibility"] == "public"


def test_other_user_cannot_change_visibility(alice, bob):
    lorebook_id = alice.client.post("/api/lorebooks/", json={"name": "Mundo"}).json()["id"]
    assert bob.client.patch(f"/api/lorebooks/{lorebook_id}", json={"visibility": "public"}).status_code == 403


def test_default_listing_only_shows_own_lorebooks(alice, bob, make_lorebook):
    make_lorebook(alice, PUBLIC)
    own = make_lorebook(bob, PRIVATE)
    ids = [lb["id"] for lb in bob.client.get("/api/lorebooks/").json()]
    assert ids == [str(own)]


def test_listing_with_public_shows_others_public_but_not_private_or_unlisted(alice, bob, make_lorebook):
    public = make_lorebook(alice, PUBLIC)
    make_lorebook(alice, PRIVATE)
    make_lorebook(alice, UNLISTED)
    own_private = make_lorebook(bob, PRIVATE)

    ids = {lb["id"] for lb in bob.client.get("/api/lorebooks/?include_public=true").json()}
    assert ids == {str(public), str(own_private)}


def test_published_lorebook_can_be_linked_by_others(alice, bob, make_character):
    lorebook_id = alice.client.post("/api/lorebooks/", json={"name": "Mundo"}).json()["id"]
    character_id = make_character(bob)
    assert bob.client.post(f"/api/characters/{character_id}/lorebooks/{lorebook_id}").status_code == 404

    alice.client.patch(f"/api/lorebooks/{lorebook_id}", json={"visibility": "public"})
    assert bob.client.post(f"/api/characters/{character_id}/lorebooks/{lorebook_id}").status_code == 200


def test_lorebook_search_filters_before_pagination_and_respects_visibility(alice, bob):
    for owner, name, visibility in (
        (alice, "Archivo", "private"),
        (alice, "Faro interior", "private"),
        (bob, "Faro público", "public"),
        (bob, "Faro privado", "private"),
    ):
        created = owner.client.post("/api/lorebooks/", json={"name": name, "visibility": visibility})
        assert created.status_code == 201, created.text

    params = {"q": " FARO ", "include_public": True, "limit": 1}
    first = alice.client.get("/api/lorebooks/", params=params)
    second = alice.client.get("/api/lorebooks/", params={**params, "offset": 1})
    third = alice.client.get("/api/lorebooks/", params={**params, "offset": 2})
    assert [first.status_code, second.status_code, third.status_code] == [200, 200, 200]
    assert [book["name"] for book in first.json() + second.json()] == ["Faro interior", "Faro público"]
    assert third.json() == []


def test_chat_lorebook_details_hide_the_name_when_access_is_revoked(alice, bob, make_chat):
    chat_id = make_chat(alice)
    book = bob.client.post("/api/lorebooks/", json={"name": "Mundo", "visibility": "public"}).json()
    url = f"/api/chats/{chat_id}/lorebooks"
    assert alice.client.post(url, json={"lorebook_id": book["id"]}).status_code == 201
    [link] = alice.client.get(url).json()
    assert link["lorebook_name"] == "Mundo"
    assert bob.client.patch(f"/api/lorebooks/{book['id']}", json={"visibility": "private"}).status_code == 200
    [link] = alice.client.get(url).json()
    assert link["lorebook_name"] is None
    assert bob.client.get(url).status_code == 404
