from datetime import datetime, timezone
from typing import Optional, TYPE_CHECKING
import uuid

from sqlmodel import SQLModel, Field, Relationship

if TYPE_CHECKING:
    from .user import User

# ------------------------------------------------------------------
# TABLA: SESSIONS (Control de Sesiones y Refresh Tokens)
# ------------------------------------------------------------------
class UserSession(SQLModel, table=True):
    __tablename__ = "sessions"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID = Field(foreign_key="users.id", index=True)
    
    # Solo se guarda el hash SHA-256 del refresh token, nunca el token en claro:
    # una copia filtrada de la base no sirve para suplantar sesiones.
    refresh_token_hash: str = Field(unique=True, index=True)
    # Rotación: cada refresh emite un token nuevo. Se recuerda el anterior para
    # detectar si alguien reutiliza uno ya rotado (señal de robo).
    previous_refresh_token_hash: Optional[str] = Field(default=None, index=True)
    rotated_at: Optional[datetime] = Field(default=None)
    device_info: Optional[str] = Field(default=None)
    expires_at: datetime
    is_revoked: bool = Field(default=False)
    
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    # Relación bidireccional con User
    user: Optional["User"] = Relationship(back_populates="sessions")
