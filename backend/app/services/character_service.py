import uuid
from sqlmodel import Session, select
from app.models.character import Character, VisibilityEnum
from app.models.tag import Tag
from app.schemas.character_schema import CharacterCreate, CharacterUpdate
from app.repositories import character_repository
from app.core.exceptions import AppException

def create_character(session: Session, user_id: uuid.UUID, character_in: CharacterCreate) -> Character:
    # Crear personaje sin tags primero
    char_data = character_in.model_dump(exclude={"tag_ids"})
    new_char = Character(**char_data, user_id=user_id)
    character_repository.create_character(session, new_char)
    
    # Asociar tags
    if character_in.tag_ids:
        for tag_id in character_in.tag_ids:
            tag = session.get(Tag, tag_id)
            if tag:
                new_char.tags.append(tag)
        session.commit()
        session.refresh(new_char)
        
    return new_char

def get_characters(session: Session, user_id: uuid.UUID) -> list[Character]:
    # Retorna los públicos + los privados/unlisted del usuario actual
    statement = select(Character).where(
        (Character.visibility == VisibilityEnum.public) | (Character.user_id == user_id)
    )
    return list(session.exec(statement).unique().all())

def get_character(session: Session, current_user_id: uuid.UUID, character_id: uuid.UUID) -> Character:
    char = character_repository.get_character_by_id(session, character_id)
    if not char:
        raise AppException(404, "CHARACTER_NOT_FOUND", "Personaje no encontrado")
        
    if char.visibility == VisibilityEnum.private and char.user_id != current_user_id:
        raise AppException(403, "FORBIDDEN", "No tienes permiso para ver este personaje")
        
    return char

def update_character(session: Session, user_id: uuid.UUID, character_id: uuid.UUID, char_in: CharacterUpdate) -> Character:
    char = get_character(session, user_id, character_id)
    if char.user_id != user_id:
        raise AppException(403, "FORBIDDEN", "Solo el autor puede editar el personaje")
        
    update_data = char_in.model_dump(exclude_unset=True, exclude={"tag_ids"})
    for key, value in update_data.items():
        setattr(char, key, value)
        
    if char_in.tag_ids is not None:
        char.tags.clear()
        for tag_id in char_in.tag_ids:
            tag = session.get(Tag, tag_id)
            if tag:
                char.tags.append(tag)
                
    session.add(char)
    session.commit()
    session.refresh(char)
    return char

def delete_character(session: Session, user_id: uuid.UUID, character_id: uuid.UUID) -> None:
    char = get_character(session, user_id, character_id)
    if char.user_id != user_id:
        raise AppException(403, "FORBIDDEN", "Solo el autor puede eliminar el personaje")
    character_repository.delete_character(session, char)

from app.repositories.character_lorebook_repository import character_lorebook_repo
from app.models.lorebook import Lorebook

def get_lorebooks(session: Session, user_id: uuid.UUID, character_id: uuid.UUID) -> list[Lorebook]:
    get_character(session, user_id, character_id) # Validates access
    return character_lorebook_repo.get_lorebooks(session, character_id)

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
