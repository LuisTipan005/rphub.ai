import uuid
from datetime import datetime
from typing import Optional
from pydantic import BaseModel

class ChatCreate(BaseModel):
    persona_id: uuid.UUID
    character_id: uuid.UUID
    scenario_id: Optional[uuid.UUID] = None
    model: str = "deepseek/deepseek-chat"
    temperature: float = 1.0

class ChatRead(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    persona_id: uuid.UUID
    character_id: uuid.UUID
    model: str
    temperature: float
    is_archived: bool
    context_summary: Optional[str] = None
    scenario_id: Optional[uuid.UUID] = None
    current_objective: Optional[str] = None
    mission_status: Optional[str] = None
    mission_completed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    
    class Config:
        from_attributes = True

class ChatUpdate(BaseModel):
    model: Optional[str] = None
    temperature: Optional[float] = None
    persona_id: Optional[uuid.UUID] = None
    current_objective: Optional[str] = None
