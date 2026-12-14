"""Read-only ACL over listings, swap proposals, groups, terms and RSVPs.
The leadership rule is the one code import, from
`app.groups.infrastructure.membership`."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    ColumnElement,
    DateTime,
    Integer,
    ScalarSelect,
    Select,
    String,
    and_,
    case,
    column,
    distinct,
    exists,
    func,
    or_,
    select,
    table,
)

from app.analytics.domain.metrics import GROUP, LISTING_MODES, TERM
from app.groups.infrastructure.membership import holds_active_leadership

from . import UUID_TYPE, metric_select, party_select

_preferences = table(
    "item_listing_preferences",
    column("owner_party_id", UUID_TYPE),
    column("mode", String),
    column("created_at", DateTime),
)
_proposals = table("swap_proposals", column("created_at", DateTime))
groups = table(
    "groups",
    column("id", UUID_TYPE),
    column("name", String),
    column("deleted_at", DateTime),
)
terms = table(
    "terms",
    column("id", UUID_TYPE),
    column("circle_group_id", UUID_TYPE),
    column("occurs_on", DateTime),
    column("attendance_closed_at", DateTime),
    column("attendance_present_count", Integer),
)
_attendances = table(
    "term_attendances",
    column("term_id", UUID_TYPE),
    column("party_id", UUID_TYPE),
    column("created_at", DateTime),
    column("withdrawn_at", DateTime),
    column("present_marked_at", DateTime),
)


def daily_rows(start: datetime, end: datetime) -> list[Select[Any]]:
    """`items_listed` (GIFT/SWAP/POINTS, total and by `mode`),
    `swap_proposals`, `rsvps` (without those withdrawn the same day; also per
    term and per group) in `[start, end)`, and per group `attended`: the
    frozen present count of its terms whose attendance list closed in
    `[start, end)`."""
    p, a, t = _preferences.c, _attendances.c, terms.c
    listed = and_(p.mode.in_(LISTING_MODES), p.created_at >= start, p.created_at < end)
    rsvped = and_(
        a.created_at >= start,
        a.created_at < end,
        or_(a.withdrawn_at.is_(None), a.withdrawn_at >= end),
    )
    return [
        metric_select("items_listed", func.count()).select_from(_preferences).where(listed),
        metric_select("items_listed", func.count(), dimension="mode", dim_value=p.mode)
        .select_from(_preferences)
        .where(listed)
        .group_by(p.mode),
        metric_select("swap_proposals", func.count())
        .select_from(_proposals)
        .where(_proposals.c.created_at >= start, _proposals.c.created_at < end),
        metric_select("rsvps", func.count()).select_from(_attendances).where(rsvped),
        metric_select("rsvps", func.count(), scope_type=TERM, scope_id=a.term_id)
        .select_from(_attendances)
        .where(rsvped)
        .group_by(a.term_id),
        metric_select("rsvps", func.count(), scope_type=GROUP, scope_id=t.circle_group_id)
        .join_from(_attendances, terms, t.id == a.term_id)
        .where(rsvped)
        .group_by(t.circle_group_id),
        metric_select(
            "attended",
            func.coalesce(func.sum(t.attendance_present_count), 0),
            scope_type=GROUP,
            scope_id=t.circle_group_id,
        )
        .select_from(terms)
        .where(t.attendance_closed_at >= start, t.attendance_closed_at < end)
        .group_by(t.circle_group_id),
    ]


def action_rows(start: datetime, end: datetime) -> list[Select[Any]]:
    """Parties that RSVPed to a term in `[start, end)`."""
    a = _attendances.c
    return [
        party_select(a.party_id, a.created_at)
        .select_from(_attendances)
        .where(a.created_at >= start, a.created_at < end)
    ]


def listed_between(
    party_id: ColumnElement[Any], since: ColumnElement[Any], until: ColumnElement[Any]
) -> ColumnElement[bool]:
    """The party created a listing in `[since, until)`."""
    p = _preferences.c
    return exists().where(p.owner_party_id == party_id, p.created_at >= since, p.created_at < until)


def group_with_leadership(group_id: uuid.UUID, party_id: ScalarSelect[Any]) -> Select[Any]:
    """The live group's `id, name, is_leader`: whether `party_id` (the
    caller's party as a scalar subquery) holds its current Leadership. No row
    for a missing or soft-deleted group."""
    g = groups.c
    return select(
        g.id, g.name, holds_active_leadership(party_id, group_id).label("is_leader")
    ).where(g.id == group_id, g.deleted_at.is_(None))


def past_terms(group_id: uuid.UUID, now: datetime, limit: int) -> Select[Any]:
    """The group's last `limit` meetings before the Warsaw wall clock `now`,
    newest first: `id, occurs_on, attended, attendance_closed`. `attended` is
    the frozen present count once the list is closed, before that the live
    count of the close rule (present, not withdrawn, not an organizer)."""
    t, a = terms.c, _attendances.c
    live_present = (
        select(func.count())
        .select_from(_attendances)
        .where(
            a.term_id == t.id,
            a.withdrawn_at.is_(None),
            a.present_marked_at.is_not(None),
            ~holds_active_leadership(a.party_id, group_id),
        )
        .scalar_subquery()
    )
    closed = t.attendance_closed_at.is_not(None)
    return (
        select(
            t.id,
            t.occurs_on,
            case((closed, t.attendance_present_count), else_=live_present).label("attended"),
            closed.label("attendance_closed"),
        )
        .where(t.circle_group_id == group_id, t.occurs_on < now)
        .order_by(t.occurs_on.desc(), t.id)
        .limit(limit)
    )


def returning_attendees(group_id: uuid.UUID, since: datetime, until: datetime) -> ScalarSelect[Any]:
    """A scalar subquery: the distinct people counted present at the close
    of a meeting of the group closed in `[since, until)` (naive UTC) who were
    also counted present at an earlier closed meeting of it, organizers
    excluded."""
    current_attendance = _attendances.alias("current_attendance")
    current_term = terms.alias("current_term")
    earlier_attendance = _attendances.alias("earlier_attendance")
    earlier_term = terms.alias("earlier_term")
    a, t = current_attendance.c, current_term.c
    ea, et = earlier_attendance.c, earlier_term.c
    earlier = exists().where(
        et.circle_group_id == group_id,
        et.attendance_closed_at.is_not(None),
        et.occurs_on < t.occurs_on,
        ea.term_id == et.id,
        ea.party_id == a.party_id,
        _counted_at_close(ea, et),
    )
    return (
        select(func.count(distinct(a.party_id)))
        .select_from(current_attendance)
        .join(current_term, t.id == a.term_id)
        .where(
            t.circle_group_id == group_id,
            t.attendance_closed_at >= since,
            t.attendance_closed_at < until,
            _counted_at_close(a, t),
            ~holds_active_leadership(a.party_id, group_id),
            earlier,
        )
        .scalar_subquery()
    )


def _counted_at_close(attendance: Any, term: Any) -> ColumnElement[bool]:
    """Present and still active when the term's list closed."""
    return and_(
        attendance.present_marked_at.is_not(None),
        or_(
            attendance.withdrawn_at.is_(None),
            attendance.withdrawn_at > term.attendance_closed_at,
        ),
    )
