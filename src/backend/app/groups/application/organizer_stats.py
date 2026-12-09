"""What happened at an owner's past meetings: the past terms of the live
groups they currently lead and the past events they authored. Two
statements whatever the number of meetings, attendees or hand-overs: the
attendees (with `has_past_meetings`) and the item counts. Used, through
`groups.service`, by the Organization stats reads in `app.pages`.

An attendee is a party with a counted RSVP to such a term (active, or
withdrawn after the attendance list closed) or an active sign-up to such an
event, counted once however many meetings it attended; the owner is left out
and children (`child_count`) are never counted. A returning attendee met at
least two distinct meetings; in the 30-day window, it met one in the window
and another at any time. Deleted groups and events drop out with their
meetings, and a transferred group's history moves with its leadership."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import ColumnElement, Select, and_, distinct, func, or_, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import clock

from ..infrastructure import events_acl, inventory_bridge
from ..infrastructure.repository import group_ids_for
from ..models import Term, TermAttendance

WINDOW = timedelta(days=30)


@dataclass(frozen=True)
class StatPair:
    all_time: int
    last_30_days: int


@dataclass(frozen=True)
class OrganizerStats:
    has_past_meetings: bool
    attendees: StatPair
    returning: StatPair
    items_given: StatPair
    items_swapped: StatPair


EMPTY_ORGANIZER_STATS = OrganizerStats(
    has_past_meetings=False,
    attendees=StatPair(0, 0),
    returning=StatPair(0, 0),
    items_given=StatPair(0, 0),
    items_swapped=StatPair(0, 0),
)


def _led_term_ids(owner_party_id: uuid.UUID) -> Select[tuple[uuid.UUID]]:
    return select(Term.id).where(
        Term.circle_group_id.in_(group_ids_for(owner_party_id, organizer_only=True))
    )


def _counted_term_attendance() -> ColumnElement[bool]:
    """Part of the attendance record: active, or withdrawn only after the
    term's list closed (the column form of `repository._counted_attendance`)."""
    return or_(
        TermAttendance.withdrawn_at.is_(None),
        and_(
            Term.attendance_closed_at.is_not(None),
            TermAttendance.withdrawn_at > Term.attendance_closed_at,
        ),
    )


def _past_term_attendances(owner_party_id: uuid.UUID, now: datetime) -> Select[Any]:
    return (
        select(
            TermAttendance.party_id.label("party_id"),
            Term.id.label("meeting_id"),
            Term.occurs_on.label("met_on"),
        )
        .join_from(TermAttendance, Term, Term.id == TermAttendance.term_id)
        .where(
            Term.circle_group_id.in_(group_ids_for(owner_party_id, organizer_only=True)),
            Term.occurs_on <= now,
            _counted_term_attendance(),
            TermAttendance.party_id != owner_party_id,
        )
    )


async def _attendee_stats(
    db: AsyncSession, owner_party_id: uuid.UUID, now: datetime, since: datetime
) -> tuple[bool, StatPair, StatPair]:
    meetings = union_all(
        _past_term_attendances(owner_party_id, now),
        events_acl.past_authored_event_attendances_select(owner_party_id, now),
    ).subquery("meetings")
    per_party = (
        select(
            meetings.c.party_id,
            func.count(distinct(meetings.c.meeting_id)).label("meeting_count"),
            func.bool_or(meetings.c.met_on > since).label("recent"),
        )
        .group_by(meetings.c.party_id)
        .subquery("per_party")
    )
    returning = per_party.c.meeting_count >= 2
    has_past_term = _led_term_ids(owner_party_id).where(Term.occurs_on <= now).exists()
    has_past_event = events_acl.authored_event_ids_select(owner_party_id, started_by=now).exists()
    row = (
        await db.execute(
            select(
                or_(has_past_term, has_past_event),
                func.count(),
                func.count().filter(per_party.c.recent),
                func.count().filter(returning),
                func.count().filter(and_(per_party.c.recent, returning)),
            ).select_from(per_party)
        )
    ).one()
    return bool(row[0]), StatPair(row[1], row[2]), StatPair(row[3], row[4])


async def organizer_stats(db: AsyncSession, owner_party_id: uuid.UUID) -> OrganizerStats:
    """The stats of `owner_party_id`'s past meetings, all-time and for the
    last 30 days: meeting dates against `clock.local_now()` (naive Warsaw),
    hand-overs by the ledger's `occurred_at` (naive UTC)."""
    now = clock.local_now()
    since = now - WINDOW
    has_past_meetings, attendees, returning = await _attendee_stats(db, owner_party_id, now, since)
    items = await inventory_bridge.count_fulfilled_hand_overs(
        db,
        term_ids=_led_term_ids(owner_party_id),
        event_ids=events_acl.authored_event_ids_select(owner_party_id),
        since=clock.local_to_utc(since),
    )
    return OrganizerStats(
        has_past_meetings=has_past_meetings,
        attendees=attendees,
        returning=returning,
        items_given=StatPair(items.gift_all, items.gift_recent),
        items_swapped=StatPair(items.swap_all, items.swap_recent),
    )
