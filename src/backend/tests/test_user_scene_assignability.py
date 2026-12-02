"""Owner-aware assignability (R12): a group or term may be given a published
system scene or one of the caller's own unblocked scenes; the row's current
scene may always be kept (an unpublished, blocked or another organizer's
one), but never reused elsewhere."""

from __future__ import annotations

import uuid
from typing import Any

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import clock
from app.groups import service as groups_service
from tests.test_group_scenes import auth, create_group, create_template, patch_scene, register
from tests.test_term_scenes import _create_term
from tests.test_user_scene_uploads import _block
from tests.test_user_scenes_api import _created

NOT_ASSIGNABLE = "Wybierz scenę systemową albo jedną ze swoich scen."


async def _patch_term(client: AsyncClient, token: str, term_id: str, scene_id: str | None) -> Any:
    return await client.patch(
        f"/api/terms/{term_id}", json={"scene_template_id": scene_id}, headers=auth(token)
    )


def _refused(response: Any) -> None:
    assert response.status_code == 400, response.text
    assert response.json()["message"] == NOT_ASSIGNABLE


async def test_ownScene_assignOnGroupUpdateTermCreateTermUpdate_ok(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "assign.own@example.com")
    group = await create_group(client, token, "Krąg Własny")
    scene = await _created(client, token, "Moja scena")
    plain_term = await _create_term(client, token, group["id"], 3)
    assert plain_term.status_code == 201, plain_term.text

    on_group = await patch_scene(client, token, group, scene["id"])
    created = await _create_term(client, token, group["id"], 4, scene_template_id=scene["id"])
    on_term = await _patch_term(client, token, plain_term.json()["id"], scene["id"])

    assert on_group.status_code == 200, on_group.text
    assert on_group.json()["scene"]["id"] == scene["id"]
    assert on_group.json()["scene"]["is_user_scene"] is True
    assert created.status_code == 201, created.text
    assert created.json()["scene_template_id"] == scene["id"]
    assert on_term.status_code == 200, on_term.text
    assert on_term.json()["scene"]["id"] == scene["id"]


async def test_foreignScene_assign_400(client: AsyncClient, db_session: AsyncSession) -> None:
    token, _ = await register(client, "assign.foreign@example.com")
    other, _ = await register(client, "assign.foreign.owner@example.com", "GUEST")
    group = await create_group(client, token, "Krąg Cudzej Sceny")
    foreign = await _created(client, other, "Cudza scena")
    term = await _create_term(client, token, group["id"], 3)
    assert term.status_code == 201, term.text

    on_group = await patch_scene(client, token, group, foreign["id"])
    created = await _create_term(client, token, group["id"], 4, scene_template_id=foreign["id"])
    on_term = await _patch_term(client, token, term.json()["id"], foreign["id"])
    unknown = await patch_scene(client, token, group, str(uuid.uuid4()))

    for response in (on_group, created, on_term, unknown):
        _refused(response)
    fetched = await client.get(f"/api/groups/{group['id']}", headers=auth(token))
    assert fetched.json()["scene_template_id"] is None


async def test_coOrganizer_currentForeignScene_keepAndReplaceOk_reuseElsewhere400(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    founder, _ = await register(client, "assign.co.founder@example.com")
    successor, successor_party = await register(client, "assign.co.successor@example.com")
    successor_group = await create_group(client, successor, "Krąg Następcy")
    group = await create_group(client, founder, "Krąg Założyciela")
    scene = await _created(client, founder, "Scena założyciela")
    system_id = await create_template(db_session, "Systemowa")
    assert (await patch_scene(client, founder, group, scene["id"])).status_code == 200
    term = await _create_term(client, founder, group["id"], 3, scene_template_id=scene["id"])
    assert term.status_code == 201, term.text
    await groups_service.assign_leadership(
        db_session, uuid.UUID(group["id"]), uuid.UUID(successor_party), clock.local_now().date()
    )
    await db_session.commit()

    kept_group = await patch_scene(client, successor, group, scene["id"])
    kept_term = await _patch_term(client, successor, term.json()["id"], scene["id"])
    reused_group = await patch_scene(client, successor, successor_group, scene["id"])
    reused_term = await _create_term(
        client, successor, group["id"], 4, scene_template_id=scene["id"]
    )
    replaced = await patch_scene(client, successor, group, system_id)

    assert kept_group.status_code == 200, kept_group.text
    assert kept_group.json()["scene"]["id"] == scene["id"]
    assert kept_term.status_code == 200, kept_term.text
    _refused(reused_group)
    _refused(reused_term)
    assert replaced.status_code == 200, replaced.text
    assert replaced.json()["scene_template_id"] == system_id
    _refused(await patch_scene(client, successor, group, scene["id"]))


async def test_blockedOwnScene_newAssign400_keepCurrentOk(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "assign.blocked@example.com")
    group = await create_group(client, token, "Krąg Zablokowany")
    scene = await _created(client, token, "Zablokowana scena")
    assert (await patch_scene(client, token, group, scene["id"])).status_code == 200
    term = await _create_term(client, token, group["id"], 3, scene_template_id=scene["id"])
    assert term.status_code == 201, term.text
    plain_term = await _create_term(client, token, group["id"], 4)
    assert plain_term.status_code == 201, plain_term.text
    await _block(db_session, scene["id"])

    kept_group = await patch_scene(client, token, group, scene["id"])
    kept_term = await _patch_term(client, token, term.json()["id"], scene["id"])
    created = await _create_term(client, token, group["id"], 5, scene_template_id=scene["id"])
    newly = await _patch_term(client, token, plain_term.json()["id"], scene["id"])

    assert kept_group.status_code == 200, kept_group.text
    assert kept_group.json()["scene_template_id"] == scene["id"]
    assert kept_term.status_code == 200, kept_term.text
    _refused(created)
    _refused(newly)


async def test_unpublishedSystem_ruleUnchanged(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "assign.system@example.com")
    group = await create_group(client, token, "Krąg Systemowy")
    draft_id = await create_template(db_session, "Szkic", published=False)
    published_id = await create_template(db_session, "Opublikowana")

    draft_group = await patch_scene(client, token, group, draft_id)
    draft_term = await _create_term(client, token, group["id"], 3, scene_template_id=draft_id)
    published_term = await _create_term(
        client, token, group["id"], 4, scene_template_id=published_id
    )
    published_group = await patch_scene(client, token, group, published_id)

    _refused(draft_group)
    _refused(draft_term)
    assert published_term.status_code == 201, published_term.text
    assert published_group.status_code == 200, published_group.text
