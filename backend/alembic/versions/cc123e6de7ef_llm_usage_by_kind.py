"""Persist LLM usage per account and call type."""
from alembic import op
import sqlalchemy as sa

revision = "cc123e6de7ef"
down_revision = "891dbdf531af"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column("users", "total_tokens_used", type_=sa.BigInteger(), existing_type=sa.Integer())
    op.create_table(
        "llm_usage",
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("kind", sa.String(24), primary_key=True),
        sa.Column("calls", sa.BigInteger(), nullable=False),
        sa.Column("input_tokens", sa.BigInteger(), nullable=False),
        sa.Column("output_tokens", sa.BigInteger(), nullable=False),
        sa.Column("total_tokens", sa.BigInteger(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("llm_usage")
    op.alter_column("users", "total_tokens_used", type_=sa.Integer(), existing_type=sa.BigInteger())
