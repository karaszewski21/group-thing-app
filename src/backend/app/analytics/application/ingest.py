"""The page-view beacon's write (spec §3 "Ingest").

Bots and visits over `PER_VISIT_EVENT_CAP` are dropped silently. The source
of a landing is its lowercased `utm_source`, otherwise its referrer host
without a leading `www.`/`m.`; a referrer on one of our own hosts (the
`APP_PUBLIC_BASE_URL` host, its subdomains, the request's host) gives no
source. The row is written in the request in its own session, looked up as
`app.db.async_session_factory` at call time, with one `INSERT … SELECT` that
resolves the caller's party and an Organization slug in SQL. The write is
fail-open: any error becomes one WARNING and the beacon still answers 204."""

from __future__ import annotations

import logging
import re
from typing import Any
from urllib.parse import urlsplit

from sqlalchemy import (
    Boolean,
    ColumnElement,
    Insert,
    String,
    case,
    cast,
    insert,
    literal,
    null,
    select,
    text,
)

from app import db
from app.analytics.application.visit_limiter import limiter
from app.analytics.infrastructure import UUID_TYPE, organizations_acl, users_acl
from app.analytics.models import AnalyticsEvent
from app.analytics.schemas import PageViewRequest
from app.config import settings
from app.core import clock

logger = logging.getLogger(__name__)

BOT_UA_PATTERN = re.compile(
    r"bot|crawl|spider|slurp|scrap|headless|lighthouse|preview|facebookexternalhit"
    r"|curl|wget|python|httpx|okhttp|go-http|java/|node-fetch|axios|monitor|pingdom",
    re.IGNORECASE,
)
_SOURCE_MAX_LENGTH = 120
_STRIPPED_PREFIXES = ("www.", "m.")


def is_bot(user_agent: str | None) -> bool:
    return not user_agent or BOT_UA_PATTERN.search(user_agent) is not None


def _host(url: str | None) -> str | None:
    if not url:
        return None
    try:
        host = urlsplit(url).hostname
    except ValueError:
        return None
    return host.lower() if host else None


def _is_own_host(host: str, request_host: str | None) -> bool:
    public_host = _host(settings.app_public_base_url)
    if public_host and (host == public_host or host.endswith("." + public_host)):
        return True
    return request_host is not None and host == request_host.lower()


def landing_source(body: PageViewRequest, request_host: str | None) -> str | None:
    """The traffic source of a landing, or None (direct or our own host)."""
    if body.utm_source and body.utm_source.strip():
        return body.utm_source.strip().lower()[:_SOURCE_MAX_LENGTH]
    host = _host(body.referrer)
    if host is None or _is_own_host(host, request_host):
        return None
    for prefix in _STRIPPED_PREFIXES:
        if host.startswith(prefix) and len(host) > len(prefix):
            host = host[len(prefix) :]
            break
    return host[:_SOURCE_MAX_LENGTH]


async def ingest_page_view(
    body: PageViewRequest,
    *,
    username: str | None,
    user_agent: str | None,
    request_host: str | None,
) -> None:
    """Records one page view unless it is dropped; never raises."""
    if is_bot(user_agent) or not limiter.acquire(body.visit_id):
        return
    try:
        async with db.async_session_factory() as session:
            await session.execute(text("SET LOCAL statement_timeout = '2s'"))
            await session.execute(_insert(body, username=username, request_host=request_host))
            await session.commit()
    except Exception as exc:
        logger.warning("analytics ingest failed: %s", type(exc).__name__)


def _insert(body: PageViewRequest, *, username: str | None, request_host: str | None) -> Insert:
    party_id = (
        cast(null(), UUID_TYPE) if username is None else users_acl.party_id_by_username(username)
    )
    entity_id: ColumnElement[Any]
    entity_type: ColumnElement[Any]
    if body.entity_slug is not None:
        organization_id = organizations_acl.organization_id_by_slug(body.entity_slug)
        entity_id = organization_id
        entity_type = case((organization_id.is_not(None), "organization"), else_=null())
    else:
        entity_id = literal(body.entity_id, UUID_TYPE)
        entity_type = literal(body.entity_type, String)
    landing = body.landing
    source_row = select(
        literal(clock.local_to_utc(clock.local_now())).label("occurred_at"),
        literal(body.name, String).label("name"),
        literal(body.visit_id, UUID_TYPE).label("visit_id"),
        party_id.label("party_id"),
        literal(body.route, String).label("route"),
        entity_type.label("entity_type"),
        entity_id.label("entity_id"),
        literal(landing, Boolean).label("landing"),
        literal(landing_source(body, request_host) if landing else None, String).label("source"),
        literal(body.utm_source if landing else None, String).label("utm_source"),
        literal(body.utm_medium if landing else None, String).label("utm_medium"),
        literal(body.utm_campaign if landing else None, String).label("utm_campaign"),
    )
    return insert(AnalyticsEvent).from_select(
        [
            "occurred_at",
            "name",
            "visit_id",
            "party_id",
            "route",
            "entity_type",
            "entity_id",
            "landing",
            "source",
            "utm_source",
            "utm_medium",
            "utm_campaign",
        ],
        source_row,
    )
