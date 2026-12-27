import uuid
from typing import Literal

from sqlalchemy import BigInteger
from sqlmodel import Field, SQLModel


UsageKind = Literal["chat", "swipe", "summary", "feed_post", "feed_comment"]


class LLMUsage(SQLModel, table=True):
    __tablename__ = "llm_usage"

    user_id: uuid.UUID = Field(foreign_key="users.id", ondelete="CASCADE", primary_key=True)
    kind: str = Field(primary_key=True, max_length=24)
    calls: int = Field(default=0, sa_type=BigInteger)
    input_tokens: int = Field(default=0, sa_type=BigInteger)
    output_tokens: int = Field(default=0, sa_type=BigInteger)
    total_tokens: int = Field(default=0, sa_type=BigInteger)
