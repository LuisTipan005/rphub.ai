import uuid

from fastapi import APIRouter, Depends, Query
from sqlmodel import Session

from app.core.pagination import Page, page_params
from app.core.security import get_current_user
from app.db.postgres import get_session
from app.models.user import User
from app.schemas.chat_schema import ChatRead
from app.schemas.mission_schema import MissionRunCreate, MissionRunRead, MissionRunStart, MissionStatusLiteral
from app.services import mission_service

router = APIRouter(tags=["Missions"])


@router.get("/runs", response_model=list[MissionRunRead])
def list_runs(
    status: MissionStatusLiteral | None = Query(None, description="in_progress o completed"),
    scenario_id: uuid.UUID | None = None,
    character_id: uuid.UUID | None = None,
    page: Page = Depends(page_params),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """Tus partidas de misiones, más recientes primero."""
    return mission_service.list_runs(session, current_user.id, page, status, scenario_id, character_id)


@router.post("/runs", response_model=MissionRunStart)
def start_or_resume_run(
    run_in: MissionRunCreate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """Empieza una partida, o retoma la que ya está en curso con esa misión y ese personaje."""
    chat, resumed = mission_service.start_or_resume(
        session, current_user.id, run_in.scenario_id, run_in.character_id, run_in.persona_id,
        run_in.model, run_in.temperature,
    )
    return MissionRunStart(chat=ChatRead.model_validate(chat), resumed=resumed)


@router.post("/runs/{chat_id}/complete", response_model=ChatRead)
def complete_run(
    chat_id: uuid.UUID,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """El usuario da la misión por terminada: la partida queda en solo lectura."""
    return mission_service.complete_run(session, current_user.id, chat_id)
