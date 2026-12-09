"""Migration `0122_account_plans`: the seeded `plans` table and the move of the
featured-items and own-scene limits out of `app_settings`. A test that moves
the shared session database down always upgrades it back to head, so later
tests see the full schema."""

from __future__ import annotations

from typing import Any

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.test_personal_pickup_migration import _alembic

_SETTINGS_CHECKS = (
    "ck_app_settings_max_featured_items_range",
    "ck_app_settings_max_user_scenes_range",
)


def _schema(sync_conn: Connection) -> dict[str, Any]:
    inspector = inspect(sync_conn)
    return {
        "tables": set(inspector.get_table_names()),
        "settings_columns": {col["name"]: col for col in inspector.get_columns("app_settings")},
        "settings_checks": {
            check["name"] for check in inspector.get_check_constraints("app_settings")
        },
    }


async def _read_schema(engine: AsyncEngine) -> dict[str, Any]:
    async with engine.connect() as conn:
        schema: dict[str, Any] = await conn.run_sync(_schema)
    await engine.dispose()
    return schema


async def _plan_rows(engine: AsyncEngine) -> list[tuple[Any, ...]]:
    async with engine.connect() as conn:
        rows = (
            await conn.execute(
                text(
                    "SELECT code, max_active_groups, max_featured_items, max_user_scenes "
                    "FROM plans ORDER BY code DESC"
                )
            )
        ).all()
    await engine.dispose()
    return [tuple(row) for row in rows]


async def test_downgradeTo0121_settingsLimitsRestoredAndPlansDropped(
    engine: AsyncEngine, database_url: str
) -> None:
    try:
        result = _alembic(database_url, "downgrade", "0121")
        assert result.returncode == 0, result.stderr
        await engine.dispose()
        below = await _read_schema(engine)

        assert "plans" not in below["tables"]
        assert below["settings_columns"]["max_featured_items"]["nullable"] is False
        assert below["settings_columns"]["max_featured_items"]["default"] is None
        assert below["settings_columns"]["max_user_scenes"]["nullable"] is False
        assert set(_SETTINGS_CHECKS) <= below["settings_checks"]
        async with engine.connect() as conn:
            values = (
                await conn.execute(
                    text("SELECT max_featured_items, max_user_scenes FROM app_settings")
                )
            ).all()
            assert [tuple(row) for row in values] == [(3, 20)]
            for column, value, check in (
                ("max_featured_items", 21, _SETTINGS_CHECKS[0]),
                ("max_user_scenes", 101, _SETTINGS_CHECKS[1]),
            ):
                with pytest.raises(IntegrityError, match=check):
                    await conn.execute(
                        text(f"UPDATE app_settings SET {column} = :value"), {"value": value}
                    )
                await conn.rollback()
        await engine.dispose()
    finally:
        restored = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
    assert restored.returncode == 0, restored.stderr


async def test_upgradeHead_plansSeededAndSettingsLimitsDropped(
    engine: AsyncEngine, database_url: str
) -> None:
    try:
        result = _alembic(database_url, "downgrade", "0121")
        assert result.returncode == 0, result.stderr
        await engine.dispose()
    finally:
        restored = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
    assert restored.returncode == 0, restored.stderr

    schema = await _read_schema(engine)
    assert "plans" in schema["tables"]
    assert "max_featured_items" not in schema["settings_columns"]
    assert "max_user_scenes" not in schema["settings_columns"]
    assert not set(_SETTINGS_CHECKS) & schema["settings_checks"]
    assert await _plan_rows(engine) == [
        ("USER", 3, 3, 3),
        ("ORGANIZATION_BASIC", 10, 5, 10),
    ]


@pytest.mark.parametrize(
    ("column", "value", "check"),
    [
        ("max_active_groups", 101, "ck_plans_max_active_groups_range"),
        ("max_active_groups", -1, "ck_plans_max_active_groups_range"),
        ("max_featured_items", 21, "ck_plans_max_featured_items_range"),
        ("max_featured_items", -1, "ck_plans_max_featured_items_range"),
        ("max_user_scenes", 101, "ck_plans_max_user_scenes_range"),
        ("max_user_scenes", -1, "ck_plans_max_user_scenes_range"),
    ],
)
async def test_plansCheck_outOfRange_rejected(
    engine: AsyncEngine, column: str, value: int, check: str
) -> None:
    async with engine.connect() as conn:
        with pytest.raises(IntegrityError, match=check):
            await conn.execute(
                text(f"UPDATE plans SET {column} = :value WHERE code = 'USER'"), {"value": value}
            )
        await conn.rollback()
    await engine.dispose()


async def test_plansCode_duplicate_rejected(engine: AsyncEngine) -> None:
    async with engine.connect() as conn:
        with pytest.raises(IntegrityError, match="uq_plans_code"):
            await conn.execute(
                text(
                    "INSERT INTO plans (id, code, max_active_groups, max_featured_items, "
                    "max_user_scenes, created_at, updated_at) "
                    "VALUES (gen_random_uuid(), 'USER', 3, 3, 3, now(), now())"
                )
            )
        await conn.rollback()
    await engine.dispose()
