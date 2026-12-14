"""Organization stats: `GET /api/organizations/mine/stats` for the owner and
`GET /api/admin/organizations/{slug}/stats` for an ADMIN. Attendees are the
unique parties with a counted RSVP to a past term of a group the owner
currently leads (live groups only) or an active sign-up to a past event the
owner authored, the owner excluded and `child_count` ignored; returning ones
met at least twice (in the window: met in the last 30 days and at another
meeting). Items are the FULFILLED GIFT and SWAP reservations (a swap counts
both legs) of those terms and events, the window by the ledger's
`occurred_at`. Both reads are `private, no-store` at a statement count
constant in rows (owner 7, admin 6 with analytics on, one less each with it
off, each including its `SET LOCAL statement_timeout`), a cancelled statement
answering 503. `traffic` is the Organization page's last 90 days to
yesterday, null while analytics is off or tracking has not begun."""

from __future__ import annotations

import uuid
from collections.abc import Callable
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.analytics.models import AnalyticsDaily
from app.config import settings
from app.core import clock
from app.events.models import Event, EventAttendance
from app.groups import service
from app.groups.application import organizer_stats
from app.groups.infrastructure import repository
from app.groups.models import Group, Term, TermAttendance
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
from app.organizations.models import Organization
from app.pages.infrastructure import groups_acl as pages_groups_acl
from app.party.models import Party, PartyType
from app.users.models import UserProfile
from tests.conftest import count_queries, pg_error
from tests.test_category_tree import _admin
from tests.test_event_item_reservations import _listed_items
from tests.test_organizer_page import _circle, _organization_slug
from tests.test_term_item_listings import (
    _auth,
    _create_circle_and_term,
    _principal,
    _register,
    _register_personal_item,
    _take_in_term,
)
from tests.test_term_item_listings import _rsvp as _api_rsvp

MINE_URL = "/api/organizations/mine/stats"
STATEMENTS = {True: (7, 6), False: (6, 5)}
STATS_KEYS = {
    "has_past_meetings",
    "attendees",
    "returning",
    "items_given",
    "items_swapped",
    "traffic",
}
PAIR_KEYS = {"all_time", "last_30_days"}
TRAFFIC_KEYS = {"page_views_90d", "visits_90d", "sources_90d"}


@pytest.fixture
def analytics_on(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "analytics_enabled", True)


def _admin_url(slug: str) -> str:
    return f"/api/admin/organizations/{slug}/stats"


def _ago(days: float) -> datetime:
    """Naive Warsaw wall clock `days` back (negative: ahead)."""
    return (clock.local_now() - timedelta(days=days)).replace(microsecond=0)


def _utc_ago(days: float) -> datetime:
    return clock.local_to_utc(clock.local_now() - timedelta(days=days))


def _pair(all_time: int, last_30_days: int) -> dict[str, int]:
    return {"all_time": all_time, "last_30_days": last_30_days}


async def _owner(client: AsyncClient, prefix: str) -> tuple[str, uuid.UUID, str]:
    token, party_id = await _register(client, "ORGANIZER", f"{prefix}.owner@example.com")
    slug = await _organization_slug(client, token, f"Statystyki {prefix}")
    return token, party_id, slug


async def _guests(db: AsyncSession, count: int) -> list[uuid.UUID]:
    parties = [Party(party_type=PartyType.PERSON) for _ in range(count)]
    db.add_all(parties)
    await db.flush()
    return [uuid.UUID(str(party.id)) for party in parties]


async def _term(
    db: AsyncSession, group_id: uuid.UUID, days_ago: float, *, closed_at: datetime | None = None
) -> uuid.UUID:
    term = Term(circle_group_id=group_id, occurs_on=_ago(days_ago))
    if closed_at is not None:
        term.attendance_closed_at = closed_at
        term.attendance_min_present = 0
        term.attendance_present_count = 0
        term.attendance_rewarded = False
    db.add(term)
    await db.flush()
    return uuid.UUID(str(term.id))


async def _rsvp(
    db: AsyncSession,
    term_id: uuid.UUID,
    party_id: uuid.UUID,
    *,
    withdrawn_at: datetime | None = None,
    child_count: int = 0,
) -> None:
    db.add(
        TermAttendance(
            term_id=term_id, party_id=party_id, child_count=child_count, withdrawn_at=withdrawn_at
        )
    )
    await db.flush()


