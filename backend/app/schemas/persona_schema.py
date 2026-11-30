import uuid
from datetime import datetime
from typing import Optional
from pydantic import BaseModel

class PersonaCreate(BaseModel):
    name: str
    description: Optional[str] = None
    avatar_url: Optional[str] = None
    is_default: bool = False

class PersonaRead(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    name: str
    description: Optional[str]
    avatar_url: Optional[str]
    is_default: bool
    created_at: datetime
    updated_at: datetime
    
    class Config:
        from_attributes = True

class PersonaUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    avatar_url: Optional[str] = None
    is_default: Optional[bool] = None


class PersonaDeletionImpact(BaseModel):
    """Lo que se borrará junto con la persona. Lo muestra el diálogo de confirmación."""
    chats: int
