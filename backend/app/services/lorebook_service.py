import logging
import uuid
from typing import Literal
from fastapi import UploadFile
from sqlalchemy import func
from sqlmodel import Session, select
from app.models.character import Character, VisibilityEnum
from app.services.account_access import author_is_visible, visible_authors
from app.models.character_lorebook import CharacterLorebook
from app.models.lorebook import Lorebook
from app.models.lorebook_entry import LorebookEntry
from app.schemas.lorebook_schema import LorebookCreate, LorebookEditorSave, LorebookPreviewRequest, LorebookRead, LorebookUpdate
from app.schemas.lorebook_entry_schema import LorebookEntryCreate, LorebookEntryUpdate, LorebookEntryRead, LorebookTrace
from app.repositories import chroma_repository, lorebook_repository
from app.core.file_utils import delete_owned_upload, replace_owned_upload, save_upload_file
from app.services.lorebook_activation import Candidate, select_entries
from app.core.exceptions import AppException
from app.core.pagination import Page, like_pattern, paginate

LorebookScope = Literal["mine", "linked", "public"]
logger = logging.getLogger(__name__)
UNINDEXED_ENTRY_PREFIX = "entry:"


def _delete_legacy_vectors(chroma_ids: list[str]) -> None:
    for chroma_id in chroma_ids:
        if chroma_id.startswith(UNINDEXED_ENTRY_PREFIX):
            continue
        try:
            chroma_repository.delete_lorebook_entry_vector(chroma_id)
        except Exception:
            logger.exception("No se pudo eliminar el índice antiguo de la entrada %s", chroma_id)


def get_lorebooks(
    session: Session,
    user_id: uuid.UUID,
    page: Page,
    include_public: bool = False,
    q: str | None = None,
    scope: LorebookScope | None = None,
) -> list:
    """Listado de lorebooks por nombre. Los privados y no listados aparecen
    en las colecciones de su autor.

    - sin `scope`: los del usuario; con `include_public`, también los públicos de otros
      (es lo que usa el selector para vincular).
    - `scope="mine"`: los del usuario.
    - `scope="linked"`: los del usuario que usa al menos uno de sus personajes.
    - `scope="public"`: los públicos de cualquier usuario.
    """
    if scope == "public":
        statement = select(Lorebook).where(Lorebook.visibility == VisibilityEnum.public)
    elif scope == "linked":
        used_by_a_character = (
            select(CharacterLorebook.lorebook_id)
            .join(Character, Character.id == CharacterLorebook.character_id)
            .where(CharacterLorebook.lorebook_id == Lorebook.id, Character.user_id == user_id)
            .exists()
        )
        statement = select(Lorebook).where(Lorebook.user_id == user_id, used_by_a_character)
    elif include_public and scope is None:
        statement = select(Lorebook).where(
            (Lorebook.user_id == user_id) | (Lorebook.visibility == VisibilityEnum.public)
        )
    else:
        statement = select(Lorebook).where(Lorebook.user_id == user_id)
    if scope == "public" or (include_public and scope is None):
        statement = statement.where(visible_authors(session, user_id, Lorebook.user_id))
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
    if not lb or not can_use_lorebook(lb, current_user_id) or not author_is_visible(session, current_user_id, lb.user_id):
        # 404 en ambos casos para no revelar que existe un lorebook privado ajeno
        raise AppException(404, "LOREBOOK_NOT_FOUND", "Lorebook no encontrado")
    return lb

def filter_usable_lorebook_ids(session: Session, user_id: uuid.UUID, lorebook_ids: list[uuid.UUID]) -> list[uuid.UUID]:
    """Filtra en SQL por visibilidad del lorebook y restricciones de la cuenta."""
    if not lorebook_ids:
        return []
    statement = select(Lorebook.id).where(
        Lorebook.id.in_(lorebook_ids),
        visible_authors(session, user_id, Lorebook.user_id),
        (Lorebook.user_id == user_id) | (Lorebook.visibility != VisibilityEnum.private),
    )
    return list(session.exec(statement).all())

