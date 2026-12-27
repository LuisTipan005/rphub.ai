"""Track which messages the saved conversation summary covers."""

from alembic import op
import sqlalchemy as sa

revision = "891dbdf531af"
down_revision = "f3c092ef8b42"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("chats", sa.Column("summary_next_position", sa.Integer(), nullable=True))
    op.add_column(
        "chats", sa.Column("summary_revision", sa.Integer(), server_default="0", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("chats", "summary_revision")
    op.drop_column("chats", "summary_next_position")
