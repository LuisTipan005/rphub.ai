import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from sqlalchemy import BigInteger, Numeric
from sqlmodel import Field, SQLModel
from app.models.types import UTCDateTime, utc_now


UsageKind = Literal["chat", "swipe", "summary", "feed_post", "feed_comment"]


class LLMUsage(SQLModel, table=True):
    __tablename__ = "llm_usage"

    user_id: uuid.UUID = Field(foreign_key="users.id", ondelete="CASCADE", primary_key=True)
    kind: str = Field(primary_key=True, max_length=24)
    calls: int = Field(default=0, sa_type=BigInteger)
    input_tokens: int = Field(default=0, sa_type=BigInteger)
    output_tokens: int = Field(default=0, sa_type=BigInteger)
    total_tokens: int = Field(default=0, sa_type=BigInteger)


class LLMUsageCall(SQLModel, table=True):
    __tablename__ = "llm_usage_calls"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID = Field(foreign_key="users.id", ondelete="CASCADE", index=True)
    kind: str = Field(max_length=24)
    model: str | None = Field(default=None)
    generation_id: str | None = Field(default=None, unique=True)
    cost_usd: Decimal | None = Field(default=None, sa_type=Numeric(24, 15))
    input_tokens: int = Field(sa_type=BigInteger)
    output_tokens: int = Field(sa_type=BigInteger)
    total_tokens: int = Field(sa_type=BigInteger)
    created_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)
