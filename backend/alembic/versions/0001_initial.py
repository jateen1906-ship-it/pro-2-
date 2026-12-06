"""initial schema: players, runs, telemetry_daily

Revision ID: 0001
Revises:
Create Date: 2026-12-06
"""

import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "players",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("name", sa.String(16), nullable=False),
        sa.Column("runs", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("last_seen", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_table(
        "runs",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("player_id", sa.String(64), nullable=False),
        sa.Column("mode", sa.String(12), nullable=False),
        sa.Column("seed", sa.BigInteger(), nullable=False),
        sa.Column("daily", sa.Integer()),
        sa.Column("status", sa.String(12), nullable=False, server_default="started"),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.Column("result", sa.String(12)),
        sa.Column("seconds", sa.Float()),
        sa.Column("cleared", sa.Integer()),
        sa.Column("caught", sa.Integer()),
        sa.Column("escaped", sa.Integer()),
        sa.Column("accuracy", sa.Float()),
        sa.Column("ending", sa.Integer()),
        sa.Column("accepted", sa.Boolean()),
        sa.Column("flags", sa.JSON()),
        sa.Column("share_id", sa.String(16), unique=True),
        sa.Column("report", sa.JSON()),
    )
    op.create_index("ix_runs_player_id", "runs", ["player_id"])
    op.create_index("ix_runs_board", "runs", ["mode", "daily", "result", "seconds"])
    op.create_index("ix_runs_finished_at", "runs", ["finished_at"])
    op.create_table(
        "telemetry_daily",
        sa.Column("day", sa.String(10), primary_key=True),
        sa.Column("event", sa.String(40), primary_key=True),
        sa.Column("count", sa.BigInteger(), nullable=False, server_default="0"),
    )


def downgrade() -> None:
    op.drop_table("telemetry_daily")
    op.drop_index("ix_runs_finished_at", "runs")
    op.drop_index("ix_runs_board", "runs")
    op.drop_index("ix_runs_player_id", "runs")
    op.drop_table("runs")
    op.drop_table("players")
