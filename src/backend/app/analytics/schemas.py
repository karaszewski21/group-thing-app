"""Request and response bodies of the analytics routes."""

from __future__ import annotations

import unicodedata
import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StrictBool, model_validator

EntityType = Literal["item", "term", "group", "event", "organization", "party"]

ROUTE_PATTERN = r"^/[a-z0-9\[\]/_-]*$"
SLUG_PATTERN = r"^[a-z0-9-]{1,64}$"


def _no_control_characters(value: str) -> str:
    if any(unicodedata.category(char) == "Cc" for char in value):
        raise ValueError("must not contain control characters")
    return value


UtmValue = Annotated[str, Field(max_length=80), AfterValidator(_no_control_characters)]


class PageViewRequest(BaseModel):
    """The `POST /api/visits` body. An Organization is named by its slug
    (with no `entity_id`), every other entity by its id; `referrer` and the
    UTM fields are read only on a landing."""

    model_config = ConfigDict(extra="forbid")

    name: Literal["page_view"]
    visit_id: uuid.UUID
    route: Annotated[str, Field(max_length=120, pattern=ROUTE_PATTERN)]
    entity_type: EntityType | None = None
    entity_id: uuid.UUID | None = None
    entity_slug: Annotated[str, Field(pattern=SLUG_PATTERN)] | None = None
    landing: StrictBool = False
    referrer: Annotated[str, Field(max_length=500)] | None = None
    utm_source: UtmValue | None = None
    utm_medium: UtmValue | None = None
    utm_campaign: UtmValue | None = None

    @model_validator(mode="after")
    def _entity_named_once(self) -> PageViewRequest:
        if self.entity_type is None:
            named = self.entity_id is None and self.entity_slug is None
        elif self.entity_type == "organization":
            named = self.entity_id is None and self.entity_slug is not None
        else:
            named = self.entity_id is not None and self.entity_slug is None
        if not named:
            raise ValueError(
                "an organization is named by entity_slug, any other entity by entity_id"
            )
        return self


Basis = Literal["actions", "events"]
KpiCode = Literal[
    "visits",
    "signups",
    "active_users_7d",
    "items_listed",
    "reservations_created",
    "handovers",
    "handover_hours_p50",
    "reservations_cancelled",
]


class PeriodRangeResponse(BaseModel):
    days: int
    from_: date = Field(serialization_alias="from")
    to: date
    previous_from: date
    previous_to: date


class BackfillResponse(BaseModel):
    done_days: int
    total_days: int


class SeriesPointResponse(BaseModel):
    """`value` is an integer for a counter; for the hand-over median a float
    with one decimal, or null on a day without hand-overs."""

    day: date
    value: int | float | None


class KpiResponse(BaseModel):
    """`delta_pct` (one decimal) is null when `previous` is 0 or null, and
    for `active_users_7d` when the two compared days have different bases."""

    code: KpiCode
    value: int | float | None
    previous: int | float | None
    delta_pct: float | None
    better: Literal["up", "down"]
    series: list[SeriesPointResponse]


class ActiveUsersResponse(BaseModel):
    dau: int
    wau: int
    mau: int
    returning: int


class ActivationStepsResponse(BaseModel):
    signup: int
    first_item: int
    first_listing: int
    first_reservation: int
    first_handover: int


class ActivationCohortResponse(BaseModel):
    week_start: date
    in_progress: bool
    steps: ActivationStepsResponse


class VisitStepsResponse(BaseModel):
    landing: int
    content_view: int
    auth_view: int
    signup: int


class VisitFunnelResponse(BaseModel):
    current: VisitStepsResponse
    previous: VisitStepsResponse


class VisitAudienceSplitResponse(BaseModel):
    guest: int
    member: int


class VisitAudienceResponse(BaseModel):
    """Visits by whether the landing page view carried a login, in the
    period and in the one before it."""

    current: VisitAudienceSplitResponse
    previous: VisitAudienceSplitResponse


