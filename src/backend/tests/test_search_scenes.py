"""Scene and image data of the search tiles and the organization page group
tiles: the term avatar (term → group → admin default → none), the group
avatar, the APPROVED event banner, the organization's newest APPROVED logo
and cover, parity with the term's own scene and of the admin default
across every surface, assigned templates kept after unpublishing, and
statement counts that do not grow with scenes or images."""

from __future__ import annotations

import uuid
from typing import Any

from httpx import AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.events.models import EventBanner
from app.groups.models import Group
from app.media.models import Media, MediaKind
from app.moderation.status import ModerationStatus
from app.scenes.models import SceneCategory, SceneTemplate
from tests.conftest import count_queries
from tests.test_group_scenes import (
    auth,
    create_group,
    create_template,
    patch_scene,
    register,
    set_default,
    set_published,
)
from tests.test_media_queries import _uploader_id, create_and_save_media
from tests.test_organizer_page import _circle, _event, _in_days, _term
from tests.test_term_scenes import _create_term

CDN = "https://cdn.test"


def _avatar(key: str) -> dict[str, Any]:
    return {"url": f"{CDN}/{key}/w1600.webp", "thumb_url": f"{CDN}/{key}/w400.webp", "fit": None}


async def _background_key(db_session: AsyncSession, template_id: str) -> str:
    template = await db_session.get(SceneTemplate, uuid.UUID(template_id))
    assert template is not None and template.background_media_key is not None
    return template.background_media_key


async def _avatar_template(db_session: AsyncSession, name: str) -> tuple[str, str]:
    """A template with an uploaded avatar besides its background."""
    avatar_key = f"scenes/{uuid.uuid4()}/avatar"
    template = SceneTemplate(
        name=name,
        category=SceneCategory.BASIC,
        layout={
            "total": 1,
            "rest": 0,
            "seat_size": 4.0,
            "organizer": [80.0, 20.0],
            "rest_point": [140.0, 180.0],
            "seats": [[50.0, 100.0]],
        },
        background_media_key=f"scenes/{uuid.uuid4()}/background",
        avatar_media_key=avatar_key,
        is_published=True,
    )
    db_session.add(template)
    await db_session.commit()
    return str(template.id), avatar_key


async def _scene_media(
    db_session: AsyncSession,
    group_id: str,
    kind: MediaKind,
    status: ModerationStatus = ModerationStatus.APPROVED,
    *,
    term_id: str | None = None,
) -> str:
    """An organizer's scene image of the group, or of its term with
    `term_id`, owned by the group's party; returns its storage key."""
    group = await db_session.get(Group, uuid.UUID(group_id))
    assert group is not None
    media = Media(
        owner_party_id=group.party_id,
        kind=kind,
        storage_key=f"media/{group.party_id}/{uuid.uuid4()}",
        size_bytes=1000,
        content_sha256=uuid.uuid4().hex * 2,
        status=status,
        uploaded_by_user_id=await _uploader_id(db_session),
        scene_group_id=None if term_id else group.id,
        scene_term_id=uuid.UUID(term_id) if term_id else None,
    )
    db_session.add(media)
    await db_session.flush()
    return media.storage_key


async def _group_fit(db_session: AsyncSession, group_id: str, fit: dict[str, float]) -> None:
    await db_session.execute(
        update(Group).where(Group.id == uuid.UUID(group_id)).values(custom_background_fit=fit)
    )


async def _search(client: AsyncClient, token: str | None, q: str) -> list[dict[str, Any]]:
    response = await client.get(
        "/api/public/search",
        params={"q": q, "mode": "events", "scope": "all"},
        headers=auth(token) if token else {},
    )
    assert response.status_code == 200, response.text
    items: list[dict[str, Any]] = response.json()["items"]
    return items


def _by_kind(items: list[dict[str, Any]], kind: str) -> dict[str, dict[str, Any]]:
    return {item["id"]: item["meta"] for item in items if item["kind"] == kind}


