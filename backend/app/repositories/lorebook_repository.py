from sqlmodel import Session, select
from app.models.lorebook import Lorebook
from app.models.lorebook_entry import LorebookEntry
import uuid

def create_lorebook(session: Session, lorebook: Lorebook) -> Lorebook:
    session.add(lorebook)
    session.commit()
    session.refresh(lorebook)
    return lorebook

def get_lorebook_by_id(session: Session, lorebook_id: uuid.UUID) -> Lorebook | None:
    return session.get(Lorebook, lorebook_id)

def get_lorebooks_by_user(session: Session, user_id: uuid.UUID) -> list[Lorebook]:
    statement = select(Lorebook).where(Lorebook.user_id == user_id)
    return list(session.exec(statement).all())

def update_lorebook(session: Session, lorebook: Lorebook) -> Lorebook:
    session.add(lorebook)
    session.commit()
    session.refresh(lorebook)
    return lorebook

def delete_lorebook(session: Session, lorebook: Lorebook) -> None:
    session.delete(lorebook)
    session.commit()

def create_lorebook_entry(session: Session, entry: LorebookEntry) -> LorebookEntry:
    session.add(entry)
    session.commit()
    session.refresh(entry)
    return entry

def get_entries_by_lorebook(session: Session, lorebook_id: uuid.UUID) -> list[LorebookEntry]:
    statement = select(LorebookEntry).where(LorebookEntry.lorebook_id == lorebook_id)
    return list(session.exec(statement).all())

def delete_lorebook_entry(session: Session, entry: LorebookEntry) -> None:
    session.delete(entry)
    session.commit()

def get_lorebook_entry_by_id(session: Session, entry_id: uuid.UUID) -> LorebookEntry | None:
    return session.get(LorebookEntry, entry_id)

def get_entries_by_lorebook_ids(session: Session, lorebook_ids: list[uuid.UUID]) -> list[LorebookEntry]:
    """Fetch all entries for a set of lorebook IDs — used for keyword pre-filtering."""
    if not lorebook_ids:
        return []
    statement = select(LorebookEntry).where(LorebookEntry.lorebook_id.in_(lorebook_ids))
    return list(session.exec(statement).all())

def get_entries_matching_keywords(session: Session, lorebook_ids: list[uuid.UUID], message_content: str) -> list[LorebookEntry]:
    """Deterministic keyword match: returns entries whose keywords appear in the message."""
    all_entries = get_entries_by_lorebook_ids(session, lorebook_ids)
    message_lower = message_content.lower()
    matched = []
    for entry in all_entries:
        if not entry.keywords:
            continue
        keyword_list = [k.strip().lower() for k in entry.keywords.split(",") if k.strip()]
        if any(kw and kw in message_lower for kw in keyword_list):
            matched.append(entry)
    return matched
