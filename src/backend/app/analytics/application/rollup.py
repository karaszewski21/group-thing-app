"""The analytics rollup: daily facts in `analytics_daily` from the source
tables, one Warsaw day per transaction, plus the purge of raw events.

Days to do run from the first signup's Warsaw day to yesterday wherever the
`analytics_rollup_days` marker is missing or older than `ROLLUP_VERSION`,
oldest first and at most `MAX_DAYS_PER_RUN` a run. Every transaction (each
day, each purge batch) first takes `ANALYTICS_ROLLUP_LOCK` with
`pg_try_advisory_xact_lock` and ends the run when another instance holds it,
then bounds its statements by a 30 s `SET LOCAL statement_timeout`. A day
deletes its computed metrics, re-inserts them with a constant series of
`INSERT … SELECT` (non-zero rows only) and upserts its marker, so a re-run
gives identical rows and an interrupted day leaves nothing behind.

Active users are counted from events when the day has any
`analytics_events` row, otherwise from actions (an item added, a
reservation as taker or giver, an RSVP, an event sign-up, a message or a
want); the basis is stored as the `active_users × basis` row. Outside the
raw retention the action-based counts are recomputed only when the stored
basis is not `events`, so old traffic numbers survive a version bump; the
event metrics (traffic, searches, the visit funnel, organizer-scope views)
are computed only within it.

After the days, one more locked transaction recomputes the 10 weekly
activation cohorts an admin sees (`week_start ≥ monday(today − 1) − 9
weeks`) in one statement, so a fresh deploy fills them on its first run.

The purge of raw events older than `RAW_RETENTION_DAYS` runs last in its own
locked transactions whatever happened before it: a failed day or cohort
step is rolled back and re-raised only after the purge, and with
`roll_up=False` (`ANALYTICS_ENABLED` off) the run is the purge alone.

The `landings` breakdowns by source, campaign and route keep the day's
`TOP_BREAKDOWN_VALUES_PER_DAY` largest values (per scope id for organizer
scopes); the totals stay exact. Organizer-scope rows are written only for
terms, groups and events that exist; Organization ids are resolved at
ingest."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import (
    BigInteger,
    ColumnElement,
    Date,
    Insert,
    Select,
    String,
    and_,
    case,
    cast,
    delete,
    distinct,
    exists,
    func,
    insert,
    literal,
    select,
    text,
    type_coerce,
    union_all,
)
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.analytics.domain import privacy
from app.analytics.domain.metrics import (
    ACTIVATION_STEPS,
    AUTH_ROUTE,
    BASIS_ACTIONS,
    BASIS_EVENTS,
    CONTENT_ENTITY_TYPES,
    EVENT,
    GROUP,
    ORGANIZATION,
    ORGANIZER_TRAFFIC_SCOPES,
    TERM,
    TOP_BREAKDOWN_VALUES_PER_DAY,
    Source,
    codes,
)
from app.analytics.infrastructure import (
    events_acl,
    groups_acl,
    inventory_acl,
    messaging_acl,
    metric_select,
    users_acl,
    wants_acl,
)
from app.analytics.models import AnalyticsDaily, AnalyticsEvent, AnalyticsRollupDay
from app.core import clock

ROLLUP_VERSION = 3
ANALYTICS_ROLLUP_LOCK = 0x616E616C79746963  # "analytic"
RAW_RETENTION_DAYS = 60
MAX_DAYS_PER_RUN = 14
PURGE_BATCH_SIZE = 5000
MAX_PURGE_BATCHES = 20
COHORT_WEEKS = 10
ACTIVATION_WINDOW = timedelta(days=30)
STATEMENT_TIMEOUT = "30s"

_DOMAIN_ACLS = (users_acl, inventory_acl, groups_acl, events_acl, wants_acl)
_ACTION_ACLS = (inventory_acl, groups_acl, events_acl, wants_acl, messaging_acl)


@dataclass(frozen=True)
class RollupResult:
    days: int
    cohorts: int
    purged: int


async def run_rollup(db: AsyncSession, *, today: date, roll_up: bool = True) -> RollupResult:
    """With `roll_up`, rolls up the due days before `today` (a Warsaw date)
    and recomputes the activation cohorts; then always purges raw events
    from before the retention window. A lock held elsewhere skips the
    remaining work; a failure of the days or cohorts is re-raised after the
    purge."""
    days = cohorts = 0
    failure: Exception | None = None
    if roll_up:
        try:
            days, cohorts = await _roll_up(db, today)
        except Exception as exc:
            failure = exc
            await db.rollback()
    purged = await _purge(db, today)
    if failure is not None:
        raise failure
    return RollupResult(days=days, cohorts=cohorts, purged=purged)


async def _roll_up(db: AsyncSession, today: date) -> tuple[int, int]:
    """The due days, then the cohorts; returns how many days were rolled up
    and how many cohorts have signups, stopping when the lock is held
    elsewhere."""
    days = await _due_days(db, today)
    await db.commit()
    done = 0
    for day in days:
        if not await _roll_up_day(db, day, today):
            return done, 0
        done += 1
    return done, await _roll_up_cohorts(db, today) or 0


async def _due_days(db: AsyncSession, today: date) -> list[date]:
    first_signup = await db.scalar(users_acl.first_signup_select())
    if first_signup is None:
        return []
    start = clock.utc_to_local(first_signup).date()
    last = today - timedelta(days=1)
    if start > last:
        return []
    done = set(
        await db.scalars(
            select(AnalyticsRollupDay.day).where(
                AnalyticsRollupDay.day.between(start, last),
                AnalyticsRollupDay.version >= ROLLUP_VERSION,
            )
        )
    )
    due = (start + timedelta(days=n) for n in range((last - start).days + 1))
    return [day for day in due if day not in done][:MAX_DAYS_PER_RUN]


async def _locked(db: AsyncSession) -> bool:
    """Takes the rollup lock for the current transaction and bounds its
    statements; on refusal the transaction is ended."""
    granted = await db.scalar(
        select(func.pg_try_advisory_xact_lock(literal(ANALYTICS_ROLLUP_LOCK, BigInteger)))
    )
    if not granted:
        await db.rollback()
        return False
    await db.execute(text(f"SET LOCAL statement_timeout = '{STATEMENT_TIMEOUT}'"))
    return True


async def _roll_up_day(db: AsyncSession, day: date, today: date) -> bool:
    if not await _locked(db):
        return False
    start, end = clock.day_bounds_utc(day)
    has_events, stored_events_basis = (
        await db.execute(
            select(
                exists().where(
                    AnalyticsEvent.occurred_at >= start, AnalyticsEvent.occurred_at < end
                ),
                exists().where(
                    AnalyticsDaily.day == day,
                    AnalyticsDaily.metric == "active_users",
                    AnalyticsDaily.dimension == "basis",
                    AnalyticsDaily.dim_value == BASIS_EVENTS,
                ),
            )
        )
    ).one()
    in_raw_range = day >= today - timedelta(days=RAW_RETENTION_DAYS)
    if in_raw_range:
        basis: str | None = BASIS_EVENTS if has_events else BASIS_ACTIONS
    else:
        basis = None if stored_events_basis else BASIS_ACTIONS
    computed = codes(Source.DOMAIN)
    if in_raw_range:
        computed += codes(Source.EVENTS)
    if basis is not None:
        computed += codes(Source.ACTIVE)
    await db.execute(
        delete(AnalyticsDaily).where(AnalyticsDaily.day == day, AnalyticsDaily.metric.in_(computed))
    )
    now = clock.local_to_utc(clock.local_now())
    for acl in _DOMAIN_ACLS:
        await db.execute(_insert_rows(day, now, acl.daily_rows(start, end)))
    if in_raw_range:
        await db.execute(_insert_rows(day, now, _event_rows(start, end)))
    if basis is not None:
        await db.execute(_insert_rows(day, now, _active_users(day, basis)))
    await db.execute(
        pg_insert(AnalyticsRollupDay)
        .values(day=day, computed_at=now, version=ROLLUP_VERSION)
        .on_conflict_do_update(
            index_elements=[AnalyticsRollupDay.day],
            set_={"computed_at": now, "version": ROLLUP_VERSION},
        )
    )
    await db.commit()
    return True


def _insert_rows(day: date | None, now: datetime, selects: list[Select[Any]]) -> Insert:
    """Inserts the non-zero rows of `selects` for `day`, or, without one, for
    the selects' own trailing `day` column."""
    rows = union_all(*selects).subquery("rows")
    return insert(AnalyticsDaily).from_select(
        [
            "day",
            "scope_type",
            "scope_id",
            "metric",
            "dimension",
            "dim_value",
            "value",
            "created_at",
        ],
        select(
            rows.c.day if day is None else literal(day),
            rows.c.scope_type,
            rows.c.scope_id,
            rows.c.metric,
            rows.c.dimension,
            rows.c.dim_value,
            rows.c.value,
            literal(now),
        ).where(rows.c.value != 0),
        include_defaults=False,
    )


