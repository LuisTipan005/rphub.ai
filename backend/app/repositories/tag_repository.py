from sqlmodel import Session, select
from app.models.tag import Tag
from app.models.character_tag import CharacterTag
import uuid

def get_or_create_tag(session: Session, name: str) -> Tag:
    statement = select(Tag).where(Tag.name == name)
    existing = session.exec(statement).first()
    if existing:
        return existing
    tag = Tag(name=name)
    session.add(tag)
    session.commit()
    session.refresh(tag)
    return tag

def get_all_tags(session: Session) -> list[Tag]:
    return list(session.exec(select(Tag)).all())

def link_tag_to_character(session: Session, character_id: uuid.UUID, tag_id: uuid.UUID) -> None:
    link = CharacterTag(character_id=character_id, tag_id=tag_id)
    session.add(link)
    session.commit()
