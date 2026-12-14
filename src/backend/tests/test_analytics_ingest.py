"""The page-view beacon `POST /api/visits` (spec §3 "Ingest"): always 204
with `Cache-Control: no-store` unless the body is invalid (400), written in
its own session looked up as `app.db.async_session_factory`, which these
tests patch to yield the test session."""

from __future__ import annotations

import logging
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app import db as app_db
from app.analytics.application import visit_limiter
from app.analytics.application.visit_limiter import PER_VISIT_EVENT_CAP, VisitLimiter, limiter
from app.analytics.models import AnalyticsEvent
from app.config import settings
from tests.conftest import count_queries

BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0"


@pytest.fixture
def analytics_on(monkeypatch: pytest.MonkeyPatch, db_session: AsyncSession) -> None:
    @asynccontextmanager
    async def _session() -> AsyncIterator[AsyncSession]:
        yield db_session

    monkeypatch.setattr(settings, "analytics_enabled", True)
    monkeypatch.setattr(settings, "app_public_base_url", "https://gooo.pl")
    monkeypatch.setattr(app_db, "async_session_factory", _session)


def _body(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "name": "page_view",
        "visit_id": str(uuid.uuid4()),
        "route": "/[slug]/product/[id]",
        "entity_type": "item",
        "entity_id": str(uuid.uuid4()),
        "entity_slug": None,
        "landing": False,
    }
    body.update(overrides)
    return body


async def _post(
    client: AsyncClient, body: dict[str, Any], headers: dict[str, str] | None = None
) -> Any:
    return await client.post(
        "/api/visits", json=body, headers={"User-Agent": BROWSER_UA, **(headers or {})}
    )


async def _events(db_session: AsyncSession) -> list[AnalyticsEvent]:
    result = await db_session.execute(
        select(AnalyticsEvent)
        .where(AnalyticsEvent.name == "page_view")
        .order_by(AnalyticsEvent.occurred_at, AnalyticsEvent.id)
        .execution_options(populate_existing=True)
    )
    return list(result.scalars())


async def _register(client: AsyncClient, email: str, role: str = "GUEST") -> dict[str, Any]:
    response = await client.post(
        "/api/auth/register", json={"role": role, "email": email, "password": "secret123"}
    )
    assert response.status_code == 201, response.text
    return dict(response.json())


async def test_postVisit_validBody_204NoStoreOneRowInTwoStatements(
    client: AsyncClient, db_session: AsyncSession, engine: AsyncEngine, analytics_on: None
) -> None:
    body = _body()

    with count_queries(engine) as statements:
        response = await _post(client, body)

    assert response.status_code == 204
    assert response.headers["cache-control"] == "no-store"
    assert len(statements) == 2
    (event,) = await _events(db_session)
    assert (
        event.name,
        event.visit_id,
        event.party_id,
        event.route,
        event.entity_type,
        event.entity_id,
        event.landing,
        event.source,
        event.utm_source,
        event.props,
    ) == (
        "page_view",
        uuid.UUID(body["visit_id"]),
        None,
        "/[slug]/product/[id]",
        "item",
        uuid.UUID(body["entity_id"]),
        False,
        None,
        None,
        None,
    )


@pytest.mark.parametrize(
    "overrides",
    [
        {"name": "login"},
        {"route": "/Kat/<script>"},
        {"route": "/" + "a" * 120},
        {"ip": "1.2.3.4"},
        {"entity_slug": "muzyczne-skrzaty"},
        {"entity_type": "organization", "entity_id": None, "entity_slug": "Zła Nazwa"},
        {"entity_type": "user"},
        {"visit_id": None},
        {"landing": True, "utm_source": "news\nletter"},
        {"landing": True, "utm_campaign": "x" * 81},
        {"landing": True, "referrer": "https://example.com/" + "a" * 500},
    ],
)
async def test_postVisit_invalidBody_400AndNoRow(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None, overrides: dict[str, Any]
) -> None:
    body = _body(**overrides)
    if overrides.get("visit_id", "") is None:
        del body["visit_id"]

    response = await _post(client, body)

    assert response.status_code == 400, response.text
    assert await _events(db_session) == []