def _active_users(day: date, basis: str) -> list[Select[Any]]:
    """`active_users` (with its `basis` row), `active_users_7d`,
    `active_users_30d` and `returning_users_30d` (active on the day and in
    the 30 days before it): by `events`, the parties with a page view or a
    login; by `actions`, the parties' actions."""
    since_7d = clock.day_bounds_utc(day - timedelta(days=6))[0]
    since_30d = clock.day_bounds_utc(day - timedelta(days=29))[0]
    since_returning = clock.day_bounds_utc(day - timedelta(days=30))[0]
    start, end = clock.day_bounds_utc(day)
    if basis == BASIS_EVENTS:
        e = AnalyticsEvent
        acts = (
            select(e.party_id, e.occurred_at.label("at"))
            .where(
                e.name.in_(("page_view", "login")),
                e.party_id.is_not(None),
                e.occurred_at >= since_returning,
                e.occurred_at < end,
            )
            .subquery("acts")
        )
    else:
        acts = union_all(
            *(select_ for acl in _ACTION_ACLS for select_ in acl.action_rows(since_returning, end))
        ).subquery("acts")
    per_party = (
        select(
            func.bool_or(acts.c.at >= start).label("today"),
            func.bool_or(acts.c.at >= since_7d).label("week"),
            func.bool_or(acts.c.at >= since_30d).label("month"),
            func.bool_or(acts.c.at < start).label("before"),
        )
        .group_by(acts.c.party_id)
        .subquery("per_party")
    )
    counts = select(
        func.count().filter(per_party.c.today).label("dau"),
        func.count().filter(per_party.c.week).label("wau"),
        func.count().filter(per_party.c.month).label("mau"),
        func.count().filter(and_(per_party.c.today, per_party.c.before)).label("returning"),
    ).cte("active_counts")
    return [
        metric_select("active_users", counts.c.dau).select_from(counts),
        metric_select("active_users_7d", counts.c.wau).select_from(counts),
        metric_select("active_users_30d", counts.c.mau).select_from(counts),
        metric_select("returning_users_30d", counts.c.returning).select_from(counts),
        metric_select("active_users", literal(1), dimension="basis", dim_value=literal(basis)),
    ]


