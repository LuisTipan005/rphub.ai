import uuid
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlmodel import Session

from app.db.postgres import get_session
from app.core.security import get_current_user
from app.core.pagination import Page, page_params
from app.core.rate_limit import limit_llm
from app.models.user import User
from app.models.character import Character
from app.models.persona import Persona
from app.models.post import Post
from app.schemas.post_schema import (
    FeedPostRead, PostAuthor, PostCreate, PostRead,
    PostCommentCreate, PostCommentRead,
)
from app.repositories import post_repository as repo
from app.services.post_service import generate_status_post, create_comment_and_bot_reply
from app.services.account_access import author_is_visible, ensure_generation_allowed

router = APIRouter(tags=["posts"])


def _enrich_post(post, session: Session, user_id: uuid.UUID) -> PostRead:
    """Convert Post ORM -> PostRead with computed fields."""
    return PostRead(
        id=post.id,
        character_id=post.character_id,
        post_type=post.post_type,
        content=post.content,
        source_chat_id=post.source_chat_id,
        created_at=post.created_at,
        like_count=repo.get_like_count(session, post.id),
        user_has_liked=repo.user_has_liked(session, post.id, user_id),
        comment_count=repo.get_comment_count(session, post.id),
    )


def _enrich_comment(comment, session: Session) -> PostCommentRead:
    persona_name = None
    persona_avatar_url = None
    if comment.persona_id:
        persona = session.get(Persona, comment.persona_id)
        if persona:
            persona_name = persona.name
            persona_avatar_url = persona.avatar_url
    return PostCommentRead(
        id=comment.id,
        post_id=comment.post_id,
        persona_id=comment.persona_id,
        parent_comment_id=comment.parent_comment_id,
        content=comment.content,
        is_bot_reply=comment.is_bot_reply,
        created_at=comment.created_at,
        persona_name=persona_name,
        persona_avatar_url=persona_avatar_url,
    )


# ── Character Posts ───────────────────────────────────────────────────────

@router.get("/characters/{character_id}/posts", response_model=list[PostRead])
def list_posts(
    character_id: uuid.UUID,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    character = session.get(Character, character_id)
    if not character:
        raise HTTPException(status_code=404, detail="Personaje no encontrado")
    if not author_is_visible(session, current_user.id, character.user_id):
        raise HTTPException(status_code=404, detail="Personaje no encontrado")
    if character.visibility == "private" and character.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="No tienes acceso a este personaje")
    posts_with_stats = repo.get_posts_with_stats_by_character(session, character_id, current_user.id)
    return [
        PostRead(
            id=item["post"].id,
            character_id=item["post"].character_id,
            post_type=item["post"].post_type,
            content=item["post"].content,
            source_chat_id=item["post"].source_chat_id,
            created_at=item["post"].created_at,
            like_count=item["like_count"],
            user_has_liked=item["user_has_liked"],
            comment_count=item["comment_count"]
        ) for item in posts_with_stats
    ]


