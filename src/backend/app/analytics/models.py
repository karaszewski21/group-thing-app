"""Analytics tables (migrations 0126–0127).

A documented exception to `BaseEntity`: all three classes sit on plain
`Base`. `analytics_daily` rows are immutable daily facts written only by the
rollup (`created_at`, no `updated_at` or version token), `analytics_rollup_days`
has the day itself as its natural PK, and `analytics_events` are raw rows
without FKs that live only until the rollup purges them. `scope_id`,
`party_id` and `entity_id` are plain UUIDs with no FK, so neither the
aggregates nor the events hold the rows they name alive. There is no column
for an IP address, a user agent, a full URL, a name, an e-mail or a token."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

import sqlalchemy as sa
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Index,
    Numeric,
    SmallInteger,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Mapped, mapped_column

from app.core.base_model import Base


class AnalyticsDaily(Base):
    """One metric value for one Warsaw day and one scope; a `site` row has
    no `scope_id`, every other scope has one. `dimension`/`dim_value` are
    `''` for an undimensioned value."""

    __tablename__ = "analytics_daily"
    __table_args__ = (
        UniqueConstraint(
            "day",
            "metric",
            "scope_type",
            "scope_id",
            "dimension",
            "dim_value",
            name="uq_analytics_daily_key",
            postgresql_nulls_not_distinct=True,
        ),
        CheckConstraint(
            "(scope_type = 'site') = (scope_id IS NULL)", name="ck_analytics_daily_scope"
        ),
        CheckConstraint(
            "scope_type IN ('site', 'organization', 'group', 'term', 'event')",
            name="ck_analytics_daily_scope_type",
        ),
        Index("ix_analytics_daily_scope_metric_day", "scope_type", "scope_id", "metric", "day"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=sa.text("gen_random_uuid()"),
    )
    day: Mapped[date] = mapped_column(Date, nullable=False)
    metric: Mapped[str] = mapped_column(String(48), nullable=False)
    scope_type: Mapped[str] = mapped_column(String(16), nullable=False)
    scope_id: Mapped[uuid.UUID | None] = mapped_column(postgresql.UUID(as_uuid=True))
    dimension: Mapped[str] = mapped_column(
        String(24), nullable=False, default="", server_default=sa.text("''")
    )
    dim_value: Mapped[str] = mapped_column(
        String(120), nullable=False, default="", server_default=sa.text("''")
    )
    value: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)


class AnalyticsRollupDay(Base):
    """A Warsaw day the rollup has computed, with the rollup version."""

    __tablename__ = "analytics_rollup_days"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    computed_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    version: Mapped[int] = mapped_column(SmallInteger, nullable=False)


class AnalyticsEvent(Base):
    """A raw page view, login, signup or search. `entity_type` and
    `entity_id` are set together or not at all; `props` holds only the
    allowlisted keys."""

    __tablename__ = "analytics_events"
    __table_args__ = (
        CheckConstraint(
            "name IN ('page_view', 'login', 'signup', 'search')",
            name="ck_analytics_events_name",
        ),
        CheckConstraint(
            "(entity_type IS NULL) = (entity_id IS NULL)", name="ck_analytics_events_entity"
        ),
        Index("ix_analytics_events_occurred_at", "occurred_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=sa.text("gen_random_uuid()"),
    )
    occurred_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    name: Mapped[str] = mapped_column(String(16), nullable=False)
    visit_id: Mapped[uuid.UUID | None] = mapped_column(postgresql.UUID(as_uuid=True))
    party_id: Mapped[uuid.UUID | None] = mapped_column(postgresql.UUID(as_uuid=True))
    route: Mapped[str | None] = mapped_column(String(120))
    entity_type: Mapped[str | None] = mapped_column(String(16))
    entity_id: Mapped[uuid.UUID | None] = mapped_column(postgresql.UUID(as_uuid=True))
    landing: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=sa.text("false")
    )
    source: Mapped[str | None] = mapped_column(String(120))
    utm_source: Mapped[str | None] = mapped_column(String(80))
    utm_medium: Mapped[str | None] = mapped_column(String(80))
    utm_campaign: Mapped[str | None] = mapped_column(String(80))
    props: Mapped[dict[str, Any] | None] = mapped_column(postgresql.JSONB)
