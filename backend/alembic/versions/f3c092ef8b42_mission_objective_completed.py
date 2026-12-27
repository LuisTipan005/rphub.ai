"""Track whether the player completed a mission objective."""

from alembic import op
import sqlalchemy as sa

revision = "f3c092ef8b42"
down_revision = "0b84ea5213c7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "chats",
        sa.Column("objective_completed", sa.Boolean(), server_default=sa.false(), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("chats", "objective_completed")
