import uuid
from sqlalchemy import func, update
from sqlmodel import Session, select

from app.models.chat import Chat
from app.models.persona import Persona
from app.models.post_comment import PostComment
from app.schemas.persona_schema import PersonaCreate, PersonaDeletionImpact, PersonaUpdate
from app.services import chat_cleanup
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

def get_deletion_impact(session: Session, user_id: uuid.UUID, persona_id: uuid.UUID) -> PersonaDeletionImpact:
    get_persona(session, user_id, persona_id)
    chats = session.exec(select(func.count()).select_from(Chat).where(Chat.persona_id == persona_id)).one()
    return PersonaDeletionImpact(chats=chats)

def delete_persona(session: Session, user_id: uuid.UUID, persona_id: uuid.UUID) -> None:
    """Borra la persona y sus chats (con mensajes y memorias). Sus comentarios en el
    feed se conservan sin autor: el frontend los muestra como anónimos."""
    persona = get_persona(session, user_id, persona_id)

    chat_ids = chat_cleanup.delete_chats(session, chat_cleanup.chats_where(session, Chat.persona_id == persona_id))
    session.execute(update(PostComment).where(PostComment.persona_id == persona_id).values(persona_id=None))
    session.expire(persona)

    persona_repository.delete_persona(session, persona)  # hace commit
    chat_cleanup.purge_memory_vectors(chat_ids)
