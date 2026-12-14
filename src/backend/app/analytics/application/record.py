"""Server events (`login`, `signup`, `search`) recorded after the response.

Producers call `record_event` only through their own
`infrastructure/analytics_acl.py`, and only from routers, so a retried
service call cannot count twice. The write runs as a FastAPI background task
in its own session, looked up as `app.db.async_session_factory` at call time,
and is fail-open: any error becomes one WARNING and the user's action has
already succeeded."""

from __future__ import annotations

import logging
import uuid
from typing import Any

from fastapi import BackgroundTasks
from sqlalchemy import insert, text

from app import db
from app.analytics.models import AnalyticsEvent
from app.config import settings
from app.core import clock

logger = logging.getLogger(__name__)


def parse_visit_id(header: str | None) -> uuid.UUID | None:
    """The `X-Visit-Id` header as a UUID, or None when absent or invalid."""
    if not header:
        return None
    try:
        return uuid.UUID(header)
    except ValueError:
        return None


def record_event(
    background_tasks: BackgroundTasks,
    name: str,
    *,
    party_id: uuid.UUID | None,
    visit_id: uuid.UUID | None,
    props: dict[str, Any],
) -> None:
    """Schedules one `analytics_events` row; does nothing while
    `ANALYTICS_ENABLED` is false."""
    if not settings.analytics_enabled:
        return
    background_tasks.add_task(_write, name, party_id, visit_id, props)


async def _write(
    name: str, party_id: uuid.UUID | None, visit_id: uuid.UUID | None, props: dict[str, Any]
) -> None:
    try:
        async with db.async_session_factory() as session:
            await session.execute(text("SET LOCAL statement_timeout = '2s'"))
            await session.execute(
                insert(AnalyticsEvent).values(
                    occurred_at=clock.local_to_utc(clock.local_now()),
                    name=name,
                    visit_id=visit_id,
                    party_id=party_id,
                    props=props,
                )
            )
            await session.commit()
    except Exception as exc:
        logger.warning("analytics record failed: %s", type(exc).__name__)
