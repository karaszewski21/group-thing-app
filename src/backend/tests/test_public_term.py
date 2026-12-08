"""Per-term public-page tests: the `GET /api/public/groups/{group_id}?term_id=`
generalization. The URL-named term (not only the server-picked nearest one)
drives `term` / `needed_items` / `guardians`; a cross-circle or unknown
`term_id` is a 404; the no-`term_id` path is unchanged; `needed_items` come
back id-ordered; and `organizer_slug` resolves via the active Leadership's
organizer party's owned Organization (else `None`).

Isolation via the `conftest.py` TestContainers + savepoint-rollback fixtures;
naming follows `action_condition_expectedResult`
(`standards/testing/backend-testing.md`).
"""

from __future__ import annotations

import re
import uuid
from datetime import date, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import clock
from app.groups.models import ItemListingPreference, Leadership, NeededItem, Term
from app.organizations.models import (
    Organization,
    OrganizationMembership,
    OrganizationRole,
    OrganizationRoleType,
)
from tests.conftest import create_location, leaf_category_ids, seed_legacy_guest
from tests.test_term_item_listings import _rsvp


async def _register_organizer(client: AsyncClient, email: str) -> str:
    response = await client.post(
        "/api/auth/register",
        json={"role": "ORGANIZER", "email": email, "password": "secret123"},
    )
    assert response.status_code == 201
    return response.json()["token"]


async def _register_guest(client: AsyncClient, email: str) -> tuple[str, int]:
    response = await client.post(
        "/api/auth/register",
        json={"role": "GUEST", "email": email, "password": "secret123"},
    )
    assert response.status_code == 201
    body = response.json()
    return body["token"], body["party_id"]


def _auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def _create_circle(client: AsyncClient, token: str, name: str) -> int:
    circle = await client.post(
        "/api/groups/mine", json={"name": name}, headers=_auth_headers(token)
    )
    assert circle.status_code == 201
    return circle.json()["id"]


async def _create_term(
    client: AsyncClient,
    token: str,
    group_id: int,
    occurs_on: date,
    description: str | None = None,
) -> int:
    term = await client.post(
        "/api/terms",
        json={
            "location_id": await create_location(client, _auth_headers(token)),
            "group_id": group_id,
            "occurs_on": occurs_on.isoformat(),
            "description": description,
        },
        headers=_auth_headers(token),
    )
    assert term.status_code == 201
    return term.json()["id"]


PUBLIC_NEEDED_ITEM_KEYS = {
    "id",
    "name",
    "description",
    "claimed",
    "claimed_by_name",
    "claimed_by_party_id",
}


async def _create_needed_item(
    client: AsyncClient, token: str, term_id: int, name: str, description: str
) -> int:
    item = await client.post(
        "/api/needed-items",
        json={"term_id": term_id, "name": name, "description": description},
        headers=_auth_headers(token),
    )
    assert item.status_code == 201
    return item.json()["id"]


