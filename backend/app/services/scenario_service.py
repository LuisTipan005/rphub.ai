from typing import List, Optional
import uuid
from sqlmodel import Session
from app.models.scenario import Scenario
from app.models.lorebook import Lorebook
from app.schemas.scenario import ScenarioCreate, ScenarioUpdate, ScenarioRead
from app.repositories import scenario_repository
from app.core.exceptions import AppException

def get_scenario(session: Session, user_id: uuid.UUID, scenario_id: uuid.UUID) -> Scenario:
    scenario = scenario_repository.get(session, scenario_id)
    if not scenario:
        raise AppException(404, "SCENARIO_NOT_FOUND", "Escenario no encontrado")
    
    if scenario.user_id != user_id and scenario.visibility == "private":
        raise AppException(403, "FORBIDDEN", "Not authorized to access this scenario")
        
    return scenario

def get_scenarios(session: Session, user_id: uuid.UUID, skip: int = 0, limit: int = 20) -> List[ScenarioRead]:
    scenarios = scenario_repository.get_multi(session, user_id=user_id, skip=skip, limit=limit)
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

def delete_scenario(session: Session, user_id: uuid.UUID, scenario_id: uuid.UUID) -> None:
    scenario = get_scenario(session, user_id, scenario_id)
    if scenario.user_id != user_id:
        raise AppException(403, "FORBIDDEN", "Solo el autor puede borrar este escenario")
    scenario_repository.delete(session, scenario)

def get_lorebooks(session: Session, user_id: uuid.UUID, scenario_id: uuid.UUID) -> List[Lorebook]:
    get_scenario(session, user_id, scenario_id) # Access check
    return scenario_repository.get_lorebooks(session, scenario_id)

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
