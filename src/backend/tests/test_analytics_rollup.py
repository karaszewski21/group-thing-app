"""The analytics rollup: `run_rollup(db, today=...)` fills `analytics_daily`
for every Warsaw day from the first signup to yesterday, at most 14 days a
run, oldest first, each day in its own transaction under the advisory lock,
and purges raw events older than 60 days. Domain metrics equal plain SQL
over the source tables on DST-correct day bounds; a SWAP counts once; group
`attended` lands on the day the attendance list closed; without events a day
counts active users by actions. The purge runs even when a day fails
(the failure re-raised after it) and alone with `roll_up=False`. The job
wrapper in `main.py` logs one summary line only when days were rolled up or
events purged (not for the recomputed cohorts alone) and never raises."""

from __future__ import annotations

import logging
import uuid
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, select, text, update
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.analytics.application import rollup
from app.analytics.domain.metrics import METRICS
from app.analytics.models import AnalyticsDaily, AnalyticsEvent, AnalyticsRollupDay
from app.config import settings
from app.core import clock
from app.events.models import Event, EventAttendance
from app.groups.models import Term, TermAttendance
from app.inventory.models import (
    Account,
    InventoryEntry,
    InventoryItem,
    InventoryTransaction,
    MovementType,
    Reservation,
    ReservationStatus,
    ReservationType,
)
from app.party.models import Party, PartyType
from app.users.models import UserProfile
from tests.conftest import count_queries
from tests.test_event_item_reservations import _listed_items
from tests.test_organizer_page import _circle
from tests.test_term_item_listings import _register

RowKey = tuple[str, str | None, str, str, str]


def _at(day: date, hour: int = 12, minute: int = 0) -> datetime:
    """Naive UTC of a Warsaw wall-clock time."""
    return clock.local_to_utc(datetime.combine(day, time(hour, minute)))


def _today() -> date:
    return clock.local_now().date()


async def _account(
    client: AsyncClient, db: AsyncSession, email: str, created_at: datetime, role: str = "GUEST"
) -> tuple[str, uuid.UUID, uuid.UUID]:
    """A registered account whose profile was created at `created_at`."""
    token, party_id = await _register(client, role, email)
    await db.execute(
        update(UserProfile).where(UserProfile.party_id == party_id).values(created_at=created_at)
    )
    user_id = await db.scalar(
        select(UserProfile.account_user_id).where(UserProfile.party_id == party_id)
    )
    assert user_id is not None
    return token, party_id, user_id


async def _guests(db: AsyncSession, count: int) -> list[uuid.UUID]:
    parties = [Party(party_type=PartyType.PERSON) for _ in range(count)]
    db.add_all(parties)
    await db.flush()
    return [uuid.UUID(str(party.id)) for party in parties]


async def _items_on(
    client: AsyncClient, db: AsyncSession, token: str, at: datetime, *specs: tuple[str, str]
) -> tuple[list[uuid.UUID], uuid.UUID]:
    """Listed items added and listed at `at`, with their ledger account."""
    item_ids = await _listed_items(client, token, *specs)
    await db.execute(
        update(InventoryItem).where(InventoryItem.id.in_(item_ids)).values(added_at=at)
    )
    await db.execute(
        text("UPDATE item_listing_preferences SET created_at = :at WHERE item_id = ANY(:ids)"),
        {"at": at, "ids": item_ids},
    )
    item = await db.get(InventoryItem, item_ids[0])
    assert item is not None
    account_id = await db.scalar(
        select(Account.id).where(Account.inventory_id == item.inventory_id)
    )
    assert account_id is not None
    return item_ids, account_id


async def _reservation(
    db: AsyncSession,
    item_id: uuid.UUID,
    reservation_type: ReservationType,
    taker: uuid.UUID,
    giver: uuid.UUID,
    reserved_at: datetime,
    status: ReservationStatus = ReservationStatus.FULFILLED,
) -> Reservation:
    reservation = Reservation(
        item_id=item_id,
        reservation_type=reservation_type,
        reserved_by_user_id=taker,
        giver_user_id=giver,
        reserved_at=reserved_at,
        status=status,
    )
    db.add(reservation)
    await db.flush()
    return reservation


