"""Deleting an own scene (`DELETE /api/scenes/{id}`): the foreign keys detach
every group and term using it, so a term falls back to its group's scene and
a group to the admin default; both image prefixes go to the outbox in one
row; a blocked scene can still be deleted; a foreign one is a 404; a group
save racing the delete ends in a 400, 409 or 200, never a 500."""

from __future__ import annotations

import asyncio
import uuid

from httpx import AsyncClient
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession
from sqlalchemy.orm.exc import StaleDataError

from app.groups import service as groups_service
from app.groups.models import Group, GroupRole, Leadership
from app.groups.schemas import UpdateGroupRequest
from app.party.models import Party, PartyType
from app.scenes import service as scenes_service
from app.scenes.models import SceneCategory, SceneTemplate
from tests.fake_storage import FakeStorage
from tests.test_group_scenes import auth, create_group, create_template, register, set_default
from tests.test_scene_template_uploads import _png, _prefix, _staged_keys
from tests.test_scene_templates_api import LAYOUT
from tests.test_term_scenes import _create_term
from tests.test_user_scene_uploads import _block, _upload
from tests.test_user_scenes_api import _assign, _created

BASE = "/api/scenes"


async def test_deleteScene_usedByTermAndGroup_termFallsBackToGroup_groupToDefault(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "uscene.delete.used@example.com")
    default_id = await create_template(db_session, "Domyślna")
    await set_default(db_session, default_id)
    group_scene_id = await create_template(db_session, "Grupowa")
    scene = await _created(client, token, "Do usunięcia")
    with_group_scene = await create_group(client, token, "Krąg ze sceną")
    second = await client.post(
        "/api/groups/mine/new", json={"name": "Krąg z moją sceną"}, headers=auth(token)
    )
    assert second.status_code == 201, second.text
    with_own_scene = second.json()
    await _assign(db_session, "groups", with_group_scene["id"], group_scene_id)
    await _assign(db_session, "groups", with_own_scene["id"], scene["id"])
    term = await _create_term(client, token, with_group_scene["id"], 3)
    assert term.status_code == 201, term.text
    term_id = term.json()["id"]
    await _assign(db_session, "terms", term_id, scene["id"])
    used = await client.get(f"{BASE}/{scene['id']}", headers=auth(token))

    deleted = await client.delete(f"{BASE}/{scene['id']}", headers=auth(token))

    assert used.json()["usage"] == {"groups": 1, "terms": 1}
    assert deleted.status_code == 204, deleted.text
    got_term = await client.get(f"/api/terms/{term_id}", headers=auth(token))
    got_group = await client.get(f"/api/groups/{with_own_scene['id']}", headers=auth(token))
    assert got_term.json()["scene_template_id"] is None
    assert got_term.json()["scene"]["id"] == group_scene_id
    assert got_group.json()["scene_template_id"] is None
    assert got_group.json()["scene"]["id"] == default_id
    assert await db_session.get(SceneTemplate, uuid.UUID(scene["id"])) is None
    gone = await client.get(f"{BASE}/{scene['id']}", headers=auth(token))
    assert gone.status_code == 404


async def test_deleteScene_withBothImages_oneOutboxRowBothPrefixes(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "uscene.delete.images@example.com", "GUEST")
    scene = await _created(client, token, "Z obrazami")
    background = await _upload(client, token, scene["id"], "background", _png(1))
    avatar = await _upload(client, token, scene["id"], "avatar", _png(2))
    background_prefix = _prefix(background.json()["background"]["url"])
    avatar_prefix = _prefix(avatar.json()["avatar"]["url"])

    deleted = await client.delete(f"{BASE}/{scene['id']}", headers=auth(token))

    assert deleted.status_code == 204, deleted.text
    assert await _staged_keys(db_session) == [
        [
            f"{background_prefix}/w1600.webp",
            f"{background_prefix}/w400.webp",
            f"{avatar_prefix}/w1600.webp",
            f"{avatar_prefix}/w400.webp",
        ]
    ]


