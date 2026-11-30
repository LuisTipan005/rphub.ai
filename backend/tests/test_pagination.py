"""Paginación de los listados de personajes, chats y lorebooks."""
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import event

from app.core.pagination import MAX_PAGE_SIZE
from app.db.postgres import engine
from app.models.character import Character, VisibilityEnum
from app.models.chat import Chat
from app.models.lorebook import Lorebook
from app.models.lorebook_entry import LorebookEntry
from app.models.persona import Persona
from app.models.tag import Tag
from app.models.character_tag import CharacterTag
from tests.conftest import _save

BASE_TIME = datetime(2026, 1, 1)


def _characters(owner, names, visibility=VisibilityEnum.public, start_minute=0):
    """Crea personajes con created_at creciente: el último de la lista es el más nuevo."""
    chars = [
        Character(user_id=owner.id, name=name, visibility=visibility,
                  created_at=BASE_TIME + timedelta(minutes=start_minute + i))
        for i, name in enumerate(names)
    ]
    _save(*chars)
    return chars


def _all_pages(client, url, limit, **params):
    """Recorre todas las páginas como lo hace el frontend: hasta que una llega incompleta."""
    items, offset = [], 0
    while True:
        resp = client.get(url, params={**params, "limit": limit, "offset": offset})
        assert resp.status_code == 200, resp.text
        page = resp.json()
        items.extend(page)
        if len(page) < limit:
            return items
        offset += limit


@contextmanager
def count_queries():
    statements = []
    listener = lambda *args: statements.append(args[2])  # noqa: E731
    event.listen(engine, "before_cursor_execute", listener)
    try:
        yield statements
    finally:
        event.remove(engine, "before_cursor_execute", listener)


# --- Límites ---------------------------------------------------------------------------

@pytest.mark.parametrize("url", ["/api/characters/", "/api/chats/", "/api/lorebooks/"])
@pytest.mark.parametrize("params", [{"limit": 0}, {"limit": MAX_PAGE_SIZE + 1}, {"offset": -1}])
def test_page_bounds_are_validated(alice, url, params):
    assert alice.client.get(url, params=params).status_code == 422


def test_default_page_size_is_capped(alice):
    _characters(alice, [f"p{i:03}" for i in range(60)])
    assert len(alice.client.get("/api/characters/").json()) == 50


# --- Personajes ------------------------------------------------------------------------

def test_character_pages_cover_everything_once_newest_first(alice, bob):
    _characters(alice, ["a1", "a2", "a3"], start_minute=0)
    _characters(bob, ["b1", "b2"], start_minute=10)
    _characters(bob, ["oculto"], visibility=VisibilityEnum.private, start_minute=20)

    names = [c["name"] for c in _all_pages(alice.client, "/api/characters/", limit=2)]

    assert names == ["b2", "b1", "a3", "a2", "a1"]  # sin el privado de Bob


def test_mine_lists_only_own_characters_of_any_visibility(alice, bob):
    _characters(alice, ["mio-publico"])
    _characters(alice, ["mio-privado"], visibility=VisibilityEnum.private, start_minute=1)
    _characters(bob, ["ajeno"], start_minute=2)

    names = {c["name"] for c in alice.client.get("/api/characters/", params={"mine": True}).json()}
    assert names == {"mio-publico", "mio-privado"}


def test_search_matches_name_and_descriptions_case_insensitive(alice):
    _save(
        Character(user_id=alice.id, name="Guardiana del Faro"),
        Character(user_id=alice.id, name="Pirata", short_description="Teme a los faros"),
        Character(user_id=alice.id, name="Bruja", description="Vive lejos del FARO"),
        Character(user_id=alice.id, name="Herrero"),
    )
    names = {c["name"] for c in alice.client.get("/api/characters/", params={"q": "faro"}).json()}
    assert names == {"Guardiana del Faro", "Pirata", "Bruja"}


def test_search_treats_wildcards_literally(alice):
    _characters(alice, ["50%_off", "500 off", "5_0"])
    names = {c["name"] for c in alice.client.get("/api/characters/", params={"q": "%_"}).json()}
    assert names == {"50%_off"}


def test_search_does_not_reveal_other_users_private_characters(alice, bob):
    _characters(bob, ["Secreto"], visibility=VisibilityEnum.private)
    assert alice.client.get("/api/characters/", params={"q": "Secreto"}).json() == []


