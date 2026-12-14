"""Migrations `0126_analytics_daily` and `0127_analytics_events`: both
round-trips and the `analytics_daily` key and scope constraints. A test that
moves the shared session database down always upgrades it back to head, so
later tests see the full schema."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from tests.test_inventory_location_migration import _alembic
from tests.test_wants_migration import _upgrade_head

TABLES = {"analytics_daily", "analytics_rollup_days", "analytics_events"}
HEAD_NAMES = {
    "uq_analytics_daily_key",
    "ck_analytics_daily_scope",
    "ck_analytics_daily_scope_type",
    "ix_analytics_daily_scope_metric_day",
    "ck_analytics_events_name",
    "ck_analytics_events_entity",
    "ix_analytics_events_occurred_at",
}
INSERT_DAILY = (
    "INSERT INTO analytics_daily (day, metric, scope_type, scope_id, value, created_at) "
    "VALUES (DATE '2026-12-01', 'signups', :scope_type, :scope_id, 1, now())"
)


def _schema(sync_conn: Connection) -> dict[str, Any]:
    inspector = inspect(sync_conn)
    tables = set(inspector.get_table_names()) & TABLES
    return {
        "tables": tables,
        "names": {
            item["name"]
            for table in tables
            for item in (
                *inspector.get_unique_constraints(table),
                *inspector.get_check_constraints(table),
                *inspector.get_indexes(table),
            )
        },
        "event_columns": (
            {column["name"] for column in inspector.get_columns("analytics_events")}
            if "analytics_events" in tables
            else set()
        ),
    }


async def _read_schema(engine: AsyncEngine) -> dict[str, Any]:
    async with engine.connect() as conn:
        schema: dict[str, Any] = await conn.run_sync(_schema)
    await engine.dispose()
    return schema


async def _round_trip(engine: AsyncEngine, database_url: str, target: str) -> dict[str, Any]:
    try:
        result = _alembic(database_url, "downgrade", target)
        assert result.returncode == 0, result.stderr
        await engine.dispose()
        return await _read_schema(engine)
    finally:
        await _upgrade_head(engine, database_url)


async def test_migration0127_downgradeUpgrade_dropsOnlyEventsAndRestoresHead(
    engine: AsyncEngine, database_url: str
) -> None:
    below = await _round_trip(engine, database_url, "0126")

    assert below["tables"] == {"analytics_daily", "analytics_rollup_days"}
    head = await _read_schema(engine)
    assert head["tables"] == TABLES
    assert head["names"] >= HEAD_NAMES
    assert head["event_columns"] == {
        "id",
        "occurred_at",
        "name",
        "visit_id",
        "party_id",
        "route",
        "entity_type",
        "entity_id",
        "landing",
        "source",
        "utm_source",
        "utm_medium",
        "utm_campaign",
        "props",
    }


async def test_migration0126_downgradeUpgrade_dropsBothTablesAndRestoresHead(
    engine: AsyncEngine, database_url: str
) -> None:
    below = await _round_trip(engine, database_url, "0125")

    assert below["tables"] == set()
    head = await _read_schema(engine)
    assert head["tables"] == TABLES
    assert head["names"] >= HEAD_NAMES


async def test_analyticsDailyKey_duplicateSiteRow_rejectedNullsNotDistinct(
    db_session: AsyncSession,
) -> None:
    await db_session.execute(text(INSERT_DAILY), {"scope_type": "site", "scope_id": None})

    with pytest.raises(IntegrityError, match="uq_analytics_daily_key"):
        async with db_session.begin_nested():
            await db_session.execute(text(INSERT_DAILY), {"scope_type": "site", "scope_id": None})


async def test_analyticsDailyScope_siteWithScopeIdOrGroupWithout_rejected(
    db_session: AsyncSession,
) -> None:
    with pytest.raises(IntegrityError, match="ck_analytics_daily_scope"):
        async with db_session.begin_nested():
            await db_session.execute(
                text(INSERT_DAILY), {"scope_type": "site", "scope_id": uuid.uuid4()}
            )
    with pytest.raises(IntegrityError, match="ck_analytics_daily_scope"):
        async with db_session.begin_nested():
            await db_session.execute(text(INSERT_DAILY), {"scope_type": "group", "scope_id": None})
    with pytest.raises(IntegrityError, match="ck_analytics_daily_scope_type"):
        async with db_session.begin_nested():
            await db_session.execute(
                text(INSERT_DAILY), {"scope_type": "party", "scope_id": uuid.uuid4()}
            )


async def test_analyticsEventsEntity_onlyTypeOrOnlyId_rejected(
    db_session: AsyncSession,
) -> None:
    insert = (
        "INSERT INTO analytics_events (occurred_at, name, entity_type, entity_id) "
        "VALUES (now(), 'page_view', :entity_type, :entity_id)"
    )
    await db_session.execute(text(insert), {"entity_type": "item", "entity_id": uuid.uuid4()})

    for params in (
        {"entity_type": "item", "entity_id": None},
        {"entity_type": None, "entity_id": uuid.uuid4()},
    ):
        with pytest.raises(IntegrityError, match="ck_analytics_events_entity"):
            async with db_session.begin_nested():
                await db_session.execute(text(insert), params)
