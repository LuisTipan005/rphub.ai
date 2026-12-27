import uuid
from typing import Optional
from sqlalchemy import delete
from sqlmodel import Session, exists, func, select
from sqlalchemy.exc import IntegrityError
from app.core.pagination import Page, paginate
from app.models.character import Character, VisibilityEnum
from app.models.post import Post
from app.models.persona import Persona
from app.services.account_access import visible_authors
from app.models.post_comment import PostComment
from app.models.post_like import PostLike


# ── Posts ──────────────────────────────────────────────────────────────────

def create_post(session: Session, post: Post) -> Post:
    session.add(post)
    session.commit()
    session.refresh(post)
    return post


def get_posts_by_character(session: Session, character_id: uuid.UUID, limit: int = 50) -> list[Post]:
    stmt = (
        select(Post)
        .where(Post.character_id == character_id)
        .order_by(Post.created_at.desc())
        .limit(limit)
    )
    return list(session.exec(stmt).all())

def get_posts_with_stats_by_character(session: Session, character_id: uuid.UUID, user_id: uuid.UUID, limit: int = 50) -> list[dict]:
    posts = get_posts_by_character(session, character_id, limit)
    if not posts:
        return []
    
    post_ids = [p.id for p in posts]
    
    likes = session.exec(select(PostLike).where(PostLike.post_id.in_(post_ids))).all()
    comments = session.exec(select(PostComment).where(PostComment.post_id.in_(post_ids))).all()
    
    like_counts = {pid: 0 for pid in post_ids}
    user_liked = {pid: False for pid in post_ids}
    for l in likes:
        like_counts[l.post_id] += 1
        if l.user_id == user_id:
            user_liked[l.post_id] = True
            
    comment_counts = {pid: 0 for pid in post_ids}
    for c in comments:
        comment_counts[c.post_id] += 1
        
    result = []
    for p in posts:
        result.append({
            "post": p,
            "like_count": like_counts[p.id],
            "user_has_liked": user_liked[p.id],
            "comment_count": comment_counts[p.id]
        })
    return result


def get_feed(session: Session, user_id: uuid.UUID, page: Page, mine: bool = False) -> list[dict]:
    """Publicaciones, las más nuevas primero, con su personaje y sus contadores, en una sola
    consulta. `mine`: las de los personajes del usuario; si no, las de los personajes públicos
    de autores que el usuario puede ver."""
    likes = select(func.count()).select_from(PostLike).where(PostLike.post_id == Post.id).correlate(Post).scalar_subquery()
    comments = select(func.count()).select_from(PostComment).where(PostComment.post_id == Post.id).correlate(Post).scalar_subquery()
    liked = exists().where(PostLike.post_id == Post.id, PostLike.user_id == user_id).correlate(Post)
    statement = (
        select(Post, Character, likes, liked, comments)
        .join(Character, Character.id == Post.character_id)
    )
    if mine:
        statement = statement.where(Character.user_id == user_id)
    else:
        statement = statement.where(
            Character.visibility == VisibilityEnum.public,
            visible_authors(session, user_id, Character.user_id),
        )
    statement = paginate(statement.order_by(Post.created_at.desc(), Post.id.desc()), page)
    return [
        {"post": post, "character": character, "like_count": like_count, "user_has_liked": user_has_liked, "comment_count": comment_count}
        for post, character, like_count, user_has_liked, comment_count in session.exec(statement).all()
    ]


def get_post(session: Session, post_id: uuid.UUID) -> Optional[Post]:
    return session.get(Post, post_id)


def delete_post(session: Session, post: Post) -> None:
    post_id = post.id
    session.exec(select(Post.id).where(Post.id == post_id).with_for_update()).one_or_none()
    session.execute(delete(PostLike).where(PostLike.post_id == post_id))
    session.execute(delete(PostComment).where(PostComment.post_id == post_id))
    session.execute(delete(Post).where(Post.id == post_id))
    session.commit()


# ── Comments ───────────────────────────────────────────────────────────────

def create_comment(session: Session, comment: PostComment) -> PostComment:
    session.add(comment)
    session.commit()
    session.refresh(comment)
    return comment


