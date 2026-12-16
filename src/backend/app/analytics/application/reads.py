"""Reads of the analytics aggregates.

`admin_overview` is the admin dashboard in 4 statements: the `SET LOCAL`
time limit, the site rows of the period and the one before it (daily
series for the KPI, market and active-user codes; dimension rows summed per
value and half, sources folded into `inne` and the lists cut there), the 10
activation cohorts, and the rollup state. `group_stats` is one group for its
organizer in 5: the time limit, the group with the caller's leadership, the
last 10 past meetings, their term rows with the group's 90-day rows, and the
group's all-time sums with the tracking start, the rollup time and the
returning attendees. `organization_traffic` is one Organization page's
last 90 days in 1 statement, run inside the caller's time limit. A missing
row is 0: the rollup writes only non-zero values."""

from __future__ import annotations

import uuid
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any, cast

from sqlalchemy import Date, and_, case, func, null, or_, select, true, tuple_
from sqlalchemy import cast as sql_cast
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.analytics.domain import privacy
from app.analytics.domain.metrics import (
    ACTIVATION_STEPS,
    BASIS_EVENTS,
    GROUP,
    KPIS,
    LISTING_MODES,
    METRICS,
    ORGANIZATION,
    SITE,
    TERM,
    VISIT_AUDIENCES,
    VISIT_STEPS,
    Aggregation,
)
from app.analytics.infrastructure import groups_acl, users_acl
from app.analytics.models import AnalyticsDaily, AnalyticsRollupDay
from app.analytics.schemas import (
    ActivationCohortResponse,
    ActivationStepsResponse,
    ActiveUsersResponse,
    AdminAnalyticsResponse,
    BackfillResponse,
    ByModeResponse,
    CampaignVisitsResponse,
    GroupSourceVisitsResponse,
    GroupStatsAllTimeResponse,
    GroupStatsLast90DaysResponse,
    GroupStatsResponse,
    GroupStatsTermResponse,
    KpiResponse,
    MarketDayResponse,
    MarketResponse,
    ModeTotalsResponse,
    OrganizationTrafficResponse,
    PeriodRangeResponse,
    PhraseCountResponse,
    RouteLandingsResponse,
    SearchStatsResponse,
    SeriesPointResponse,
    SourceVisitsResponse,
    StatsGroupResponse,
    TrafficResponse,
    VisitAudienceResponse,
    VisitAudienceSplitResponse,
    VisitFunnelResponse,
    VisitStepsResponse,
)
from app.core import clock
from app.core.errors import AccessDeniedException, EntityNotFoundException
from app.core.stats_timeout import stats_time_limit

from .rollup import COHORT_WEEKS, ROLLUP_VERSION

PERIODS = (7, 30, 90)
PERIOD_MESSAGE = "Okres musi wynosić 7, 30 albo 90 dni."
TOP_LIST_SIZE = 10
TOP_PHRASES = 20
IN_PROGRESS_DAYS = 36
"""A cohort week is complete once its last signup's 30 days have passed."""

_ACTIVE_CODES = ("active_users", "active_users_7d", "active_users_30d", "returning_users_30d")
_DAILY_CODES = (
    *(kpi.code for kpi in KPIS),
    *_ACTIVE_CODES,
    "searches",
    "searches_zero",
)
_DIMENSIONS = (
    ("landings", "source"),
    ("landings", "utm_campaign"),
    ("landings", "route"),
    ("search_phrase", "phrase"),
    ("search_phrase_zero", "phrase"),
    ("funnel_visit", "step"),
    ("visits", "audience"),
    ("items_listed", "mode"),
    ("handovers", "type"),
)
_PHRASE_METRICS = ("search_phrase", "search_phrase_zero")
_ONE_DECIMAL = Decimal("0.1")

GROUP_NOT_FOUND_MESSAGE = "Nie znaleziono grupy."
NOT_GROUP_LEADER_MESSAGE = "Statystyki widzi tylko prowadzący grupę."
GROUP_STATS_TERMS = 10
GROUP_STATS_DAYS = 90
GROUP_SOURCES = 6
_TERM_CODES = ("page_views", "visits", "rsvps", "reservations_created", "handovers")
_GROUP_CODES = ("page_views", "visits", "rsvps", "attended", "handovers")
_ALL_TIME_CODES = ("page_views", "rsvps", "attended", "handovers")
_ORGANIZATION_CODES = ("page_views", "visits")


