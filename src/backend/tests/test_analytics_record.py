"""Server analytics events: `login`, `signup` and `search` rows written by
the routers through `BackgroundTasks` (spec §3 "Server events"). The test
client's `ASGITransport` returns only after the background tasks ran, so the
rows and the statement counts are visible as soon as the request returns.
`app.db.async_session_factory` is patched to yield the test session."""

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
from app.analytics.models import AnalyticsEvent
from app.config import settings
from app.main import app
from tests.conftest import count_queries
from tests.test_google_login import CLIENT_ID, _fake_jwks, _sign_in, _use_verifier

PASSWORD = "secret123"


@pytest.fixture
def analytics_on(monkeypatch: pytest.MonkeyPatch, db_session: AsyncSession) -> None:
    @asynccontextmanager
    async def _session() -> AsyncIterator[AsyncSession]:
        yield db_session

    monkeypatch.setattr(settings, "analytics_enabled", True)
    monkeypatch.setattr(app_db, "async_session_factory", _session)


@pytest.fixture
def google(monkeypatch: pytest.MonkeyPatch) -> Any:
    from app.auth.google import get_google_verifier

    monkeypatch.setattr(settings, "google_client_id", CLIENT_ID)
    monkeypatch.setattr(settings, "auth_cookie_secure", False)
    _use_verifier(_fake_jwks)
    yield
    app.dependency_overrides.pop(get_google_verifier, None)


async def _events(db_session: AsyncSession) -> list[AnalyticsEvent]:
    result = await db_session.execute(
        select(AnalyticsEvent)
        .order_by(AnalyticsEvent.occurred_at)
        .execution_options(populate_existing=True)
    )
    return list(result.scalars())


async def _register(
    client: AsyncClient, email: str, headers: dict[str, str] | None = None
) -> dict[str, Any]:
    response = await client.post(
        "/api/auth/register",
        json={"role": "GUEST", "email": email, "password": PASSWORD},
        headers=headers or {},
    )
    assert response.status_code == 201, response.text
    return dict(response.json())


async def _login(client: AsyncClient, email: str, headers: dict[str, str] | None = None) -> Any:
    response = await client.post(
        "/api/auth/login", json={"email": email, "password": PASSWORD}, headers=headers or {}
    )
    assert response.status_code == 200, response.text
    return response


async def test_registerAndLogin_flagOn_writeSignupAndLoginWithPartyAndVisit(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    visit = uuid.uuid4()

    body = await _register(client, "rec.email@example.com", {"X-Visit-Id": str(visit)})
    await _login(client, "rec.email@example.com", {"X-Visit-Id": "not-a-uuid"})

    signup, login = await _events(db_session)
    party_id = uuid.UUID(body["party_id"])
    assert (signup.name, signup.props, signup.party_id, signup.visit_id) == (
        "signup",
        {"method": "EMAIL"},
        party_id,
        visit,
    )
    assert (login.name, login.props, login.party_id, login.visit_id) == (
        "login",
        {"method": "EMAIL"},
        party_id,
        None,
    )
    assert signup.route is None and signup.entity_id is None and signup.landing is False


async def test_googleSignIn_flagOn_signupOn201LoginOn200(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None, google: None
) -> None:
    first = await _sign_in(client)
    second = await _sign_in(client)

    assert (first.status_code, second.status_code) == (201, 200)
    party_id = uuid.UUID(first.json()["party_id"])
    rows = [(e.name, e.props, e.party_id) for e in await _events(db_session)]
    assert rows == [
        ("signup", {"method": "GOOGLE"}, party_id),
        ("login", {"method": "GOOGLE"}, party_id),
    ]


async def test_search_flagOn_firstPageWithPhraseOnly_writesAnonymousSearch(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    token = (await _register(client, "rec.search@example.com"))["token"]
    await db_session.execute(AnalyticsEvent.__table__.delete())
    visit = uuid.uuid4()
    headers = {"Authorization": f"Bearer {token}", "X-Visit-Id": str(visit)}

    found = await client.get(
        "/api/public/search", params={"q": "  rower   miejski  ", "mode": "events"}, headers=headers
    )
    second_page = await client.get(
        "/api/public/search", params={"q": "rower", "page": 2}, headers=headers
    )
    blank = await client.get("/api/public/search", params={"q": "   "}, headers=headers)

    assert {found.status_code, second_page.status_code, blank.status_code} == {200}
    (event,) = await _events(db_session)
    assert event.name == "search"
    assert event.props == {
        "phrase": "rower   miejski",
        "mode": "events",
        "total": found.json()["total"],
    }
    assert (event.visit_id, event.party_id) == (visit, None)


@pytest.mark.parametrize("phrase", ["rower" * 13, "tel 600123456", "jan@example.com"])
async def test_search_flagOn_phraseFailingPrivacyRules_recordedWithoutPhrase(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None, phrase: str
) -> None:
    response = await client.get("/api/public/search", params={"q": phrase})

    assert response.status_code == 200
    (event,) = await _events(db_session)
    assert event.props == {"mode": "items", "total": response.json()["total"]}


async def test_record_failingSession_responseUnchangedAndOneWarning(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    @asynccontextmanager
    async def _broken() -> AsyncIterator[AsyncSession]:
        raise ConnectionError("database down")
        yield db_session  # pragma: no cover

    monkeypatch.setattr(settings, "analytics_enabled", True)
    monkeypatch.setattr(app_db, "async_session_factory", _broken)

    with caplog.at_level(logging.WARNING):
        body = await _register(client, "rec.fail@example.com")

    assert set(body) == {"token", "party_id", "role"}
    warnings = [r.getMessage() for r in caplog.records if r.levelno == logging.WARNING]
    assert warnings == ["analytics record failed: ConnectionError"]
    assert await _events(db_session) == []


async def test_producers_flagOn_addExactlyTwoStatements(
    client: AsyncClient,
    db_session: AsyncSession,
    engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    analytics_on: None,
) -> None:
    async def counts(suffix: str) -> tuple[int, int, int]:
        with count_queries(engine) as register:
            await _register(client, f"rec.count.{suffix}@example.com")
        with count_queries(engine) as login:
            await _login(client, f"rec.count.{suffix}@example.com")
        with count_queries(engine) as search:
            response = await client.get("/api/public/search", params={"q": "rower"})
            assert response.status_code == 200, response.text
        return len(register), len(login), len(search)

    monkeypatch.setattr(settings, "analytics_enabled", False)
    off = await counts("off")
    assert await _events(db_session) == []

    monkeypatch.setattr(settings, "analytics_enabled", True)
    on = await counts("on")

    assert on == (off[0] + 2, off[1] + 2, off[2] + 2)
    assert [e.name for e in await _events(db_session)] == ["signup", "login", "search"]
