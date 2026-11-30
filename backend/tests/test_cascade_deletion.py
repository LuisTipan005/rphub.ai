"""Borrar un personaje o una persona borra también sus chats y todo lo que cuelga de ellos.

conftest activa las claves foráneas en SQLite, así que un borrado que dejara filas
huérfanas fallaría aquí igual que en PostgreSQL.
"""
import uuid
from dataclasses import dataclass

import pytest
from sqlmodel import Session, func, select

from app.db.postgres import engine
from app.models.character import Character, VisibilityEnum
from app.models.character_lorebook import CharacterLorebook
from app.models.character_tag import CharacterTag
from app.models.chat import Chat
from app.models.chat_lorebook import ChatLorebook
from app.models.lorebook import Lorebook
from app.models.memory import Memory
from app.models.message import Message, RoleEnum
from app.models.message_variant import MessageVariant
from app.models.persona import Persona
from app.models.post import Post
from app.models.post_comment import PostComment
from app.models.post_like import PostLike
from app.models.tag import Tag
from app.repositories import chroma_repository
from tests.conftest import _save


@pytest.fixture
def purged_chats(monkeypatch) -> list[str]:
    """Registra los chats cuyas memorias se borran de ChromaDB."""
    purged: list[str] = []
    monkeypatch.setattr(chroma_repository, "delete_memories_by_chat", purged.append)
    return purged


def _count(model, *conditions) -> int:
    with Session(engine) as s:
        return s.exec(select(func.count()).select_from(model).where(*conditions)).one()


def _get(model, id_):
    with Session(engine) as s:
        return s.get(model, id_)


def _chat_with_contents(user_id, character_id, persona_id, lorebook_id) -> uuid.UUID:
    chat = Chat(user_id=user_id, character_id=character_id, persona_id=persona_id, model="test-model")
    message = Message(chat_id=chat.id, role=RoleEnum.user, position=0)
    _save(
        chat,
        message,
        MessageVariant(message_id=message.id, content="hola"),
        Memory(chat_id=chat.id, importance_level=1, chroma_id=str(uuid.uuid4())),
        ChatLorebook(chat_id=chat.id, lorebook_id=lorebook_id),
    )
    return chat.id


@dataclass
class World:
    character_id: uuid.UUID
    alice_persona_id: uuid.UUID
    bob_persona_id: uuid.UUID
    alice_chat_id: uuid.UUID
    bob_chat_id: uuid.UUID
    post_id: uuid.UUID
    lorebook_id: uuid.UUID
    tag_id: uuid.UUID
    bob_comment_id: uuid.UUID


@pytest.fixture
def world(alice, bob) -> World:
    """Personaje público de Alice con chats de Alice y de Bob, un post con un comentario de Bob,
    la respuesta del bot y un like, más un lorebook y una etiqueta vinculados."""
    character = Character(user_id=alice.id, name="Faro", visibility=VisibilityEnum.public)
    alice_persona = Persona(user_id=alice.id, name="Alicia")
    bob_persona = Persona(user_id=bob.id, name="Roberto")
    lorebook = Lorebook(user_id=alice.id, name="Mundo", visibility=VisibilityEnum.private)
    tag = Tag(name="misterio")
    _save(character, alice_persona, bob_persona, lorebook, tag)
    _save(
        CharacterLorebook(character_id=character.id, lorebook_id=lorebook.id),
        CharacterTag(character_id=character.id, tag_id=tag.id),
    )

    alice_chat_id = _chat_with_contents(alice.id, character.id, alice_persona.id, lorebook.id)
    bob_chat_id = _chat_with_contents(bob.id, character.id, bob_persona.id, lorebook.id)

    post = Post(character_id=character.id, content="La luz se apagó.", source_chat_id=alice_chat_id)
    _save(post)
    bob_comment = PostComment(post_id=post.id, persona_id=bob_persona.id, content="¿Qué pasó?")
    _save(bob_comment)
    _save(
        PostComment(post_id=post.id, parent_comment_id=bob_comment.id, content="Nadie lo sabe.", is_bot_reply=True),
        PostLike(post_id=post.id, user_id=bob.id),
    )
    return World(
        character_id=character.id, alice_persona_id=alice_persona.id, bob_persona_id=bob_persona.id,
        alice_chat_id=alice_chat_id, bob_chat_id=bob_chat_id, post_id=post.id,
        lorebook_id=lorebook.id, tag_id=tag.id, bob_comment_id=bob_comment.id,
    )


