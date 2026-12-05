"""Notify support recipients when a problem report is submitted."""
from alembic import op
import sqlalchemy as sa

revision = "29ee6ed8b4fc"
down_revision = "723f9ad246ce"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "support_notifications",
        sa.Column("recipient_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("report_id", sa.Uuid(), sa.ForeignKey("problem_reports.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("read_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_support_notifications_report_id", "support_notifications", ["report_id"])


def downgrade():
    op.drop_table("support_notifications")
