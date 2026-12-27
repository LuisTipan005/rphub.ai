import uuid
from sqlalchemy import delete, func, or_
from sqlalchemy.orm import selectinload
from sqlmodel import Session, select
from app.models.character import Character, VisibilityEnum
from app.services.account_access import author_is_visible, visible_authors
from app.models.character_lorebook import CharacterLorebook
from app.models.character_tag import CharacterTag
from app.models.chat import Chat
from app.models.post import Post
from app.models.post_comment import PostComment
from app.models.post_like import PostLike
from app.models.tag import Tag
from app.schemas.character_schema import CharacterCreate, CharacterDeletionImpact, CharacterUpdate
from app.services import chat_cleanup, lorebook_service
from app.repositories import character_repository
from app.core.exceptions import AppException
from app.core.pagination import Page, like_pattern, paginate

def create_character(session: Session, user_id: uuid.UUID, character_in: CharacterCreate) -> Character:
    char_data = character_in.model_dump(exclude={"tag_ids", "lorebook_ids"})
    new_char = Character(**char_data, user_id=user_id)

    lorebook_ids = list(dict.fromkeys(character_in.lorebook_ids))
    lorebook_service.ensure_usable_lorebooks(session, user_id, lorebook_ids)
    new_char.character_lorebooks = [CharacterLorebook(lorebook_id=book_id) for book_id in lorebook_ids]
    new_char.tags = _get_tags(session, character_in.tag_ids)

    return character_repository.create_character(session, new_char)

def _get_tags(session: Session, tag_ids: list[uuid.UUID]) -> list[Tag]:
    if not tag_ids:
        return []
    return list(session.exec(select(Tag).where(Tag.id.in_(tag_ids))).all())


def get_characters(
    session: Session,
    user_id: uuid.UUID,
    page: Page,
    q: str | None = None,
    mine: bool = False,
    tag_id: uuid.UUID | None = None,
    public_only: bool = False,
) -> list[Character]:
    """Los públicos de todos más los del usuario (de cualquier visibilidad), o con
    `mine` solo los del usuario. `q` busca en nombre y descripciones. Más nuevos primero."""
    if mine:
        statement = select(Character).where(Character.user_id == user_id)
    elif public_only:
        statement = select(Character).where(Character.visibility == VisibilityEnum.public)
    else:
        statement = select(Character).where(
            (Character.visibility == VisibilityEnum.public) | (Character.user_id == user_id)
        )
    if not mine:
        statement = statement.where(visible_authors(session, user_id, Character.user_id))
    if tag_id:
        statement = statement.where(Character.tags.any(Tag.id == tag_id))
    if q and q.strip():
        pattern = like_pattern(q.strip())
        statement = statement.where(or_(
            Character.name.ilike(pattern, escape="\\"),
            Character.short_description.ilike(pattern, escape="\\"),
            Character.description.ilike(pattern, escape="\\"),
        ))
    statement = (
        statement
        # Las etiquetas en una sola consulta extra, no una por personaje
        .options(selectinload(Character.tags))
        .order_by(Character.created_at.desc(), Character.id)
    )
    return list(session.exec(paginate(statement, page)).all())

def get_character(session: Session, current_user_id: uuid.UUID, character_id: uuid.UUID) -> Character:
    char = character_repository.get_character_by_id(session, character_id)
    if not char or not author_is_visible(session, current_user_id, char.user_id):
        raise AppException(404, "CHARACTER_NOT_FOUND", "Personaje no encontrado")
        
    if char.visibility == VisibilityEnum.private and char.user_id != current_user_id:
        raise AppException(403, "FORBIDDEN", "No tienes permiso para ver este personaje")
        
    return char

def update_character(session: Session, user_id: uuid.UUID, character_id: uuid.UUID, char_in: CharacterUpdate) -> Character:
    char = get_character(session, user_id, character_id)
    if char.user_id != user_id:
        raise AppException(403, "FORBIDDEN", "Solo el autor puede editar el personaje")
        
    if char_in.lorebook_ids is not None and char_in.lorebook_links is not None:
        raise AppException(422, "INVALID_LOREBOOK_LINKS", "Envía una lista de lorebooks o cambios de vínculos.")
    if char_in.lorebook_ids is not None or char_in.lorebook_links:
        session.exec(select(Character.id).where(Character.id == character_id).with_for_update()).one()
        existing_links = list(char.character_lorebooks)
        existing_ids = {link.lorebook_id for link in existing_links}
        requested_ids = dict.fromkeys(char_in.lorebook_ids if char_in.lorebook_ids is not None else existing_ids)
        for book_id, linked in (char_in.lorebook_links or {}).items():
            if linked:
                requested_ids[book_id] = None
            else:
                requested_ids.pop(book_id, None)
        added_ids = [lorebook_id for lorebook_id in requested_ids if lorebook_id not in existing_ids]
        lorebook_service.ensure_usable_lorebooks(session, user_id, added_ids)
        char.character_lorebooks.extend(
            CharacterLorebook(lorebook_id=lorebook_id) for lorebook_id in added_ids
        )
        for link in existing_links:
            if link.lorebook_id not in requested_ids:
                session.delete(link)

    update_data = char_in.model_dump(exclude_unset=True, exclude={"tag_ids", "lorebook_ids", "lorebook_links"})
    for key, value in update_data.items():
        setattr(char, key, value)
        
    if char_in.tag_ids is not None:
        char.tags = _get_tags(session, char_in.tag_ids)
                
    session.commit()
    session.refresh(char)
    return char

