import uuid
from sqlmodel import Session
from app.models.memory import Memory
from app.schemas.memory_schema import MemoryCreate, MemoryUpdate, MemoryRead
from app.repositories import memory_repository, chroma_repository
from app.services.chat_service import get_chat
from app.core.exceptions import AppException

def get_memories(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID) -> list[MemoryRead]:
    chat = get_chat(session, user_id, chat_id)
    memories = memory_repository.get_memories_by_chat(session, chat_id)
    if not memories:
        return []
        
    chroma_ids = [m.chroma_id for m in memories]
    contents = chroma_repository.get_memory_contents(chroma_ids)
    
    result = []
    for m in memories:
        content = contents.get(m.chroma_id, "")
        result.append(MemoryRead(
            id=m.id,
            chat_id=m.chat_id,
            content=content,
            importance_level=m.importance_level,
            created_at=m.created_at
        ))
    return result

def create_memory(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, memory_in: MemoryCreate) -> MemoryRead:
    chat = get_chat(session, user_id, chat_id)
    chroma_id = str(uuid.uuid4())
    
    new_memory = Memory(
        chat_id=chat_id,
        importance_level=memory_in.importance_level,
        chroma_id=chroma_id
    )
    memory_repository.create_memory(session, new_memory)
    
    chroma_repository.add_memory_vector(
        chroma_id=chroma_id,
        content=memory_in.content,
        chat_id=str(chat_id),
        importance_level=memory_in.importance_level
    )
    
    return MemoryRead(
        id=new_memory.id,
        chat_id=new_memory.chat_id,
        content=memory_in.content,
        importance_level=new_memory.importance_level,
        created_at=new_memory.created_at
    )

def update_memory(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, memory_id: uuid.UUID, update_in: MemoryUpdate) -> MemoryRead:
    chat = get_chat(session, user_id, chat_id)
    mem = memory_repository.get_memory_by_id(session, memory_id)
    if not mem or mem.chat_id != chat_id:
        raise AppException(404, "MEMORY_NOT_FOUND", "Memoria no encontrada")
        
    contents = chroma_repository.get_memory_contents([mem.chroma_id])
    current_content = contents.get(mem.chroma_id, "")
    new_content = current_content if update_in.content is None else update_in.content
    
    if update_in.importance_level is not None:
        mem.importance_level = update_in.importance_level
        memory_repository.update_memory(session, mem)
        
    chroma_repository.update_memory_vector(
        chroma_id=mem.chroma_id,
        content=new_content,
        chat_id=str(chat_id),
        importance_level=mem.importance_level
    )
    
    return MemoryRead(
        id=mem.id,
        chat_id=mem.chat_id,
        content=new_content,
        importance_level=mem.importance_level,
        created_at=mem.created_at
    )

def delete_memory(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, memory_id: uuid.UUID) -> None:
    chat = get_chat(session, user_id, chat_id)
    mem = memory_repository.get_memory_by_id(session, memory_id)
    if not mem or mem.chat_id != chat_id:
        raise AppException(404, "MEMORY_NOT_FOUND", "Memoria no encontrada")
        
    memory_repository.delete_memory(session, mem)
    chroma_repository.delete_memory_vector(mem.chroma_id)
    
def delete_all_memories(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID) -> None:
    chat = get_chat(session, user_id, chat_id)
    memories = memory_repository.get_memories_by_chat(session, chat_id)
    if memories:
        chroma_ids = [m.chroma_id for m in memories]
        memory_repository.delete_all_memories_by_chat(session, chat_id)
        # Delete from chroma
        collection = chroma_repository.get_memories_collection()
        collection.delete(ids=chroma_ids)
