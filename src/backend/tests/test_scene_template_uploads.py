"""Scene template background and avatar uploads: two public renditions under
a fresh prefix, the old files deleted through the outbox, the avatar rule
(uploaded avatar → background with its fit), storage off 409, oversize 400."""

from __future__ import annotations

import io
from typing import Any

from httpx import AsyncClient, Response
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.outbox.models import OutboxEntry
from app.storage.images import MAX_UPLOAD_BYTES, TOO_LARGE_MESSAGE
from app.storage.outbox_listener import OBJECTS_DELETE
from tests.fake_storage import FakeStorage
from tests.test_category_tree import _admin
from tests.test_scene_templates_api import _create, _put

CDN = "https://cdn.test/"


def _png(seed: int) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (20, 20), (seed * 40 % 256, 30, 90)).save(buffer, "PNG")
    return buffer.getvalue()


async def _upload(
    client: AsyncClient, headers: dict[str, str], template_id: str, slot: str, data: bytes
) -> Response:
    return await client.post(
        f"/api/admin/scene-templates/{template_id}/{slot}",
        files={"file": ("s.png", data, "image/png")},
        headers=headers,
    )


async def _staged_keys(db_session: AsyncSession) -> list[list[str]]:
    rows = await db_session.execute(
        select(OutboxEntry.payload).where(OutboxEntry.event_type == OBJECTS_DELETE)
    )
    return [payload["keys"] for payload in rows.scalars().all()]


def _prefix(url: str) -> str:
    return url.removeprefix(CDN).rsplit("/", 1)[0]


async def test_uploadBackground_replace_putsRenditionsStagesOldKeysResetsFit(
    client: AsyncClient, db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    headers = await _admin(client, db_session, "scenes-bg@example.com")
    template = await _create(client, headers, "Boisko", "SPORT")
    first = await _upload(client, headers, template["id"], "background", _png(1))
    fitted = await _put(client, headers, first.json(), background_fit={"zoom": 1.5, "x": 0, "y": 0})
    assert fitted.status_code == 200, fitted.text

    second = await _upload(client, headers, template["id"], "background", _png(2))

    assert (first.status_code, second.status_code) == (200, 200), second.text
    body: dict[str, Any] = second.json()
    old_prefix = _prefix(first.json()["background"]["url"])
    new_prefix = _prefix(body["background"]["url"])
    assert new_prefix.startswith(f"scenes/{template['id']}/background/")
    assert new_prefix != old_prefix
    assert body["background"] == {
        "url": f"{CDN}{new_prefix}/w1600.webp",
        "thumb_url": f"{CDN}{new_prefix}/w400.webp",
    }
    assert body["background_fit"] is None
    assert body["updated_at"] != fitted.json()["updated_at"]
    assert body["avatar"] == {**body["background"], "fit": None}
    stored = {k for k in fake_storage.objects if k.startswith(f"scenes/{template['id']}/")}
    assert stored == {f"{new_prefix}/w1600.webp", f"{new_prefix}/w400.webp"} | {
        f"{old_prefix}/w1600.webp",
        f"{old_prefix}/w400.webp",
    }
    assert all(fake_storage.objects[k].public for k in stored)
    assert await _staged_keys(db_session) == [
        [f"{old_prefix}/w1600.webp", f"{old_prefix}/w400.webp"]
    ]


async def test_uploadAvatar_winsOverBackground_deleteFallsBackToBackgroundWithFit(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "scenes-avatar@example.com")
    template = await _create(client, headers, "Klasa", "KIDS")
    background = await _upload(client, headers, template["id"], "background", _png(3))
    fit = {"zoom": 2.0, "x": -0.5, "y": 0.5}
    fitted = await _put(client, headers, background.json(), background_fit=fit)

    avatar = await _upload(client, headers, template["id"], "avatar", _png(4))
    cleared = await client.delete(
        f"/api/admin/scene-templates/{template['id']}/avatar", headers=headers
    )
    again = await client.delete(
        f"/api/admin/scene-templates/{template['id']}/avatar", headers=headers
    )

    assert avatar.status_code == 200, avatar.text
    avatar_prefix = _prefix(avatar.json()["avatar"]["url"])
    assert avatar_prefix.startswith(f"scenes/{template['id']}/avatar/")
    assert avatar.json()["avatar"]["fit"] is None
    assert avatar.json()["avatar_uploaded"] is True
    assert avatar.json()["updated_at"] != fitted.json()["updated_at"]
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["avatar_uploaded"] is False
    assert cleared.json()["avatar"] == {**fitted.json()["background"], "fit": fit}
    assert cleared.json()["updated_at"] != avatar.json()["updated_at"]
    assert again.status_code == 200
    assert again.json()["updated_at"] == cleared.json()["updated_at"]
    assert await _staged_keys(db_session) == [
        [f"{avatar_prefix}/w1600.webp", f"{avatar_prefix}/w400.webp"]
    ]


async def test_upload_storageOff409_oversize400(
    client: AsyncClient, db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    from app.main import app
    from app.storage.service import get_storage

    headers = await _admin(client, db_session, "scenes-upload-errors@example.com")
    template = await _create(client, headers, "Plac", "NEIGHBOURS")

    too_large = await _upload(
        client, headers, template["id"], "background", b"\0" * (MAX_UPLOAD_BYTES + 1)
    )
    app.dependency_overrides[get_storage] = lambda: None
    disabled = await _upload(client, headers, template["id"], "avatar", _png(5))

    assert too_large.status_code == 400
    assert too_large.json()["message"] == TOO_LARGE_MESSAGE
    assert disabled.status_code == 409
    assert disabled.json()["message"] == "Dodawanie zdjęć jest chwilowo niedostępne"
    assert not any(k.startswith("scenes/") for k in fake_storage.objects)
