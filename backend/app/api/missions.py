import uuid

from fastapi import APIRouter, Depends, Request, Response, Query
from sqlmodel import Session

from app.core.pagination import LINK_PAGINATION_RESPONSE, Page, linked_page, page_params
from app.core.security import get_current_user
from app.db.postgres import get_session
from app.models.chat import MissionStatus
from app.models.user import User
from app.schemas.chat_schema import ChatRead
from app.schemas.mission_schema import MissionAction, MissionRunCreate, MissionRunDetail, MissionRunRead, MissionRunStart, MissionStatusLiteral
from app.services import mission_service

router = APIRouter(tags=["Missions"])


@router.get("/runs", response_model=list[MissionRunRead], responses=LINK_PAGINATION_RESPONSE)
def list_runs(
    request: Request,
    response: Response,
    status: MissionStatusLiteral | None = Query(None, description="in_progress o completed"),
    scenario_id: uuid.UUID | None = None,
    character_id: uuid.UUID | None = None,
    objective_completed: bool | None = None,
    page: Page = Depends(page_params),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """Tus partidas de misiones, más recientes primero."""
    items = mission_service.list_runs(
        session, current_user.id, page.with_lookahead(), status, scenario_id, character_id,
        objective_completed=objective_completed,
    )
    return linked_page(request, response, page, items)


@router.get("/runs/{chat_id}", response_model=MissionRunDetail)
def get_run(
    request: Request,
    chat_id: uuid.UUID,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """Una de tus partidas, con el nombre de la misión y del personaje."""
    run = mission_service.get_run(session, current_user.id, chat_id)
    actions = {}
    if run.status == MissionStatus.IN_PROGRESS:
        actions["finish"] = MissionAction(
            href=request.url_for("complete_run", chat_id=str(chat_id)).path, method="POST",
        )
        if (run.objective or "").strip():
            if run.objective_completed:
                actions["unmark_objective"] = MissionAction(
                    href=request.url_for("clear_objective_completion", chat_id=str(chat_id)).path, method="DELETE",
                )
            else:
                actions["mark_objective"] = MissionAction(
                    href=request.url_for("complete_objective", chat_id=str(chat_id)).path, method="POST",
                )
    return MissionRunDetail(**run.model_dump(), actions=actions)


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


@router.post("/runs/{chat_id}/objective/complete", response_model=ChatRead)
def complete_objective(
    chat_id: uuid.UUID,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """Registra que el jugador cumplio el objetivo."""
    return mission_service.set_objective_completed(session, current_user.id, chat_id, completed=True)


@router.delete("/runs/{chat_id}/objective/complete", response_model=ChatRead)
def clear_objective_completion(
    chat_id: uuid.UUID,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    return mission_service.set_objective_completed(session, current_user.id, chat_id, completed=False)


@router.post("/runs/{chat_id}/complete", response_model=ChatRead)
def complete_run(
    chat_id: uuid.UUID,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """El usuario da la misión por terminada: la partida queda en solo lectura."""
    return mission_service.complete_run(session, current_user.id, chat_id)