def ensure_usable_lorebooks(session: Session, user_id: uuid.UUID, lorebook_ids: list[uuid.UUID]) -> None:
    if set(lorebook_ids) != set(filter_usable_lorebook_ids(session, user_id, lorebook_ids)):
        raise AppException(404, "LOREBOOK_NOT_FOUND", "Lorebook no encontrado")


def update_lorebook(session: Session, current_user_id: uuid.UUID, lorebook_id: uuid.UUID, lb_in: LorebookUpdate) -> Lorebook:
    lb = get_lorebook(session, current_user_id, lorebook_id)
    update_data = lb_in.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        if value is None and key in {"name", "visibility", "scan_depth"}:
            continue  # columnas obligatorias: un null explícito no las borra
        setattr(lb, key, value)
    return lorebook_repository.update_lorebook(session, lb)

def preview_lorebook(data: LorebookPreviewRequest) -> list[LorebookTrace]:
    candidates = [
        Candidate(
            entry_id=str(entry.id) if entry.id else f"draft-{index:08d}",
            lorebook_name=data.name or "Lorebook",
            scan_depth=data.scan_depth,
            **entry.model_dump(exclude={"id"}),
        )
        for index, entry in enumerate(data.entries)
    ]
    return select_entries(candidates, data.messages)[1]


async def save_editor(
    session: Session, user_id: uuid.UUID, data: LorebookEditorSave,
    lorebook_id: uuid.UUID | None, photo: UploadFile | None,
) -> LorebookRead:
    if not data.name.strip():
        raise AppException(422, "LOREBOOK_NAME_REQUIRED", "Escribe un nombre para el lorebook.")
    if any(entry.enabled and not entry.content.strip() for entry in data.entries):
        raise AppException(422, "LOREBOOK_CONTENT_REQUIRED", "Completa el contenido de cada entrada habilitada.")

    fields = data.model_dump(exclude={"entries", "character_links"})
    fields["name"] = data.name.strip()
    if lorebook_id:
        lorebook = get_lorebook(session, user_id, lorebook_id)
        session.execute(select(Lorebook.id).where(Lorebook.id == lorebook.id).with_for_update())
    else:
        lorebook = Lorebook(**fields, user_id=user_id)

    existing = {entry.id: entry for entry in lorebook_repository.get_entries_by_lorebook(session, lorebook.id)}
    requested_ids = [entry.id for entry in data.entries if entry.id is not None]
    if len(requested_ids) != len(set(requested_ids)) or any(entry_id not in existing for entry_id in requested_ids):
        raise AppException(422, "LOREBOOK_INVALID_ENTRIES", "La selección de entradas no es válida. Vuelve a abrir el editor.")

    if data.character_links:
        owned_ids = set(session.exec(select(Character.id).where(
            Character.user_id == user_id, Character.id.in_(data.character_links),
        )).all())
        if owned_ids != data.character_links.keys():
            raise AppException(422, "LOREBOOK_INVALID_CHARACTERS", "Solo puedes cambiar vínculos con personajes de tu cuenta.")

    old_url = lorebook.image_url
    book_id = lorebook.id
    removed_entries = [existing[entry_id] for entry_id in existing.keys() - set(requested_ids)]
    removed_vectors = [entry.chroma_id for entry in removed_entries]
    new_url = None
    try:
        if photo:
            new_url = await save_upload_file(photo, "lorebooks", lorebook.id)
            lorebook.image_url = new_url
        for field, value in fields.items():
            setattr(lorebook, field, value)
        session.add(lorebook)
        session.flush()
        for draft in data.entries:
            values = draft.model_dump(exclude={"id"})
            if draft.id:
                for field, value in values.items():
                    setattr(existing[draft.id], field, value)
            else:
                session.add(LorebookEntry(lorebook_id=lorebook.id, chroma_id=f"{UNINDEXED_ENTRY_PREFIX}{uuid.uuid4()}", **values))
        for entry in removed_entries:
            session.delete(entry)
        if data.character_links:
            update_editor_links(session, lorebook.id, data.character_links)
        session.commit()
    except Exception:
        session.rollback()
        if new_url:
            delete_owned_upload(new_url, "lorebooks", book_id)
        raise

    replace_owned_upload(old_url, new_url or old_url, "lorebooks", book_id)
    _delete_legacy_vectors(removed_vectors)
    return LorebookRead.model_validate(lorebook).model_copy(update={"entries_count": len(data.entries)})


