"""`GET /api/admin/analytics?period=7|30|90` (matrix row 96, ADMIN): the site
aggregates of `analytics_daily` for the `period` days ending yesterday and
the same number of days before them. Counters are summed (missing rows are
0), `active_users_7d` is the last day's value, the hand-over median is the
mean weighted by hand-overs; sources under 3 visits fold into `inne`, the
lists are cut in SQL. The page-view parts and `active` are null while no day
of the period has basis `events`. With analytics off every field but
`enabled: false` is null and no statement runs; with it on the read is 4
statements, `private, no-store`, and a cancelled statement is a 503."""

from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.analytics.application import reads, rollup
from app.analytics.models import AnalyticsDaily, AnalyticsRollupDay
from app.config import settings
from app.core import clock
from app.users.models import UserProfile
from tests.conftest import count_queries, pg_error
from tests.test_category_tree import _admin
from tests.test_term_item_listings import _auth, _register

URL = "/api/admin/analytics"
STATEMENTS = 4
TOP_KEYS = {
    "enabled",
    "period",
    "computed_at",
    "backfill",
    "active_basis",
    "kpis",
    "active",
    "funnel_activation",
    "funnel_visit",
    "visit_audience",
    "market",
    "traffic",
    "search",
}
KPI_CODES = [
    "visits",
    "signups",
    "active_users_7d",
    "items_listed",
    "reservations_created",
    "handovers",
    "handover_hours_p50",
    "reservations_cancelled",
]
STEP_KEYS = {"signup", "first_item", "first_listing", "first_reservation", "first_handover"}
VISIT_STEP_KEYS = {"landing", "content_view", "auth_view", "signup"}


@pytest.fixture
def analytics_on(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "analytics_enabled", True)


def _yesterday() -> date:
    return clock.local_now().date() - timedelta(days=1)


def _row(
    day: date, metric: str, value: float, dimension: str = "", dim_value: str = ""
) -> AnalyticsDaily:
    return AnalyticsDaily(
        day=day,
        metric=metric,
        scope_type="site",
        dimension=dimension,
        dim_value=dim_value,
        value=Decimal(str(value)),
        created_at=datetime(2026, 1, 1),
    )


def _events_basis(day: date) -> AnalyticsDaily:
    return _row(day, "active_users", 1, "basis", "events")


async def _seed(db: AsyncSession, *rows: AnalyticsDaily) -> None:
    db.add_all(rows)
    await db.commit()


async def _get(client: AsyncClient, headers: dict[str, str], period: int | str = 7) -> Any:
    response = await client.get(URL, params={"period": period}, headers=headers)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "private, no-store"
    return response.json()


