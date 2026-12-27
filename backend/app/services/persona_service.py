import uuid
from sqlalchemy import func, update
from sqlmodel import Session, select

from app.models.chat import Chat
from app.models.persona import Persona
from app.models.user import User
from app.models.post_comment import PostComment
from app.schemas.persona_schema import PersonaCreate, PersonaDeletionImpact, PersonaUpdate
from app.services import chat_cleanup
from app.repositories import persona_repository
from app.core.exceptions import PersonaNotFoundException

def _lock_default_selection(session: Session, user_id: uuid.UUID) -> None:
    session.exec(select(User.id).where(User.id == user_id).with_for_update()).one()


def _clear_other_defaults(session: Session, user_id: uuid.UUID, persona_id: uuid.UUID) -> None:
    session.execute(
        update(Persona)
        .where(Persona.user_id == user_id, Persona.id != persona_id, Persona.is_default.is_(True))
        .values(is_default=False)
    )


def create_persona(session: Session, user_id: uuid.UUID, persona_in: PersonaCreate) -> Persona:
    _lock_default_selection(session, user_id)
    is_first = session.exec(select(Persona.id).where(Persona.user_id == user_id).limit(1)).first() is None
    persona = Persona(**persona_in.model_dump(exclude={"is_default"}), user_id=user_id,
                      is_default=persona_in.is_default or is_first)
    if persona.is_default:
        _clear_other_defaults(session, user_id, persona.id)
    return persona_repository.create_persona(session, persona)


def get_personas_by_user(session: Session, user_id: uuid.UUID) -> list[Persona]:
    return persona_repository.get_personas_by_user(session, user_id)

def get_persona(session: Session, user_id: uuid.UUID, persona_id: uuid.UUID) -> Persona:
    persona = persona_repository.get_persona_by_id(session, persona_id)
    if not persona or persona.user_id != user_id:
        raise PersonaNotFoundException()
    return persona

def update_persona(session: Session, user_id: uuid.UUID, persona_id: uuid.UUID, persona_in: PersonaUpdate) -> Persona:
    update_data = persona_in.model_dump(exclude_unset=True)
    if update_data.get("is_default") is True:
        _lock_default_selection(session, user_id)
    persona = get_persona(session, user_id, persona_id)
    if update_data.get("is_default") is True:
        _clear_other_defaults(session, user_id, persona.id)
    for key, value in update_data.items():
        setattr(persona, key, value)
    return persona_repository.update_persona(session, persona)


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
