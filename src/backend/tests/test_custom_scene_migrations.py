"""Migrations `0119_custom_scene_columns` and `0120_scene_media`: the custom
scene columns on `groups` and `terms`, and the scene targets on `media`. Each
test that moves the shared session database down always upgrades it back to
head and deletes the rows it committed, so later tests see the full schema."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.auth.models import User
from app.groups.models import Group, Term
from app.media.models import Media, MediaKind
from app.moderation.status import ModerationStatus
from app.party.models import Party, PartyType
from tests.test_personal_pickup_migration import _alembic
from tests.test_scene_migrations import _delete_staged, _execute, _staged_key_sets

CUSTOM_COLUMNS = {
    "custom_layout",
    "custom_background_fit",
    "custom_background_dim",
    "scene_updated_at",
}
SCENE_TARGET_COLUMNS = {"scene_group_id", "scene_term_id"}
SCENE_FKS = {
    "fk_media_scene_group_id_groups": "groups",
    "fk_media_scene_term_id_terms": "terms",
}
SCENE_INDEXES = {"ix_media_scene_group_id", "ix_media_scene_term_id"}
NEW_UNIQUE = "uq_media_owner_party_id_kind_scene_target_content_sha256"
OLD_UNIQUE = "uq_media_owner_party_id_kind_content_sha256"


def _schema(sync_conn: Connection) -> dict[str, Any]:
    inspector = inspect(sync_conn)

    def columns(table: str) -> dict[str, Any]:
        return {col["name"]: col for col in inspector.get_columns(table)}

    return {
        "group_columns": columns("groups"),
        "term_columns": columns("terms"),
        "media_columns": columns("media"),
        "checks": {
            ck["name"]
            for table in ("groups", "terms", "media")
            for ck in inspector.get_check_constraints(table)
        },
        "media_fks": {fk["name"]: fk for fk in inspector.get_foreign_keys("media")},
        "media_uniques": {uq["name"]: uq for uq in inspector.get_unique_constraints("media")},
        "media_indexes": {ix["name"] for ix in inspector.get_indexes("media")},
    }


async def _read_schema(engine: AsyncEngine) -> dict[str, Any]:
    async with engine.connect() as conn:
        schema: dict[str, Any] = await conn.run_sync(_schema)
    await engine.dispose()
    return schema


async def _scene_owner(db: AsyncSession) -> tuple[Party, User, Group, Term]:
    party = Party(party_type=PartyType.ORGANIZATION)
    user = User(username=f"scene-mig-{uuid.uuid4().hex[:8]}", password_hash="x")
    db.add_all([party, user])
    await db.flush()
    group = Group(party_id=party.id, name="Scena")
    db.add(group)
    await db.flush()
    term = Term(circle_group_id=group.id, occurs_on=datetime(2030, 1, 1, 10, 0))
    db.add(term)
    await db.flush()
    return party, user, group, term


def _media(
    party: Party,
    user: User,
    kind: MediaKind,
    status: ModerationStatus = ModerationStatus.APPROVED,
    *,
    group: Group | None = None,
    term: Term | None = None,
    sha: str | None = None,
) -> Media:
    return Media(
        owner_party_id=party.id,
        kind=kind,
        storage_key=f"media/{party.id}/{uuid.uuid4()}",
        size_bytes=1000,
        content_sha256=sha or uuid.uuid4().hex * 2,
        status=status,
        uploaded_by_user_id=user.id,
        scene_group_id=group.id if group else None,
        scene_term_id=term.id if term else None,
    )


async def test_downgradeTo0118ThenUpgradeHead_customColumns_restoredWithDimCheck(
    engine: AsyncEngine, database_url: str
) -> None:
    try:
        result = _alembic(database_url, "downgrade", "0118")
        assert result.returncode == 0, result.stderr
        await engine.dispose()
        below = await _read_schema(engine)

        assert not CUSTOM_COLUMNS & set(below["group_columns"])
        assert not CUSTOM_COLUMNS & set(below["term_columns"])
        assert "ck_groups_custom_background_dim_range" not in below["checks"]
        assert "ck_terms_custom_background_dim_range" not in below["checks"]
    finally:
        restored = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
    assert restored.returncode == 0, restored.stderr

    schema = await _read_schema(engine)
    for table in ("group_columns", "term_columns"):
        columns = schema[table]
        assert set(columns) >= CUSTOM_COLUMNS
        assert all(columns[name]["nullable"] is True for name in CUSTOM_COLUMNS)
        assert str(columns["custom_layout"]["type"]) == "JSONB"
        assert str(columns["custom_background_fit"]["type"]) == "JSONB"
        assert str(columns["custom_background_dim"]["type"]) == "SMALLINT"
        assert str(columns["scene_updated_at"]["type"]) == "TIMESTAMP"
    assert {
        "ck_groups_custom_background_dim_range",
        "ck_terms_custom_background_dim_range",
    } <= schema["checks"]


@pytest.mark.parametrize("dim", [61, -1])
async def test_customBackgroundDim_outOfRange_rejected(db_session: AsyncSession, dim: int) -> None:
    _, _, group, term = await _scene_owner(db_session)
    for table, row_id, check in (
        ("groups", group.id, "ck_groups_custom_background_dim_range"),
        ("terms", term.id, "ck_terms_custom_background_dim_range"),
    ):
        await db_session.execute(
            text(f"UPDATE {table} SET custom_background_dim = 60 WHERE id = :id"), {"id": row_id}
        )
        with pytest.raises(IntegrityError, match=check):
            async with db_session.begin_nested():
                await db_session.execute(
                    text(f"UPDATE {table} SET custom_background_dim = :dim WHERE id = :id"),
                    {"dim": dim, "id": row_id},
                )


async def test_downgradeTo0119ThenUpgradeHead_sceneMedia_stagedDeletedAndRestored(
    engine: AsyncEngine, database_url: str
) -> None:
    tag = uuid.uuid4().hex[:12]
    party_id, user_id = uuid.uuid4(), uuid.uuid4()
    group_id, term_id = uuid.uuid4(), uuid.uuid4()
    group_key, term_key, profile_key = (
        f"media/m0120-{tag}/{name}" for name in ("group", "term", "profile")
    )
    await _execute(
        engine,
        "INSERT INTO parties (id, party_type, active, created_at, updated_at) "
        "VALUES (:party, 'ORGANIZATION', true, now(), now())",
        {"party": party_id},
    )
    await _execute(
        engine,
        "INSERT INTO users (id, username, password_hash, created_at, updated_at) "
        "VALUES (:user, :name, 'x', now(), now())",
        {"user": user_id, "name": f"m0120-{tag}"},
    )
    await _execute(
        engine,
        "INSERT INTO groups (id, party_id, name, visibility, created_at, updated_at) "
        "VALUES (:group, :party, 'm0120', 'PUBLIC', now(), now())",
        {"group": group_id, "party": party_id},
    )
    await _execute(
        engine,
        "INSERT INTO terms (id, circle_group_id, occurs_on, created_at, updated_at) "
        "VALUES (:term, :group, now(), now(), now())",
        {"term": term_id, "group": group_id},
    )
    insert_media = (
        "INSERT INTO media (owner_party_id, kind, storage_key, size_bytes, content_sha256, "
        "status, uploaded_by_user_id, scene_group_id, scene_term_id, created_at, updated_at) "
        "VALUES (:party, :kind, :key, 1, :sha, 'APPROVED', :user, :group, :term, "
        "now(), now())"
    )
    for kind, key, group, term in (
        ("SCENE_BACKGROUND", group_key, group_id, None),
        ("SCENE_AVATAR", term_key, None, term_id),
        ("LOGO", profile_key, None, None),
    ):
        await _execute(
            engine,
            insert_media,
            {
                "party": party_id,
                "user": user_id,
                "kind": kind,
                "key": key,
                "sha": uuid.uuid4().hex * 2,
                "group": group,
                "term": term,
            },
        )
    try:
        result = _alembic(database_url, "downgrade", "0119")
        assert result.returncode == 0, result.stderr
        await engine.dispose()
        below = await _read_schema(engine)
        async with engine.connect() as conn:
            remaining = set(
                (
                    await conn.execute(
                        text("SELECT storage_key FROM media WHERE owner_party_id = :party"),
                        {"party": party_id},
                    )
                ).scalars()
            )
        await engine.dispose()

        assert await _staged_key_sets(engine, f"m0120-{tag}") == [
            [f"{group_key}/w1600.webp", f"{group_key}/w400.webp"],
            [f"{term_key}/w1600.webp", f"{term_key}/w400.webp"],
        ]
        assert remaining == {profile_key}
        assert not SCENE_TARGET_COLUMNS & set(below["media_columns"])
        assert below["media_columns"]["kind"]["type"].length == 10
        assert not set(SCENE_FKS) & set(below["media_fks"])
        assert not SCENE_INDEXES & below["media_indexes"]
        assert "ck_media_scene_target" not in below["checks"]
        assert OLD_UNIQUE in below["media_uniques"]
        assert NEW_UNIQUE not in below["media_uniques"]
    finally:
        restored = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
        await _delete_staged(engine, f"m0120-{tag}")
        await _execute(engine, "DELETE FROM media WHERE owner_party_id = :p", {"p": party_id})
        await _execute(engine, "DELETE FROM terms WHERE id = :t", {"t": term_id})
        await _execute(engine, "DELETE FROM groups WHERE id = :g", {"g": group_id})
        await _execute(engine, "DELETE FROM users WHERE id = :u", {"u": user_id})
        await _execute(engine, "DELETE FROM parties WHERE id = :p", {"p": party_id})
    assert restored.returncode == 0, restored.stderr

    schema = await _read_schema(engine)
    assert schema["media_columns"]["kind"]["type"].length == 20
    for name in SCENE_TARGET_COLUMNS:
        assert schema["media_columns"][name]["nullable"] is True
    for name, referred in SCENE_FKS.items():
        fk = schema["media_fks"][name]
        assert fk["referred_table"] == referred
        assert fk["options"].get("ondelete") == "RESTRICT"
    assert schema["media_indexes"] >= SCENE_INDEXES
    assert "ck_media_scene_target" in schema["checks"]
    assert OLD_UNIQUE not in schema["media_uniques"]
    assert NEW_UNIQUE in schema["media_uniques"]


@pytest.mark.parametrize(
    ("kind", "targets"),
    [
        (MediaKind.SCENE_BACKGROUND, ()),
        (MediaKind.SCENE_AVATAR, ("group", "term")),
        (MediaKind.AVATAR, ("group",)),
        (MediaKind.GALLERY, ("term",)),
    ],
)
async def test_sceneTargetCheck_wrongTargetCount_rejected(
    db_session: AsyncSession, kind: MediaKind, targets: tuple[str, ...]
) -> None:
    party, user, group, term = await _scene_owner(db_session)
    db_session.add(
        _media(
            party,
            user,
            kind,
            group=group if "group" in targets else None,
            term=term if "term" in targets else None,
        )
    )

    with pytest.raises(IntegrityError, match="ck_media_scene_target"):
        await db_session.flush()


async def test_nullsNotDistinctKeys_profileSlotStillSingle_sceneTargetsSeparate(
    db_session: AsyncSession,
) -> None:
    party, user, group, term = await _scene_owner(db_session)
    sha = uuid.uuid4().hex * 2
    db_session.add_all(
        [
            _media(party, user, MediaKind.AVATAR, ModerationStatus.PENDING),
            _media(party, user, MediaKind.SCENE_BACKGROUND, ModerationStatus.PENDING, group=group),
            _media(party, user, MediaKind.SCENE_BACKGROUND, ModerationStatus.PENDING, term=term),
            _media(party, user, MediaKind.SCENE_AVATAR, group=group, sha=sha),
            _media(party, user, MediaKind.SCENE_AVATAR, term=term, sha=sha),
            _media(party, user, MediaKind.LOGO, sha=sha),
        ]
    )
    await db_session.flush()

    for duplicate, constraint in (
        (
            _media(party, user, MediaKind.AVATAR, ModerationStatus.NEEDS_REVIEW),
            "uq_media_one_pending_per_slot",
        ),
        (
            _media(party, user, MediaKind.SCENE_BACKGROUND, ModerationStatus.PENDING, group=group),
            "uq_media_one_pending_per_slot",
        ),
        (_media(party, user, MediaKind.LOGO, sha=sha), NEW_UNIQUE),
        (_media(party, user, MediaKind.SCENE_AVATAR, term=term, sha=sha), NEW_UNIQUE),
    ):
        with pytest.raises(IntegrityError, match=constraint):
            async with db_session.begin_nested():
                db_session.add(duplicate)
                await db_session.flush()
