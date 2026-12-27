import uuid
from fastapi import APIRouter, Depends, File, Request, UploadFile
from sqlmodel import Session

from app.db.postgres import get_session
from app.core.security import get_current_user
from app.models.user import User
from app.models.persona import Persona
from app.core.file_utils import delete_owned_upload, replace_owned_upload, save_upload_file
from app.schemas.persona_schema import PersonaAction, PersonaCreate, PersonaDeletionImpact, PersonaRead, PersonaUpdate
from app.services import persona_service

router = APIRouter(tags=["Personas"])


def _with_actions(request: Request, persona: Persona) -> PersonaRead:
    persona_id = str(persona.id)
    actions = {
        "edit": PersonaAction(href=request.url_for("update_persona", persona_id=persona_id).path, method="PATCH"),
        "delete": PersonaAction(href=request.url_for("delete_persona", persona_id=persona_id).path, method="DELETE"),
    }
    if not persona.is_default:
        actions["set_default"] = PersonaAction(
            href=request.url_for("set_default_persona", persona_id=persona_id).path, method="POST",
        )
    return PersonaRead.model_validate(persona).model_copy(update={"actions": actions})

@router.post("/", response_model=PersonaRead, status_code=201)
def create_persona(
    request: Request,
    persona_in: PersonaCreate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user)
):
    return _with_actions(request, persona_service.create_persona(session, current_user.id, persona_in))

@router.get("/", response_model=list[PersonaRead])
def get_personas(
    request: Request,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user)
):
    return [_with_actions(request, persona) for persona in persona_service.get_personas_by_user(session, current_user.id)]

@router.get("/{persona_id}", response_model=PersonaRead)
def get_persona(
    request: Request,
    persona_id: uuid.UUID,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user)
):
    return _with_actions(request, persona_service.get_persona(session, current_user.id, persona_id))


@router.patch("/{persona_id}", response_model=PersonaRead)
def update_persona(
    request: Request,
    persona_id: uuid.UUID,
    persona_in: PersonaUpdate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user)
):
    old_avatar = persona_service.get_persona(session, current_user.id, persona_id).avatar_url
    updated = persona_service.update_persona(session, current_user.id, persona_id, persona_in)
    replace_owned_upload(old_avatar, updated.avatar_url, "personas", persona_id)
    return _with_actions(request, updated)

from app.core.file_utils import delete_owned_upload, replace_owned_upload, save_upload_file

@router.post("/{persona_id}/default", response_model=PersonaRead)
def set_default_persona(
    persona_id: uuid.UUID,
    request: Request,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    persona = persona_service.update_persona(session, current_user.id, persona_id, PersonaUpdate(is_default=True))
    return _with_actions(request, persona)


@router.post("/{persona_id}/avatar", response_model=PersonaRead)
async def upload_avatar(
    request: Request,
    persona_id: uuid.UUID,
    file: UploadFile = File(...),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user)
):
    # Verificamos que la persona exista y sea tuya ANTES de guardar el archivo en disco
    old_avatar = persona_service.get_persona(session, current_user.id, persona_id).avatar_url
    
    # Guardamos el archivo físicamente
    file_url = await save_upload_file(file, "personas", persona_id)
    
    # Actualizamos la URL en la base de datos
    update_data = PersonaUpdate(avatar_url=file_url)
    updated = persona_service.update_persona(session, current_user.id, persona_id, update_data)
    replace_owned_upload(old_avatar, updated.avatar_url, "personas", persona_id)
    return _with_actions(request, updated)

@router.get("/{persona_id}/deletion-impact", response_model=PersonaDeletionImpact)
def get_persona_deletion_impact(
    persona_id: uuid.UUID,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user)
):
    """Cuántos chats se borrarán con la persona."""
    return persona_service.get_deletion_impact(session, current_user.id, persona_id)

@router.delete("/{persona_id}")
def delete_persona(
    persona_id: uuid.UUID,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user)
):
    avatar = persona_service.get_persona(session, current_user.id, persona_id).avatar_url
    persona_service.delete_persona(session, current_user.id, persona_id)
    delete_owned_upload(avatar, "personas", persona_id)
    return {"message": "Persona eliminada exitosamente"}
