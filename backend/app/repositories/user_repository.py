from __future__ import annotations

from typing import TYPE_CHECKING
from sqlalchemy import func, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlmodel import Session, select
from app.models.llm_usage import LLMUsage, LLMUsageCall, UsageKind
from app.models.user import User
import uuid

if TYPE_CHECKING:
    from app.services.llm_client import TokenUsage

def create_user(session: Session, user: User) -> User:
    session.add(user)
    session.commit()
    session.refresh(user)
    return user

def get_user_by_id(session: Session, user_id: uuid.UUID) -> User | None:
    return session.get(User, user_id)

def get_user_by_email(session: Session, email: str) -> User | None:
    statement = select(User).where(User.email == email)
    return session.exec(statement).first()

def get_user_by_username(session: Session, username: str) -> User | None:
    statement = select(User).where(User.username == username)
    return session.exec(statement).first()

def record_llm_usage(session: Session, user_id: uuid.UUID, kind: UsageKind, usage: TokenUsage | None) -> None:
    if usage is None:
        return
    insert = pg_insert if session.get_bind().dialect.name == "postgresql" else sqlite_insert
    call = insert(LLMUsageCall).values(
        user_id=user_id, kind=kind, model=usage.model, generation_id=usage.generation_id,
        cost_usd=usage.cost_usd, input_tokens=usage.input_tokens,
        output_tokens=usage.output_tokens, total_tokens=usage.total_tokens,
    ).on_conflict_do_nothing(index_elements=[LLMUsageCall.generation_id]).returning(LLMUsageCall.id)
    if session.execute(call).scalar_one_or_none() is None:
        return
    statement = insert(LLMUsage).values(
        user_id=user_id, kind=kind, calls=1, input_tokens=usage.input_tokens,
        output_tokens=usage.output_tokens, total_tokens=usage.total_tokens,
    )
    session.execute(statement.on_conflict_do_update(
        index_elements=[LLMUsage.user_id, LLMUsage.kind],
        set_={
            "calls": LLMUsage.calls + 1,
            "input_tokens": LLMUsage.input_tokens + statement.excluded.input_tokens,
            "output_tokens": LLMUsage.output_tokens + statement.excluded.output_tokens,
            "total_tokens": LLMUsage.total_tokens + statement.excluded.total_tokens,
        },
    ))
    session.execute(update(User).where(User.id == user_id).values(
        total_tokens_used=User.total_tokens_used + usage.total_tokens,
    ))


def list_llm_usage(session: Session, user_id: uuid.UUID) -> list[LLMUsage]:
    return list(session.exec(select(LLMUsage).where(LLMUsage.user_id == user_id).order_by(LLMUsage.kind)).all())


def get_billing_breakdown(session: Session, user_id: uuid.UUID):
    call = LLMUsageCall
    statement = select(
        call.kind, call.model, func.count().label("calls"),
        func.count(call.cost_usd).label("priced_calls"),
        func.sum(call.cost_usd).label("cost_usd"),
        func.sum(call.input_tokens).label("input_tokens"),
        func.sum(call.output_tokens).label("output_tokens"),
        func.min(call.created_at).label("first_call_at"),
    ).where(call.user_id == user_id).group_by(call.kind, call.model).order_by(call.kind, call.model)
    return session.execute(statement).mappings().all()

def update_user(session: Session, user: User) -> User:
    session.add(user)
    session.commit()
    session.refresh(user)
    return user
