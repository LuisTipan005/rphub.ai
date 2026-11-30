"""Hashing de contraseñas y JWT (antes: app/test_security.py, un script con print)."""
import uuid
from datetime import datetime, timedelta, timezone

from jose import jwt
from sqlalchemy.orm import configure_mappers
from sqlmodel import SQLModel

from app.core.security import (
    ALGORITHM, create_access_token, decode_access_token, hash_password, verify_password,
)
from app.config import JWT_SECRET_KEY


def test_hash_password_uses_argon2_and_verifies():
    hashed = hash_password("mi_password_123")
    assert hashed.startswith("$argon2")
    assert verify_password("mi_password_123", hashed)
    assert not verify_password("otra", hashed)


def test_access_token_roundtrip():
    user_id, session_id = uuid.uuid4(), uuid.uuid4()
    decoded = decode_access_token(create_access_token(user_id, session_id))
    assert decoded == {"user_id": user_id, "session_id": session_id}


def test_garbage_token_is_rejected():
    assert decode_access_token("token.invalido.aqui") is None


def test_expired_token_is_rejected():
    payload = {"sub": str(uuid.uuid4()), "session_id": str(uuid.uuid4()),
               "exp": datetime.now(timezone.utc) - timedelta(seconds=1)}
    assert decode_access_token(jwt.encode(payload, JWT_SECRET_KEY, algorithm=ALGORITHM)) is None


def test_token_signed_with_another_key_is_rejected():
    payload = {"sub": str(uuid.uuid4()), "session_id": str(uuid.uuid4()),
               "exp": datetime.now(timezone.utc) + timedelta(minutes=5)}
    assert decode_access_token(jwt.encode(payload, "otra-clave", algorithm=ALGORITHM)) is None


def test_orm_relationships_resolve():
    """Antes: app/test_models.py. Falla si alguna relación entre modelos está mal declarada."""
    configure_mappers()
    assert {"users", "sessions", "chats", "messages", "message_variants", "lorebooks"} <= set(SQLModel.metadata.tables)