class GroupStatsNotFound(EntityNotFoundException):
    """404 with the Polish text for a missing or soft-deleted group."""

    def __init__(self, group_id: uuid.UUID) -> None:
        super().__init__("Group", group_id)
        self.args = (GROUP_NOT_FOUND_MESSAGE,)


class NotGroupLeader(AccessDeniedException):
    public_message = NOT_GROUP_LEADER_MESSAGE


@dataclass(frozen=True)
class _Period:
    days: int
    start: date
    end: date
    previous_start: date
    previous_end: date

    @classmethod
    def ending_before(cls, today: date, days: int) -> _Period:
        end = today - timedelta(days=1)
        start = end - timedelta(days=days - 1)
        previous_end = start - timedelta(days=1)
        return cls(days, start, end, previous_end - timedelta(days=days - 1), previous_end)

    def current_days(self) -> list[date]:
        return [self.start + timedelta(days=n) for n in range(self.days)]

    def previous_days(self) -> list[date]:
        return [self.previous_start + timedelta(days=n) for n in range(self.days)]


@dataclass
class _SiteRows:
    daily: dict[str, dict[date, Decimal]]
    basis: dict[date, str]
    current: dict[tuple[str, str], list[tuple[str, int, int]]]
    """Per (metric, dimension): `(dim_value, current, previous)`, largest first."""


def disabled_overview() -> AdminAnalyticsResponse:
    return AdminAnalyticsResponse(enabled=False)


async def admin_overview(db: AsyncSession, *, period: int, today: date) -> AdminAnalyticsResponse:
    """The site analytics for the `period` days ending the day before the
    Warsaw date `today`, against the same number of days before them."""
    if period not in PERIODS:
        raise ValueError(PERIOD_MESSAGE)
    span = _Period.ending_before(today, period)
    async with stats_time_limit(db):
        rows = await _site_rows(db, span)
        cohorts = await _cohorts(db, span.end)
        state = (await db.execute(_state_select(span.end))).one()
    first_signup, computed_at, done_days = state
    tracked = any(rows.basis.get(day) == BASIS_EVENTS for day in span.current_days())
    return AdminAnalyticsResponse(
        enabled=True,
        period=PeriodRangeResponse(
            days=span.days,
            from_=span.start,
            to=span.end,
            previous_from=span.previous_start,
            previous_to=span.previous_end,
        ),
        computed_at=computed_at,
        backfill=_backfill(first_signup, done_days, span.end),
        active_basis=cast(Any, rows.basis.get(span.end)),
        kpis=[
            _kpi(kpi.code, kpi.better.value, rows, span)
            for kpi in KPIS
            if tracked or kpi.code != "visits"
        ],
        active=_active(rows, span.end) if tracked else None,
        funnel_activation=cohorts,
        funnel_visit=_funnel_visit(rows) if tracked else None,
        visit_audience=_visit_audience(rows) if tracked else None,
        market=_market(rows, span),
        traffic=_traffic(rows) if tracked else None,
        search=_search(rows, span) if tracked else None,
    )


async def _site_rows(db: AsyncSession, span: _Period) -> _SiteRows:
    d = AnalyticsDaily
    in_span = and_(d.scope_type == SITE, d.day.between(span.previous_start, span.end))
    daily = select(
        d.day,
        d.metric,
        d.dimension,
        d.dim_value,
        d.value,
        null().label("previous"),
    ).where(
        in_span,
        or_(
            and_(d.dimension == "", d.metric.in_(_DAILY_CODES)),
            and_(d.metric == "active_users", d.dimension == "basis"),
        ),
    )
    per_value = (
        select(
            d.metric,
            d.dimension,
            d.dim_value,
            func.coalesce(func.sum(d.value).filter(d.day >= span.start), 0).label("current"),
            func.coalesce(func.sum(d.value).filter(d.day < span.start), 0).label("previous"),
        )
        .where(in_span, tuple_(d.metric, d.dimension).in_(_DIMENSIONS))
        .group_by(d.metric, d.dimension, d.dim_value)
        .subquery("per_value")
    )
    v = per_value.c
    shown = case(
        (v.dimension == "source", privacy.shown_source(v.dim_value, v.current)),
        else_=v.dim_value,
    )
    folded = (
        select(
            v.metric,
            v.dimension,
            shown.label("dim_value"),
            func.sum(v.current).label("current"),
            func.sum(v.previous).label("previous"),
        )
        .group_by(v.metric, v.dimension, shown)
        .subquery("folded")
    )
    f = folded.c
    ranked = select(
        f.metric,
        f.dimension,
        f.dim_value,
        f.current,
        f.previous,
        func.row_number()
        .over(
            partition_by=(f.metric, f.dimension),
            order_by=(f.current.desc(), f.previous.desc(), f.dim_value),
        )
        .label("rank"),
    ).subquery("ranked")
    r = ranked.c
    cut = case((r.metric.in_(_PHRASE_METRICS), TOP_PHRASES), else_=TOP_LIST_SIZE)
    capped = or_(r.metric.in_(_PHRASE_METRICS), r.metric == "landings")
    aggregated = select(
        sql_cast(null(), Date).label("day"),
        r.metric,
        r.dimension,
        r.dim_value,
        r.current,
        r.previous,
    ).where(or_(~capped, and_(r.current > 0, r.rank <= cut)))
    result = await db.execute(daily.union_all(aggregated))
    rows = _SiteRows(daily=defaultdict(dict), basis={}, current=defaultdict(list))
    ordered: list[tuple[Any, ...]] = []
    for day, metric, dimension, dim_value, value, previous in result:
        if day is None:
            ordered.append((metric, dimension, dim_value, int(value), int(previous)))
        elif dimension == "basis":
            rows.basis[day] = dim_value
        else:
            rows.daily[metric][day] = value
    for metric, dimension, dim_value, current, previous in sorted(
        ordered, key=lambda row: (-row[3], -row[4], row[2])
    ):
        rows.current[(metric, dimension)].append((dim_value, current, previous))
    return rows


