"""Anti-corruption layer over `app.events`: the ONLY `app.search` module that
imports the events vertical. It exposes the `events` table (name, author,
start, place and the generated `search_vector`) for the meetings select and
the join condition of an event's APPROVED banner. It imports the models
only and must not import `..schemas`."""

from __future__ import annotations

import uuid

from sqlalchemy import ColumnElement, SQLColumnExpression, and_

from app.events.models import Event, EventBanner
from app.moderation.status import ModerationStatus

__all__ = ["Event", "EventBanner", "approved_banner_of"]


def approved_banner_of(event_id: SQLColumnExpression[uuid.UUID]) -> ColumnElement[bool]:
    """`event_banners` is 1:1 with the event; only an APPROVED banner shows."""
    return and_(EventBanner.event_id == event_id, EventBanner.status == ModerationStatus.APPROVED)
