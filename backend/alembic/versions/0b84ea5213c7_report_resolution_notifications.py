"""Notify report authors when support resolves a report."""
from alembic import op
import sqlalchemy as sa

revision = "0b84ea5213c7"
down_revision = "d5a8c1f3b926"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("support_notifications", sa.Column("kind", sa.String(), nullable=False, server_default="submitted"))
    op.add_column("support_notifications", sa.Column("created_at", sa.DateTime(timezone=True), nullable=True))
    op.execute("""
        UPDATE support_notifications AS notification
        SET created_at = report.created_at
        FROM problem_reports AS report
        WHERE notification.report_id = report.id
    """)
    op.alter_column("support_notifications", "created_at", nullable=False)
    op.alter_column("support_notifications", "kind", server_default=None)
    op.drop_constraint("support_notifications_pkey", "support_notifications", type_="primary")
    op.create_primary_key("support_notifications_pkey", "support_notifications", ["recipient_id", "report_id", "kind"])


def downgrade():
    op.execute("DELETE FROM support_notifications WHERE kind = 'resolved'")
    op.drop_constraint("support_notifications_pkey", "support_notifications", type_="primary")
    op.create_primary_key("support_notifications_pkey", "support_notifications", ["recipient_id", "report_id"])
    op.drop_column("support_notifications", "created_at")
    op.drop_column("support_notifications", "kind")
