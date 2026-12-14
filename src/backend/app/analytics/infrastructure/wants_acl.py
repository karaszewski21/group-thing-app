"""Read-only ACL over „Szukam” wants."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, Select, column, func, table

from . import UUID_TYPE, metric_select, party_select

_wants = table("wants", column("seeker_party_id", UUID_TYPE), column("created_at", DateTime))
_w = _wants.c


def daily_rows(start: datetime, end: datetime) -> list[Select[Any]]:
    """`wants_created` in `[start, end)`."""
    return [
        metric_select("wants_created", func.count())
        .select_from(_wants)
        .where(_w.created_at >= start, _w.created_at < end)
    ]


def action_rows(start: datetime, end: datetime) -> list[Select[Any]]:
    """Parties that created a want in `[start, end)`."""
    return [
        party_select(_w.seeker_party_id, _w.created_at)
        .select_from(_wants)
        .where(_w.created_at >= start, _w.created_at < end)
    ]
