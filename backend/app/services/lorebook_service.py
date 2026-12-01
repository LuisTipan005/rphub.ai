import uuid
from typing import Literal
from sqlalchemy import func
from sqlmodel import Session, select
from app.models.character import VisibilityEnum
from app.models.character_lorebook import CharacterLorebook
from app.models.lorebook import Lorebook
from app.models.lorebook_entry import LorebookEntry
from app.schemas.lorebook_schema import LorebookCreate, LorebookUpdate
from app.schemas.lorebook_entry_schema import LorebookEntryCreate, LorebookEntryUpdate, LorebookEntryRead
from app.repositories import lorebook_repository, chroma_repository
from app.core.exceptions import AppException
from app.core.pagination import Page, like_pattern, paginate

LorebookScope = Literal["mine", "linked", "public"]


def get_lorebooks(
    session: Session,
    user_id: uuid.UUID,
    page: Page,
    include_public: bool = False,
    q: str | None = None,
    scope: LorebookScope | None = None,
) -> list:
    """Listado de lorebooks, ordenado por nombre. Los no listados nunca aparecen en
    listados: solo se usan si se conoce el id.

    - sin `scope`: los del usuario; con `include_public`, también los públicos de otros
      (es lo que usa el selector para vincular).
    - `scope="mine"`: los del usuario.
    - `scope="linked"`: los del usuario que usa al menos uno de sus personajes.
    - `scope="public"`: los públicos de cualquier usuario (la pestaña "Globales").
    """
    if scope == "public":
        statement = select(Lorebook).where(Lorebook.visibility == VisibilityEnum.public)
    elif scope == "linked":
        used_by_a_character = select(CharacterLorebook.lorebook_id).where(
            CharacterLorebook.lorebook_id == Lorebook.id
        ).exists()
        statement = select(Lorebook).where(Lorebook.user_id == user_id, used_by_a_character)
    elif include_public and scope is None:
        statement = select(Lorebook).where(
            (Lorebook.user_id == user_id) | (Lorebook.visibility == VisibilityEnum.public)
        )
    else:
        statement = select(Lorebook).where(Lorebook.user_id == user_id)
    if q and q.strip():
        statement = statement.where(Lorebook.name.ilike(like_pattern(q.strip()), escape="\\"))
    statement = statement.order_by(func.lower(Lorebook.name), Lorebook.id)
    lbs = list(session.exec(paginate(statement, page)).all())

    # Una sola consulta para contar las entradas de toda la página. Antes se cargaban
    # todas las entradas de cada lorebook solo para contarlas.
    counts = dict(session.exec(
        select(LorebookEntry.lorebook_id, func.count())
        .where(LorebookEntry.lorebook_id.in_([lb.id for lb in lbs]))
        .group_by(LorebookEntry.lorebook_id)
    ).all()) if lbs else {}

    from app.schemas.lorebook_schema import LorebookRead
    return [LorebookRead(**lb.model_dump(), entries_count=counts.get(lb.id, 0)) for lb in lbs]

def create_lorebook(session: Session, user_id: uuid.UUID, lorebook_in: LorebookCreate) -> Lorebook:
    new_lb = Lorebook(**lorebook_in.model_dump(), user_id=user_id)
    return lorebook_repository.create_lorebook(session, new_lb)

def get_lorebook(session: Session, current_user_id: uuid.UUID, lorebook_id: uuid.UUID) -> Lorebook:
    lb = lorebook_repository.get_lorebook_by_id(session, lorebook_id)
    if not lb:
        raise AppException(404, "LOREBOOK_NOT_FOUND", "Lorebook no encontrado")
    if lb.user_id != current_user_id:
        raise AppException(403, "FORBIDDEN", "No tienes acceso a este Lorebook")
    return lb

def can_use_lorebook(lb: Lorebook, user_id: uuid.UUID) -> bool:
    """Un lorebook se puede usar (vincular / inyectar en el prompt) si es tuyo o si no es privado."""
    return lb.user_id == user_id or lb.visibility != VisibilityEnum.private

def get_usable_lorebook(session: Session, current_user_id: uuid.UUID, lorebook_id: uuid.UUID) -> Lorebook:
    """Para vincular: permite lorebooks propios o públicos/no listados. Editar/borrar sigue usando get_lorebook (solo dueño)."""
    lb = lorebook_repository.get_lorebook_by_id(session, lorebook_id)
    if not lb or not can_use_lorebook(lb, current_user_id):
        # 404 en ambos casos para no revelar que existe un lorebook privado ajeno
        raise AppException(404, "LOREBOOK_NOT_FOUND", "Lorebook no encontrado")
    return lb

def filter_usable_lorebook_ids(session: Session, user_id: uuid.UUID, lorebook_ids: list[uuid.UUID]) -> list[uuid.UUID]:
    """Descarta los lorebooks ajenos que su dueño volvió privados (se ignoran al montar el prompt)."""
    if not lorebook_ids:
        return []
    statement = select(Lorebook.id).where(
        Lorebook.id.in_(lorebook_ids),
        (Lorebook.user_id == user_id) | (Lorebook.visibility != VisibilityEnum.private),
    )
    return list(session.exec(statement).all())

