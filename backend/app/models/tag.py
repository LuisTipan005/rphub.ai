from typing import TYPE_CHECKING
import uuid

from sqlmodel import SQLModel, Field, Relationship
from app.models.character_tag import CharacterTag

if TYPE_CHECKING:
    from app.models.character import Character

class Tag(SQLModel, table=True):
    __tablename__ = "tags"

    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    name: str = Field(unique=True, index=True)

    characters: list["Character"] = Relationship(back_populates="tags", link_model=CharacterTag)
