from datetime import datetime
from typing import Optional, TYPE_CHECKING
import uuid

from sqlmodel import SQLModel, Field, Relationship
from app.models.types import UTCDateTime, utc_now

if TYPE_CHECKING:
    from .user import User

# ------------------------------------------------------------------
# TABLA: USER_SETTINGS (Configuración de Preferencias)
# ------------------------------------------------------------------
class UserSettings(SQLModel, table=True):
    __tablename__ = "user_settings"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID = Field(foreign_key="users.id", unique=True, index=True)
    
    theme: str = Field(default="dark")
    language: str = Field(default="es")
    nsfw_enabled: bool = Field(default=False)
    notifications_enabled: bool = Field(default=True)
    
    updated_at: datetime = Field(default_factory=utc_now, sa_type=UTCDateTime)

    # Relación bidireccional con User
    user: Optional["User"] = Relationship(back_populates="settings")
