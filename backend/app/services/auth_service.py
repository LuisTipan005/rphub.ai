from sqlmodel import Session
from datetime import datetime, timedelta, timezone
import uuid

from app.models.user import User
from app.models.session import UserSession
from app.repositories import user_repository, session_repository
from app.core.security import hash_password, verify_password, create_access_token
from app.core.exceptions import InvalidCredentialsException, InvalidRefreshTokenException
from app.schemas.user_schema import UserCreate

REFRESH_TOKEN_EXPIRE_DAYS = 7

def register_user(session: Session, user_create: UserCreate) -> User:
    hashed = hash_password(user_create.password)
    new_user = User(
        email=user_create.email,
        username=user_create.username,
        password_hash=hashed,
    )
    return user_repository.create_user(session, new_user)

def login(session: Session, email: str, password: str, device_info: str | None = None) -> tuple[str, str]:
    user = user_repository.get_user_by_email(session, email)
    if not user or not verify_password(password, user.password_hash):
        raise InvalidCredentialsException()

    refresh_token = str(uuid.uuid4())
    expires_at = datetime.now(timezone.utc) + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)
    new_session = UserSession(
        user_id=user.id,
        refresh_token=refresh_token,
        device_info=device_info,
        expires_at=expires_at,
    )
    created_session = session_repository.create_session(session, new_session)

    access_token = create_access_token(user.id, created_session.id)

    return access_token, refresh_token

def refresh_access_token(session: Session, refresh_token: str) -> str:
    user_session = session_repository.get_session_by_refresh_token(session, refresh_token)

    if not user_session or user_session.is_revoked:
        raise InvalidRefreshTokenException()

    expires_at = user_session.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
        
    if expires_at < datetime.now(timezone.utc):
        raise InvalidRefreshTokenException()

    return create_access_token(user_session.user_id, user_session.id)

def logout(session: Session, refresh_token: str) -> None:
    user_session = session_repository.get_session_by_refresh_token(session, refresh_token)
    if user_session:
        session_repository.revoke_session(session, user_session)

def get_active_sessions(session: Session, user_id: uuid.UUID) -> list[UserSession]:
    return session_repository.get_active_sessions_by_user(session, user_id)

def revoke_all_sessions(session: Session, user_id: uuid.UUID) -> None:
    session_repository.revoke_all_sessions(session, user_id)

def revoke_session_by_id(session: Session, user_id: uuid.UUID, session_id: uuid.UUID) -> None:
    user_session = session.get(UserSession, session_id)
    if not user_session or user_session.user_id != user_id:
        from app.core.exceptions import AppException
        raise AppException(404, "SESSION_NOT_FOUND", "Sesión no encontrada.")
    session_repository.revoke_session(session, user_session)

def change_password(session: Session, user: User, current_password: str, new_password: str, current_session_id: uuid.UUID) -> None:
    if not verify_password(current_password, user.password_hash):
        from app.core.exceptions import AppException
        raise AppException(400, "INVALID_PASSWORD", "La contraseña actual es incorrecta.")
        
    user.password_hash = hash_password(new_password)
    user_repository.update_user(session, user)
    
    # Revocar todas las sesiones EXCEPTO la sesión actual
    active_sessions = session_repository.get_active_sessions_by_user(session, user.id)
    for s in active_sessions:
        if s.id != current_session_id:
            session_repository.revoke_session(session, s)
