import uuid
from datetime import datetime
from pydantic import BaseModel

class ChatLorebookCreate(BaseModel):
    lorebook_id: uuid.UUID

class ChatLorebookRead(BaseModel):
    id: uuid.UUID
    chat_id: uuid.UUID
    lorebook_id: uuid.UUID
    is_active: bool
    linked_at: datetime
    
    class Config:
        from_attributes = True

class ChatLorebookDetails(ChatLorebookRead):
    lorebook_name: str | None = None


class ChatLorebookUpdate(BaseModel):
    is_active: bool
