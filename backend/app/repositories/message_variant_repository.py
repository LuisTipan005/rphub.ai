from sqlalchemy import update
from sqlmodel import Session, select
from app.models.message_variant import MessageVariant
import uuid

MAX_VARIANTS = 30

def create_variant(session: Session, variant: MessageVariant) -> MessageVariant:
    session.add(variant)
    session.commit()
    session.refresh(variant)
    return variant

def get_variants_by_message(session: Session, message_id: uuid.UUID) -> list[MessageVariant]:
    statement = select(MessageVariant).where(MessageVariant.message_id == message_id).order_by(MessageVariant.swipe_index)
    return list(session.exec(statement).all())

def deactivate_all_variants(session: Session, message_id: uuid.UUID, *, commit: bool = True) -> None:
    session.execute(
        update(MessageVariant)
        .where(MessageVariant.message_id == message_id, MessageVariant.is_active.is_(True))
        .values(is_active=False),
    )
    if commit:
        session.commit()

def set_active_variant(session: Session, variant: MessageVariant) -> MessageVariant:
    deactivate_all_variants(session, variant.message_id, commit=False)
    variant.is_active = True
    session.add(variant)
    session.commit()
    session.refresh(variant)
    return variant

def enforce_variant_limit(session: Session, message_id: uuid.UUID) -> None:
    variants = get_variants_by_message(session, message_id)
    if len(variants) > MAX_VARIANTS:
        oldest_inactive = next((v for v in variants if not v.is_active), variants[0])
        session.delete(oldest_inactive)
        session.commit()
