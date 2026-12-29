"""`PATCH …/media/{media_id}/frame`: the owner sets which part of the cover the
banners show, without touching the file or its moderation; and migration
`0129_media_frame`."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import inspect, select
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.config import settings
from app.media.models import Media
from tests.fake_storage import FakeStorage
from tests.test_inventory_location_migration import _alembic
from tests.test_media_organization import (
    _auth,
    _create_organization,
    _image,
    _register_organizer,
    _uploaded,
)

FRAME = {"x": 20, "y": 0, "zoom": 140}
COLUMNS = {"frame_x", "frame_y", "frame_zoom"}


def _path(organization: dict[str, Any], media_id: str) -> str:
    return f"/api/organizations/{organization['id']}/media/{media_id}/frame"


async def test_setFrame_approvedCover_returns204_publicPageAndOwnerShowIt(
    client: AsyncClient, fake_storage: FakeStorage, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "moderation_image_enabled", False)
    token, organization = await _create_organization(client, "fr.ok@example.com", "Frame A")
    cover = await _uploaded(client, token, organization["id"], "COVER", _image(1))
    public_url = f"/api/public/organizations/{organization['slug']}"
    before = (await client.get(public_url)).json()["cover"]

    saved = await client.patch(_path(organization, cover["id"]), json=FRAME, headers=_auth(token))

    assert saved.status_code == 204, saved.text
    after = (await client.get(public_url)).json()["cover"]
    assert before == {"url": cover["url"], "thumb_url": cover["thumb_url"], "frame": None}
    assert after == {**before, "frame": FRAME}
    mine = await client.get("/api/organizations/mine", headers=_auth(token))
    assert [row["frame"] for row in mine.json()["media"]] == [FRAME]


async def test_setFrame_pendingCover_keepsStatusAndVersion(
    client: AsyncClient,
    db_session: AsyncSession,
    fake_storage: FakeStorage,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "moderation_image_enabled", True)
    token, organization = await _create_organization(client, "fr.pend@example.com", "Frame B")
    cover = await _uploaded(client, token, organization["id"], "COVER", _image(1))
    version = select(Media.status, Media.updated_at).where(Media.id == uuid.UUID(cover["id"]))
    before = (await db_session.execute(version)).one()

    saved = await client.patch(_path(organization, cover["id"]), json=FRAME, headers=_auth(token))

    assert saved.status_code == 204, saved.text
    assert (await db_session.execute(version)).one() == before


async def test_setFrame_invalidValues_return400(
    client: AsyncClient, fake_storage: FakeStorage
) -> None:
    token, organization = await _create_organization(client, "fr.bad@example.com", "Frame C")
    cover = await _uploaded(client, token, organization["id"], "COVER", _image(1))

    for bad in ({"x": -1}, {"y": 101}, {"zoom": 99}, {"zoom": 301}, {"x": 1.5}, {"y": None}):
        response = await client.patch(
            _path(organization, cover["id"]), json={**FRAME, **bad}, headers=_auth(token)
        )
        assert response.status_code == 400, bad


async def test_setFrame_logoOrForeignCover_404_foreignOrganization_403(
    client: AsyncClient, fake_storage: FakeStorage
) -> None:
    token, organization = await _create_organization(client, "fr.own@example.com", "Frame D")
    logo = await _uploaded(client, token, organization["id"], "LOGO", _image(1))
    other_token, other = await _create_organization(client, "fr.oth@example.com", "Frame E")
    foreign = await _uploaded(client, other_token, other["id"], "COVER", _image(2))
    stranger = await _register_organizer(client, "fr.str@example.com")

    on_logo = await client.patch(_path(organization, logo["id"]), json=FRAME, headers=_auth(token))
    on_foreign = await client.patch(
        _path(organization, foreign["id"]), json=FRAME, headers=_auth(token)
    )
    by_stranger = await client.patch(
        _path(other, foreign["id"]), json=FRAME, headers=_auth(stranger)
    )

    assert (on_logo.status_code, on_foreign.status_code, by_stranger.status_code) == (404, 404, 403)


async def test_check_partialFrame_rejected(
    client: AsyncClient, db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    token, organization = await _create_organization(client, "fr.chk@example.com", "Frame F")
    cover = await _uploaded(client, token, organization["id"], "COVER", _image(1))
    row = (
        await db_session.execute(select(Media).where(Media.id == uuid.UUID(cover["id"])))
    ).scalar_one()

    row.frame_x = 10
    with pytest.raises(IntegrityError, match="ck_media_frame"):
        await db_session.flush()


def _frame_schema(sync_conn: Connection) -> tuple[set[str], set[str | None]]:
    inspector = inspect(sync_conn)
    columns = {column["name"] for column in inspector.get_columns("media")}
    return columns & COLUMNS, {ck["name"] for ck in inspector.get_check_constraints("media")}


async def test_migration0129_downgradeUpgrade_roundTrip(
    engine: AsyncEngine, database_url: str
) -> None:
    await engine.dispose()
    try:
        downgraded = _alembic(database_url, "downgrade", "0128")
        assert downgraded.returncode == 0, downgraded.stderr
        async with engine.connect() as conn:
            columns, checks = await conn.run_sync(_frame_schema)
        assert columns == set()
        assert "ck_media_frame" not in checks
    finally:
        await engine.dispose()
        upgraded = _alembic(database_url, "upgrade", "head")
        await engine.dispose()
    assert upgraded.returncode == 0, upgraded.stderr
    async with engine.connect() as conn:
        columns, checks = await conn.run_sync(_frame_schema)
    assert columns == COLUMNS
    assert "ck_media_frame" in checks
