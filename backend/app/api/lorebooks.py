import uuid
from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from pydantic import ValidationError
from sqlmodel import Session

from app.db.postgres import get_session
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.lorebook_schema import LorebookCreate, LorebookEditorSave, LorebookPreviewRequest, LorebookRead, LorebookUpdate
from app.schemas.lorebook_entry_schema import LorebookEntryCreate, LorebookEntryRead, LorebookEntryUpdate, LorebookTrace
from app.services import lorebook_service
from app.core.exceptions import AppException
from app.core.pagination import Page, page_params

router = APIRouter(tags=["Lorebooks"])

@router.get("/", response_model=list[LorebookRead])
def get_lorebooks(
    include_public: bool = False,
    q: str | None = Query(None, max_length=100, description="Busca por nombre"),
    scope: lorebook_service.LorebookScope | None = Query(
        None, description="mine: los tuyos · linked: los tuyos que usa algún personaje · public: los públicos de todos",
    ),
    page: Page = Depends(page_params),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """Por defecto, solo los tuyos. `?include_public=true` añade los públicos de otros usuarios (para vincularlos)."""
    return lorebook_service.get_lorebooks(session, current_user.id, page, include_public, q=q, scope=scope)

@router.post("/", response_model=LorebookRead, status_code=201)
def create_lorebook(lb_in: LorebookCreate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return lorebook_service.create_lorebook(session, current_user.id, lb_in)

@router.post("/editor", response_model=LorebookRead)
async def save_lorebook_editor(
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
    return await lorebook_service.save_editor(session, current_user.id, data, lorebook_id, photo)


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

@router.get("/{lorebook_id}/characters", response_model=list[CharacterRead])
def get_lorebook_characters(lorebook_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return lorebook_service.get_characters(session, current_user.id, lorebook_id)
