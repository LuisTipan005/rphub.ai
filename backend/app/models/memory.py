from datetime import datetime
from typing import Optional, TYPE_CHECKING
import uuid

from sqlmodel import SQLModel, Field, Relationship
from app.models.types import UTCDateTime, utc_now

if TYPE_CHECKING:
    from .chat import Chat

class Memory(SQLModel, table=True):
    __tablename__ = "memories"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    chat_id: uuid.UUID = Field(foreign_key="chats.id", index=True)
    
    importance_level: int
    chroma_id: str = Field(nullable=False, unique=True, index=True)
    
    created_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)
    updated_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)

    chat: Optional["Chat"] = Relationship(back_populates="memories")
