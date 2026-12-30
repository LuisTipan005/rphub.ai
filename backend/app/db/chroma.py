import chromadb
from chromadb.config import Settings
from chromadb.utils.embedding_functions import ONNXMiniLM_L6_V2
from pathlib import Path
from app.db.chroma_migrations import migrate_legacy_sequence_ids

# Construimos la ruta absoluta hacia backend/chroma_data de forma segura
# __file__ apunta a backend/app/db/chroma.py
# .parent.parent.parent nos lleva a la carpeta backend
BASE_DIR = Path(__file__).resolve().parent.parent.parent
CHROMA_DATA_DIR = BASE_DIR / "chroma_data"

migrate_legacy_sequence_ids(CHROMA_DATA_DIR / "chroma.sqlite3")
chroma_client = chromadb.PersistentClient(
    path=str(CHROMA_DATA_DIR),
    settings=Settings(anonymized_telemetry=False)
)

# Crear la función de embeddings UNA sola vez — ambas colecciones comparten
# la misma sesión ONNX ya inicializada, sin recrearla en cada .query()
_embedding_function = ONNXMiniLM_L6_V2()

_memories_collection = None
_lorebook_entries_collection = None

def get_memories_collection():
    global _memories_collection
    if _memories_collection is None:
        _memories_collection = chroma_client.get_or_create_collection(
            name="memories",
            embedding_function=_embedding_function,
        )
    return _memories_collection

def get_lorebook_entries_collection():
    global _lorebook_entries_collection
    if _lorebook_entries_collection is None:
        _lorebook_entries_collection = chroma_client.get_or_create_collection(
            name="lorebook_entries",
            embedding_function=_embedding_function,
        )
    return _lorebook_entries_collection
