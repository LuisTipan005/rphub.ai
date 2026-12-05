from typing import List, Literal, Optional
import uuid
from sqlmodel import Session
from app.models.scenario import Scenario
from app.models.lorebook import Lorebook
from sqlalchemy import delete, func
from sqlmodel import select
from app.core.pagination import Page
from app.models.chat import Chat
from app.models.scenario_lorebook import ScenarioLorebook
from app.schemas.scenario import ScenarioCreate, ScenarioDeletionImpact, ScenarioUpdate, ScenarioRead
from app.services import chat_cleanup
from app.services.account_access import author_is_visible
from app.repositories import scenario_repository
from app.core.exceptions import AppException

def get_scenario(session: Session, user_id: uuid.UUID, scenario_id: uuid.UUID) -> Scenario:
    scenario = scenario_repository.get(session, scenario_id)
    if not scenario or not author_is_visible(session, user_id, scenario.user_id):
        raise AppException(404, "SCENARIO_NOT_FOUND", "Escenario no encontrado")
    
    if scenario.user_id != user_id and scenario.visibility == "private":
        raise AppException(403, "FORBIDDEN", "No tienes acceso a este escenario")
        
    return scenario

def get_scenarios(
    session: Session, user_id: uuid.UUID, page: Page, scope: Literal["mine", "public"] | None = None
) -> List[ScenarioRead]:
    scenarios = scenario_repository.get_multi(session, user_id=user_id, page=page, scope=scope)
    scenario_ids = [s.id for s in scenarios]
    counts = scenario_repository.get_lorebook_counts_for_scenarios(session, scenario_ids)
    
    results = []
    for s in scenarios:
        s_read = ScenarioRead.model_validate(s)
        s_read.lorebook_count = counts.get(s.id, 0)
        results.append(s_read)
    return results

def create_scenario(session: Session, user_id: uuid.UUID, scenario_in: ScenarioCreate) -> Scenario:
    scenario = Scenario(**scenario_in.model_dump(), user_id=user_id)
    return scenario_repository.create(session, scenario)

def update_scenario(session: Session, user_id: uuid.UUID, scenario_id: uuid.UUID, scenario_in: ScenarioUpdate) -> Scenario:
    scenario = get_scenario(session, user_id, scenario_id)
    if scenario.user_id != user_id:
        raise AppException(403, "FORBIDDEN", "Solo el autor puede editar este escenario")
        
    update_data = scenario_in.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(scenario, field, value)
        
    return scenario_repository.update(session, scenario)

def _get_own_scenario_for_deletion(session: Session, user_id: uuid.UUID, scenario_id: uuid.UUID) -> Scenario:
    scenario = get_scenario(session, user_id, scenario_id)
    if scenario.user_id != user_id:
        raise AppException(403, "FORBIDDEN", "Solo el autor puede borrar este escenario")
    return scenario

def get_deletion_impact(session: Session, user_id: uuid.UUID, scenario_id: uuid.UUID) -> ScenarioDeletionImpact:
    _get_own_scenario_for_deletion(session, user_id, scenario_id)
    runs = select(func.count()).select_from(Chat).where(Chat.scenario_id == scenario_id)
    return ScenarioDeletionImpact(
        own_runs=session.exec(runs.where(Chat.user_id == user_id)).one(),
        other_users_runs=session.exec(runs.where(Chat.user_id != user_id)).one(),
    )

def delete_scenario(session: Session, user_id: uuid.UUID, scenario_id: uuid.UUID) -> None:
    """Borra la misión con sus partidas (de todos los usuarios, con mensajes y memorias)
    y sus vínculos con lorebooks. Los lorebooks en sí no se borran. Sin misión, una
    partida se convertiría en un chat normal a medias, por eso se borra."""
    scenario = _get_own_scenario_for_deletion(session, user_id, scenario_id)
    chat_ids = chat_cleanup.delete_chats(session, chat_cleanup.chats_where(session, Chat.scenario_id == scenario_id))
    session.execute(delete(ScenarioLorebook).where(ScenarioLorebook.scenario_id == scenario_id))
    session.expire(scenario)
    scenario_repository.delete(session, scenario)  # hace commit
    chat_cleanup.purge_memory_vectors(chat_ids)

def get_lorebooks(session: Session, user_id: uuid.UUID, scenario_id: uuid.UUID) -> List[Lorebook]:
    get_scenario(session, user_id, scenario_id) # Access check
    return [book for book in scenario_repository.get_lorebooks(session, scenario_id)
            if author_is_visible(session, user_id, book.user_id)]

def link_lorebook(session: Session, user_id: uuid.UUID, scenario_id: uuid.UUID, lorebook_id: uuid.UUID) -> None:
    scenario = get_scenario(session, user_id, scenario_id)
    if scenario.user_id != user_id:
        raise AppException(403, "FORBIDDEN", "Solo el autor puede vincular lorebooks")
        
    from app.services import lorebook_service
    lorebook_service.get_usable_lorebook(session, user_id, lorebook_id)

    scenario_repository.link_lorebook(session, scenario_id, lorebook_id)

def unlink_lorebook(session: Session, user_id: uuid.UUID, scenario_id: uuid.UUID, lorebook_id: uuid.UUID) -> None:
    scenario = get_scenario(session, user_id, scenario_id)
    if scenario.user_id != user_id:
        raise AppException(403, "FORBIDDEN", "Solo el autor puede desvincular lorebooks")
        
    scenario_repository.unlink_lorebook(session, scenario_id, lorebook_id)
