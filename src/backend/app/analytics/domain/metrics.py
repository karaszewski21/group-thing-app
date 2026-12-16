"""The metric registry: every code the rollup writes to `analytics_daily`,
with its dimensions, the scopes it is written for, how a period aggregates it
and where it comes from. A dimensioned metric also has its undimensioned
total row (`dimension=''`), except `active_users`, whose only dimensioned row
is the day's `basis`, the phrases and the funnel steps; organizer scopes get
only the total rows (plus `landings × source`)."""

from __future__ import annotations

import enum
from dataclasses import dataclass


class Source(enum.StrEnum):
    DOMAIN = "domain"
    """From the domain tables, for every day since the first signup."""
    ACTIVE = "active"
    """Active users: from events or, without them, from actions (`basis`)."""
    EVENTS = "events"
    """From `analytics_events`, only while the raw rows are kept."""
    COHORT = "cohort"
    """Weekly activation cohorts, keyed by the Monday, not by a computed day."""


class Aggregation(enum.StrEnum):
    SUM = "sum"
    LAST = "last"
    """The value of the period's last day."""
    WEIGHTED_MEAN = "weighted_mean"
    """Daily values weighted by the day's `handovers`."""


class Better(enum.StrEnum):
    UP = "up"
    DOWN = "down"


SITE = "site"
TERM = "term"
GROUP = "group"
EVENT = "event"
ORGANIZATION = "organization"


@dataclass(frozen=True)
class Metric:
    code: str
    source: Source
    aggregation: Aggregation = Aggregation.SUM
    dimensions: frozenset[str] = frozenset()
    scopes: frozenset[str] = frozenset({SITE})


@dataclass(frozen=True)
class Kpi:
    code: str
    better: Better = Better.UP


_ORGANIZER_TRAFFIC = frozenset({SITE, TERM, GROUP, EVENT, ORGANIZATION})

METRICS: dict[str, Metric] = {
    metric.code: metric
    for metric in (
        Metric("signups", Source.DOMAIN, dimensions=frozenset({"method"})),
        Metric("email_verified", Source.DOMAIN),
        Metric("items_added", Source.DOMAIN),
        Metric("items_listed", Source.DOMAIN, dimensions=frozenset({"mode"})),
        Metric(
            "reservations_created",
            Source.DOMAIN,
            dimensions=frozenset({"type"}),
            scopes=frozenset({SITE, TERM, GROUP}),
        ),
        Metric("swap_proposals", Source.DOMAIN),
        Metric(
            "handovers",
            Source.DOMAIN,
            dimensions=frozenset({"type"}),
            scopes=frozenset({SITE, TERM, GROUP, EVENT}),
        ),
        Metric("reservations_cancelled", Source.DOMAIN),
        Metric("handover_hours_p50", Source.DOMAIN, aggregation=Aggregation.WEIGHTED_MEAN),
        Metric("rsvps", Source.DOMAIN, scopes=frozenset({SITE, TERM, GROUP})),
        Metric("attended", Source.DOMAIN, scopes=frozenset({GROUP})),
        Metric("event_signups", Source.DOMAIN, scopes=frozenset({SITE, EVENT})),
        Metric("wants_created", Source.DOMAIN),
        Metric(
            "active_users",
            Source.ACTIVE,
            aggregation=Aggregation.LAST,
            dimensions=frozenset({"basis"}),
        ),
        Metric("active_users_7d", Source.ACTIVE, aggregation=Aggregation.LAST),
        Metric("active_users_30d", Source.ACTIVE, aggregation=Aggregation.LAST),
        Metric("returning_users_30d", Source.ACTIVE, aggregation=Aggregation.LAST),
        Metric("page_views", Source.EVENTS, scopes=_ORGANIZER_TRAFFIC),
        Metric(
            "visits",
            Source.EVENTS,
            dimensions=frozenset({"audience"}),
            scopes=_ORGANIZER_TRAFFIC,
        ),
        Metric(
            "landings",
            Source.EVENTS,
            dimensions=frozenset({"source", "utm_campaign", "route"}),
            scopes=_ORGANIZER_TRAFFIC,
        ),
        Metric("searches", Source.EVENTS),
        Metric("searches_zero", Source.EVENTS),
        Metric("search_phrase", Source.EVENTS, dimensions=frozenset({"phrase"})),
        Metric("search_phrase_zero", Source.EVENTS, dimensions=frozenset({"phrase"})),
        Metric("funnel_visit", Source.EVENTS, dimensions=frozenset({"step"})),
        Metric("funnel_activation", Source.COHORT, dimensions=frozenset({"step"})),
    )
}

KPIS: tuple[Kpi, ...] = (
    Kpi("visits"),
    Kpi("signups"),
    Kpi("active_users_7d"),
    Kpi("items_listed"),
    Kpi("reservations_created"),
    Kpi("handovers"),
    Kpi("handover_hours_p50", Better.DOWN),
    Kpi("reservations_cancelled", Better.DOWN),
)

LISTING_MODES = ("GIFT", "SWAP", "POINTS")
ACTIVATION_STEPS = ("signup", "first_item", "first_listing", "first_reservation", "first_handover")
VISIT_STEPS = ("landing", "content_view", "auth_view", "signup")
VISIT_AUDIENCES = ("guest", "member")
"""A visit's `audience`: whether its landing page view was sent with a login."""
CONTENT_ENTITY_TYPES = ("item", "term", "event", "group")
"""Page views that count as the visit funnel's `content_view`."""
AUTH_ROUTE = "/login"
ORGANIZER_TRAFFIC_SCOPES = (TERM, GROUP, EVENT, ORGANIZATION)
"""Entity types whose page views also count for their own scope."""
TOP_BREAKDOWN_VALUES_PER_DAY = 50
"""The `landings` values by source, campaign or route kept a day (per scope)."""
BASIS_ACTIONS = "actions"
BASIS_EVENTS = "events"


def codes(source: Source) -> tuple[str, ...]:
    return tuple(code for code, metric in METRICS.items() if metric.source is source)
