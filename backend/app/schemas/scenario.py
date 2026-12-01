from app.models.character import VisibilityEnum
from typing import Optional, List
import uuid
from datetime import datetime
from pydantic import BaseModel

class ScenarioBase(BaseModel):
    name: str
    description: Optional[str] = None
    opening_scenario: str
    objective: Optional[str] = None
    visibility: VisibilityEnum = VisibilityEnum.private

class ScenarioCreate(ScenarioBase):
    pass

class ScenarioUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    opening_scenario: Optional[str] = None
    objective: Optional[str] = None
    visibility: Optional[VisibilityEnum] = None

class ScenarioRead(ScenarioBase):
    id: uuid.UUID
    user_id: uuid.UUID
    created_at: datetime
    updated_at: datetime
    lorebook_count: Optional[int] = 0

    class Config:
        from_attributes = True


class ScenarioDeletionImpact(BaseModel):
    """Partidas que se borrarán con la misión. Lo muestra el diálogo de confirmación."""
    own_runs: int
    other_users_runs: int
