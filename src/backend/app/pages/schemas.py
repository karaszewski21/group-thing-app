"""Pydantic response models of the public owner pages: the per-layout
organization page, an organization's group terms page, the owner items
pages, the party profile and the owner meetings lists. Anonymous read
models with explicit allowlisted fields only. The groups and media types
they embed come through the pages ACLs. The caller's own plan
(`MyPlanResponse`) and the private Organization stats
(`OrganizationOwnerStatsResponse`) are login-only account reads."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from .infrastructure.analytics_acl import OrganizationTrafficResponse
from .infrastructure.groups_acl import (
    ExchangeMode,
    OwnerItemCountsResponse,
    OwnerSummaryResponse,
    ReservedByResponse,
)
from .infrastructure.media_acl import PublicCoverResponse, PublicMediaResponse
from .infrastructure.plans_acl import PlanCode
from .infrastructure.scenes_acl import SceneAvatarResponse


class OwnerItemCardResponse(BaseModel):
    item_id: uuid.UUID
    product_name: str
    condition: str
    mode: ExchangeMode
    # The price of a POINTS offer, `None` for any other mode.
    points_price: int | None
    is_featured: bool
    thumb_url: str | None
    # The listing preference's `created_at`, naive UTC like every audit timestamp.
    added_at: datetime
    reservation: ReservedByResponse | None
    # Still pending swap proposals for the item, and whether the viewer made
    # one of them (false when anonymous).
    pending_proposals: int
    proposed_by_me: bool


class OwnerNearestDateResponse(BaseModel):
    kind: Literal["TERM", "EVENT"]
    id: uuid.UUID
    name: str
    # Naive Warsaw wall clock (`Term.occurs_on` / `Event.starts_at`).
    starts_at: datetime
    location_name: str | None
    attendee_count: int
    path: str


class OrganizationStatsResponse(BaseModel):
    # PUBLIC, non-deleted groups the owner leads.
    group_count: int
    # The owner's PUBLIC listed items that are not reserved.
    item_count: int
    # Upcoming terms of those groups plus upcoming events the owner authored.
    meeting_count: int


class OrganizationItemStatsResponse(BaseModel):
    # Available (not reserved) PUBLIC listed items per mode.
    GIFT: int
    SWAP: int
    POINTS: int


class OrganizationNextTermResponse(BaseModel):
    id: uuid.UUID
    occurs_on: datetime
    attendee_count: int


class OrganizationGroupResponse(BaseModel):
    id: uuid.UUID
    name: str
    next_term: OrganizationNextTermResponse | None
    upcoming_term_count: int
    # The group's scene avatar (group → admin default), else `None`.
    scene_avatar: SceneAvatarResponse | None


class MeetingLinkResponse(BaseModel):
    kind: Literal["TERM", "EVENT"]
    # Naive Warsaw wall clock (`Term.occurs_on` / `Event.starts_at`).
    starts_at: datetime
    path: str


class ClassicLayoutResponse(BaseModel):
    layout: Literal["CLASSIC"] = "CLASSIC"
    stats: OrganizationStatsResponse
    upcoming_terms: list[OwnerNearestDateResponse]
    items: list[OwnerItemCardResponse]


class LinksLayoutResponse(BaseModel):
    layout: Literal["LINKS"] = "LINKS"
    stats: OrganizationStatsResponse


class ScheduleLayoutResponse(BaseModel):
    layout: Literal["SCHEDULE"] = "SCHEDULE"
    stats: OrganizationStatsResponse
    upcoming_terms: list[OwnerNearestDateResponse]
    # The owner's newest groups.
    groups: list[OrganizationGroupResponse]
    item_stats: OrganizationItemStatsResponse


class ExchangeLayoutResponse(BaseModel):
    layout: Literal["EXCHANGE"] = "EXCHANGE"
    stats: OrganizationStatsResponse
    items: list[OwnerItemCardResponse]
    term_links: list[MeetingLinkResponse]


class GroupTermResponse(BaseModel):
    id: uuid.UUID
    # Naive Warsaw wall clock (`Term.occurs_on`).
    occurs_on: datetime
    description: str | None
    location_name: str | None
    attendee_count: int
    path: str


class OrganizationGroupCardResponse(OrganizationGroupResponse):
    """One card of the group list: the shared group tile plus the group's
    description."""

    description: str | None


class OrganizationGroupsResponse(BaseModel):
    """The group list behind `/<org-slug>/groups` and `/<party-id>/groups`:
    every PUBLIC group the owner leads, newest first, at most
    `ORGANIZATION_GROUPS_LIMIT`. On a party URL `owner` is the person's
    Organization when they own an active one (its slug set), else the person."""

    owner: OwnerSummaryResponse
    groups: list[OrganizationGroupCardResponse]


class OrganizationGroupTermsResponse(BaseModel):
    """The group page behind `/<org-slug>/group/<group-id>/terms` and
    `/<party-id>/group/<group-id>/terms`: the group tile, the group's
    description (kept off the tile, which the layouts share) and its upcoming
    terms, earliest first, at most `GROUP_TERMS_LIMIT`. `owner` as in
    `OrganizationGroupsResponse`; term paths start with its slug, else the
    party id."""

    owner: OwnerSummaryResponse
    group: OrganizationGroupResponse
    description: str | None
    terms: list[GroupTermResponse]


OrganizationLayoutResponse = Annotated[
    ClassicLayoutResponse | LinksLayoutResponse | ScheduleLayoutResponse | ExchangeLayoutResponse,
    Field(discriminator="layout"),
]


class OwnerItemsPageResponse(BaseModel):
    owner: OwnerSummaryResponse
    nearest: OwnerNearestDateResponse | None
    # Over every listed item, ignoring the `mode` filter.
    counts: OwnerItemCountsResponse
    items: list[OwnerItemCardResponse]
    total: int
    page: int
    size: int


class OwnerMeetingResponse(OwnerNearestDateResponse):
    """One tile of the meetings page, drawn like the search tiles: a term's
    scene avatar (term → group → admin default) and attendance points, an
    event's APPROVED banner thumbnail."""

    scene_avatar: SceneAvatarResponse | None
    attendance_points: int
    banner_thumb_url: str | None