async def _organization(client: AsyncClient, token: str, name: str) -> tuple[str, str]:
    created = await client.post("/api/organizations/mine", json={"name": name}, headers=auth(token))
    assert created.status_code == 201, created.text
    return created.json()["slug"], created.json()["party_id"]


async def _banner(db_session: AsyncSession, event_id: str, status: ModerationStatus) -> str:
    banner = EventBanner(
        event_id=uuid.UUID(event_id),
        storage_key=f"events/{event_id}/banner/{uuid.uuid4()}",
        size_bytes=1000,
        content_sha256=uuid.uuid4().hex * 2,
        status=status,
    )
    db_session.add(banner)
    await db_session.flush()
    return banner.storage_key


async def test_searchTerm_sceneAvatar_overrideGroupDefaultAndNone(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "sscene.term@example.com")
    group = await create_group(client, token, "Kwakwaczki")
    override_id, avatar_key = await _avatar_template(db_session, "Nadpisana")
    group_scene_id = await create_template(db_session, "Grupowa")
    default_id = await create_template(db_session, "Domyślna")
    none_term = (await _create_term(client, token, group["id"], 1)).json()["id"]

    before = _by_kind(await _search(client, token, "kwakwaczki"), "term")
    await set_default(db_session, default_id)
    defaulted = _by_kind(await _search(client, token, "kwakwaczki"), "term")
    assert (await patch_scene(client, token, group, group_scene_id)).status_code == 200
    override_term = (
        await _create_term(client, token, group["id"], 2, scene_template_id=override_id)
    ).json()["id"]
    after = _by_kind(await _search(client, token, "kwakwaczki"), "term")

    assert before[none_term]["scene_avatar"] is None
    assert defaulted[none_term]["scene_avatar"] == _avatar(
        await _background_key(db_session, default_id)
    )
    assert after[none_term]["scene_avatar"] == _avatar(
        await _background_key(db_session, group_scene_id)
    )
    assert after[override_term]["scene_avatar"] == _avatar(avatar_key)


async def test_searchGroup_sceneAvatar_groupSceneElseNone(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "sscene.group@example.com")
    with_scene = {
        "id": str(await _circle(client, token, "Pluskotki morskie")),
        "name": "Pluskotki morskie",
    }
    without = {"id": str(await _circle(client, token, "Pluskotki leśne"))}
    template_id = await create_template(db_session, "Plaża")
    assert (await patch_scene(client, token, with_scene, template_id)).status_code == 200
    for group in (with_scene, without):
        await _create_term(client, token, group["id"], 3)

    groups = _by_kind(await _search(client, token, "pluskotki"), "group")

    assert groups[with_scene["id"]]["scene_avatar"] == _avatar(
        await _background_key(db_session, template_id)
    )
    assert groups[without["id"]]["scene_avatar"] is None


async def test_searchEvent_bannerThumbUrl_onlyApprovedBanner(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "sscene.event@example.com")
    approved = await _event(client, token, "Bąbelkowo jarmark", 3)
    pending = await _event(client, token, "Bąbelkowo festyn", 4)
    bare = await _event(client, token, "Bąbelkowo piknik", 5)
    approved_key = await _banner(db_session, approved, ModerationStatus.APPROVED)
    await _banner(db_session, pending, ModerationStatus.PENDING)

    events = _by_kind(await _search(client, None, "bąbelkowo"), "event")

    assert events[approved]["banner_thumb_url"] == f"{CDN}/{approved_key}/w400.webp"
    assert events[pending]["banner_thumb_url"] is None
    assert events[bare]["banner_thumb_url"] is None


