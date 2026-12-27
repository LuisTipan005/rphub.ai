import uuid
from datetime import datetime
from typing import Literal, Optional, List
from pydantic import BaseModel, Field
from app.schemas.lorebook_schema import LorebookAction
from app.schemas.tag_schema import TagRead

class CharacterCreate(BaseModel):
    name: str
    avatar_url: Optional[str] = None
    short_description: Optional[str] = None
    description: Optional[str] = None
    personality: Optional[str] = None
    scenario: Optional[str] = None
    first_message: Optional[str] = None
    example_dialogue: Optional[str] = None
    visibility: str = "private"
    tag_ids: List[uuid.UUID] = []
    lorebook_ids: List[uuid.UUID] = []

class CharacterAction(BaseModel):
    href: str
    method: Literal["PATCH", "DELETE", "POST"]


class CharacterRead(BaseModel):
    lorebook_actions: dict[Literal["link", "unlink"], LorebookAction] = Field(default_factory=dict)
    actions: dict[Literal["edit", "delete", "start_chat"], CharacterAction] = {}
    id: uuid.UUID
    user_id: uuid.UUID
    name: str
    avatar_url: Optional[str]
    short_description: Optional[str]
    description: Optional[str]
    personality: Optional[str]
    scenario: Optional[str]
    first_message: Optional[str]
    example_dialogue: Optional[str]
    visibility: str
    created_at: datetime
    updated_at: datetime
    tags: List["TagRead"] = []
    
    class Config:
        from_attributes = True

class CharacterUpdate(BaseModel):
    name: Optional[str] = None
    avatar_url: Optional[str] = None
    short_description: Optional[str] = None
    description: Optional[str] = None
    personality: Optional[str] = None
    scenario: Optional[str] = None
    first_message: Optional[str] = None
    example_dialogue: Optional[str] = None
    visibility: Optional[str] = None
    tag_ids: Optional[List[uuid.UUID]] = None
    lorebook_ids: Optional[List[uuid.UUID]] = None
    lorebook_links: dict[uuid.UUID, bool] | None = None


class CharacterDeletionImpact(BaseModel):
    """Lo que se borrará junto con el personaje. Lo muestra el diálogo de confirmación."""
    own_chats: int
    other_users_chats: int
    posts: int
