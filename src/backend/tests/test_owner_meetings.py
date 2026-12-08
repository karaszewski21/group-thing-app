"""`GET /api/public/organizers/{slug}/meetings` and
`GET /api/public/parties/{party_id}/meetings`: the owner meetings
pages behind `/<org-slug>/meetings` and `/<party-id>/meetings`. Covers the
response contract, terms and events merged earliest first, PRIVATE circles
left out, the 404 for an unknown party and the empty list of an account
with nothing public, the Organization as the owner of its owner's party page,
only the owner's own dates for an Organization (attended ones too for a person
without one), and a statement count that does not grow with the list."""

from __future__ import annotations

import uuid
from typing import Any

from httpx import AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.groups.models import Term
from app.moderation.status import ModerationStatus
from tests.conftest import count_queries
from tests.test_group_scenes import create_template, set_default
from tests.test_organizer_page import _circle, _in_days, _organization_slug, _term
from tests.test_owner_items_page import NEAREST_KEYS, OWNER_KEYS, _create_event
from tests.test_search_scenes import CDN, _avatar, _background_key, _banner
from tests.test_term_item_listings import _auth, _register, _rsvp

MEETING_KEYS = NEAREST_KEYS | {"scene_avatar", "attendance_points", "banner_thumb_url"}


async def _meetings(client: AsyncClient, path: str) -> dict[str, Any]:
    response = await client.get(path)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "public, max-age=0, s-maxage=60"
    body: dict[str, Any] = response.json()
    assert set(body) == {"owner", "meetings"}
    assert set(body["owner"]) == OWNER_KEYS
    for meeting in body["meetings"]:
        assert set(meeting) == MEETING_KEYS
    return body


async def test_getOrganizationMeetings_termsAndEvents_mergedEarliestFirstWithoutPrivate(
    client: AsyncClient,
) -> None:
    token, party_id = await _register(client, "ORGANIZER", "om.org@example.com")
    slug = await _organization_slug(client, token, "Spotkaniowe Nutki")
    group_id = await _circle(client, token, "Om publiczny")
    private_id = await _circle(client, token, "Om prywatny", "PRIVATE")
    later_term = await _term(client, token, group_id, _in_days(6))
    early_term = await _term(client, token, group_id, _in_days(2))
    await _term(client, token, private_id, _in_days(3))
    event_id = await _create_event(client, token, "Om wymianka", _in_days(4))

    body = await _meetings(client, f"/api/public/organizers/{slug}/meetings")

    assert body["owner"] == {
        "party_id": str(party_id),
        "display_name": "Spotkaniowe Nutki",
        "slug": slug,
    }
    assert [(m["kind"], m["id"]) for m in body["meetings"]] == [
        ("TERM", str(early_term)),
        ("EVENT", event_id),
        ("TERM", str(later_term)),
    ]
    assert body["meetings"][0]["name"] == "Om publiczny"
    assert body["meetings"][0]["path"] == f"/{slug}/group/{group_id}/term/{early_term}"
    assert body["meetings"][1]["path"] == f"/{slug}/event/{event_id}"


async def test_getOrganizationMeetings_unknownSlug_returns404(client: AsyncClient) -> None:
    response = await client.get("/api/public/organizers/om-nie-ma/meetings")
    assert response.status_code == 404, response.text


async def test_getPartyMeetings_unknown404_accountWithNothingPublicEmpty(
    client: AsyncClient,
) -> None:
    assert (await client.get(f"/api/public/parties/{uuid.uuid4()}/meetings")).status_code == 404
    _, quiet_party_id = await _register(client, "GUEST", "om.quiet@example.com")
    quiet = await _meetings(client, f"/api/public/parties/{quiet_party_id}/meetings")
    assert quiet["meetings"] == []


async def test_getPartyMeetings_personWithoutOrganization_listsLedTermsAndEvents(
    client: AsyncClient,
) -> None:
    token, party_id = await _register(client, "ORGANIZER", "om.person@example.com")
    group_id = await _circle(client, token, "Om krąg osoby")
    term_id = await _term(client, token, group_id, _in_days(3))
    event_id = await _create_event(client, token, "Om wymianka osoby", _in_days(1))

    body = await _meetings(client, f"/api/public/parties/{party_id}/meetings")

    assert body["owner"]["slug"] is None
    assert [(m["kind"], m["id"]) for m in body["meetings"]] == [
        ("EVENT", event_id),
        ("TERM", str(term_id)),
    ]


