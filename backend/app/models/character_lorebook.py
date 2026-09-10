from datetime import datetime, timezone
import uuid
from typing import Optional, TYPE_CHECKING
from sqlmodel import SQLModel, Field, Relationship

if TYPE_CHECKING:
    from .character import Character
    from .lorebook import Lorebook

class CharacterLorebook(SQLModel, table=True):
    __tablename__ = "character_lorebooks"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    character_id: uuid.UUID = Field(foreign_key="characters.id", index=True, nullable=False)
    lorebook_id: uuid.UUID = Field(foreign_key="lorebooks.id", index=True, nullable=False)
    linked_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    character: Optional["Character"] = Relationship(back_populates="character_lorebooks")
    lorebook: Optional["Lorebook"] = Relationship(back_populates="character_lorebooks")