async def _event(db: AsyncSession, author_party_id: uuid.UUID, days_ago: float) -> uuid.UUID:
    event = Event(author_party_id=author_party_id, name="Spotkanie", starts_at=_ago(days_ago))
    db.add(event)
    await db.flush()
    return uuid.UUID(str(event.id))


async def _sign_up(
    db: AsyncSession,
    event_id: uuid.UUID,
    party_id: uuid.UUID,
    *,
    withdrawn_at: datetime | None = None,
) -> None:
    db.add(EventAttendance(event_id=event_id, party_id=party_id, withdrawn_at=withdrawn_at))
    await db.flush()


async def _stats(client: AsyncClient, token: str) -> dict[str, Any]:
    response = await client.get(MINE_URL, headers=_auth(token))
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "private, no-store"
    body: dict[str, Any] = response.json()
    return body


async def test_getMyOrganizationStats_noOrganization404_emptyOrganizationZeroPayload(
    client: AsyncClient,
) -> None:
    person_token, _ = await _register(client, "GUEST", "orgstats.none@example.com")
    owner_token, _, _ = await _owner(client, "orgstats-empty")

    missing = await client.get(MINE_URL, headers=_auth(person_token))
    body = await _stats(client, owner_token)

    assert missing.status_code == 404
    assert set(body) == STATS_KEYS
    assert all(set(body[key]) == PAIR_KEYS for key in STATS_KEYS - {"has_past_meetings", "traffic"})
    assert body == {
        "has_past_meetings": False,
        "attendees": _pair(0, 0),
        "returning": _pair(0, 0),
        "items_given": _pair(0, 0),
        "items_swapped": _pair(0, 0),
        "traffic": None,
    }


