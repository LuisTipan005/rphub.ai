"""Permisos del feed: posts de personajes privados y borrado de comentarios."""
import uuid

import pytest

from app.models.character import Character, VisibilityEnum
from app.models.persona import Persona
from app.models.post import Post
from app.models.post_comment import PostComment
from tests.conftest import _save


def _post(owner, visibility):
    character = Character(user_id=owner.id, name="Faro", visibility=visibility)
    _save(character)
    post = Post(character_id=character.id, content="La luz se apagó.")
    _save(post)
    return post.id


# --- Posts de personajes privados ---------------------------------------------------------

@pytest.mark.parametrize("method, path", [
    ("get", "/api/posts/{id}"),
    ("get", "/api/posts/{id}/comments"),
    ("post", "/api/posts/{id}/likes"),
    ("delete", "/api/posts/{id}/likes"),
])
def test_private_character_posts_are_invisible_to_others(alice, bob, method, path):
    post_id = _post(alice, VisibilityEnum.private)
    url = path.format(id=post_id)

    assert getattr(bob.client, method)(url).status_code == 404
    assert getattr(alice.client, method)(url).status_code in (200, 204)


def test_cannot_comment_on_a_private_character_post(alice, bob):
    post_id = _post(alice, VisibilityEnum.private)
    persona = Persona(user_id=bob.id, name="Roberto")
    _save(persona)

    resp = bob.client.post(
        f"/api/posts/{post_id}/comments",
        json={"persona_id": str(persona.id), "chat_id": str(uuid.uuid4()), "content": "Hola"},
    )
    assert resp.status_code == 404


@pytest.mark.parametrize("visibility", [VisibilityEnum.public, VisibilityEnum.unlisted])
def test_public_and_unlisted_posts_are_visible(alice, bob, visibility):
    post_id = _post(alice, visibility)

    assert bob.client.get(f"/api/posts/{post_id}").status_code == 200
    assert bob.client.post(f"/api/posts/{post_id}/likes").status_code == 204
    assert bob.client.get(f"/api/posts/{post_id}").json()["like_count"] == 1


# --- Borrado de comentarios ---------------------------------------------------------------

def test_anonymous_comment_can_only_be_deleted_by_the_character_author(alice, bob):
    """Un comentario sin persona (su persona se eliminó) no era de nadie: cualquiera lo borraba."""
    post_id = _post(alice, VisibilityEnum.public)
    comment = PostComment(post_id=post_id, persona_id=None, content="Hola desde una persona borrada")
    _save(comment)
    url = f"/api/posts/{post_id}/comments/{comment.id}"

    assert bob.client.delete(url).status_code == 403
    assert alice.client.delete(url).status_code == 204


def test_comment_author_can_delete_it_and_others_cannot(alice, bob, make_user):
    carol = make_user("carol")
    post_id = _post(alice, VisibilityEnum.public)
    persona = Persona(user_id=bob.id, name="Roberto")
    _save(persona)
    comment = PostComment(post_id=post_id, persona_id=persona.id, content="Hola")
    _save(comment)
    _save(PostComment(post_id=post_id, parent_comment_id=comment.id, content="Respuesta", is_bot_reply=True))
    url = f"/api/posts/{post_id}/comments/{comment.id}"

    assert carol.client.delete(url).status_code == 403
    assert bob.client.delete(url).status_code == 204
    assert bob.client.get(f"/api/posts/{post_id}/comments").json() == []  # y su respuesta del bot


def test_bot_replies_cannot_be_deleted_directly(alice):
    post_id = _post(alice, VisibilityEnum.public)
    reply = PostComment(post_id=post_id, content="Respuesta", is_bot_reply=True)
    _save(reply)

    assert alice.client.delete(f"/api/posts/{post_id}/comments/{reply.id}").status_code == 403
