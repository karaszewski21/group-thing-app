"""The organizer scene API (`/api/{groups|terms}/{id}/scene`, `…/background`,
`…/avatar`, `…/custom`): the editable state, the token-guarded PUT, the
uploads and deletes with their outbox staging, the copy-on-write of an
inheriting term, the 404 → 403 → 400 → 409 order and the cleanup of copied
files after a failed write."""

from __future__ import annotations

import time
import uuid
from datetime import timedelta
from typing import Any

import jwt
from httpx import AsyncClient
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core import clock
from app.core.security import decode_base64_hmac_key
from app.groups.models import Group, Term
from app.media.models import Media
from app.outbox.models import OutboxEntry
from app.storage.outbox_listener import OBJECTS_DELETE
from tests.conftest import create_location
from tests.fake_storage import FakeStorage
from tests.test_group_scenes import auth, create_group, create_template, patch_scene, register
from tests.test_media_organization import _image

ORGANIZER_SCENE_KEYS = {
    "target",
    "inherits",
    "template",
    "layout",
    "layout_customized",
    "background",
    "avatar",
    "background_fit",
    "background_dim",
    "scene_updated_at",
    "own_template_id",
}
MEDIA_KEYS = {"id", "kind", "status", "url", "thumb_url", "sort_order"}
CUSTOM_LAYOUT: dict[str, Any] = {
    "total": 3,
    "rest": 1,
    "seat_size": 6.0,
    "organizer": [80.0, 20.0],
    "rest_point": [140.0, 180.0],
    "seats": [[40.0, 100.0], [80.0, 100.0]],
}
OWN_FIT = {"zoom": 2.0, "x": -0.5, "y": 0.25}
CHANGED_MESSAGE = "Ktoś inny zmienił tę scenę. Odśwież stronę."


def _scene_url(target: str, target_id: str, suffix: str = "") -> str:
    return f"/api/{target}/{target_id}/scene{suffix}"


def _put_body(token: str | None, *, dim: int = 40, **overrides: Any) -> dict[str, Any]:
    return {
        "layout": CUSTOM_LAYOUT,
        "background_fit": OWN_FIT,
        "background_dim": dim,
        "scene_updated_at": token,
        **overrides,
    }


def _file(seed: int) -> dict[str, Any]:
    return {"file": ("scene.png", _image(seed), "image/png")}


async def _organizer_group(
    client: AsyncClient, db_session: AsyncSession, prefix: str
) -> tuple[str, dict[str, Any], str]:
    """`(organizer token, group, template id)` of a group on a template."""
    token, _ = await register(client, f"{prefix}.org@example.com")
    group = await create_group(client, token, f"Krąg {prefix}")
    template_id = await create_template(db_session, f"Szablon {prefix}")
    assert (await patch_scene(client, token, group, template_id)).status_code == 200
    return token, group, template_id


async def _create_term(client: AsyncClient, token: str, group_id: str) -> str:
    response = await client.post(
        "/api/terms",
        json={
            "group_id": group_id,
            "occurs_on": (clock.local_now() + timedelta(days=7)).isoformat(),
            "location_id": await create_location(client, auth(token)),
        },
        headers=auth(token),
    )
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


async def _deleted_keys(db_session: AsyncSession) -> set[str]:
    entries = await db_session.execute(
        select(OutboxEntry.payload).where(OutboxEntry.event_type == OBJECTS_DELETE)
    )
    return {key for payload in entries.scalars() for key in payload["keys"]}


async def _scene_media(
    db_session: AsyncSession, *, group_id: str | None = None, term_id: str | None = None
) -> list[Media]:
    target = (
        Media.scene_group_id == uuid.UUID(group_id)
        if group_id is not None
        else Media.scene_term_id == uuid.UUID(str(term_id))
    )
    return list(
        (
            await db_session.execute(
                select(Media).where(target).execution_options(populate_existing=True)
            )
        ).scalars()
    )


def _profileless_token() -> str:
    """An OAuth2-shaped token of a client without a user profile."""
    issued_at = int(time.time())
    claims = {
        "iss": "http://localhost",
        "sub": f"oauth-client-{uuid.uuid4()}",
        "scopes": ["mcp:read", "mcp:edit"],
        "iat": issued_at,
        "exp": issued_at + 300,
    }
    return jwt.encode(claims, key=decode_base64_hmac_key(settings.jwt_secret), algorithm="HS256")