async def test_searchOrganization_logoAndCover_newestApprovedMedia(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "sscene.org@example.com")
    slug, party_id = await _organization(client, token, "Fundacja Szuwarek")
    bare_token, _ = await register(client, "sscene.org2@example.com")
    bare_slug, _ = await _organization(client, bare_token, "Szuwarek Drugi")
    uploader = await _uploader_id(db_session)
    approved, pending, rejected = (
        ModerationStatus.APPROVED,
        ModerationStatus.PENDING,
        ModerationStatus.REJECTED,
    )
    await create_and_save_media(db_session, party_id, uploader, MediaKind.LOGO, approved, minutes=1)
    logo = await create_and_save_media(
        db_session, party_id, uploader, MediaKind.LOGO, approved, minutes=2
    )
    await create_and_save_media(db_session, party_id, uploader, MediaKind.LOGO, pending, minutes=3)
    cover = await create_and_save_media(
        db_session, party_id, uploader, MediaKind.COVER, approved, minutes=1
    )
    await create_and_save_media(
        db_session, party_id, uploader, MediaKind.COVER, rejected, minutes=2
    )

    organizations = {
        item["meta"]["slug"]: item["meta"]
        for item in await _search(client, None, "szuwarek")
        if item["kind"] == "organization"
    }

    assert organizations[slug] == {
        "slug": slug,
        "logo_thumb_url": f"{CDN}/{logo.thumb_key}",
        "cover_thumb_url": f"{CDN}/{cover.thumb_key}",
    }
    assert organizations[bare_slug] == {
        "slug": bare_slug,
        "logo_thumb_url": None,
        "cover_thumb_url": None,
    }


async def test_searchTerm_sceneAvatar_equalsTermResponseSceneAvatar(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "sscene.parity@example.com")
    group = await create_group(client, token, "Parzystki")
    group_scene_id = await create_template(db_session, "Grupowa")
    override_id, _ = await _avatar_template(db_session, "Własna")
    assert (await patch_scene(client, token, group, group_scene_id)).status_code == 200
    inherited = (await _create_term(client, token, group["id"], 1)).json()["id"]
    overridden = (
        await _create_term(client, token, group["id"], 2, scene_template_id=override_id)
    ).json()["id"]

    terms = _by_kind(await _search(client, token, "parzystki"), "term")

    for term_id in (inherited, overridden):
        term = await client.get(f"/api/terms/{term_id}", headers=auth(token))
        assert terms[term_id]["scene_avatar"] == term.json()["scene"]["avatar"]
        assert terms[term_id]["scene_avatar"] is not None


async def _populate(
    client: AsyncClient, db_session: AsyncSession, word: str, count: int, template_id: str
) -> None:
    """`count` organizations, each with a scened group and term customized
    by the organizer (own group avatar, own term background, group fit), an
    event with an APPROVED banner and an APPROVED logo and cover."""
    uploader = await _uploader_id(db_session)
    for index in range(count):
        token, _ = await register(client, f"sscene.{word.lower()}{index}@example.com")
        _, party_id = await _organization(client, token, f"{word} fundacja {index}")
        group = await create_group(client, token, f"{word} krąg {index}")
        assert (await patch_scene(client, token, group, template_id)).status_code == 200
        term_id = (await _create_term(client, token, group["id"], index + 1)).json()["id"]
        event_id = await _event(client, token, f"{word} wydarzenie {index}", index + 2)
        await _banner(db_session, event_id, ModerationStatus.APPROVED)
        for kind in (MediaKind.LOGO, MediaKind.COVER):
            await create_and_save_media(
                db_session, party_id, uploader, kind, ModerationStatus.APPROVED, minutes=index
            )
        await _scene_media(db_session, group["id"], MediaKind.SCENE_AVATAR)
        await _scene_media(db_session, group["id"], MediaKind.SCENE_BACKGROUND, term_id=term_id)
        await _group_fit(db_session, group["id"], {"zoom": 1.5, "x": 10.0, "y": 20.0})


