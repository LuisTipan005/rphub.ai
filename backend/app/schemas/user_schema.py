import uuid
from datetime import datetime
from decimal import Decimal
from typing import Optional
from pydantic import BaseModel, Field
from app.models.llm_usage import UsageKind

class UserCreate(BaseModel):
    email: str
    username: str
    password: str

class UserRead(BaseModel):
    id: uuid.UUID
    email: str
    username: str
    avatar_url: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class UserUpdate(BaseModel):
    email: Optional[str] = None
    username: Optional[str] = None

class SessionRead(BaseModel):
    id: uuid.UUID
    device_info: Optional[str] = None
    created_at: datetime
    expires_at: datetime
    
    class Config:
        from_attributes = True

class UserSettingsRead(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    theme: str
    language: str
    nsfw_enabled: bool
    notifications_enabled: bool
    updated_at: datetime
    
    class Config:
        from_attributes = True

class UserSettingsUpdate(BaseModel):
    theme: Optional[str] = None
    language: Optional[str] = None
    nsfw_enabled: Optional[bool] = None
    notifications_enabled: Optional[bool] = None

class LLMUsageRead(BaseModel):
    kind: UsageKind
    calls: int
    input_tokens: int
    output_tokens: int
    total_tokens: int

    class Config:
        from_attributes = True


class LLMBillingRead(BaseModel):
    kind: UsageKind
    model: str | None
    calls: int
    priced_calls: int
    cost_usd: Decimal | None
    input_tokens: int
    output_tokens: int
    first_call_at: datetime


class UserUsageRead(BaseModel):
    total_tokens_used: int
    by_kind: list[LLMUsageRead] = Field(default_factory=list)
    billing: list[LLMBillingRead] = Field(default_factory=list)
    
    class Config:
        from_attributes = True
