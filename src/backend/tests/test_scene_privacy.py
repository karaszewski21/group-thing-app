"""PRIVATE gating of the organizer's own scene images on the groups reads
(`GET /api/groups/{id}`, `GET /api/groups`, `GET /api/groups/{id}/terms`,
`GET /api/terms/{id}` and the public term view): members and organizers see
them, non-members get the template images with the same custom layout. The
owner rule on the term reads, the organization page tile chain and the
JSONB `None` → SQL NULL mapping the owner rule depends on.

Customizations are seeded through SQL (`custom_*` columns and APPROVED
scene `media` rows); the scene editor API is tested elsewhere."""

from __future__ import annotations

import json
import uuid
from datetime import timedelta
from typing import Any

from httpx import AsyncClient
from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import clock
from app.groups import service
from app.groups.models import Group, Term
from tests.conftest import create_location
from tests.test_group_scenes import (
    SCENE_KEYS,
    auth,
    create_group,
    create_template,
    patch_scene,
    register,
)
from tests.test_organizer_page import _circle, _organization_slug

CUSTOM_LAYOUT: dict[str, Any] = {
    "total": 3,
    "rest": 1,
    "seat_size": 6.0,
    "organizer": [80.0, 20.0],
    "rest_point": [140.0, 180.0],
    "seats": [[40.0, 100.0], [80.0, 100.0], [120.0, 100.0]],
}
OWN_FIT = {"zoom": 2.0, "x": -0.5, "y": 0.25}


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


def url(prefix: str) -> str:
    return f"https://cdn.test/{prefix}/w1600.webp"


async def seed_scene_media(
    db: AsyncSession,
    kind: str,
    key: str,
    *,
    group_id: uuid.UUID | str | None = None,
    term_id: uuid.UUID | str | None = None,
    status: str = "APPROVED",
) -> None:
    """One scene `media` row owned by the target group's party (not
    committed)."""
    owner_group = (
        "(SELECT circle_group_id FROM terms WHERE id = :term)" if group_id is None else ":group"
    )
    await db.execute(
        text(
            "INSERT INTO media (owner_party_id, kind, storage_key, size_bytes, content_sha256, "
            "status, uploaded_by_user_id, scene_group_id, scene_term_id, created_at, updated_at) "
            f"VALUES ((SELECT party_id FROM groups WHERE id = {owner_group}), :kind, :key, 1, "
            ":sha, :status, (SELECT id FROM users LIMIT 1), :group, :term, now(), now())"
        ),
        {
            "kind": kind,
            "key": key,
            "sha": uuid.uuid4().hex * 2,
            "status": status,
            "group": None if group_id is None else uuid.UUID(str(group_id)),
            "term": None if term_id is None else uuid.UUID(str(term_id)),
        },
    )


async def customize_group(
    db: AsyncSession,
    group_id: uuid.UUID | str,
    prefix: str,
    *,
    avatar: bool = True,
    visibility: str | None = None,
) -> None:
    """The group's own layout, background (with fit and dim) and, `avatar`,
    avatar; committed. Keys are `media/<prefix>/bg` and `media/<prefix>/av`."""
    await db.execute(
        text(
            "UPDATE groups SET custom_layout = CAST(:layout AS jsonb), "
            "custom_background_fit = CAST(:fit AS jsonb), custom_background_dim = 40, "
            "visibility = COALESCE(:visibility, visibility) WHERE id = :id"
        ),
        {
            "id": uuid.UUID(str(group_id)),
            "layout": json.dumps(CUSTOM_LAYOUT),
            "fit": json.dumps(OWN_FIT),
            "visibility": visibility,
        },
    )
    await seed_scene_media(db, "SCENE_BACKGROUND", f"media/{prefix}/bg", group_id=group_id)
    if avatar:
        await seed_scene_media(db, "SCENE_AVATAR", f"media/{prefix}/av", group_id=group_id)
    await db.commit()


