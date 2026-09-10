import uuid
from sqlmodel import SQLModel, Field

class CharacterTag(SQLModel, table=True):
    __tablename__ = "character_tags"

    character_id: uuid.UUID = Field(foreign_key="characters.id", primary_key=True)
    tag_id: uuid.UUID = Field(foreign_key="tags.id", primary_key=True)