def update_lorebook(session: Session, current_user_id: uuid.UUID, lorebook_id: uuid.UUID, lb_in: LorebookUpdate) -> Lorebook:
    lb = get_lorebook(session, current_user_id, lorebook_id)
    update_data = lb_in.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        if value is None and key in {"name", "visibility"}:
            continue  # columnas obligatorias: un null explícito no las borra
        setattr(lb, key, value)
    return lorebook_repository.update_lorebook(session, lb)

def delete_lorebook(session: Session, current_user_id: uuid.UUID, lorebook_id: uuid.UUID) -> None:
    lb = get_lorebook(session, current_user_id, lorebook_id)
    
    # Hay que eliminar también las entradas en ChromaDB para no dejar basura
    entries = lorebook_repository.get_entries_by_lorebook(session, lorebook_id)
    for e in entries:
        chroma_repository.delete_lorebook_entry_vector(e.chroma_id)
        
    lorebook_repository.delete_lorebook(session, lb)

def get_lorebook_entries(session: Session, current_user_id: uuid.UUID, lorebook_id: uuid.UUID) -> list[LorebookEntryRead]:
    # Leer las entradas: basta con poder usar el lorebook (tuyo, o público / no listado
    # de otro). Su contenido ya llega al prompt de quien lo vincula. Editar sigue
    # reservado al dueño.
    get_usable_lorebook(session, current_user_id, lorebook_id)
    entries = lorebook_repository.get_entries_by_lorebook(session, lorebook_id)
    if not entries:
        return []
    
    # Content is now stored directly in Postgres — no Chroma roundtrip needed for CRUD
    return [
        LorebookEntryRead(
            id=e.id,
            lorebook_id=e.lorebook_id,
            content=e.content,
            priority=e.priority,
            created_at=e.created_at
        )
        for e in entries
    ]

def create_lorebook_entry(session: Session, current_user_id: uuid.UUID, lorebook_id: uuid.UUID, entry_in: LorebookEntryCreate) -> LorebookEntryRead:
    lb = get_lorebook(session, current_user_id, lorebook_id)
    chroma_id = str(uuid.uuid4())
    
    # Persist content in Postgres (source of truth for CRUD)
    new_entry = LorebookEntry(
        lorebook_id=lorebook_id,
        content=entry_in.content,
        priority=entry_in.priority,
        chroma_id=chroma_id
    )
    lorebook_repository.create_lorebook_entry(session, new_entry)
    
    # Sync to Chroma (index for semantic search during chat)
    chroma_repository.add_lorebook_entry_vector(
        chroma_id=chroma_id,
        content=entry_in.content,
        lorebook_id=str(lorebook_id),
        priority=entry_in.priority
    )
    
    return LorebookEntryRead(
        id=new_entry.id,
        lorebook_id=new_entry.lorebook_id,
        content=new_entry.content,
        priority=new_entry.priority,
        created_at=new_entry.created_at
    )

def update_lorebook_entry(session: Session, current_user_id: uuid.UUID, lorebook_id: uuid.UUID, entry_id: uuid.UUID, entry_in: LorebookEntryUpdate) -> LorebookEntryRead:
    lb = get_lorebook(session, current_user_id, lorebook_id)
    entry = lorebook_repository.get_lorebook_entry_by_id(session, entry_id)
    if not entry or entry.lorebook_id != lorebook_id:
        raise AppException(404, "ENTRY_NOT_FOUND", "Entrada no encontrada en este Lorebook")

    update_data = entry_in.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(entry, field, value)

    session.add(entry)
    session.commit()
    session.refresh(entry)

    # CRITICAL: keep Chroma in sync whenever content or priority changes
    chroma_repository.update_lorebook_entry_vector(
        chroma_id=entry.chroma_id,
        content=entry.content,
        lorebook_id=str(lorebook_id),
        priority=entry.priority
    )

    return LorebookEntryRead(
        id=entry.id,
        lorebook_id=entry.lorebook_id,
        content=entry.content,
        priority=entry.priority,
        created_at=entry.created_at
    )

def delete_lorebook_entry(session: Session, user_id: uuid.UUID, lorebook_id: uuid.UUID, entry_id: uuid.UUID) -> None:
    # 1. Validar que el lorebook pertenezca al usuario
    get_lorebook(session, user_id, lorebook_id)

    # 2. Obtener y eliminar de Postgres
    entry = lorebook_repository.get_lorebook_entry_by_id(session, entry_id)
    if not entry or entry.lorebook_id != lorebook_id:
        raise AppException(404, "NOT_FOUND", "Entrada de lorebook no encontrada")
    
    chroma_id = entry.chroma_id
    lorebook_repository.delete_lorebook_entry(session, entry)

    # 3. Eliminar vector de ChromaDB
    chroma_repository.delete_lorebook_entry_vector(chroma_id)

def get_characters(session: Session, user_id: uuid.UUID, lorebook_id: uuid.UUID) -> list:
    """Gets all characters linked to this lorebook."""
    get_lorebook(session, user_id, lorebook_id)
    from app.repositories.character_lorebook_repository import character_lorebook_repo
    return character_lorebook_repo.get_characters_by_lorebook(session, lorebook_id)
