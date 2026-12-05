from datetime import datetime
import uuid

from sqlalchemy import CheckConstraint
from sqlmodel import Field, SQLModel
from app.models.types import UTCDateTime, utc_now


class UserBlock(SQLModel, table=True):
    __tablename__ = "user_blocks"
    __table_args__ = (CheckConstraint("blocker_id <> blocked_id", name="ck_user_blocks_distinct"),)

    blocker_id: uuid.UUID = Field(foreign_key="users.id", primary_key=True, ondelete="CASCADE")
    blocked_id: uuid.UUID = Field(foreign_key="users.id", primary_key=True, index=True, ondelete="CASCADE")


class ParentalControl(SQLModel, table=True):
    __tablename__ = "parental_controls"

    user_id: uuid.UUID = Field(foreign_key="users.id", primary_key=True, ondelete="CASCADE")
    pin_hash: str
    restrict_community: bool
    restrict_generation: bool
    failed_attempts: int = 0
    locked_until: datetime | None = Field(default=None, sa_type=UTCDateTime)


class ProblemReport(SQLModel, table=True):
    __tablename__ = "problem_reports"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID = Field(foreign_key="users.id", index=True, ondelete="CASCADE")
    subject: str = Field(max_length=120)
    description: str = Field(max_length=3000)
    resolved: bool = False
    created_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)


class SupportNotification(SQLModel, table=True):
    __tablename__ = "support_notifications"

    recipient_id: uuid.UUID = Field(foreign_key="users.id", primary_key=True, ondelete="CASCADE")
    report_id: uuid.UUID = Field(foreign_key="problem_reports.id", primary_key=True, index=True, ondelete="CASCADE")
    kind: str = Field(default="submitted", primary_key=True)
    created_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)
    read_at: datetime | None = Field(default=None, sa_type=UTCDateTime)
