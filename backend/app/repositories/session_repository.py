from datetime import datetime
from sqlalchemy import update
from sqlmodel import Session, select
from app.models.session import UserSession
import uuid

def create_session(session: Session, user_session: UserSession) -> UserSession:
    session.add(user_session)
    session.commit()
    session.refresh(user_session)
    return user_session

def get_session_by_token_hash(session: Session, token_hash: str) -> UserSession | None:
    statement = select(UserSession).where(UserSession.refresh_token_hash == token_hash)
    return session.exec(statement).first()

def get_session_by_previous_token_hash(session: Session, token_hash: str) -> UserSession | None:
    statement = select(UserSession).where(UserSession.previous_refresh_token_hash == token_hash)
    return session.exec(statement).first()

def rotate_refresh_token(
    session: Session, session_id: uuid.UUID, old_hash: str, new_hash: str, rotated_at: datetime
) -> bool:
    """Cambia el token solo si la sesión sigue teniendo `old_hash`.
    Es un UPDATE condicional y atómico: si dos peticiones rotan a la vez, solo una gana
    (devuelve True) y la otra sabe que perdió (False) sin pisar el token ganador."""
    statement = (
        update(UserSession)
        .where(UserSession.id == session_id, UserSession.refresh_token_hash == old_hash)
        .values(
            refresh_token_hash=new_hash,
            previous_refresh_token_hash=old_hash,
            rotated_at=rotated_at,
        )
    )
    result = session.execute(statement)
    session.commit()
    return result.rowcount == 1

def get_active_sessions_by_user(session: Session, user_id: uuid.UUID) -> list[UserSession]:
    statement = select(UserSession).where(
        UserSession.user_id == user_id,
        UserSession.is_revoked == False
    )
    return list(session.exec(statement).all())

def revoke_session(session: Session, user_session: UserSession) -> UserSession:
    user_session.is_revoked = True
    session.add(user_session)
    session.commit()
    session.refresh(user_session)
    return user_session

def revoke_all_sessions(
    session: Session, user_id: uuid.UUID, *, except_session_id: uuid.UUID | None = None,
) -> None:
    statement = update(UserSession).where(
        UserSession.user_id == user_id, UserSession.is_revoked.is_(False),
    )
    if except_session_id is not None:
        statement = statement.where(UserSession.id != except_session_id)
    session.execute(statement.values(is_revoked=True))
    session.commit()