def _event_rows(start: datetime, end: datetime) -> list[Select[Any]]:
    """The day's traffic, searches and visit funnel from `analytics_events`
    in `[start, end)`, plus page views, visits and landing sources per term,
    group, event and Organization (a term's views also count for its group)."""
    return [
        *_traffic_rows(start, end),
        *_search_rows(start, end),
        *_visit_funnel_rows(start, end),
        *_scoped_traffic_rows(start, end),
    ]


def _traffic_rows(start: datetime, end: datetime) -> list[Select[Any]]:
    e = AnalyticsEvent
    views = and_(e.name == "page_view", e.occurred_at >= start, e.occurred_at < end)
    landed = and_(views, e.landing)
    source, campaign, route = _source(), _text(e.utm_campaign), _text(e.route)
    audience = case((e.party_id.is_(None), literal("guest")), else_=literal("member"))
    return [
        metric_select("page_views", func.count()).select_from(e).where(views),
        metric_select("visits", func.count(distinct(e.visit_id))).select_from(e).where(landed),
        metric_select(
            "visits", func.count(distinct(e.visit_id)), dimension="audience", dim_value=audience
        )
        .select_from(e)
        .where(landed)
        .group_by(audience),
        metric_select("landings", func.count()).select_from(e).where(landed),
        _top_values(
            metric_select("landings", func.count(), dimension="source", dim_value=source)
            .select_from(e)
            .where(landed)
            .group_by(source)
        ),
        _top_values(
            metric_select("landings", func.count(), dimension="utm_campaign", dim_value=campaign)
            .select_from(e)
            .where(landed, e.utm_campaign.is_not(None))
            .group_by(campaign)
        ),
        _top_values(
            metric_select("landings", func.count(), dimension="route", dim_value=route)
            .select_from(e)
            .where(landed, e.route.is_not(None))
            .group_by(route)
        ),
    ]


