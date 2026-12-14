"""analytics daily aggregates

Schema only, two new empty tables, no existing table touched:

- `analytics_daily`: one immutable fact per (Warsaw day, metric, scope,
  dimension value), written only by the rollup. `scope_id` names an
  Organization, group, term or event but has no FK, so the aggregates outlive
  the rows they count; a `site` row has no `scope_id`. The key is unique with
  NULLS NOT DISTINCT, so two site rows with the same key collide;
- `analytics_rollup_days`: the days the rollup has computed, with the
  rollup version that computed them.

The downgrade is unguarded and lossy: it drops every aggregate.

Revision ID: 0126
Revises: 0125
Create Date: 2026-12-14
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0126"
down_revision: str | None = "0125"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.create_table(
        "analytics_daily",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("metric", sa.String(48), nullable=False),
        sa.Column("scope_type", sa.String(16), nullable=False),
        sa.Column("scope_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("dimension", sa.String(24), nullable=False, server_default=sa.text("''")),
        sa.Column("dim_value", sa.String(120), nullable=False, server_default=sa.text("''")),
        sa.Column("value", sa.Numeric(14, 2), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_analytics_daily"),
        sa.UniqueConstraint(
            "day",
            "metric",
            "scope_type",
            "scope_id",
            "dimension",
            "dim_value",
            name="uq_analytics_daily_key",
            postgresql_nulls_not_distinct=True,
        ),
        sa.CheckConstraint(
            "(scope_type = 'site') = (scope_id IS NULL)", name="ck_analytics_daily_scope"
        ),
        sa.CheckConstraint(
            "scope_type IN ('site', 'organization', 'group', 'term', 'event')",
            name="ck_analytics_daily_scope_type",
        ),
    )
    op.create_index(
        "ix_analytics_daily_scope_metric_day",
        "analytics_daily",
        ["scope_type", "scope_id", "metric", "day"],
    )

    op.create_table(
        "analytics_rollup_days",
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("computed_at", sa.TIMESTAMP(), nullable=False),
        sa.Column("version", sa.SmallInteger(), nullable=False),
        sa.PrimaryKeyConstraint("day", name="pk_analytics_rollup_days"),
    )


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.drop_table("analytics_rollup_days")
    op.drop_index("ix_analytics_daily_scope_metric_day", table_name="analytics_daily")
    op.drop_table("analytics_daily")
