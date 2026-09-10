import uuid
from sqlmodel import Session, select

from app.models.persona import Persona
from app.schemas.persona_schema import PersonaCreate, PersonaUpdate
from app.repositories import persona_repository
from app.core.exceptions import PersonaNotFoundException

def _ensure_single_default(session: Session, user_id: uuid.UUID, new_default_id: uuid.UUID):
    # Set all other personas to is_default = False
    statement = select(Persona).where(Persona.user_id == user_id, Persona.id != new_default_id, Persona.is_default == True)
    old_defaults = session.exec(statement).all()
    for p in old_defaults:
        p.is_default = False
        session.add(p)
    session.commit()

def create_persona(session: Session, user_id: uuid.UUID, persona_in: PersonaCreate) -> Persona:
    # Check if this is the first persona
    existing_personas = get_personas_by_user(session, user_id)
    is_first = len(existing_personas) == 0
    
    new_persona = Persona(
        user_id=user_id,
        name=persona_in.name,
        description=persona_in.description,
        avatar_url=persona_in.avatar_url,
        is_default=persona_in.is_default or is_first
    )
    
    created = persona_repository.create_persona(session, new_persona)
    if created.is_default:
        _ensure_single_default(session, user_id, created.id)
    return created

def get_personas_by_user(session: Session, user_id: uuid.UUID) -> list[Persona]:
    return persona_repository.get_personas_by_user(session, user_id)

def get_persona(session: Session, user_id: uuid.UUID, persona_id: uuid.UUID) -> Persona:
    persona = persona_repository.get_persona_by_id(session, persona_id)
    if not persona or persona.user_id != user_id:
        raise PersonaNotFoundException()
    return persona

def update_persona(session: Session, user_id: uuid.UUID, persona_id: uuid.UUID, persona_in: PersonaUpdate) -> Persona:
    persona = get_persona(session, user_id, persona_id)
    
    update_data = persona_in.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(persona, key, value)
        
    updated = persona_repository.update_persona(session, persona)
    
    if update_data.get('is_default') is True:
        _ensure_single_default(session, user_id, updated.id)
        
    return updated

def delete_persona(session: Session, user_id: uuid.UUID, persona_id: uuid.UUID) -> None:
    persona = get_persona(session, user_id, persona_id)
    persona_repository.delete_persona(session, persona)
