from datetime import datetime, timezone
from typing import Optional, TYPE_CHECKING
import uuid

from sqlmodel import SQLModel, Field, Relationship

if TYPE_CHECKING:
    from .chat import Chat
    from .lorebook import Lorebook

class ChatLorebook(SQLModel, table=True):
    __tablename__ = "chat_lorebooks"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    chat_id: uuid.UUID = Field(foreign_key="chats.id", index=True)
    lorebook_id: uuid.UUID = Field(foreign_key="lorebooks.id", index=True)
    
    is_active: bool = Field(default=True)
    linked_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    chat: Optional["Chat"] = Relationship(back_populates="chat_lorebooks")
    lorebook: Optional["Lorebook"] = Relationship(back_populates="chat_lorebooks")
