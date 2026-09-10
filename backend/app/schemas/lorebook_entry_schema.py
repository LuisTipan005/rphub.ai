import uuid
from datetime import datetime
from typing import Optional
from pydantic import BaseModel

class LorebookEntryCreate(BaseModel):
    content: str
    keywords: Optional[str] = None  # comma-separated, e.g. "rey,corona,trono"
    priority: int = 0

class LorebookEntryRead(BaseModel):
    id: uuid.UUID
    lorebook_id: uuid.UUID
    content: str
    keywords: Optional[str] = None
    priority: int
    created_at: datetime
    
    class Config:
        from_attributes = True

class LorebookEntryUpdate(BaseModel):
    content: Optional[str] = None
    keywords: Optional[str] = None
    priority: Optional[int] = None
