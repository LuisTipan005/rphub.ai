from datetime import datetime, timezone
from typing import List, Optional, TYPE_CHECKING
import uuid

from sqlmodel import SQLModel, Field, Relationship

if TYPE_CHECKING:
    from .user import User
    from .chat import Chat

class Persona(SQLModel, table=True):
    __tablename__ = "personas"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID = Field(foreign_key="users.id", index=True)
    
    name: str
    description: Optional[str] = None
    avatar_url: Optional[str] = None
    is_default: bool = Field(default=False)
    
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    # Relación bidireccional con User
    user: Optional["User"] = Relationship(back_populates="personas")
    chats: List["Chat"] = Relationship(back_populates="persona")