async def test_getPublicCircle_withTermIdParam_returnsThatTermsItemsAndGuardians(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token = await _register_organizer(client, "pt.owner1@example.com")
    group_id = await _create_circle(client, token, "Nutki dla starszaków")
    nearest_term_id = await _create_term(
        client, token, group_id, clock.local_now().date() + timedelta(days=7), "Najbliższy"
    )
    far_term_id = await _create_term(
        client, token, group_id, clock.local_now().date() + timedelta(days=30), "17:00 Park Sołacki"
    )

    await _create_needed_item(client, token, far_term_id, "Grzechotka", "5 grzechotek")
    await _create_needed_item(client, token, nearest_term_id, "Kredki", "kredki")

    await seed_legacy_guest(db_session, "Marek Nowak", term_id=far_term_id, child_count=1)

    response = await client.get(f"/api/public/groups/{group_id}?term_id={far_term_id}")

    assert response.status_code == 200
    body = response.json()
    assert body["term"]["id"] == far_term_id
    assert [item["description"] for item in body["term"]["needed_items"]] == ["5 grzechotek"]
    assert set(body["term"]["needed_items"][0]) == PUBLIC_NEEDED_ITEM_KEYS
    assert body["term"]["needed_items"][0]["name"] == "Grzechotka"
    assert [guardian["display_name"] for guardian in body["guardians"]] == ["Marek Nowak"]


async def test_getPublicCircle_termIdFromAnotherGroup_returns404(client: AsyncClient) -> None:
    token_a = await _register_organizer(client, "pt.owner2a@example.com")
    group_a = await _create_circle(client, token_a, "Krąg A")

    token_b = await _register_organizer(client, "pt.owner2b@example.com")
    group_b = await _create_circle(client, token_b, "Krąg B")
    term_b = await _create_term(client, token_b, group_b, clock.local_now().date())

    response = await client.get(f"/api/public/groups/{group_a}?term_id={term_b}")

    assert response.status_code == 404


async def test_getPublicCircle_nonexistentTermId_returns404(client: AsyncClient) -> None:
    token = await _register_organizer(client, "pt.owner3@example.com")
    group_id = await _create_circle(client, token, "Krąg C")
    await _create_term(client, token, group_id, clock.local_now().date())

    response = await client.get(f"/api/public/groups/{group_id}?term_id={uuid.uuid4()}")

    assert response.status_code == 404


async def test_getPublicCircle_noTermIdParam_returnsNearestTermUnchanged(
    client: AsyncClient,
) -> None:
    token = await _register_organizer(client, "pt.owner4@example.com")
    group_id = await _create_circle(client, token, "Krąg D")
    nearer_term_id = await _create_term(
        client, token, group_id, clock.local_now().date() + timedelta(days=3), "Bliżej"
    )
    await _create_term(
        client, token, group_id, clock.local_now().date() + timedelta(days=20), "Dalej"
    )

    response = await client.get(f"/api/public/groups/{group_id}")

    assert response.status_code == 200
    body = response.json()
    assert body["term"]["id"] == nearer_term_id
    # Response shape unchanged apart from the additive `organizer_slug` and
    # `organizer_party_id`.
    assert set(body.keys()) == {
        "id",
        "name",
        "organizer_display_name",
        "organizer_slug",
        "organizer_party_id",
        "organization",
        "visibility",
        "term",
        "guardians",
    }
    assert set(body["term"].keys()) == {
        "id",
        "occurs_on",
        "description",
        "needed_items",
        "item_listings",
        "location",
        "capacity",
        "attendee_count",
        "attendance_points",
        "price",
        "payment_url",
        "payment_method",
        "scene_template_id",
        "scene",
    }


async def test_getPublicCircle_termWithAttendancePoints_returnsLevel(client: AsyncClient) -> None:
    token = await _register_organizer(client, "pt.points.owner@example.com")
    group_id = await _create_circle(client, token, "Krąg z punktami")
    created = await client.post(
        "/api/terms",
        json={
            "location_id": await create_location(client, _auth_headers(token)),
            "group_id": group_id,
            "occurs_on": (clock.local_now().date() + timedelta(days=3)).isoformat(),
            "attendance_points": 10,
        },
        headers=_auth_headers(token),
    )
    assert created.status_code == 201, created.text

    response = await client.get(f"/api/public/groups/{group_id}?term_id={created.json()['id']}")

    assert response.json()["term"]["attendance_points"] == 10


async def test_getPublicCircle_neededItems_orderedByName(client: AsyncClient) -> None:
    token = await _register_organizer(client, "pt.owner5@example.com")
    group_id = await _create_circle(client, token, "Krąg E")
    term_id = await _create_term(client, token, group_id, clock.local_now().date())
    await _create_needed_item(client, token, term_id, "Koc", "koc")
    await _create_needed_item(client, token, term_id, "Bebenek", "bębenek")
    await _create_needed_item(client, token, term_id, "Farby", "farby")

    response = await client.get(f"/api/public/groups/{group_id}?term_id={term_id}")

    assert response.status_code == 200
    returned_names = [item["name"] for item in response.json()["term"]["needed_items"]]
    assert returned_names == ["Bebenek", "Farby", "Koc"]


async def test_getPublicCircle_afterLoggedInRsvp_stillExposesOnlyGuardianDisplayNameNoPerChildData(
    client: AsyncClient,
) -> None:
    """After the R5 logged-in attach path lands, the public view must still
    leak nothing per-child: `guardians` carries only the account profile's
    `display_name` (never the request's `guardian_name`, never a per-attendee
    child count) and `term` keeps its exact key set."""
    token = await _register_organizer(client, "pt.loggedin.owner@example.com")
    group_id = await _create_circle(client, token, "Krąg z zalogowanym rodzicem")
    term_id = await _create_term(
        client, token, group_id, clock.local_now().date() + timedelta(days=7)
    )

    guest_token, guest_party_id = await _register_guest(client, "pt.loggedin.parent@example.com")
    rsvp = await client.post(
        f"/api/groups/{group_id}/rsvp",
        json={"term_id": term_id, "guardian_name": "Ignorowane Imie", "child_count": 3},
        headers=_auth_headers(guest_token),
    )
    assert rsvp.status_code == 201

    response = await client.get(f"/api/public/groups/{group_id}?term_id={term_id}")

    assert response.status_code == 200
    body = response.json()
    assert body["guardians"] == [{"party_id": guest_party_id, "display_name": "Pt Loggedin Parent"}]
    assert set(body["term"].keys()) == {
        "id",
        "occurs_on",
        "description",
        "needed_items",
        "item_listings",
        "location",
        "capacity",
        "attendee_count",
        "attendance_points",
        "price",
        "payment_url",
        "payment_method",
        "scene_template_id",
        "scene",
    }
    assert "child_count" not in body
    assert "children" not in body


async def test_getPublicCircle_softDeletedNeededItem_notReturned(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token = await _register_organizer(client, "pt.softdel1@example.com")
    group_id = await _create_circle(client, token, "Krąg soft-delete")
    term_id = await _create_term(client, token, group_id, clock.local_now().date())
    kept_id = await _create_needed_item(client, token, term_id, "INSTRUMENT", "bębenek")
    removed_id = await _create_needed_item(client, token, term_id, "ART_SUPPLIES", "kredki")

    removed = await db_session.get(NeededItem, removed_id)
    assert removed is not None
    removed.deleted_at = datetime.utcnow()
    await db_session.commit()

    response = await client.get(f"/api/public/groups/{group_id}?term_id={term_id}")

    assert response.status_code == 200
    returned_ids = [item["id"] for item in response.json()["term"]["needed_items"]]
    assert returned_ids == [kept_id]


async def test_getPublicCircle_termWithNeededItems_unaffectedAfterSiblingDelete(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token = await _register_organizer(client, "pt.softdel2@example.com")
    group_id = await _create_circle(client, token, "Krąg sibling")
    term_id = await _create_term(client, token, group_id, clock.local_now().date())
    sibling_id = await _create_needed_item(client, token, term_id, "INSTRUMENT", "grzechotka")
    removed_id = await _create_needed_item(client, token, term_id, "OTHER", "koc")

    removed = await db_session.get(NeededItem, removed_id)
    assert removed is not None
    removed.deleted_at = datetime.utcnow()
    await db_session.commit()

    response = await client.get(f"/api/public/groups/{group_id}?term_id={term_id}")

    assert response.status_code == 200
    items = response.json()["term"]["needed_items"]
    assert [item["id"] for item in items] == [sibling_id]
    assert items[0]["description"] == "grzechotka"


async def test_getPublicCircle_neededItem_reflectsPledgeClaim(client: AsyncClient) -> None:
    token = await _register_organizer(client, "pt.claim@example.com")
    group_id = await _create_circle(client, token, "Krąg zgłoszeń")
    term_id = await _create_term(client, token, group_id, clock.local_now().date())
    needed_item_id = await _create_needed_item(client, token, term_id, "Bębenek", "mały")

    before = await client.get(f"/api/public/groups/{group_id}?term_id={term_id}")
    item_before = before.json()["term"]["needed_items"][0]
    assert item_before["claimed"] is False
    assert item_before["claimed_by_name"] is None

    guest_token, _ = await _register_guest(client, "pt.claim.guest@example.com")
    await _rsvp(client, guest_token, group_id, term_id)
    pledge = await client.post(
        "/api/pledges",
        json={"needed_item_id": needed_item_id},
        headers=_auth_headers(guest_token),
    )
    assert pledge.status_code == 201

    after = await client.get(f"/api/public/groups/{group_id}?term_id={term_id}")
    item_after = after.json()["term"]["needed_items"][0]
    assert item_after["claimed"] is True
    assert item_after["claimed_by_name"] is not None


async def test_getPublicCircle_organizerSlug_isOrgSlugWhenOrgExists_elsePartyId(
    client: AsyncClient,
) -> None:
    # Organizer who owns an Organization -> `organizer_slug` is that org's slug.
    token_with = await _register_organizer(client, "pt.owner6a@example.com")
    group_with = await _create_circle(client, token_with, "Krąg z organizacją")
    await _create_term(client, token_with, group_with, clock.local_now().date())
    org = await client.post(
        "/api/organizations/mine",
        json={"name": "Muzyczne Skrzaty"},
        headers=_auth_headers(token_with),
    )
    assert org.status_code == 201
    slug = org.json()["slug"]

    response_with = await client.get(f"/api/public/groups/{group_with}")
    assert response_with.status_code == 200
    assert response_with.json()["organizer_slug"] == slug

    # Organizer who owns no Organization -> their party id, never null, so
    # per-term links still work without an Organization.
    token_without = await _register_organizer(client, "pt.owner6b@example.com")
    group_without = await _create_circle(client, token_without, "Krąg bez organizacji")
    await _create_term(client, token_without, group_without, clock.local_now().date())

    url = f"/api/public/groups/{group_without}"
    slug = (await client.get(url)).json()["organizer_slug"]
    assert slug is not None
    assert uuid.UUID(slug)
    # Stable across calls.
    assert (await client.get(url)).json()["organizer_slug"] == slug


async def _create_organization(
    client: AsyncClient, token: str, name: str, colors: dict[str, str] | None = None
) -> dict[str, object]:
    created = await client.post(
        "/api/organizations/mine", json={"name": name}, headers=_auth_headers(token)
    )
    assert created.status_code == 201
    if colors is None:
        return created.json()
    patched = await client.patch(
        f"/api/organizations/{created.json()['id']}", json=colors, headers=_auth_headers(token)
    )
    assert patched.status_code == 200
    return patched.json()


async def test_getPublicCircle_organization_carriesOrgColors_whenOrgHasColors(
    client: AsyncClient,
) -> None:
    token = await _register_organizer(client, "pt.theme1@example.com")
    group_id = await _create_circle(client, token, "Krąg bordo")
    organization = await _create_organization(
        client, token, "Bordowe Nutki", {"primary_color": "#7A2A4F", "accent_color": "#a9c24f"}
    )

    response = await client.get(f"/api/public/groups/{group_id}")

    assert response.status_code == 200
    assert response.json()["organization"] == {
        "name": "Bordowe Nutki",
        "primary_color": organization["primary_color"],
        "accent_color": organization["accent_color"],
        "palette_preset": None,
    }


async def test_getPublicCircle_organization_isObjectWithNullColors_whenOrgHasNoColors(
    client: AsyncClient,
) -> None:
    token = await _register_organizer(client, "pt.theme2@example.com")
    group_id = await _create_circle(client, token, "Krąg bez kolorów")
    await _create_organization(client, token, "Bezbarwne Nutki")

    response = await client.get(f"/api/public/groups/{group_id}")

    assert response.status_code == 200
    assert response.json()["organization"] == {
        "name": "Bezbarwne Nutki",
        "primary_color": None,
        "accent_color": None,
        "palette_preset": None,
    }


async def test_getPublicCircle_organization_carriesPalettePreset_whenOrgHasPreset(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token = await _register_organizer(client, "pt.theme6@example.com")
    group_id = await _create_circle(client, token, "Krąg oceaniczny")
    organization = await _create_organization(client, token, "Oceaniczne Nutki")
    stored = await db_session.get(Organization, organization["id"])
    assert stored is not None
    stored.palette_preset = "OCEAN"
    await db_session.commit()

    response = await client.get(f"/api/public/groups/{group_id}")

    assert response.status_code == 200
    assert response.json()["organization"] == {
        "name": "Oceaniczne Nutki",
        "primary_color": None,
        "accent_color": None,
        "palette_preset": "OCEAN",
    }


async def test_getPublicCircle_organizerDisplayName_isOrgNameWhenOrgExists_elseProfileName(
    client: AsyncClient,
) -> None:
    token = await _register_organizer(client, "pt.orgname1@example.com")
    group_id = await _create_circle(client, token, "Krąg z nazwą organizacji")
    url = f"/api/public/groups/{group_id}"
    profile_name = (await client.get(url)).json()["organizer_display_name"]
    assert profile_name is not None

    await _create_organization(client, token, "Śpiewające Skrzaty")

    response = await client.get(url)
    assert response.status_code == 200
    assert response.json()["organizer_display_name"] == "Śpiewające Skrzaty"
    assert profile_name != "Śpiewające Skrzaty"


async def test_getPublicCircle_organization_isNull_whenOrganizerHasNoOrganization(
    client: AsyncClient,
) -> None:
    token = await _register_organizer(client, "pt.theme3@example.com")
    group_id = await _create_circle(client, token, "Krąg bez organizacji motywu")

    response = await client.get(f"/api/public/groups/{group_id}")

    assert response.status_code == 200
    body = response.json()
    assert "organization" in body
    assert body["organization"] is None
    assert uuid.UUID(body["organizer_slug"])


async def test_getPublicCircle_organization_isNull_whenCircleHasNoActiveLeadership(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token = await _register_organizer(client, "pt.theme4@example.com")
    group_id = await _create_circle(client, token, "Krąg bez prowadzącego")
    await _create_organization(
        client, token, "Porzucone Nutki", {"primary_color": "#7A2A4F", "accent_color": "#a9c24f"}
    )
    leadership = (
        await db_session.execute(
            select(Leadership).where(Leadership.to_group_id == uuid.UUID(str(group_id)))
        )
    ).scalar_one()
    leadership.valid_to = clock.local_now().date()
    await db_session.commit()

    response = await client.get(f"/api/public/groups/{group_id}")

    assert response.status_code == 200
    body = response.json()
    assert body["organization"] is None
    assert body["organizer_display_name"] is None
    assert re.fullmatch(r"k-[0-9a-f]{12}", body["organizer_slug"])


async def test_getPublicCircle_privateReducedResponse_includesOrganization(
    client: AsyncClient,
) -> None:
    token = await _register_organizer(client, "pt.theme5@example.com")
    group_id = await _create_circle(client, token, "Krąg prywatny bordo")
    await _create_term(client, token, group_id, clock.local_now().date() + timedelta(days=7))
    private = await client.patch(
        f"/api/groups/{group_id}",
        json={"name": "Krąg prywatny bordo", "visibility": "PRIVATE"},
        headers=_auth_headers(token),
    )
    assert private.status_code == 200
    organization = await _create_organization(
        client, token, "Prywatne Nutki", {"primary_color": "#7A2A4F", "accent_color": "#a9c24f"}
    )
    expected_organization = {
        "name": "Prywatne Nutki",
        "primary_color": organization["primary_color"],
        "accent_color": organization["accent_color"],
        "palette_preset": None,
    }

    response = await client.get(f"/api/public/groups/{group_id}")
    access = await client.get(f"/api/public/groups/{group_id}/access")

    assert response.status_code == 200
    body = response.json()
    assert body["term"] is None
    assert body["guardians"] == []
    assert body["organization"] == expected_organization
    assert access.status_code == 200
    assert access.json()["access"]["can_view_content"] is False
    assert access.json()["group"]["organization"] == expected_organization


async def _register_personal_item(client: AsyncClient, token: str, product_name: str) -> int:
    resolved = await client.post(
        "/api/products/resolve",
        json={
            "name": product_name,
            "category_id": (await leaf_category_ids(client, _auth_headers(token)))[0],
        },
        headers=_auth_headers(token),
    )
    assert resolved.status_code == 200
    inv = await client.post(
        "/api/inventories",
        json={"inventory_type": "PERSONAL", "location": None},
        headers=_auth_headers(token),
    )
    assert inv.status_code == 201
    item = await client.post(
        "/api/inventory-items",
        json={
            "inventory_id": inv.json()["id"],
            "product_id": resolved.json()["id"],
            "condition": "GOOD",
            "location_id": await create_location(client, _auth_headers(token)),
        },
        headers=_auth_headers(token),
    )
    assert item.status_code == 201
    return item.json()["id"]


async def _set_preference(client: AsyncClient, token: str, item_id: int, mode: str) -> None:
    r = await client.put(
        f"/api/item-listing-preferences/{item_id}",
        json={"mode": mode},
        headers=_auth_headers(token),
    )
    assert r.status_code == 200


async def test_getPublicCircle_organizerAndAttendeeListings_visibleAnonymously(
    client: AsyncClient,
) -> None:
    """The exchange mechanism's whole point is that even an ANONYMOUS
    visitor to the public per-Term page can see what's on offer (taking one
    still requires an account) — the organizer's own moded item and an
    attendee's both show up, unauthenticated."""
    org_token = await _register_organizer(client, "pt.exchange.org@example.com")
    group_id = await _create_circle(client, org_token, "Krąg wymiany")
    term_id = await _create_term(
        client, org_token, group_id, clock.local_now().date() + timedelta(days=7)
    )
    org_item_id = await _register_personal_item(client, org_token, "Namiot")
    await _set_preference(client, org_token, org_item_id, "SWAP")

    attendee_token, attendee_party_id = await _register_guest(
        client, "pt.exchange.attendee@example.com"
    )
    rsvp = await client.post(
        f"/api/groups/{group_id}/rsvp",
        json={"term_id": term_id, "guardian_name": "ignored", "child_count": 0},
        headers=_auth_headers(attendee_token),
    )
    assert rsvp.status_code == 201
    attendee_item_id = await _register_personal_item(client, attendee_token, "Sanki")
    await _set_preference(client, attendee_token, attendee_item_id, "GIFT")

    response = await client.get(f"/api/public/groups/{group_id}?term_id={term_id}")

    assert response.status_code == 200
    listings = response.json()["term"]["item_listings"]
    assert {(row["item_id"], row["offered_types"][0]) for row in listings} == {
        (org_item_id, "SWAP"),
        (attendee_item_id, "GIFT"),
    }
    lister_names = {row["lister_display_name"] for row in listings}
    assert "Pt Exchange Org" in lister_names
    lister_by_item = {row["item_id"]: row["lister_party_id"] for row in listings}
    assert lister_by_item[attendee_item_id] == attendee_party_id


async def test_getPublicCircle_takenItem_staysListedWithAnonymousReservation(
    client: AsyncClient,
) -> None:
    org_token = await _register_organizer(client, "pt.exchange.taken@example.com")
    group_id = await _create_circle(client, org_token, "Krąg wzięty")
    term_id = await _create_term(
        client, org_token, group_id, clock.local_now().date() + timedelta(days=7)
    )
    item_id = await _register_personal_item(client, org_token, "Deskorolka")
    await _set_preference(client, org_token, item_id, "GIFT")

    taker_token, _ = await _register_guest(client, "pt.exchange.taker@example.com")
    await client.post(
        f"/api/groups/{group_id}/rsvp",
        json={"term_id": term_id, "guardian_name": "ignored", "child_count": 0},
        headers=_auth_headers(taker_token),
    )
    take = await client.post(
        f"/api/items/{item_id}/take",
        json={"context": {"kind": "TERM", "id": term_id}, "reservation_type": "GIFT"},
        headers=_auth_headers(taker_token),
    )
    assert take.status_code == 200

    response = await client.get(f"/api/public/groups/{group_id}?term_id={term_id}")
    [listing] = response.json()["term"]["item_listings"]
    assert listing["item_id"] == item_id
    assert listing["reservation"] == {"by_name": None, "by_me": False}


async def test_getPublicCircle_termOccursOnInPast_listingsStillVisible(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """Unlike `list_browsable_term_item_listings` (authenticated browsing —
    correctly hidden once a Term passes, since there's nothing left to
    take), the public page's `item_listings` must stay visible for a past
    Term: `needed_items` on the same response is never date-filtered, and
    `get_public_circle_view` falls back to the most recent PAST Term
    whenever a Circle has no upcoming one — so a still-`AVAILABLE` listing
    disappearing there just because the Term already occurred would make
    an already-visited public page silently go blank."""
    org_token = await _register_organizer(client, "pt.exchange.past@example.com")
    group_id = await _create_circle(client, org_token, "Krąg miniony")
    term_id = await _create_term(
        client, org_token, group_id, clock.local_now().date() + timedelta(days=7)
    )
    item_id = await _register_personal_item(client, org_token, "Rower")
    await _set_preference(client, org_token, item_id, "GIFT")

    term = (await db_session.execute(select(Term).where(Term.id == term_id))).scalar_one()
    term.occurs_on = clock.local_now() - timedelta(days=1)
    await db_session.commit()

    response = await client.get(f"/api/public/groups/{group_id}?term_id={term_id}")

    assert response.status_code == 200
    listings = response.json()["term"]["item_listings"]
    assert {(row["item_id"], row["offered_types"][0]) for row in listings} == {(item_id, "GIFT")}


async def test_getPublicCircle_pledgedNeededItem_exposesPledgerPartyId(client: AsyncClient) -> None:
    token = await _register_organizer(client, "pt.pledger.owner@example.com")
    group_id = await _create_circle(client, token, "Krąg z deklaracją")
    term_id = await _create_term(
        client, token, group_id, clock.local_now().date() + timedelta(days=7)
    )
    needed_item_id = await _create_needed_item(client, token, term_id, "Bębenek", "bębenek")
    guest_token, guest_party_id = await _register_guest(client, "pt.pledger.guest@example.com")
    await _rsvp(client, guest_token, group_id, term_id)
    pledge = await client.post(
        "/api/pledges",
        json={"needed_item_id": needed_item_id},
        headers=_auth_headers(guest_token),
    )
    assert pledge.status_code == 201

    response = await client.get(f"/api/public/groups/{group_id}?term_id={term_id}")

    item = response.json()["term"]["needed_items"][0]
    assert item["claimed_by_party_id"] == guest_party_id
    assert item["claimed_by_name"] == "Pt Pledger Guest"


PUBLIC_ITEM_LISTING_KEYS = {
    "id",
    "item_id",
    "product_name",
    "condition",
    "offered_types",
    "lister_party_id",
    "lister_display_name",
    "is_featured",
    "thumb_url",
    "added_at",
    "reservation",
    "pending_proposals",
    "proposed_by_me",
}


async def test_getPublicCircle_itemListing_carriesAddedAtAsNaiveUtcPreferenceCreatedAt(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    org_token = await _register_organizer(client, "pt.added.org@example.com")
    group_id = await _create_circle(client, org_token, "Krąg dodanych")
    term_id = await _create_term(
        client, org_token, group_id, clock.local_now().date() + timedelta(days=7)
    )
    item_id = await _register_personal_item(client, org_token, "Hulajnoga")
    await _set_preference(client, org_token, item_id, "GIFT")
    created_at = await db_session.scalar(
        select(ItemListingPreference.created_at).where(
            ItemListingPreference.item_id == uuid.UUID(str(item_id))
        )
    )

    response = await client.get(f"/api/public/groups/{group_id}?term_id={term_id}")

    assert response.status_code == 200
    [listing] = response.json()["term"]["item_listings"]
    assert set(listing) == PUBLIC_ITEM_LISTING_KEYS
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?", listing["added_at"])
    assert datetime.fromisoformat(listing["added_at"]) == created_at


async def _suspend_organization(db_session: AsyncSession, party_id: object) -> None:
    """End the party's OWNER membership by SQL, as a suspension would."""
    owner_roles = select(OrganizationRole.id).where(
        OrganizationRole.party_id == uuid.UUID(str(party_id)),
        OrganizationRole.role_type == OrganizationRoleType.OWNER,
    )
    await db_session.execute(
        update(OrganizationMembership)
        .where(
            OrganizationMembership.from_role_id.in_(owner_roles),
            OrganizationMembership.valid_to.is_(None),
        )
        .values(valid_to=clock.local_now().date())
    )
    await db_session.commit()


async def test_getPublicCircleAccess_listerWithOrganization_listerIsOrganizationReserverStaysPerson(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    org_token = await _register_organizer(client, "pt.orglister.org@example.com")
    me = await client.get("/api/people/me", headers=_auth_headers(org_token))
    lister_party_id = me.json()["party_id"]
    group_id = await _create_circle(client, org_token, "Krąg wystawcy")
    term_id = await _create_term(
        client, org_token, group_id, clock.local_now().date() + timedelta(days=7)
    )
    item_id = await _register_personal_item(client, org_token, "Książeczki")
    await _set_preference(client, org_token, item_id, "GIFT")
    await _create_organization(client, org_token, "Rodzinny Grajdołek")
    taker_token = await _register_organizer(client, "pt.orglister.taker@example.com")
    await _create_organization(client, taker_token, "Fundacja Biorcy")
    rsvp = await client.post(
        f"/api/groups/{group_id}/rsvp",
        json={"term_id": term_id, "guardian_name": "ignored", "child_count": 0},
        headers=_auth_headers(taker_token),
    )
    assert rsvp.status_code == 201, rsvp.text
    take = await client.post(
        f"/api/items/{item_id}/take",
        json={"context": {"kind": "TERM", "id": term_id}, "reservation_type": "GIFT"},
        headers=_auth_headers(taker_token),
    )
    assert take.status_code == 200, take.text
    viewer_token, _ = await _register_guest(client, "pt.orglister.viewer@example.com")
    url = f"/api/public/groups/{group_id}/access?term_id={term_id}"

    async def listing() -> dict[str, object]:
        response = await client.get(url, headers=_auth_headers(viewer_token))
        assert response.status_code == 200, response.text
        [row] = response.json()["group"]["term"]["item_listings"]
        return dict(row)

    before = await listing()
    assert before["lister_display_name"] == "Rodzinny Grajdołek"
    assert before["reservation"] == {"by_name": "Pt Orglister Taker", "by_me": False}

    await _suspend_organization(db_session, lister_party_id)
    assert (await listing())["lister_display_name"] == "Pt Orglister Org"
