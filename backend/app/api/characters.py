import uuid
from typing import Literal
from fastapi import APIRouter, Depends, Request, Response, UploadFile, File, Query
from sqlmodel import Session

from app.db.postgres import get_session
from app.core.security import get_current_user
from app.models.character import Character
from app.models.user import User
from app.schemas.character_schema import CharacterAction, CharacterCreate, CharacterDeletionImpact, CharacterRead, CharacterUpdate
from app.services import character_service, lorebook_service
from app.schemas.lorebook_schema import LorebookAction
from app.services.account_access import generation_allowed
from app.core.file_utils import delete_owned_upload, replace_owned_upload, save_upload_file
from app.core.exceptions import AppException
from app.core.pagination import LINK_PAGINATION_RESPONSE, Page, linked_page, page_params

router = APIRouter(tags=["Characters"])


def character_with_actions(request: Request, character: Character, user_id: uuid.UUID, can_start_chat: bool) -> CharacterRead:
    result = CharacterRead.model_validate(character)
    actions = {}
    if result.user_id == user_id:
        href = request.url_for("get_character", character_id=str(result.id)).path
        actions["edit"] = CharacterAction(href=href, method="PATCH")
        actions["delete"] = CharacterAction(href=href, method="DELETE")
    if can_start_chat:
        actions["start_chat"] = CharacterAction(href=request.url_for("create_chat").path, method="POST")
    return result.model_copy(update={"actions": actions})

@router.get("/", response_model=list[CharacterRead], responses=LINK_PAGINATION_RESPONSE)
def get_characters(
    request: Request,
    response: Response,
    page: Page = Depends(page_params),
    q: str | None = Query(None, max_length=100, description="Busca en nombre y descripciones"),
    lorebook_editor: uuid.UUID | Literal["new"] | None = None,
    mine: bool = Query(False, description="Solo los personajes del usuario"),
    public_only: bool = Query(False, description="Solo los personajes públicos"),
    tag_id: uuid.UUID | None = Query(None, description="Solo los que tienen esta etiqueta"),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    items = character_service.get_characters(session, current_user.id, page.with_lookahead(), q=q, mine=mine, tag_id=tag_id, public_only=public_only)
    characters = linked_page(request, response, page, items)
    can_start_chat = generation_allowed(session, current_user.id)
    results = [character_with_actions(request, character, current_user.id, can_start_chat) for character in characters]
    if lorebook_editor is not None:
        linked_ids = set()
        if lorebook_editor != "new":
            linked_ids = {character.id for character in lorebook_service.get_characters(session, current_user.id, lorebook_editor)}
        action = LorebookAction(href=request.url_for("save_lorebook_editor").path, method="POST")
        for character in results:
            if character.user_id == current_user.id:
                character.lorebook_actions["unlink" if character.id in linked_ids else "link"] = action
    return results


@router.post("/", response_model=CharacterRead, status_code=201)
def create_character(char_in: CharacterCreate, request: Request, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    character = character_service.create_character(session, current_user.id, char_in)
    return character_with_actions(request, character, current_user.id, generation_allowed(session, current_user.id))

@router.get("/{character_id}", response_model=CharacterRead)
def get_character(character_id: uuid.UUID, request: Request, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    character = character_service.get_character(session, current_user.id, character_id)
    return character_with_actions(request, character, current_user.id, generation_allowed(session, current_user.id))

@router.patch("/{character_id}", response_model=CharacterRead)
def update_character(character_id: uuid.UUID, char_in: CharacterUpdate, request: Request, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    old_avatar = character_service.get_character(session, current_user.id, character_id).avatar_url
    updated = character_service.update_character(session, current_user.id, character_id, char_in)
    replace_owned_upload(old_avatar, updated.avatar_url, "characters", character_id)
    return character_with_actions(request, updated, current_user.id, generation_allowed(session, current_user.id))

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
async def upload_avatar(character_id: uuid.UUID, request: Request, file: UploadFile = File(...), session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    char = character_service.get_character(session, current_user.id, character_id)
    if char.user_id != current_user.id:
        raise AppException(403, "FORBIDDEN", "Solo el autor puede editar el avatar")
        
    old_avatar = char.avatar_url
    file_url = await save_upload_file(file, "characters", character_id)
    update_data = CharacterUpdate(avatar_url=file_url)
    updated = character_service.update_character(session, current_user.id, character_id, update_data)
    replace_owned_upload(old_avatar, updated.avatar_url, "characters", character_id)
    return character_with_actions(request, updated, current_user.id, generation_allowed(session, current_user.id))

from app.schemas.lorebook_schema import LorebookRead

@router.get("/{character_id}/lorebooks", response_model=list[LorebookRead])
def get_character_lorebooks(character_id: uuid.UUID, request: Request, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    from app.api.lorebooks import lorebook_with_actions

    books = character_service.get_lorebooks(session, current_user.id, character_id)
    character = character_service.get_character(session, current_user.id, character_id)
    action = None
    if character.user_id == current_user.id:
        action = LorebookAction(
            href=request.url_for("update_character", character_id=str(character_id)).path, method="PATCH",
        )
    return [lorebook_with_actions(request, book, current_user.id, link_target=action, linked=True) for book in books]

@router.post("/{character_id}/lorebooks/{lorebook_id}")
def link_character_lorebook(character_id: uuid.UUID, lorebook_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    character_service.link_lorebook(session, current_user.id, character_id, lorebook_id)
    return {"message": "Lorebook vinculado exitosamente al personaje"}

@router.delete("/{character_id}/lorebooks/{lorebook_id}")
def unlink_character_lorebook(character_id: uuid.UUID, lorebook_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    character_service.unlink_lorebook(session, current_user.id, character_id, lorebook_id)
    return {"message": "Lorebook desvinculado exitosamente del personaje"}
