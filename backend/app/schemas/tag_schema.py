import uuid
from pydantic import BaseModel

class TagRead(BaseModel):
    id: uuid.UUID
    name: str

    class Config:
        from_attributes = True
