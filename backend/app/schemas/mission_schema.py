import uuid
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel

from app.core.llm_models import DEFAULT_CHAT_MODEL
from app.schemas.chat_schema import ChatRead

MissionStatusLiteral = Literal["in_progress", "completed"]


class MissionRunCreate(BaseModel):
    scenario_id: uuid.UUID
    character_id: uuid.UUID
    persona_id: uuid.UUID
    model: str = DEFAULT_CHAT_MODEL
    # Sin valor, se usa la temperatura recomendada del modelo
    temperature: float | None = None


class MissionRunStart(BaseModel):
    chat: ChatRead
    # True si ya había una partida en curso de esta misión con este personaje
    resumed: bool


class MissionAction(BaseModel):
    href: str
    method: Literal["POST", "DELETE"]


class MissionRunRead(BaseModel):
    """Una partida, con lo necesario para listarla sin más peticiones."""
    chat_id: uuid.UUID
    scenario_id: uuid.UUID
    scenario_name: str
    objective: Optional[str] = None
    objective_completed: bool
    character_id: uuid.UUID
    character_name: str
    character_avatar_url: Optional[str] = None
    status: MissionStatusLiteral
    created_at: datetime
    completed_at: Optional[datetime] = None


class MissionRunDetail(MissionRunRead):
    actions: dict[Literal["mark_objective", "unmark_objective", "finish"], MissionAction]
