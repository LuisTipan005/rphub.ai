from app.core.pagination import LINK_PAGINATION_RESPONSE, Page, linked_page, page_params
from app.schemas.scenario import ScenarioDeletionImpact
from typing import List, Literal
import uuid
from fastapi import APIRouter, Depends, Request, Response
from sqlmodel import Session
from app.db.postgres import get_session
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.scenario import ScenarioCreate, ScenarioUpdate, ScenarioRead
from app.services import scenario_service
from app.schemas.lorebook_schema import LorebookRead

router = APIRouter()

@router.post("/", response_model=ScenarioRead)
def create_scenario(
    scenario_in: ScenarioCreate,
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session)
):
    return scenario_service.create_scenario(session, current_user.id, scenario_in)

@router.get("/", response_model=List[ScenarioRead], responses=LINK_PAGINATION_RESPONSE)
def get_scenarios(
    request: Request,
    response: Response,
    page: Page = Depends(page_params),
    scope: Literal['mine', 'public'] | None = None,
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session)
):
    items = scenario_service.get_scenarios(session, current_user.id, page.with_lookahead(), scope)
    return linked_page(request, response, page, items)


@router.get("/{scenario_id}", response_model=ScenarioRead)
def get_scenario(
    scenario_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session)
):
    return scenario_service.get_scenario(session, current_user.id, scenario_id)

@router.patch("/{scenario_id}", response_model=ScenarioRead)
def update_scenario(
    scenario_id: uuid.UUID,
    scenario_in: ScenarioUpdate,
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session)
):
    return scenario_service.update_scenario(session, current_user.id, scenario_id, scenario_in)

@router.get("/{scenario_id}/deletion-impact", response_model=ScenarioDeletionImpact)
def get_scenario_deletion_impact(
    scenario_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session)
):
    """Cuántas partidas se borrarán con la misión. Solo para su autor."""
    return scenario_service.get_deletion_impact(session, current_user.id, scenario_id)

@router.delete("/{scenario_id}")
def delete_scenario(
    scenario_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session)
):
    scenario_service.delete_scenario(session, current_user.id, scenario_id)
    return {"message": "Escenario eliminado"}

@router.get("/{scenario_id}/lorebooks", response_model=List[LorebookRead])
def get_scenario_lorebooks(
    scenario_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session)
):
    return scenario_service.get_lorebooks(session, current_user.id, scenario_id)

@router.post("/{scenario_id}/lorebooks/{lorebook_id}")
def link_scenario_lorebook(
    scenario_id: uuid.UUID,
    lorebook_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session)
):
    scenario_service.link_lorebook(session, current_user.id, scenario_id, lorebook_id)
    return {"message": "Lorebook vinculado"}

@router.delete("/{scenario_id}/lorebooks/{lorebook_id}")
def unlink_scenario_lorebook(
    scenario_id: uuid.UUID,
    lorebook_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session)
):
    scenario_service.unlink_lorebook(session, current_user.id, scenario_id, lorebook_id)
    return {"message": "Lorebook desvinculado"}