async def test_deleteScene_blocked_204(
    client: AsyncClient, db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    token, _ = await register(client, "uscene.delete.blocked@example.com", "GUEST")
    other, _ = await register(client, "uscene.delete.other@example.com", "GUEST")
    scene = await _created(client, token, "Zablokowana")
    await _block(db_session, scene["id"])
    foreign = await _created(client, other, "Cudza")
    system_id = await create_template(db_session, "Systemowa")

    deleted = await client.delete(f"{BASE}/{scene['id']}", headers=auth(token))
    refused = [
        await client.delete(f"{BASE}/{scene_id}", headers=auth(token))
        for scene_id in (foreign["id"], system_id)
    ]

    assert deleted.status_code == 204, deleted.text
    assert await _staged_keys(db_session) == []
    for response in refused:
        assert response.status_code == 404, response.text
        assert response.json()["message"] == "Nie znaleziono sceny."
    assert await db_session.get(SceneTemplate, uuid.UUID(foreign["id"])) is not None


async def test_deleteVsGroupSave_twoSessions_noServerError(engine: AsyncEngine) -> None:
    """The delete holds the referencing group rows (its first lock step) while
    two saves wait on them: one keeps the scene, one assigns it. Once the
    delete commits, each save meets a detached row and a missing template,
    so it ends as the R12 400 (or a 409 or 200), never a 500. Committed rows
    are removed in `finally` (scenes, then leaderships, roles, groups and
    parties)."""
    group_ids: list[uuid.UUID] = []
    async with AsyncSession(engine, expire_on_commit=False) as seed:
        party = Party(party_type=PartyType.PERSON)
        seed.add(party)
        await seed.commit()
        party_id = party.id
    try:
        async with AsyncSession(engine, expire_on_commit=False) as seed:
            keeping = await groups_service.create_own_circle(seed, party_id, "Krąg Wyścigu")
            assigning = await groups_service.create_additional_circle(
                seed, party_id, "Krąg Wyścigu Drugi"
            )
            group_ids = [keeping.id, assigning.id]
            scene = SceneTemplate(
                name="Ścigana", category=SceneCategory.BASIC, layout=LAYOUT, owner_party_id=party_id
            )
            seed.add(scene)
            await seed.flush()
            scene_id = scene.id
            await seed.execute(
                update(Group).where(Group.id == keeping.id).values(scene_template_id=scene_id)
            )
            await seed.commit()

        async with (
            AsyncSession(engine) as deleter,
            AsyncSession(engine) as first,
            AsyncSession(engine) as second,
        ):
            await deleter.execute(
                select(Group.id)
                .where(Group.id.in_(group_ids))
                .order_by(Group.id)
                .with_for_update(key_share=True)
            )
            saves = [
                asyncio.create_task(
                    groups_service.update_group(
                        session,
                        group_id,
                        party_id,
                        UpdateGroupRequest(name=name, scene_template_id=scene_id),
                    )
                )
                for session, group_id, name in (
                    (first, keeping.id, "Krąg Wyścigu"),
                    (second, assigning.id, "Krąg Wyścigu Drugi"),
                )
            ]
            await asyncio.sleep(0.5)
            assert not any(save.done() for save in saves)

            await scenes_service.delete_my_scene(deleter, scene_id, party_id)
            results = await asyncio.gather(*saves, return_exceptions=True)

        for result in results:
            if isinstance(result, ValueError):
                assert str(result) == "Wybierz scenę systemową albo jedną ze swoich scen."
            else:
                assert isinstance(result, Group | StaleDataError), result
        async with AsyncSession(engine) as check:
            assert await check.get(SceneTemplate, scene_id) is None
            stored = await check.scalars(
                select(Group.scene_template_id).where(Group.id.in_(group_ids))
            )
            assert set(stored) == {None}
    finally:
        async with AsyncSession(engine) as cleanup:
            await cleanup.execute(
                delete(SceneTemplate).where(SceneTemplate.owner_party_id == party_id)
            )
            group_party_ids = list(
                await cleanup.scalars(select(Group.party_id).where(Group.id.in_(group_ids)))
            )
            await cleanup.execute(delete(Leadership).where(Leadership.to_group_id.in_(group_ids)))
            await cleanup.execute(delete(GroupRole).where(GroupRole.party_id == party_id))
            await cleanup.execute(delete(Group).where(Group.id.in_(group_ids)))
            await cleanup.execute(delete(Party).where(Party.id.in_([party_id, *group_party_ids])))
            await cleanup.commit()
        await engine.dispose()
