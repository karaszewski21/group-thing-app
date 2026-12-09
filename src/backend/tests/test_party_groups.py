"""`GET /api/public/parties/{party_id}/groups` and
`GET /api/public/parties/{party_id}/groups/{group_id}/terms`: the group pages
behind `/<party-id>/groups` and `/<party-id>/group/<group-id>/terms`. Covers the
response contract of a person without an Organization (term paths under the
party id), the Organization as the owner when the person owns one, the 404s
of `account_profile` and of a group that is not the party's PUBLIC group, the
plain public cache header and statement counts that do not grow with the
lists."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.core.cache_headers import PUBLIC_CACHE_CONTROL
from app.organizations.models import Organization
from app.plans.models import PlanCode
from app.users.models import UserProfile
from tests.conftest import count_queries, set_plan_limits
from tests.test_organizer_page import _circle, _in_days, _organization_slug, _term
from tests.test_owner_items_page import OWNER_KEYS, _end_ownership
from tests.test_term_item_listings import _auth, _register

GROUP_KEYS = {"id", "name", "next_term", "upcoming_term_count", "scene_avatar"}
TERM_KEYS = {"id", "occurs_on", "description", "location_name", "attendee_count", "path"}


async def _read(client: AsyncClient, path: str) -> dict[str, Any]:
    response = await client.get(path)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == PUBLIC_CACHE_CONTROL
    body: dict[str, Any] = response.json()
    assert set(body["owner"]) == OWNER_KEYS
    return body


async def _groups(client: AsyncClient, party_id: uuid.UUID) -> dict[str, Any]:
    body = await _read(client, f"/api/public/parties/{party_id}/groups")
    assert set(body) == {"owner", "groups"}
    for group in body["groups"]:
        assert set(group) == GROUP_KEYS | {"description"}
    return body


async def _group_terms(
    client: AsyncClient, party_id: uuid.UUID, group_id: uuid.UUID
) -> dict[str, Any]:
    body = await _read(client, f"/api/public/parties/{party_id}/groups/{group_id}/terms")
    assert set(body) == {"owner", "group", "description", "terms"}
    assert set(body["group"]) == GROUP_KEYS
    for term in body["terms"]:
        assert set(term) == TERM_KEYS
    return body


async def test_getPartyGroups_personWithoutOrganization_publicGroupsNewestFirst(
    client: AsyncClient,
) -> None:
    token, party_id = await _register(client, "ORGANIZER", "pg.person@example.com")
    older = await _circle(client, token, "Pg starsza")
    await _circle(client, token, "Pg prywatna", "PRIVATE")
    newer = await _circle(client, token, "Pg nowsza")
    other_token, _ = await _register(client, "ORGANIZER", "pg.other@example.com")
    await _circle(client, other_token, "Pg cudza")

    body = await _groups(client, party_id)

    assert body["owner"]["party_id"] == str(party_id)
    assert body["owner"]["slug"] is None
    assert [group["id"] for group in body["groups"]] == [str(newer), str(older)]


async def test_getPartyGroupTerms_personWithoutOrganization_termPathsUnderPartyId(
    client: AsyncClient,
) -> None:
    token, party_id = await _register(client, "ORGANIZER", "pgt.person@example.com")
    group_id = await _circle(client, token, "Pgt krąg")
    later = await _term(client, token, group_id, _in_days(6))
    sooner = await _term(client, token, group_id, _in_days(2), "Pgt rytmika")

    body = await _group_terms(client, party_id, group_id)

    assert body["owner"]["slug"] is None
    assert body["group"]["id"] == str(group_id)
    assert [term["id"] for term in body["terms"]] == [str(sooner), str(later)]
    assert body["terms"][0]["path"] == f"/{party_id}/group/{group_id}/term/{sooner}"


async def test_getPartyGroups_organizationOwner_ownerIsTheOrganization(
    client: AsyncClient,
) -> None:
    token, party_id = await _register(client, "ORGANIZER", "pg.org@example.com")
    slug = await _organization_slug(client, token, "Pg Organizacja")
    group_id = await _circle(client, token, "Pg krąg organizacji")
    term_id = await _term(client, token, group_id, _in_days(3))
    organization_owner = {"party_id": str(party_id), "display_name": "Pg Organizacja", "slug": slug}

    groups = await _groups(client, party_id)
    terms = await _group_terms(client, party_id, group_id)

    assert groups["owner"] == organization_owner
    assert terms["owner"] == organization_owner
    assert terms["terms"][0]["path"] == f"/{slug}/group/{group_id}/term/{term_id}"


async def test_getPartyGroupsAndTerms_suspendedOwnership_personOwnerTermPathsUnderPartyId(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, party_id = await _register(client, "ORGANIZER", "pg.suspended@example.com")
    await _organization_slug(client, token, "Pg Zawieszona")
    group_id = await _circle(client, token, "Pg krąg zawieszony")
    term_id = await _term(client, token, group_id, _in_days(3))
    await _end_ownership(db_session, party_id)

    groups = await _groups(client, party_id)
    terms = await _group_terms(client, party_id, group_id)

    for owner in (groups["owner"], terms["owner"]):
        assert owner["party_id"] == str(party_id)
        assert owner["slug"] is None
        assert owner["display_name"] != "Pg Zawieszona"
    assert [group["id"] for group in groups["groups"]] == [str(group_id)]
    assert terms["terms"][0]["path"] == f"/{party_id}/group/{group_id}/term/{term_id}"


@pytest.mark.parametrize("kind", ["unknown", "organization", "family_member"])
async def test_getPartyGroups_partyWithoutAccountProfile_returns404(
    client: AsyncClient, db_session: AsyncSession, kind: str
) -> None:
    token, _ = await _register(client, "ORGANIZER", f"pg404.{kind}@example.com")
    group_id = await _circle(client, token, "Pg404 krąg")
    if kind == "unknown":
        party_id = uuid.uuid4()
    elif kind == "organization":
        slug = await _organization_slug(client, token, "Pg404 Organizacja")
        party_id = (
            await db_session.execute(select(Organization.party_id).where(Organization.slug == slug))
        ).scalar_one()
    else:
        await client.post(
            "/api/families/mine", json={"name": "Pg404 Rodzina"}, headers=_auth(token)
        )
        added = await client.post(
            "/api/families/mine/members",
            json={"members": [{"name": "Pg404 Dziecko", "role_type": "CHILD"}]},
            headers=_auth(token),
        )
        assert added.status_code < 300, added.text
        party_id = (
            await db_session.execute(
                select(UserProfile.party_id).where(
                    UserProfile.display_name == "Pg404 Dziecko",
                    UserProfile.account_user_id.is_(None),
                )
            )
        ).scalar_one()

    for path in (
        f"/api/public/parties/{party_id}/groups",
        f"/api/public/parties/{party_id}/groups/{group_id}/terms",
    ):
        missing = await client.get(path)
        assert missing.status_code == 404, path
        assert "cache-control" not in missing.headers


async def test_getPartyGroupTerms_privateOrForeignGroup_404_malformedId_400(
    client: AsyncClient,
) -> None:
    token, party_id = await _register(client, "ORGANIZER", "pgt404.owner@example.com")
    private_id = await _circle(client, token, "Pgt404 prywatna", "PRIVATE")
    other_token, _ = await _register(client, "ORGANIZER", "pgt404.other@example.com")
    foreign_id = await _circle(client, other_token, "Pgt404 cudza")
    base = f"/api/public/parties/{party_id}/groups"

    for group_id in (private_id, foreign_id):
        missing = await client.get(f"{base}/{group_id}/terms")
        assert missing.status_code == 404, group_id
        assert "cache-control" not in missing.headers
    assert (await client.get(f"{base}/nie-uuid/terms")).status_code == 400


async def test_getPartyGroups_personWithoutGroups_emptyList(client: AsyncClient) -> None:
    _, party_id = await _register(client, "GUEST", "pg.empty@example.com")

    body = await _groups(client, party_id)

    assert body["groups"] == []
    assert body["owner"]["slug"] is None


async def test_getPartyGroups_moreGroups_sameStatementCount(
    client: AsyncClient, engine: AsyncEngine, db_session: AsyncSession
) -> None:
    await set_plan_limits(db_session, PlanCode.USER, groups=4)
    token, party_id = await _register(client, "ORGANIZER", "pg.count@example.com")
    first = await _circle(client, token, "Pg liczona 1")
    await _term(client, token, first, _in_days(2))
    with count_queries(engine) as one:
        await _groups(client, party_id)

    for index in range(2, 5):
        group_id = await _circle(client, token, f"Pg liczona {index}")
        await _term(client, token, group_id, _in_days(index))
    with count_queries(engine) as more:
        body = await _groups(client, party_id)

    assert len(body["groups"]) == 4
    assert len(more) == len(one)


async def test_getPartyGroupTerms_moreTerms_sameStatementCount(
    client: AsyncClient, engine: AsyncEngine
) -> None:
    token, party_id = await _register(client, "ORGANIZER", "pgt.count@example.com")
    group_id = await _circle(client, token, "Pgt liczony")
    await _term(client, token, group_id, _in_days(2))
    with count_queries(engine) as one:
        await _group_terms(client, party_id, group_id)

    for days in (3, 4, 5):
        await _term(client, token, group_id, _in_days(days))
    with count_queries(engine) as more:
        body = await _group_terms(client, party_id, group_id)

    assert len(body["terms"]) == 4
    assert len(more) == len(one)