async def _cohorts(db: AsyncSession, end: date) -> list[ActivationCohortResponse]:
    """The `COHORT_WEEKS` signup weeks up to the one holding `end`, oldest
    first; a week without signups is all zeros."""
    newest = end - timedelta(days=end.weekday())
    weeks = [newest - timedelta(weeks=n) for n in range(COHORT_WEEKS - 1, -1, -1)]
    d = AnalyticsDaily
    result = await db.execute(
        select(d.day, d.dim_value, d.value).where(
            d.scope_type == SITE,
            d.metric == "funnel_activation",
            d.dimension == "step",
            d.day.between(weeks[0], end),
        )
    )
    steps: dict[date, dict[str, int]] = defaultdict(dict)
    for week, step, value in result:
        steps[week][step] = int(value)
    return [
        ActivationCohortResponse(
            week_start=week,
            in_progress=week + timedelta(days=IN_PROGRESS_DAYS) > end,
            steps=ActivationStepsResponse(
                **{step: steps[week].get(step, 0) for step in ACTIVATION_STEPS}
            ),
        )
        for week in weeks
    ]


def _state_select(end: date) -> Any:
    """The first signup (naive UTC), the last rollup time and the number of
    days up to `end` computed by the current rollup version."""
    r = AnalyticsRollupDay
    return select(
        users_acl.first_signup_select().scalar_subquery(),
        func.max(r.computed_at),
        func.count().filter(r.version >= ROLLUP_VERSION, r.day <= end),
    ).select_from(r)


def _backfill(first_signup: datetime | None, done_days: int, end: date) -> BackfillResponse:
    if first_signup is None:
        return BackfillResponse(done_days=0, total_days=0)
    total = max((end - clock.utc_to_local(first_signup).date()).days + 1, 0)
    return BackfillResponse(done_days=min(done_days, total), total_days=total)


def _one_decimal(value: Decimal) -> float:
    return float(value.quantize(_ONE_DECIMAL, rounding=ROUND_HALF_UP))


def _count(values: dict[date, Decimal], days: Iterable[date]) -> int:
    return int(sum((values.get(day, Decimal(0)) for day in days), Decimal(0)))


def _weighted_hours(rows: _SiteRows, days: Iterable[date]) -> float | None:
    """The daily medians weighted by the day's hand-overs; a day with
    hand-overs and no median row had a median of 0."""
    hours, handovers = rows.daily["handover_hours_p50"], rows.daily["handovers"]
    weighted = weight = Decimal(0)
    for day in days:
        count = handovers.get(day, Decimal(0))
        weighted += hours.get(day, Decimal(0)) * count
        weight += count
    return _one_decimal(weighted / weight) if weight else None


def _delta_pct(value: int | float | None, previous: int | float | None) -> float | None:
    if value is None or not previous:
        return None
    return _one_decimal(
        (Decimal(str(value)) - Decimal(str(previous))) * 100 / Decimal(str(previous))
    )


