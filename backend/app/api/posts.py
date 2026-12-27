import uuid
from fastapi import APIRouter, Depends, Request, Response, HTTPException, Query, status
from sqlmodel import Session

from app.db.postgres import get_session
from app.core.security import get_current_user
from app.core.pagination import LINK_PAGINATION_RESPONSE, Page, linked_page, page_params
from app.core.rate_limit import limit_llm
from app.models.user import User
from app.models.character import Character
from app.models.persona import Persona
from app.models.post import Post
from app.schemas.post_schema import (
    FeedPostRead, PostAction, PostAuthor, PostCreate, PostRead,
    PostCommentCreate, PostCommentRead,
)
from app.repositories import post_repository as repo
from app.services.post_service import generate_status_post, create_comment_and_bot_reply
from app.services.account_access import author_is_visible, ensure_generation_allowed, generation_allowed

router = APIRouter(tags=["posts"])


def _with_actions(request: Request, post: PostRead, *, owned: bool, comment_context=None) -> PostRead:
    post_id = str(post.id)
    liked = post.user_has_liked
    actions = {
        "unlike" if liked else "like": PostAction(
            href=request.url_for("unlike_post" if liked else "like_post", post_id=post_id).path,
            method="DELETE" if liked else "POST",
        ),
    }
    if owned:
        actions["delete"] = PostAction(href=request.url_for("delete_post", post_id=post_id).path, method="DELETE")
    if comment_context:
        chat_id, persona_id = comment_context
        actions["comment"] = PostAction(
            href=request.url_for("add_comment", post_id=post_id).path,
            method="POST", chat_id=chat_id, persona_id=persona_id,
        )
    return post.model_copy(update={"actions": actions})


def _comment_contexts(session: Session, user_id: uuid.UUID, character_ids: set[uuid.UUID]):
    return repo.get_comment_contexts(session, user_id, character_ids) if generation_allowed(session, user_id) else {}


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


def _enrich_comment(comment, persona_name: str | None = None, persona_avatar_url: str | None = None) -> PostCommentRead:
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
    request: Request,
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
    context = _comment_contexts(session, current_user.id, {character_id}).get(character_id)
    return [
        _with_actions(request, PostRead(
            id=item["post"].id,
            character_id=item["post"].character_id,
            post_type=item["post"].post_type,
            content=item["post"].content,
            source_chat_id=item["post"].source_chat_id,
            created_at=item["post"].created_at,
            like_count=item["like_count"],
            user_has_liked=item["user_has_liked"],
            comment_count=item["comment_count"]
        ), owned=character.user_id == current_user.id, comment_context=context) for item in posts_with_stats
    ]


@router.post("/characters/{character_id}/posts", response_model=PostRead, status_code=status.HTTP_201_CREATED, dependencies=[Depends(limit_llm)])
def create_post(
    request: Request,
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
    return _with_actions(
        request, _enrich_post(post, session, current_user.id), owned=True,
        comment_context=_comment_contexts(session, current_user.id, {character_id}).get(character_id),
    )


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


@router.get("/posts/feed", response_model=list[FeedPostRead], responses=LINK_PAGINATION_RESPONSE)
def get_feed(
    request: Request,
    response: Response,
    mine: bool = Query(False, description="Solo las publicaciones de tus personajes"),
    page: Page = Depends(page_params),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """El feed: publicaciones de todos los personajes en una sola petición, paginadas."""
    rows = repo.get_feed(session, current_user.id, page.with_lookahead(), mine=mine)
    page_rows = linked_page(request, response, page, rows)
    contexts = _comment_contexts(session, current_user.id, {item["character"].id for item in page_rows})
    return [
        _with_actions(request, FeedPostRead(
            **PostRead.model_validate(item["post"]).model_dump(exclude={"like_count", "user_has_liked", "comment_count"}),
            like_count=item["like_count"],
            user_has_liked=item["user_has_liked"],
            comment_count=item["comment_count"],
            character=PostAuthor.model_validate(item["character"], from_attributes=True),
        ), owned=item["character"].user_id == current_user.id, comment_context=contexts.get(item["character"].id))
        for item in page_rows
    ]


@router.get("/posts/{post_id}", response_model=PostRead)
def get_post(
    request: Request,
    post_id: uuid.UUID,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    post, character = _get_visible_post(session, post_id, current_user.id)
    return _with_actions(
        request, _enrich_post(post, session, current_user.id), owned=character.user_id == current_user.id,
        comment_context=_comment_contexts(session, current_user.id, {character.id}).get(character.id),
    )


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
    return [_enrich_comment(comment, name, avatar_url) for comment, name, avatar_url in comments]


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
    persona_name, persona_avatar_url = persona.name, persona.avatar_url
    user_comment, bot_comment = create_comment_and_bot_reply(
        session=session,
        post=post,
        character=character,
        persona=persona,
        comment_content=body.content,
        user_id=current_user.id,
        chat_id=body.chat_id,
    )
    return [_enrich_comment(user_comment, persona_name, persona_avatar_url), _enrich_comment(bot_comment)]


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
