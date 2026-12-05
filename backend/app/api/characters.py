import uuid
from fastapi import APIRouter, Depends, UploadFile, File, Query
from sqlmodel import Session

from app.db.postgres import get_session
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.character_schema import CharacterCreate, CharacterDeletionImpact, CharacterRead, CharacterUpdate
from app.services import character_service
from app.core.file_utils import delete_owned_upload, replace_owned_upload, save_upload_file
from app.core.exceptions import AppException
from app.core.pagination import Page, page_params

router = APIRouter(tags=["Characters"])

@router.get("/", response_model=list[CharacterRead])
def get_characters(
    page: Page = Depends(page_params),
    q: str | None = Query(None, max_length=100, description="Busca en nombre y descripciones"),
    mine: bool = Query(False, description="Solo los personajes del usuario"),
    public_only: bool = Query(False, description="Solo los personajes públicos"),
    tag_id: uuid.UUID | None = Query(None, description="Solo los que tienen esta etiqueta"),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    return character_service.get_characters(session, current_user.id, page, q=q, mine=mine, tag_id=tag_id, public_only=public_only)

@router.post("/", response_model=CharacterRead, status_code=201)
def create_character(char_in: CharacterCreate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return character_service.create_character(session, current_user.id, char_in)

@router.get("/{character_id}", response_model=CharacterRead)
def get_character(character_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return character_service.get_character(session, current_user.id, character_id)

@router.patch("/{character_id}", response_model=CharacterRead)
def update_character(character_id: uuid.UUID, char_in: CharacterUpdate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    old_avatar = character_service.get_character(session, current_user.id, character_id).avatar_url
    updated = character_service.update_character(session, current_user.id, character_id, char_in)
    replace_owned_upload(old_avatar, updated.avatar_url, "characters", character_id)
    return updated

@router.get("/{character_id}/deletion-impact", response_model=CharacterDeletionImpact)
def get_character_deletion_impact(character_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    """Cuántos chats y posts se borrarán con el personaje. Solo para su autor."""
    return character_service.get_deletion_impact(session, current_user.id, character_id)

@router.delete("/{character_id}")
def delete_character(character_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    avatar = character_service.get_character(session, current_user.id, character_id).avatar_url
    character_service.delete_character(session, current_user.id, character_id)
    delete_owned_upload(avatar, "characters", character_id)  # la foto es pública: que no sobreviva al personaje
    return {"message": "Personaje eliminado exitosamente"}

@router.post("/{character_id}/avatar", response_model=CharacterRead)
async def upload_avatar(character_id: uuid.UUID, file: UploadFile = File(...), session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    char = character_service.get_character(session, current_user.id, character_id)
    if char.user_id != current_user.id:
        raise AppException(403, "FORBIDDEN", "Solo el autor puede editar el avatar")
        
    old_avatar = char.avatar_url
    file_url = await save_upload_file(file, "characters", character_id)
    update_data = CharacterUpdate(avatar_url=file_url)
    updated = character_service.update_character(session, current_user.id, character_id, update_data)
    replace_owned_upload(old_avatar, updated.avatar_url, "characters", character_id)
    return updated

from app.schemas.lorebook_schema import LorebookRead

@router.get("/{character_id}/lorebooks", response_model=list[LorebookRead])
def get_character_lorebooks(character_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return character_service.get_lorebooks(session, current_user.id, character_id)

@router.post("/{character_id}/lorebooks/{lorebook_id}")
def link_character_lorebook(character_id: uuid.UUID, lorebook_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    character_service.link_lorebook(session, current_user.id, character_id, lorebook_id)
    return {"message": "Lorebook vinculado exitosamente al personaje"}

@router.delete("/{character_id}/lorebooks/{lorebook_id}")
def unlink_character_lorebook(character_id: uuid.UUID, lorebook_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    character_service.unlink_lorebook(session, current_user.id, character_id, lorebook_id)
    return {"message": "Lorebook desvinculado exitosamente del personaje"}
