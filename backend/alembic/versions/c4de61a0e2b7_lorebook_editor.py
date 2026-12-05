"""Add lorebook activation, cover images, and per-variant context records."""

from alembic import op
import sqlalchemy as sa

revision = "c4de61a0e2b7"
down_revision = "b7d41c2e9a10"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("lorebooks", sa.Column("image_url", sa.String()))
    op.add_column("lorebooks", sa.Column("scan_depth", sa.Integer(), nullable=False, server_default="3"))
    op.add_column("lorebook_entries", sa.Column("title", sa.String(), nullable=False, server_default=""))
    op.add_column("lorebook_entries", sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.add_column("lorebook_entries", sa.Column("activation_mode", sa.String(), nullable=False, server_default="keywords"))
    op.add_column("message_variants", sa.Column("lorebook_trace", sa.JSON()))


def downgrade() -> None:
    op.drop_column("message_variants", "lorebook_trace")
    op.drop_column("lorebook_entries", "activation_mode")
    op.drop_column("lorebook_entries", "enabled")
    op.drop_column("lorebook_entries", "title")
    op.drop_column("lorebooks", "scan_depth")
    op.drop_column("lorebooks", "image_url")
