from datetime import datetime
import uuid
from typing import List, Optional, TYPE_CHECKING

from sqlmodel import SQLModel, Field, Relationship
from app.models.types import UTCDateTime, utc_now
from app.models.character import VisibilityEnum

if TYPE_CHECKING:
    from .user import User
    from .chat import Chat
    from .scenario_lorebook import ScenarioLorebook

class Scenario(SQLModel, table=True):
    __tablename__ = "scenarios"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID = Field(foreign_key="users.id", index=True)
    
    name: str = Field(index=True)
    description: Optional[str] = None
    opening_scenario: str
    objective: Optional[str] = None
    
    visibility: VisibilityEnum = Field(default=VisibilityEnum.private)
    
    created_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)
    updated_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)

    user: Optional["User"] = Relationship(back_populates="scenarios")
    chats: List["Chat"] = Relationship(back_populates="scenario")
    scenario_lorebooks: List["ScenarioLorebook"] = Relationship(back_populates="scenario")