def _kpi(code: str, better: str, rows: _SiteRows, span: _Period) -> KpiResponse:
    aggregation = METRICS[code].aggregation
    values = rows.daily[code]
    value: int | float | None
    previous: int | float | None
    series: list[SeriesPointResponse]
    if aggregation is Aggregation.WEIGHTED_MEAN:
        value = _weighted_hours(rows, span.current_days())
        previous = _weighted_hours(rows, span.previous_days())
        series = [
            SeriesPointResponse(day=day, value=_weighted_hours(rows, (day,)))
            for day in span.current_days()
        ]
    else:
        if aggregation is Aggregation.LAST:
            value, previous = _count(values, (span.end,)), _count(values, (span.previous_end,))
        else:
            value = _count(values, span.current_days())
            previous = _count(values, span.previous_days())
        series = [
            SeriesPointResponse(day=day, value=_count(values, (day,)))
            for day in span.current_days()
        ]
    comparable = code != "active_users_7d" or (
        rows.basis.get(span.end) == rows.basis.get(span.previous_end)
    )
    return KpiResponse(
        code=cast(Any, code),
        value=value,
        previous=previous,
        delta_pct=_delta_pct(value, previous) if comparable else None,
        better=cast(Any, better),
        series=series,
    )


def _active(rows: _SiteRows, end: date) -> ActiveUsersResponse:
    dau, wau, mau, returning = (_count(rows.daily[code], (end,)) for code in _ACTIVE_CODES)
    return ActiveUsersResponse(dau=dau, wau=wau, mau=mau, returning=returning)


def _per_value(rows: _SiteRows, metric: str, dimension: str) -> dict[str, tuple[int, int]]:
    return {
        value: (current, previous)
        for value, current, previous in rows.current.get((metric, dimension), [])
    }


def _funnel_visit(rows: _SiteRows) -> VisitFunnelResponse:
    steps = _per_value(rows, "funnel_visit", "step")
    return VisitFunnelResponse(
        current=VisitStepsResponse(**{s: steps.get(s, (0, 0))[0] for s in VISIT_STEPS}),
        previous=VisitStepsResponse(**{s: steps.get(s, (0, 0))[1] for s in VISIT_STEPS}),
    )


def _visit_audience(rows: _SiteRows) -> VisitAudienceResponse:
    split = _per_value(rows, "visits", "audience")
    return VisitAudienceResponse(
        current=VisitAudienceSplitResponse(**{a: split.get(a, (0, 0))[0] for a in VISIT_AUDIENCES}),
        previous=VisitAudienceSplitResponse(
            **{a: split.get(a, (0, 0))[1] for a in VISIT_AUDIENCES}
        ),
    )


def _market(rows: _SiteRows, span: _Period) -> MarketResponse:
    listed, reserved, handovers = (
        rows.daily[code] for code in ("items_listed", "reservations_created", "handovers")
    )
    by_listing = _per_value(rows, "items_listed", "mode")
    by_handover = _per_value(rows, "handovers", "type")
    return MarketResponse(
        series=[
            MarketDayResponse(
                day=day,
                listed=_count(listed, (day,)),
                reserved=_count(reserved, (day,)),
                handovers=_count(handovers, (day,)),
            )
            for day in span.current_days()
        ],
        by_mode=ByModeResponse(
            **{
                mode: ModeTotalsResponse(
                    listed=by_listing.get(mode, (0, 0))[0],
                    handovers=by_handover.get(mode, (0, 0))[0],
                )
                for mode in LISTING_MODES
            }
        ),
    )


def _traffic(rows: _SiteRows) -> TrafficResponse:
    def top(dimension: str) -> list[tuple[str, int, int]]:
        return rows.current.get(("landings", dimension), [])

    return TrafficResponse(
        top_routes=[
            RouteLandingsResponse(route=route, landings=current, previous=previous)
            for route, current, previous in top("route")
        ],
        top_sources=[
            SourceVisitsResponse(source=source, visits=current, previous=previous)
            for source, current, previous in top("source")
        ],
        campaigns=[
            CampaignVisitsResponse(campaign=campaign, visits=current)
            for campaign, current, _ in top("utm_campaign")
        ],
    )


def _search(rows: _SiteRows, span: _Period) -> SearchStatsResponse:
    def phrases(metric: str) -> list[PhraseCountResponse]:
        return [
            PhraseCountResponse(phrase=phrase, count=current)
            for phrase, current, _ in rows.current.get((metric, "phrase"), [])
        ]

    days = span.current_days()
    return SearchStatsResponse(
        total=_count(rows.daily["searches"], days),
        zero=_count(rows.daily["searches_zero"], days),
        top=phrases("search_phrase"),
        top_zero=phrases("search_phrase_zero"),
    )