def update_editor_links(session: Session, lorebook_id: uuid.UUID, changes: dict[uuid.UUID, bool]) -> None:
    existing_links = session.exec(select(CharacterLorebook).where(
        CharacterLorebook.lorebook_id == lorebook_id,
        CharacterLorebook.character_id.in_(changes),
    )).all()
    linked_ids = {link.character_id for link in existing_links}
    for character_id, link in changes.items():
        if link and character_id not in linked_ids:
            session.add(CharacterLorebook(character_id=character_id, lorebook_id=lorebook_id))
    for link in existing_links:
        if not changes[link.character_id]:
            session.delete(link)


def delete_lorebook(session: Session, current_user_id: uuid.UUID, lorebook_id: uuid.UUID) -> None:
    lb = get_lorebook(session, current_user_id, lorebook_id)
    image_url = lb.image_url
    indexed_entries = [entry.chroma_id for entry in lb.entries]
    for item in [*lb.entries, *lb.chat_lorebooks, *lb.scenario_lorebooks, *lb.character_lorebooks]:
        session.delete(item)
    lorebook_repository.delete_lorebook(session, lb)
    delete_owned_upload(image_url, "lorebooks", lorebook_id)
    _delete_legacy_vectors(indexed_entries)


def get_lorebook_entries(session: Session, current_user_id: uuid.UUID, lorebook_id: uuid.UUID) -> list[LorebookEntryRead]:
    get_usable_lorebook(session, current_user_id, lorebook_id)
    entries = lorebook_repository.get_entries_by_lorebook(session, lorebook_id)
    return [LorebookEntryRead.model_validate(entry) for entry in entries]


def create_lorebook_entry(session: Session, current_user_id: uuid.UUID, lorebook_id: uuid.UUID, entry_in: LorebookEntryCreate) -> LorebookEntryRead:
    get_lorebook(session, current_user_id, lorebook_id)
    entry = LorebookEntry(lorebook_id=lorebook_id, chroma_id=f"{UNINDEXED_ENTRY_PREFIX}{uuid.uuid4()}", **entry_in.model_dump())
    return LorebookEntryRead.model_validate(lorebook_repository.create_lorebook_entry(session, entry))


def _owned_entry(session: Session, user_id: uuid.UUID, lorebook_id: uuid.UUID, entry_id: uuid.UUID) -> LorebookEntry:
    get_lorebook(session, user_id, lorebook_id)
    entry = lorebook_repository.get_lorebook_entry_by_id(session, entry_id)
    if not entry or entry.lorebook_id != lorebook_id:
        raise AppException(404, "ENTRY_NOT_FOUND", "Entrada no encontrada en este Lorebook")
    return entry


def update_lorebook_entry(session: Session, current_user_id: uuid.UUID, lorebook_id: uuid.UUID, entry_id: uuid.UUID, entry_in: LorebookEntryUpdate) -> LorebookEntryRead:
    entry = _owned_entry(session, current_user_id, lorebook_id, entry_id)
    for field, value in entry_in.model_dump(exclude_unset=True).items():
        if value is not None or field == "keywords":
            setattr(entry, field, value)
    session.commit()
    return LorebookEntryRead.model_validate(entry)


def delete_lorebook_entry(session: Session, user_id: uuid.UUID, lorebook_id: uuid.UUID, entry_id: uuid.UUID) -> None:
    entry = _owned_entry(session, user_id, lorebook_id, entry_id)
    chroma_id = entry.chroma_id
    lorebook_repository.delete_lorebook_entry(session, entry)
    _delete_legacy_vectors([chroma_id])


def get_characters(session: Session, user_id: uuid.UUID, lorebook_id: uuid.UUID) -> list:
    """Get the current user’s characters linked to this lorebook."""
    get_lorebook(session, user_id, lorebook_id)
    from app.repositories.character_lorebook_repository import character_lorebook_repo
    return character_lorebook_repo.get_characters_by_lorebook(session, lorebook_id, user_id)