async def test_search_withScenesAndImages_statementCountConstantAtMostSeven(
    client: AsyncClient, engine: AsyncEngine, db_session: AsyncSession
) -> None:
    template_id = await create_template(db_session, "Liczona")
    counts: dict[str, list[int]] = {"items": [], "events": []}

    for word, count in (("Mrugałek", 1), ("Szeptałek", 5)):
        await _populate(client, db_session, word, count, template_id)
        for mode in counts:
            with count_queries(engine) as statements:
                response = await client.get(
                    "/api/public/search", params={"q": word, "mode": mode, "scope": "all"}
                )
            assert response.status_code == 200, response.text
            counts[mode].append(len(statements))
        meetings = response.json()["items"]
        assert all(
            item["meta"]["scene_avatar"] is not None
            for item in meetings
            if item["kind"] in ("term", "group")
        )
        assert all(
            item["meta"]["banner_thumb_url"] is not None
            for item in meetings
            if item["kind"] == "event"
        )

    for mode, (one, five) in counts.items():
        assert one == five, (mode, counts)
        assert five <= 7, (mode, counts)


async def test_organizationPage_groupTile_carriesSceneAvatar(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "sscene.page@example.com")
    slug, _ = await _organization(client, token, "Scenowe Nutki")
    scened = await _circle(client, token, "Ze sceną")
    bare = await _circle(client, token, "Bez sceny")
    template_id = await create_template(db_session, "Nutkowa")
    group = {"id": str(scened), "name": "Ze sceną"}
    assert (await patch_scene(client, token, group, template_id)).status_code == 200
    await _term(client, token, scened, _in_days(2))
    expected = _avatar(await _background_key(db_session, template_id))

    schedule = await client.get(f"/api/public/organizations/{slug}/layout/SCHEDULE")
    group_terms = await client.get(f"/api/public/organizations/{slug}/groups/{scened}/terms")
    bare_terms = await client.get(f"/api/public/organizations/{slug}/groups/{bare}/terms")

    tiles = {tile["id"]: tile for tile in schedule.json()["groups"]}
    assert tiles[str(scened)]["scene_avatar"] == expected
    assert tiles[str(bare)]["scene_avatar"] is None
    assert group_terms.json()["group"]["scene_avatar"] == expected
    assert group_terms.headers["cache-control"] == "public, max-age=0, s-maxage=60"
    assert bare_terms.json()["group"]["scene_avatar"] is None


async def test_adminDefault_unscenedGroupAndTerm_sameAvatarOnEverySurface_clearedEverywhere(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "sscene.default@example.com")
    slug, _ = await _organization(client, token, "Domyślne Brzdące")
    group_id = await _circle(client, token, "Brzdące domyślne")
    term_id = (await _create_term(client, token, str(group_id), 2)).json()["id"]
    default_id = await create_template(db_session, "Domyślna dla wszystkich")
    await set_default(db_session, default_id)
    expected = _avatar(await _background_key(db_session, default_id))

    async def surfaces() -> list[Any]:
        found = await _search(client, token, "brzdące")
        schedule = await client.get(f"/api/public/organizations/{slug}/layout/SCHEDULE")
        group_terms = await client.get(f"/api/public/organizations/{slug}/groups/{group_id}/terms")
        listed = await client.get("/api/groups", headers=auth(token))
        term = await client.get(f"/api/terms/{term_id}", headers=auth(token))
        group_row = next(row for row in listed.json() if row["id"] == str(group_id))
        tile = next(t for t in schedule.json()["groups"] if t["id"] == str(group_id))
        term_scene = term.json()["scene"]
        return [
            _by_kind(found, "group")[str(group_id)]["scene_avatar"],
            _by_kind(found, "term")[term_id]["scene_avatar"],
            tile["scene_avatar"],
            group_terms.json()["group"]["scene_avatar"],
            group_row["scene"]["avatar"] if group_row["scene"] else None,
            term_scene["avatar"] if term_scene else None,
        ]

    with_default = await surfaces()
    await set_default(db_session, None)
    without_default = await surfaces()

    assert with_default == [expected] * 6
    assert without_default == [None] * 6