# --- Personaje ------------------------------------------------------------------------

def test_deletion_impact_counts_own_and_other_users_chats(alice, world):
    resp = alice.client.get(f"/api/characters/{world.character_id}/deletion-impact")
    assert resp.status_code == 200
    assert resp.json() == {"own_chats": 1, "other_users_chats": 1, "posts": 1}


def test_only_the_author_can_see_the_deletion_impact(bob, world):
    assert bob.client.get(f"/api/characters/{world.character_id}/deletion-impact").status_code == 403


def test_deleting_a_character_deletes_everything_that_depends_on_it(alice, world, purged_chats):
    assert alice.client.delete(f"/api/characters/{world.character_id}").status_code == 200

    chat_ids = [world.alice_chat_id, world.bob_chat_id]
    assert _get(Character, world.character_id) is None
    assert _count(Chat, Chat.id.in_(chat_ids)) == 0  # también el chat de Bob
    assert _count(Message) == 0
    assert _count(MessageVariant) == 0
    assert _count(Memory) == 0
    assert _count(ChatLorebook) == 0
    assert _count(Post) == 0
    assert _count(PostComment) == 0
    assert _count(PostLike) == 0
    assert _count(CharacterLorebook) == 0
    assert _count(CharacterTag) == 0
    assert sorted(purged_chats) == sorted(str(c) for c in chat_ids)


def test_deleting_a_character_keeps_lorebooks_tags_and_personas(alice, world, purged_chats):
    alice.client.delete(f"/api/characters/{world.character_id}")

    assert _get(Lorebook, world.lorebook_id) is not None
    assert _get(Tag, world.tag_id) is not None
    assert _get(Persona, world.alice_persona_id) is not None
    assert _get(Persona, world.bob_persona_id) is not None


def test_others_cannot_delete_a_character(bob, world, purged_chats):
    assert bob.client.delete(f"/api/characters/{world.character_id}").status_code == 403
    assert _get(Character, world.character_id) is not None
    assert purged_chats == []


def test_deleting_a_character_without_chats_or_posts_still_works(alice, make_character, purged_chats):
    character_id = make_character(alice)
    assert alice.client.delete(f"/api/characters/{character_id}").status_code == 200
    assert _get(Character, character_id) is None


# --- Persona --------------------------------------------------------------------------

def test_persona_deletion_impact(bob, world):
    resp = bob.client.get(f"/api/personas/{world.bob_persona_id}/deletion-impact")
    assert resp.status_code == 200
    assert resp.json() == {"chats": 1}


def test_cannot_see_impact_of_someone_elses_persona(alice, world):
    assert alice.client.get(f"/api/personas/{world.bob_persona_id}/deletion-impact").status_code == 404


def test_deleting_a_persona_deletes_its_chats_and_keeps_its_comments_anonymous(bob, world, purged_chats):
    assert bob.client.delete(f"/api/personas/{world.bob_persona_id}").status_code == 200

    assert _get(Persona, world.bob_persona_id) is None
    assert _get(Chat, world.bob_chat_id) is None
    assert _count(Memory, Memory.chat_id == world.bob_chat_id) == 0
    assert purged_chats == [str(world.bob_chat_id)]

    comment = _get(PostComment, world.bob_comment_id)
    assert comment is not None and comment.persona_id is None
    # El chat de Alice con el mismo personaje no se toca
    assert _get(Chat, world.alice_chat_id) is not None


# --- Chat suelto ----------------------------------------------------------------------

def test_deleting_a_chat_keeps_the_feed_post_that_came_from_it(alice, world, purged_chats):
    assert alice.client.delete(f"/api/chats/{world.alice_chat_id}").status_code == 200

    post = _get(Post, world.post_id)
    assert post is not None and post.source_chat_id is None
    assert _get(Chat, world.alice_chat_id) is None
