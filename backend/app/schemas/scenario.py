from typing import Optional, List
import uuid
from datetime import datetime
from pydantic import BaseModel

class ScenarioBase(BaseModel):
    name: str
    description: Optional[str] = None
    opening_scenario: str
    objective: Optional[str] = None
    visibility: str = "private"

class ScenarioCreate(ScenarioBase):
    pass

class ScenarioUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    opening_scenario: Optional[str] = None
    objective: Optional[str] = None
    visibility: Optional[str] = None

class ScenarioRead(ScenarioBase):
    id: uuid.UUID
    user_id: uuid.UUID
    created_at: datetime
    updated_at: datetime
    lorebook_count: Optional[int] = 0

    class Config:
        from_attributes = True
