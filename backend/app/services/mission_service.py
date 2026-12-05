"""Partidas de misiones.

Una misión (Scenario) es una aventura reutilizable: un escenario de apertura y un
objetivo. Una partida es un chat con scenario_id entre el usuario y un personaje del
catálogo. Las partidas son un modo aparte: no aparecen en los listados de chats
normales ni sirven de contexto para el feed.

De la ficha del personaje, la partida solo toma el nombre y la personalidad
(ver prompt_builder). El usuario decide cuándo termina: al completarla, la partida
queda en solo lectura.
"""
import uuid

from app.services.account_access import ensure_generation_allowed
from datetime import datetime, timezone

from sqlmodel import Session, select

from app.core.exceptions import AppException
from app.core.llm_models import DEFAULT_CHAT_MODEL
from app.core.pagination import Page, paginate
from app.models.character import Character
from app.models.chat import Chat, MissionStatus
from app.models.scenario import Scenario
from app.schemas.mission_schema import MissionRunRead
from app.services import character_service, chat_service, persona_service, scenario_service



def start_or_resume(
    session: Session,
    user_id: uuid.UUID,
    scenario_id: uuid.UUID,
    character_id: uuid.UUID,
    persona_id: uuid.UUID,
    model: str = DEFAULT_CHAT_MODEL,
    temperature: float | None = None,
) -> tuple[Chat, bool]:
    """Devuelve la partida en curso de esta misión con este personaje, o crea una nueva.

    El segundo valor indica si se retomó una partida existente."""
    ensure_generation_allowed(session, user_id)
    scenario = scenario_service.get_scenario(session, user_id, scenario_id)
    character = character_service.get_character(session, user_id, character_id)
    persona = persona_service.get_persona(session, user_id, persona_id)

    existing = session.exec(
        select(Chat)
        .where(
            Chat.user_id == user_id,
            Chat.scenario_id == scenario_id,
            Chat.character_id == character_id,
            Chat.mission_status == MissionStatus.IN_PROGRESS,
        )
        .order_by(Chat.created_at.desc())
    ).first()
    if existing:
        return existing, True

    chat = chat_service.create_chat_with(
        session, user_id, character, persona, model, temperature, scenario=scenario,
    )
    return chat, False


def list_runs(
    session: Session,
    user_id: uuid.UUID,
    page: Page,
    status: str | None = None,
    scenario_id: uuid.UUID | None = None,
    character_id: uuid.UUID | None = None,
) -> list[MissionRunRead]:
    """Las partidas del usuario, más recientes primero, con el nombre de la misión y del personaje."""
    statement = (
        select(Chat, Scenario, Character)
        .join(Scenario, Chat.scenario_id == Scenario.id)
        .join(Character, Chat.character_id == Character.id)
        .where(Chat.user_id == user_id)
    )
    if status:
        statement = statement.where(Chat.mission_status == status)
    if scenario_id:
        statement = statement.where(Chat.scenario_id == scenario_id)
    if character_id:
        statement = statement.where(Chat.character_id == character_id)
    statement = statement.order_by(Chat.created_at.desc(), Chat.id)

    return [
        MissionRunRead(
            chat_id=chat.id,
            scenario_id=scenario.id,
            scenario_name=scenario.name,
            objective=chat.current_objective,
            character_id=character.id,
            character_name=character.name,
            character_avatar_url=character.avatar_url,
            status=chat.mission_status or MissionStatus.IN_PROGRESS,
            created_at=chat.created_at,
            completed_at=chat.mission_completed_at,
        )
        for chat, scenario, character in session.exec(paginate(statement, page)).all()
    ]


def complete_run(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID) -> Chat:
    """El usuario da la misión por terminada. Repetirlo no cambia la fecha."""
    chat = chat_service.get_chat(session, user_id, chat_id)
    if chat.scenario_id is None:
        raise AppException(400, "NOT_A_MISSION", "Este chat no es una partida de misión.")
    if chat.mission_status != MissionStatus.COMPLETED:
        chat.mission_status = MissionStatus.COMPLETED
        chat.mission_completed_at = datetime.now(timezone.utc)
        session.add(chat)
        session.commit()
        session.refresh(chat)
    return chat