async def _private_customized_group(
    client: AsyncClient, db_session: AsyncSession, prefix: str
) -> tuple[str, str, str, str]:
    """`(organizer token, group id, template background key, term id)` of a
    PRIVATE group on a template, customized, with one inheriting term."""
    token, _ = await register(client, f"{prefix}.org@example.com")
    group = await create_group(client, token, f"Krąg {prefix}")
    template_id = await create_template(db_session, f"Szablon {prefix}")
    assert (await patch_scene(client, token, group, template_id)).status_code == 200
    term = await _create_term(client, token, group["id"])
    assert term.status_code == 201, term.text
    await customize_group(db_session, group["id"], prefix, visibility="PRIVATE")
    template_key = (
        await db_session.execute(
            text("SELECT background_media_key FROM scene_templates WHERE id = :id"),
            {"id": uuid.UUID(template_id)},
        )
    ).scalar_one()
    return token, group["id"], template_key, term.json()["id"]


async def _authenticated_scenes(
    client: AsyncClient, token: str, group_id: str, term_id: str
) -> list[dict[str, Any]]:
    """The scene of each authenticated groups read (L8)."""
    headers = auth(token)
    group = await client.get(f"/api/groups/{group_id}", headers=headers)
    groups = await client.get("/api/groups", headers=headers)
    terms = await client.get(f"/api/groups/{group_id}/terms", headers=headers)
    term = await client.get(f"/api/terms/{term_id}", headers=headers)
    for response in (group, groups, terms, term):
        assert response.status_code == 200, response.text
    [listed] = [row for row in groups.json() if row["id"] == group_id]
    [term_row] = terms.json()["items"]
    return [group.json()["scene"], listed["scene"], term_row["scene"], term.json()["scene"]]


