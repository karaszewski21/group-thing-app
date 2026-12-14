"""`GET /api/groups/{group_id}/stats` (matrix row 97, READ, no `mcp:read`):
the stats of one group for its active organizers. A missing or soft-deleted
group is a Polish 404, anyone else a Polish 403. The last 10 past meetings
(newest first) carry their summed term rows, `attended` live while the
attendance list is open and frozen after the close, and views null for
meetings dated before tracking began (the first site day with basis
`events`); `last_90_days`, `all_time` and `sources_90d` sum the group rows,
`returning_attendees` counting distinct people at read time, organizers
excluded. With analytics off only `enabled: false` is set and nothing is
read; with it on the read is 5 statements, `private, no-store`, a cancelled
statement is a 503, and the body never names a person."""

from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Any

import jwt
import pytest
from httpx import AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.analytics.application import reads
from app.analytics.models import AnalyticsDaily, AnalyticsRollupDay
from app.config import settings
from app.core import clock
from app.groups import service
from app.groups.models import Group, Term, TermAttendance
from app.party.models import Party, PartyType
from tests.conftest import count_queries, pg_error
from tests.test_authorization_matrix import _oauth_token
from tests.test_organizer_page import _circle
from tests.test_term_item_listings import _auth, _register

STATEMENTS = 5
TOP_KEYS = {"enabled", "group", "computed_at", "terms", "last_90_days", "all_time", "sources_90d"}
TERM_KEYS = {
    "term_id",
    "occurs_on",
    "views",
    "visits",
    "rsvps",
    "attended",
    "attendance_closed",
    "reserved",
    "handovers",
}
LAST_90_KEYS = {"views", "visits", "rsvps", "attended", "returning_attendees", "handovers"}
ALL_TIME_KEYS = {"views", "rsvps", "attended", "handovers"}
NOT_FOUND = "Nie znaleziono grupy."
NOT_LEADER = "Statystyki widzi tylko prowadzący grupę."


@pytest.fixture
def analytics_on(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "analytics_enabled", True)


def _url(group_id: uuid.UUID | str) -> str:
    return f"/api/groups/{group_id}/stats"


def _ago(days: float) -> datetime:
    """Naive Warsaw wall clock `days` back."""
    return (clock.local_now() - timedelta(days=days)).replace(microsecond=0)


def _day(days_ago: int) -> date:
    return clock.local_now().date() - timedelta(days=days_ago)


def _row(
    scope_type: str,
    scope_id: uuid.UUID | None,
    day: date,
    metric: str,
    value: int,
    dimension: str = "",
    dim_value: str = "",
) -> AnalyticsDaily:
    return AnalyticsDaily(
        day=day,
        metric=metric,
        scope_type=scope_type,
        scope_id=scope_id,
        dimension=dimension,
        dim_value=dim_value,
        value=Decimal(value),
        created_at=datetime(2026, 1, 1),
    )


def _tracking_since(days_ago: int) -> AnalyticsDaily:
    return _row("site", None, _day(days_ago), "active_users", 1, "basis", "events")


async def _leader(client: AsyncClient, prefix: str) -> tuple[str, uuid.UUID, uuid.UUID]:
    token, party_id = await _register(client, "ORGANIZER", f"{prefix}.leader@example.com")
    group_id = await _circle(client, token, f"Statystyki {prefix}")
    return token, party_id, group_id


async def _guests(db: AsyncSession, count: int) -> list[uuid.UUID]:
    parties = [Party(party_type=PartyType.PERSON) for _ in range(count)]
    db.add_all(parties)
    await db.flush()
    return [uuid.UUID(str(party.id)) for party in parties]


async def _term(
    db: AsyncSession,
    group_id: uuid.UUID,
    days_ago: float,
    *,
    closed_days_ago: float | None = None,
    frozen_present: int = 0,
) -> uuid.UUID:
    term = Term(circle_group_id=group_id, occurs_on=_ago(days_ago))
    if closed_days_ago is not None:
        term.attendance_closed_at = clock.local_to_utc(_ago(closed_days_ago))
        term.attendance_min_present = 0
        term.attendance_present_count = frozen_present
        term.attendance_rewarded = False
    db.add(term)
    await db.flush()
    return uuid.UUID(str(term.id))


