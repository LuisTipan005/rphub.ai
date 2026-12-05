from dataclasses import dataclass
from sqlmodel import Session
from datetime import datetime, timedelta, timezone
import hashlib
import logging
import secrets
import uuid

from app.models.user import User
from app.models.session import UserSession
from app.repositories import user_repository, session_repository
from app.core.security import hash_password, verify_password, create_access_token
from app.core.exceptions import AppException, InvalidCredentialsException, InvalidRefreshTokenException
from app.schemas.user_schema import UserCreate

logger = logging.getLogger(__name__)

REFRESH_TOKEN_EXPIRE_DAYS = 7
# Margen para refrescos simultáneos legítimos (varias pestañas, peticiones en paralelo
# que reciben 401 a la vez). Si el token recién rotado vuelve a llegar dentro de este
# margen, no se trata como robo. Pasado el margen, reutilizarlo revoca la sesión.
REFRESH_REUSE_GRACE_SECONDS = 30


@dataclass
class RefreshResult:
    access_token: str
    # Token nuevo para la cookie. None si no se rotó: era un refresco simultáneo
    # dentro del margen y el navegador ya recibió el token nuevo en otra respuesta.
    refresh_token: str | None
    expires_at: datetime


def hash_refresh_token(token: str) -> str:
    # SHA-256 basta (no hace falta Argon2): el token tiene 256 bits aleatorios,
    # así que no se puede adivinar por fuerza bruta como una contraseña.
    return hashlib.sha256(token.encode()).hexdigest()


def _new_refresh_token() -> str:
    return secrets.token_urlsafe(32)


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

    refresh_token = _new_refresh_token()
    expires_at = datetime.now(timezone.utc) + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)
    new_session = UserSession(
        user_id=user.id,
        refresh_token_hash=hash_refresh_token(refresh_token),
        device_info=device_info,
        expires_at=expires_at,
    )
    created_session = session_repository.create_session(session, new_session)

    access_token = create_access_token(user.id, created_session.id)

    return access_token, refresh_token

def refresh_access_token(session: Session, refresh_token: str, expected_user_id: uuid.UUID | None = None) -> RefreshResult:
    """Emite un access token nuevo y rota el refresh token (el anterior deja de valer)."""
    token_hash = hash_refresh_token(refresh_token)
    now = datetime.now(timezone.utc)

    user_session = session_repository.get_session_by_token_hash(session, token_hash)
    if user_session is None:
        return _handle_rotated_token(session, token_hash, now, expected_user_id)

    _ensure_usable(user_session, now)
    _ensure_expected_user(user_session, expected_user_id)

    new_token = _new_refresh_token()
    if not session_repository.rotate_refresh_token(
        session, user_session.id, token_hash, hash_refresh_token(new_token), now
    ):
        # Otra petición con el mismo token lo rotó un instante antes: es un refresco
        # simultáneo legítimo, no un robo.
        return _access_only(user_session)

    return RefreshResult(
        access_token=create_access_token(user_session.user_id, user_session.id),
        refresh_token=new_token,
        expires_at=user_session.expires_at,
    )


def _handle_rotated_token(
    session: Session, token_hash: str, now: datetime, expected_user_id: uuid.UUID | None,
) -> RefreshResult:
    """El token no es el vigente de ninguna sesión. Si es el anterior de alguna, ya se rotó."""
    user_session = session_repository.get_session_by_previous_token_hash(session, token_hash)
    if user_session is None:
        raise InvalidRefreshTokenException()

    _ensure_usable(user_session, now)
    _ensure_expected_user(user_session, expected_user_id)

    rotated_at = user_session.rotated_at
    if rotated_at and now - rotated_at <= timedelta(seconds=REFRESH_REUSE_GRACE_SECONDS):
        return _access_only(user_session)

    # Alguien usa un token que ya se rotó hace rato: o lo robaron, o el ladrón ya lo
    # usó y este es el dueño legítimo. No se puede saber cuál, así que se corta la
    # sesión para los dos; el dueño solo tiene que volver a iniciar sesión.
    logger.warning("Reutilización de un refresh token ya rotado: se revoca la sesión %s", user_session.id)
    session_repository.revoke_session(session, user_session)
    raise InvalidRefreshTokenException()


def _ensure_expected_user(user_session: UserSession, expected_user_id: uuid.UUID | None) -> None:
    if expected_user_id is not None and user_session.user_id != expected_user_id:
        raise AppException(409, "SESSION_ACCOUNT_CHANGED", "La sesión del navegador pertenece a otra cuenta. Vuelve a iniciar sesión.")


def _ensure_usable(user_session: UserSession, now: datetime) -> None:
    if user_session.is_revoked or user_session.expires_at < now:
        raise InvalidRefreshTokenException()


def _access_only(user_session: UserSession) -> RefreshResult:
    return RefreshResult(
        access_token=create_access_token(user_session.user_id, user_session.id),
        refresh_token=None,
        expires_at=user_session.expires_at,
    )


def logout(session: Session, refresh_token: str, expected_user_id: uuid.UUID | None = None) -> bool:
    token_hash = hash_refresh_token(refresh_token)
    user_session = (
        session_repository.get_session_by_token_hash(session, token_hash)
        or session_repository.get_session_by_previous_token_hash(session, token_hash)
    )
    if user_session:
        if expected_user_id is not None and user_session.user_id != expected_user_id:
            return False
        session_repository.revoke_session(session, user_session)
    return True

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
