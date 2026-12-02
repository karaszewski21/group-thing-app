"""User scenes on the read side: a blocked scene falls through term → group →
admin default on every surface (group and term GETs, search tiles, the
organization page), the blocked filter sits in its own alias so it never
auto-correlates with the joined template, and an embedded user scene says
`is_user_scene` without exposing its owner."""

from __future__ import annotations

import json
import uuid
import warnings
from typing import Any

from httpx import AsyncClient
from sqlalchemy import select, text
from sqlalchemy.dialects import postgresql
from sqlalchemy.exc import SAWarning
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql import compiler

from app.groups.infrastructure.scenes_acl import join_scene, resolve_scene, scene_columns
from app.groups.models import Group, Term
from app.scenes.models import SceneCategory, SceneTemplate
from tests.test_group_scenes import (
    SCENE_KEYS,
    auth,
    create_group,
    create_template,
    register,
    set_default,
)
from tests.test_organizer_page import _circle
from tests.test_search_scenes import _avatar, _background_key, _by_kind, _organization, _search
from tests.test_term_scenes import _create_term

_LAYOUT = {
    "total": 1,
    "rest": 0,
    "seat_size": 4.0,
    "organizer": [80.0, 20.0],
    "rest_point": [140.0, 180.0],
    "seats": [[50.0, 100.0]],
}


async def _user_scene(db_session: AsyncSession, owner_party_id: str, name: str) -> str:
    """An unpublished scene owned by `owner_party_id`, with a background."""
    template = SceneTemplate(
        name=name,
        category=SceneCategory.BASIC,
        layout=_LAYOUT,
        background_media_key=f"scenes/{uuid.uuid4()}/background",
        owner_party_id=uuid.UUID(owner_party_id),
    )
    db_session.add(template)
    await db_session.commit()
    return str(template.id)


async def _assign(db_session: AsyncSession, table: str, row_id: str, template_id: str) -> None:
    """Assigns by SQL: the owner-aware assignability arrives separately."""
    await db_session.execute(
        text(f"UPDATE {table} SET scene_template_id = :template WHERE id = :id"),
        {"template": uuid.UUID(template_id), "id": uuid.UUID(row_id)},
    )
    await db_session.commit()


async def _block(db_session: AsyncSession, template_id: str) -> None:
    await db_session.execute(
        text("UPDATE scene_templates SET blocked_at = now() WHERE id = :id"),
        {"id": uuid.UUID(template_id)},
    )
    await db_session.commit()


def test_effectiveTemplateId_compiled_aliasNotAutoCorrelated() -> None:
    statement = join_scene(
        select(Term.id, *scene_columns())
        .select_from(Term)
        .join(Group, Group.id == Term.circle_group_id),
        Group,
        resolve_scene(Term.scene_template_id, Group.scene_template_id),
    )

    with warnings.catch_warnings():
        warnings.simplefilter("error", SAWarning)
        sql = str(
            statement.compile(
                dialect=postgresql.dialect(),
                linting=compiler.COLLECT_CARTESIAN_PRODUCTS | compiler.WARN_LINTING,
            )
        )

    assert sql.count("FROM scene_templates AS assigned_scene") == 2
    assert sql.count("assigned_scene.blocked_at IS NULL") == 2
    assert "LEFT OUTER JOIN scene_templates ON scene_templates.id = coalesce(" in sql


