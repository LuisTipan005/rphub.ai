from sqlmodel import Session, select
from app.models.memory import Memory
import uuid

def create_memory(session: Session, memory: Memory) -> Memory:
    session.add(memory)
    session.commit()
    session.refresh(memory)
    return memory

def get_memories_by_chat(session: Session, chat_id: uuid.UUID) -> list[Memory]:
    statement = select(Memory).where(Memory.chat_id == chat_id)
    return list(session.exec(statement).all())

def delete_memory(session: Session, memory: Memory) -> None:
    session.delete(memory)
    session.commit()

def delete_all_memories_by_chat(session: Session, chat_id: uuid.UUID) -> None:
    statement = select(Memory).where(Memory.chat_id == chat_id)
    memories = session.exec(statement).all()
    for m in memories:
        session.delete(m)
    session.commit()

def get_memory_by_id(session: Session, memory_id: uuid.UUID) -> Memory | None:
    return session.get(Memory, memory_id)

def update_memory(session: Session, memory: Memory) -> Memory:
    session.add(memory)
    session.commit()
    session.refresh(memory)
    return memory