def disabled_group_stats() -> GroupStatsResponse:
    return GroupStatsResponse(enabled=False)


async def group_stats(
    db: AsyncSession, *, group_id: uuid.UUID, username: str, now: datetime
) -> GroupStatsResponse:
    """The stats of `group_id` for its active organizer `username`; the
    90 days end the day before the Warsaw wall clock `now`. 404 for a missing
    or soft-deleted group, then 403 for anyone but its organizer."""
    today = now.date()
    start = today - timedelta(days=GROUP_STATS_DAYS)
    async with stats_time_limit(db):
        group = (
            await db.execute(
                groups_acl.group_with_leadership(group_id, users_acl.party_id_by_username(username))
            )
        ).one_or_none()
        if group is None:
            raise GroupStatsNotFound(group_id)
        if not group.is_leader:
            raise NotGroupLeader()
        terms = (await db.execute(groups_acl.past_terms(group_id, now, GROUP_STATS_TERMS))).all()
        rows = await _group_rows(db, group_id, [term.id for term in terms], start, today)
        totals = (
            await db.execute(
                _group_totals_select(
                    group_id, clock.day_bounds_utc(start)[0], clock.day_bounds_utc(today)[0]
                )
            )
        ).one()
    tracked_from: date | None = totals.tracked_from
    tracked = tracked_from is not None and tracked_from < today
    group_rows = rows.get((GROUP, group_id), {})

    def group_count(metric: str) -> int:
        return group_rows.get((metric, ""), 0)

    return GroupStatsResponse(
        enabled=True,
        group=StatsGroupResponse(id=group.id, name=group.name),
        computed_at=totals.computed_at,
        terms=[_term_stats(term, rows.get((TERM, term.id), {}), tracked_from) for term in terms],
        last_90_days=GroupStatsLast90DaysResponse(
            views=group_count("page_views") if tracked else None,
            visits=group_count("visits") if tracked else None,
            rsvps=group_count("rsvps"),
            attended=group_count("attended"),
            returning_attendees=int(totals.returning_attendees),
            handovers=group_count("handovers"),
        ),
        all_time=GroupStatsAllTimeResponse(
            views=int(totals.page_views) if tracked else None,
            rsvps=int(totals.rsvps),
            attended=int(totals.attended),
            handovers=int(totals.handovers),
        ),
        sources_90d=_group_sources(group_rows) if tracked else None,
    )


async def _group_rows(
    db: AsyncSession, group_id: uuid.UUID, term_ids: list[uuid.UUID], start: date, today: date
) -> dict[tuple[str, uuid.UUID], dict[tuple[str, str], int]]:
    """Per scope: `(metric, dim_value) → sum`. The terms' rows over all
    days; the group's undimensioned and `landings × source` rows over
    `[start, today)`."""
    d = AnalyticsDaily
    result = await db.execute(
        select(d.scope_type, d.scope_id, d.metric, d.dim_value, func.sum(d.value))
        .where(
            or_(
                and_(
                    d.scope_type == TERM,
                    d.scope_id.in_(term_ids),
                    d.dimension == "",
                    d.metric.in_(_TERM_CODES),
                ),
                and_(
                    d.scope_type == GROUP,
                    d.scope_id == group_id,
                    d.day >= start,
                    d.day < today,
                    or_(
                        and_(d.dimension == "", d.metric.in_(_GROUP_CODES)),
                        and_(d.metric == "landings", d.dimension == "source"),
                    ),
                ),
            )
        )
        .group_by(d.scope_type, d.scope_id, d.metric, d.dim_value)
    )
    rows: dict[tuple[str, uuid.UUID], dict[tuple[str, str], int]] = defaultdict(dict)
    for scope_type, scope_id, metric, dim_value, value in result:
        rows[(scope_type, scope_id)][(metric, dim_value)] = int(value)
    return rows


def _tracked_from() -> Any:
    """The first day with basis `events`: page views are counted from it."""
    site = aliased(AnalyticsDaily)
    return select(func.min(site.day).label("tracked_from")).where(
        site.scope_type == SITE,
        site.metric == "active_users",
        site.dimension == "basis",
        site.dim_value == BASIS_EVENTS,
    )