async def test_getAndPutScene_groupAndTerm_exactKeys_tokenBumpedUpdatedAtUnchanged(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, group, template_id = await _organizer_group(client, db_session, "osa")
    term_id = await _create_term(client, token, group["id"])
    before = (await client.get(f"/api/groups/{group['id']}", headers=auth(token))).json()

    initial = await client.get(_scene_url("groups", group["id"]), headers=auth(token))
    saved = await client.put(
        _scene_url("groups", group["id"]), json=_put_body(None), headers=auth(token)
    )

    assert initial.status_code == 200, initial.text
    state = initial.json()
    assert set(state) == ORGANIZER_SCENE_KEYS
    assert (state["target"], state["inherits"], state["layout_customized"]) == (
        "group",
        False,
        False,
    )
    assert state["template"]["id"] == template_id
    assert state["own_template_id"] == template_id
    assert state["layout"] == state["template"]["layout"]
    assert (state["background"], state["avatar"], state["background_fit"]) == (None, None, None)
    assert (state["background_dim"], state["scene_updated_at"]) == (30, None)
    assert saved.status_code == 200, saved.text
    body = saved.json()
    assert set(body) == ORGANIZER_SCENE_KEYS
    assert body["layout_customized"] is True
    assert body["layout"]["seat_size"] == 6.0
    assert (body["background_fit"], body["background_dim"]) == (OWN_FIT, 40)
    assert body["scene_updated_at"] is not None
    after = (await client.get(f"/api/groups/{group['id']}", headers=auth(token))).json()
    assert after["updated_at"] == before["updated_at"]
    assert after["scene"]["customized"] is True
    patched = await client.patch(
        f"/api/groups/{group['id']}",
        json={"name": before["name"], "scene_template_id": template_id},
        headers=auth(token),
    )
    assert patched.status_code == 200, patched.text

    term_state = await client.get(_scene_url("terms", term_id), headers=auth(token))
    assert term_state.status_code == 200, term_state.text
    assert set(term_state.json()) == ORGANIZER_SCENE_KEYS
    assert (term_state.json()["inherits"], term_state.json()["scene_updated_at"]) == (True, None)
    assert term_state.json()["template"]["id"] == template_id
    assert term_state.json()["own_template_id"] is None
    assert term_state.json()["layout"]["seat_size"] == 6.0
    term_saved = await client.put(
        _scene_url("terms", term_id), json=_put_body(None, dim=10), headers=auth(token)
    )
    assert term_saved.status_code == 200, term_saved.text
    assert (term_saved.json()["target"], term_saved.json()["inherits"]) == ("term", False)
    assert term_saved.json()["background_dim"] == 10
    assert term_saved.json()["own_template_id"] == template_id
    assert term_saved.json()["scene_updated_at"] is not None
    group_state = await client.get(_scene_url("groups", group["id"]), headers=auth(token))
    assert group_state.json()["background_dim"] == 40
    assert group_state.json()["scene_updated_at"] == body["scene_updated_at"]
    bare_token, _ = await register(client, "osa.bare@example.com")
    bare = await create_group(client, bare_token, "Krąg osa bez szablonu")
    bare_state = await client.get(_scene_url("groups", bare["id"]), headers=auth(bare_token))
    assert bare_state.status_code == 200, bare_state.text
    assert bare_state.json()["own_template_id"] is None


async def test_putScene_invalidLayoutFitDim_400Polish_staleToken_409(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, group, _ = await _organizer_group(client, db_session, "osb")
    path = _scene_url("groups", group["id"])

    dim = await client.put(path, json=_put_body(None, dim=61), headers=auth(token))
    fit = await client.put(
        path,
        json=_put_body(None, background_fit={"zoom": 3.0, "x": 0.0, "y": 0.0}),
        headers=auth(token),
    )
    layout = await client.put(
        path,
        json=_put_body(None, layout={**CUSTOM_LAYOUT, "total": 0}),
        headers=auth(token),
    )
    first = await client.put(path, json=_put_body(None), headers=auth(token))
    stale = await client.put(path, json=_put_body(None, dim=20), headers=auth(token))
    fresh = await client.put(
        path, json=_put_body(first.json()["scene_updated_at"], dim=20), headers=auth(token)
    )

    assert (dim.status_code, dim.json()["message"]) == (
        400,
        "Przyciemnienie musi być od 0 do 60%.",
    )
    assert fit.status_code == 400
    assert fit.json()["message"].startswith("Kadrowanie tła jest poza zakresem")
    assert (layout.status_code, layout.json()["message"]) == (
        400,
        "Liczba osób musi być od 1 do 100.",
    )
    assert first.status_code == 200, first.text
    assert (stale.status_code, stale.json()["message"]) == (409, CHANGED_MESSAGE)
    assert fresh.status_code == 200, fresh.text
    assert fresh.json()["background_dim"] == 20
    assert fresh.json()["scene_updated_at"] != first.json()["scene_updated_at"]


async def test_sceneRoutes_nonOrganizers403_unknownOrDeleted404_profileless404(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, group, _ = await _organizer_group(client, db_session, "osc")
    term_id = await _create_term(client, token, group["id"])
    participant, _ = await register(client, "osc.guest@example.com", "GUEST")
    other_organizer, _ = await register(client, "osc.other@example.com")
    await create_group(client, other_organizer, "Krąg osc inny")
    admin, _ = await register(client, "osc.admin@example.com", "GUEST")
    await db_session.execute(
        text(
            "INSERT INTO user_permissions (user_id, permission) "
            "SELECT u.id, 'ADMIN' FROM users u "
            "JOIN user_profiles p ON p.account_user_id = u.id WHERE p.email = :email"
        ),
        {"email": "osc.admin@example.com"},
    )
    await db_session.commit()
    admin_login = await client.post(
        "/api/auth/login", json={"email": "osc.admin@example.com", "password": "secret123"}
    )
    admin = admin_login.json()["token"]

    for caller in (participant, other_organizer, admin):
        for target, target_id in (("groups", group["id"]), ("terms", term_id)):
            path = _scene_url(target, target_id)
            assert (await client.get(path, headers=auth(caller))).status_code == 403
            put = await client.put(path, json=_put_body(None), headers=auth(caller))
            assert put.status_code == 403, put.text
            restore = await client.delete(f"{path}/custom", headers=auth(caller))
            assert restore.status_code == 403
    upload = await client.post(
        _scene_url("groups", group["id"], "/background"), files=_file(3), headers=auth(admin)
    )
    assert upload.status_code == 403

    profileless = {"Authorization": f"Bearer {_profileless_token()}"}
    assert (
        await client.get(_scene_url("groups", group["id"]), headers=profileless)
    ).status_code == 404
    unknown = str(uuid.uuid4())
    for target in ("groups", "terms"):
        missing = await client.get(_scene_url(target, unknown), headers=auth(token))
        assert missing.status_code == 404

    await db_session.execute(
        text("UPDATE groups SET deleted_at = now() WHERE id = :id"),
        {"id": uuid.UUID(group["id"])},
    )
    await db_session.commit()
    for caller in (token, participant):
        for target, target_id in (("groups", group["id"]), ("terms", term_id)):
            path = _scene_url(target, target_id)
            assert (await client.get(path, headers=auth(caller))).status_code == 404
            put = await client.put(path, json=_put_body(None), headers=auth(caller))
            assert put.status_code == 404


async def test_deleteBackgroundAvatarCustom_stageOutbox_resetFit_restoreKeepsPinnedTemplate(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, group, template_id = await _organizer_group(client, db_session, "osd")
    term_id = await _create_term(client, token, group["id"])
    path = _scene_url("groups", group["id"])

    background = await client.post(f"{path}/background", files=_file(1), headers=auth(token))
    avatar = await client.post(f"{path}/avatar", files=_file(2), headers=auth(token))
    fitted = await client.put(
        path, json=_put_body(avatar.json()["scene_updated_at"]), headers=auth(token)
    )

    assert background.status_code == 200, background.text
    assert set(background.json()["background"]) == MEDIA_KEYS
    assert background.json()["background"]["status"] == "APPROVED"
    assert avatar.status_code == 200, avatar.text
    assert avatar.json()["avatar"]["kind"] == "SCENE_AVATAR"
    assert fitted.json()["background_fit"] == OWN_FIT
    [bg_row] = [
        row
        for row in await _scene_media(db_session, group_id=group["id"])
        if row.kind == "SCENE_BACKGROUND"
    ]

    cleared = await client.delete(f"{path}/background", headers=auth(token))
    assert cleared.status_code == 200, cleared.text
    assert (cleared.json()["background"], cleared.json()["background_fit"]) == (None, None)
    assert cleared.json()["avatar"] is not None
    assert cleared.json()["scene_updated_at"] != fitted.json()["scene_updated_at"]
    assert {bg_row.large_key, bg_row.thumb_key} <= await _deleted_keys(db_session)

    no_avatar = await client.delete(f"{path}/avatar", headers=auth(token))
    restored = await client.delete(f"{path}/custom", headers=auth(token))
    assert no_avatar.status_code == 200
    assert no_avatar.json()["avatar"] is None
    assert restored.status_code == 200, restored.text
    assert restored.json()["layout_customized"] is False
    assert restored.json()["layout"] == restored.json()["template"]["layout"]
    assert restored.json()["background_dim"] == 30
    assert await _scene_media(db_session, group_id=group["id"]) == []

    pinned = await client.put(
        _scene_url("terms", term_id), json=_put_body(None), headers=auth(token)
    )
    term_restored = await client.delete(
        _scene_url("terms", term_id, "/custom"), headers=auth(token)
    )
    assert pinned.status_code == 200, pinned.text
    assert term_restored.status_code == 200, term_restored.text
    assert term_restored.json()["inherits"] is False
    assert term_restored.json()["layout_customized"] is False
    assert term_restored.json()["template"]["id"] == template_id
    term = await db_session.scalar(
        select(Term).where(Term.id == uuid.UUID(term_id)).execution_options(populate_existing=True)
    )
    assert term is not None
    assert str(term.scene_template_id) == template_id
    assert term.custom_layout is None


async def test_inheritingTerm_deleteAvatarCopiesThenRemovesOnlyItsAvatar_deleteCustomIsNoop(
    client: AsyncClient, db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    token, group, template_id = await _organizer_group(client, db_session, "ose")
    term_id = await _create_term(client, token, group["id"])
    path = _scene_url("groups", group["id"])
    group_bg = await client.post(f"{path}/background", files=_file(4), headers=auth(token))
    group_av = await client.post(f"{path}/avatar", files=_file(5), headers=auth(token))
    assert group_bg.status_code == 200 and group_av.status_code == 200

    inherited = await client.get(_scene_url("terms", term_id), headers=auth(token))
    noop = await client.delete(_scene_url("terms", term_id, "/custom"), headers=auth(token))

    assert inherited.json()["inherits"] is True
    assert inherited.json()["background"]["id"] == group_bg.json()["background"]["id"]
    assert inherited.json()["avatar"]["id"] == group_av.json()["avatar"]["id"]
    assert noop.status_code == 200, noop.text
    assert (noop.json()["inherits"], noop.json()["scene_updated_at"]) == (True, None)
    assert await _scene_media(db_session, term_id=term_id) == []

    removed = await client.delete(_scene_url("terms", term_id, "/avatar"), headers=auth(token))

    assert removed.status_code == 200, removed.text
    body = removed.json()
    assert (body["inherits"], body["avatar"]) == (False, None)
    assert body["template"]["id"] == template_id
    assert body["background"]["status"] == "APPROVED"
    assert body["background"]["id"] != group_bg.json()["background"]["id"]
    [term_bg] = await _scene_media(db_session, term_id=term_id)
    assert term_bg.kind == "SCENE_BACKGROUND"
    assert fake_storage.objects[term_bg.large_key].public is True
    group_state = await client.get(path, headers=auth(token))
    assert group_state.json()["avatar"]["id"] == group_av.json()["avatar"]["id"]
    assert group_state.json()["background"]["id"] == group_bg.json()["background"]["id"]


async def test_inheritingTerm_duplicateUpload_409_copiedFilesDeleted(
    client: AsyncClient, db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    token, group, _ = await _organizer_group(client, db_session, "osf")
    term_id = await _create_term(client, token, group["id"])
    uploaded = await client.post(
        _scene_url("groups", group["id"], "/background"), files=_file(6), headers=auth(token)
    )
    assert uploaded.status_code == 200, uploaded.text
    stored_before = set(fake_storage.objects)
    puts: list[str] = []
    original_put = fake_storage.put

    async def recording_put(key: str, data: bytes, content_type: str, *, public: bool) -> None:
        puts.append(key)
        await original_put(key, data, content_type, public=public)

    fake_storage.put = recording_put  # type: ignore[method-assign]

    duplicate = await client.post(
        _scene_url("terms", term_id, "/background"), files=_file(6), headers=auth(token)
    )

    assert (duplicate.status_code, duplicate.json()["message"]) == (
        409,
        "To zdjęcie jest już dodane jako tło sceny.",
    )
    assert len(puts) == 4
    assert set(fake_storage.objects) == stored_before
    assert await _scene_media(db_session, term_id=term_id) == []
    state = await client.get(_scene_url("terms", term_id), headers=auth(token))
    assert (state.json()["inherits"], state.json()["scene_updated_at"]) == (True, None)


async def test_upload_organizerLosesLeadershipBeforeLock_403UnderLock(
    client: AsyncClient, db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    token, group, _ = await _organizer_group(client, db_session, "osg")
    stored_before = set(fake_storage.objects)
    original_put = fake_storage.put

    async def put_then_end_leadership(
        key: str, data: bytes, content_type: str, *, public: bool
    ) -> None:
        await original_put(key, data, content_type, public=public)
        await db_session.execute(
            text("UPDATE leaderships SET valid_to = current_date WHERE to_group_id = :id"),
            {"id": uuid.UUID(group["id"])},
        )

    fake_storage.put = put_then_end_leadership  # type: ignore[method-assign]

    response = await client.post(
        _scene_url("groups", group["id"], "/background"), files=_file(7), headers=auth(token)
    )

    assert response.status_code == 403, response.text
    assert set(fake_storage.objects) == stored_before
    assert await _scene_media(db_session, group_id=group["id"]) == []
    group_row = await db_session.scalar(
        select(Group)
        .where(Group.id == uuid.UUID(group["id"]))
        .execution_options(populate_existing=True)
    )
    assert group_row is not None and group_row.scene_updated_at is None
