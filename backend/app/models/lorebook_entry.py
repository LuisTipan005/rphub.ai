from datetime import datetime, timezone
from typing import Optional, TYPE_CHECKING
import uuid

from sqlmodel import SQLModel, Field, Relationship

if TYPE_CHECKING:
    from .lorebook import Lorebook

class LorebookEntry(SQLModel, table=True):
    __tablename__ = "lorebook_entries"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    lorebook_id: uuid.UUID = Field(foreign_key="lorebooks.id", index=True)
    
    content: str = Field(default="")
    keywords: Optional[str] = Field(default=None)  # comma-separated, e.g. "rey,corona,trono"
    priority: int = Field(default=1)
    chroma_id: str = Field(nullable=False, unique=True, index=True)
    
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    lorebook: Optional["Lorebook"] = Relationship(back_populates="entries")
