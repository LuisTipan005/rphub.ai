import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ActivationMode = Literal["always", "keywords"]


class LorebookEntryCreate(BaseModel):
    content: str
    keywords: str | None = None
    priority: int = 0
    title: str = Field(default="", max_length=160)
    enabled: bool = True
    activation_mode: ActivationMode = "keywords"


class LorebookEntryRead(LorebookEntryCreate):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    lorebook_id: uuid.UUID
    created_at: datetime


class LorebookEntryUpdate(BaseModel):
    content: str | None = None
    keywords: str | None = None
    priority: int | None = None
    title: str | None = Field(default=None, max_length=160)
    enabled: bool | None = None
    activation_mode: ActivationMode | None = None


class LorebookEditorEntry(LorebookEntryCreate):
    id: uuid.UUID | None = None


class LorebookTrace(BaseModel):
    entry_id: str
    lorebook_name: str
    title: str
    mode: ActivationMode
    keyword: str | None = None
    message_offset: int | None = None
    outcome: Literal["included", "context_limit"]
