import uuid
from datetime import datetime
from typing import Optional
from pydantic import BaseModel

class MessageCreate(BaseModel):
    content: str   # solo el mensaje del usuario; la respuesta del bot se genera internamente

class MessageVariantRead(BaseModel):
    id: uuid.UUID
    content: Optional[str]
    status: str
    is_active: bool
    swipe_index: int
    created_at: datetime
    
    class Config:
        from_attributes = True

class MessageRead(BaseModel):
    id: uuid.UUID
    chat_id: uuid.UUID
    role: str
    is_initial: bool
    is_pinned: bool
    position: int
    created_at: datetime
    variants: list[MessageVariantRead] = []
    
    class Config:
        from_attributes = True

class MessageUpdate(BaseModel):
    content: str

class MessagePinUpdate(BaseModel):
    is_pinned: bool
