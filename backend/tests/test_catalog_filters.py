"""Filtros de la interfaz: etiquetas del catálogo y pestañas de Lorebooks."""
import pytest

from app.models.character import Character, VisibilityEnum
from app.models.character_lorebook import CharacterLorebook
from app.models.character_tag import CharacterTag
from app.models.lorebook import Lorebook
from app.models.lorebook_entry import LorebookEntry
from app.models.tag import Tag
from tests.conftest import _save
from tests.helpers import error_code


# --- Catálogo: filtro por etiqueta ---------------------------------------------------------

def test_characters_can_be_filtered_by_tag(alice, bob):
    terror, anime = Tag(name="Terror"), Tag(name="Anime")
    faro = Character(user_id=alice.id, name="Faro", visibility=VisibilityEnum.public)
    bruja = Character(user_id=bob.id, name="Bruja", visibility=VisibilityEnum.public)
    secreto = Character(user_id=bob.id, name="Secreto", visibility=VisibilityEnum.private)
    sin_etiqueta = Character(user_id=alice.id, name="Herrero")
    _save(terror, anime, faro, bruja, secreto, sin_etiqueta)
    _save(
        CharacterTag(character_id=faro.id, tag_id=terror.id),
        CharacterTag(character_id=bruja.id, tag_id=terror.id),
        CharacterTag(character_id=bruja.id, tag_id=anime.id),
        CharacterTag(character_id=secreto.id, tag_id=terror.id),
    )

    def names(**params):
        return {c["name"] for c in alice.client.get("/api/characters/", params=params).json()}

    assert names(tag_id=str(terror.id)) == {"Faro", "Bruja"}  # nunca el privado de Bob
    assert names(tag_id=str(anime.id)) == {"Bruja"}
    assert names(tag_id=str(terror.id), q="faro") == {"Faro"}  # se combina con la búsqueda


# --- Lorebooks: pestañas -------------------------------------------------------------------

@pytest.fixture
def library(alice, bob):
    mine_used = Lorebook(user_id=alice.id, name="Mundo usado")
    mine_unused = Lorebook(user_id=alice.id, name="Borrador", visibility=VisibilityEnum.public)
    bob_public = Lorebook(user_id=bob.id, name="Atlas de Bob", visibility=VisibilityEnum.public)
    bob_unlisted = Lorebook(user_id=bob.id, name="Oculto de Bob", visibility=VisibilityEnum.unlisted)
    bob_private = Lorebook(user_id=bob.id, name="Privado de Bob")
    character = Character(user_id=alice.id, name="Faro")
    _save(mine_used, mine_unused, bob_public, bob_unlisted, bob_private, character)
    _save(CharacterLorebook(character_id=character.id, lorebook_id=mine_used.id))
    _save(*[LorebookEntry(lorebook_id=lb.id, content=f"Entrada de {lb.name}", chroma_id=f"c-{lb.id}")
            for lb in (bob_public, bob_unlisted, bob_private)])
    return {lb.name: lb.id for lb in (mine_used, mine_unused, bob_public, bob_unlisted, bob_private)}


def _names(client, **params):
    return [lb["name"] for lb in client.get("/api/lorebooks/", params=params).json()]


def test_lorebook_tabs(alice, library):
    assert _names(alice.client, scope="mine") == ["Borrador", "Mundo usado"]
    assert _names(alice.client, scope="linked") == ["Mundo usado"]
    # Globales: los públicos de todos; nunca los no listados ni los privados
    assert _names(alice.client, scope="public") == ["Atlas de Bob", "Borrador"]


def test_lorebook_tabs_combine_with_search(alice, library):
    assert _names(alice.client, scope="public", q="atlas") == ["Atlas de Bob"]


def test_invalid_scope_is_rejected(alice):
    assert alice.client.get("/api/lorebooks/", params={"scope": "todos"}).status_code == 422


def test_selector_without_scope_keeps_working(alice, library):
    """El selector del formulario de personaje sigue usando include_public."""
    assert _names(alice.client, include_public=True) == ["Atlas de Bob", "Borrador", "Mundo usado"]


# --- Lectura de entradas de lorebooks ajenos -----------------------------------------------

@pytest.mark.parametrize("name", ["Atlas de Bob", "Oculto de Bob"])
def test_entries_of_usable_lorebooks_can_be_read(alice, library, name):
    resp = alice.client.get(f"/api/lorebooks/{library[name]}/entries")
    assert resp.status_code == 200
    assert [e["content"] for e in resp.json()] == [f"Entrada de {name}"]


def test_entries_of_private_lorebooks_stay_hidden(alice, library):
    resp = alice.client.get(f"/api/lorebooks/{library['Privado de Bob']}/entries")
    assert resp.status_code == 404
    assert error_code(resp) == "LOREBOOK_NOT_FOUND"


def test_reading_does_not_allow_editing(alice, library):
    lorebook_id = library["Atlas de Bob"]
    resp = alice.client.post(f"/api/lorebooks/{lorebook_id}/entries", json={"content": "Intruso", "keywords": "x"})
    assert resp.status_code == 403
    assert alice.client.patch(f"/api/lorebooks/{lorebook_id}", json={"name": "Mío"}).status_code == 403
