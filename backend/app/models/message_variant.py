import uuid
from datetime import datetime
from typing import Optional, TYPE_CHECKING
from enum import Enum
from sqlalchemy import Index, JSON, Column
from sqlmodel import SQLModel, Field, Relationship
from app.models.types import UTCDateTime, utc_now

if TYPE_CHECKING:
    from .message import Message

class VariantStatusEnum(str, Enum):
    completed = "completed"
    failed = "failed"
    pending = "pending"

class MessageVariant(SQLModel, table=True):
    __tablename__ = "message_variants"
    __table_args__ = (Index("ix_message_variants_generation", "status", "generation_heartbeat_at"),)

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    message_id: uuid.UUID = Field(foreign_key="messages.id", index=True)
    content: Optional[str] = Field(default=None)
    status: VariantStatusEnum = Field(default=VariantStatusEnum.completed)
    is_active: bool = Field(default=True)
    swipe_index: int = Field(default=0)
    created_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)

    lorebook_trace: list[dict] | None = Field(default=None, sa_column=Column(JSON(none_as_null=True), nullable=True))

    generation_user_id: Optional[uuid.UUID] = None
    generation_heartbeat_at: Optional[datetime] = Field(default=None, sa_type=UTCDateTime)

    message: Optional["Message"] = Relationship(back_populates="variants")
