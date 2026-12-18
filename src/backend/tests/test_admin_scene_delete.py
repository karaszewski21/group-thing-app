"""Admin deletes: a system template (`DELETE /api/admin/scene-templates/{id}`)
and any user's scene (`DELETE /api/admin/user-scenes/{id}`). Groups and terms
fall back as for an own-scene delete; the default template is a 409, an id of
the other kind a 404, and only an ADMIN may delete."""

from __future__ import annotations

import uuid

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.scenes.models import SceneTemplate
from tests.test_category_tree import _admin
from tests.test_group_scenes import (
    auth,
    create_group,
    create_template,
    patch_scene,
    register,
    set_default,
)
from tests.test_scene_template_uploads import _staged_keys
from tests.test_user_scenes_api import _created

TEMPLATES = "/api/admin/scene-templates"
USER_SCENES = "/api/admin/user-scenes"


async def test_deleteTemplate_usedByGroup_groupFallsBackToDefault_filesStaged(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    admin = await _admin(client, db_session, "scene.admin.delete@example.com")
    token, _ = await register(client, "scene.admin.delete.owner@example.com")
    default_id = await create_template(db_session, "Domyślna")
    await set_default(db_session, default_id)
    template_id = await create_template(db_session, "Do usunięcia")
    template = await db_session.get(SceneTemplate, uuid.UUID(template_id))
    assert template is not None
    prefix = template.background_media_key
    group = await create_group(client, token, "Krąg ze sceną")
    assert (await patch_scene(client, token, group, template_id)).status_code == 200

    deleted = await client.delete(f"{TEMPLATES}/{template_id}", headers=admin)

    assert deleted.status_code == 204, deleted.text
    got = await client.get(f"/api/groups/{group['id']}", headers=auth(token))
    assert got.json()["scene_template_id"] is None
    assert got.json()["scene"]["id"] == default_id
    assert await _staged_keys(db_session) == [[f"{prefix}/w1600.webp", f"{prefix}/w400.webp"]]
    gone = await client.delete(f"{TEMPLATES}/{template_id}", headers=admin)
    assert gone.status_code == 404


async def test_deleteTemplate_default_409AndKept(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    admin = await _admin(client, db_session, "scene.admin.delete.default@example.com")
    default_id = await create_template(db_session, "Domyślna")
    await set_default(db_session, default_id)

    refused = await client.delete(f"{TEMPLATES}/{default_id}", headers=admin)

    assert refused.status_code == 409, refused.text
    assert refused.json()["message"] == (
        "To domyślna scena, nie można jej usunąć. Najpierw wybierz inną w ustawieniach."
    )
    assert (await client.get(f"{TEMPLATES}/{default_id}", headers=admin)).status_code == 200


async def test_deleteUserScene_blocked_204AndGoneForOwner(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    admin = await _admin(client, db_session, "scene.admin.delete.user@example.com")
    owner, _ = await register(client, "scene.admin.delete.user.owner@example.com", "GUEST")
    scene = await _created(client, owner, "Cudza")
    blocked = await client.put(
        f"{USER_SCENES}/{scene['id']}/blocked", json={"blocked": True}, headers=admin
    )
    assert blocked.status_code == 200, blocked.text

    deleted = await client.delete(f"{USER_SCENES}/{scene['id']}", headers=admin)

    assert deleted.status_code == 204, deleted.text
    gone = await client.get(f"/api/scenes/{scene['id']}", headers=auth(owner))
    assert gone.status_code == 404


async def test_adminDelete_otherKind404_nonAdmin403(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    admin = await _admin(client, db_session, "scene.admin.delete.scope@example.com")
    owner, _ = await register(client, "scene.admin.delete.scope.owner@example.com", "GUEST")
    scene = await _created(client, owner, "Użytkownika")
    system_id = await create_template(db_session, "Systemowa")

    crossed = [
        await client.delete(f"{TEMPLATES}/{scene['id']}", headers=admin),
        await client.delete(f"{USER_SCENES}/{system_id}", headers=admin),
    ]
    forbidden = [
        await client.delete(f"{TEMPLATES}/{system_id}", headers=auth(owner)),
        await client.delete(f"{USER_SCENES}/{scene['id']}", headers=auth(owner)),
    ]

    assert [response.status_code for response in crossed] == [404, 404]
    assert [response.status_code for response in forbidden] == [403, 403]
