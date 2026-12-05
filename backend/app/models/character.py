from datetime import datetime
from enum import Enum
from typing import List, Optional, TYPE_CHECKING
import uuid

from sqlmodel import SQLModel, Field, Relationship
from app.models.types import UTCDateTime, utc_now
from app.models.character_tag import CharacterTag

if TYPE_CHECKING:
    from .user import User
    from .chat import Chat
    from .tag import Tag
    from .post import Post
    from .character_lorebook import CharacterLorebook

class VisibilityEnum(str, Enum):
    private = "private"
    unlisted = "unlisted"
    public = "public"

class Character(SQLModel, table=True):
    __tablename__ = "characters"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID = Field(foreign_key="users.id", index=True)
    
    name: str
    avatar_url: Optional[str] = None
    short_description: Optional[str] = Field(default=None)
    description: Optional[str] = None
    personality: Optional[str] = None
    scenario: Optional[str] = None
    first_message: Optional[str] = None
    example_dialogue: Optional[str] = None
    
    visibility: VisibilityEnum = Field(default=VisibilityEnum.private)
    
    created_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)
    updated_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)

    user: Optional["User"] = Relationship(back_populates="characters")
    chats: List["Chat"] = Relationship(back_populates="character")
    
    tags: List["Tag"] = Relationship(back_populates="characters", link_model=CharacterTag)
    posts: List["Post"] = Relationship(back_populates="character")
    character_lorebooks: List["CharacterLorebook"] = Relationship(back_populates="character")
