"""`GET /api/plans/me`: the caller's derived plan (USER, or ORGANIZATION_BASIC
once they own an Organization) with its limits, the usage counted by the cap
predicates (live led groups, featured marks incl. PRIVATE, own scenes incl.
blocked) and the upgrade offer; login-only, never cached by a shared cache,
at a statement count constant in rows (audit M1: USER 6 / owner 7)."""

from __future__ import annotations

import uuid
from typing import Any

from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.plans.models import PlanCode
from tests.conftest import count_queries, set_plan_limits
from tests.test_event_item_reservations import _listed_items
from tests.test_organizer_page import _circle
from tests.test_scene_templates_api import LAYOUT
from tests.test_term_item_listings import _auth, _register

URL = "/api/plans/me"
USER_STATEMENTS = 6
OWNER_STATEMENTS = 7
BASIC_LIMITS = {"groups": 10, "featured": 5, "scenes": 10}


async def _my_plan(client: AsyncClient, token: str) -> dict[str, Any]:
    response = await client.get(URL, headers=_auth(token))
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "private, no-store"
    body: dict[str, Any] = response.json()
    return body


async def _found_organization(client: AsyncClient, token: str, name: str) -> None:
    created = await client.post(
        "/api/organizations/mine", json={"name": name}, headers=_auth(token)
    )
    assert created.status_code == 201, created.text


async def test_getMyPlan_personThenOrganizationOwner_switchesPlanAndDropsUpgrade(
    client: AsyncClient,
) -> None:
    token, _ = await _register(client, "GUEST", "myplan.switch@example.com")

    before = await _my_plan(client, token)
    await _found_organization(client, token, "Plan Switch Fundacja")
    after = await _my_plan(client, token)

    assert before == {
        "plan": "USER",
        "name": "Użytkownik",
        "limits": {"groups": 3, "featured": 3, "scenes": 3},
        "usage": {"groups": 0, "featured": 0, "scenes": 0},
        "upgrade": {
            "plan": "ORGANIZATION_BASIC",
            "name": "Organizacja Basic",
            "limits": BASIC_LIMITS,
        },
    }
    assert after == {
        "plan": "ORGANIZATION_BASIC",
        "name": "Organizacja Basic",
        "limits": BASIC_LIMITS,
        "usage": {"groups": 0, "featured": 0, "scenes": 0},
        "upgrade": None,
    }


async def test_getMyPlan_usage_capPredicatesAndAnonymous401(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await _register(client, "GUEST", "myplan.usage@example.com")
    live_group = await _circle(client, token, "Żywa grupa")
    deleted_group = await _circle(client, token, "Usunięta grupa")
    await db_session.execute(
        text("UPDATE groups SET deleted_at = now() WHERE id = :id"), {"id": deleted_group}
    )
    public_item, private_item = await _listed_items(
        client, token, ("Plan publiczny", "GIFT"), ("Plan prywatny", "GIFT")
    )
    private = await client.put(
        f"/api/item-listing-preferences/{private_item}",
        json={"mode": "GIFT", "visibility": "PRIVATE"},
        headers=_auth(token),
    )
    assert private.status_code == 200, private.text
    for item_id in (public_item, private_item):
        featured = await client.put(
            f"/api/item-listing-preferences/{item_id}/featured",
            json={"featured": True},
            headers=_auth(token),
        )
        assert featured.status_code == 200, featured.text
    scene_ids = []
    for name in ("Plan scena 1", "Plan scena 2"):
        scene = await client.post(
            "/api/scenes",
            json={"name": name, "category": "BASIC", "layout": LAYOUT},
            headers=_auth(token),
        )
        assert scene.status_code == 201, scene.text
        scene_ids.append(uuid.UUID(scene.json()["id"]))
    await db_session.execute(
        text("UPDATE scene_templates SET blocked_at = now() WHERE id = :id"), {"id": scene_ids[0]}
    )
    await db_session.commit()

    body = await _my_plan(client, token)
    anonymous = await client.get(URL)

    assert live_group != deleted_group
    assert body["usage"] == {"groups": 1, "featured": 2, "scenes": 2}
    assert anonymous.status_code == 401


async def _statements(client: AsyncClient, engine: AsyncEngine, token: str) -> int:
    with count_queries(engine) as statements:
        response = await client.get(URL, headers=_auth(token))
    assert response.status_code == 200, response.text
    return len(statements)


async def _with_groups(client: AsyncClient, prefix: str, count: int, *, owner: bool) -> str:
    token, _ = await _register(client, "GUEST", f"{prefix}.{count}@example.com")
    if owner:
        await _found_organization(client, token, f"Fundacja {prefix} {count}")
    for index in range(count):
        await _circle(client, token, f"Grupa {prefix} {index}")
    return token


async def test_getMyPlan_oneVsFourGroups_constantStatementsPinnedPerPlan(
    client: AsyncClient, engine: AsyncEngine, db_session: AsyncSession
) -> None:
    await set_plan_limits(db_session, PlanCode.USER, groups=4)
    counts: dict[bool, list[int]] = {}
    for owner in (False, True):
        tokens = [
            await _with_groups(client, f"myplan-q-{owner}", count, owner=owner) for count in (1, 4)
        ]
        counts[owner] = [await _statements(client, engine, token) for token in tokens]

    assert counts[False][0] == counts[False][1], counts
    assert counts[True][0] == counts[True][1], counts
    assert (counts[False][0], counts[True][0]) == (USER_STATEMENTS, OWNER_STATEMENTS)