def _get_own_character_for_deletion(session: Session, user_id: uuid.UUID, character_id: uuid.UUID) -> Character:
    char = get_character(session, user_id, character_id)
    if char.user_id != user_id:
        raise AppException(403, "FORBIDDEN", "Solo el autor puede eliminar el personaje")
    return char

def get_deletion_impact(session: Session, user_id: uuid.UUID, character_id: uuid.UUID) -> CharacterDeletionImpact:
    _get_own_character_for_deletion(session, user_id, character_id)

    def count(statement) -> int:
        return session.exec(statement).one()

    chats = select(func.count()).select_from(Chat).where(Chat.character_id == character_id)
    return CharacterDeletionImpact(
        own_chats=count(chats.where(Chat.user_id == user_id)),
        other_users_chats=count(chats.where(Chat.user_id != user_id)),
        posts=count(select(func.count()).select_from(Post).where(Post.character_id == character_id)),
    )

def delete_character(session: Session, user_id: uuid.UUID, character_id: uuid.UUID) -> None:
    """Borra el personaje y todo lo que depende de él, en una sola transacción:
    los chats de TODOS los usuarios con este personaje (con sus mensajes y memorias),
    sus posts del feed (con comentarios y likes), y sus vínculos con lorebooks y etiquetas.
    Los lorebooks y las etiquetas en sí no se borran."""
    char = _get_own_character_for_deletion(session, user_id, character_id)

    chat_ids = chat_cleanup.delete_chats(session, chat_cleanup.chats_where(session, Chat.character_id == character_id))

    post_ids = select(Post.id).where(Post.character_id == character_id)
    # Un solo DELETE por tabla: las respuestas a comentarios apuntan a otros comentarios
    # del mismo post, y la base comprueba esas referencias al final de cada sentencia.
    session.execute(delete(PostComment).where(PostComment.post_id.in_(post_ids)))
    session.execute(delete(PostLike).where(PostLike.post_id.in_(post_ids)))
    session.execute(delete(Post).where(Post.character_id == character_id))
    session.execute(delete(CharacterLorebook).where(CharacterLorebook.character_id == character_id))
    session.execute(delete(CharacterTag).where(CharacterTag.character_id == character_id))
    session.expire(char)  # sus relaciones en memoria quedaron obsoletas tras los DELETE

    character_repository.delete_character(session, char)  # hace commit
    chat_cleanup.purge_memory_vectors(chat_ids)

from app.repositories.character_lorebook_repository import character_lorebook_repo
from app.models.lorebook import Lorebook

def get_lorebooks(session: Session, user_id: uuid.UUID, character_id: uuid.UUID) -> list[Lorebook]:
    get_character(session, user_id, character_id) # Validates access
    return character_lorebook_repo.get_lorebooks(session, character_id, viewer_id=user_id)

def link_lorebook(session: Session, user_id: uuid.UUID, character_id: uuid.UUID, lorebook_id: uuid.UUID) -> None:
    char = get_character(session, user_id, character_id)
    if char.user_id != user_id:
        raise AppException(403, "FORBIDDEN", "Solo el autor puede vincular lorebooks")
    from app.services import lorebook_service
    lorebook_service.get_usable_lorebook(session, user_id, lorebook_id)
    character_lorebook_repo.link_lorebook(session, character_id, lorebook_id)

def unlink_lorebook(session: Session, user_id: uuid.UUID, character_id: uuid.UUID, lorebook_id: uuid.UUID) -> None:
    char = get_character(session, user_id, character_id)
    if char.user_id != user_id:
        raise AppException(403, "FORBIDDEN", "Solo el autor puede desvincular lorebooks")
    character_lorebook_repo.unlink_lorebook(session, character_id, lorebook_id)
