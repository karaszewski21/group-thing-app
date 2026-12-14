"""Read-only ACL over chat messages, read only for the actions-based active
users."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, Select, column, table

from . import UUID_TYPE, party_select

_messages = table("messages", column("sender_party_id", UUID_TYPE), column("created_at", DateTime))
_m = _messages.c


def action_rows(start: datetime, end: datetime) -> list[Select[Any]]:
    """Parties that sent a message in `[start, end)`."""
    return [
        party_select(_m.sender_party_id, _m.created_at)
        .select_from(_messages)
        .where(_m.created_at >= start, _m.created_at < end)
    ]