async def test_unpublishedAfterAssignment_tilesKeepTheAssignedAvatar(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "sscene.withdrawn@example.com")
    slug, _ = await _organization(client, token, "Wycofane Smyki")
    group = {"id": str(await _circle(client, token, "Smyki wycofane")), "name": "Smyki wycofane"}
    template_id = await create_template(db_session, "Wycofana")
    await set_default(db_session, await create_template(db_session, "Inna domyślna"))
    assert (await patch_scene(client, token, group, template_id)).status_code == 200
    term_id = (await _create_term(client, token, group["id"], 2)).json()["id"]
    await set_published(db_session, template_id, False)
    expected = _avatar(await _background_key(db_session, template_id))

    found = await _search(client, token, "smyki")
    schedule = await client.get(f"/api/public/organizations/{slug}/layout/SCHEDULE")

    tile = next(t for t in schedule.json()["groups"] if t["id"] == group["id"])
    assert _by_kind(found, "group")[group["id"]]["scene_avatar"] == expected
    assert _by_kind(found, "term")[term_id]["scene_avatar"] == expected
    assert tile["scene_avatar"] == expected


async def test_searchTerm_ownAvatar_termsOwnElseInheritedGroupsOwn(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "sscene.ownterm@example.com")
    group = await create_group(client, token, "Własnołapki")
    assert (
        await patch_scene(client, token, group, await create_template(db_session, "Baza"))
    ).status_code == 200
    owning = (await _create_term(client, token, group["id"], 1)).json()["id"]
    inheriting = (await _create_term(client, token, group["id"], 2)).json()["id"]
    group_avatar = await _scene_media(db_session, group["id"], MediaKind.SCENE_AVATAR)
    term_avatar = await _scene_media(
        db_session, group["id"], MediaKind.SCENE_AVATAR, term_id=owning
    )

    terms = _by_kind(await _search(client, token, "własnołapki"), "term")

    assert terms[owning]["scene_avatar"] == _avatar(term_avatar)
    assert terms[inheriting]["scene_avatar"] == _avatar(group_avatar)


async def test_searchGroup_ownBackgroundWithoutOwnAvatar_backgroundInItsOwnCrop(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "sscene.owngroup@example.com")
    group_id = str(await _circle(client, token, "Kadrówki"))
    await _create_term(client, token, group_id, 3)
    template_id, _ = await _avatar_template(db_session, "Z awatarem")
    assert (
        await patch_scene(client, token, {"id": group_id, "name": "Kadrówki"}, template_id)
    ).status_code == 200
    background = await _scene_media(db_session, group_id, MediaKind.SCENE_BACKGROUND)
    fit = {"zoom": 2.0, "x": 30.0, "y": 40.0}
    await _group_fit(db_session, group_id, fit)

    groups = _by_kind(await _search(client, token, "kadrówki"), "group")

    assert groups[group_id]["scene_avatar"] == {**_avatar(background), "fit": fit}


async def test_searchTiles_rejectedOwnImages_fallBackToTemplateAvatarOrBackground(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "sscene.rejected@example.com")
    with_avatar = {"id": str(await _circle(client, token, "Odrzutki górne"))}
    with_background = {"id": str(await _circle(client, token, "Odrzutki dolne"))}
    with_avatar["name"], with_background["name"] = "Odrzutki górne", "Odrzutki dolne"
    avatar_template, template_avatar = await _avatar_template(db_session, "Awatarowa")
    background_template = await create_template(db_session, "Tłowa")
    for group, template in ((with_avatar, avatar_template), (with_background, background_template)):
        assert (await patch_scene(client, token, group, template)).status_code == 200
        await _create_term(client, token, group["id"], 2)
        for kind in (MediaKind.SCENE_AVATAR, MediaKind.SCENE_BACKGROUND):
            await _scene_media(db_session, group["id"], kind, ModerationStatus.REJECTED)

    found = await _search(client, token, "odrzutki")

    template_background = _avatar(await _background_key(db_session, background_template))
    groups, terms = _by_kind(found, "group"), _by_kind(found, "term")
    assert groups[with_avatar["id"]]["scene_avatar"] == _avatar(template_avatar)
    assert groups[with_background["id"]]["scene_avatar"] == template_background
    term_avatars = {meta["scene_avatar"]["url"] for meta in terms.values()}
    assert term_avatars == {_avatar(template_avatar)["url"], template_background["url"]}
