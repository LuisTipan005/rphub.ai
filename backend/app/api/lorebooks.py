import uuid
from fastapi import APIRouter, Depends, Request, Response, File, Form, Query, UploadFile
from pydantic import ValidationError
from sqlmodel import Session

from app.db.postgres import get_session
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.lorebook_schema import LorebookAction, LorebookCreate, LorebookEditorSave, LorebookPreviewRequest, LorebookRead, LorebookUpdate
from app.schemas.lorebook_entry_schema import LorebookEntryCreate, LorebookEntryRead, LorebookEntryUpdate, LorebookTrace
from app.services import character_service, lorebook_service
from app.core.exceptions import AppException
from app.core.pagination import LINK_PAGINATION_RESPONSE, Page, linked_page, page_params

router = APIRouter(tags=["Lorebooks"])


def lorebook_with_actions(
    request: Request, book, user_id: uuid.UUID, *, link_target: LorebookAction | None = None,
    linked: bool = False,
) -> LorebookRead:
    result = LorebookRead.model_validate(book)
    actions = {}
    if result.user_id == user_id:
        actions["edit"] = LorebookAction(href=request.url_for("save_lorebook_editor").path, method="POST")
        actions["delete"] = LorebookAction(href=request.url_for("delete_lorebook", lorebook_id=str(result.id)).path, method="DELETE")
    if link_target is not None and (linked or lorebook_service.can_use_lorebook(result, user_id)):
        actions["unlink" if linked else "link"] = link_target
    return result.model_copy(update={"actions": actions})

@router.get("/", response_model=list[LorebookRead], responses=LINK_PAGINATION_RESPONSE)
def get_lorebooks(
    request: Request,
    response: Response,
    include_public: bool = False,
    character_id: uuid.UUID | None = None,
    q: str | None = Query(None, max_length=100, description="Busca por nombre"),
    scope: lorebook_service.LorebookScope | None = Query(
        None, description="mine: los tuyos · linked: los tuyos que usa algún personaje · public: los públicos de todos",
    ),
    page: Page = Depends(page_params),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """Por defecto, solo los tuyos. `?include_public=true` añade los públicos de otros usuarios (para vincularlos)."""
    items = lorebook_service.get_lorebooks(session, current_user.id, page.with_lookahead(), include_public, q=q, scope=scope)
    books = linked_page(request, response, page, items)
    link_target = None
    linked_ids = set()
    if character_id is not None:
        character = character_service.get_character(session, current_user.id, character_id)
        if character.user_id == current_user.id:
            linked_ids = {book.id for book in character_service.get_lorebooks(session, current_user.id, character_id)}
            link_target = LorebookAction(
                href=request.url_for("update_character", character_id=str(character_id)).path, method="PATCH",
            )
    elif include_public and scope is None:
        link_target = LorebookAction(href=request.url_for("create_character").path, method="POST")
    return [
        lorebook_with_actions(request, book, current_user.id, link_target=link_target, linked=book.id in linked_ids)
        for book in books
    ]


@router.post("/", response_model=LorebookRead, status_code=201)
def create_lorebook(lb_in: LorebookCreate, request: Request, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    book = lorebook_service.create_lorebook(session, current_user.id, lb_in)
    return lorebook_with_actions(request, book, current_user.id)

@router.post("/editor", response_model=LorebookRead)
async def save_lorebook_editor(
    request: Request,
    draft: str = Form(...),
    lorebook_id: uuid.UUID | None = Form(None),
    photo: UploadFile | None = File(None),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    try:
        data = LorebookEditorSave.model_validate_json(draft)
    except ValidationError as exc:
        raise AppException(422, "LOREBOOK_INVALID_DRAFT", "Revisa el nombre, las entradas y la profundidad de búsqueda.") from exc
    book = await lorebook_service.save_editor(session, current_user.id, data, lorebook_id, photo)
    return lorebook_with_actions(request, book, current_user.id)


@router.post("/preview", response_model=list[LorebookTrace])
def preview_lorebook(data: LorebookPreviewRequest, current_user: User = Depends(get_current_user)):
    return lorebook_service.preview_lorebook(data)


@router.patch("/{lorebook_id}", response_model=LorebookRead)
def update_lorebook(lorebook_id: uuid.UUID, lb_in: LorebookUpdate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return lorebook_service.update_lorebook(session, current_user.id, lorebook_id, lb_in)

@router.delete("/{lorebook_id}")
def delete_lorebook(lorebook_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    lorebook_service.delete_lorebook(session, current_user.id, lorebook_id)
    return {"message": "Lorebook eliminado exitosamente"}

@router.get("/{lorebook_id}/entries", response_model=list[LorebookEntryRead])
def get_lorebook_entries(lorebook_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return lorebook_service.get_lorebook_entries(session, current_user.id, lorebook_id)

@router.post("/{lorebook_id}/entries", response_model=LorebookEntryRead, status_code=201)
def create_lorebook_entry(lorebook_id: uuid.UUID, entry_in: LorebookEntryCreate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return lorebook_service.create_lorebook_entry(session, current_user.id, lorebook_id, entry_in)

@router.patch("/{lorebook_id}/entries/{entry_id}", response_model=LorebookEntryRead)
def update_lorebook_entry(lorebook_id: uuid.UUID, entry_id: uuid.UUID, entry_in: LorebookEntryUpdate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return lorebook_service.update_lorebook_entry(session, current_user.id, lorebook_id, entry_id, entry_in)

@router.delete("/{lorebook_id}/entries/{entry_id}")
def delete_lorebook_entry(lorebook_id: uuid.UUID, entry_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    lorebook_service.delete_lorebook_entry(session, current_user.id, lorebook_id, entry_id)
    return {"message": "Entrada eliminada exitosamente"}

from app.schemas.character_schema import CharacterRead
from app.api.characters import character_with_actions
from app.services.account_access import generation_allowed

@router.get("/{lorebook_id}/characters", response_model=list[CharacterRead])
def get_lorebook_characters(lorebook_id: uuid.UUID, request: Request, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    characters = lorebook_service.get_characters(session, current_user.id, lorebook_id)
    can_start_chat = generation_allowed(session, current_user.id)
    return [character_with_actions(request, character, current_user.id, can_start_chat) for character in characters]
