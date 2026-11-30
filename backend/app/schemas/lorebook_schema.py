import uuid
from datetime import datetime
from typing import Optional
from pydantic import BaseModel
from app.models.character import VisibilityEnum

# Visibilidad: private = solo el dueño · unlisted = usable por quien tenga el id
# (no aparece en listados) · public = cualquiera puede encontrarlo y usarlo.
# Usar no es editar: modificar o borrar sigue siendo solo del dueño.

class LorebookCreate(BaseModel):
    name: str
    description: Optional[str] = None
    visibility: VisibilityEnum = VisibilityEnum.private

class LorebookRead(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    name: str
    description: Optional[str]
    visibility: VisibilityEnum
    created_at: datetime
    updated_at: datetime
    entries_count: int = 0
    
    class Config:
        from_attributes = True

class LorebookUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    visibility: Optional[VisibilityEnum] = None