@router.post("/characters/{character_id}/posts", response_model=PostRead, status_code=status.HTTP_201_CREATED, dependencies=[Depends(limit_llm)])
def create_post(
    character_id: uuid.UUID,
    body: PostCreate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    character = session.get(Character, character_id)
    if not character:
        raise HTTPException(status_code=404, detail="Personaje no encontrado")
    if character.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Solo el autor del personaje puede generar publicaciones")
    ensure_generation_allowed(session, current_user.id)
    post = generate_status_post(
        session=session,
        character=character,
        user_id=current_user.id,
        chat_id=body.chat_id,
        model=body.model,
    )
    return _enrich_post(post, session, current_user.id)


def _get_visible_post(session: Session, post_id: uuid.UUID, user_id: uuid.UUID) -> tuple[Post, Character]:
    """El post y su personaje, si el usuario puede verlo: los posts de un personaje
    privado solo los ve su autor. Para los demás responde 404, como si no existiera,
    para no revelar que hay un post detrás de ese id."""
    post = repo.get_post(session, post_id)
    character = session.get(Character, post.character_id) if post else None
    if (not post or not character
            or not author_is_visible(session, user_id, character.user_id)
            or (character.visibility == "private" and character.user_id != user_id)):
        raise HTTPException(status_code=404, detail="Publicación no encontrada")
    return post, character


@router.get("/posts/feed", response_model=list[FeedPostRead])
def get_feed(
    mine: bool = Query(False, description="Solo las publicaciones de tus personajes"),
    page: Page = Depends(page_params),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """El feed: publicaciones de todos los personajes en una sola petición, paginadas."""
    return [
        FeedPostRead(
            **PostRead.model_validate(item["post"]).model_dump(exclude={"like_count", "user_has_liked", "comment_count"}),
            like_count=item["like_count"],
            user_has_liked=item["user_has_liked"],
            comment_count=item["comment_count"],
            character=PostAuthor.model_validate(item["character"], from_attributes=True),
        )
        for item in repo.get_feed(session, current_user.id, page, mine=mine)
    ]


@router.get("/posts/{post_id}", response_model=PostRead)
def get_post(
    post_id: uuid.UUID,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    post, _ = _get_visible_post(session, post_id, current_user.id)
    return _enrich_post(post, session, current_user.id)


@router.delete("/posts/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_post(
    post_id: uuid.UUID,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    post = repo.get_post(session, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Publicación no encontrada")
    character = session.get(Character, post.character_id)
    if not character or character.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Solo el autor del personaje puede borrar publicaciones")
    repo.delete_post(session, post)


# ── Comments ──────────────────────────────────────────────────────────────

@router.get("/posts/{post_id}/comments", response_model=list[PostCommentRead])
def list_comments(
    post_id: uuid.UUID,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    _get_visible_post(session, post_id, current_user.id)
    comments = repo.get_comments_by_post(session, post_id, viewer_id=current_user.id)
    return [_enrich_comment(c, session) for c in comments]


@router.post("/posts/{post_id}/comments", response_model=list[PostCommentRead], status_code=status.HTTP_201_CREATED, dependencies=[Depends(limit_llm)])
def add_comment(
    post_id: uuid.UUID,
    body: PostCommentCreate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    post, character = _get_visible_post(session, post_id, current_user.id)
    persona = session.get(Persona, body.persona_id)
    if not persona or persona.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Persona no encontrada")

    ensure_generation_allowed(session, current_user.id)
    user_comment, bot_comment = create_comment_and_bot_reply(
        session=session,
        post=post,
        character=character,
        persona=persona,
        comment_content=body.content,
        user_id=current_user.id,
        chat_id=body.chat_id,
    )
    return [_enrich_comment(user_comment, session), _enrich_comment(bot_comment, session)]


@router.delete("/posts/{post_id}/comments/{comment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_comment(
    post_id: uuid.UUID,
    comment_id: uuid.UUID,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    comment = repo.get_comment(session, comment_id)
    if not comment or comment.post_id != post_id:
        raise HTTPException(status_code=404, detail="Comentario no encontrado")
    if comment.is_bot_reply:
        raise HTTPException(status_code=403, detail="Las respuestas del personaje no se pueden borrar")
    if comment.persona_id:
        persona = session.get(Persona, comment.persona_id)
        if not persona or persona.user_id != current_user.id:
            raise HTTPException(status_code=403, detail="Solo puedes borrar tus propios comentarios")
    else:
        # Comentario de una persona ya eliminada: no tiene autor que lo reclame.
        # Solo el autor del personaje puede retirarlo de su post.
        post = repo.get_post(session, post_id)
        character = session.get(Character, post.character_id) if post else None
        if not character or character.user_id != current_user.id:
            raise HTTPException(status_code=403, detail="Solo puedes borrar tus propios comentarios")
    repo.delete_comment(session, comment)


# ── Likes ─────────────────────────────────────────────────────────────────

@router.post("/posts/{post_id}/likes", status_code=status.HTTP_204_NO_CONTENT)
def like_post(
    post_id: uuid.UUID,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    _get_visible_post(session, post_id, current_user.id)
    repo.add_like(session, post_id, current_user.id)


@router.delete("/posts/{post_id}/likes", status_code=status.HTTP_204_NO_CONTENT)
def unlike_post(
    post_id: uuid.UUID,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    _get_visible_post(session, post_id, current_user.id)
    repo.remove_like(session, post_id, current_user.id)