def _top_values(rows: Select[Any]) -> Select[Any]:
    """The `TOP_BREAKDOWN_VALUES_PER_DAY` largest of the daily rows `rows`
    per scope id, ties broken by `dim_value`."""
    r = rows.subquery("breakdown")
    ranked = select(
        *r.c,
        func.row_number()
        .over(partition_by=r.c.scope_id, order_by=(r.c.value.desc(), r.c.dim_value))
        .label("rank"),
    ).subquery("breakdown_ranked")
    return select(*(ranked.c[column.name] for column in r.c)).where(
        ranked.c.rank <= TOP_BREAKDOWN_VALUES_PER_DAY
    )


def _text(column: Any) -> ColumnElement[str]:
    return type_coerce(column, String)


def _source() -> ColumnElement[str]:
    """A landing's source, `bezposrednio` without a referrer or UTM."""
    return _text(func.coalesce(AnalyticsEvent.source, privacy.DIRECT_SOURCE))


def _search_rows(start: datetime, end: datetime) -> list[Select[Any]]:
    """`searches`, `searches_zero` and the day's top phrases of both, kept
    only under the `privacy` phrase rules."""
    e = AnalyticsEvent
    searched = and_(e.name == "search", e.occurred_at >= start, e.occurred_at < end)
    zero = cast(e.props["total"].astext, BigInteger) == 0
    phrase = privacy.folded_phrase(e.props["phrase"].astext)
    phrases = (
        select(
            phrase.label("phrase"),
            func.count().label("searches"),
            func.count(distinct(e.visit_id)).label("visits"),
            func.count().filter(zero).label("zero_searches"),
            func.count(distinct(e.visit_id)).filter(zero).label("zero_visits"),
        )
        .where(searched, privacy.phrase_allowed(phrase))
        .group_by(phrase)
        .cte("phrases")
    )
    rows = [
        metric_select("searches", func.count()).select_from(e).where(searched),
        metric_select("searches_zero", func.count()).select_from(e).where(searched, zero),
    ]
    for metric, searches, visits in (
        ("search_phrase", phrases.c.searches, phrases.c.visits),
        ("search_phrase_zero", phrases.c.zero_searches, phrases.c.zero_visits),
    ):
        ranked = (
            select(
                phrases.c.phrase,
                searches.label("searches"),
                func.row_number().over(order_by=(searches.desc(), phrases.c.phrase)).label("rank"),
            )
            .where(visits >= privacy.MIN_DISTINCT_FOR_PHRASE)
            .subquery(f"{metric}_ranked")
        )
        rows.append(
            metric_select(
                metric, ranked.c.searches, dimension="phrase", dim_value=ranked.c.phrase
            ).where(ranked.c.rank <= privacy.TOP_PHRASES_PER_DAY)
        )
    return rows


