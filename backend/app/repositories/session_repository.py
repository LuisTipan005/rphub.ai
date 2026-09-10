from sqlmodel import Session, select
from app.models.session import UserSession
import uuid

def create_session(session: Session, user_session: UserSession) -> UserSession:
    session.add(user_session)
    session.commit()
    session.refresh(user_session)
    return user_session

def get_session_by_refresh_token(session: Session, refresh_token: str) -> UserSession | None:
    statement = select(UserSession).where(UserSession.refresh_token == refresh_token)
    return session.exec(statement).first()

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

def revoke_all_sessions(session: Session, user_id: uuid.UUID) -> None:
    statement = select(UserSession).where(
        UserSession.user_id == user_id,
        UserSession.is_revoked == False
    )
    sessions = session.exec(statement).all()
    for s in sessions:
        s.is_revoked = True
        session.add(s)
    session.commit()
