import uuid
from datetime import datetime
from typing import Optional
from pydantic import BaseModel

class MemoryCreate(BaseModel):
    content: str
    importance_level: int = 1

class MemoryRead(BaseModel):
    id: uuid.UUID
    chat_id: uuid.UUID
    content: str
    importance_level: int
    created_at: datetime
    
    class Config:
        from_attributes = True

class MemoryUpdate(BaseModel):
    content: Optional[str] = None
    importance_level: Optional[int] = None
