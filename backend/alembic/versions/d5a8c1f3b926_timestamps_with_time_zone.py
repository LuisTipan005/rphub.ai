"""Fechas con zona horaria: las columnas `timestamp` pasan a `timestamptz`.

Cómo estaban los datos: la aplicación escribía fechas con zona (UTC) y PostgreSQL las
convertía a la hora local del servidor antes de guardarlas en una columna sin zona
(en Ecuador/Colombia, UTC-5). Unas pocas columnas se escribían ya en UTC sin zona. Así que
en la misma base convivían dos horas distintas. Aquí cada columna se interpreta según
cómo se escribió, y todas quedan como instantes con zona.

Revision ID: d5a8c1f3b926
Revises: 29ee6ed8b4fc
Create Date: 2026-12-01 10:00:00.000000
"""
from alembic import op

revision = "d5a8c1f3b926"
down_revision = "29ee6ed8b4fc"
branch_labels = None
depends_on = None

# Escritas como fecha con zona: PostgreSQL las guardó en la hora local del servidor.
LOCAL_TIME_COLUMNS = {
    "character_lorebooks": ["linked_at"],
    "characters": ["created_at", "updated_at"],
    "chat_lorebooks": ["linked_at"],
    "chats": ["created_at", "updated_at"],
    "lorebook_entries": ["created_at", "updated_at"],
    "lorebooks": ["created_at", "updated_at"],
    "memories": ["created_at", "updated_at"],
    "message_variants": ["created_at"],
    "messages": ["created_at"],
    "parental_controls": ["locked_until"],
    "personas": ["created_at", "updated_at"],
    "post_comments": ["created_at"],
    "post_likes": ["created_at"],
    "posts": ["created_at"],
    "problem_reports": ["created_at"],
    "scenario_lorebooks": ["linked_at"],
    "scenarios": ["created_at", "updated_at"],
    "sessions": ["expires_at", "created_at"],
    "support_notifications": ["read_at"],
    "user_settings": ["updated_at"],
    "users": ["created_at", "updated_at"],
}

# Escritas ya en UTC y sin zona (ver auth_service, message_service y mission_service).
UTC_COLUMNS = {
    "chats": ["mission_completed_at"],
    "message_variants": ["generation_heartbeat_at"],
    "sessions": ["rotated_at"],
}

LOCAL = "current_setting('TimeZone')"


def _convert(table: str, column: str, to_type: str, zone: str) -> None:
    op.execute(f'ALTER TABLE "{table}" ALTER COLUMN "{column}" TYPE {to_type} USING "{column}" AT TIME ZONE {zone}')


def _is_postgresql() -> bool:
    return op.get_bind().dialect.name == "postgresql"


def upgrade() -> None:
    if not _is_postgresql():
        return
    for table, columns in LOCAL_TIME_COLUMNS.items():
        for column in columns:
            _convert(table, column, "timestamptz", LOCAL)
    for table, columns in UTC_COLUMNS.items():
        for column in columns:
            _convert(table, column, "timestamptz", "'UTC'")


def downgrade() -> None:
    if not _is_postgresql():
        return
    for table, columns in LOCAL_TIME_COLUMNS.items():
        for column in columns:
            _convert(table, column, "timestamp", LOCAL)
    for table, columns in UTC_COLUMNS.items():
        for column in columns:
            _convert(table, column, "timestamp", "'UTC'")