def _visit_funnel_rows(start: datetime, end: datetime) -> list[Select[Any]]:
    """`funnel_visit` steps of the visits that landed in `[start, end)`, each
    step counted independently from that visit's rows of the day."""
    e = AnalyticsEvent
    in_day = and_(e.occurred_at >= start, e.occurred_at < end)
    landed = select(e.visit_id).where(in_day, e.name == "page_view", e.landing)
    view = e.name == "page_view"
    visits = (
        select(
            func.bool_or(and_(view, e.entity_type.in_(CONTENT_ENTITY_TYPES))).label("content_view"),
            func.bool_or(and_(view, e.route == AUTH_ROUTE)).label("auth_view"),
            func.bool_or(e.name == "signup").label("signup"),
        )
        .where(in_day, e.visit_id.in_(landed))
        .group_by(e.visit_id)
        .cte("visit_steps")
    )
    steps: dict[str, ColumnElement[Any]] = {
        "landing": func.count(),
        "content_view": func.count().filter(visits.c.content_view),
        "auth_view": func.count().filter(visits.c.auth_view),
        "signup": func.count().filter(visits.c.signup),
    }
    return [
        metric_select("funnel_visit", count, dimension="step", dim_value=literal(step)).select_from(
            visits
        )
        for step, count in steps.items()
    ]


def _scoped_traffic_rows(start: datetime, end: datetime) -> list[Select[Any]]:
    """`page_views`, `visits` and `landings` (total and by `source`) per
    existing term, group and event and per Organization page, a term's views
    counted for its group as well."""
    e, t = AnalyticsEvent, groups_acl.terms.c
    views = and_(e.name == "page_view", e.occurred_at >= start, e.occurred_at < end)
    columns = (
        e.visit_id,
        e.landing,
        _source().label("source"),
    )
    entities = {TERM: groups_acl.terms, GROUP: groups_acl.groups, EVENT: events_acl.events}
    scoped = union_all(
        *(
            select(literal(scope).label("scope_type"), e.entity_id.label("scope_id"), *columns)
            .join_from(e, entity, entity.c.id == e.entity_id)
            .where(views, e.entity_type == scope)
            for scope, entity in entities.items()
        ),
        select(
            literal(ORGANIZATION).label("scope_type"), e.entity_id.label("scope_id"), *columns
        ).where(views, e.entity_type == ORGANIZATION),
        select(literal(GROUP).label("scope_type"), t.circle_group_id.label("scope_id"), *columns)
        .join_from(e, groups_acl.terms, t.id == e.entity_id)
        .where(views, e.entity_type == TERM),
    ).cte("scoped_views")
    s = scoped.c
    rows: list[Select[Any]] = []
    for scope in ORGANIZER_TRAFFIC_SCOPES:
        here = s.scope_type == scope
        rows += [
            metric_select("page_views", func.count(), scope_type=scope, scope_id=s.scope_id)
            .where(here)
            .group_by(s.scope_id),
            metric_select(
                "visits", func.count(distinct(s.visit_id)), scope_type=scope, scope_id=s.scope_id
            )
            .where(here)
            .group_by(s.scope_id),
            metric_select("landings", func.count(), scope_type=scope, scope_id=s.scope_id)
            .where(here, s.landing)
            .group_by(s.scope_id),
            _top_values(
                metric_select(
                    "landings",
                    func.count(),
                    dimension="source",
                    dim_value=s.source,
                    scope_type=scope,
                    scope_id=s.scope_id,
                )
                .where(here, s.landing)
                .group_by(s.scope_id, s.source)
            ),
        ]
    return rows


