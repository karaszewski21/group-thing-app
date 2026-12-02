"""App settings API (spec Req 19-20, scenes R2): the ADMIN read and
compare-on-write of the single `app_settings` row with Polish 400s and the
stale 409, the published default scene, and the system meeting avatar."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from httpx import AsyncClient, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.scenes.service import limit_message
from tests.fake_storage import FakeStorage
from tests.test_category_tree import _admin, _register
from tests.test_group_scenes import auth, register
from tests.test_scene_template_uploads import CDN, _png, _prefix, _staged_keys
from tests.test_scene_templates_api import _create, _put, _user_scene
from tests.test_user_scenes_api import _create as _create_my_scene
from tests.test_user_scenes_api import _created as _created_my_scene

SETTINGS_KEYS = {
    "max_featured_items",
    "default_scene_template_id",
    "meeting_avatar",
    "max_user_scenes",
    "updated_at",
}

STALE_MESSAGE = "Ustawienia zostały zmienione w międzyczasie. Odśwież stronę."
UNPUBLISHED_MESSAGE = "Domyślna scena musi być opublikowanym szablonem."
AVATAR = "/api/admin/settings/meeting-avatar"
PUBLIC_AVATAR = "/api/public/settings/meeting-avatar"


async def _settings(client: AsyncClient, headers: dict[str, str]) -> dict[str, Any]:
    response = await client.get("/api/admin/settings", headers=headers)
    assert response.status_code == 200, response.text
    return dict(response.json())


def _body(settings: dict[str, Any], **change: Any) -> dict[str, Any]:
    """The PUT body: the writable fields plus the compare token."""
    keys = ("max_featured_items", "default_scene_template_id", "max_user_scenes", "updated_at")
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
    assert settings["max_featured_items"] == 3
    assert settings["default_scene_template_id"] is None
    assert settings["meeting_avatar"] is None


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
    ("value", "message"),
    [
        (-1, "Limit wyróżnionych rzeczy musi być liczbą całkowitą ≥ 0."),
        (21, "Limit wyróżnionych rzeczy musi być liczbą całkowitą ≤ 20."),
    ],
)
async def test_putSettings_outOfRange_badRequestPolish(
    client: AsyncClient, db_session: AsyncSession, value: int, message: str
) -> None:
    headers = await _admin(client, db_session, "app-settings-range@example.com")
    settings = await _settings(client, headers)

    response = await client.put(
        "/api/admin/settings", json=_body(settings, max_featured_items=value), headers=headers
    )

    assert response.status_code == 400, response.text
    assert response.json()["message"] == message
    assert await _settings(client, headers) == settings


@pytest.mark.parametrize(
    ("change", "drop"),
    [
        ({"max_featured_items": 1.5}, None),
        ({"max_featured_items": "3"}, None),
        ({"extra": 1}, None),
        ({}, "max_featured_items"),
        ({}, "default_scene_template_id"),
        ({"default_scene_template_id": "not-a-uuid"}, None),
        ({}, "max_user_scenes"),
        ({"max_user_scenes": "20"}, None),
    ],
    ids=[
        "float",
        "string",
        "extraField",
        "missingField",
        "missingDefault",
        "badDefault",
        "missingSceneLimit",
        "stringSceneLimit",
    ],
)
async def test_putSettings_nonInteger_badRequest(
    client: AsyncClient, db_session: AsyncSession, change: dict[str, Any], drop: str | None
) -> None:
    headers = await _admin(client, db_session, "app-settings-shape@example.com")
    settings = await _settings(client, headers)
    body = {key: value for key, value in _body(settings, **change).items() if key != drop}

    response = await client.put("/api/admin/settings", json=body, headers=headers)

    assert response.status_code == 400, response.text
    assert await _settings(client, headers) == settings


async def test_putSettings_roundTrip_persistsValue(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "app-settings-save@example.com")
    settings = await _settings(client, headers)

    saved = await client.put(
        "/api/admin/settings", json=_body(settings, max_featured_items=0), headers=headers
    )

    assert saved.status_code == 200, saved.text
    assert set(saved.json()) == SETTINGS_KEYS
    assert saved.json()["max_featured_items"] == 0
    assert saved.json()["updated_at"] != settings["updated_at"]
    assert await _settings(client, headers) == saved.json()


async def test_putSettings_staleUpdatedAt_conflict(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "app-settings-stale@example.com")
    settings = await _settings(client, headers)
    first = await client.put(
        "/api/admin/settings", json=_body(settings, max_featured_items=5), headers=headers
    )
    assert first.status_code == 200, first.text

    stale = await client.put(
        "/api/admin/settings", json=_body(settings, max_featured_items=7), headers=headers
    )

    assert stale.status_code == 409
    assert stale.json()["message"] == STALE_MESSAGE
    assert (await _settings(client, headers))["max_featured_items"] == 5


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
    settings = await _settings(client, headers)
    newer = await client.put(
        "/api/admin/settings", json=_body(settings, max_featured_items=4), headers=headers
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


async def test_settings_maxUserScenes_readPut_rangeErrors400_staleToken409(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "app-settings-scene-limit@example.com")
    settings = await _settings(client, headers)
    assert settings["max_user_scenes"] == 20

    errors = [
        await client.put(
            "/api/admin/settings", json=_body(settings, max_user_scenes=value), headers=headers
        )
        for value in (-1, 101)
    ]
    saved = await client.put(
        "/api/admin/settings", json=_body(settings, max_user_scenes=100), headers=headers
    )
    stale = await client.put(
        "/api/admin/settings", json=_body(settings, max_user_scenes=5), headers=headers
    )

    assert [response.status_code for response in errors] == [400, 400]
    assert [response.json()["message"] for response in errors] == [
        "Limit scen na użytkownika musi być liczbą całkowitą ≥ 0.",
        "Limit scen na użytkownika musi być liczbą całkowitą ≤ 100.",
    ]
    assert saved.status_code == 200, saved.text
    assert saved.json()["max_user_scenes"] == 100
    assert stale.status_code == 409
    assert stale.json()["message"] == STALE_MESSAGE
    assert (await _settings(client, headers))["max_user_scenes"] == 100


async def test_lowerLimit_existingKept_createRefused409(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "app-settings-scene-lower@example.com")
    token, _ = await register(client, "app-settings-scene-lower-owner@example.com", "GUEST")
    for name in ("Pierwsza", "Druga"):
        await _created_my_scene(client, token, name)
    settings = await _settings(client, headers)

    lowered = await client.put(
        "/api/admin/settings", json=_body(settings, max_user_scenes=1), headers=headers
    )
    refused = await _create_my_scene(client, token, "Trzecia")
    listed = await client.get("/api/scenes", headers=auth(token))

    assert lowered.status_code == 200, lowered.text
    assert refused.status_code == 409, refused.text
    assert refused.json()["message"] == limit_message(2, 1)
    assert [scene["name"] for scene in listed.json()["scenes"]] == ["Druga", "Pierwsza"]
    assert listed.json()["max_scenes"] == 1
