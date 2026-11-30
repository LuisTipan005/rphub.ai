"""Persist pinned messages.

Revision ID: d7572b458cb4
Revises: 6f775f36daaf
"""

from alembic import op
import sqlalchemy as sa

revision = "d7572b458cb4"
down_revision = "6f775f36daaf"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "messages",
        sa.Column("is_pinned", sa.Boolean(), server_default=sa.false(), nullable=False),
        if_not_exists=True,
    )


def downgrade() -> None:
    op.drop_column("messages", "is_pinned")
