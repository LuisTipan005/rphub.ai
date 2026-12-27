import uuid

from sqlmodel import Session, select

from app.core.exceptions import AppException
from app.models.account_safety import ParentalControl, UserBlock


def hidden_authors(user_id: uuid.UUID):
    return select(UserBlock.blocked_id).where(UserBlock.blocker_id == user_id).union(
        select(UserBlock.blocker_id).where(UserBlock.blocked_id == user_id)
    )


def visible_authors(session: Session, user_id: uuid.UUID, author_column):
    control = session.get(ParentalControl, user_id)
    if control and control.restrict_community:
        return author_column == user_id
    return author_column.not_in(hidden_authors(user_id))


def author_is_visible(session: Session, user_id: uuid.UUID, author_id: uuid.UUID) -> bool:
    if user_id == author_id:
        return True
    control = session.get(ParentalControl, user_id)
    if control and control.restrict_community:
        return False
    return not (
        session.get(UserBlock, (user_id, author_id)) or session.get(UserBlock, (author_id, user_id))
    )


def generation_allowed(session: Session, user_id: uuid.UUID) -> bool:
    control = session.get(ParentalControl, user_id)
    return not (control and control.restrict_generation)


def ensure_generation_allowed(session: Session, user_id: uuid.UUID) -> None:
    if not generation_allowed(session, user_id):
        raise AppException(403, "PARENTAL_GENERATION_DISABLED", "La generación con IA está desactivada por el control parental.")
