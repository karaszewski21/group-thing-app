"""Read-only ACL over items, reservations and the inventory ledger.

A hand-over is a FULFILLED reservation, dated by the `occurred_at` of the
ledger movement its entries name (`inventory_entries.reservation_id`). A
SWAP is two mutually paired reservations and counts once: the leg without
`paired_reservation_id`, or the one with the smaller id. Term and event
scopes follow `reservations.term_id`/`event_id`; a group sums its terms."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import (
    ColumnElement,
    DateTime,
    Select,
    String,
    and_,
    column,
    exists,
    extract,
    func,
    or_,
    select,
    table,
)

from app.analytics.domain.metrics import EVENT, GROUP, TERM

from . import UUID_TYPE, metric_select, party_select
from .groups_acl import terms
from .users_acl import user_profiles

_items = table(
    "inventory_items",
    column("id", UUID_TYPE),
    column("owner_inventory_id", UUID_TYPE),
    column("added_at", DateTime),
)
_inventories = table("inventories", column("id", UUID_TYPE), column("owner_user_id", UUID_TYPE))
_reservations = table(
    "reservations",
    column("id", UUID_TYPE),
    column("reservation_type", String),
    column("reserved_by_user_id", UUID_TYPE),
    column("giver_user_id", UUID_TYPE),
    column("paired_reservation_id", UUID_TYPE),
    column("term_id", UUID_TYPE),
    column("event_id", UUID_TYPE),
    column("reserved_at", DateTime),
    column("status", String),
    column("updated_at", DateTime),
)
_transactions = table(
    "inventory_transactions", column("id", UUID_TYPE), column("occurred_at", DateTime)
)
_entries = table(
    "inventory_entries", column("transaction_id", UUID_TYPE), column("reservation_id", UUID_TYPE)
)

_r = _reservations.c
_once = or_(_r.paired_reservation_id.is_(None), _r.id < _r.paired_reservation_id)


def daily_rows(start: datetime, end: datetime) -> list[Select[Any]]:
    """`items_added`, `reservations_created` (total and by `type`),
    `reservations_cancelled` (by `updated_at`, an approximation),
    `handovers` (total and by `type`) and `handover_hours_p50` in
    `[start, end)`; `reservations_created` per term and group, `handovers`
    per term, group and event."""
    created = and_(_once, _r.reserved_at >= start, _r.reserved_at < end)
    cancelled = and_(_once, _r.status == "CANCELLED", _r.updated_at >= start, _r.updated_at < end)
    handed = (
        select(_entries.c.reservation_id, func.min(_transactions.c.occurred_at).label("handed_at"))
        .join_from(_entries, _transactions, _transactions.c.id == _entries.c.transaction_id)
        .where(
            _entries.c.reservation_id.is_not(None),
            _transactions.c.occurred_at >= start,
            _transactions.c.occurred_at < end,
        )
        .group_by(_entries.c.reservation_id)
        .subquery("handed")
    )
    handovers = (
        select(
            _r.reservation_type.label("reservation_type"),
            _r.term_id.label("term_id"),
            _r.event_id.label("event_id"),
            (extract("epoch", handed.c.handed_at - _r.reserved_at) / 3600).label("hours"),
        )
        .join_from(handed, _reservations, _r.id == handed.c.reservation_id)
        .where(_r.status == "FULFILLED", _once)
        .cte("handovers")
    )
    h, t = handovers.c, terms.c
    return [
        metric_select("items_added", func.count())
        .select_from(_items)
        .where(_items.c.added_at >= start, _items.c.added_at < end),
        metric_select("reservations_created", func.count())
        .select_from(_reservations)
        .where(created),
        metric_select(
            "reservations_created",
            func.count(),
            dimension="type",
            dim_value=_r.reservation_type,
        )
        .select_from(_reservations)
        .where(created)
        .group_by(_r.reservation_type),
        metric_select("reservations_created", func.count(), scope_type=TERM, scope_id=_r.term_id)
        .select_from(_reservations)
        .where(created, _r.term_id.is_not(None))
        .group_by(_r.term_id),
        metric_select(
            "reservations_created", func.count(), scope_type=GROUP, scope_id=t.circle_group_id
        )
        .join_from(_reservations, terms, t.id == _r.term_id)
        .where(created)
        .group_by(t.circle_group_id),
        metric_select("reservations_cancelled", func.count())
        .select_from(_reservations)
        .where(cancelled),
        metric_select("handovers", func.count()).select_from(handovers),
        metric_select(
            "handovers",
            func.count(),
            dimension="type",
            dim_value=handovers.c.reservation_type,
        )
        .select_from(handovers)
        .group_by(handovers.c.reservation_type),
        metric_select(
            "handover_hours_p50",
            func.percentile_cont(0.5).within_group(handovers.c.hours),
        ).select_from(handovers),
        metric_select("handovers", func.count(), scope_type=TERM, scope_id=h.term_id)
        .select_from(handovers)
        .where(h.term_id.is_not(None))
        .group_by(h.term_id),
        metric_select("handovers", func.count(), scope_type=GROUP, scope_id=t.circle_group_id)
        .join_from(handovers, terms, t.id == h.term_id)
        .group_by(t.circle_group_id),
        metric_select("handovers", func.count(), scope_type=EVENT, scope_id=h.event_id)
        .select_from(handovers)
        .where(h.event_id.is_not(None))
        .group_by(h.event_id),
    ]


def action_rows(start: datetime, end: datetime) -> list[Select[Any]]:
    """Parties that added an item, or took part in a reservation as taker or
    giver, in `[start, end)`."""
    reserved = and_(_r.reserved_at >= start, _r.reserved_at < end)
    return [
        party_select(user_profiles.c.party_id, _items.c.added_at)
        .join_from(_items, _inventories, _inventories.c.id == _items.c.owner_inventory_id)
        .join(user_profiles, user_profiles.c.account_user_id == _inventories.c.owner_user_id)
        .where(_items.c.added_at >= start, _items.c.added_at < end),
        party_select(user_profiles.c.party_id, _r.reserved_at)
        .join_from(
            _reservations,
            user_profiles,
            or_(
                user_profiles.c.account_user_id == _r.reserved_by_user_id,
                user_profiles.c.account_user_id == _r.giver_user_id,
            ),
        )
        .where(reserved),
    ]


def added_item_between(
    user_id: ColumnElement[Any], since: ColumnElement[Any], until: ColumnElement[Any]
) -> ColumnElement[bool]:
    """The account added an item to an inventory it owns in `[since, until)`."""
    return exists(
        select(_items.c.id)
        .join_from(_items, _inventories, _inventories.c.id == _items.c.owner_inventory_id)
        .where(
            _inventories.c.owner_user_id == user_id,
            _items.c.added_at >= since,
            _items.c.added_at < until,
        )
    )


def reserved_between(
    user_id: ColumnElement[Any],
    since: ColumnElement[Any],
    until: ColumnElement[Any],
    *,
    as_giver: bool,
) -> ColumnElement[bool]:
    """The account took (or, `as_giver`, gave) part in a reservation reserved
    in `[since, until)`."""
    party = _r.giver_user_id if as_giver else _r.reserved_by_user_id
    return exists().where(party == user_id, _r.reserved_at >= since, _r.reserved_at < until)


def handed_over_between(
    user_id: ColumnElement[Any], since: ColumnElement[Any], until: ColumnElement[Any]
) -> ColumnElement[bool]:
    """A reservation of the account, on either side, was handed over in
    `[since, until)`."""
    return exists(
        select(_r.id)
        .join_from(_reservations, _entries, _entries.c.reservation_id == _r.id)
        .join(_transactions, _transactions.c.id == _entries.c.transaction_id)
        .where(
            _r.status == "FULFILLED",
            or_(_r.reserved_by_user_id == user_id, _r.giver_user_id == user_id),
            _transactions.c.occurred_at >= since,
            _transactions.c.occurred_at < until,
        )
    )
