"""Admin plans API (spec Requirement 7): the ADMIN read and compare-on-write
of both `plans` rows with Polish 400s and the stale 409, plus the
`limits_for` read every capped write uses (audit M1: USER 2 / owner 3
statements)."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.plans import service as plans_service
from app.plans.models import PlanCode
from tests.conftest import count_queries, set_plan_limits
from tests.test_category_tree import _admin, _register

URL = "/api/admin/plans"
PLAN_KEYS = {
    "plan",
    "name",
    "max_active_groups",
    "max_featured_items",
    "max_user_scenes",
    "updated_at",
}
STALE_MESSAGE = "Ustawienia zostały zmienione w międzyczasie. Odśwież stronę."
EACH_ONCE_MESSAGE = "Podaj limity każdego planu dokładnie raz."
_LIMIT_KEYS = ("max_active_groups", "max_featured_items", "max_user_scenes")


async def _plans(client: AsyncClient, headers: dict[str, str]) -> list[dict[str, Any]]:
    response = await client.get(URL, headers=headers)
    assert response.status_code == 200, response.text
    assert set(response.json()) == {"plans"}
    return list(response.json()["plans"])


def _row(plan: dict[str, Any], **change: Any) -> dict[str, Any]:
    """One PUT row: the plan code, its limits and the compare token."""
    keys = ("plan", *_LIMIT_KEYS, "updated_at")
    return {**{key: plan[key] for key in keys}, **change}


async def test_getPlans_admin_returnsExactKeysInPlanOrder(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "plans-keys@example.com")

    plans = await _plans(client, headers)

    assert [set(plan) for plan in plans] == [PLAN_KEYS, PLAN_KEYS]
    assert [
        (plan["plan"], plan["name"], *(plan[key] for key in _LIMIT_KEYS)) for plan in plans
    ] == [
        ("USER", "Użytkownik", 3, 3, 3),
        ("ORGANIZATION_BASIC", "Organizacja Basic", 10, 5, 10),
    ]


async def test_plans_nonAdmin_forbidden(client: AsyncClient, db_session: AsyncSession) -> None:
    admin = await _admin(client, db_session, "plans-admin@example.com")
    plans = await _plans(client, admin)
    headers = await _register(client, "plans-user@example.com")

    read = await client.get(URL, headers=headers)
    write = await client.put(URL, json={"plans": [_row(plan) for plan in plans]}, headers=headers)

    assert read.status_code == 403
    assert write.status_code == 403


async def test_putPlans_bothRows_roundTrip(client: AsyncClient, db_session: AsyncSession) -> None:
    headers = await _admin(client, db_session, "plans-roundtrip@example.com")
    user, organization = await _plans(client, headers)

    response = await client.put(
        URL,
        json={
            "plans": [
                _row(organization, max_active_groups=20, max_featured_items=0),
                _row(user, max_active_groups=4, max_user_scenes=100),
            ]
        },
        headers=headers,
    )

    assert response.status_code == 200, response.text
    saved = response.json()["plans"]
    assert saved == await _plans(client, headers)
    assert [(plan["plan"], *(plan[key] for key in _LIMIT_KEYS)) for plan in saved] == [
        ("USER", 4, 3, 100),
        ("ORGANIZATION_BASIC", 20, 0, 10),
    ]


async def test_putPlans_staleUpdatedAt_conflictKeepsRows(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "plans-stale@example.com")
    user, organization = await _plans(client, headers)
    first = await client.put(
        URL,
        json={"plans": [_row(user, max_active_groups=5), _row(organization)]},
        headers=headers,
    )
    assert first.status_code == 200, first.text
    saved = await _plans(client, headers)

    stale = await client.put(
        URL,
        json={"plans": [_row(user), _row(organization, max_featured_items=1)]},
        headers=headers,
    )

    assert stale.status_code == 409, stale.text
    assert stale.json()["message"] == STALE_MESSAGE
    assert await _plans(client, headers) == saved


@pytest.mark.parametrize(
    ("index", "key", "value", "message"),
    [
        (
            1,
            "max_featured_items",
            21,
            "Wyróżnione rzeczy w planie Organizacja Basic muszą być liczbą całkowitą od 0 do 20.",
        ),
        (
            0,
            "max_active_groups",
            -1,
            "Aktywne grupy w planie Użytkownik muszą być liczbą całkowitą od 0 do 100.",
        ),
        (
            0,
            "max_user_scenes",
            101,
            "Własne sceny w planie Użytkownik muszą być liczbą całkowitą od 0 do 100.",
        ),
    ],
)
async def test_putPlans_outOfRange_badRequestNamingLabelAndPlan(
    client: AsyncClient,
    db_session: AsyncSession,
    index: int,
    key: str,
    value: int,
    message: str,
) -> None:
    headers = await _admin(client, db_session, "plans-range@example.com")
    plans = await _plans(client, headers)
    rows = [_row(plan) for plan in plans]
    rows[index][key] = value

    response = await client.put(URL, json={"plans": rows}, headers=headers)

    assert response.status_code == 400, response.text
    assert response.json()["message"] == message
    assert await _plans(client, headers) == plans


@pytest.mark.parametrize("case", ["missing", "duplicate", "string", "extra"])
async def test_putPlans_malformedBody_badRequest(
    client: AsyncClient, db_session: AsyncSession, case: str
) -> None:
    headers = await _admin(client, db_session, "plans-malformed@example.com")
    plans = await _plans(client, headers)
    user, organization = (_row(plan) for plan in plans)
    rows = {
        "missing": [user],
        "duplicate": [user, dict(user)],
        "string": [{**user, "max_active_groups": "3"}, organization],
        "extra": [{**user, "name": "Pro"}, organization],
    }[case]

    response = await client.put(URL, json={"plans": rows}, headers=headers)

    assert response.status_code == 400, response.text
    if case in {"missing", "duplicate"}:
        assert response.json()["message"] == EACH_ONCE_MESSAGE
    assert await _plans(client, headers) == plans


async def _party_id(db_session: AsyncSession, email: str) -> uuid.UUID:
    party_id = await db_session.scalar(
        text("SELECT party_id FROM user_profiles WHERE email = :email"), {"email": email}
    )
    assert party_id is not None
    return uuid.UUID(str(party_id))


async def test_limitsFor_userAndOwner_resolvePlanWithFixedStatements(
    client: AsyncClient, db_session: AsyncSession, engine: AsyncEngine
) -> None:
    await _register(client, "plans-limits-user@example.com")
    owner = await _register(client, "plans-limits-owner@example.com")
    founded = await client.post(
        "/api/organizations/mine", json={"name": "Fundacja Planów"}, headers=owner
    )
    assert founded.status_code == 201, founded.text
    await set_plan_limits(db_session, PlanCode.USER, groups=7)
    user_party = await _party_id(db_session, "plans-limits-user@example.com")
    owner_party = await _party_id(db_session, "plans-limits-owner@example.com")
    db_session.expunge_all()

    with count_queries(engine) as user_statements:
        user_limits = await plans_service.limits_for(db_session, user_party)
    db_session.expunge_all()
    with count_queries(engine) as owner_statements:
        owner_limits = await plans_service.limits_for(db_session, owner_party)

    assert (user_limits.code, user_limits.name, user_limits.groups) == (
        PlanCode.USER,
        "Użytkownik",
        7,
    )
    assert (user_limits.featured, user_limits.scenes) == (3, 3)
    assert (owner_limits.code, owner_limits.name) == (
        PlanCode.ORGANIZATION_BASIC,
        "Organizacja Basic",
    )
    assert (owner_limits.groups, owner_limits.featured, owner_limits.scenes) == (10, 5, 10)
    assert len(user_statements) == 2
    assert len(owner_statements) == 3


async def test_putPlans_featuredLimitLowered_keepsMarksRefusesNew(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    from tests.test_item_featured import _feature, _featured_at, _owner_with_items

    headers = await _admin(client, db_session, "plans-lowered@example.com")
    token, items = await _owner_with_items(client, "plans.lowered", 3)
    for item_id in items[:2]:
        assert (await _feature(client, token, item_id)).status_code == 200
    user, organization = await _plans(client, headers)

    lowered = await client.put(
        URL, json={"plans": [_row(user, max_featured_items=1), _row(organization)]}, headers=headers
    )
    refused = await _feature(client, token, items[2])
    kept = await _feature(client, token, items[0])

    assert lowered.status_code == 200, lowered.text
    assert refused.status_code == 409, refused.text
    assert refused.json()["message"] == "Możesz wyróżnić maksymalnie 1 rzecz."
    assert kept.status_code == 200, kept.text
    assert [await _featured_at(db_session, item_id) is not None for item_id in items] == [
        True,
        True,
        False,
    ]
