"""Feed: todas las publicaciones en una petición, con su personaje y sus contadores.

Antes el frontend pedía los posts personaje a personaje (una petición por cada uno).
"""
from datetime import datetime, timedelta, timezone

from sqlalchemy import event

from app.db.postgres import engine
from app.models.account_safety import UserBlock
from app.models.character import Character, VisibilityEnum
from app.models.persona import Persona
from app.models.post import Post
from app.models.post_comment import PostComment
from app.models.post_like import PostLike
from tests.conftest import _save

T0 = datetime(2026, 6, 1, 12, 0, tzinfo=timezone.utc)


def _character(owner, name="Faro", visibility=VisibilityEnum.public):
    character = Character(user_id=owner.id, name=name, visibility=visibility)
    _save(character)
    return character


def _post(character, content="La luz se apagó.", minutes=0):
    post = Post(character_id=character.id, content=content, created_at=T0 + timedelta(minutes=minutes))
    _save(post)
    return post


def _feed(user, **params):
    resp = user.client.get("/api/posts/feed", params=params)
    assert resp.status_code == 200, resp.text
    return resp.json()


def test_el_feed_junta_los_posts_de_todos_los_personajes_publicos_del_mas_nuevo_al_mas_viejo(alice, bob):
    faro, mar = _character(alice, "Faro"), _character(bob, "Mar")
    old = _post(faro, "viejo", minutes=0)
    new = _post(mar, "nuevo", minutes=5)
    middle = _post(faro, "medio", minutes=3)

    feed = _feed(alice)

    assert [p["id"] for p in feed] == [str(new.id), str(middle.id), str(old.id)]
    assert feed[0]["character"] == {"id": str(mar.id), "name": "Mar", "avatar_url": None, "visibility": "public"}


def test_los_personajes_privados_y_no_listados_no_salen_en_el_feed_de_otros(alice, bob):
    _post(_character(alice, "Privado", VisibilityEnum.private))
    _post(_character(alice, "No listado", VisibilityEnum.unlisted))
    visible = _post(_character(alice, "Público"))

    assert [p["id"] for p in _feed(bob)] == [str(visible.id)]


def test_mine_devuelve_solo_los_posts_de_mis_personajes_sean_privados_o_no(alice, bob):
    private = _post(_character(alice, "Privado", VisibilityEnum.private), minutes=1)
    public = _post(_character(alice, "Público"), minutes=2)
    _post(_character(bob, "Ajeno"))

    assert [p["id"] for p in _feed(alice, mine=True)] == [str(public.id), str(private.id)]
    # Los de otros no ven los míos privados aunque pidan mine
    assert _feed(bob, mine=True)[0]["character"]["name"] == "Ajeno"
    assert len(_feed(bob, mine=True)) == 1


def test_los_contadores_y_mi_me_gusta_son_los_del_post_correcto(alice, bob):
    liked, plain = _post(_character(alice, "A"), minutes=2), _post(_character(alice, "B"), minutes=1)
    persona = Persona(user_id=bob.id, name="Roberto")
    _save(persona)
    _save(PostLike(post_id=liked.id, user_id=alice.id), PostLike(post_id=liked.id, user_id=bob.id))
    _save(*[PostComment(post_id=liked.id, persona_id=persona.id, content=f"c{i}") for i in range(3)])

    mine_view = {p["id"]: p for p in _feed(alice)}
    bob_view = {p["id"]: p for p in _feed(bob)}

    assert (mine_view[str(liked.id)]["like_count"], mine_view[str(liked.id)]["comment_count"]) == (2, 3)
    assert mine_view[str(liked.id)]["user_has_liked"] is True
    assert (mine_view[str(plain.id)]["like_count"], mine_view[str(plain.id)]["comment_count"]) == (0, 0)
    assert mine_view[str(plain.id)]["user_has_liked"] is False
    assert bob_view[str(liked.id)]["user_has_liked"] is True


def test_paginacion_sin_repetidos_ni_huecos(alice):
    character = _character(alice)
    posts = [_post(character, f"post {i}", minutes=i) for i in range(5)]
    expected = [str(p.id) for p in reversed(posts)]

    pages = [_feed(alice, limit=2, offset=offset) for offset in (0, 2, 4)]

    assert [len(p) for p in pages] == [2, 2, 1]
    assert [p["id"] for page in pages for p in page] == expected


def test_los_autores_bloqueados_no_salen_en_el_feed(alice, bob):
    mine, theirs = _post(_character(alice, "A")), _post(_character(bob, "B"))
    _save(UserBlock(blocker_id=alice.id, blocked_id=bob.id))

    # El bloqueo funciona en los dos sentidos: cada uno solo ve lo suyo
    assert [p["id"] for p in _feed(alice)] == [str(mine.id)]
    assert [p["id"] for p in _feed(bob)] == [str(theirs.id)]


def test_el_feed_hace_las_mismas_consultas_con_1_o_con_20_posts(alice):
    character = _character(alice)

    def queries_for_feed() -> int:
        counter = []
        def count(*_args): counter.append(1)
        event.listen(engine, "before_cursor_execute", count)
        try:
            _feed(alice)
        finally:
            event.remove(engine, "before_cursor_execute", count)
        return len(counter)

    _post(character)
    with_one = queries_for_feed()
    for i in range(19):
        _post(character, f"post {i}", minutes=i)
    assert queries_for_feed() == with_one


def test_feed_actions_depend_on_the_viewer_and_current_state(alice, bob, make_chat, session):
    from app.models.chat import Chat
    from app.models.character import Character, VisibilityEnum
    from app.models.post import Post

    chat_id = make_chat(alice)
    chat = session.get(Chat, chat_id)
    character = session.get(Character, chat.character_id)
    character.visibility = VisibilityEnum.public
    post = Post(character_id=character.id, content="Publicación de prueba.")
    session.add_all([character, post])
    session.commit()
    post_id, persona_id = str(post.id), str(chat.persona_id)
    session.close()

    assert alice.client.get("/api/posts/feed").json()[0]["actions"].keys() == {"like", "delete"}
    assert bob.client.get("/api/posts/feed").json()[0]["actions"].keys() == {"like"}

    assert alice.client.post(f"/api/chats/{chat_id}/messages", json={"content": "Hola"}).is_success
    actions = alice.client.get("/api/posts/feed").json()[0]["actions"]
    assert actions["comment"] == {
        "href": f"/api/posts/{post_id}/comments", "method": "POST", "chat_id": str(chat_id), "persona_id": persona_id,
    }
    assert alice.client.post(actions["like"]["href"]).is_success
    actions = alice.client.get(f"/api/posts/{post_id}").json()["actions"]
    assert "like" not in actions
    assert alice.client.delete(actions["unlike"]["href"]).is_success
    assert "like" in alice.client.get(f"/api/posts/{post_id}").json()["actions"]
