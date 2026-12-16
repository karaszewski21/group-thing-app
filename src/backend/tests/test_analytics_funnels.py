"""The rollup's funnels, traffic and organizer scopes: the weekly activation
cohorts (each step within 30 days of the person's own signup, a giver
through a reservation counting as a first listing, all 10 displayed cohorts
recomputed on every run, so a fresh deploy fills them at once), the visit
funnel with independent steps per visit, and an event day's traffic with
term views counting for the term and its group and active users counted
from events."""

from __future__ import annotations

import uuid
from datetime import date, datetime, time, timedelta
from decimal import Decimal

import pytest
from httpx import AsyncClient
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.analytics.application import rollup
from app.analytics.domain.metrics import METRICS
from app.analytics.models import AnalyticsDaily, AnalyticsEvent
from app.groups.models import Term, TermAttendance
from app.inventory.models import ReservationType
from tests.test_analytics_rollup import (
    _account,
    _at,
    _hand_over,
    _items_on,
    _reservation,
    _rows,
    _site,
    _today,
)
from tests.test_organizer_page import _circle


def _monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


async def _cohort(db: AsyncSession, week_start: date) -> dict[str, Decimal]:
    rows = await _rows(db, week_start)
    return {
        dim_value: value
        for (_, _, metric, _, dim_value), value in rows.items()
        if metric == "funnel_activation"
    }


def _view(
    visit_id: uuid.UUID,
    at: datetime,
    route: str,
    *,
    landing: bool = False,
    entity: tuple[str, uuid.UUID] | None = None,
    party_id: uuid.UUID | None = None,
    source: str | None = None,
    utm_campaign: str | None = None,
) -> AnalyticsEvent:
    return AnalyticsEvent(
        name="page_view",
        occurred_at=at,
        visit_id=visit_id,
        party_id=party_id,
        route=route,
        entity_type=None if entity is None else entity[0],
        entity_id=None if entity is None else entity[1],
        landing=landing,
        source=source,
        utm_campaign=utm_campaign,
    )


def _event(
    name: str, visit_id: uuid.UUID | None, at: datetime, party_id: uuid.UUID
) -> AnalyticsEvent:
    return AnalyticsEvent(
        name=name, occurred_at=at, visit_id=visit_id, party_id=party_id, props={"method": "EMAIL"}
    )


