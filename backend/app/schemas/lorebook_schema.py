import uuid
from datetime import datetime
from typing import Optional
from pydantic import BaseModel

class LorebookCreate(BaseModel):
    name: str
    description: Optional[str] = None

class LorebookRead(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    name: str
    description: Optional[str]
    created_at: datetime
    updated_at: datetime
    entries_count: int = 0
    
    class Config:
        from_attributes = True

class LorebookUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
