from datetime import datetime
from typing import Optional, List, TYPE_CHECKING
import uuid
from sqlmodel import SQLModel, Field, Relationship
from app.models.types import UTCDateTime, utc_now

if TYPE_CHECKING:
    from .post import Post
    from .persona import Persona


class PostComment(SQLModel, table=True):
    __tablename__ = "post_comments"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    post_id: uuid.UUID = Field(foreign_key="posts.id", index=True)
    persona_id: Optional[uuid.UUID] = Field(default=None, foreign_key="personas.id", nullable=True)
    author_user_id: uuid.UUID | None = Field(default=None, foreign_key="users.id", ondelete="SET NULL")
    parent_comment_id: Optional[uuid.UUID] = Field(
        default=None, foreign_key="post_comments.id", nullable=True
    )
    content: str
    is_bot_reply: bool = Field(default=False)
    created_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)

    post: Optional["Post"] = Relationship(back_populates="comments")
    persona: Optional["Persona"] = Relationship()
