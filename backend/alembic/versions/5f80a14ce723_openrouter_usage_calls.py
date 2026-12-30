"""Store OpenRouter billing and effective model per generation."""
import sqlalchemy as sa
from alembic import op

revision = "5f80a14ce723"
down_revision = "cc123e6de7ef"


def upgrade():
    op.create_table(
        "llm_usage_calls",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(24), nullable=False),
        sa.Column("model", sa.String(), nullable=True),
        sa.Column("generation_id", sa.String(), unique=True, nullable=True),
        sa.Column("cost_usd", sa.Numeric(24, 15), nullable=True),
        sa.Column("input_tokens", sa.BigInteger(), nullable=False),
        sa.Column("output_tokens", sa.BigInteger(), nullable=False),
        sa.Column("total_tokens", sa.BigInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_llm_usage_calls_user_id", "llm_usage_calls", ["user_id"])


def downgrade():
    op.drop_index("ix_llm_usage_calls_user_id", table_name="llm_usage_calls")
    op.drop_table("llm_usage_calls")