async def test_getPartyMeetings_organizationOwner_isTheOrganization(
    client: AsyncClient,
) -> None:
    token, party_id = await _register(client, "ORGANIZER", "om.redirect@example.com")
    slug = await _organization_slug(client, token, "Om Przekierowanie")
    event_id = await _create_event(client, token, "Om wydarzenie", _in_days(2))

    body = await _meetings(client, f"/api/public/parties/{party_id}/meetings")

    assert body["owner"] == {
        "party_id": str(party_id),
        "display_name": "Om Przekierowanie",
        "slug": slug,
    }
    assert [(m["kind"], m["id"]) for m in body["meetings"]] == [("EVENT", event_id)]


async def test_getMeetings_foreignAttendedDates_onlyOnPersonWithoutOrganization(
    client: AsyncClient,
) -> None:
    host_token, _ = await _register(client, "ORGANIZER", "om.own.host@example.com")
    foreign_group = await _circle(client, host_token, "Om cudzy krąg")
    foreign_term = await _term(client, host_token, foreign_group, _in_days(1))
    foreign_event = await _create_event(client, host_token, "Om cudze wydarzenie", _in_days(2))

    async def attend_both(token: str) -> None:
        await _rsvp(client, token, foreign_group, foreign_term)
        signed_up = await client.post(
            f"/api/events/{foreign_event}/attendances", json={}, headers=_auth(token)
        )
        assert signed_up.status_code == 201, signed_up.text

    owner_token, owner_party_id = await _register(client, "ORGANIZER", "om.own.owner@example.com")
    slug = await _organization_slug(client, owner_token, "Om Własne")
    await attend_both(owner_token)
    own_event = await _create_event(client, owner_token, "Om własne wydarzenie", _in_days(3))
    person_token, person_party_id = await _register(client, "GUEST", "om.own.person@example.com")
    await attend_both(person_token)

    for path in (
        f"/api/public/organizers/{slug}/meetings",
        f"/api/public/parties/{owner_party_id}/meetings",
    ):
        body = await _meetings(client, path)
        assert [(m["kind"], m["id"]) for m in body["meetings"]] == [("EVENT", own_event)], path
    person = await _meetings(client, f"/api/public/parties/{person_party_id}/meetings")
    assert [(m["kind"], m["id"]) for m in person["meetings"]] == [
        ("TERM", str(foreign_term)),
        ("EVENT", foreign_event),
    ]


async def test_getOrganizationMeetings_moreMeetings_sameStatementCount(
    client: AsyncClient, engine: AsyncEngine
) -> None:
    token, party_id = await _register(client, "ORGANIZER", "om.count@example.com")
    slug = await _organization_slug(client, token, "Liczone Nutki")
    group_id = await _circle(client, token, "Om liczony")
    await _term(client, token, group_id, _in_days(2))
    await _create_event(client, token, "Om liczone 1", _in_days(3))
    paths = (f"/api/public/organizers/{slug}/meetings", f"/api/public/parties/{party_id}/meetings")

    one_each = []
    for path in paths:
        with count_queries(engine) as statements:
            await _meetings(client, path)
        one_each.append(len(statements))
    other_circle = await _circle(client, token, "Om liczony 2")
    await _term(client, token, other_circle, _in_days(4))
    await _term(client, token, group_id, _in_days(5))
    await _create_event(client, token, "Om liczone 2", _in_days(6))
    for path, before in zip(paths, one_each, strict=True):
        with count_queries(engine) as more:
            body = await _meetings(client, path)
        assert len(body["meetings"]) == 5
        assert len(more) == before, path


async def test_getOrganizationMeetings_tiles_termSceneAndPointsEventApprovedBanner(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    default_id = await create_template(db_session, "Om domyślna")
    await set_default(db_session, default_id)
    token, _ = await _register(client, "ORGANIZER", "om.tiles@example.com")
    slug = await _organization_slug(client, token, "Kafelkowe Nutki")
    group_id = await _circle(client, token, "Om kafelki")
    term_id = await _term(client, token, group_id, _in_days(1))
    await db_session.execute(update(Term).where(Term.id == term_id).values(attendance_points=10))
    approved = await _create_event(client, token, "Om z banerem", _in_days(2))
    pending = await _create_event(client, token, "Om z banerem w kolejce", _in_days(3))
    approved_key = await _banner(db_session, approved, ModerationStatus.APPROVED)
    await _banner(db_session, pending, ModerationStatus.PENDING)
    await db_session.commit()

    body = await _meetings(client, f"/api/public/organizers/{slug}/meetings")

    term, with_banner, without_banner = body["meetings"]
    assert term["id"] == str(term_id)
    assert term["scene_avatar"] == _avatar(await _background_key(db_session, default_id))
    assert (term["attendance_points"], term["banner_thumb_url"]) == (10, None)
    assert with_banner["id"] == approved
    assert with_banner["banner_thumb_url"] == f"{CDN}/{approved_key}/w400.webp"
    assert (with_banner["scene_avatar"], with_banner["attendance_points"]) == (None, 0)
    assert without_banner["banner_thumb_url"] is None