def _group_totals_select(group_id: uuid.UUID, since: datetime, until: datetime) -> Any:
    """The group's all-time sums, the first day with basis `events`, the
    last rollup time and the returning attendees of `[since, until)`."""
    d = AnalyticsDaily
    tracked_from = _tracked_from().scalar_subquery()
    computed_at = select(func.max(AnalyticsRollupDay.computed_at)).scalar_subquery()
    return select(
        *(
            func.coalesce(func.sum(d.value).filter(d.metric == code), 0).label(code)
            for code in _ALL_TIME_CODES
        ),
        tracked_from.label("tracked_from"),
        computed_at.label("computed_at"),
        groups_acl.returning_attendees(group_id, since, until).label("returning_attendees"),
    ).where(
        d.scope_type == GROUP,
        d.scope_id == group_id,
        d.dimension == "",
        d.metric.in_(_ALL_TIME_CODES),
    )


def _term_stats(
    term: Any, rows: dict[tuple[str, str], int], tracked_from: date | None
) -> GroupStatsTermResponse:
    tracked = tracked_from is not None and term.occurs_on.date() >= tracked_from
    return GroupStatsTermResponse(
        term_id=term.id,
        occurs_on=term.occurs_on,
        views=rows.get(("page_views", ""), 0) if tracked else None,
        visits=rows.get(("visits", ""), 0) if tracked else None,
        rsvps=rows.get(("rsvps", ""), 0),
        attended=int(term.attended),
        attendance_closed=term.attendance_closed,
        reserved=rows.get(("reservations_created", ""), 0),
        handovers=rows.get(("handovers", ""), 0),
    )


def _group_sources(rows: dict[tuple[str, str], int]) -> list[GroupSourceVisitsResponse]:
    """The `landings × source` sums, those under `MIN_VISITS_FOR_SOURCE`
    folded into `inne`, largest first; beyond `GROUP_SOURCES` entries the
    largest `GROUP_SOURCES - 1` named sources stay and the rest join `inne`,
    so the sum is kept."""
    folded: dict[str, int] = defaultdict(int)
    for (metric, source), visits in rows.items():
        if metric == "landings" and source:
            shown = privacy.OTHER_SOURCE if visits < privacy.MIN_VISITS_FOR_SOURCE else source
            folded[shown] += visits
    if len(folded) > GROUP_SOURCES:
        other = folded.pop(privacy.OTHER_SOURCE, 0)
        named = sorted(folded.items(), key=lambda item: (-item[1], item[0]))
        folded = defaultdict(int, named[: GROUP_SOURCES - 1])
        folded[privacy.OTHER_SOURCE] = other + sum(
            visits for _, visits in named[GROUP_SOURCES - 1 :]
        )
    ranked = sorted(folded.items(), key=lambda item: (-item[1], item[0]))
    return [GroupSourceVisitsResponse(source=source, visits=visits) for source, visits in ranked]


async def organization_traffic(
    db: AsyncSession, *, organization_id: uuid.UUID, today: date
) -> OrganizationTrafficResponse | None:
    """The Organization page's views, visits and `landings × source` over the
    `GROUP_STATS_DAYS` days ending the day before the Warsaw date `today`;
    `None` before tracking began. The tracking start is joined to the
    summed rows, so a page without rows still answers in this statement."""
    start = today - timedelta(days=GROUP_STATS_DAYS)
    d = AnalyticsDaily
    sums = (
        select(d.metric, d.dim_value, func.sum(d.value).label("value"))
        .where(
            d.scope_type == ORGANIZATION,
            d.scope_id == organization_id,
            d.day >= start,
            d.day < today,
            or_(
                and_(d.dimension == "", d.metric.in_(_ORGANIZATION_CODES)),
                and_(d.metric == "landings", d.dimension == "source"),
            ),
        )
        .group_by(d.metric, d.dim_value)
        .subquery("sums")
    )
    tracking = _tracked_from().subquery("tracking")
    result = (
        await db.execute(
            select(
                tracking.c.tracked_from, sums.c.metric, sums.c.dim_value, sums.c.value
            ).select_from(tracking.outerjoin(sums, true()))
        )
    ).all()
    tracked_from: date | None = result[0].tracked_from
    if tracked_from is None or tracked_from >= today:
        return None
    rows = {
        (metric, dim_value): int(value)
        for _, metric, dim_value, value in result
        if metric is not None
    }
    return OrganizationTrafficResponse(
        page_views_90d=rows.get(("page_views", ""), 0),
        visits_90d=rows.get(("visits", ""), 0),
        sources_90d=_group_sources(rows),
    )
