"""Migration `0123_hand_over_stats_indexes`: the concurrent partial indexes
behind the organizer stats' hand-over count. Tests that move the shared
database down always upgrade it back to head."""

from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.test_personal_pickup_migration import _alembic

_INDEXES = ("ix_reservations_term_id", "ix_inventory_entries_reservation_id")


async def _valid_indexes(engine: AsyncEngine) -> dict[str, str]:
    """Valid indexes of `_INDEXES` by name, with their definitions."""
    async with engine.connect() as conn:
        rows = (
            await conn.execute(
                text(
                    "SELECT c.relname, pg_get_indexdef(i.indexrelid) FROM pg_index i "
                    "JOIN pg_class c ON c.oid = i.indexrelid "
                    "WHERE c.relname = ANY(:names) AND i.indisvalid"
                ),
                {"names": list(_INDEXES)},
            )
        ).all()
    await engine.dispose()
    return {name: definition for name, definition in rows}


async def _version(engine: AsyncEngine) -> str:
    async with engine.connect() as conn:
        version: str = (
            await conn.execute(text("SELECT version_num FROM alembic_version"))
        ).scalar_one()
    await engine.dispose()
    return version


async def test_downgrade0123ThenUpgrade_head_dropsAndRebuildsPartialIndexes(
    engine: AsyncEngine, database_url: str
) -> None:
    try:
        result = _alembic(database_url, "downgrade", "0122")
        assert result.returncode == 0, result.stderr
        await engine.dispose()

        assert await _version(engine) == "0122"
        assert await _valid_indexes(engine) == {}
    finally:
        restored = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
    assert restored.returncode == 0, restored.stderr
    indexes = await _valid_indexes(engine)
    assert set(indexes) == set(_INDEXES)
    assert "WHERE (term_id IS NOT NULL)" in indexes["ix_reservations_term_id"]
    assert "WHERE (reservation_id IS NOT NULL)" in indexes["ix_inventory_entries_reservation_id"]


async def test_upgrade0123_existingValidIndex_keepsIt(
    engine: AsyncEngine, database_url: str
) -> None:
    try:
        result = _alembic(database_url, "downgrade", "0122")
        assert result.returncode == 0, result.stderr
        await engine.dispose()
        async with engine.begin() as conn:
            await conn.execute(
                text(
                    "CREATE INDEX ix_reservations_term_id ON reservations (term_id) "
                    "WHERE term_id IS NOT NULL"
                )
            )
        await engine.dispose()
    finally:
        restored = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
    assert restored.returncode == 0, restored.stderr
    assert set(await _valid_indexes(engine)) == set(_INDEXES)