async def test_runRollup_activationCohort_stepsWithin30DaysAndGiverCountsAsFirstListing(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    signed = _today() - timedelta(days=50)
    giver_token, _, giver = await _account(
        client, db_session, "funnel.giver@example.com", _at(signed, 10)
    )
    _, _, taker = await _account(client, db_session, "funnel.taker@example.com", _at(signed, 10))
    late_token, _, _ = await _account(
        client, db_session, "funnel.late@example.com", _at(signed, 10)
    )
    (item_id,), account_id = await _items_on(
        client, db_session, giver_token, _at(signed + timedelta(days=29), 9), ("Lampa", "GIFT")
    )
    await db_session.execute(
        text("DELETE FROM item_listing_preferences WHERE item_id = :item"), {"item": item_id}
    )
    gift = await _reservation(
        db_session,
        item_id,
        ReservationType.GIFT,
        taker,
        giver,
        _at(signed + timedelta(days=29), 12),
    )
    await _hand_over(db_session, account_id, item_id, [gift], _at(signed + timedelta(days=29), 15))
    await _items_on(
        client, db_session, late_token, _at(signed + timedelta(days=31), 9), ("Stół", "GIFT")
    )
    await db_session.commit()

    result = await rollup.run_rollup(db_session, today=_today())

    assert result.cohorts == 1
    assert await _cohort(db_session, _monday(signed)) == {
        "signup": 3,
        "first_item": 1,
        "first_listing": 1,
        "first_reservation": 1,
        "first_handover": 2,
    }


async def test_runRollup_inProgressCohort_recomputedOnEveryRun(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    signed = _today() - timedelta(days=1)
    token, _, _ = await _account(client, db_session, "funnel.fresh@example.com", _at(signed, 10))
    await db_session.commit()
    await rollup.run_rollup(db_session, today=_today())
    assert await _cohort(db_session, _monday(signed)) == {"signup": 1}

    await _items_on(client, db_session, token, _at(signed, 12), ("Kask", "GIFT"))
    await db_session.commit()
    result = await rollup.run_rollup(db_session, today=_today())

    assert (result.days, result.cohorts) == (0, 1)
    assert await _cohort(db_session, _monday(signed)) == {
        "signup": 1,
        "first_item": 1,
        "first_listing": 1,
    }


async def test_runRollup_freshDatabaseWithSignupsNineWeeksAgo_fillsOldestCohortOnFirstRun(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    yesterday = _today() - timedelta(days=1)
    oldest_week = _monday(yesterday) - timedelta(weeks=rollup.COHORT_WEEKS - 1)
    signed = oldest_week + timedelta(days=1)
    token, _, _ = await _account(client, db_session, "funnel.h1@example.com", _at(signed, 10))
    await _items_on(client, db_session, token, _at(signed + timedelta(days=2)), ("Sanki", "GIFT"))
    await db_session.commit()

    result = await rollup.run_rollup(db_session, today=_today())

    assert result.days == rollup.MAX_DAYS_PER_RUN
    assert result.cohorts == 1
    assert await _cohort(db_session, oldest_week) == {
        "signup": 1,
        "first_item": 1,
        "first_listing": 1,
    }


async def test_runRollup_visitFunnel_signupInSameVisitCountsWithIndependentSteps(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    day = _today() - timedelta(days=2)
    _, party, _ = await _account(client, db_session, "funnel.visit@example.com", _at(day, 8))
    browsing, direct, earlier = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    db_session.add_all(
        [
            _view(browsing, _at(day, 10), "/", landing=True),
            _view(browsing, _at(day, 10, 1), "/[slug]/product/[id]", entity=("item", uuid.uuid4())),
            _view(browsing, _at(day, 10, 2), "/login"),
            _event("signup", browsing, _at(day, 10, 5), party),
            _view(direct, _at(day, 11), "/search", landing=True),
            _event("signup", direct, _at(day, 11, 2), party),
            _view(earlier, _at(day - timedelta(days=1), 23), "/", landing=True),
            _event("signup", earlier, _at(day, 9), party),
        ]
    )
    await db_session.commit()

    await rollup.run_rollup(db_session, today=day + timedelta(days=1))

    rows = await _rows(db_session, day)
    funnel = {key[4]: value for key, value in rows.items() if key[2] == "funnel_visit"}
    assert funnel == {"landing": 2, "content_view": 1, "auth_view": 1, "signup": 2}
    assert rows[_site("visits")] == 2


async def test_runRollup_visitAudience_byLandingLoginSummingToVisits(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """A visit is `member` when its landing page view carried a login, else
    `guest`, even if the guest signs in later in the same visit."""
    day = _today() - timedelta(days=2)
    _, party, _ = await _account(client, db_session, "funnel.audience@example.com", _at(day, 8))
    guest, converted, member = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    db_session.add_all(
        [
            _view(guest, _at(day, 10), "/", landing=True),
            _view(guest, _at(day, 10, 1), "/search"),
            _view(converted, _at(day, 11), "/", landing=True),
            _view(converted, _at(day, 11, 5), "/search", party_id=party),
            _view(member, _at(day, 12), "/", landing=True, party_id=party),
        ]
    )
    await db_session.commit()

    await rollup.run_rollup(db_session, today=day + timedelta(days=1))

    rows = await _rows(db_session, day)
    audience = {key[4]: value for key, value in rows.items() if key[2:4] == ("visits", "audience")}
    assert audience == {"guest": 2, "member": 1}
    assert rows[_site("visits")] == 3


async def test_runRollup_eventDay_trafficTermViewsForTermAndGroupAndEventBasis(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    day = _today() - timedelta(days=2)
    token, organizer, organizer_user = await _account(
        client, db_session, "funnel.traffic@example.com", _at(day, 8), role="ORGANIZER"
    )
    _, taker, taker_user = await _account(
        client, db_session, "funnel.traffic.taker@example.com", _at(day, 8)
    )
    group_id = await _circle(client, token, "Krąg ruchu")
    term = Term(circle_group_id=group_id, occurs_on=datetime.combine(day, time(18)))
    db_session.add(term)
    await db_session.flush()
    db_session.add(TermAttendance(term_id=term.id, party_id=taker, created_at=_at(day, 9)))
    (item_id,), account_id = await _items_on(
        client, db_session, token, _at(day, 9), ("Plecak", "GIFT")
    )
    gift = await _reservation(
        db_session, item_id, ReservationType.GIFT, taker_user, organizer_user, _at(day, 11)
    )
    gift.term_id = term.id
    await _hand_over(db_session, account_id, item_id, [gift], _at(day, 19))
    organization_id = uuid.uuid4()
    first, second, third = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    term_route = "/[slug]/group/[id]/term/[id]"
    db_session.add_all(
        [
            _view(
                first,
                _at(day, 10),
                term_route,
                landing=True,
                entity=("term", term.id),
                party_id=taker,
                source="facebook.com",
            ),
            _view(first, _at(day, 10, 5), term_route, entity=("term", term.id), party_id=taker),
            _view(second, _at(day, 12), term_route, entity=("term", term.id)),
            _view(
                third,
                _at(day, 13),
                "/[slug]",
                landing=True,
                entity=("organization", organization_id),
                utm_campaign="grudzien",
            ),
            _event("login", uuid.uuid4(), _at(day, 14), organizer),
        ]
    )
    await db_session.commit()

    await rollup.run_rollup(db_session, today=day + timedelta(days=1))

    rows = await _rows(db_session, day)
    term_key, group_key, org_key = str(term.id), str(group_id), str(organization_id)
    assert {key: value for key, value in rows.items() if key[0] != "site"} == {
        ("term", term_key, "page_views", "", ""): 3,
        ("term", term_key, "visits", "", ""): 2,
        ("term", term_key, "landings", "", ""): 1,
        ("term", term_key, "landings", "source", "facebook.com"): 1,
        ("term", term_key, "rsvps", "", ""): 1,
        ("term", term_key, "reservations_created", "", ""): 1,
        ("term", term_key, "handovers", "", ""): 1,
        ("group", group_key, "page_views", "", ""): 3,
        ("group", group_key, "visits", "", ""): 2,
        ("group", group_key, "landings", "", ""): 1,
        ("group", group_key, "landings", "source", "facebook.com"): 1,
        ("group", group_key, "rsvps", "", ""): 1,
        ("group", group_key, "reservations_created", "", ""): 1,
        ("group", group_key, "handovers", "", ""): 1,
        ("organization", org_key, "page_views", "", ""): 1,
        ("organization", org_key, "visits", "", ""): 1,
        ("organization", org_key, "landings", "", ""): 1,
        ("organization", org_key, "landings", "source", "bezposrednio"): 1,
    }
    site = {key: value for key, value in rows.items() if key[0] == "site"}
    assert {
        key: site.get(key)
        for key in (
            _site("page_views"),
            _site("visits"),
            _site("landings"),
            _site("landings", "source", "facebook.com"),
            _site("landings", "source", "bezposrednio"),
            _site("landings", "utm_campaign", "grudzien"),
            _site("landings", "route", term_route),
            _site("landings", "route", "/[slug]"),
            _site("active_users"),
            _site("active_users", "basis", "events"),
            _site("active_users", "basis", "actions"),
        )
    } == {
        _site("page_views"): 4,
        _site("visits"): 2,
        _site("landings"): 2,
        _site("landings", "source", "facebook.com"): 1,
        _site("landings", "source", "bezposrednio"): 1,
        _site("landings", "utm_campaign", "grudzien"): 1,
        _site("landings", "route", term_route): 1,
        _site("landings", "route", "/[slug]"): 1,
        _site("active_users"): 2,
        _site("active_users", "basis", "events"): 1,
        _site("active_users", "basis", "actions"): None,
    }
    produced = set(await db_session.scalars(select(AnalyticsDaily.metric).distinct()))
    assert produced <= set(METRICS)
    for scope, _, metric, dimension, _ in rows:
        assert scope in METRICS[metric].scopes, (metric, scope)
        assert dimension == "" or dimension in METRICS[metric].dimensions, (metric, dimension)


async def test_runRollup_pageViewsOfMissingEntities_scopeRowsOnlyForExistingOnes(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    day = _today() - timedelta(days=2)
    token, _, _ = await _account(
        client, db_session, "funnel.entities@example.com", _at(day, 8), role="ORGANIZER"
    )
    group_id = await _circle(client, token, "Krąg istniejący")
    db_session.add_all(
        [
            _view(uuid.uuid4(), _at(day, 10), "/[slug]/group/[id]", entity=("group", group_id)),
            *(
                _view(uuid.uuid4(), _at(day, 11), "/x", entity=(kind, uuid.uuid4()))
                for kind in ("group", "term", "event")
            ),
        ]
    )
    await db_session.commit()

    await rollup.run_rollup(db_session, today=day + timedelta(days=1))

    rows = await _rows(db_session, day)
    assert {key for key in rows if key[0] != "site"} == {
        ("group", str(group_id), "page_views", "", ""),
        ("group", str(group_id), "visits", "", ""),
    }
    assert rows[_site("page_views")] == 4


async def test_runRollup_landingBreakdowns_keepTopValuesPerDayAndExactTotals(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(rollup, "TOP_BREAKDOWN_VALUES_PER_DAY", 2)
    day = _today() - timedelta(days=2)
    token, _, _ = await _account(
        client, db_session, "funnel.breakdowns@example.com", _at(day, 8), role="ORGANIZER"
    )
    group_id = await _circle(client, token, "Krąg źródeł")
    sources = ["a.pl"] * 3 + ["b.pl"] * 2 + ["c.pl"]
    db_session.add_all(
        _view(
            uuid.uuid4(),
            _at(day, 10),
            f"/r{n % 3}",
            landing=True,
            entity=("group", group_id),
            source=source,
            utm_campaign=f"k{n % 3}",
        )
        for n, source in enumerate(sources)
    )
    await db_session.commit()

    await rollup.run_rollup(db_session, today=day + timedelta(days=1))

    rows = await _rows(db_session, day)
    for scope in ("site", "group"):
        assert {
            (value, count)
            for (scope_type, _, metric, dimension, value), count in rows.items()
            if (scope_type, metric, dimension) == (scope, "landings", "source")
        } == {("a.pl", 3), ("b.pl", 2)}
    assert rows[_site("landings")] == 6
    assert rows[("group", str(group_id), "landings", "", "")] == 6
    assert len([key for key in rows if key[3] == "route"]) == 2
    assert len([key for key in rows if key[3] == "utm_campaign"]) == 2
