from datetime import datetime
from typing import Optional, TYPE_CHECKING
import uuid
from sqlmodel import SQLModel, Field, Relationship, UniqueConstraint
from app.models.types import UTCDateTime, utc_now

if TYPE_CHECKING:
    from .post import Post
    from .user import User


class PostLike(SQLModel, table=True):
    __tablename__ = "post_likes"
    __table_args__ = (UniqueConstraint("post_id", "user_id", name="uq_post_like"),)

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    post_id: uuid.UUID = Field(foreign_key="posts.id", index=True)
    user_id: uuid.UUID = Field(foreign_key="users.id", index=True)
    created_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)

    post: Optional["Post"] = Relationship(back_populates="likes")
