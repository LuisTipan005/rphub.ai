from datetime import datetime
from typing import List, Optional, TYPE_CHECKING
import uuid

from sqlmodel import SQLModel, Field, Relationship
from app.models.types import UTCDateTime, utc_now
from app.models.character import VisibilityEnum

if TYPE_CHECKING:
    from .user import User
    from .lorebook_entry import LorebookEntry
    from .chat_lorebook import ChatLorebook
    from .scenario_lorebook import ScenarioLorebook
    from .character_lorebook import CharacterLorebook

class Lorebook(SQLModel, table=True):
    __tablename__ = "lorebooks"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID = Field(foreign_key="users.id", index=True)
    
    name: str
    description: Optional[str] = None
    image_url: Optional[str] = None
    scan_depth: int = Field(default=3, ge=1, le=10)
    visibility: VisibilityEnum = Field(default=VisibilityEnum.private)
    
    created_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)
    updated_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)

    user: Optional["User"] = Relationship(back_populates="lorebooks")
    entries: List["LorebookEntry"] = Relationship(back_populates="lorebook")
    chat_lorebooks: List["ChatLorebook"] = Relationship(back_populates="lorebook")
    scenario_lorebooks: List["ScenarioLorebook"] = Relationship(back_populates="lorebook")
    character_lorebooks: List["CharacterLorebook"] = Relationship(back_populates="lorebook")
