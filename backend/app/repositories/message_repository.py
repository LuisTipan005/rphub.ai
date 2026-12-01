from sqlmodel import Session, select, func
from sqlalchemy.orm import selectinload
from app.models.message import Message
import uuid
from typing import Optional

def create_message(session: Session, message: Message) -> Message:
    session.add(message)
    session.commit()
    session.refresh(message)
    return message

def get_message_by_id(session: Session, message_id: uuid.UUID) -> Message | None:
    return session.get(Message, message_id)

def get_messages_by_chat(
    session: Session,
    chat_id: uuid.UUID,
    limit: Optional[int] = None,
    before_position: Optional[int] = None,
) -> list[Message]:
    stmt = select(Message).options(selectinload(Message.variants)).where(Message.chat_id == chat_id)
    if before_position is not None:
        stmt = stmt.where(Message.position < before_position)
    if limit is not None:
        # Fetch the N most recent, then reverse to keep chronological order
        stmt = stmt.order_by(Message.position.desc()).limit(limit)
        return list(reversed(list(session.exec(stmt).unique().all())))
    stmt = stmt.order_by(Message.position)
    return list(session.exec(stmt).unique().all())

def get_last_position(session: Session, chat_id: uuid.UUID) -> int:
    stmt = select(func.max(Message.position)).where(Message.chat_id == chat_id)
    result = session.exec(stmt).one_or_none()
    return result if result is not None else -1

def update_message(session: Session, message: Message) -> Message:
    session.add(message)
    session.commit()
    session.refresh(message)
    return message

def delete_messages_after_position(session: Session, chat_id: uuid.UUID, position: int, *, commit: bool = True) -> None:
    statement = select(Message).where(Message.chat_id == chat_id, Message.position > position)
    messages = session.exec(statement).all()
    for m in messages:
        session.delete(m)
    if commit:
        session.commit()

def delete_message(session: Session, message: Message) -> None:
    session.delete(message)
    session.commit()
