"""Migrations `0115_scene_templates`, `0116_group_term_scene_columns`,
`0117_drop_group_layout_mode`, `0118_app_settings_scene_columns` and
`0128_scene_categories`. Each test that moves the shared session database
down always upgrades it back to head and deletes the rows it committed, so
later tests see the full schema."""

from __future__ import annotations

import json
import uuid
from typing import Any

from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.test_personal_pickup_migration import _alembic

_GROUP_FK = "fk_groups_scene_template_id_scene_templates"
_TERM_FK = "fk_terms_scene_template_id_scene_templates"
_SETTINGS_FK = "fk_app_settings_default_scene_template_id_scene_templates"


def _schema(sync_conn: Connection) -> dict[str, Any]:
    inspector = inspect(sync_conn)
    tables = set(inspector.get_table_names())

    def columns(table: str) -> dict[str, Any]:
        return {col["name"]: col for col in inspector.get_columns(table)}

    def fks(table: str) -> dict[str, Any]:
        return {fk["name"]: fk for fk in inspector.get_foreign_keys(table)}

    return {
        "tables": tables,
        "scene_columns": columns("scene_templates") if "scene_templates" in tables else {},
        "group_columns": columns("groups"),
        "term_columns": columns("terms"),
        "settings_columns": columns("app_settings"),
        "fks": {**fks("groups"), **fks("terms"), **fks("app_settings")},
    }


async def _read_schema(engine: AsyncEngine) -> dict[str, Any]:
    async with engine.connect() as conn:
        schema: dict[str, Any] = await conn.run_sync(_schema)
    await engine.dispose()
    return schema


async def _execute(engine: AsyncEngine, sql: str, params: dict[str, Any] | None = None) -> None:
    async with engine.begin() as conn:
        await conn.execute(text(sql), params or {})
    await engine.dispose()


async def _staged_key_sets(engine: AsyncEngine, prefix: str) -> list[list[str]]:
    async with engine.connect() as conn:
        rows = (
            await conn.execute(
                text(
                    "SELECT payload FROM outbox_entries "
                    "WHERE event_type = 'storage.objects_delete' AND status = 'PENDING' "
                    "AND payload::text LIKE :pattern ORDER BY payload::text"
                ),
                {"pattern": f"%{prefix}%"},
            )
        ).all()
    await engine.dispose()
    return [
        sorted((row.payload if isinstance(row.payload, dict) else json.loads(row.payload))["keys"])
        for row in rows
    ]


async def _delete_staged(engine: AsyncEngine, prefix: str) -> None:
    await _execute(
        engine,
        "DELETE FROM outbox_entries WHERE payload::text LIKE :pattern",
        {"pattern": f"%{prefix}%"},
    )


async def test_downgradeTo0114ThenUpgradeHead_sceneSchema_restored(
    engine: AsyncEngine, database_url: str
) -> None:
    try:
        result = _alembic(database_url, "downgrade", "0114")
        assert result.returncode == 0, result.stderr
        await engine.dispose()
        below = await _read_schema(engine)

        assert "scene_templates" not in below["tables"]
        assert "scene_template_id" not in below["group_columns"]
        assert "scene_template_id" not in below["term_columns"]
        assert "layout_mode" in below["group_columns"]
        assert "default_scene_template_id" not in below["settings_columns"]
        assert "meeting_avatar_key" not in below["settings_columns"]
    finally:
        restored = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
    assert restored.returncode == 0, restored.stderr

    schema = await _read_schema(engine)
    assert set(schema["scene_columns"]) == {
        "id",
        "created_at",
        "updated_at",
        "name",
        "category",
        "organizer_role",
        "layout",
        "background_media_key",
        "background_fit",
        "avatar_media_key",
        "dark",
        "is_published",
        "sort_order",
        "owner_party_id",
        "blocked_at",
    }
    assert "layout_mode" not in schema["group_columns"]
    assert schema["group_columns"]["scene_template_id"]["nullable"] is True
    assert schema["term_columns"]["scene_template_id"]["nullable"] is True
    assert schema["settings_columns"]["default_scene_template_id"]["nullable"] is True
    assert schema["settings_columns"]["meeting_avatar_key"]["nullable"] is True
    for name, ondelete in (
        (_GROUP_FK, "SET NULL"),
        (_TERM_FK, "SET NULL"),
        (_SETTINGS_FK, "RESTRICT"),
    ):
        fk = schema["fks"][name]
        assert fk["referred_table"] == "scene_templates"
        assert fk["options"].get("ondelete") == ondelete


async def test_downgrade0117_existingGroup_getsCircleLayout(
    engine: AsyncEngine, database_url: str
) -> None:
    party_id, group_id = uuid.uuid4(), uuid.uuid4()
    await _execute(
        engine,
        "INSERT INTO parties (id, party_type, active, created_at, updated_at) "
        "VALUES (:party, 'ORGANIZATION', true, now(), now())",
        {"party": party_id},
    )
    await _execute(
        engine,
        "INSERT INTO groups (id, party_id, name, visibility, created_at, updated_at) "
        "VALUES (:group, :party, 'm0117', 'PUBLIC', now(), now())",
        {"group": group_id, "party": party_id},
    )
    try:
        result = _alembic(database_url, "downgrade", "0116")
        assert result.returncode == 0, result.stderr
        await engine.dispose()
        async with engine.connect() as conn:
            layout = (
                await conn.execute(
                    text("SELECT layout_mode FROM groups WHERE id = :group"), {"group": group_id}
                )
            ).scalar_one()
        await engine.dispose()
        assert layout == "CIRCLE"
    finally:
        restored = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
        await _execute(engine, "DELETE FROM groups WHERE id = :group", {"group": group_id})
        await _execute(engine, "DELETE FROM parties WHERE id = :party", {"party": party_id})
    assert restored.returncode == 0, restored.stderr