async def _attend(
    db: AsyncSession,
    term_id: uuid.UUID,
    party_id: uuid.UUID,
    *,
    present: bool = True,
    withdrawn: bool = False,
) -> None:
    db.add(
        TermAttendance(
            term_id=term_id,
            party_id=party_id,
            child_count=0,
            present_marked_at=datetime(2026, 1, 1) if present else None,
            withdrawn_at=datetime(2026, 1, 1) if withdrawn else None,
        )
    )
    await db.flush()


async def _stats(client: AsyncClient, token: str, group_id: uuid.UUID) -> Any:
    response = await client.get(_url(group_id), headers=_auth(token))
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "private, no-store"
    return response.json()


async def test_groupStats_unknownOrSoftDeletedGroup_returnsPolish404(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    token, _, group_id = await _leader(client, "gstats-404")
    await db_session.execute(
        update(Group).where(Group.id == group_id).values(deleted_at=datetime(2026, 1, 1))
    )
    await db_session.commit()

    unknown = await client.get(_url(uuid.uuid4()), headers=_auth(token))
    deleted = await client.get(_url(group_id), headers=_auth(token))

    for response in (unknown, deleted):
        assert response.status_code == 404, response.text
        assert response.json()["message"] == NOT_FOUND


async def test_groupStats_memberOrOutsider_returnsPolish403(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    _, _, group_id = await _leader(client, "gstats-403")
    member_token, member_party = await _register(client, "GUEST", "gstats-403.member@example.com")
    outsider_token, _ = await _register(client, "GUEST", "gstats-403.outsider@example.com")
    await service.add_active_membership(db_session, group_id, member_party)
    await db_session.commit()

    for token in (member_token, outsider_token):
        response = await client.get(_url(group_id), headers=_auth(token))
        assert response.status_code == 403, response.text
        assert response.json()["message"] == NOT_LEADER


async def test_groupStats_mcpReadOnlyToken_returns403_loginTokenReaches404ForAnUnknownGroup(
    client: AsyncClient, analytics_on: None
) -> None:
    login_token, _ = await _register(client, "GUEST", "gstats-mcp@example.com")
    username = jwt.decode(login_token, options={"verify_signature": False})["sub"]
    mcp = {"Authorization": f"Bearer {_oauth_token(username, ['mcp:read'])}"}
    url = _url(uuid.uuid4())

    refused = await client.get(url, headers=mcp)
    unknown = await client.get(url, headers=_auth(login_token))

    assert refused.status_code == 403, refused.text
    assert unknown.status_code == 404, unknown.text


async def test_groupStats_flagOff_disabledShapeWithoutStatements(
    client: AsyncClient, engine: AsyncEngine
) -> None:
    token, _, group_id = await _leader(client, "gstats-off")

    with count_queries(engine) as statements:
        body = await _stats(client, token, group_id)
        unknown = await client.get(_url(uuid.uuid4()), headers=_auth(token))

    assert statements == []
    assert body == {key: None for key in TOP_KEYS} | {"enabled": False}
    assert unknown.status_code == 200
    assert unknown.json()["enabled"] is False


async def test_groupStats_leaderWithoutOrganization_exactKeysAndIntegers(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    token, _, group_id = await _leader(client, "gstats-keys")
    term_id = await _term(db_session, group_id, 3, closed_days_ago=2, frozen_present=2)
    db_session.add_all(
        [
            AnalyticsRollupDay(day=_day(1), computed_at=datetime(2026, 1, 2), version=2),
            _tracking_since(30),
            _row("term", term_id, _day(4), "page_views", 4),
            _row("term", term_id, _day(3), "page_views", 3),
            _row("term", term_id, _day(3), "visits", 5),
            _row("term", term_id, _day(4), "rsvps", 3),
            _row("term", term_id, _day(3), "reservations_created", 2),
            _row("term", term_id, _day(3), "handovers", 1),
            _row("group", group_id, _day(3), "page_views", 10),
            _row("group", group_id, _day(3), "visits", 6),
            _row("group", group_id, _day(4), "rsvps", 3),
            _row("group", group_id, _day(2), "attended", 2),
            _row("group", group_id, _day(3), "handovers", 1),
            _row("group", group_id, _day(120), "page_views", 50),
            _row("group", group_id, _day(120), "rsvps", 4),
            _row("group", group_id, _day(3), "landings", 4, "source", "google"),
            _row("group", group_id, _day(3), "landings", 4),
        ]
    )
    await db_session.commit()

    body = await _stats(client, token, group_id)

    assert set(body) == TOP_KEYS
    assert body["enabled"] is True
    assert body["group"] == {"id": str(group_id), "name": "Statystyki gstats-keys"}
    assert body["computed_at"] == "2026-01-02T00:00:00"
    [term] = body["terms"]
    assert set(term) == TERM_KEYS
    assert term == {
        "term_id": str(term_id),
        "occurs_on": term["occurs_on"],
        "views": 7,
        "visits": 5,
        "rsvps": 3,
        "attended": 2,
        "attendance_closed": True,
        "reserved": 2,
        "handovers": 1,
    }
    assert body["last_90_days"] == {
        "views": 10,
        "visits": 6,
        "rsvps": 3,
        "attended": 2,
        "returning_attendees": 0,
        "handovers": 1,
    }
    assert set(body["last_90_days"]) == LAST_90_KEYS
    assert body["all_time"] == {"views": 60, "rsvps": 7, "attended": 2, "handovers": 1}
    assert set(body["all_time"]) == ALL_TIME_KEYS
    assert body["sources_90d"] == [{"source": "google", "visits": 4}]
    counters = [*body["last_90_days"].values(), *body["all_time"].values()]
    counters += [term[key] for key in TERM_KEYS - {"term_id", "occurs_on", "attendance_closed"}]
    assert all(type(value) is int for value in counters)


async def test_groupStats_attendance_liveWhileOpenFrozenAfterClose_returningDistinct(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    token, leader, group_id = await _leader(client, "gstats-attend")
    p1, p2, p3 = await _guests(db_session, 3)
    t0 = await _term(db_session, group_id, 80, closed_days_ago=79, frozen_present=1)
    t1 = await _term(db_session, group_id, 60, closed_days_ago=59, frozen_present=5)
    t2 = await _term(db_session, group_id, 10, closed_days_ago=9, frozen_present=3)
    t3 = await _term(db_session, group_id, 1)
    for term_id, present in ((t0, (p1,)), (t1, (p1, p2, leader)), (t2, (p1, p2, p3, leader))):
        for party_id in present:
            await _attend(db_session, term_id, party_id)
    await _attend(db_session, t3, p1)
    await _attend(db_session, t3, p2, withdrawn=True)
    await _attend(db_session, t3, p3, present=False)
    await _attend(db_session, t3, leader)
    await db_session.commit()

    body = await _stats(client, token, group_id)

    terms = body["terms"]
    assert [term["term_id"] for term in terms] == [str(t3), str(t2), str(t1), str(t0)]
    assert [term["attended"] for term in terms] == [1, 3, 5, 1]
    assert [term["attendance_closed"] for term in terms] == [False, True, True, True]
    assert body["last_90_days"]["returning_attendees"] == 2


async def test_groupStats_sourcesFoldedAndViewsNullBeforeTracking(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    token, _, group_id = await _leader(client, "gstats-sources")
    old_term = await _term(db_session, group_id, 20)
    new_term = await _term(db_session, group_id, 2)
    db_session.add_all(
        [
            _tracking_since(5),
            _row("term", new_term, _day(2), "page_views", 4),
            _row("term", new_term, _day(2), "visits", 3),
            _row("term", old_term, _day(20), "rsvps", 2),
            *(
                _row("group", group_id, _day(3), "landings", visits, "source", source)
                for source, visits in (("google", 5), ("bezposrednio", 3), ("fb", 2), ("bing", 1))
            ),
        ]
    )
    await db_session.commit()

    body = await _stats(client, token, group_id)

    new, old = body["terms"]
    assert (new["views"], new["visits"]) == (4, 3)
    assert (old["views"], old["visits"], old["rsvps"]) == (None, None, 2)
    assert body["sources_90d"] == [
        {"source": "google", "visits": 5},
        {"source": "bezposrednio", "visits": 3},
        {"source": "inne", "visits": 3},
    ]


async def test_groupStats_moreThanSixSources_topFiveNamedRestInOther(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    token, _, group_id = await _leader(client, "gstats-many-sources")
    visits_by_source = {f"s{n}.pl": 10 - n for n in range(8)} | {"tiny.pl": 1}
    db_session.add_all(
        [
            _tracking_since(5),
            *(
                _row("group", group_id, _day(3), "landings", visits, "source", source)
                for source, visits in visits_by_source.items()
            ),
        ]
    )
    await db_session.commit()

    body = await _stats(client, token, group_id)

    assert body["sources_90d"] == [
        {"source": "inne", "visits": 5 + 4 + 3 + 1},
        {"source": "s0.pl", "visits": 10},
        {"source": "s1.pl", "visits": 9},
        {"source": "s2.pl", "visits": 8},
        {"source": "s3.pl", "visits": 7},
        {"source": "s4.pl", "visits": 6},
    ]
    assert sum(entry["visits"] for entry in body["sources_90d"]) == sum(visits_by_source.values())


async def test_groupStats_cancelledStatement_returns503(
    client: AsyncClient,
    db_session: AsyncSession,
    analytics_on: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    token, _, group_id = await _leader(client, "gstats-timeout")

    async def cancelled(*args: Any, **kwargs: Any) -> Any:
        raise pg_error("57014", "SELECT")

    monkeypatch.setattr(reads, "_group_rows", cancelled)
    response = await client.get(_url(group_id), headers=_auth(token))

    assert response.status_code == 503
    assert response.json()["message"] == (
        "Liczenie statystyk trwa zbyt długo. Spróbuj ponownie za chwilę."
    )


async def test_groupStats_statementBudget5_scopedToGroupWithoutPersonData(
    client: AsyncClient, engine: AsyncEngine, db_session: AsyncSession, analytics_on: None
) -> None:
    token, leader, group_id = await _leader(client, "gstats-budget")
    other_group = await _circle(client, token, "Statystyki gstats-budget inna")
    [guest] = await _guests(db_session, 1)
    first = await _term(db_session, group_id, 5, closed_days_ago=4, frozen_present=1)
    await _attend(db_session, first, guest)
    other_term = await _term(db_session, other_group, 3)
    db_session.add_all(
        [
            _row("group", other_group, _day(3), "rsvps", 99),
            _row("group", other_group, _day(3), "landings", 99, "source", "google"),
            _row("term", other_term, _day(3), "rsvps", 99),
            _row("group", group_id, _day(4), "rsvps", 1),
        ]
    )
    await db_session.commit()

    with count_queries(engine) as one_term:
        body = await _stats(client, token, group_id)
    for days_ago in (6, 7):
        await _term(db_session, group_id, days_ago)
    await db_session.commit()
    with count_queries(engine) as three_terms:
        response = await client.get(_url(group_id), headers=_auth(token))

    assert len(one_term) == STATEMENTS
    assert len(three_terms) == STATEMENTS
    assert len(response.json()["terms"]) == 3
    assert [term["term_id"] for term in body["terms"]] == [str(first)]
    assert body["last_90_days"]["rsvps"] == 1
    assert body["last_90_days"]["views"] is None
    assert body["all_time"]["views"] is None
    assert body["sources_90d"] is None
    for party_id in (leader, guest):
        assert str(party_id) not in response.text
    assert "gstats-budget.leader" not in response.text