async def test_getMyOrganizationStats_attendees_countedRuleAndScope(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, owner, _ = await _owner(client, "orgstats-att")
    live_group = await _circle(client, token, "Statystyki żywa")
    deleted_group = await _circle(client, token, "Statystyki usunięta")
    other_token, other_leader = await _register(client, "GUEST", "orgstats.other@example.com")
    other_group = await _circle(client, other_token, "Cudza grupa")
    (a, b, c, d, e, f, g, h, i, j, k) = await _guests(db_session, 11)

    recent = await _term(db_session, live_group, 10)
    closed_at = clock.local_to_utc(_ago(39))
    closed = await _term(db_session, live_group, 40, closed_at=closed_at)
    future = await _term(db_session, live_group, -5)
    in_deleted = await _term(db_session, deleted_group, 10)
    in_other = await _term(db_session, other_group, 10)
    authored = await _event(db_session, owner, 5)
    authored_future = await _event(db_session, owner, -5)
    others_event = await _event(db_session, other_leader, 5)
    deleted = await db_session.get(Group, deleted_group)
    assert deleted is not None
    deleted.deleted_at = datetime.utcnow()

    await _rsvp(db_session, recent, a)
    await _sign_up(db_session, authored, a)
    await _rsvp(db_session, recent, b, child_count=3)
    await _rsvp(db_session, recent, owner)
    await _sign_up(db_session, authored, owner)
    await _rsvp(db_session, recent, c, withdrawn_at=datetime.utcnow())
    await _rsvp(db_session, closed, d, withdrawn_at=closed_at + timedelta(hours=1))
    await _rsvp(db_session, closed, e, withdrawn_at=closed_at - timedelta(hours=1))
    await _rsvp(db_session, future, f)
    await _rsvp(db_session, in_deleted, g)
    await _rsvp(db_session, in_other, h)
    await _sign_up(db_session, authored, i, withdrawn_at=datetime.utcnow())
    await _sign_up(db_session, authored_future, j)
    await _sign_up(db_session, others_event, k)
    await db_session.commit()

    body = await _stats(client, token)

    assert body["has_past_meetings"] is True
    # a (a term and an event, counted once), b (children ignored) and d
    # (withdrawn after the close, 40 days ago).
    assert body["attendees"] == _pair(3, 2)
    assert body["returning"] == _pair(1, 1)


async def test_getMyOrganizationStats_returning_allTimeAndWindowRules(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, owner, _ = await _owner(client, "orgstats-ret")
    group = await _circle(client, token, "Statystyki powroty")
    (a, b, c, d, e, f) = await _guests(db_session, 6)
    old = await _term(db_session, group, 60)
    older = await _term(db_session, group, 45)
    recent = await _term(db_session, group, 5)
    event = await _event(db_session, owner, 3)
    upcoming_event = await _event(db_session, owner, -5)

    for party in (a, b, e, f):
        await _rsvp(db_session, old, party)
    for party in (a, c, d):
        await _rsvp(db_session, recent, party)
    await _rsvp(db_session, older, f)
    await _sign_up(db_session, event, c)
    await _sign_up(db_session, upcoming_event, e)
    await db_session.commit()

    body = await _stats(client, token)

    # a: old + recent, c: recent + event, f: old + older (outside the window).
    assert body["attendees"] == _pair(6, 3)
    assert body["returning"] == _pair(3, 2)


async def _hand_over(
    db: AsyncSession,
    item: InventoryItem,
    account_id: uuid.UUID,
    user_id: uuid.UUID,
    reservation_type: ReservationType,
    *,
    status: ReservationStatus = ReservationStatus.FULFILLED,
    term_id: uuid.UUID | None = None,
    event_id: uuid.UUID | None = None,
    occurred_days_ago: float = 2,
) -> None:
    reservation = Reservation(
        item_id=item.id,
        reservation_type=reservation_type,
        reserved_by_user_id=user_id,
        giver_user_id=user_id,
        term_id=term_id,
        event_id=event_id,
        reserved_at=datetime.utcnow(),
        status=status,
    )
    transaction = InventoryTransaction(
        transaction_number=f"STATS-{uuid.uuid4().hex[:16]}",
        movement_type=MovementType(reservation_type.value),
        occurred_at=_utc_ago(occurred_days_ago),
        description="stats",
    )
    db.add_all([reservation, transaction])
    await db.flush()
    db.add(
        InventoryEntry(
            transaction_id=transaction.id,
            account_id=account_id,
            item_id=item.id,
            quantity=1,
            reservation_id=reservation.id,
        )
    )
    await db.flush()


async def test_getMyOrganizationStats_items_giftSwapSplitAndOccurredAtWindow(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, owner, _ = await _owner(client, "orgstats-items")
    group = await _circle(client, token, "Statystyki rzeczy")
    other_token, _ = await _register(client, "GUEST", "orgstats.items.other@example.com")
    other_group = await _circle(client, other_token, "Cudze rzeczy")
    (item_id,) = await _listed_items(client, token, ("Statystyczna rzecz", "GIFT"))
    item = await db_session.get(InventoryItem, item_id)
    assert item is not None
    account_id = (
        await db_session.execute(
            select(Account.id).where(Account.inventory_id == item.inventory_id)
        )
    ).scalar_one()
    user_id = (
        await db_session.execute(
            select(UserProfile.account_user_id).where(UserProfile.party_id == owner)
        )
    ).scalar_one()
    assert user_id is not None
    term = await _term(db_session, group, 10)
    old_term = await _term(db_session, group, 60)
    event = await _event(db_session, owner, 5)
    others_term = await _term(db_session, other_group, 10)

    async def hand_over(reservation_type: ReservationType, **kwargs: Any) -> None:
        await _hand_over(db_session, item, account_id, user_id, reservation_type, **kwargs)

    await hand_over(ReservationType.GIFT, term_id=term)
    await hand_over(ReservationType.GIFT, term_id=old_term, occurred_days_ago=50)
    await hand_over(ReservationType.GIFT, event_id=event, occurred_days_ago=40)
    await hand_over(ReservationType.SWAP, event_id=event)
    await hand_over(ReservationType.SWAP, event_id=event)
    await hand_over(ReservationType.SWAP, term_id=term, occurred_days_ago=31)
    await hand_over(ReservationType.SWAP, term_id=term, occurred_days_ago=31)
    await hand_over(ReservationType.POINTS, term_id=term)
    await hand_over(ReservationType.GIFT, term_id=term, status=ReservationStatus.CANCELLED)
    await hand_over(ReservationType.GIFT, term_id=term, status=ReservationStatus.CONFIRMED)
    await hand_over(ReservationType.GIFT, term_id=others_term)
    await hand_over(ReservationType.GIFT)
    await db_session.commit()

    body = await _stats(client, token)

    assert body["items_given"] == _pair(3, 1)
    assert body["items_swapped"] == _pair(4, 2)


async def _populated_owner(
    client: AsyncClient, db_session: AsyncSession, prefix: str, meetings: int
) -> tuple[str, str]:
    token, owner, slug = await _owner(client, prefix)
    group = await _circle(client, token, f"Budżet {prefix}")
    guests = await _guests(db_session, meetings)
    for index, guest in enumerate(guests):
        term = await _term(db_session, group, 3 + index)
        await _rsvp(db_session, term, guest)
        event = await _event(db_session, owner, 2 + index)
        await _sign_up(db_session, event, guest)
    await db_session.commit()
    return token, slug


@pytest.mark.parametrize("enabled", [True, False])
async def test_organizationStats_adminRouteAndConstantStatementCounts(
    client: AsyncClient,
    engine: AsyncEngine,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
    enabled: bool,
) -> None:
    monkeypatch.setattr(settings, "analytics_enabled", enabled)
    admin = await _admin(client, db_session, "orgstats.admin@example.com")
    person_token, _ = await _register(client, "GUEST", "orgstats.person@example.com")
    owners = [
        await _populated_owner(client, db_session, f"orgstats-q{count}", count) for count in (1, 3)
    ]
    if enabled:
        db_session.add(_tracking_since(100))
        for index, (_, slug) in enumerate(owners):
            organization_id = await _organization_id(db_session, slug)
            for days_ago in range(1, 3 + 4 * index):
                db_session.add(_traffic_row(organization_id, days_ago, "page_views", 2))
                db_session.add(
                    _traffic_row(organization_id, days_ago, "landings", 1, f"zrodlo{days_ago}")
                )
        await db_session.commit()

    owner_counts: list[int] = []
    admin_counts: list[int] = []
    for token, slug in owners:
        with count_queries(engine) as statements:
            own = await client.get(MINE_URL, headers=_auth(token))
        owner_counts.append(len(statements))
        with count_queries(engine) as statements:
            seen_by_admin = await client.get(_admin_url(slug), headers=admin)
        admin_counts.append(len(statements))
        assert own.status_code == 200, own.text
        assert seen_by_admin.status_code == 200, seen_by_admin.text
        assert seen_by_admin.headers["cache-control"] == "private, no-store"
        assert seen_by_admin.json() == own.json()
    forbidden = await client.get(_admin_url(owners[0][1]), headers=_auth(person_token))
    unknown = await client.get(_admin_url("nie-ma-takiej-organizacji"), headers=admin)

    assert seen_by_admin.json()["attendees"] == _pair(3, 3)
    assert (seen_by_admin.json()["traffic"] is not None) is enabled
    assert forbidden.status_code == 403
    assert unknown.status_code == 404
    assert owner_counts[0] == owner_counts[1], owner_counts
    assert admin_counts[0] == admin_counts[1], admin_counts
    assert (owner_counts[0], admin_counts[0]) == STATEMENTS[enabled]


def _day(days_ago: int) -> date:
    return clock.local_now().date() - timedelta(days=days_ago)


def _tracking_since(days_ago: int) -> AnalyticsDaily:
    return AnalyticsDaily(
        day=_day(days_ago),
        metric="active_users",
        scope_type="site",
        scope_id=None,
        dimension="basis",
        dim_value="events",
        value=Decimal(1),
        created_at=datetime(2026, 1, 1),
    )


def _traffic_row(
    organization_id: uuid.UUID, days_ago: int, metric: str, value: int, source: str = ""
) -> AnalyticsDaily:
    return AnalyticsDaily(
        day=_day(days_ago),
        metric=metric,
        scope_type="organization",
        scope_id=organization_id,
        dimension="source" if source else "",
        dim_value=source,
        value=Decimal(value),
        created_at=datetime(2026, 1, 1),
    )


async def _organization_id(db: AsyncSession, slug: str) -> uuid.UUID:
    organization_id = (
        await db.execute(select(Organization.id).where(Organization.slug == slug))
    ).scalar_one()
    return uuid.UUID(str(organization_id))


async def test_organizationStats_traffic_ninetyDaysToYesterdaySourcesFolded(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    admin = await _admin(client, db_session, "orgstats.traffic.admin@example.com")
    token, _, slug = await _owner(client, "orgstats-traffic")
    _, _, other_slug = await _owner(client, "orgstats-traffic-other")
    organization_id = await _organization_id(db_session, slug)
    other_id = await _organization_id(db_session, other_slug)
    db_session.add(_tracking_since(120))
    for days_ago, views in ((1, 5), (90, 7), (91, 100), (0, 100)):
        db_session.add(_traffic_row(organization_id, days_ago, "page_views", views))
    for days_ago, visits in ((1, 3), (30, 4), (91, 50)):
        db_session.add(_traffic_row(organization_id, days_ago, "visits", visits))
    for days_ago, source, visits in (
        (1, "google.com", 2),
        (2, "google.com", 2),
        (1, "bezposrednio", 3),
        (1, "facebook.com", 2),
        (1, "rzadkie.pl", 1),
        (91, "stare.pl", 9),
    ):
        db_session.add(_traffic_row(organization_id, days_ago, "landings", visits, source))
    db_session.add(_traffic_row(other_id, 1, "page_views", 1000))
    await db_session.commit()

    body = await _stats(client, token)
    seen_by_admin = await client.get(_admin_url(slug), headers=admin)

    assert set(body["traffic"]) == TRAFFIC_KEYS
    assert body["traffic"] == {
        "page_views_90d": 12,
        "visits_90d": 7,
        "sources_90d": [
            {"source": "google.com", "visits": 4},
            {"source": "bezposrednio", "visits": 3},
            {"source": "inne", "visits": 3},
        ],
    }
    assert isinstance(body["traffic"]["page_views_90d"], int)
    assert isinstance(body["traffic"]["visits_90d"], int)
    assert all(isinstance(row["visits"], int) for row in body["traffic"]["sources_90d"])
    assert seen_by_admin.status_code == 200, seen_by_admin.text
    assert seen_by_admin.json() == body


@pytest.mark.parametrize("tracked_since", [None, 0])
async def test_organizationStats_trackingNotBegun_trafficNull(
    client: AsyncClient,
    db_session: AsyncSession,
    analytics_on: None,
    tracked_since: int | None,
) -> None:
    token, _, slug = await _owner(client, f"orgstats-untracked-{tracked_since}")
    organization_id = await _organization_id(db_session, slug)
    if tracked_since is not None:
        db_session.add(_tracking_since(tracked_since))
    db_session.add(_traffic_row(organization_id, 1, "page_views", 5))
    await db_session.commit()

    body = await _stats(client, token)

    assert set(body) == STATS_KEYS
    assert body["traffic"] is None


async def test_organizationStats_trackedWithoutRows_zeroTraffic(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    token, _, _ = await _owner(client, "orgstats-quiet")
    db_session.add(_tracking_since(10))
    await db_session.commit()

    body = await _stats(client, token)

    assert body["traffic"] == {"page_views_90d": 0, "visits_90d": 0, "sources_90d": []}


async def test_getMyOrganizationStats_windowAcrossDst_boundsOnWarsawClock(
    client: AsyncClient,
    db_session: AsyncSession,
    freeze_local_now: Callable[[datetime], None],
) -> None:
    # 30 days before 2026-11-15 12:00 CET is 2026-10-16 12:00 CEST (10:00 UTC):
    # the window starts on the Warsaw wall clock, an hour away from `utcnow() - 30 days`.
    freeze_local_now(datetime(2026, 11, 15, 12, 0))
    token, owner, _ = await _owner(client, "orgstats-dst")
    group = await _circle(client, token, "Statystyki granica")
    (item_id,) = await _listed_items(client, token, ("Graniczna rzecz", "GIFT"))
    item = await db_session.get(InventoryItem, item_id)
    assert item is not None
    account_id = (
        await db_session.execute(
            select(Account.id).where(Account.inventory_id == item.inventory_id)
        )
    ).scalar_one()
    user_id = (
        await db_session.execute(
            select(UserProfile.account_user_id).where(UserProfile.party_id == owner)
        )
    ).scalar_one()
    assert user_id is not None
    inside, outside = await _guests(db_session, 2)
    half_hour = 1 / 48
    inside_term = await _term(db_session, group, 30 - half_hour)
    outside_term = await _term(db_session, group, 30 + half_hour)
    await _rsvp(db_session, inside_term, inside)
    await _rsvp(db_session, outside_term, outside)
    for days in (30 - half_hour, 30 + half_hour):
        await _hand_over(
            db_session,
            item,
            account_id,
            user_id,
            ReservationType.GIFT,
            term_id=inside_term,
            occurred_days_ago=days,
        )
    await db_session.commit()

    body = await _stats(client, token)

    assert body["attendees"] == _pair(2, 1)
    assert body["items_given"] == _pair(2, 1)


async def test_organizationStats_statementTimeout_returns503(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    admin = await _admin(client, db_session, "orgstats.timeout.admin@example.com")
    token, _, slug = await _owner(client, "orgstats-timeout")

    async def cancelled(*args: Any, **kwargs: Any) -> Any:
        raise pg_error("57014", "SELECT")

    monkeypatch.setattr(pages_groups_acl, "organizer_stats", cancelled)
    responses = [
        await client.get(MINE_URL, headers=_auth(token)),
        await client.get(_admin_url(slug), headers=admin),
    ]

    for response in responses:
        assert response.status_code == 503, response.text
        assert response.json()["message"] == (
            "Liczenie statystyk trwa zbyt długo. Spróbuj ponownie za chwilę."
        )


async def test_countedAttendance_statsAndAttendeeListRules_agree(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """`organizer_stats._counted_term_attendance` (the column form) selects
    the same rows as `repository._counted_attendance` (the per-term form) on
    an open and on a closed list."""
    token, _, _ = await _owner(client, "orgstats-parity")
    group = await _circle(client, token, "Statystyki zgodność")
    closed_at = clock.local_to_utc(_ago(9))
    open_term = await _term(db_session, group, 10)
    closed_term = await _term(db_session, group, 10, closed_at=closed_at)
    for term_id in (open_term, closed_term):
        for withdrawn_at in (
            None,
            closed_at - timedelta(hours=1),
            closed_at + timedelta(hours=1),
        ):
            (guest,) = await _guests(db_session, 1)
            await _rsvp(db_session, term_id, guest, withdrawn_at=withdrawn_at)

    for term_id, term_closed_at in ((open_term, None), (closed_term, closed_at)):
        by_stats = set(
            (
                await db_session.execute(
                    select(TermAttendance.party_id)
                    .join_from(TermAttendance, Term, Term.id == TermAttendance.term_id)
                    .where(
                        TermAttendance.term_id == term_id,
                        organizer_stats._counted_term_attendance(),
                    )
                )
            ).scalars()
        )
        by_list = set(
            (
                await db_session.execute(
                    select(TermAttendance.party_id).where(
                        TermAttendance.term_id == term_id,
                        repository._counted_attendance(term_closed_at),
                    )
                )
            ).scalars()
        )
        assert by_stats == by_list
        # Open: only the active row; closed: also the one withdrawn after it.
        assert len(by_stats) == (1 if term_closed_at is None else 2)


async def test_getMyOrganizationStats_giftTakenAndConfirmedAtEndedTerm_countsItemGiven(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _, _ = await _owner(client, "orgstats-flow")
    group_id, term_id = await _create_circle_and_term(client, token, "orgstats-flow")
    lister_token, _ = await _register(client, "GUEST", "orgstats.flow.lister@example.com")
    taker_token, _ = await _register(client, "GUEST", "orgstats.flow.taker@example.com")
    await _api_rsvp(client, lister_token, group_id, term_id)
    await _api_rsvp(client, taker_token, group_id, term_id)
    item_id = await _register_personal_item(client, lister_token, "Statystyczny namiot")
    await service.set_item_listing_preference(
        db_session, _principal(lister_token), item_id, ReservationType.GIFT
    )
    taken = await _take_in_term(db_session, _principal(taker_token), item_id, term_id)
    term = await db_session.get(Term, term_id)
    assert term is not None
    term.occurs_on = clock.local_now() - timedelta(days=1)
    await db_session.commit()

    confirmed = await client.post(
        f"/api/reservations/{taken.resolved_reservation_id}/confirm-transaction",
        headers=_auth(taker_token),
    )
    assert confirmed.status_code == 200, confirmed.text
    body = await _stats(client, token)

    assert body["has_past_meetings"] is True
    assert body["attendees"] == _pair(2, 2)
    assert body["items_given"] == _pair(1, 1)
    assert body["items_swapped"] == _pair(0, 0)