def get_comments_by_post(
    session: Session, post_id: uuid.UUID, viewer_id: uuid.UUID,
) -> list[tuple[PostComment, str | None, str | None]]:
    author_id = func.coalesce(PostComment.author_user_id, Persona.user_id)
    stmt = (
        select(PostComment, Persona.name, Persona.avatar_url)
        .outerjoin(Persona, PostComment.persona_id == Persona.id)
        .where(PostComment.post_id == post_id, author_id.is_(None) | visible_authors(session, viewer_id, author_id))
        .order_by(PostComment.created_at.asc())
    )
    rows = session.exec(stmt).all()
    visible_ids = {comment.id for comment, _, _ in rows}
    return [
        (comment, name, avatar_url) for comment, name, avatar_url in rows
        if comment.parent_comment_id is None or comment.parent_comment_id in visible_ids
    ]


def get_comment(session: Session, comment_id: uuid.UUID) -> Optional[PostComment]:
    return session.get(PostComment, comment_id)


def delete_comment(session: Session, comment: PostComment) -> None:
    session.execute(delete(PostComment).where(
        (PostComment.id == comment.id) | (PostComment.parent_comment_id == comment.id),
    ))
    session.commit()


# ── Likes ──────────────────────────────────────────────────────────────────

def get_like_count(session: Session, post_id: uuid.UUID) -> int:
    return session.exec(select(func.count()).select_from(PostLike).where(PostLike.post_id == post_id)).one()


def user_has_liked(session: Session, post_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    stmt = select(PostLike).where(
        PostLike.post_id == post_id,
        PostLike.user_id == user_id,
    )
    return session.exec(stmt).first() is not None


def add_like(session: Session, post_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    """Returns True if like was added, False if already liked (idempotent)."""
    existing = session.exec(
        select(PostLike).where(PostLike.post_id == post_id, PostLike.user_id == user_id)
    ).first()
    if existing:
        return False
    like = PostLike(post_id=post_id, user_id=user_id)
    session.add(like)
    try:
        session.commit()
        return True
    except IntegrityError:
        session.rollback()
        return False


def remove_like(session: Session, post_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    """Returns True if like was removed, False if it did not exist."""
    existing = session.exec(
        select(PostLike).where(PostLike.post_id == post_id, PostLike.user_id == user_id)
    ).first()
    if not existing:
        return False
    session.delete(existing)
    session.commit()
    return True


def get_comment_count(session: Session, post_id: uuid.UUID) -> int:
    return session.exec(select(func.count()).select_from(PostComment).where(PostComment.post_id == post_id)).one()


def get_comment_contexts(
    session: Session, user_id: uuid.UUID, character_ids: set[uuid.UUID],
) -> dict[uuid.UUID, tuple[uuid.UUID, uuid.UUID]]:
    """Pick one usable chat per character, preferring the default persona."""
    from app.models.chat import Chat
    from app.models.message import Message
    from app.models.message_variant import MessageVariant, VariantStatusEnum
    from app.services.message_service import MAX_HISTORY_MESSAGES

    if not character_ids:
        return {}
    chats = (
        select(Chat.id, Chat.character_id, Chat.persona_id, Chat.created_at, Persona.is_default)
        .join(Persona, Persona.id == Chat.persona_id)
        .where(
            Chat.user_id == user_id, Persona.user_id == user_id,
            Chat.character_id.in_(character_ids), Chat.scenario_id.is_(None), Chat.is_archived.is_(False),
        )
        .subquery()
    )
    history = (
        select(
            Message.id, Message.chat_id, Message.is_initial, Message.is_pinned,
            func.row_number().over(partition_by=Message.chat_id, order_by=Message.position.desc()).label("rank"),
        )
        .join(chats, chats.c.id == Message.chat_id)
        .subquery()
    )
    eligible = (
        select(history.c.chat_id)
        .join(MessageVariant, MessageVariant.message_id == history.c.id)
        .where(
            (history.c.rank <= MAX_HISTORY_MESSAGES) | history.c.is_initial | history.c.is_pinned,
            MessageVariant.is_active.is_(True), MessageVariant.status != VariantStatusEnum.pending,
            MessageVariant.content != "",
        )
        .group_by(history.c.chat_id)
        .having(func.count(func.distinct(history.c.id)) >= 2)
        .subquery()
    )
    rows = session.exec(
        select(chats.c.character_id, chats.c.id, chats.c.persona_id)
        .join(eligible, eligible.c.chat_id == chats.c.id)
        .order_by(chats.c.is_default.desc(), chats.c.created_at.desc(), chats.c.id)
    )
    contexts = {}
    for character_id, chat_id, persona_id in rows:
        contexts.setdefault(character_id, (chat_id, persona_id))
    return contexts