async def _hand_over(
    db: AsyncSession,
    account_id: uuid.UUID,
    item_id: uuid.UUID,
    reservations: list[Reservation],
    occurred_at: datetime,
) -> None:
    transaction = InventoryTransaction(
        transaction_number=f"ROLLUP-{uuid.uuid4().hex[:16]}",
        movement_type=MovementType(reservations[0].reservation_type.value),
        occurred_at=occurred_at,
        description="rollup",
    )
    db.add(transaction)
    await db.flush()
    db.add_all(
        InventoryEntry(
            transaction_id=transaction.id,
            account_id=account_id,
            item_id=item_id,
            quantity=1,
            reservation_id=reservation.id,
        )
        for reservation in reservations
    )
    await db.flush()


async def _rows(db: AsyncSession, day: date | None = None) -> dict[RowKey, Decimal]:
    query = select(
        AnalyticsDaily.scope_type,
        AnalyticsDaily.scope_id,
        AnalyticsDaily.metric,
        AnalyticsDaily.dimension,
        AnalyticsDaily.dim_value,
        AnalyticsDaily.value,
    )
    if day is not None:
        query = query.where(AnalyticsDaily.day == day)
    return {
        (scope, None if scope_id is None else str(scope_id), metric, dimension, dim_value): value
        for scope, scope_id, metric, dimension, dim_value, value in await db.execute(query)
    }


async def _snapshot(db: AsyncSession) -> set[tuple[Any, ...]]:
    result = await db.execute(
        select(
            AnalyticsDaily.day,
            AnalyticsDaily.scope_type,
            AnalyticsDaily.scope_id,
            AnalyticsDaily.metric,
            AnalyticsDaily.dimension,
            AnalyticsDaily.dim_value,
            AnalyticsDaily.value,
        )
    )
    return {tuple(row) for row in result}


def _site(metric: str, dimension: str = "", dim_value: str = "") -> RowKey:
    return ("site", None, metric, dimension, dim_value)


_MANUAL_SQL = {
    "signups": """SELECT count(*) FROM user_profiles
                  WHERE account_user_id IS NOT NULL AND created_at >= :s AND created_at < :e""",
    "items_added": "SELECT count(*) FROM inventory_items WHERE added_at >= :s AND added_at < :e",
    "reservations_created": """SELECT count(*) FROM reservations
        WHERE reserved_at >= :s AND reserved_at < :e
          AND (paired_reservation_id IS NULL OR id < paired_reservation_id)""",
    "handovers": """SELECT count(*) FROM reservations r
        WHERE r.status = 'FULFILLED'
          AND (r.paired_reservation_id IS NULL OR r.id < r.paired_reservation_id)
          AND EXISTS (SELECT 1 FROM inventory_entries e
                      JOIN inventory_transactions t ON t.id = e.transaction_id
                      WHERE e.reservation_id = r.id
                        AND t.occurred_at >= :s AND t.occurred_at < :e)""",
    "rsvps": """SELECT count(*) FROM term_attendances
        WHERE created_at >= :s AND created_at < :e
          AND (withdrawn_at IS NULL OR withdrawn_at >= :e)""",
}


