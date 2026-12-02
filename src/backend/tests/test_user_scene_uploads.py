"""Own-scene background and avatar uploads on `/api/scenes/{id}`: renditions
under a fresh prefix with the old files staged for deletion, a new background
resetting the fit, an idempotent avatar clear, a blocked scene refused before
any shortcut and a foreign scene answering 404."""

from __future__ import annotations

import uuid
from typing import Any

from httpx import AsyncClient, Response
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from tests.fake_storage import FakeStorage
from tests.test_group_scenes import auth, create_template, register
from tests.test_scene_template_uploads import CDN, _png, _prefix, _staged_keys
from tests.test_user_scenes_api import MY_KEYS, _created, _put_body

BASE = "/api/scenes"
BLOCKED = "Ta scena jest zablokowana przez administratora."
NOT_FOUND = "Nie znaleziono sceny."


async def _upload(
    client: AsyncClient, token: str, scene_id: str, slot: str, data: bytes
) -> Response:
    return await client.post(
        f"{BASE}/{scene_id}/{slot}",
        files={"file": ("s.png", data, "image/png")},
        headers=auth(token),
    )


async def _block(db_session: AsyncSession, scene_id: str) -> None:
    await db_session.execute(
        text("UPDATE scene_templates SET blocked_at = now() WHERE id = :id"),
        {"id": uuid.UUID(scene_id)},
    )
    await db_session.commit()


async def test_uploadBackground_owner_swapsKeysStagesOldPrefixResetsFit(
    client: AsyncClient, db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    token, _ = await register(client, "uscene.bg@example.com", "GUEST")
    scene = await _created(client, token, "Moje tło")
    first = await _upload(client, token, scene["id"], "background", _png(1))
    assert first.status_code == 200, first.text
    fitted = await client.put(
        f"{BASE}/{scene['id']}",
        json=_put_body(first.json(), background_fit={"zoom": 1.5, "x": 0, "y": 0}),
        headers=auth(token),
    )
    assert fitted.status_code == 200, fitted.text

    second = await _upload(client, token, scene["id"], "background", _png(2))

    assert second.status_code == 200, second.text
    body: dict[str, Any] = second.json()
    assert set(body) == MY_KEYS
    old_prefix = _prefix(first.json()["background"]["url"])
    new_prefix = _prefix(body["background"]["url"])
    assert new_prefix.startswith(f"scenes/{scene['id']}/background/")
    assert new_prefix != old_prefix
    assert body["background"] == {
        "url": f"{CDN}{new_prefix}/w1600.webp",
        "thumb_url": f"{CDN}{new_prefix}/w400.webp",
    }
    assert body["background_fit"] is None
    assert body["updated_at"] != fitted.json()["updated_at"]
    assert body["usage"] == {"groups": 0, "terms": 0}
    assert {f"{new_prefix}/w1600.webp", f"{new_prefix}/w400.webp"} <= set(fake_storage.objects)
    assert await _staged_keys(db_session) == [
        [f"{old_prefix}/w1600.webp", f"{old_prefix}/w400.webp"]
    ]


async def test_uploadAvatar_owner_200(client: AsyncClient, db_session: AsyncSession) -> None:
    token, _ = await register(client, "uscene.avatar@example.com", "GUEST")
    scene = await _created(client, token, "Mój awatar")

    response = await _upload(client, token, scene["id"], "avatar", _png(3))

    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == MY_KEYS
    assert body["avatar_uploaded"] is True
    assert _prefix(body["avatar"]["url"]).startswith(f"scenes/{scene['id']}/avatar/")
    assert body["avatar"]["fit"] is None
    assert body["background"] is None
    assert await _staged_keys(db_session) == []


async def test_clearAvatar_activeScene_idempotent(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "uscene.clear@example.com", "GUEST")
    scene = await _created(client, token, "Do czyszczenia")
    avatar = await _upload(client, token, scene["id"], "avatar", _png(4))
    avatar_prefix = _prefix(avatar.json()["avatar"]["url"])

    cleared = await client.delete(f"{BASE}/{scene['id']}/avatar", headers=auth(token))
    again = await client.delete(f"{BASE}/{scene['id']}/avatar", headers=auth(token))

    assert cleared.status_code == 200, cleared.text
    assert set(cleared.json()) == MY_KEYS
    assert cleared.json()["avatar_uploaded"] is False
    assert cleared.json()["avatar"] is None
    assert cleared.json()["updated_at"] != avatar.json()["updated_at"]
    assert again.status_code == 200, again.text
    assert again.json() == cleared.json()
    assert await _staged_keys(db_session) == [
        [f"{avatar_prefix}/w1600.webp", f"{avatar_prefix}/w400.webp"]
    ]


async def test_uploadOrClear_blockedScene_409WithAndWithoutAvatar(
    client: AsyncClient, db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    token, _ = await register(client, "uscene.blocked.media@example.com", "GUEST")
    with_avatar = await _created(client, token, "Z awatarem")
    assert (await _upload(client, token, with_avatar["id"], "avatar", _png(5))).status_code == 200
    without_avatar = await _created(client, token, "Bez awatara")
    for scene in (with_avatar, without_avatar):
        await _block(db_session, scene["id"])
    stored_before = set(fake_storage.objects)

    responses = [
        await _upload(client, token, scene["id"], slot, _png(6))
        for scene in (with_avatar, without_avatar)
        for slot in ("background", "avatar")
    ] + [
        await client.delete(f"{BASE}/{scene['id']}/avatar", headers=auth(token))
        for scene in (with_avatar, without_avatar)
    ]

    for response in responses:
        assert response.status_code == 409, response.text
        assert response.json()["message"] == BLOCKED
    assert set(fake_storage.objects) == stored_before
    assert await _staged_keys(db_session) == []
    got = await client.get(f"{BASE}/{with_avatar['id']}", headers=auth(token))
    assert got.json()["avatar_uploaded"] is True
    assert got.json()["blocked"] is True


async def test_upload_foreignScene_404(client: AsyncClient, db_session: AsyncSession) -> None:
    token, _ = await register(client, "uscene.upload.foreign@example.com", "GUEST")
    other, _ = await register(client, "uscene.upload.other@example.com", "GUEST")
    foreign = await _created(client, other, "Cudza")
    system_id = await create_template(db_session, "Systemowa")

    for scene_id in (foreign["id"], system_id, str(uuid.uuid4())):
        upload = await _upload(client, token, scene_id, "background", _png(7))
        cleared = await client.delete(f"{BASE}/{scene_id}/avatar", headers=auth(token))
        assert upload.status_code == 404, upload.text
        assert upload.json()["message"] == NOT_FOUND
        assert cleared.status_code == 404, cleared.text
        assert cleared.json()["message"] == NOT_FOUND
