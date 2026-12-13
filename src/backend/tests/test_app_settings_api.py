"""App settings API (spec Req 19-20, scenes R2): the ADMIN read and
compare-on-write of the single `app_settings` row with Polish 400s and the
stale 409, the published default scene, and the system meeting avatar. The
per-account limits moved to `/api/admin/plans` (`test_admin_plans_api.py`)."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy.ext.asyncio import AsyncSession

from tests.fake_storage import FakeStorage
from tests.test_category_tree import _admin, _register
from tests.test_scene_template_uploads import CDN, _png, _prefix, _staged_keys
from tests.test_scene_templates_api import _create, _put, _user_scene

SETTINGS_KEYS = {
    "default_scene_template_id",
    "meeting_avatar",
    "message_archive_days",
    "updated_at",
}

STALE_MESSAGE = "Ustawienia zostały zmienione w międzyczasie. Odśwież stronę."
UNPUBLISHED_MESSAGE = "Domyślna scena musi być opublikowanym szablonem."
ARCHIVE_DAYS_MESSAGE = "Liczba dni do archiwizacji musi być od 7 do 365."
AVATAR = "/api/admin/settings/meeting-avatar"
PUBLIC_AVATAR = "/api/public/settings/meeting-avatar"


async def _settings(client: AsyncClient, headers: dict[str, str]) -> dict[str, Any]:
    response = await client.get("/api/admin/settings", headers=headers)
    assert response.status_code == 200, response.text
    return dict(response.json())


def _body(settings: dict[str, Any], **change: Any) -> dict[str, Any]:
    """The PUT body: the writable fields plus the compare token."""
    keys = ("default_scene_template_id", "message_archive_days", "updated_at")
    return {**{key: settings[key] for key in keys}, **change}


async def _published(client: AsyncClient, headers: dict[str, str], name: str) -> dict[str, Any]:
    template = await _create(client, headers, name)
    published = await _put(client, headers, template, is_published=True)
    assert published.status_code == 200, published.text
    return dict(published.json())


async def _upload_avatar(client: AsyncClient, headers: dict[str, str], seed: int) -> Response:
    return await client.post(
        AVATAR, files={"file": ("a.png", _png(seed), "image/png")}, headers=headers
    )


async def test_getSettings_admin_returnsExactKeys(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "app-settings-keys@example.com")

    settings = await _settings(client, headers)

    assert set(settings) == SETTINGS_KEYS
    assert settings["default_scene_template_id"] is None
    assert settings["meeting_avatar"] is None
    assert settings["message_archive_days"] == 90


async def test_getSettings_nonAdmin_forbidden(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    admin = await _admin(client, db_session, "app-settings-admin@example.com")
    settings = await _settings(client, admin)
    headers = await _register(client, "app-settings-user@example.com")

    read = await client.get("/api/admin/settings", headers=headers)
    write = await client.put("/api/admin/settings", json=_body(settings), headers=headers)

    assert read.status_code == 403
    assert write.status_code == 403


@pytest.mark.parametrize(
    ("change", "drop"),
    [
        ({"extra": 1}, None),
        ({"max_featured_items": 3}, None),
        ({}, "default_scene_template_id"),
        ({"default_scene_template_id": "not-a-uuid"}, None),
        ({}, "updated_at"),
        ({}, "message_archive_days"),
        ({"message_archive_days": "30"}, None),
    ],
    ids=[
        "extraField",
        "movedLimit",
        "missingDefault",
        "badDefault",
        "missingToken",
        "missingArchiveDays",
        "stringArchiveDays",
    ],
)
async def test_putSettings_malformedBody_badRequest(
    client: AsyncClient, db_session: AsyncSession, change: dict[str, Any], drop: str | None
) -> None:
    headers = await _admin(client, db_session, "app-settings-shape@example.com")
    settings = await _settings(client, headers)
    body = {key: value for key, value in _body(settings, **change).items() if key != drop}

    response = await client.put("/api/admin/settings", json=body, headers=headers)

    assert response.status_code == 400, response.text
    assert await _settings(client, headers) == settings


async def test_putSettings_staleUpdatedAt_conflict(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "app-settings-stale@example.com")
    template = await _published(client, headers, "Ogród")
    settings = await _settings(client, headers)
    first = await client.put(
        "/api/admin/settings",
        json=_body(settings, default_scene_template_id=template["id"]),
        headers=headers,
    )
    assert first.status_code == 200, first.text

    stale = await client.put(
        "/api/admin/settings", json=_body(settings, default_scene_template_id=None), headers=headers
    )

    assert stale.status_code == 409
    assert stale.json()["message"] == STALE_MESSAGE
    assert (await _settings(client, headers))["default_scene_template_id"] == template["id"]


@pytest.mark.parametrize("days", [6, 366])
async def test_putSettings_archiveDaysOutOfRange_badRequestPolish(
    client: AsyncClient, db_session: AsyncSession, days: int
) -> None:
    headers = await _admin(client, db_session, f"app-settings-archive-{days}@example.com")
    settings = await _settings(client, headers)

    response = await client.put(
        "/api/admin/settings", json=_body(settings, message_archive_days=days), headers=headers
    )

    assert response.status_code == 400, response.text
    assert response.json()["message"] == ARCHIVE_DAYS_MESSAGE
    assert await _settings(client, headers) == settings


async def test_putSettings_archiveDaysInRange_persisted(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "app-settings-archive-ok@example.com")
    settings = await _settings(client, headers)

    response = await client.put(
        "/api/admin/settings", json=_body(settings, message_archive_days=30), headers=headers
    )

    assert response.status_code == 200, response.text
    assert set(response.json()) == SETTINGS_KEYS
    assert response.json()["message_archive_days"] == 30
    assert await _settings(client, headers) == response.json()


async def test_putSettings_staleWithOutOfRangeArchiveDays_conflictBeforeCheck(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "app-settings-archive-stale@example.com")
    settings = await _settings(client, headers)
    newer = await client.put(
        "/api/admin/settings", json=_body(settings, message_archive_days=60), headers=headers
    )
    assert newer.status_code == 200, newer.text

    stale = await client.put(
        "/api/admin/settings", json=_body(settings, message_archive_days=6), headers=headers
    )

    assert stale.status_code == 409, stale.text
    assert stale.json()["message"] == STALE_MESSAGE
    assert (await _settings(client, headers))["message_archive_days"] == 60


async def test_putSettings_draftOrUnknownDefault_badRequestPolish(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "app-settings-draft@example.com")
    draft = await _create(client, headers, "Szkic")
    settings = await _settings(client, headers)

    responses = [
        await client.put(
            "/api/admin/settings",
            json=_body(settings, default_scene_template_id=template_id),
            headers=headers,
        )
        for template_id in (draft["id"], str(uuid.uuid4()))
    ]

    assert [response.status_code for response in responses] == [400, 400]
    assert [response.json()["message"] for response in responses] == [UNPUBLISHED_MESSAGE] * 2
    assert await _settings(client, headers) == settings


async def test_putSettings_userSceneAsDefault_badRequest(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "app-settings-user-scene@example.com")
    user_scene_id = await _user_scene(client, db_session, "app-settings-scene-owner@example.com")
    settings = await _settings(client, headers)

    response = await client.put(
        "/api/admin/settings",
        json=_body(settings, default_scene_template_id=user_scene_id),
        headers=headers,
    )

    assert response.status_code == 400
    assert response.json()["message"] == UNPUBLISHED_MESSAGE
    assert await _settings(client, headers) == settings


async def test_putSettings_staleWithSinceUnpublishedDefault_conflictBeforeCheck(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "app-settings-stale-scene@example.com")
    template = await _published(client, headers, "Park")
    other = await _published(client, headers, "Plac")
    settings = await _settings(client, headers)
    newer = await client.put(
        "/api/admin/settings",
        json=_body(settings, default_scene_template_id=other["id"]),
        headers=headers,
    )
    assert newer.status_code == 200, newer.text
    unpublished = await _put(client, headers, template, is_published=False)
    assert unpublished.status_code == 200, unpublished.text

    stale = await client.put(
        "/api/admin/settings",
        json=_body(settings, default_scene_template_id=template["id"]),
        headers=headers,
    )

    assert stale.status_code == 409, stale.text
    assert stale.json()["message"] == STALE_MESSAGE


async def test_putSettings_publishedDefaultThenNull_setsAndClears(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "app-settings-default@example.com")
    template = await _published(client, headers, "Sala")
    settings = await _settings(client, headers)

    chosen = await client.put(
        "/api/admin/settings",
        json=_body(settings, default_scene_template_id=template["id"]),
        headers=headers,
    )
    assert chosen.status_code == 200, chosen.text
    cleared = await client.put(
        "/api/admin/settings",
        json=_body(chosen.json(), default_scene_template_id=None),
        headers=headers,
    )

    assert set(chosen.json()) == SETTINGS_KEYS
    assert chosen.json()["default_scene_template_id"] == template["id"]
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["default_scene_template_id"] is None
    assert await _settings(client, headers) == cleared.json()


async def test_meetingAvatar_uploadReplaceDelete_returnsSettingsStagesOldKeys(
    client: AsyncClient, db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    headers = await _admin(client, db_session, "app-settings-avatar@example.com")
    settings = await _settings(client, headers)

    first = await _upload_avatar(client, headers, 1)
    second = await _upload_avatar(client, headers, 2)
    cleared = await client.delete(AVATAR, headers=headers)
    again = await client.delete(AVATAR, headers=headers)

    assert [r.status_code for r in (first, second, cleared, again)] == [200] * 4, second.text
    first_prefix = _prefix(first.json()["meeting_avatar"]["url"])
    second_prefix = _prefix(second.json()["meeting_avatar"]["url"])
    assert first_prefix.startswith("settings/meeting-avatar/")
    assert second_prefix.startswith("settings/meeting-avatar/")
    assert second_prefix != first_prefix
    assert set(second.json()) == SETTINGS_KEYS
    assert second.json()["meeting_avatar"] == {
        "url": f"{CDN}{second_prefix}/w1600.webp",
        "thumb_url": f"{CDN}{second_prefix}/w400.webp",
    }
    assert fake_storage.objects[f"{second_prefix}/w400.webp"].public
    stamps = [settings["updated_at"], *(r.json()["updated_at"] for r in (first, second, cleared))]
    assert len(set(stamps)) == 4
    assert cleared.json()["meeting_avatar"] is None
    assert again.json() == cleared.json()
    assert await _staged_keys(db_session) == [
        [f"{first_prefix}/w1600.webp", f"{first_prefix}/w400.webp"],
        [f"{second_prefix}/w1600.webp", f"{second_prefix}/w400.webp"],
    ]


async def test_publicMeetingAvatar_urlsOrNull_storageOffNull(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    from app.main import app
    from app.storage.service import get_storage

    headers = await _admin(client, db_session, "app-settings-public-avatar@example.com")
    empty = await client.get(PUBLIC_AVATAR)
    uploaded = await _upload_avatar(client, headers, 3)

    shown = await client.get(PUBLIC_AVATAR)
    app.dependency_overrides[get_storage] = lambda: None
    storage_off = await client.get(PUBLIC_AVATAR)

    assert (empty.status_code, empty.json()) == (200, None)
    assert uploaded.status_code == 200, uploaded.text
    assert shown.status_code == 200
    assert shown.json() == uploaded.json()["meeting_avatar"]
    assert set(shown.json()) == {"url", "thumb_url"}
    assert (storage_off.status_code, storage_off.json()) == (200, None)


async def test_meetingAvatar_nonAdmin_forbidden(
    client: AsyncClient, db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    headers = await _register(client, "app-settings-avatar-user@example.com")

    upload = await _upload_avatar(client, headers, 4)
    delete = await client.delete(AVATAR, headers=headers)

    assert (upload.status_code, delete.status_code) == (403, 403)
    assert not any(key.startswith("settings/") for key in fake_storage.objects)