async def test_downgrade0115_templateMedia_stagesBothRenditionsPerPrefix(
    engine: AsyncEngine, database_url: str
) -> None:
    tag = f"scenes/m0115-{uuid.uuid4().hex[:12]}"
    background, avatar = f"{tag}/background/a", f"{tag}/avatar/b"
    await _execute(
        engine,
        "INSERT INTO scene_templates (id, name, category, layout, background_media_key, "
        "avatar_media_key, created_at, updated_at) VALUES "
        "(gen_random_uuid(), 'Las', 'HOME', '{}'::jsonb, :background, :avatar, now(), now()), "
        "(gen_random_uuid(), 'Pusta', 'HOME', '{}'::jsonb, NULL, NULL, now(), now())",
        {"background": background, "avatar": avatar},
    )
    try:
        result = _alembic(database_url, "downgrade", "0114")
        assert result.returncode == 0, result.stderr
        await engine.dispose()

        assert await _staged_key_sets(engine, tag) == [
            [f"{avatar}/w1600.webp", f"{avatar}/w400.webp"],
            [f"{background}/w1600.webp", f"{background}/w400.webp"],
        ]
    finally:
        restored = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
        await _delete_staged(engine, tag)
    assert restored.returncode == 0, restored.stderr


async def test_downgrade0118_meetingAvatar_stagesBothRenditions(
    engine: AsyncEngine, database_url: str
) -> None:
    key = f"settings/meeting-avatar/m0118-{uuid.uuid4().hex[:12]}"
    await _execute(engine, "UPDATE app_settings SET meeting_avatar_key = :key", {"key": key})
    try:
        result = _alembic(database_url, "downgrade", "0117")
        assert result.returncode == 0, result.stderr
        await engine.dispose()

        assert await _staged_key_sets(engine, key) == [[f"{key}/w1600.webp", f"{key}/w400.webp"]]
    finally:
        restored = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
        await _delete_staged(engine, key)
        await _execute(engine, "UPDATE app_settings SET meeting_avatar_key = NULL")
    assert restored.returncode == 0, restored.stderr


async def test_downgradeThenUpgrade0128_categories_remappedBothWays(
    engine: AsyncEngine, database_url: str
) -> None:
    tag = f"m0128-{uuid.uuid4().hex[:12]}"
    new_categories = [
        "MARKET",
        "KIDS",
        "WORKSHOP",
        "CULTURE",
        "GAMES",
        "HOME",
        "NEIGHBOURS",
        "SPORT",
        "HOLIDAYS",
    ]

    async def categories() -> dict[str, str]:
        async with engine.connect() as conn:
            rows = (
                await conn.execute(
                    text("SELECT name, category FROM scene_templates WHERE name LIKE :tag"),
                    {"tag": f"{tag}%"},
                )
            ).all()
        await engine.dispose()
        return {row.name.removeprefix(f"{tag}-"): row.category for row in rows}

    await _execute(
        engine,
        "INSERT INTO scene_templates (id, name, category, layout, created_at, updated_at) "
        "SELECT gen_random_uuid(), :tag || '-' || c, c, '{}'::jsonb, now(), now() "
        "FROM unnest(CAST(:categories AS text[])) AS c",
        {"tag": tag, "categories": new_categories},
    )
    try:
        downgraded = _alembic(database_url, "downgrade", "0127")
        assert downgraded.returncode == 0, downgraded.stderr
        assert await categories() == {
            "MARKET": "BASIC",
            "KIDS": "SCHOOL",
            "WORKSHOP": "BASIC",
            "CULTURE": "BASIC",
            "GAMES": "BASIC",
            "HOME": "BASIC",
            "NEIGHBOURS": "PUBLIC",
            "SPORT": "SPORT",
            "HOLIDAYS": "HOLIDAYS",
        }
        for name, old in (("HOME", "PARTY"), ("GAMES", "TRIP")):
            await _execute(
                engine,
                "UPDATE scene_templates SET category = :old WHERE name = :name",
                {"old": old, "name": f"{tag}-{name}"},
            )
    finally:
        restored = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
    try:
        assert restored.returncode == 0, restored.stderr
        assert await categories() == {
            "MARKET": "HOME",
            "KIDS": "KIDS",
            "WORKSHOP": "HOME",
            "CULTURE": "HOME",
            "GAMES": "NEIGHBOURS",
            "HOME": "HOME",
            "NEIGHBOURS": "NEIGHBOURS",
            "SPORT": "SPORT",
            "HOLIDAYS": "HOLIDAYS",
        }
    finally:
        await _execute(
            engine, "DELETE FROM scene_templates WHERE name LIKE :tag", {"tag": f"{tag}%"}
        )