class MarketDayResponse(BaseModel):
    day: date
    listed: int
    reserved: int
    handovers: int


class ModeTotalsResponse(BaseModel):
    listed: int
    handovers: int


class ByModeResponse(BaseModel):
    GIFT: ModeTotalsResponse
    SWAP: ModeTotalsResponse
    POINTS: ModeTotalsResponse


class MarketResponse(BaseModel):
    series: list[MarketDayResponse]
    by_mode: ByModeResponse


class RouteLandingsResponse(BaseModel):
    route: str
    landings: int
    previous: int


class SourceVisitsResponse(BaseModel):
    source: str
    visits: int
    previous: int


class CampaignVisitsResponse(BaseModel):
    campaign: str
    visits: int


class TrafficResponse(BaseModel):
    top_routes: list[RouteLandingsResponse]
    top_sources: list[SourceVisitsResponse]
    campaigns: list[CampaignVisitsResponse]


class PhraseCountResponse(BaseModel):
    phrase: str
    count: int


class SearchStatsResponse(BaseModel):
    total: int
    zero: int
    top: list[PhraseCountResponse]
    top_zero: list[PhraseCountResponse]


class AdminAnalyticsResponse(BaseModel):
    """`GET /api/admin/analytics`. With analytics off only `enabled` is set,
    every other key is null. `funnel_visit`, `visit_audience`, `traffic`, `search` and `active`
    are null while no day of the period has basis `events`; `computed_at`
    (naive UTC) is null before the first rollup."""

    enabled: bool
    period: PeriodRangeResponse | None = None
    computed_at: datetime | None = None
    backfill: BackfillResponse | None = None
    active_basis: Basis | None = None
    kpis: list[KpiResponse] | None = None
    active: ActiveUsersResponse | None = None
    funnel_activation: list[ActivationCohortResponse] | None = None
    funnel_visit: VisitFunnelResponse | None = None
    visit_audience: VisitAudienceResponse | None = None
    market: MarketResponse | None = None
    traffic: TrafficResponse | None = None
    search: SearchStatsResponse | None = None


class StatsGroupResponse(BaseModel):
    id: uuid.UUID
    name: str


class GroupStatsTermResponse(BaseModel):
    """One past meeting. `views`/`visits` are null for a meeting dated
    before tracking began; `attended` is the live present count while the
    attendance list is open and the frozen one after the close."""

    term_id: uuid.UUID
    occurs_on: datetime
    views: int | None
    visits: int | None
    rsvps: int
    attended: int
    attendance_closed: bool
    reserved: int
    handovers: int


class GroupStatsLast90DaysResponse(BaseModel):
    """`views`/`visits` are null until tracking began."""

    views: int | None
    visits: int | None
    rsvps: int
    attended: int
    returning_attendees: int
    handovers: int


class GroupStatsAllTimeResponse(BaseModel):
    views: int | None
    rsvps: int
    attended: int
    handovers: int


class GroupSourceVisitsResponse(BaseModel):
    source: str
    visits: int


class OrganizationTrafficResponse(BaseModel):
    """The Organization page's last 90 days to yesterday; `sources_90d` as
    in `GroupStatsResponse.sources_90d`."""

    page_views_90d: int
    visits_90d: int
    sources_90d: list[GroupSourceVisitsResponse]


class GroupStatsResponse(BaseModel):
    """`GET /api/groups/{group_id}/stats`. With analytics off only `enabled`
    is set, every other key is null; `computed_at` (naive UTC) is null before
    the first rollup and `sources_90d` until tracking began. No key names a
    person."""

    enabled: bool
    group: StatsGroupResponse | None = None
    computed_at: datetime | None = None
    terms: list[GroupStatsTermResponse] | None = None
    last_90_days: GroupStatsLast90DaysResponse | None = None
    all_time: GroupStatsAllTimeResponse | None = None
    sources_90d: list[GroupSourceVisitsResponse] | None = None
