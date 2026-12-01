"""Term scenes: inheritance from the group (term → group → admin default),
overrides, `null` back to inheriting, the public term and `/access`
(`viewer_party_id`) and the constant statement count of a group's terms,
customized ones included."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.core import clock
from tests.conftest import count_queries, create_location
from tests.test_group_scenes import (
    SCENE_KEYS,
    UNPUBLISHED_MESSAGE,
    auth,
    create_group,
    create_template,
    patch_scene,
    register,
)
from tests.test_scene_privacy import customize_group, seed_scene_media


async def _create_term(
    client: AsyncClient, token: str, group_id: str, days: int = 7, **fields: Any
) -> Any:
    return await client.post(
        "/api/terms",
        json={
            "group_id": group_id,
            "occurs_on": (clock.local_now() + timedelta(days=days)).isoformat(),
            "location_id": await create_location(client, auth(token)),
            **fields,
        },
        headers=auth(token),
    )


async def test_createTerm_withoutScene_inheritsGroupScene_groupChangeReachesInheritingOnly(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "tscene.inherit@example.com")
    group = await create_group(client, token, "Krąg Dziedziczenia")
    first_id = await create_template(db_session, "Ognisko")
    second_id = await create_template(db_session, "Boisko")
    override_id = await create_template(db_session, "Klasa")
    assert (await patch_scene(client, token, group, first_id)).status_code == 200

    inheriting = await _create_term(client, token, group["id"])
    overriding = await _create_term(client, token, group["id"], 8, scene_template_id=override_id)
    assert (await patch_scene(client, token, group, second_id)).status_code == 200
    inheriting_after = await client.get(
        f"/api/terms/{inheriting.json()['id']}", headers=auth(token)
    )
    overriding_after = await client.get(
        f"/api/terms/{overriding.json()['id']}", headers=auth(token)
    )

    assert inheriting.status_code == 201, inheriting.text
    assert inheriting.json()["scene_template_id"] is None
    assert inheriting.json()["scene"]["id"] == first_id
    assert set(inheriting.json()["scene"]) == SCENE_KEYS
    assert inheriting_after.json()["scene_template_id"] is None
    assert inheriting_after.json()["scene"]["id"] == second_id
    assert overriding_after.json()["scene_template_id"] == override_id
    assert overriding_after.json()["scene"]["id"] == override_id


async def test_updateTerm_overrideUnpublishedAndNull_followTheRules(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "tscene.override@example.com")
    group = await create_group(client, token, "Krąg Nadpisania")
    group_scene_id = await create_template(db_session, "Grupowa")
    override_id = await create_template(db_session, "Termin")
    draft_id = await create_template(db_session, "Szkic", published=False)
    assert (await patch_scene(client, token, group, group_scene_id)).status_code == 200
    term = (await _create_term(client, token, group["id"])).json()
    url = f"/api/terms/{term['id']}"

    rejected_create = await _create_term(client, token, group["id"], 9, scene_template_id=draft_id)
    rejected = await client.patch(url, json={"scene_template_id": draft_id}, headers=auth(token))
    overridden = await client.patch(
        url, json={"scene_template_id": override_id}, headers=auth(token)
    )
    untouched = await client.patch(url, json={"description": "Opis"}, headers=auth(token))
    inherited = await client.patch(url, json={"scene_template_id": None}, headers=auth(token))
    guest_token, _ = await register(client, "tscene.guest@example.com", "GUEST")
    forbidden = await client.patch(
        url, json={"scene_template_id": override_id}, headers=auth(guest_token)
    )

    assert rejected_create.status_code == 400
    assert rejected_create.json()["message"] == UNPUBLISHED_MESSAGE
    assert rejected.status_code == 400
    assert rejected.json()["message"] == UNPUBLISHED_MESSAGE
    assert overridden.status_code == 200, overridden.text
    assert overridden.json()["scene"]["id"] == override_id
    assert untouched.json()["scene_template_id"] == override_id
    assert inherited.json()["scene_template_id"] is None
    assert inherited.json()["scene"]["id"] == group_scene_id
    assert forbidden.status_code == 403


async def test_publicTerm_carriesScene_accessCarriesViewerPartyId(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, party_id = await register(client, "tscene.public@example.com")
    group = await create_group(client, token, "Krąg Publiczny")
    template_id = await create_template(db_session, "Plener")
    term = (await _create_term(client, token, group["id"], scene_template_id=template_id)).json()

    public = await client.get(f"/api/public/groups/{group['id']}?term_id={term['id']}")
    anonymous = await client.get(f"/api/public/groups/{group['id']}/access")
    organizer = await client.get(f"/api/public/groups/{group['id']}/access", headers=auth(token))

    assert public.status_code == 200
    assert public.json()["term"]["scene_template_id"] == template_id
    assert public.json()["term"]["scene"]["id"] == template_id
    assert set(public.json()["term"]["scene"]) == SCENE_KEYS
    assert anonymous.json()["access"]["viewer_party_id"] is None
    assert organizer.json()["access"]["viewer_party_id"] == party_id
    assert organizer.json()["group"]["term"]["scene"]["id"] == template_id


async def test_listGroupTerms_scenes_queryCountIndependentOfTermCount(
    client: AsyncClient, engine: AsyncEngine, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "tscene.count@example.com")
    group = await create_group(client, token, "Krąg Liczenia")
    group_scene_id = await create_template(db_session, "Grupowa")
    override_id = await create_template(db_session, "Nadpisana")
    assert (await patch_scene(client, token, group, group_scene_id)).status_code == 200
    await customize_group(db_session, group["id"], "tscene-count")
    await _create_term(client, token, group["id"], 1)
    url = f"/api/groups/{group['id']}/terms"

    with count_queries(engine) as one_term_statements:
        one = await client.get(url, headers=auth(token))
    await _create_term(client, token, group["id"], 2, scene_template_id=override_id)
    customized = await _create_term(client, token, group["id"], 3)
    await seed_scene_media(
        db_session, "SCENE_AVATAR", "media/tscene-count/term-av", term_id=customized.json()["id"]
    )
    await db_session.commit()
    with count_queries(engine) as three_term_statements:
        three = await client.get(url, headers=auth(token))

    assert one.json()["items"][0]["scene"]["id"] == group_scene_id
    scenes = sorted(row["scene"]["id"] for row in three.json()["items"])
    assert scenes == sorted([group_scene_id, group_scene_id, override_id])
    assert sorted(row["scene"]["customized"] for row in three.json()["items"]) == [
        False,
        True,
        True,
    ]
    assert len(three_term_statements) == len(one_term_statements)
