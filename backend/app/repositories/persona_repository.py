from sqlmodel import Session, select
from app.models.persona import Persona
import uuid

def create_persona(session: Session, persona: Persona) -> Persona:
    session.add(persona)
    session.commit()
    session.refresh(persona)
    return persona

def get_persona_by_id(session: Session, persona_id: uuid.UUID) -> Persona | None:
    return session.get(Persona, persona_id)

def get_personas_by_user(session: Session, user_id: uuid.UUID) -> list[Persona]:
    statement = select(Persona).where(Persona.user_id == user_id)
    return list(session.exec(statement).all())

def update_persona(session: Session, persona: Persona) -> Persona:
    session.add(persona)
    session.commit()
    session.refresh(persona)
    return persona

def delete_persona(session: Session, persona: Persona) -> None:
    session.delete(persona)
    session.commit()
