"""Response shapes of `GET /api/public/search`: one page of results, each a
per-kind model (discriminated on `kind`) with the common `id`, `title`,
`subtitle` and `href` and its own typed `meta`."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.core.pagination import Page

from .infrastructure.groups_acl import ExchangeMode
from .infrastructure.inventory_acl import ItemCondition
from .infrastructure.scenes_acl import SceneAvatarResponse


class _Result(BaseModel):
    id: uuid.UUID
    title: str
    subtitle: str | None
    href: str


class ProductMeta(BaseModel):
    mode: ExchangeMode
    # The price of a POINTS offer, `None` for any other mode.
    points_price: int | None
    condition: ItemCondition
    thumb_url: str | None
    reserved: bool
    # The Term's or Event's start of the newest open reservation; `None` for
    # a personal pickup or an available item.
    reserved_until: datetime | None
    # Still pending swap proposals for the item, and whether the viewer made
    # one of them (false for a guest).
    pending_proposals: int
    proposed_by_me: bool


class ProductResult(_Result):
    kind: Literal["product"] = "product"
    meta: ProductMeta


class TermMeta(BaseModel):
    starts_at: datetime
    place: str | None
    in_my_groups: bool
    # The term's points-for-attendance level (0 = none): public, unlike any
    # balance, reputation or attendance state.
    attendance_points: int
    # The resolved scene's avatar (term → group → admin default), else `None`.
    scene_avatar: SceneAvatarResponse | None


class TermResult(_Result):
    kind: Literal["term"] = "term"
    meta: TermMeta


class EventMeta(BaseModel):
    starts_at: datetime
    place: str | None
    # The `w400.webp` of an APPROVED banner, else `None`.
    banner_thumb_url: str | None


class EventResult(_Result):
    kind: Literal["event"] = "event"
    meta: EventMeta


class GroupMeta(BaseModel):
    description: str | None
    # Set when `href` is the group's nearest upcoming term.
    next_starts_at: datetime | None
    in_my_groups: bool
    # The group's scene avatar (group → admin default), else `None`.
    scene_avatar: SceneAvatarResponse | None


class GroupResult(_Result):
    kind: Literal["group"] = "group"
    meta: GroupMeta


class OrganizationMeta(BaseModel):
    slug: str
    # The `w400.webp` of the newest APPROVED logo and cover, else `None`.
    logo_thumb_url: str | None
    cover_thumb_url: str | None


class OrganizationResult(_Result):
    kind: Literal["organization"] = "organization"
    meta: OrganizationMeta


SearchResult = Annotated[
    ProductResult | TermResult | EventResult | GroupResult | OrganizationResult,
    Field(discriminator="kind"),
]


class SearchPage(Page[SearchResult]):
    """One page of one mode, plus how many results the other mode has for
    the same `q` and scope, without filters."""

    other_mode_count: int
