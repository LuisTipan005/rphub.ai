"""Add legacy columns required by later revisions.

Revision ID: 109cc60e23d4
Revises: 15b99f61f8e4
"""

from alembic import op
import sqlalchemy as sa

revision = "109cc60e23d4"
down_revision = "15b99f61f8e4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "personas",
        sa.Column("is_default", sa.Boolean(), server_default=sa.false(), nullable=True),
        if_not_exists=True,
    )
    op.add_column(
        "chats", sa.Column("context_summary", sa.Text(), nullable=True), if_not_exists=True
    )


def downgrade() -> None:
    op.drop_column("chats", "context_summary")
    op.drop_column("personas", "is_default")
