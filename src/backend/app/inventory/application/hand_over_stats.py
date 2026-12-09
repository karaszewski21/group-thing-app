"""Counts of the GIFT and SWAP hand-overs completed at given terms or events,
for the organizer stats. Each reservation is one item, so a swap counts its
two legs as two; POINTS sales are not hand-overs of this kind."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import Select, and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.inventory.models import (
    InventoryEntry,
    InventoryTransaction,
    Reservation,
    ReservationStatus,
    ReservationType,
)


@dataclass(frozen=True)
class HandOverCounts:
    gift_all: int
    gift_recent: int
    swap_all: int
    swap_recent: int


async def count_fulfilled_hand_overs(
    db: AsyncSession,
    *,
    term_ids: Select[tuple[uuid.UUID]],
    event_ids: Select[tuple[uuid.UUID]],
    since: datetime,
) -> HandOverCounts:
    """FULFILLED GIFT/SWAP reservations of `term_ids` or `event_ids`
    (unexecuted selects), in one statement. "Recent" means the ledger posted
    the reservation's movement at or after `since` (naive UTC, the
    `occurred_at` clock): one uncorrelated subquery over these meetings'
    reservations only, not a probe per row nor the whole ledger."""
    at_meetings = or_(Reservation.term_id.in_(term_ids), Reservation.event_id.in_(event_ids))
    recent = Reservation.id.in_(
        select(InventoryEntry.reservation_id)
        .join_from(
            InventoryEntry,
            InventoryTransaction,
            InventoryTransaction.id == InventoryEntry.transaction_id,
        )
        .where(
            InventoryEntry.reservation_id.in_(select(Reservation.id).where(at_meetings)),
            InventoryTransaction.occurred_at >= since,
        )
    )
    gift = Reservation.reservation_type == ReservationType.GIFT
    swap = Reservation.reservation_type == ReservationType.SWAP
    row = (
        await db.execute(
            select(
                func.count().filter(gift),
                func.count().filter(and_(gift, recent)),
                func.count().filter(swap),
                func.count().filter(and_(swap, recent)),
            )
            .select_from(Reservation)
            .where(
                Reservation.status == ReservationStatus.FULFILLED,
                Reservation.reservation_type.in_((ReservationType.GIFT, ReservationType.SWAP)),
                at_meetings,
            )
        )
    ).one()
    return HandOverCounts(gift_all=row[0], gift_recent=row[1], swap_all=row[2], swap_recent=row[3])
