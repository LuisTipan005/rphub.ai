from datetime import datetime
from typing import Optional, TYPE_CHECKING
import uuid

from sqlmodel import SQLModel, Field, Relationship
from app.models.types import UTCDateTime, utc_now

if TYPE_CHECKING:
    from .lorebook import Lorebook

class LorebookEntry(SQLModel, table=True):
    __tablename__ = "lorebook_entries"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    lorebook_id: uuid.UUID = Field(foreign_key="lorebooks.id", index=True)
    
    title: str = Field(default="")
    enabled: bool = Field(default=True)
    activation_mode: str = Field(default="keywords")
    content: str = Field(default="")
    keywords: Optional[str] = Field(default=None)  # comma-separated, e.g. "rey,corona,trono"
    priority: int = Field(default=1)
    chroma_id: str = Field(nullable=False, unique=True, index=True)
    
    created_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)
    updated_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)

    lorebook: Optional["Lorebook"] = Relationship(back_populates="entries")
