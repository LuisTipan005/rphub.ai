from datetime import datetime
from typing import List, Optional, TYPE_CHECKING
import uuid

from sqlalchemy import BigInteger
from sqlmodel import SQLModel, Field, Relationship
from app.models.types import UTCDateTime, utc_now

if TYPE_CHECKING:
    from .user_settings import UserSettings
    from .session import UserSession
    from .persona import Persona
    from .character import Character
    from .lorebook import Lorebook
    from .chat import Chat
    from .scenario import Scenario

# ------------------------------------------------------------------
# TABLA: USERS (Usuarios Principales)
# ------------------------------------------------------------------
class User(SQLModel, table=True):
    __tablename__ = "users"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    email: str = Field(unique=True, index=True, nullable=False)
    username: str = Field(unique=True, index=True, nullable=False)
    password_hash: str = Field(nullable=False)
    avatar_url: Optional[str] = Field(default=None)
    
    created_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)
    updated_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)

    total_tokens_used: int = Field(default=0, sa_type=BigInteger)

    # Relaciones
    settings: Optional["UserSettings"] = Relationship(back_populates="user")
    sessions: List["UserSession"] = Relationship(back_populates="user")
    personas: List["Persona"] = Relationship(back_populates="user")
    characters: List["Character"] = Relationship(back_populates="user")
    lorebooks: List["Lorebook"] = Relationship(back_populates="user")
    chats: List["Chat"] = Relationship(back_populates="user")
    scenarios: List["Scenario"] = Relationship(back_populates="user")