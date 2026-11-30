"""Guardar el hash del refresh token y preparar su rotación

Revision ID: e3b1a9c47f20
Revises: d7572b458cb4
Create Date: 2026-11-30

Hasta ahora la tabla `sessions` guardaba el refresh token en claro. Esta migración:

- renombra `refresh_token` a `refresh_token_hash` y sustituye cada valor por su
  SHA-256 en hexadecimal, el mismo formato que `auth_service.hash_refresh_token`.
  Las sesiones abiertas siguen funcionando: la cookie del navegador conserva el token
  y el backend ahora compara su hash;
- añade `previous_refresh_token_hash` y `rotated_at`, que sirven para detectar la
  reutilización de un token ya rotado.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "e3b1a9c47f20"
down_revision: Union[str, Sequence[str], None] = "d7572b458cb4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_index("ix_sessions_refresh_token", table_name="sessions")
    op.alter_column("sessions", "refresh_token", new_column_name="refresh_token_hash")
    # sha256() es nativa de PostgreSQL desde la versión 11.
    op.execute(
        "UPDATE sessions SET refresh_token_hash = "
        "encode(sha256(convert_to(refresh_token_hash, 'UTF8')), 'hex')"
    )
    op.create_index("ix_sessions_refresh_token_hash", "sessions", ["refresh_token_hash"], unique=True)

    op.add_column("sessions", sa.Column("previous_refresh_token_hash", sa.String(), nullable=True))
    op.add_column("sessions", sa.Column("rotated_at", sa.DateTime(), nullable=True))
    op.create_index(
        "ix_sessions_previous_refresh_token_hash", "sessions", ["previous_refresh_token_hash"], unique=False
    )


def downgrade() -> None:
    # Un hash no se puede deshacer: al volver atrás, las cookies existentes ya no
    # coincidirían con nada. Se revocan todas las sesiones para que nadie quede a medias.
    op.drop_index("ix_sessions_previous_refresh_token_hash", table_name="sessions")
    op.drop_column("sessions", "rotated_at")
    op.drop_column("sessions", "previous_refresh_token_hash")

    op.drop_index("ix_sessions_refresh_token_hash", table_name="sessions")
    op.alter_column("sessions", "refresh_token_hash", new_column_name="refresh_token")
    op.execute("UPDATE sessions SET is_revoked = true")
    op.create_index("ix_sessions_refresh_token", "sessions", ["refresh_token"], unique=True)