def test_character_tags_are_loaded_without_one_query_per_character(alice):
    tag = Tag(name="misterio")
    _save(tag)
    few = _characters(alice, ["c1", "c2"])
    many = _characters(alice, [f"m{i}" for i in range(10)], start_minute=5)
    _save(*[CharacterTag(character_id=c.id, tag_id=tag.id) for c in few + many])

    with count_queries() as small:
        assert len(alice.client.get("/api/characters/", params={"limit": 2}).json()) == 2
    with count_queries() as large:
        page = alice.client.get("/api/characters/", params={"limit": 12}).json()

    assert all(c["tags"] == [{"id": str(tag.id), "name": "misterio"}] for c in page)
    assert len(large) == len(small)


# --- Chats -----------------------------------------------------------------------------

def _chats(user, character, persona, count, start_minute=0):
    chats = [
        Chat(user_id=user.id, character_id=character.id, persona_id=persona.id, model="m",
             created_at=BASE_TIME + timedelta(minutes=start_minute + i))
        for i in range(count)
    ]
    _save(*chats)
    return chats


def test_chat_pages_and_filters(alice, bob):
    [faro, bruja] = _characters(alice, ["Faro", "Bruja"])
    viajero, sombra = Persona(user_id=alice.id, name="Viajero"), Persona(user_id=alice.id, name="Sombra")
    bob_persona = Persona(user_id=bob.id, name="Roberto")
    _save(viajero, sombra, bob_persona)
    con_faro = _chats(alice, faro, viajero, 3)
    con_bruja = _chats(alice, bruja, sombra, 2, start_minute=10)
    _chats(bob, faro, bob_persona, 2, start_minute=20)  # de Bob: nunca aparecen

    all_ids = [c["id"] for c in _all_pages(alice.client, "/api/chats/", limit=2)]
    newest_first = [str(c.id) for c in reversed(con_faro + con_bruja)]
    assert all_ids == newest_first

    by_character = alice.client.get("/api/chats/", params={"character_id": str(faro.id)}).json()
    assert {c["id"] for c in by_character} == {str(c.id) for c in con_faro}

    by_both = alice.client.get(
        "/api/chats/", params={"character_id": str(bruja.id), "persona_id": str(sombra.id), "limit": 1}
    ).json()
    assert [c["id"] for c in by_both] == [str(con_bruja[-1].id)]  # el más reciente

    assert alice.client.get("/api/chats/", params={"persona_id": str(bob_persona.id)}).json() == []


# --- Lorebooks -------------------------------------------------------------------------

def test_lorebook_pages_are_sorted_by_name_with_entry_counts(alice, bob):
    books = [Lorebook(user_id=alice.id, name=name) for name in ["Delta", "alfa", "Charlie", "Bravo"]]
    public_from_bob = Lorebook(user_id=bob.id, name="Eco", visibility=VisibilityEnum.public)
    _save(*books, public_from_bob)
    _save(*[LorebookEntry(lorebook_id=books[0].id, content=f"e{i}", chroma_id=f"d{i}") for i in range(3)])

    own = _all_pages(alice.client, "/api/lorebooks/", limit=3)
    assert [lb["name"] for lb in own] == ["alfa", "Bravo", "Charlie", "Delta"]  # sin distinguir mayúsculas
    assert {lb["name"]: lb["entries_count"] for lb in own}["Delta"] == 3

    with_public = _all_pages(alice.client, "/api/lorebooks/", limit=2, include_public=True)
    assert "Eco" in [lb["name"] for lb in with_public]
    assert len(with_public) == 5


def test_lorebook_entry_counts_do_not_load_every_entry(alice):
    few = [Lorebook(user_id=alice.id, name=f"f{i}") for i in range(2)]
    many = [Lorebook(user_id=alice.id, name=f"m{i:02}") for i in range(10)]
    _save(*few, *many)
    _save(*[LorebookEntry(lorebook_id=lb.id, content="x", chroma_id=f"{lb.id}") for lb in few + many])

    with count_queries() as small:
        alice.client.get("/api/lorebooks/", params={"limit": 2})
    with count_queries() as large:
        alice.client.get("/api/lorebooks/", params={"limit": 12})

    assert len(large) == len(small)
