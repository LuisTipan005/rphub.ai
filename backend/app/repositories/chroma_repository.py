from app.db.chroma import get_memories_collection, get_lorebook_entries_collection
import uuid

def add_memory_vector(chroma_id: str, content: str, chat_id: str, importance_level: int) -> None:
    collection = get_memories_collection()
    collection.add(ids=[chroma_id], documents=[content], metadatas=[{"chat_id": chat_id, "importance_level": importance_level}])

def query_memories(chat_id: str, query_embedding: list[float], n_results: int = 3) -> dict:
    collection = get_memories_collection()
    return collection.query(
        query_embeddings=[query_embedding],
        n_results=n_results,
        where={"chat_id": chat_id},
    )

def delete_memory_vector(chroma_id: str) -> None:
    get_memories_collection().delete(ids=[chroma_id])

def delete_memories_by_chat(chat_id: str) -> None:
    """Borra todos los vectores de memoria de un chat, filtrando por metadato.
    Así también se van los vectores que hubieran quedado sin fila en PostgreSQL."""
    get_memories_collection().delete(where={"chat_id": chat_id})

def update_memory_vector(chroma_id: str, content: str, chat_id: str, importance_level: int) -> None:
    collection = get_memories_collection()
    collection.update(ids=[chroma_id], documents=[content], metadatas=[{"chat_id": chat_id, "importance_level": importance_level}])

def get_memory_contents(chroma_ids: list[str]) -> dict[str, str]:
    if not chroma_ids:
        return {}
    collection = get_memories_collection()
    results = collection.get(ids=chroma_ids)
    contents = {}
    if results and "ids" in results and results["ids"]:
        for i, cid in enumerate(results["ids"]):
            docs = results.get("documents")
            contents[cid] = docs[i] if docs and docs[i] else ""
    return contents

def add_lorebook_entry_vector(chroma_id: str, content: str, lorebook_id: str, priority: int) -> None:
    collection = get_lorebook_entries_collection()
    collection.add(ids=[chroma_id], documents=[content], metadatas=[{"lorebook_id": lorebook_id, "priority": priority}])

def delete_lorebook_entry_vector(chroma_id: str) -> None:
    get_lorebook_entries_collection().delete(ids=[chroma_id])

def update_lorebook_entry_vector(chroma_id: str, content: str, lorebook_id: str, priority: int) -> None:
    collection = get_lorebook_entries_collection()
    collection.update(ids=[chroma_id], documents=[content], metadatas=[{"lorebook_id": lorebook_id, "priority": priority}])

def get_lorebook_entry_contents(chroma_ids: list[str]) -> dict[str, str]:
    if not chroma_ids:
        return {}
    collection = get_lorebook_entries_collection()
    results = collection.get(ids=chroma_ids)
    contents = {}
    if results and "ids" in results and results["ids"]:
        for i, cid in enumerate(results["ids"]):
            docs = results.get("documents")
            contents[cid] = docs[i] if docs and docs[i] else ""
    return contents

def query_lorebook_entries(lorebook_ids: list[str], query_embedding: list[float], n_results: int = 5) -> dict:
    """Semantic search across multiple lorebooks at once, using a pre-computed embedding."""
    collection = get_lorebook_entries_collection()
    if not lorebook_ids:
        return {}
    return collection.query(
        query_embeddings=[query_embedding],
        n_results=n_results,
        where={"lorebook_id": {"$in": lorebook_ids}},
    )
