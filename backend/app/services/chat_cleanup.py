"""Borrado de chats con todo lo que cuelga de ellos.

Lo usan el borrado de un chat, de un personaje y de una persona. Está en un módulo
propio porque chat_service ya importa character_service y persona_service: si estos
importaran chat_service habría un import circular.
"""
import logging
import uuid
from collections.abc import Iterable

from sqlalchemy import update
from sqlmodel import Session, select

from app.models.chat import Chat
from app.models.post import Post
from app.repositories import chroma_repository

logger = logging.getLogger(__name__)


def delete_chats(session: Session, chats: Iterable[Chat]) -> list[uuid.UUID]:
    """Marca los chats para borrar, sin hacer commit, y devuelve sus ids.

    Mensajes, variantes, memorias y lorebooks vinculados se borran por la cascada del
    ORM (definida en los modelos). Los posts del feed que nacieron de estos chats se
    conservan, pero pierden la referencia al chat.
    Después del commit hay que llamar a `purge_memory_vectors` con los ids devueltos.
    """
    chats = list(chats)
    chat_ids = [chat.id for chat in chats]
    if not chat_ids:
        return []

    session.execute(update(Post).where(Post.source_chat_id.in_(chat_ids)).values(source_chat_id=None))
    for chat in chats:
        session.delete(chat)
    session.flush()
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
