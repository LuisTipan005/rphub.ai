from sqlmodel import Session, select, func
from sqlalchemy import delete
from sqlalchemy.orm import selectinload
from app.models.message import Message
from app.models.message_variant import MessageVariant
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
    *,
    from_position: Optional[int] = None,
) -> list[Message]:
    stmt = select(Message).options(selectinload(Message.variants)).where(Message.chat_id == chat_id)
    if before_position is not None:
        stmt = stmt.where(Message.position < before_position)
    if from_position is not None:
        stmt = stmt.where(Message.position >= from_position)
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
    delete_messages_where(session, Message.chat_id == chat_id, Message.position > position)
    if commit:
        session.commit()

def delete_messages_where(session: Session, *conditions) -> None:
    message_ids = select(Message.id).where(*conditions)
    session.execute(delete(MessageVariant).where(MessageVariant.message_id.in_(message_ids)))
    session.execute(delete(Message).where(*conditions))


def delete_message(session: Session, message: Message) -> None:
    delete_messages_where(session, Message.id == message.id)
    session.commit()
