"""The admin user-scene list `/api/admin/user-scenes` (filters, counts,
usage, owner names, newest first, paged, constant statements) and the
idempotent block/unblock PUT: a system or missing id is a 404, and an owner
editor saving after a block gets the blocked 409."""

from __future__ import annotations

import uuid
from typing import Any

from httpx import AsyncClient
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.scenes.models import SceneTemplate
from app.users.models import UserProfile
from tests.conftest import count_queries
from tests.test_category_tree import _admin
from tests.test_group_scenes import (
    auth,
    create_group,
    create_template,
    patch_scene,
    register,
    set_default,
)
from tests.test_user_scenes_api import _created, _put_body

BASE = "/api/admin/user-scenes"
BLOCKED_MESSAGE = "Ta scena jest zablokowana przez administratora."
NOT_FOUND = "Nie znaleziono sceny."

ITEM_KEYS = {
    "id",
    "name",
    "organizer_role",
    "owner_party_id",
    "owner_name",
    "avatar",
    "usage",
    "blocked",
    "created_at",
}
PAGE_KEYS = {"items", "total", "page", "size", "counts"}


async def _list(client: AsyncClient, headers: dict[str, str], **params: Any) -> dict[str, Any]:
    response = await client.get(BASE, params=params, headers=headers)
    assert response.status_code == 200, response.text
    return dict(response.json())


async def _block(client: AsyncClient, headers: dict[str, str], scene_id: str, blocked: Any) -> Any:
    return await client.put(
        f"{BASE}/{scene_id}/blocked", json={"blocked": blocked}, headers=headers
    )


async def _display_name(db_session: AsyncSession, party_id: str) -> str:
    return (
        await db_session.execute(
            select(UserProfile.display_name).where(UserProfile.party_id == uuid.UUID(party_id))
        )
    ).scalar_one()


async def test_adminList_filtersCountsUsageOwnerName_constantQueryCount(
    client: AsyncClient, db_session: AsyncSession, engine: AsyncEngine
) -> None:
    admin = await _admin(client, db_session, "uscene.admin.list@example.com")
    await create_template(db_session, "Systemowa")
    owner, owner_party = await register(client, "uscene.admin.owner@example.com")
    first = await _created(client, owner, "Pierwsza")

    with count_queries(engine) as single:
        await _list(client, admin)

    other, other_party = await register(client, "uscene.admin.other@example.com", "GUEST")
    second = await _created(client, other, "Druga")
    third = await _created(client, owner, "Trzecia")
    group = await create_group(client, owner, "Krąg Sceniczny")
    await db_session.execute(
        text("UPDATE groups SET scene_template_id = :scene WHERE id = :id"),
        {"scene": uuid.UUID(first["id"]), "id": uuid.UUID(group["id"])},
    )
    await db_session.commit()
    blocked = await _block(client, admin, second["id"], True)
    assert blocked.status_code == 200, blocked.text

    with count_queries(engine) as three:
        everything = await _list(client, admin)
    only_blocked = await _list(client, admin, blocked="true")
    only_active = await _list(client, admin, blocked="false")

    assert len(three) == len(single)
    assert set(everything) == PAGE_KEYS
    assert everything["counts"] == {"all": 3, "active": 2, "blocked": 1}
    assert everything["total"] == 3
    assert all(set(item) == ITEM_KEYS for item in everything["items"])
    by_id = {item["id"]: item for item in everything["items"]}
    assert set(by_id) == {first["id"], second["id"], third["id"]}
    assert by_id[first["id"]]["usage"] == {"groups": 1, "terms": 0}
    assert by_id[first["id"]]["owner_party_id"] == owner_party
    assert by_id[first["id"]]["owner_name"] == await _display_name(db_session, owner_party)
    assert by_id[second["id"]]["owner_name"] == await _display_name(db_session, other_party)
    assert by_id[second["id"]]["blocked"] is True
    assert [item["id"] for item in only_blocked["items"]] == [second["id"]]
    assert only_blocked["total"] == 1
    assert only_blocked["counts"] == everything["counts"]
    assert {item["id"] for item in only_active["items"]} == {first["id"], third["id"]}
    assert only_active["total"] == 2


async def test_adminList_pagedNewestFirst(client: AsyncClient, db_session: AsyncSession) -> None:
    admin = await _admin(client, db_session, "uscene.admin.paged@example.com")
    owner, _ = await register(client, "uscene.admin.paged.owner@example.com", "GUEST")
    names = ["Jeden", "Dwa", "Trzy"]
    for name in names:
        await _created(client, owner, name)

    first = await _list(client, admin, page=1, size=2)
    second = await _list(client, admin, page=2, size=2)

    assert (first["page"], first["size"], first["total"]) == (1, 2, 3)
    assert [item["name"] for item in first["items"]] == ["Trzy", "Dwa"]
    assert [item["name"] for item in second["items"]] == ["Jeden"]
    assert (second["page"], second["size"], second["total"]) == (2, 2, 3)


