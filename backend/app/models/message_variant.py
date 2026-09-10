import uuid
from datetime import datetime, timezone
from typing import Optional, TYPE_CHECKING
from enum import Enum
from sqlmodel import SQLModel, Field, Relationship

if TYPE_CHECKING:
    from .message import Message

class VariantStatusEnum(str, Enum):
    completed = "completed"
    failed = "failed"
    pending = "pending"

class MessageVariant(SQLModel, table=True):
    __tablename__ = "message_variants"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    message_id: uuid.UUID = Field(foreign_key="messages.id", index=True)
    content: Optional[str] = Field(default=None)
    status: VariantStatusEnum = Field(default=VariantStatusEnum.completed)
    is_active: bool = Field(default=True)
    swipe_index: int = Field(default=0)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    message: Optional["Message"] = Relationship(back_populates="variants")
