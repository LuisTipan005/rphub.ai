from app.core.pagination import Page, paginate
from sqlmodel import Session, select
from app.models.character import Character, VisibilityEnum
from app.models.chat import Chat
from app.services.account_access import visible_authors
from app.models.chat_lorebook import ChatLorebook
import uuid

def create_chat(session: Session, chat: Chat) -> Chat:
    session.add(chat)
    session.commit()
    session.refresh(chat)
    return chat

def get_chat_by_id(session: Session, chat_id: uuid.UUID, *, for_update: bool = False) -> Chat | None:
    return session.get(Chat, chat_id, with_for_update=for_update)

def get_chats_by_user(
    session: Session,
    user_id: uuid.UUID,
    page: Page,
    archived: bool = False,
    character_id: uuid.UUID | None = None,
    persona_id: uuid.UUID | None = None,
) -> list[tuple[Chat, str | None, str | None]]:
    # El JOIN conserva el chat y solo devuelve los datos de personajes visibles para el usuario.
    statement = (
        select(Chat, Character.name, Character.avatar_url)
        .outerjoin(Character, (
            (Character.id == Chat.character_id)
            & ((Character.user_id == user_id) | (Character.visibility != VisibilityEnum.private))
            & visible_authors(session, user_id, Character.user_id)
        ))
        .where(Chat.user_id == user_id, Chat.is_archived == archived, Chat.scenario_id.is_(None))
    )
    if character_id:
        statement = statement.where(Chat.character_id == character_id)
    if persona_id:
        statement = statement.where(Chat.persona_id == persona_id)
    statement = statement.order_by(Chat.created_at.desc(), Chat.id)
    return list(session.exec(paginate(statement, page)).all())

def update_chat(session: Session, chat: Chat) -> Chat:
    session.add(chat)
    session.commit()
    session.refresh(chat)
    return chat

def link_lorebook_to_chat(session: Session, chat_lorebook: ChatLorebook) -> ChatLorebook:
    session.add(chat_lorebook)
    session.commit()
    session.refresh(chat_lorebook)
    return chat_lorebook

def get_lorebooks_by_chat(session: Session, chat_id: uuid.UUID) -> list[ChatLorebook]:
    statement = select(ChatLorebook).where(ChatLorebook.chat_id == chat_id)
    return list(session.exec(statement).all())

def get_chat_lorebook(session: Session, chat_id: uuid.UUID, lorebook_id: uuid.UUID) -> ChatLorebook | None:
    statement = select(ChatLorebook).where(ChatLorebook.chat_id == chat_id, ChatLorebook.lorebook_id == lorebook_id)
    return session.exec(statement).first()

def update_chat_lorebook(session: Session, cl: ChatLorebook) -> ChatLorebook:
    session.add(cl)
    session.commit()
    session.refresh(cl)
    return cl

def delete_chat_lorebook(session: Session, cl: ChatLorebook) -> None:
    session.delete(cl)
    session.commit()

def get_chat_by_persona_and_character(session: Session, persona_id: uuid.UUID, character_id: uuid.UUID) -> Chat | None:
    """Returns the most recent chat between a specific persona and character, or None."""
    statement = (
        select(Chat)
        .where(Chat.persona_id == persona_id, Chat.character_id == character_id)
        .order_by(Chat.created_at.desc())
    )
    return session.exec(statement).first()