async def _roll_up_cohorts(db: AsyncSession, today: date) -> int | None:
    """Recomputes the `COHORT_WEEKS` activation cohorts up to yesterday's
    week in one locked transaction; returns how many have signups, or None
    when the lock is held elsewhere."""
    if not await _locked(db):
        return None
    yesterday = today - timedelta(days=1)
    first_week = yesterday - timedelta(days=yesterday.weekday(), weeks=COHORT_WEEKS - 1)
    await db.execute(
        delete(AnalyticsDaily).where(
            AnalyticsDaily.metric == "funnel_activation", AnalyticsDaily.day >= first_week
        )
    )
    now = clock.local_to_utc(clock.local_now())
    inserted = await db.execute(
        _insert_rows(
            None,
            now,
            _cohort_rows(clock.day_bounds_utc(first_week)[0], clock.day_bounds_utc(today)[0]),
        ).returning(AnalyticsDaily.dim_value)
    )
    cohorts = sum(1 for step in inserted.scalars() if step == "signup")
    await db.commit()
    return cohorts


def _cohort_rows(since: datetime, until: datetime) -> list[Select[Any]]:
    """`funnel_activation × step` per Warsaw signup week of the accounts
    created in `[since, until)`: each step reached within
    `ACTIVATION_WINDOW` of the person's own signup. `first_listing` also
    counts a giver of a reservation, since hand-overs delete listings."""
    p = users_acl.user_profiles.c
    signed_up_local = func.timezone(clock.warsaw_zone().key, func.timezone("UTC", p.created_at))
    people = (
        select(
            p.party_id,
            p.account_user_id.label("user_id"),
            p.created_at.label("since"),
            (p.created_at + ACTIVATION_WINDOW).label("until"),
            cast(func.date_trunc("week", signed_up_local), Date).label("week_start"),
        )
        .where(p.account_user_id.is_not(None), p.created_at >= since, p.created_at < until)
        .subquery("cohort_people")
    )
    q = people.c
    window = (q.since, q.until)
    reached: dict[str, ColumnElement[bool]] = {
        "first_item": inventory_acl.added_item_between(q.user_id, *window),
        "first_listing": groups_acl.listed_between(q.party_id, *window)
        | inventory_acl.reserved_between(q.user_id, *window, as_giver=True),
        "first_reservation": inventory_acl.reserved_between(q.user_id, *window, as_giver=False),
        "first_handover": inventory_acl.handed_over_between(q.user_id, *window),
    }
    counts = (
        select(
            q.week_start,
            func.count().label("signup"),
            *(func.count().filter(condition).label(step) for step, condition in reached.items()),
        )
        .group_by(q.week_start)
        .cte("cohorts")
    )
    return [
        metric_select(
            "funnel_activation", counts.c[step], dimension="step", dim_value=literal(step)
        )
        .add_columns(counts.c.week_start.label("day"))
        .select_from(counts)
        for step in ACTIVATION_STEPS
    ]


async def _purge(db: AsyncSession, today: date) -> int:
    """Deletes raw events from before the Warsaw day `today -
    RAW_RETENTION_DAYS` in locked batches, `SKIP LOCKED`; the daily facts
    stay."""
    cutoff = clock.day_bounds_utc(today - timedelta(days=RAW_RETENTION_DAYS))[0]
    purged = 0
    for _ in range(MAX_PURGE_BATCHES):
        if not await _locked(db):
            break
        batch = (
            select(AnalyticsEvent.id)
            .where(AnalyticsEvent.occurred_at < cutoff)
            .order_by(AnalyticsEvent.occurred_at)
            .limit(PURGE_BATCH_SIZE)
            .with_for_update(skip_locked=True)
        )
        deleted = len(
            (
                await db.execute(
                    delete(AnalyticsEvent)
                    .where(AnalyticsEvent.id.in_(batch.scalar_subquery()))
                    .returning(AnalyticsEvent.id)
                    .execution_options(synchronize_session=False)
                )
            ).all()
        )
        await db.commit()
        purged += deleted
        if deleted < PURGE_BATCH_SIZE:
            break
    return purged
