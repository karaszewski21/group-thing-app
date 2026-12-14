"""Analytics end to end: beacons and server events written through the real
routes, one rollup run over them, then the three reads (admin, group stats,
the Organization's traffic) as the user sees them; and the flag-off path
across the beacon, the job (scheduled, purging only) and the three reads
together."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import date, datetime, time, timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

import app.main as main
from app import db as app_db
from app.analytics.application import rollup
from app.analytics.models import AnalyticsDaily, AnalyticsEvent
from app.config import settings
from app.groups.models import Term
from app.users.models import UserProfile
from tests.test_analytics_ingest import BROWSER_UA
from tests.test_analytics_rollup import _at, _today
from tests.test_category_tree import _admin
from tests.test_organizer_page import _circle, _organization_slug
from tests.test_term_item_listings import _auth, _register
from tests.test_wants_scan_removed import (  # noqa: F401 (fixture used by name)
    _lifespan_on_test_session,
    _RecordingScheduler,
)


@pytest.fixture
def analytics_on(monkeypatch: pytest.MonkeyPatch, db_session: AsyncSession) -> None:
    @asynccontextmanager
    async def _session() -> AsyncIterator[AsyncSession]:
        yield db_session

    monkeypatch.setattr(settings, "analytics_enabled", True)
    monkeypatch.setattr(settings, "app_public_base_url", "https://gooo.pl")
    monkeypatch.setattr(app_db, "async_session_factory", _session)


def _yesterday() -> date:
    return _today() - timedelta(days=1)


def _view(visit_id: uuid.UUID, route: str = "/", **fields: Any) -> dict[str, Any]:
    return {"name": "page_view", "visit_id": str(visit_id), "route": route, **fields}


async def _beacon(
    client: AsyncClient, body: dict[str, Any], headers: dict[str, str] | None = None
) -> None:
    response = await client.post(
        "/api/visits", json=body, headers={"User-Agent": BROWSER_UA, **(headers or {})}
    )
    assert response.status_code == 204, response.text


async def _roll_up_yesterday(db: AsyncSession, *signed_up: uuid.UUID) -> None:
    """Moves the given parties' signups and every page view and signup event
    of today to yesterday noon, then runs the rollup for yesterday."""
    yesterday = _yesterday()
    await db.execute(
        update(UserProfile)
        .where(UserProfile.party_id.in_(signed_up))
        .values(created_at=_at(yesterday, 9))
    )
    await db.execute(
        update(AnalyticsEvent)
        .where(AnalyticsEvent.name.in_(("page_view", "signup")))
        .values(occurred_at=_at(yesterday, 12))
    )
    await db.commit()
    result = await rollup.run_rollup(db, today=_today())
    assert result.days == 1


async def test_beaconsAndSignup_rollupThenAdminRead_eventsBasisWithTrafficAndVisitFunnel(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    admin = await _admin(client, db_session, "e2e.analytics.admin@example.com")
    visits = [uuid.uuid4() for _ in range(3)]
    for visit in visits:
        await _beacon(client, _view(visit, landing=True, utm_source="FB", utm_campaign="wiosna"))
    registered = await client.post(
        "/api/auth/register",
        json={
            "role": "GUEST",
            "email": "e2e.analytics.visitor@example.com",
            "password": "secret123",
        },
        headers={"X-Visit-Id": str(visits[0])},
    )
    assert registered.status_code == 201, registered.text
    token, party_id = registered.json()["token"], uuid.UUID(registered.json()["party_id"])
    await _beacon(
        client,
        _view(visits[0], "/[slug]/product/[id]", entity_type="item", entity_id=str(uuid.uuid4())),
        _auth(token),
    )

    await _roll_up_yesterday(db_session, party_id)
    response = await client.get("/api/admin/analytics", params={"period": 7}, headers=admin)

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["active_basis"] == "events"
    kpis = {kpi["code"]: kpi["value"] for kpi in body["kpis"]}
    assert (kpis["visits"], kpis["signups"], kpis["active_users_7d"]) == (3, 1, 1)
    assert body["active"] == {"dau": 1, "wau": 1, "mau": 1, "returning": 0}
    assert body["funnel_visit"]["current"] == {
        "landing": 3,
        "content_view": 1,
        "auth_view": 0,
        "signup": 1,
    }
    assert body["traffic"] == {
        "top_routes": [{"route": "/", "landings": 3, "previous": 0}],
        "top_sources": [{"source": "fb", "visits": 3, "previous": 0}],
        "campaigns": [{"campaign": "wiosna", "visits": 3}],
    }


async def test_termGroupAndOrganizationPageViews_rollupThenGroupAndOrganizationStatsCountThem(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    token, leader = await _register(client, "ORGANIZER", "e2e.analytics.leader@example.com")
    slug = await _organization_slug(client, token, "Analityka od końca")
    group_id = await _circle(client, token, "Krąg od końca")
    other_group = await _circle(client, token, "Krąg obok")
    term = Term(circle_group_id=group_id, occurs_on=datetime.combine(_yesterday(), time(18)))
    db_session.add(term)
    await db_session.flush()
    term_view = {"entity_type": "term", "entity_id": str(term.id)}
    for _ in range(3):
        await _beacon(
            client,
            _view(
                uuid.uuid4(),
                "/[slug]/group/[id]/term/[id]",
                landing=True,
                referrer="https://www.google.com/",
                **term_view,
            ),
        )
    group_view = {"entity_type": "group", "entity_id": str(group_id)}
    await _beacon(client, _view(uuid.uuid4(), "/[slug]/group/[id]", **group_view))
    other_view = {"entity_type": "group", "entity_id": str(other_group)}
    await _beacon(client, _view(uuid.uuid4(), "/[slug]/group/[id]", **other_view))
    for _ in range(2):
        await _beacon(
            client, _view(uuid.uuid4(), "/[slug]", entity_type="organization", entity_slug=slug)
        )

    await _roll_up_yesterday(db_session, leader)
    stats = await client.get(f"/api/groups/{group_id}/stats", headers=_auth(token))
    organization = await client.get("/api/organizations/mine/stats", headers=_auth(token))

    assert stats.status_code == 200, stats.text
    body = stats.json()
    [term_stats] = body["terms"]
    assert (term_stats["term_id"], term_stats["views"], term_stats["visits"]) == (
        str(term.id),
        3,
        3,
    )
    assert (body["last_90_days"]["views"], body["last_90_days"]["visits"]) == (4, 4)
    assert body["all_time"]["views"] == 4
    assert body["sources_90d"] == [{"source": "google.com", "visits": 3}]
    assert organization.status_code == 200, organization.text
    assert organization.json()["traffic"] == {
        "page_views_90d": 2,
        "visits_90d": 2,
        "sources_90d": [],
    }


@pytest.mark.usefixtures("_lifespan_on_test_session")
async def test_analyticsOff_beaconJobAndAllThreeReads_noRowPurgeOnlyJobDisabledShapes(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    assert settings.analytics_enabled is False
    admin = await _admin(client, db_session, "e2e.analytics.off.admin@example.com")
    token, _ = await _register(client, "ORGANIZER", "e2e.analytics.off.leader@example.com")
    slug = await _organization_slug(client, token, "Analityka wyłączona")
    group_id = await _circle(client, token, "Krąg wyłączony")
    await _beacon(
        client, _view(uuid.uuid4(), "/[slug]", entity_type="organization", entity_slug=slug)
    )
    db_session.add(
        AnalyticsEvent(
            name="page_view",
            visit_id=uuid.uuid4(),
            occurred_at=_at(_today() - timedelta(days=rollup.RAW_RETENTION_DAYS + 1), 12),
        )
    )
    await db_session.commit()

    async with main.lifespan(main.app):
        pass
    assert main._run_analytics_rollup in _RecordingScheduler.jobs
    await main._run_analytics_rollup()
    admin_read = await client.get("/api/admin/analytics", params={"period": 7}, headers=admin)
    group_read = await client.get(f"/api/groups/{group_id}/stats", headers=_auth(token))
    organization_read = await client.get("/api/organizations/mine/stats", headers=_auth(token))

    assert await db_session.scalar(select(func.count()).select_from(AnalyticsEvent)) == 0
    assert await db_session.scalar(select(func.count()).select_from(AnalyticsDaily)) == 0
    assert [admin_read.status_code, group_read.status_code, organization_read.status_code] == [
        200,
        200,
        200,
    ]
    assert admin_read.json()["enabled"] is False
    assert set(admin_read.json().values()) == {False, None}
    assert group_read.json()["enabled"] is False
    assert set(group_read.json().values()) == {False, None}
    assert organization_read.json()["traffic"] is None
