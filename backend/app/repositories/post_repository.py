import uuid
from typing import Optional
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
    # 1. Delete likes
    likes = session.exec(select(PostLike).where(PostLike.post_id == post.id)).all()
    for l in likes:
        session.delete(l)
    session.commit()
        
    # 2. Delete comments (child comments first to avoid FK constraint)
    comments = session.exec(select(PostComment).where(PostComment.post_id == post.id)).all()
    bot_replies = [c for c in comments if c.parent_comment_id is not None]
    top_comments = [c for c in comments if c.parent_comment_id is None]
    
    for c in bot_replies:
        session.delete(c)
    session.commit()

    for c in top_comments:
        session.delete(c)
    session.commit()

    # 3. Delete post
    session.delete(post)
    session.commit()


# ── Comments ───────────────────────────────────────────────────────────────

def create_comment(session: Session, comment: PostComment) -> PostComment:
    session.add(comment)
    session.commit()
    session.refresh(comment)
    return comment


def get_comments_by_post(session: Session, post_id: uuid.UUID, viewer_id: uuid.UUID | None = None) -> list[PostComment]:
    stmt = select(PostComment).where(PostComment.post_id == post_id).order_by(PostComment.created_at.asc())
    if viewer_id is None:
        return list(session.exec(stmt).all())
    author_id = func.coalesce(PostComment.author_user_id, Persona.user_id)
    stmt = stmt.outerjoin(Persona, PostComment.persona_id == Persona.id).where(
        author_id.is_(None) | visible_authors(session, viewer_id, author_id),
    )
    comments = session.exec(stmt).all()
    visible_ids = {comment.id for comment in comments}
    return [comment for comment in comments if comment.parent_comment_id is None or comment.parent_comment_id in visible_ids]


def get_comment(session: Session, comment_id: uuid.UUID) -> Optional[PostComment]:
    return session.get(PostComment, comment_id)


def delete_comment(session: Session, comment: PostComment) -> None:
    # Delete child bot replies first
    child_comments = session.exec(
        select(PostComment).where(PostComment.parent_comment_id == comment.id)
    ).all()
    for child in child_comments:
        session.delete(child)
    session.commit()
        
    session.delete(comment)
    session.commit()


# ── Likes ──────────────────────────────────────────────────────────────────

def get_like_count(session: Session, post_id: uuid.UUID) -> int:
    stmt = select(PostLike).where(PostLike.post_id == post_id)
    return len(list(session.exec(stmt).all()))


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
    stmt = select(PostComment).where(PostComment.post_id == post_id)
    return len(list(session.exec(stmt).all()))
