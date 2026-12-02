"""Migrations `0119_user_scene_library` (scene ownership and blocking, the
`SET NULL` scene FKs, the per-user scene limit and the guarded downgrade) and
`0120_user_scene_indexes` (the concurrent partial indexes). Tests that move the
shared database down always upgrade it back to head and delete the rows they
committed, so a leftover user scene never makes a later downgrade refuse."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.test_personal_pickup_migration import _alembic

_SCENE_INDEXES = ("ix_groups_scene_template_id", "ix_terms_scene_template_id")


def _schema(sync_conn: Connection) -> dict[str, Any]:
    inspector = inspect(sync_conn)

    def columns(table: str) -> dict[str, Any]:
        return {col["name"]: col for col in inspector.get_columns(table)}

    def indexes(table: str) -> dict[str, Any]:
        return {index["name"]: index for index in inspector.get_indexes(table)}

    return {
        "scene_columns": columns("scene_templates"),
        "settings_columns": columns("app_settings"),
        "indexes": {
            **indexes("groups"),
            **indexes("terms"),
            **indexes("scene_templates"),
        },
        "fks": {
            fk["name"]: fk
            for table in ("groups", "terms", "scene_templates", "app_settings")
            for fk in inspector.get_foreign_keys(table)
        },
    }


async def _read_schema(engine: AsyncEngine) -> dict[str, Any]:
    async with engine.connect() as conn:
        schema: dict[str, Any] = await conn.run_sync(_schema)
    await engine.dispose()
    return schema


async def _valid_indexes(engine: AsyncEngine) -> set[str]:
    async with engine.connect() as conn:
        rows = (
            await conn.execute(
                text(
                    "SELECT c.relname FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid "
                    "WHERE c.relname = ANY(:names) AND i.indisvalid"
                ),
                {"names": list(_SCENE_INDEXES)},
            )
        ).scalars()
        names = set(rows)
    await engine.dispose()
    return names


async def _version(engine: AsyncEngine) -> str:
    async with engine.connect() as conn:
        version: str = (
            await conn.execute(text("SELECT version_num FROM alembic_version"))
        ).scalar_one()
    await engine.dispose()
    return version


async def _execute(engine: AsyncEngine, sql: str, params: dict[str, Any] | None = None) -> None:
    async with engine.begin() as conn:
        await conn.execute(text(sql), params or {})
    await engine.dispose()


async def _insert_party(engine: AsyncEngine) -> uuid.UUID:
    party_id = uuid.uuid4()
    await _execute(
        engine,
        "INSERT INTO parties (id, party_type, active, created_at, updated_at) "
        "VALUES (:party, 'ORGANIZATION', true, now(), now())",
        {"party": party_id},
    )
    return party_id


async def _insert_scene(engine: AsyncEngine, owner_party_id: uuid.UUID | None) -> uuid.UUID:
    scene_id = uuid.uuid4()
    await _execute(
        engine,
        "INSERT INTO scene_templates (id, name, category, layout, owner_party_id, "
        "created_at, updated_at) "
        "VALUES (:scene, 'm0119', 'BASIC', '{}'::jsonb, :owner, now(), now())",
        {"scene": scene_id, "owner": owner_party_id},
    )
    return scene_id


async def test_downgradeThenUpgrade_head_restoresSchemaAndConcurrentIndexes(
    engine: AsyncEngine, database_url: str
) -> None:
    try:
        result = _alembic(database_url, "downgrade", "0118")
        assert result.returncode == 0, result.stderr
        await engine.dispose()
        below = await _read_schema(engine)

        assert "owner_party_id" not in below["scene_columns"]
        assert "blocked_at" not in below["scene_columns"]
        assert "max_user_scenes" not in below["settings_columns"]
        assert not set(_SCENE_INDEXES) & set(below["indexes"])
        assert "ix_scene_templates_owner_party_id" not in below["indexes"]
        for name in (
            "fk_groups_scene_template_id_scene_templates",
            "fk_terms_scene_template_id_scene_templates",
        ):
            assert below["fks"][name]["options"].get("ondelete") == "RESTRICT"
    finally:
        restored = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
    assert restored.returncode == 0, restored.stderr

    schema = await _read_schema(engine)
    assert schema["scene_columns"]["owner_party_id"]["nullable"] is True
    assert schema["scene_columns"]["blocked_at"]["nullable"] is True
    assert schema["settings_columns"]["max_user_scenes"]["nullable"] is False
    assert "ix_scene_templates_owner_party_id" in schema["indexes"]
    assert schema["fks"]["fk_scene_templates_owner_party_id_parties"]["referred_table"] == (
        "parties"
    )
    for name in (
        "fk_groups_scene_template_id_scene_templates",
        "fk_terms_scene_template_id_scene_templates",
    ):
        assert schema["fks"][name]["options"].get("ondelete") == "SET NULL"
    assert (
        schema["fks"]["fk_app_settings_default_scene_template_id_scene_templates"]["options"].get(
            "ondelete"
        )
        == "RESTRICT"
    )
    assert await _valid_indexes(engine) == set(_SCENE_INDEXES)
    for name in _SCENE_INDEXES:
        assert "scene_template_id IS NOT NULL" in str(
            schema["indexes"][name]["dialect_options"].get("postgresql_where")
        )


async def test_downgrade_withUserScene_refusesNamingRecovery(
    engine: AsyncEngine, database_url: str
) -> None:
    party_id = await _insert_party(engine)
    scene_id = await _insert_scene(engine, party_id)
    try:
        result = _alembic(database_url, "downgrade", "0118")

        assert result.returncode != 0
        assert "Cannot downgrade 0119" in result.stderr
        assert "pre-0119 dump" in result.stderr
        assert "storage.objects_delete" in result.stderr
        assert "DELETE FROM scene_templates WHERE owner_party_id IS NOT NULL" in result.stderr
        await engine.dispose()
        # 0120 went down before 0119 refused; its schema and version stay.
        assert await _version(engine) == "0119"
        assert await _valid_indexes(engine) == set()
        assert "owner_party_id" in (await _read_schema(engine))["scene_columns"]
    finally:
        await _execute(engine, "DELETE FROM scene_templates WHERE id = :id", {"id": scene_id})
        await _execute(engine, "DELETE FROM parties WHERE id = :id", {"id": party_id})
        restored = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
    assert restored.returncode == 0, restored.stderr


async def test_downgrade0120ThenUpgrade_head_dropsAndRebuildsIndexes(
    engine: AsyncEngine, database_url: str
) -> None:
    try:
        result = _alembic(database_url, "downgrade", "0119")
        assert result.returncode == 0, result.stderr
        await engine.dispose()

        assert await _version(engine) == "0119"
        assert await _valid_indexes(engine) == set()
        assert "owner_party_id" in (await _read_schema(engine))["scene_columns"]
    finally:
        restored = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
    assert restored.returncode == 0, restored.stderr
    assert await _valid_indexes(engine) == set(_SCENE_INDEXES)


async def test_upgrade0120_existingValidIndex_keepsIt(
    engine: AsyncEngine, database_url: str
) -> None:
    try:
        result = _alembic(database_url, "downgrade", "0119")
        assert result.returncode == 0, result.stderr
        await engine.dispose()
        await _execute(
            engine,
            "CREATE INDEX ix_groups_scene_template_id ON groups (scene_template_id) "
            "WHERE scene_template_id IS NOT NULL",
        )
    finally:
        restored = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
    assert restored.returncode == 0, restored.stderr
    assert await _valid_indexes(engine) == set(_SCENE_INDEXES)


async def test_upgrade0120_invalidIndex_dropsAndRebuildsIt(
    engine: AsyncEngine, database_url: str
) -> None:
    async with engine.connect() as conn:
        superuser = (
            await conn.execute(text("SELECT rolsuper FROM pg_roles WHERE rolname = current_user"))
        ).scalar_one()
    await engine.dispose()
    if not superuser:
        pytest.skip("marking an index INVALID needs a superuser")
    try:
        result = _alembic(database_url, "downgrade", "0119")
        assert result.returncode == 0, result.stderr
        await engine.dispose()
        await _execute(
            engine,
            "CREATE INDEX ix_groups_scene_template_id ON groups (scene_template_id) "
            "WHERE scene_template_id IS NOT NULL",
        )
        # What an interrupted CREATE INDEX CONCURRENTLY leaves behind.
        await _execute(
            engine,
            "UPDATE pg_index SET indisvalid = false "
            "WHERE indexrelid = 'ix_groups_scene_template_id'::regclass",
        )
        assert await _valid_indexes(engine) == set()
    finally:
        restored = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
    assert restored.returncode == 0, restored.stderr
    assert await _valid_indexes(engine) == set(_SCENE_INDEXES)


async def test_deleteTemplate_referencedByGroupAndTerm_nullsReferences(
    engine: AsyncEngine,
) -> None:
    party_id = await _insert_party(engine)
    scene_id = await _insert_scene(engine, party_id)
    group_id, term_id = uuid.uuid4(), uuid.uuid4()
    async with engine.connect() as conn:
        transaction = await conn.begin()
        try:
            await conn.execute(
                text(
                    "INSERT INTO groups (id, party_id, name, visibility, scene_template_id, "
                    "created_at, updated_at) "
                    "VALUES (:group, :party, 'm0119', 'PUBLIC', :scene, now(), now())"
                ),
                {"group": group_id, "party": party_id, "scene": scene_id},
            )
            await conn.execute(
                text(
                    "INSERT INTO terms (id, circle_group_id, occurs_on, scene_template_id, "
                    "created_at, updated_at) "
                    "VALUES (:term, :group, now(), :scene, now(), now())"
                ),
                {"term": term_id, "group": group_id, "scene": scene_id},
            )
            await conn.execute(
                text("DELETE FROM scene_templates WHERE id = :scene"), {"scene": scene_id}
            )
            group_scene = (
                await conn.execute(
                    text("SELECT scene_template_id FROM groups WHERE id = :id"), {"id": group_id}
                )
            ).scalar_one()
            term_scene = (
                await conn.execute(
                    text("SELECT scene_template_id FROM terms WHERE id = :id"), {"id": term_id}
                )
            ).scalar_one()
        finally:
            await transaction.rollback()
    await engine.dispose()
    await _execute(engine, "DELETE FROM scene_templates WHERE id = :id", {"id": scene_id})
    await _execute(engine, "DELETE FROM parties WHERE id = :id", {"id": party_id})

    assert group_scene is None
    assert term_scene is None


async def test_blockedCheck_systemTemplate_rejected(engine: AsyncEngine) -> None:
    async with engine.connect() as conn:
        with pytest.raises(IntegrityError, match="ck_scene_templates_blocked_user_scene"):
            await conn.execute(
                text(
                    "INSERT INTO scene_templates (id, name, category, layout, blocked_at, "
                    "created_at, updated_at) "
                    "VALUES (gen_random_uuid(), 'm0119', 'BASIC', '{}'::jsonb, now(), "
                    "now(), now())"
                )
            )
        await conn.rollback()
    await engine.dispose()


@pytest.mark.parametrize("value", [101, -1])
async def test_maxUserScenesCheck_outOfRange_rejected(engine: AsyncEngine, value: int) -> None:
    async with engine.connect() as conn:
        assert (
            await conn.execute(text("SELECT max_user_scenes FROM app_settings"))
        ).scalar_one() == 20
        with pytest.raises(IntegrityError, match="ck_app_settings_max_user_scenes_range"):
            await conn.execute(
                text("UPDATE app_settings SET max_user_scenes = :value"), {"value": value}
            )
        await conn.rollback()
    await engine.dispose()
