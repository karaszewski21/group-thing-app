"""Read-only ACL over events and event sign-ups."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, Select, column, func, table

from app.analytics.domain.metrics import EVENT

from . import UUID_TYPE, metric_select, party_select

events = table("events", column("id", UUID_TYPE))
_attendances = table(
    "event_attendances",
    column("event_id", UUID_TYPE),
    column("party_id", UUID_TYPE),
    column("created_at", DateTime),
)
_a = _attendances.c


def daily_rows(start: datetime, end: datetime) -> list[Select[Any]]:
    """`event_signups` in `[start, end)`, in total and per event."""
    signed_up = (_a.created_at >= start, _a.created_at < end)
    return [
        metric_select("event_signups", func.count()).select_from(_attendances).where(*signed_up),
        metric_select("event_signups", func.count(), scope_type=EVENT, scope_id=_a.event_id)
        .select_from(_attendances)
        .where(*signed_up)
        .group_by(_a.event_id),
    ]


def action_rows(start: datetime, end: datetime) -> list[Select[Any]]:
    """Parties that signed up for an event in `[start, end)`."""
    return [
        party_select(_a.party_id, _a.created_at)
        .select_from(_attendances)
        .where(_a.created_at >= start, _a.created_at < end)
    ]