def _kpis(body: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {kpi["code"]: kpi for kpi in body["kpis"]}


async def test_adminAnalytics_nonAdminOrBadPeriod_rejected(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    admin = await _admin(client, db_session, "analytics.read.admin@example.com")
    token, _ = await _register(client, "GUEST", "analytics.read.guest@example.com")

    forbidden = await client.get(URL, params={"period": 7}, headers=_auth(token))
    bad = [
        await client.get(URL, params={"period": period}, headers=admin)
        for period in ("14", "abc", "")
    ]

    assert forbidden.status_code == 403
    for response in bad:
        assert response.status_code == 400, response.text
        assert response.json()["message"] == "Okres musi wynosić 7, 30 albo 90 dni."


async def test_adminAnalytics_flagOff_disabledShapeWithoutStatements(
    client: AsyncClient, engine: AsyncEngine, db_session: AsyncSession
) -> None:
    admin = await _admin(client, db_session, "analytics.read.off@example.com")

    with count_queries(engine) as statements:
        body = await _get(client, admin, 30)

    assert statements == []
    assert body == {key: None for key in TOP_KEYS} | {"enabled": False}


async def test_adminAnalytics_withEvents_exactKeysAndJsonTypes(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    admin = await _admin(client, db_session, "analytics.read.keys@example.com")
    to = _yesterday()
    db_session.add(
        AnalyticsRollupDay(day=to, computed_at=datetime(2026, 1, 2), version=rollup.ROLLUP_VERSION)
    )
    await _seed(
        db_session,
        _events_basis(to),
        _row(to, "visits", 5),
        _row(to, "handovers", 2),
        _row(to, "handover_hours_p50", 3.25),
        _row(to, "landings", 5, "route", "/"),
        _row(to, "landings", 5, "source", "google.com"),
        _row(to, "landings", 2, "utm_campaign", "wiosna"),
        _row(to, "search_phrase", 3, "phrase", "rower"),
        _row(to, "searches", 4),
        _row(to, "funnel_visit", 5, "step", "landing"),
        _row(to, "visits", 3, "audience", "guest"),
        _row(to, "visits", 2, "audience", "member"),
        _row(to, "active_users", 2),
    )

    body = await _get(client, admin)

    assert set(body) == TOP_KEYS
    assert body["enabled"] is True
    assert set(body["period"]) == {"days", "from", "to", "previous_from", "previous_to"}
    assert set(body["backfill"]) == {"done_days", "total_days"}
    assert body["active_basis"] == "events"
    assert [kpi["code"] for kpi in body["kpis"]] == KPI_CODES
    for kpi in body["kpis"]:
        assert set(kpi) == {"code", "value", "previous", "delta_pct", "better", "series"}
        assert len(kpi["series"]) == 7
        assert all(set(point) == {"day", "value"} for point in kpi["series"])
        if kpi["code"] != "handover_hours_p50":
            assert type(kpi["value"]) is int and type(kpi["previous"]) is int
            assert all(type(point["value"]) is int for point in kpi["series"])
    p50 = _kpis(body)["handover_hours_p50"]
    assert type(p50["value"]) is float and p50["value"] == 3.3
    assert p50["previous"] is None and p50["delta_pct"] is None
    assert p50["series"][-1] == {"day": to.isoformat(), "value": 3.3}
    assert p50["series"][0]["value"] is None
    assert set(body["active"]) == {"dau", "wau", "mau", "returning"}
    assert all(type(value) is int for value in body["active"].values())
    assert len(body["funnel_activation"]) == 10
    for cohort in body["funnel_activation"]:
        assert set(cohort) == {"week_start", "in_progress", "steps"}
        assert set(cohort["steps"]) == STEP_KEYS
        assert all(type(value) is int for value in cohort["steps"].values())
    assert set(body["funnel_visit"]) == {"current", "previous"}
    assert set(body["funnel_visit"]["current"]) == VISIT_STEP_KEYS
    assert body["funnel_visit"]["current"]["landing"] == 5
    assert body["visit_audience"] == {
        "current": {"guest": 3, "member": 2},
        "previous": {"guest": 0, "member": 0},
    }
    assert set(body["market"]) == {"series", "by_mode"}
    assert set(body["market"]["by_mode"]) == {"GIFT", "SWAP", "POINTS"}
    assert all(set(mode) == {"listed", "handovers"} for mode in body["market"]["by_mode"].values())
    assert all(
        set(day) == {"day", "listed", "reserved", "handovers"} for day in body["market"]["series"]
    )
    assert set(body["traffic"]) == {"top_routes", "top_sources", "campaigns"}
    assert body["traffic"]["top_routes"] == [{"route": "/", "landings": 5, "previous": 0}]
    assert body["traffic"]["top_sources"] == [{"source": "google.com", "visits": 5, "previous": 0}]
    assert body["traffic"]["campaigns"] == [{"campaign": "wiosna", "visits": 2}]
    assert body["search"] == {
        "total": 4,
        "zero": 0,
        "top": [{"phrase": "rower", "count": 3}],
        "top_zero": [],
    }


async def test_adminAnalytics_periodMath_sumsLastDayWeightedMeanAndDelta(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    admin = await _admin(client, db_session, "analytics.read.math@example.com")
    to = _yesterday()
    start, previous_to, previous_from = (
        to - timedelta(days=6),
        to - timedelta(days=7),
        to - timedelta(days=13),
    )
    await _seed(
        db_session,
        _row(start, "signups", 3),
        _row(to, "signups", 1),
        _row(start - timedelta(days=1), "signups", 2),
        _row(previous_from - timedelta(days=1), "signups", 50),
        _row(start, "active_users_7d", 9),
        _row(to, "active_users_7d", 4),
        _row(previous_to, "active_users_7d", 8),
        _row(start, "handovers", 1),
        _row(start, "handover_hours_p50", 10),
        _row(to, "handovers", 3),
        _row(to, "handover_hours_p50", 40),
        _row(previous_to, "reservations_cancelled", 4),
        _row(to, "reservations_cancelled", 1),
        _row(to, "items_listed", 2),
        _row(to, "items_listed", 2, "mode", "GIFT"),
        _row(to, "reservations_created", 5),
        _row(to, "handovers", 3, "type", "SWAP"),
        _row(start, "handovers", 1, "type", "GIFT"),
    )

    body = await _get(client, admin)
    kpis = _kpis(body)

    assert body["period"] == {
        "days": 7,
        "from": start.isoformat(),
        "to": to.isoformat(),
        "previous_from": previous_from.isoformat(),
        "previous_to": previous_to.isoformat(),
    }
    assert {k: (v["value"], v["previous"], v["delta_pct"]) for k, v in kpis.items()} == {
        "signups": (4, 2, 100.0),
        "active_users_7d": (4, 8, -50.0),
        "items_listed": (2, 0, None),
        "reservations_created": (5, 0, None),
        "handovers": (4, 0, None),
        "handover_hours_p50": (32.5, None, None),
        "reservations_cancelled": (1, 4, -75.0),
    }
    assert {code: kpi["better"] for code, kpi in kpis.items()} == {
        code: "down" if code in ("handover_hours_p50", "reservations_cancelled") else "up"
        for code in KPI_CODES[1:]
    }
    assert [point["value"] for point in kpis["signups"]["series"]] == [3, 0, 0, 0, 0, 0, 1]
    assert body["market"]["series"][-1] == {
        "day": to.isoformat(),
        "listed": 2,
        "reserved": 5,
        "handovers": 3,
    }
    assert body["market"]["by_mode"] == {
        "GIFT": {"listed": 2, "handovers": 1},
        "SWAP": {"listed": 0, "handovers": 3},
        "POINTS": {"listed": 0, "handovers": 0},
    }


async def test_adminAnalytics_activeUsersBasisChanged_deltaNull(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    admin = await _admin(client, db_session, "analytics.read.basis@example.com")
    to = _yesterday()
    previous_to = to - timedelta(days=7)
    await _seed(
        db_session,
        _events_basis(to),
        _row(to, "active_users_7d", 4),
        _row(previous_to, "active_users", 1, "basis", "actions"),
        _row(previous_to, "active_users_7d", 8),
        _row(to, "signups", 2),
        _row(previous_to, "signups", 1),
    )

    kpis = _kpis(await _get(client, admin))

    assert (kpis["active_users_7d"]["value"], kpis["active_users_7d"]["previous"]) == (4, 8)
    assert kpis["active_users_7d"]["delta_pct"] is None
    assert kpis["signups"]["delta_pct"] == 100.0


async def test_adminAnalytics_withoutEventsBasis_pageViewPartsNullAndSevenKpis(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    admin = await _admin(client, db_session, "analytics.read.actions@example.com")
    to = _yesterday()
    await _seed(
        db_session,
        _row(to, "active_users", 1, "basis", "actions"),
        _row(to, "active_users", 3),
        _events_basis(to - timedelta(days=8)),
        _row(to - timedelta(days=8), "landings", 4, "route", "/"),
    )

    body = await _get(client, admin)

    assert body["active_basis"] == "actions"
    assert [kpi["code"] for kpi in body["kpis"]] == KPI_CODES[1:]
    assert body["active"] is None
    assert body["funnel_visit"] is None
    assert body["visit_audience"] is None
    assert body["traffic"] is None
    assert body["search"] is None


async def test_adminAnalytics_sourcesFoldIntoOther_listsCappedInSql(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    admin = await _admin(client, db_session, "analytics.read.top@example.com")
    to = _yesterday()
    previous = to - timedelta(days=7)
    rows = [_events_basis(to)]
    rows += [_row(to, "landings", 20 + n, "source", f"site{n}.pl") for n in range(11)]
    rows += [_row(to, "landings", 2, "source", f"rare{n}.pl") for n in range(20)]
    rows += [_row(previous, "landings", 7, "source", "site10.pl")]
    rows += [
        _row(to, "landings", 2, "source", "tiny.pl"),
        _row(previous, "landings", 9, "source", "tiny.pl"),
    ]
    rows += [_row(to, "landings", 5 + n, "route", f"/r{n}") for n in range(12)]
    rows += [_row(to, "search_phrase", 3 + n, "phrase", f"fraza {n}") for n in range(25)]
    rows += [_row(to, "landings", 1 + n, "utm_campaign", f"k{n}") for n in range(11)]
    await _seed(db_session, *rows)

    body = await _get(client, admin)
    traffic = body["traffic"]

    sources = {entry["source"]: entry for entry in traffic["top_sources"]}
    assert [entry["visits"] for entry in traffic["top_sources"]] == [42, *range(30, 21, -1)]
    assert sources["inne"]["previous"] == 9
    assert sources["site10.pl"]["previous"] == 7
    assert len(traffic["top_routes"]) == 10
    assert traffic["top_routes"][0] == {"route": "/r11", "landings": 16, "previous": 0}
    assert len(traffic["campaigns"]) == 10
    assert len(body["search"]["top"]) == 20
    assert body["search"]["top"][0] == {"phrase": "fraza 24", "count": 27}


async def test_adminAnalytics_cohortsAndBackfill(
    client: AsyncClient, db_session: AsyncSession, analytics_on: None
) -> None:
    admin = await _admin(client, db_session, "analytics.read.cohorts@example.com")
    to = _yesterday()
    newest_week = to - timedelta(days=to.weekday())
    oldest_week = newest_week - timedelta(weeks=9)
    await db_session.execute(
        update(UserProfile).values(
            created_at=clock.local_to_utc(datetime.combine(to, datetime.min.time()))
            - timedelta(days=4)
        )
    )
    db_session.add_all(
        AnalyticsRollupDay(
            day=to - timedelta(days=n),
            computed_at=datetime(2026, 1, 3),
            version=rollup.ROLLUP_VERSION,
        )
        for n in range(2)
    )
    await _seed(
        db_session,
        _row(oldest_week, "funnel_activation", 6, "step", "signup"),
        _row(oldest_week, "funnel_activation", 2, "step", "first_handover"),
        _row(oldest_week - timedelta(weeks=1), "funnel_activation", 9, "step", "signup"),
    )

    body = await _get(client, admin, 90)

    cohorts = body["funnel_activation"]
    assert [cohort["week_start"] for cohort in cohorts] == [
        (oldest_week + timedelta(weeks=n)).isoformat() for n in range(10)
    ]
    assert cohorts[0]["steps"] == {
        "signup": 6,
        "first_item": 0,
        "first_listing": 0,
        "first_reservation": 0,
        "first_handover": 2,
    }
    assert [cohort["in_progress"] for cohort in cohorts] == [
        date.fromisoformat(cohort["week_start"]) + timedelta(days=36) > to for cohort in cohorts
    ]
    assert cohorts[0]["in_progress"] is False and cohorts[-1]["in_progress"] is True
    assert body["backfill"] == {"done_days": 2, "total_days": 5}
    assert body["computed_at"] == "2026-01-03T00:00:00"


async def test_adminAnalytics_fourStatements_timeoutIs503(
    client: AsyncClient,
    engine: AsyncEngine,
    db_session: AsyncSession,
    analytics_on: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    admin = await _admin(client, db_session, "analytics.read.budget@example.com")
    to = _yesterday()
    counts: list[int] = []
    for batch in (1, 3):
        await _seed(
            db_session,
            *(
                _row(to - timedelta(days=n), metric, n + 1, dimension, f"{uuid.uuid4().hex[:8]}")
                for n in range(batch)
                for metric, dimension in (
                    ("landings", "source"),
                    ("search_phrase", "phrase"),
                    ("items_listed", "mode"),
                )
            ),
            _events_basis(to - timedelta(days=batch)),
        )
        with count_queries(engine) as statements:
            await _get(client, admin, 30)
        counts.append(len(statements))

    async def cancelled(*args: Any, **kwargs: Any) -> Any:
        raise pg_error("57014", "SELECT")

    monkeypatch.setattr(reads, "_cohorts", cancelled)
    timed_out = await client.get(URL, params={"period": 30}, headers=admin)

    assert counts == [STATEMENTS, STATEMENTS]
    assert timed_out.status_code == 503
    assert timed_out.json()["message"] == (
        "Liczenie statystyk trwa zbyt długo. Spróbuj ponownie za chwilę."
    )
