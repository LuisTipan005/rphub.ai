from datetime import datetime, timezone
from enum import Enum
from typing import Optional, TYPE_CHECKING, List
import uuid

from sqlmodel import SQLModel, Field, Relationship

if TYPE_CHECKING:
    from .chat import Chat
    from .message_variant import MessageVariant

class RoleEnum(str, Enum):
    user = "user"
    assistant = "assistant"

class Message(SQLModel, table=True):
    __tablename__ = "messages"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    chat_id: uuid.UUID = Field(foreign_key="chats.id", index=True)
    
    role: RoleEnum = Field(nullable=False)
    is_initial: bool = Field(default=False)
    is_pinned: bool = Field(default=False)
    position: int
    is_edited: bool = Field(default=False)
    
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    chat: Optional["Chat"] = Relationship(back_populates="messages")
    variants: List["MessageVariant"] = Relationship(
        back_populates="message",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"}
    )
