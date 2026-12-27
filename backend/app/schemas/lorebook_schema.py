import uuid
from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, Field
from app.schemas.lorebook_entry_schema import LorebookEditorEntry
from app.models.character import VisibilityEnum

# Visibilidad: private = solo el dueño · unlisted = usable por quien tenga el id
# (no aparece en listados) · public = cualquiera puede encontrarlo y usarlo.
# Usar no es editar: modificar o borrar sigue siendo solo del dueño.

class LorebookCreate(BaseModel):
    name: str
    description: Optional[str] = None
    visibility: VisibilityEnum = VisibilityEnum.private
    scan_depth: int = Field(default=3, ge=1, le=10)

class LorebookAction(BaseModel):
    href: str
    method: Literal["POST", "PATCH", "DELETE"]


class LorebookRead(BaseModel):
    actions: dict[Literal["edit", "delete", "link", "unlink"], LorebookAction] = Field(default_factory=dict)
    id: uuid.UUID
    user_id: uuid.UUID
    name: str
    description: Optional[str]
    visibility: VisibilityEnum
    created_at: datetime
    updated_at: datetime
    entries_count: int = 0
    image_url: str | None = None
    scan_depth: int = 3
    
    class Config:
        from_attributes = True

class LorebookUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    visibility: Optional[VisibilityEnum] = None
    scan_depth: int | None = Field(default=None, ge=1, le=10)


class LorebookEditorSave(LorebookCreate):
    name: str = Field(min_length=1, max_length=160)
    entries: list[LorebookEditorEntry]
    character_links: dict[uuid.UUID, bool] = Field(default_factory=dict)


class LorebookPreviewRequest(BaseModel):
    name: str = ""
    scan_depth: int = Field(default=3, ge=1, le=10)
    entries: list[LorebookEditorEntry]
    messages: list[str] = Field(default_factory=list, max_length=10)
