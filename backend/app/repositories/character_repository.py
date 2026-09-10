from sqlmodel import Session, select
from app.models.character import Character
import uuid

def create_character(session: Session, character: Character) -> Character:
    session.add(character)
    session.commit()
    session.refresh(character)
    return character

def get_character_by_id(session: Session, character_id: uuid.UUID) -> Character | None:
    return session.get(Character, character_id)

def get_characters_by_user(session: Session, user_id: uuid.UUID) -> list[Character]:
    statement = select(Character).where(Character.user_id == user_id)
    return list(session.exec(statement).all())

def get_public_characters(session: Session) -> list[Character]:
    statement = select(Character).where(Character.visibility == "public")
    return list(session.exec(statement).all())

def update_character(session: Session, character: Character) -> Character:
    session.add(character)
    session.commit()
    session.refresh(character)
    return character

def delete_character(session: Session, character: Character) -> None:
    session.delete(character)
    session.commit()