async def test_runRollup_domainMetrics_equalManualSqlAndSwapCountsOnce(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    day = _today() - timedelta(days=2)
    token, owner, owner_user = await _account(
        client, db_session, "rollup.owner@example.com", _at(day, 9), role="ORGANIZER"
    )
    _, taker, taker_user = await _account(
        client, db_session, "rollup.taker@example.com", _at(day, 9)
    )
    (gift_item, swap_item), account_id = await _items_on(
        client, db_session, token, _at(day, 10), ("Kurtka zimowa", "GIFT"), ("Rower", "SWAP")
    )
    gift = await _reservation(
        db_session, gift_item, ReservationType.GIFT, taker_user, owner_user, _at(day, 11)
    )
    await _hand_over(db_session, account_id, gift_item, [gift], _at(day, 15))
    leg_one = await _reservation(
        db_session, swap_item, ReservationType.SWAP, taker_user, owner_user, _at(day, 11)
    )
    leg_two = await _reservation(
        db_session, gift_item, ReservationType.SWAP, owner_user, taker_user, _at(day, 11)
    )
    leg_one.paired_reservation_id, leg_two.paired_reservation_id = leg_two.id, leg_one.id
    await db_session.flush()
    await _hand_over(db_session, account_id, swap_item, [leg_one, leg_two], _at(day, 17))
    cancelled = await _reservation(
        db_session,
        gift_item,
        ReservationType.GIFT,
        taker_user,
        owner_user,
        _at(day, 12),
        ReservationStatus.CANCELLED,
    )
    group_id = await _circle(client, token, "Krąg analityki")
    term = Term(circle_group_id=group_id, occurs_on=datetime.combine(day, time(18)))
    db_session.add(term)
    await db_session.flush()
    db_session.add_all(
        [
            TermAttendance(term_id=term.id, party_id=owner, created_at=_at(day, 12)),
            TermAttendance(
                term_id=term.id, party_id=taker, created_at=_at(day, 12), withdrawn_at=_at(day, 14)
            ),
        ]
    )
    await db_session.flush()
    await db_session.execute(
        update(Reservation).where(Reservation.id == cancelled.id).values(updated_at=_at(day, 13))
    )
    await db_session.commit()

    result = await rollup.run_rollup(db_session, today=day + timedelta(days=1))

    assert result.days == 1
    rows = await _rows(db_session, day)
    start, end = clock.day_bounds_utc(day)
    for metric, sql in _MANUAL_SQL.items():
        expected = await db_session.scalar(text(sql), {"s": start, "e": end})
        assert rows.get(_site(metric), Decimal(0)) == expected, metric
    assert {
        key: rows.get(key)
        for key in (
            _site("signups"),
            _site("signups", "method", "EMAIL"),
            _site("items_added"),
            _site("items_listed"),
            _site("items_listed", "mode", "GIFT"),
            _site("items_listed", "mode", "SWAP"),
            _site("reservations_created"),
            _site("reservations_created", "type", "SWAP"),
            _site("reservations_cancelled"),
            _site("handovers"),
            _site("handovers", "type", "GIFT"),
            _site("handovers", "type", "SWAP"),
            _site("handover_hours_p50"),
            _site("rsvps"),
            _site("active_users"),
            _site("active_users", "basis", "actions"),
        )
    } == {
        _site("signups"): 2,
        _site("signups", "method", "EMAIL"): 2,
        _site("items_added"): 2,
        _site("items_listed"): 2,
        _site("items_listed", "mode", "GIFT"): 1,
        _site("items_listed", "mode", "SWAP"): 1,
        _site("reservations_created"): 3,
        _site("reservations_created", "type", "SWAP"): 1,
        _site("reservations_cancelled"): 1,
        _site("handovers"): 2,
        _site("handovers", "type", "GIFT"): 1,
        _site("handovers", "type", "SWAP"): 1,
        _site("handover_hours_p50"): Decimal("5.00"),
        _site("rsvps"): 1,
        _site("active_users"): 2,
        _site("active_users", "basis", "actions"): 1,
    }
    for scope, _, metric, dimension, _ in rows:
        assert metric in METRICS, metric
        assert scope in METRICS[metric].scopes, (metric, scope)
        assert dimension == "" or dimension in METRICS[metric].dimensions, (metric, dimension)
    assert all(value != 0 for value in rows.values())


async def test_runRollup_eventSignupsAndHandovers_writeEventScopeRows(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    day = _today() - timedelta(days=2)
    token, owner, owner_user = await _account(
        client, db_session, "rollup.event.owner@example.com", _at(day, 9), role="ORGANIZER"
    )
    _, taker, taker_user = await _account(
        client, db_session, "rollup.event.taker@example.com", _at(day, 9)
    )
    (item_id,), account_id = await _items_on(
        client, db_session, token, _at(day, 10), ("Lampa biurkowa", "GIFT")
    )
    event = Event(author_party_id=owner, name="Wymiana", starts_at=datetime.combine(day, time(18)))
    other = Event(author_party_id=owner, name="Inna", starts_at=datetime.combine(day, time(19)))
    db_session.add_all([event, other])
    await db_session.flush()
    guests = await _guests(db_session, 2)
    db_session.add_all(
        [
            *(
                EventAttendance(event_id=event.id, party_id=party, created_at=_at(day, 12))
                for party in (taker, *guests)
            ),
            EventAttendance(event_id=other.id, party_id=taker, created_at=_at(day, 12)),
            EventAttendance(
                event_id=other.id, party_id=guests[0], created_at=_at(day - timedelta(days=1), 12)
            ),
        ]
    )
    reservation = await _reservation(
        db_session, item_id, ReservationType.GIFT, taker_user, owner_user, _at(day, 11)
    )
    reservation.event_id = event.id
    await db_session.flush()
    await _hand_over(db_session, account_id, item_id, [reservation], _at(day, 15))
    await db_session.commit()

    result = await rollup.run_rollup(db_session, today=day + timedelta(days=1))

    assert result.days == 1
    rows = await _rows(db_session, day)
    assert {key: value for key, value in rows.items() if key[0] == "event"} == {
        ("event", str(event.id), "event_signups", "", ""): 3,
        ("event", str(other.id), "event_signups", "", ""): 1,
        ("event", str(event.id), "handovers", "", ""): 1,
    }
    assert (rows[_site("event_signups")], rows[_site("handovers")]) == (4, 1)
    assert not any(key[0] in {"term", "group"} for key in rows)


async def test_runRollup_handOverAt2330OnAutumnDstDay_landsOnThatDay(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    day = date(2026, 10, 25)
    token, _, owner_user = await _account(
        client, db_session, "rollup.dst@example.com", _at(day, 0, 30)
    )
    (item_id,), account_id = await _items_on(
        client, db_session, token, _at(day, 0, 30), ("Wózek", "GIFT")
    )
    gift = await _reservation(
        db_session, item_id, ReservationType.GIFT, owner_user, owner_user, _at(day, 20)
    )
    await _hand_over(db_session, account_id, item_id, [gift], _at(day, 23, 30))
    await db_session.commit()

    result = await rollup.run_rollup(db_session, today=day + timedelta(days=1))

    assert result.days == 1
    rows = await _rows(db_session, day)
    assert rows[_site("signups")] == 1
    assert rows[_site("items_added")] == 1
    assert rows[_site("handovers")] == 1
    assert rows[_site("handover_hours_p50")] == Decimal("3.50")
    assert await _rows(db_session, day - timedelta(days=1)) == {}


async def test_runRollup_capCatchUpRerunAndVersionBump_idempotentKeepingOutOfRangeTraffic(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    first = _today() - timedelta(days=100)
    await _account(client, db_session, "rollup.cap@example.com", _at(first))
    await db_session.commit()
    today = first + timedelta(days=15)

    runs = [(await rollup.run_rollup(db_session, today=today)).days for _ in range(3)]

    assert runs == [rollup.MAX_DAYS_PER_RUN, 1, 0]
    marked = list(await db_session.scalars(select(AnalyticsRollupDay.day).order_by("day")))
    assert marked == [first + timedelta(days=n) for n in range(15)]
    computed = await _snapshot(db_session)
    await db_session.execute(delete(AnalyticsRollupDay))
    await db_session.commit()
    for _ in range(2):
        await rollup.run_rollup(db_session, today=today)
    assert await _snapshot(db_session) == computed

    await db_session.execute(
        update(AnalyticsRollupDay)
        .where(AnalyticsRollupDay.day == first)
        .values(version=rollup.ROLLUP_VERSION - 1)
    )
    await db_session.execute(
        update(AnalyticsDaily)
        .where(AnalyticsDaily.day == first, AnalyticsDaily.metric == "signups")
        .values(value=99)
    )
    db_session.add(
        AnalyticsDaily(
            day=first,
            metric="page_views",
            scope_type="site",
            value=Decimal(7),
            created_at=_at(first),
        )
    )
    await db_session.commit()

    await rollup.run_rollup(db_session, today=first + timedelta(days=80))

    rows = await _rows(db_session, first)
    assert rows[_site("signups")] == 1
    assert rows[_site("page_views")] == 7
    version = await db_session.scalar(
        select(AnalyticsRollupDay.version).where(AnalyticsRollupDay.day == first)
    )
    assert version == rollup.ROLLUP_VERSION


async def test_runRollup_attendanceMarkedNextDayClosedThreeDaysLater_countedOnCloseDay(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    day = _today() - timedelta(days=6)
    token, _, _ = await _account(
        client, db_session, "rollup.attended@example.com", _at(day, 8), role="ORGANIZER"
    )
    group_id = await _circle(client, token, "Krąg obecności")
    term = Term(circle_group_id=group_id, occurs_on=datetime.combine(day, time(18)))
    db_session.add(term)
    await db_session.flush()
    for party_id in await _guests(db_session, 2):
        db_session.add(
            TermAttendance(
                term_id=term.id, party_id=party_id, present_marked_at=_at(day + timedelta(days=1))
            )
        )
    term.attendance_closed_at = _at(day + timedelta(days=3), 10)
    term.attendance_min_present = 0
    term.attendance_present_count = 2
    term.attendance_rewarded = False
    await db_session.commit()

    await rollup.run_rollup(db_session, today=day + timedelta(days=4))

    attended = {
        row_day: value
        for row_day, scope_type, scope_id, metric, _, _, value in await _snapshot(db_session)
        if metric == "attended"
    }
    assert attended == {day + timedelta(days=3): 2}
    group_rows = await _rows(db_session, day + timedelta(days=3))
    assert group_rows[("group", str(group_id), "attended", "", "")] == 2


async def test_runRollup_dayWithoutEvents_actionsBasisAtConstantStatementCount(
    client: AsyncClient, db_session: AsyncSession, engine: AsyncEngine
) -> None:
    day = _today() - timedelta(days=3)
    token, _, _ = await _account(
        client, db_session, "rollup.basis@example.com", _at(day, 8), role="ORGANIZER"
    )
    group_id = await _circle(client, token, "Krąg aktywnych")
    term = Term(circle_group_id=group_id, occurs_on=datetime.combine(day, time(18)))
    db_session.add(term)
    await db_session.flush()
    guests = await _guests(db_session, 3)

    async def rsvp_and_count(parties: list[uuid.UUID]) -> int:
        db_session.add_all(
            TermAttendance(term_id=term.id, party_id=party, created_at=_at(day, 12))
            for party in parties
        )
        await db_session.execute(delete(AnalyticsRollupDay))
        await db_session.commit()
        with count_queries(engine) as statements:
            result = await rollup.run_rollup(db_session, today=day + timedelta(days=1))
        assert result.days == 1
        return len(statements)

    single = await rsvp_and_count(guests[:1])
    rows = await _rows(db_session, day)
    assert rows[_site("active_users")] == 1
    assert rows[_site("active_users", "basis", "actions")] == 1
    assert rows[_site("active_users_7d")] == 1

    triple = await rsvp_and_count(guests[1:])
    rows = await _rows(db_session, day)
    assert rows[_site("active_users")] == 3
    assert rows[_site("active_users_30d")] == 3
    assert triple == single


async def test_runRollup_lockHeldElsewhere_noOp(
    client: AsyncClient, db_session: AsyncSession, engine: AsyncEngine
) -> None:
    day = _today() - timedelta(days=2)
    await _account(client, db_session, "rollup.lock@example.com", _at(day))
    await db_session.commit()
    lock = text("SELECT pg_advisory_lock(:key)")
    async with engine.connect() as other:
        await other.execute(lock, {"key": rollup.ANALYTICS_ROLLUP_LOCK})
        try:
            result = await rollup.run_rollup(db_session, today=day + timedelta(days=1))
        finally:
            await other.execute(
                text("SELECT pg_advisory_unlock(:key)"), {"key": rollup.ANALYTICS_ROLLUP_LOCK}
            )

    assert (result.days, result.cohorts, result.purged) == (0, 0, 0)
    assert await db_session.scalar(select(AnalyticsRollupDay.day)) is None


async def test_runRollup_purge_deletesEventsBeforeRetentionAndKeepsDailySums(
    db_session: AsyncSession,
) -> None:
    today = _today()
    cutoff, _ = clock.day_bounds_utc(today - timedelta(days=rollup.RAW_RETENTION_DAYS))
    old, kept = uuid.uuid4(), uuid.uuid4()
    db_session.add_all(
        [
            AnalyticsEvent(
                id=old,
                name="page_view",
                visit_id=uuid.uuid4(),
                occurred_at=cutoff - timedelta(minutes=1),
            ),
            AnalyticsEvent(
                id=kept,
                name="page_view",
                visit_id=uuid.uuid4(),
                occurred_at=cutoff + timedelta(minutes=1),
            ),
            AnalyticsDaily(
                day=today - timedelta(days=61),
                metric="page_views",
                scope_type="site",
                value=Decimal(1),
                created_at=cutoff,
            ),
        ]
    )
    await db_session.commit()

    result = await rollup.run_rollup(db_session, today=today)

    assert result.purged == 1
    assert list(await db_session.scalars(select(AnalyticsEvent.id))) == [kept]
    assert await _rows(db_session, today - timedelta(days=61)) == {_site("page_views"): 1}


async def _old_and_kept_events(db: AsyncSession, today: date) -> uuid.UUID:
    """One raw event past the retention and one inside it; returns the kept one's id."""
    cutoff, _ = clock.day_bounds_utc(today - timedelta(days=rollup.RAW_RETENTION_DAYS))
    kept = uuid.uuid4()
    db.add_all(
        AnalyticsEvent(id=event_id, name="page_view", visit_id=uuid.uuid4(), occurred_at=at)
        for event_id, at in (
            (uuid.uuid4(), cutoff - timedelta(minutes=1)),
            (kept, cutoff + timedelta(minutes=1)),
        )
    )
    await db.commit()
    return kept


async def test_runRollup_dayFails_purgesThenReraises(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    today = _today()
    await _account(client, db_session, "rollup.fails@example.com", _at(today - timedelta(days=2)))
    kept = await _old_and_kept_events(db_session, today)

    async def failing_day(*_: object) -> bool:
        raise ValueError("day failed")

    monkeypatch.setattr(rollup, "_roll_up_day", failing_day)

    with pytest.raises(ValueError, match="day failed"):
        await rollup.run_rollup(db_session, today=today)

    assert list(await db_session.scalars(select(AnalyticsEvent.id))) == [kept]


async def test_runRollup_rollUpOff_purgesOnlyWritingNoRows(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    today = _today()
    await _account(client, db_session, "rollup.off@example.com", _at(today - timedelta(days=2)))
    kept = await _old_and_kept_events(db_session, today)

    result = await rollup.run_rollup(db_session, today=today, roll_up=False)

    assert (result.days, result.cohorts, result.purged) == (0, 0, 1)
    assert list(await db_session.scalars(select(AnalyticsEvent.id))) == [kept]
    assert await _rows(db_session) == {}
    assert await db_session.scalar(select(AnalyticsRollupDay.day)) is None


class _FakeSession:
    async def __aenter__(self) -> object:
        return object()

    async def __aexit__(self, *_exc: object) -> None:
        return None


class _Conflict(Exception):
    sqlstate = "40P01"


async def test_runAnalyticsRollup_logsSummaryOnlyWithWork_neverRaises(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    from app import main

    outcomes: list[rollup.RollupResult | Exception] = [
        rollup.RollupResult(days=2, cohorts=0, purged=5),
        rollup.RollupResult(days=0, cohorts=0, purged=0),
        rollup.RollupResult(days=0, cohorts=4, purged=0),
        DBAPIError("INSERT INTO analytics_daily", None, _Conflict()),
        ValueError("boom"),
    ]

    flags: list[bool] = []

    async def run(_db: object, *, today: date, roll_up: bool) -> rollup.RollupResult:
        flags.append(roll_up)
        outcome = outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    monkeypatch.setattr(main, "async_session_factory", _FakeSession)
    monkeypatch.setattr(settings, "analytics_enabled", True)
    monkeypatch.setattr(rollup, "run_rollup", run)

    with caplog.at_level(logging.INFO, logger="app.main"):
        for _ in range(5):
            await main._run_analytics_rollup()

    records = [(r.levelno, r.getMessage(), r.exc_info is not None) for r in caplog.records]
    assert [(level, has_trace) for level, _, has_trace in records] == [
        (logging.INFO, False),
        (logging.WARNING, False),
        (logging.ERROR, True),
    ]
    assert records[0][1].startswith("analytics rollup: days=2 cohorts=0 purged=5 ms=")
    assert "40P01" in records[1][1]
    assert flags == [True] * 5
