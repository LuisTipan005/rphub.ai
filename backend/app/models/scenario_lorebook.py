from datetime import datetime, timezone
import uuid
from typing import Optional, TYPE_CHECKING
from sqlmodel import SQLModel, Field, Relationship

if TYPE_CHECKING:
    from .scenario import Scenario
    from .lorebook import Lorebook

class ScenarioLorebook(SQLModel, table=True):
    __tablename__ = "scenario_lorebooks"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    scenario_id: uuid.UUID = Field(foreign_key="scenarios.id", index=True, nullable=False)
    lorebook_id: uuid.UUID = Field(foreign_key="lorebooks.id", index=True, nullable=False)
    linked_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    scenario: Optional["Scenario"] = Relationship(back_populates="scenario_lorebooks")
    lorebook: Optional["Lorebook"] = Relationship(back_populates="scenario_lorebooks")