async def test_blockedTermScene_termGet_showsGroupScene(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, party_id = await register(client, "uscene.term@example.com")
    group = await create_group(client, token, "Krąg Blokady Terminu")
    group_scene_id = await create_template(db_session, "Grupowa")
    await _assign(db_session, "groups", group["id"], group_scene_id)
    own_id = await _user_scene(db_session, party_id, "Moja terminowa")
    term_id = (await _create_term(client, token, group["id"], 2)).json()["id"]
    await _assign(db_session, "terms", term_id, own_id)

    before = await client.get(f"/api/terms/{term_id}", headers=auth(token))
    await _block(db_session, own_id)
    after = await client.get(f"/api/terms/{term_id}", headers=auth(token))

    assert before.json()["scene"]["id"] == own_id
    assert after.status_code == 200, after.text
    assert after.json()["scene_template_id"] == own_id
    assert after.json()["scene"]["id"] == group_scene_id


async def test_blockedGroupScene_groupGetSearchAndOrganizationPage_showDefault(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "uscene.group@example.com")
    slug, org_party_id = await _organization(client, token, "Blokowane Żabki")
    group_id = str(await _circle(client, token, "Żabki zablokowane"))
    term_id = (await _create_term(client, token, group_id, 2)).json()["id"]
    default_id = await create_template(db_session, "Domyślna po blokadzie")
    await set_default(db_session, default_id)
    own_id = await _user_scene(db_session, org_party_id, "Żabkowa")
    await _assign(db_session, "groups", group_id, own_id)
    await _block(db_session, own_id)
    expected = _avatar(await _background_key(db_session, default_id))

    group = await client.get(f"/api/groups/{group_id}", headers=auth(token))
    term = await client.get(f"/api/terms/{term_id}", headers=auth(token))
    found = await _search(client, token, "żabki")
    schedule = await client.get(f"/api/public/organizations/{slug}/layout/SCHEDULE")
    group_terms = await client.get(f"/api/public/organizations/{slug}/groups/{group_id}/terms")

    assert group.status_code == 200, group.text
    assert group.json()["scene_template_id"] == own_id
    assert group.json()["scene"]["id"] == default_id
    assert term.json()["scene"]["id"] == default_id
    assert _by_kind(found, "group")[group_id]["scene_avatar"] == expected
    assert _by_kind(found, "term")[term_id]["scene_avatar"] == expected
    tile = next(t for t in schedule.json()["groups"] if t["id"] == group_id)
    assert tile["scene_avatar"] == expected
    assert group_terms.json()["group"]["scene_avatar"] == expected


async def test_userSceneAssigned_embeddedScene_isUserSceneTrueNoOwnerFields(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, party_id = await register(client, "uscene.shape@example.com")
    group = await create_group(client, token, "Krąg Własnej Sceny")
    own_id = await _user_scene(db_session, party_id, "Własna")
    system_id = await create_template(db_session, "Systemowa")
    await _assign(db_session, "groups", group["id"], own_id)
    system_term = (
        await _create_term(client, token, group["id"], 2, scene_template_id=system_id)
    ).json()["id"]
    inheriting_term = (await _create_term(client, token, group["id"], 3)).json()["id"]

    fetched = await client.get(f"/api/groups/{group['id']}", headers=auth(token))
    term = await client.get(f"/api/terms/{system_term}", headers=auth(token))
    public = await client.get(f"/api/public/groups/{group['id']}?term_id={inheriting_term}")

    scene: dict[str, Any] = fetched.json()["scene"]
    assert set(scene) == SCENE_KEYS
    assert scene["id"] == own_id
    assert scene["is_user_scene"] is True
    assert scene["is_published"] is False
    assert party_id not in json.dumps(scene)
    assert term.json()["scene"]["is_user_scene"] is False
    assert public.status_code == 200, public.text
    public_scene = public.json()["term"]["scene"]
    assert set(public_scene) == SCENE_KEYS
    assert public_scene["is_user_scene"] is True
    assert party_id not in json.dumps(public_scene)


async def test_blockedTermScene_searchTermTile_showsGroupSceneAvatar(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "uscene.search.term@example.com")
    _, org_party_id = await _organization(client, token, "Blokowane Wiewiórki")
    group_id = str(await _circle(client, token, "Wiewiórki terminowe"))
    term_id = (await _create_term(client, token, group_id, 2)).json()["id"]
    group_scene_id = await create_template(db_session, "Grupowa wiewiórek")
    await _assign(db_session, "groups", group_id, group_scene_id)
    own_id = await _user_scene(db_session, org_party_id, "Wiewiórkowa")
    await _assign(db_session, "terms", term_id, own_id)

    before = _by_kind(await _search(client, token, "wiewiórki"), "term")[term_id]
    await _block(db_session, own_id)
    after = _by_kind(await _search(client, token, "wiewiórki"), "term")[term_id]

    assert before["scene_avatar"] == _avatar(await _background_key(db_session, own_id))
    assert after["scene_avatar"] == _avatar(await _background_key(db_session, group_scene_id))
