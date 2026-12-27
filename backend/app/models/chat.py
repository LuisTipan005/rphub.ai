from datetime import datetime
from typing import List, Optional, TYPE_CHECKING
import uuid

from sqlmodel import SQLModel, Field, Relationship
from app.core.llm_models import DEFAULT_CHAT_MODEL
from app.models.types import UTCDateTime, utc_now

if TYPE_CHECKING:
    from .user import User
    from .persona import Persona
    from .character import Character
    from .chat_lorebook import ChatLorebook
    from .message import Message
    from .memory import Memory
    from .scenario import Scenario

class MissionStatus:
    """Estados de una partida de misión (se guardan como texto en chats.mission_status)."""
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"


class Chat(SQLModel, table=True):
    __tablename__ = "chats"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID = Field(foreign_key="users.id", index=True)
    persona_id: uuid.UUID = Field(foreign_key="personas.id", index=True)
    character_id: uuid.UUID = Field(foreign_key="characters.id", index=True)
    
    model: str = Field(default=DEFAULT_CHAT_MODEL)
    temperature: float = Field(default=0.8)
    is_archived: bool = Field(default=False)
    context_summary: Optional[str] = Field(default=None)
    summary_next_position: Optional[int] = Field(default=None)
    summary_revision: int = Field(default=0)
    
    scenario_id: Optional[uuid.UUID] = Field(default=None, foreign_key="scenarios.id", index=True)
    current_objective: Optional[str] = Field(default=None)
    objective_completed: bool = Field(default=False)
    # Solo en las partidas de misiones (scenario_id no nulo): "in_progress" o "completed".
    # Una partida completada es de solo lectura. Los chats normales lo tienen a None.
    mission_status: Optional[str] = Field(default=None, max_length=20, index=True)
    mission_completed_at: Optional[datetime] = Field(default=None, sa_type=UTCDateTime)
    
    created_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)
    updated_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)

    user: Optional["User"] = Relationship(back_populates="chats")
    persona: Optional["Persona"] = Relationship(back_populates="chats")
    character: Optional["Character"] = Relationship(back_populates="chats")
    scenario: Optional["Scenario"] = Relationship(back_populates="chats")
    
    chat_lorebooks: List["ChatLorebook"] = Relationship(
        back_populates="chat", 
        sa_relationship_kwargs={"cascade": "all, delete-orphan"}
    )
    messages: List["Message"] = Relationship(
        back_populates="chat", 
        sa_relationship_kwargs={"cascade": "all, delete-orphan"}
    )
    memories: List["Memory"] = Relationship(
        back_populates="chat", 
        sa_relationship_kwargs={"cascade": "all, delete-orphan"}
    )