class OwnerMeetingsResponse(BaseModel):
    """The owner meetings page (`/<org-slug>/meetings`, `/<party-id>/meetings`):
    the owner's upcoming public terms and events, earliest first, at most
    `OWNER_MEETINGS_LIMIT`. On a party URL `owner` is the person's Organization
    when they own an active one (its slug set), else the person."""

    owner: OwnerSummaryResponse
    meetings: list[OwnerMeetingResponse]


class OrganizationLinkResponse(BaseModel):
    name: str
    slug: str


class PartyProfileResponse(BaseModel):
    """The public profile of a person (`/<party-id>`): always the person
    (`owner` with their own name and no slug); an Organization they own is a
    separate page, linked through `organization`."""

    owner: OwnerSummaryResponse
    organization: OrganizationLinkResponse | None
    bio: str | None
    # The approved images only; never a pending or rejected one.
    logo: PublicMediaResponse | None
    avatar: PublicMediaResponse | None
    cover: PublicCoverResponse | None
    gallery: list[PublicMediaResponse]
    # The effective layout key and the theme the person chose.
    page_layout: str
    palette_preset: str | None
    primary_color: str | None
    accent_color: str | None
    nearest: OwnerNearestDateResponse | None
    counts: OwnerItemCountsResponse
    # The newest listed items, at most `PROFILE_RECENT_ITEMS`.
    recent_items: list[OwnerItemCardResponse]
    # The viewer is this person (the "Załóż stronę organizatora" invite).
    is_me: bool


class PlanQuotaResponse(BaseModel):
    """One number per capped feature: live led groups, featured items, own
    scenes."""

    groups: int
    featured: int
    scenes: int


class PlanUpgradeResponse(BaseModel):
    """The plan founding an Organization would give."""

    plan: PlanCode
    name: str
    limits: PlanQuotaResponse


class MyPlanResponse(BaseModel):
    plan: PlanCode
    name: str
    limits: PlanQuotaResponse
    # The cap predicates' counts, so a lowered limit may be exceeded.
    usage: PlanQuotaResponse
    # `None` on ORGANIZATION_BASIC.
    upgrade: PlanUpgradeResponse | None


class StatPairResponse(BaseModel):
    all_time: int
    last_30_days: int


class OrganizationOwnerStatsResponse(BaseModel):
    """The owner's past meetings: false `has_past_meetings` = nothing yet.
    `traffic` is the Organization page's last 90 days to yesterday, null
    while analytics is off or tracking has not begun."""

    has_past_meetings: bool
    attendees: StatPairResponse
    returning: StatPairResponse
    items_given: StatPairResponse
    items_swapped: StatPairResponse
    traffic: OrganizationTrafficResponse | None
