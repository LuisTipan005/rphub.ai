"""Persist account blocks, parental controls and problem reports."""
from alembic import op
import sqlalchemy as sa

revision = "723f9ad246ce"
down_revision = "c4de61a0e2b7"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("post_comments", sa.Column("author_user_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        "fk_post_comments_author_user_id", "post_comments", "users",
        ["author_user_id"], ["id"], ondelete="SET NULL",
    )
    op.execute("""
        UPDATE post_comments AS comment
        SET author_user_id = persona.user_id
        FROM personas AS persona
        WHERE comment.persona_id = persona.id
    """)
    op.create_table(
        "user_blocks",
        sa.Column("blocker_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("blocked_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.CheckConstraint("blocker_id <> blocked_id", name="ck_user_blocks_distinct"),
    )
    op.create_index("ix_user_blocks_blocked_id", "user_blocks", ["blocked_id"])
    op.create_table(
        "parental_controls",
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("pin_hash", sa.String(), nullable=False),
        sa.Column("restrict_community", sa.Boolean(), nullable=False),
        sa.Column("restrict_generation", sa.Boolean(), nullable=False),
        sa.Column("failed_attempts", sa.Integer(), nullable=False),
        sa.Column("locked_until", sa.DateTime(), nullable=True),
    )
    op.create_table(
        "problem_reports",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("subject", sa.String(120), nullable=False),
        sa.Column("description", sa.String(3000), nullable=False),
        sa.Column("resolved", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_problem_reports_user_id", "problem_reports", ["user_id"])


def downgrade():
    op.drop_constraint("fk_post_comments_author_user_id", "post_comments", type_="foreignkey")
    op.drop_column("post_comments", "author_user_id")
    op.drop_table("problem_reports")
    op.drop_table("parental_controls")
    op.drop_table("user_blocks")
