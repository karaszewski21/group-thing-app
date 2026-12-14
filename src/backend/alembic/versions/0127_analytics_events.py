"""analytics raw events

Schema only, one new empty table, no existing table touched:
`analytics_events` holds the raw page views, logins, signups and searches
until the rollup purges them. `party_id` and `entity_id` have no FK, so an
event outlives the rows it names. There is no column for an IP address, a
user agent, a full URL, a name, an e-mail or a token; `props` holds only the
allowlisted keys (search phrase, mode and total; login/signup method).

The downgrade is unguarded and lossy: it drops every raw event.

Revision ID: 0127
Revises: 0126
Create Date: 2026-12-14
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0127"
down_revision: str | None = "0126"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.create_table(
        "analytics_events",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("occurred_at", sa.TIMESTAMP(), nullable=False),
        sa.Column("name", sa.String(16), nullable=False),
        sa.Column("visit_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("party_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("route", sa.String(120), nullable=True),
        sa.Column("entity_type", sa.String(16), nullable=True),
        sa.Column("entity_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("landing", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("source", sa.String(120), nullable=True),
        sa.Column("utm_source", sa.String(80), nullable=True),
        sa.Column("utm_medium", sa.String(80), nullable=True),
        sa.Column("utm_campaign", sa.String(80), nullable=True),
        sa.Column("props", postgresql.JSONB(), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_analytics_events"),
        sa.CheckConstraint(
            "name IN ('page_view', 'login', 'signup', 'search')",
            name="ck_analytics_events_name",
        ),
        sa.CheckConstraint(
            "(entity_type IS NULL) = (entity_id IS NULL)", name="ck_analytics_events_entity"
        ),
    )
    op.create_index("ix_analytics_events_occurred_at", "analytics_events", ["occurred_at"])


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.drop_index("ix_analytics_events_occurred_at", table_name="analytics_events")
    op.drop_table("analytics_events")
