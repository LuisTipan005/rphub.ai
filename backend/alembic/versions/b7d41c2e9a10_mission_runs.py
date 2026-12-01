"""Partidas de misiones: estado y fecha de finalización

Revision ID: b7d41c2e9a10
Revises: a49e2b2f8db3
Create Date: 2026-12-01

Las misiones pasan a ser un modo aparte de los chats normales. Una partida es un chat
con scenario_id; este estado indica si sigue en curso o el usuario la dio por terminada
(entonces es de solo lectura). Las partidas que ya existían quedan en curso.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "b7d41c2e9a10"
down_revision: Union[str, Sequence[str], None] = "a49e2b2f8db3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("chats", sa.Column("mission_status", sa.String(length=20), nullable=True))
    op.add_column("chats", sa.Column("mission_completed_at", sa.DateTime(), nullable=True))
    op.create_index("ix_chats_mission_status", "chats", ["mission_status"], unique=False)
    op.execute("UPDATE chats SET mission_status = 'in_progress' WHERE scenario_id IS NOT NULL")


def downgrade() -> None:
    op.drop_index("ix_chats_mission_status", table_name="chats")
    op.drop_column("chats", "mission_completed_at")
    op.drop_column("chats", "mission_status")
