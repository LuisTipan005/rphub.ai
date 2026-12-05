from datetime import datetime
from typing import Optional, List, TYPE_CHECKING
from enum import Enum
import uuid
from sqlmodel import SQLModel, Field, Relationship
from app.models.types import UTCDateTime, utc_now

if TYPE_CHECKING:
    from .character import Character
    from .post_comment import PostComment
    from .post_like import PostLike
    from .chat import Chat


class PostTypeEnum(str, Enum):
    status_update = "status_update"
    chronicle = "chronicle"


class Post(SQLModel, table=True):
    __tablename__ = "posts"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    character_id: uuid.UUID = Field(foreign_key="characters.id", index=True)
    post_type: PostTypeEnum = Field(default=PostTypeEnum.status_update)
    content: str
    source_chat_id: Optional[uuid.UUID] = Field(
        default=None, foreign_key="chats.id", nullable=True
    )
    created_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)

    character: Optional["Character"] = Relationship(back_populates="posts")
    comments: List["PostComment"] = Relationship(back_populates="post")
    likes: List["PostLike"] = Relationship(back_populates="post")
