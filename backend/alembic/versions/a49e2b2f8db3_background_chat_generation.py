"""Persist chat generation ownership and heartbeat."""

from alembic import op
import sqlalchemy as sa

revision = "a49e2b2f8db3"
down_revision = "e3b1a9c47f20"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("message_variants", sa.Column("generation_user_id", sa.Uuid()))
    op.add_column("message_variants", sa.Column("generation_heartbeat_at", sa.DateTime()))
    op.create_index("ix_message_variants_generation", "message_variants", ["status", "generation_heartbeat_at"])


def downgrade() -> None:
    op.drop_index("ix_message_variants_generation", table_name="message_variants")
    op.drop_column("message_variants", "generation_heartbeat_at")
    op.drop_column("message_variants", "generation_user_id")
