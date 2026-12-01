from app.core.pagination import Page, paginate
from typing import List, Optional, Tuple
import uuid
from sqlmodel import Session, select, func
from app.models.scenario import Scenario
from app.models.scenario_lorebook import ScenarioLorebook
from app.models.lorebook import Lorebook

def get(session: Session, scenario_id: uuid.UUID) -> Optional[Scenario]:
    return session.get(Scenario, scenario_id)

def get_multi(session: Session, user_id: uuid.UUID, page: Page) -> List[Scenario]:
    statement = (
        select(Scenario)
        .where(
            (Scenario.user_id == user_id) | 
            (Scenario.visibility == "public")
        )
        .order_by(Scenario.created_at.desc(), Scenario.id)
    )
    return list(session.exec(paginate(statement, page)).all())

def get_lorebook_counts_for_scenarios(
    session: Session, scenario_ids: List[uuid.UUID]
) -> dict[uuid.UUID, int]:
    if not scenario_ids:
        return {}
    statement = (
        select(ScenarioLorebook.scenario_id, func.count(ScenarioLorebook.id))
        .where(ScenarioLorebook.scenario_id.in_(scenario_ids))
        .group_by(ScenarioLorebook.scenario_id)
    )
    results = session.exec(statement).all()
    return {r[0]: r[1] for r in results}

def create(session: Session, scenario: Scenario) -> Scenario:
    session.add(scenario)
    session.commit()
    session.refresh(scenario)
    return scenario

def update(session: Session, scenario: Scenario) -> Scenario:
    session.add(scenario)
    session.commit()
    session.refresh(scenario)
    return scenario

def delete(session: Session, scenario: Scenario) -> None:
    session.delete(scenario)
    session.commit()

def get_lorebooks(session: Session, scenario_id: uuid.UUID) -> List[Lorebook]:
    statement = (
        select(Lorebook)
        .join(ScenarioLorebook, Lorebook.id == ScenarioLorebook.lorebook_id)
        .where(ScenarioLorebook.scenario_id == scenario_id)
    )
    return list(session.exec(statement).all())

def link_lorebook(
    session: Session, scenario_id: uuid.UUID, lorebook_id: uuid.UUID
) -> ScenarioLorebook:
    link = ScenarioLorebook(scenario_id=scenario_id, lorebook_id=lorebook_id)
    session.add(link)
    session.commit()
    session.refresh(link)
    return link

def unlink_lorebook(
    session: Session, scenario_id: uuid.UUID, lorebook_id: uuid.UUID
) -> bool:
    statement = select(ScenarioLorebook).where(
        ScenarioLorebook.scenario_id == scenario_id,
        ScenarioLorebook.lorebook_id == lorebook_id
    )
    link = session.exec(statement).first()
    if link:
        session.delete(link)
        session.commit()
        return True
    return False