async def test_postVisit_botUserAgentOrOverVisitCap_204WithoutRow(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    capped = _body()
    for _ in range(PER_VISIT_EVENT_CAP):
        assert limiter.acquire(uuid.UUID(capped["visit_id"]))

    bot = await _post(
        client, _body(), {"User-Agent": "Googlebot/2.1 (+http://www.google.com/bot.html)"}
    )
    empty = await _post(client, _body(), {"User-Agent": ""})
    over = await _post(client, capped)

    assert (bot.status_code, empty.status_code, over.status_code) == (204, 204, 204)
    assert await _events(db_session) == []


def test_visitLimiter_fullOfVisits_refusesUnseenUntilHourlyClear(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(visit_limiter, "MAX_TRACKED_VISITS", 3)
    now = [0.0]
    guard = VisitLimiter(clock=lambda: now[0])
    seen = [uuid.uuid4() for _ in range(3)]
    assert all(guard.acquire(visit) for visit in seen)

    unseen = uuid.uuid4()
    assert guard.acquire(unseen) is False
    assert guard.acquire(seen[0]) is True

    now[0] = 60 * 60
    assert guard.acquire(unseen) is True


async def test_postVisit_identity_bearerOnlyResolvesParty(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    registered = await _register(client, "ingest.identity@example.com")
    token = registered["token"]

    sent: dict[str, uuid.UUID | None] = {}
    for headers, party_id in (
        ({"Authorization": "Bearer not-a-jwt"}, None),
        ({"Cookie": f"auth_token={token}"}, None),
        ({"Authorization": f"Bearer {token}"}, uuid.UUID(registered["party_id"])),
    ):
        body = _body()
        sent[body["visit_id"]] = party_id
        response = await _post(client, body, headers)
        assert response.status_code == 204

    parties = {str(event.visit_id): event.party_id for event in await _events(db_session)}
    assert parties == sent


@pytest.mark.parametrize(
    ("landing", "extra", "expected"),
    [
        (True, {"utm_source": "FaceBook", "referrer": "https://google.com"}, "facebook"),
        (True, {"referrer": "https://m.facebook.com"}, "facebook.com"),
        (True, {"referrer": "https://www.Google.pl"}, "google.pl"),
        (True, {"referrer": "https://gooo.pl"}, None),
        (True, {"referrer": "https://skrzaty.gooo.pl"}, None),
        (True, {"referrer": "http://test"}, None),
        (True, {}, None),
        (False, {"utm_source": "facebook", "referrer": "https://m.facebook.com"}, None),
    ],
)
async def test_postVisit_sourceRules(
    client: AsyncClient,
    db_session: AsyncSession,
    analytics_on: None,
    landing: bool,
    extra: dict[str, str],
    expected: str | None,
) -> None:
    response = await _post(client, _body(landing=landing, utm_campaign="zima", **extra))

    assert response.status_code == 204
    (event,) = await _events(db_session)
    assert (event.landing, event.source) == (landing, expected)
    assert event.utm_campaign == ("zima" if landing else None)
    assert event.utm_source == (extra.get("utm_source") if landing else None)


async def test_postVisit_organizationSlug_resolvesIdOrDropsEntity(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    token = (await _register(client, "ingest.org@example.com", "ORGANIZER"))["token"]
    created = await client.post(
        "/api/organizations/mine",
        json={"name": "Ingest Skrzaty"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert created.status_code == 201, created.text
    organization = created.json()

    visits = []
    for slug in (organization["slug"], "nie-ma-takiej"):
        body = _body(route="/[slug]", entity_type="organization", entity_id=None, entity_slug=slug)
        visits.append(uuid.UUID(body["visit_id"]))
        response = await _post(client, body)
        assert response.status_code == 204

    by_visit = {event.visit_id: event for event in await _events(db_session)}
    known, unknown = (by_visit[visit] for visit in visits)
    assert (known.entity_type, known.entity_id) == ("organization", uuid.UUID(organization["id"]))
    assert (unknown.entity_type, unknown.entity_id, unknown.route) == (None, None, "/[slug]")


async def test_postVisit_flagOffOrFailingSession_204(
    client: AsyncClient,
    db_session: AsyncSession,
    engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    @asynccontextmanager
    async def _broken() -> AsyncIterator[AsyncSession]:
        raise ConnectionError("database down")
        yield db_session  # pragma: no cover

    monkeypatch.setattr(app_db, "async_session_factory", _broken)

    with count_queries(engine) as statements:
        off = await _post(client, _body())
    assert (off.status_code, off.headers["cache-control"], statements) == (204, "no-store", [])

    monkeypatch.setattr(settings, "analytics_enabled", True)
    with caplog.at_level(logging.WARNING):
        failed = await _post(client, _body())

    assert (failed.status_code, failed.headers["cache-control"]) == (204, "no-store")
    warnings = [r.getMessage() for r in caplog.records if r.levelno == logging.WARNING]
    assert warnings == ["analytics ingest failed: ConnectionError"]
    assert await _events(db_session) == []
