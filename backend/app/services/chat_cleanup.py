"""Borrado de chats con todo lo que cuelga de ellos.

Lo usan el borrado de un chat, de un personaje y de una persona. Está en un módulo
propio porque chat_service ya importa character_service y persona_service: si estos
importaran chat_service habría un import circular.
"""
import logging
import uuid
from collections.abc import Iterable

from sqlalchemy import delete, update
from sqlmodel import Session, select

from app.models.chat import Chat
from app.models.chat_lorebook import ChatLorebook
from app.models.memory import Memory
from app.models.message import Message
from app.models.post import Post
from app.repositories import chroma_repository, message_repository

logger = logging.getLogger(__name__)


def delete_chats(session: Session, chats: Iterable[Chat]) -> list[uuid.UUID]:
    """Borra los chats y sus dependencias en la misma transacción, sin hacer commit.

    Los posts se conservan sin referencia al chat.
    Después del commit hay que llamar a `purge_memory_vectors` con los ids devueltos.
    """
    chat_ids = [chat.id for chat in chats]
    if not chat_ids:
        return []

    # Impide que se añadan dependencias a estos chats mientras se borran.
    session.exec(select(Chat.id).where(Chat.id.in_(chat_ids)).order_by(Chat.id).with_for_update()).all()
    session.execute(update(Post).where(Post.source_chat_id.in_(chat_ids)).values(source_chat_id=None))
    session.execute(delete(ChatLorebook).where(ChatLorebook.chat_id.in_(chat_ids)))
    session.execute(delete(Memory).where(Memory.chat_id.in_(chat_ids)))
    message_repository.delete_messages_where(session, Message.chat_id.in_(chat_ids))
    session.execute(delete(Chat).where(Chat.id.in_(chat_ids)))
    return chat_ids


def chats_where(session: Session, *conditions) -> list[Chat]:
    return list(session.exec(select(Chat).where(*conditions)).all())


def purge_memory_vectors(chat_ids: Iterable[uuid.UUID]) -> None:
    """Borra de ChromaDB las memorias de los chats. Se llama DESPUÉS del commit.

    ChromaDB no participa en la transacción de PostgreSQL. Si falla, los chats ya están
    borrados y el error queda en el log para limpiarlo a mano; no se deshace nada.
    """
    for chat_id in chat_ids:
        try:
            chroma_repository.delete_memories_by_chat(str(chat_id))
        except Exception:
            logger.exception("No se pudieron borrar de ChromaDB las memorias del chat %s", chat_id)