async def test_block_unblock_idempotent_setsAndClearsBlockedAt(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    admin = await _admin(client, db_session, "uscene.admin.block@example.com")
    owner, _ = await register(client, "uscene.admin.block.owner@example.com", "GUEST")
    scene = await _created(client, owner, "Blokowana")
    scene_id = uuid.UUID(scene["id"])

    async def blocked_at() -> Any:
        return (
            await db_session.execute(
                select(SceneTemplate.blocked_at)
                .where(SceneTemplate.id == scene_id)
                .execution_options(populate_existing=True)
            )
        ).scalar_one()

    once = await _block(client, admin, scene["id"], True)
    stamped = await blocked_at()
    twice = await _block(client, admin, scene["id"], True)
    still = await blocked_at()
    cleared = await _block(client, admin, scene["id"], False)
    cleared_again = await _block(client, admin, scene["id"], False)
    not_bool = await _block(client, admin, scene["id"], "true")

    assert once.status_code == 200, once.text
    assert set(once.json()) == ITEM_KEYS
    assert once.json()["blocked"] is True
    assert stamped is not None
    assert twice.status_code == 200 and twice.json()["blocked"] is True
    assert still == stamped
    assert cleared.status_code == 200 and cleared.json()["blocked"] is False
    assert cleared_again.status_code == 200 and cleared_again.json()["blocked"] is False
    assert await blocked_at() is None
    assert not_bool.status_code == 400


async def test_block_systemOrMissingId_404(client: AsyncClient, db_session: AsyncSession) -> None:
    admin = await _admin(client, db_session, "uscene.admin.404@example.com")
    system_id = await create_template(db_session, "Systemowa")

    responses = [
        await _block(client, admin, scene_id, True) for scene_id in (system_id, str(uuid.uuid4()))
    ]

    assert [response.status_code for response in responses] == [404, 404]
    assert [response.json()["message"] for response in responses] == [NOT_FOUND] * 2
    row = await db_session.get(SceneTemplate, uuid.UUID(system_id))
    assert row is not None and row.blocked_at is None


async def test_block_ownerEditorPut_thenBlocked409(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    admin = await _admin(client, db_session, "uscene.admin.editor@example.com")
    owner, _ = await register(client, "uscene.admin.editor.owner@example.com", "GUEST")
    scene = await _created(client, owner, "Edytowana")

    blocked = await _block(client, admin, scene["id"], True)
    saved = await client.put(
        f"/api/scenes/{scene['id']}", json=_put_body(scene, name="Nowa"), headers=auth(owner)
    )
    reloaded = await client.get(f"/api/scenes/{scene['id']}", headers=auth(owner))

    assert blocked.status_code == 200, blocked.text
    assert saved.status_code == 409, saved.text
    assert saved.json()["message"] == BLOCKED_MESSAGE
    assert reloaded.json()["blocked"] is True
    assert reloaded.json()["name"] == "Edytowana"
    assert reloaded.json()["updated_at"] != scene["updated_at"]


async def test_adminUserScenes_nonAdmin_403(client: AsyncClient, db_session: AsyncSession) -> None:
    owner, _ = await register(client, "uscene.admin.403@example.com", "GUEST")
    scene = await _created(client, owner, "Moja")

    listed = await client.get(BASE, headers=auth(owner))
    blocked = await _block(client, auth(owner), scene["id"], True)
    anonymous = await client.get(BASE)

    assert listed.status_code == 403
    assert blocked.status_code == 403
    assert anonymous.status_code == 401


async def test_adminUnblock_restoresRenderingAndOwnerEditing(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    admin = await _admin(client, db_session, "uscene.admin.unblock@example.com")
    owner, _ = await register(client, "uscene.admin.unblock.owner@example.com")
    group = await create_group(client, owner, "Krąg Odblokowany")
    scene = await _created(client, owner, "Odblokowana")
    default_id = await create_template(db_session, "Domyślna przy blokadzie")
    await set_default(db_session, default_id)
    assigned = await patch_scene(client, owner, group, scene["id"])
    assert assigned.status_code == 200, assigned.text

    assert (await _block(client, admin, scene["id"], True)).status_code == 200
    while_blocked = await client.get(f"/api/groups/{group['id']}", headers=auth(owner))
    assert (await _block(client, admin, scene["id"], False)).status_code == 200
    restored = await client.get(f"/api/groups/{group['id']}", headers=auth(owner))
    current = await client.get(f"/api/scenes/{scene['id']}", headers=auth(owner))
    saved = await client.put(
        f"/api/scenes/{scene['id']}",
        json=_put_body(current.json(), name="Po odblokowaniu"),
        headers=auth(owner),
    )

    assert while_blocked.json()["scene_template_id"] == scene["id"]
    assert while_blocked.json()["scene"]["id"] == default_id
    assert restored.json()["scene"]["id"] == scene["id"]
    assert saved.status_code == 200, saved.text
    assert saved.json()["name"] == "Po odblokowaniu"
