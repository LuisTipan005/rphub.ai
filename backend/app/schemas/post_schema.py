import uuid
from datetime import datetime
from typing import Literal, Optional, List
from pydantic import BaseModel, Field

from app.core.llm_models import DEFAULT_CHAT_MODEL
from app.models.character import VisibilityEnum


class PostCreate(BaseModel):
    post_type: str = "status_update"
    model: str = DEFAULT_CHAT_MODEL
    chat_id: uuid.UUID  # the active chat that provides context


class PostAction(BaseModel):
    href: str
    method: Literal["POST", "DELETE"]
    chat_id: uuid.UUID | None = None
    persona_id: uuid.UUID | None = None


class PostRead(BaseModel):
    actions: dict[Literal["like", "unlike", "comment", "delete"], PostAction] = Field(default_factory=dict)
    id: uuid.UUID
    character_id: uuid.UUID
    post_type: str
    content: str
    source_chat_id: Optional[uuid.UUID] = None
    created_at: datetime
    like_count: int = 0
    user_has_liked: bool = False
    comment_count: int = 0

    class Config:
        from_attributes = True


class PostAuthor(BaseModel):
    """El personaje que publica, con lo justo para pintar una publicación."""
    id: uuid.UUID
    name: str
    avatar_url: Optional[str] = None
    visibility: VisibilityEnum


class FeedPostRead(PostRead):
    character: PostAuthor


class PostCommentCreate(BaseModel):
    content: str
    persona_id: uuid.UUID
    chat_id: uuid.UUID  # the active chat that provides context


class PostCommentRead(BaseModel):
    id: uuid.UUID
    post_id: uuid.UUID
    persona_id: Optional[uuid.UUID] = None
    parent_comment_id: Optional[uuid.UUID] = None
    content: str
    is_bot_reply: bool
    created_at: datetime
    persona_name: Optional[str] = None
    persona_avatar_url: Optional[str] = None

    class Config:
        from_attributes = True
