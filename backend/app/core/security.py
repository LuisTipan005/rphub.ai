from passlib.context import CryptContext
from datetime import datetime, timedelta, timezone
from jose import jwt, JWTError
import uuid
from app.config import JWT_SECRET_KEY

pwd_context = CryptContext(schemes=["argon2"], deprecated="auto")

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30

def hash_password(password: str) -> str:
    return pwd_context.hash(password)

def verify_password(plain_password: str, password_hash: str) -> bool:
    return pwd_context.verify(plain_password, password_hash)

def create_access_token(user_id: uuid.UUID, session_id: uuid.UUID) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {"sub": str(user_id), "session_id": str(session_id), "exp": expire}
    return jwt.encode(payload, JWT_SECRET_KEY, algorithm=ALGORITHM)

def decode_access_token(token: str) -> dict | None:
    try:
        payload = jwt.decode(token, JWT_SECRET_KEY, algorithms=[ALGORITHM])
        return {"user_id": uuid.UUID(payload["sub"]), "session_id": uuid.UUID(payload["session_id"])}
    except JWTError:
        return None

from fastapi import Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlmodel import Session
from app.db.postgres import get_session
from app.core.exceptions import AppException
from app.repositories import user_repository
from app.models.user import User
from app.models.session import UserSession

security = HTTPBearer()

def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    session: Session = Depends(get_session)
) -> User:
    token = credentials.credentials
    payload = decode_access_token(token)
    if not payload:
        raise AppException(401, "INVALID_TOKEN", "Token inválido o expirado.")

    # El access token solo es válido mientras su sesión siga activa en la base de datos.
    user_session = session.get(UserSession, payload["session_id"])
    if not user_session or user_session.user_id != payload["user_id"] or user_session.is_revoked:
        raise AppException(401, "SESSION_REVOKED", "La sesión fue cerrada o revocada.")
    expires_at = user_session.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise AppException(401, "SESSION_EXPIRED", "La sesión expiró.")

    user = user_repository.get_user_by_id(session, payload["user_id"])
    if not user:
        raise AppException(404, "USER_NOT_FOUND", "Usuario no encontrado.")
        
    return user

def get_current_session_id(
    credentials: HTTPAuthorizationCredentials = Depends(security)
) -> uuid.UUID:
    token = credentials.credentials
    payload = decode_access_token(token)
    if not payload:
        raise AppException(401, "INVALID_TOKEN", "Token inválido o expirado.")
    return payload["session_id"]