async def test_privateGroup_memberAndOrganizer_ownImagesOnEveryGroupsRead(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, group_id, _, term_id = await _private_customized_group(client, db_session, "spm")
    member_token, member_party = await register(client, "spm.member@example.com", "GUEST")
    await service.add_active_membership(db_session, uuid.UUID(group_id), uuid.UUID(member_party))
    await db_session.commit()

    for viewer in (token, member_token):
        scenes = await _authenticated_scenes(client, viewer, group_id, term_id)
        access = await client.get(
            f"/api/public/groups/{group_id}/access?term_id={term_id}", headers=auth(viewer)
        )
        scenes.append(access.json()["group"]["term"]["scene"])
        for scene in scenes:
            assert set(scene) == SCENE_KEYS
            assert scene["layout"]["seat_size"] == 6.0
            assert scene["background"]["url"] == url("media/spm/bg")
            assert scene["background_fit"] == OWN_FIT
            assert scene["background_dim"] == 40
            assert scene["avatar"]["url"] == url("media/spm/av")
            assert scene["customized"] is True


async def test_privateGroup_nonMemberAndAnonymous_templateImagesSameLayout(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    _, group_id, template_key, term_id = await _private_customized_group(client, db_session, "spn")
    outsider_token, _ = await register(client, "spn.outsider@example.com", "GUEST")

    scenes = await _authenticated_scenes(client, outsider_token, group_id, term_id)
    anonymous = await client.get(f"/api/public/groups/{group_id}?term_id={term_id}")
    outsider_view = await client.get(
        f"/api/public/groups/{group_id}/access?term_id={term_id}", headers=auth(outsider_token)
    )

    for scene in scenes:
        assert set(scene) == SCENE_KEYS
        assert scene["layout"]["seat_size"] == 6.0
        assert scene["background"]["url"] == url(template_key)
        assert scene["background_dim"] == 0
        assert scene["avatar"]["url"] == url(template_key)
        assert scene["customized"] is True
    assert "media/spn" not in json.dumps(scenes)
    assert anonymous.json()["term"] is None
    assert outsider_view.json()["group"]["term"] is None


async def test_publicGroup_anonymousPublicTermView_ownImages(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "spp.org@example.com")
    group = await create_group(client, token, "Krąg spp")
    term = (await _create_term(client, token, group["id"])).json()
    await customize_group(db_session, group["id"], "spp", avatar=False)

    public = await client.get(f"/api/public/groups/{group['id']}?term_id={term['id']}")

    scene = public.json()["term"]["scene"]
    assert scene["id"] is None and scene["layout"]["seat_size"] == 6.0
    assert scene["background"]["url"] == url("media/spp/bg")
    assert scene["avatar"]["url"] == url("media/spp/bg")
    assert scene["avatar"]["fit"] == OWN_FIT
    assert scene["customized"] is True


async def test_termScenes_inheritingShowsCustomizedGroup_ownTemplateOwnsScene(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "spo.org@example.com")
    group = await create_group(client, token, "Krąg spo")
    group_template = await create_template(db_session, "Grupowa spo")
    term_template = await create_template(db_session, "Terminowa spo")
    assert (await patch_scene(client, token, group, group_template)).status_code == 200
    inheriting = (await _create_term(client, token, group["id"])).json()
    pinned = (
        await _create_term(client, token, group["id"], 8, scene_template_id=term_template)
    ).json()
    await customize_group(db_session, group["id"], "spo")

    inheriting_scene = (
        await client.get(f"/api/terms/{inheriting['id']}", headers=auth(token))
    ).json()["scene"]
    pinned_scene = (await client.get(f"/api/terms/{pinned['id']}", headers=auth(token))).json()[
        "scene"
    ]

    assert inheriting_scene["id"] == group_template
    assert inheriting_scene["background"]["url"] == url("media/spo/bg")
    assert inheriting_scene["customized"] is True
    assert pinned_scene["id"] == term_template
    assert pinned_scene["layout"]["seat_size"] == 4.0
    assert "media/spo" not in json.dumps(pinned_scene)
    assert pinned_scene["customized"] is False


async def test_organizationPage_publicGroupTile_ownAvatarThenOwnBackground(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "spt.org@example.com")
    slug = await _organization_slug(client, token, "Organizacja spt")
    with_avatar = await _circle(client, token, "Z awatarem")
    background_only = await _circle(client, token, "Z tłem")
    await customize_group(db_session, with_avatar, "spt-av")
    await customize_group(db_session, background_only, "spt-bg", avatar=False)

    response = await client.get(f"/api/public/organizations/{slug}/layout/SCHEDULE")

    assert response.status_code == 200, response.text
    tiles = {tile["id"]: tile["scene_avatar"] for tile in response.json()["groups"]}
    assert tiles[str(with_avatar)]["url"] == url("media/spt-av/av")
    assert tiles[str(with_avatar)]["fit"] is None
    assert tiles[str(background_only)]["url"] == url("media/spt-bg/bg")
    assert tiles[str(background_only)]["fit"] == OWN_FIT


async def test_customColumns_noneViaOrmAndCore_storedAsSqlNull_termInheritsAgain(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "spj.org@example.com")
    group = await create_group(client, token, "Krąg spj")
    by_orm = (await _create_term(client, token, group["id"])).json()
    by_core = (await _create_term(client, token, group["id"], 8)).json()
    await customize_group(db_session, group["id"], "spj")
    for term_id in (by_orm["id"], by_core["id"]):
        await db_session.execute(
            text(
                "UPDATE terms SET custom_layout = CAST(:layout AS jsonb), "
                "custom_background_fit = CAST(:fit AS jsonb) WHERE id = :id"
            ),
            {"id": uuid.UUID(term_id), "layout": json.dumps(CUSTOM_LAYOUT), "fit": "{}"},
        )
    await db_session.commit()

    term = await db_session.get(Term, uuid.UUID(by_orm["id"]))
    assert term is not None
    term.custom_layout = None
    term.custom_background_fit = None
    await db_session.execute(
        update(Term)
        .where(Term.id == uuid.UUID(by_core["id"]))
        .values(custom_layout=None, custom_background_fit=None)
    )
    await db_session.execute(
        update(Group).where(Group.id == uuid.UUID(group["id"])).values(custom_background_fit=None)
    )
    await db_session.commit()

    nulls = (
        (
            await db_session.execute(
                select(Term.custom_layout.is_(None) & Term.custom_background_fit.is_(None)).where(
                    Term.id.in_([uuid.UUID(by_orm["id"]), uuid.UUID(by_core["id"])])
                )
            )
        )
        .scalars()
        .all()
    )
    group_fit_null = await db_session.scalar(
        select(Group.custom_background_fit.is_(None)).where(Group.id == uuid.UUID(group["id"]))
    )
    assert nulls == [True, True]
    assert group_fit_null is True
    for term_id in (by_orm["id"], by_core["id"]):
        scene = (await client.get(f"/api/terms/{term_id}", headers=auth(token))).json()["scene"]
        assert scene["background"]["url"] == url("media/spj/bg")
        assert scene["customized"] is True
