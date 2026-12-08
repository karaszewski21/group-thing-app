"""The owner pages: the public owner items pages behind `/<org-slug>/items`
and `/<party-id>/items` (one owner's listed items, newest first, with their
reserved badges, the per-mode counts and the owner's nearest public date),
the person profile behind `/<party-id>` and the owner meetings lists behind
`/<org-slug>/meetings` and `/<party-id>/meetings`. The upcoming-dates list
(`list_owner_dates`) and the recent items also feed the organization page
layouts.

Organization URLs list only the owner's own dates (terms of circles it leads,
events it authored). A party URL answers with the Organization-first owner
(`party_owner_summary`): the Organization's name and slug when the person owns
an active one, so the client redirects to its page, and then also only own
dates; a person without one keeps the dates they attend too. The person
profile always shows the person.

Each read is a fixed number of statements, independent of the number of
items or dates. The listed items are inventory's listed-items select (through
`inventory_acl`) joined with groups' pending swap proposals; groups SQL, the
upcoming-events reads and the reserver names come through `groups_acl`;
organizations, users, media, product thumbnails and places through the other
pages ACLs."""

from __future__ import annotations

import uuid
from typing import Any, cast

from sqlalchemy import Select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import clock
from app.core.auth_deps import Principal
from app.core.errors import EntityNotFoundException
from app.core.pagination import PageParams
from app.storage.service import ObjectStorage

from ..domain.links import event_path, term_path
from ..domain.owner_dates import merge_upcoming_dates
from ..domain.page_content import OWNER_MEETINGS_LIMIT, PROFILE_RECENT_ITEMS
from ..infrastructure import (
    groups_acl,
    inventory_acl,
    locations_acl,
    media_acl,
    organizations_acl,
    product_acl,
    scenes_acl,
    users_acl,
)
from ..infrastructure.groups_acl import (
    ExchangeMode,
    OwnerItemCountsResponse,
    OwnerSummaryResponse,
)
from ..schemas import (
    OrganizationLinkResponse,
    OwnerItemCardResponse,
    OwnerItemsPageResponse,
    OwnerMeetingResponse,
    OwnerMeetingsResponse,
    OwnerNearestDateResponse,
    PartyProfileResponse,
)


def listed_items(viewer_party_id: uuid.UUID | None = None) -> Select[Any]:
    """Every listed item with its product and pending swap proposals (whether
    `viewer_party_id` made one of them), unexecuted, for the owner-page reads
    to filter by owner and page or count."""
    return groups_acl.with_pending_proposals(
        inventory_acl.listed_items_with_product_select(), viewer_party_id
    )


async def resolve_organization_owner(
    db: AsyncSession, slug: str
) -> tuple[organizations_acl.Organization, uuid.UUID]:
    """The slug's Organization and its owner party. A 404 comes only from
    these two lookups, so a `k-…` pseudo-slug is a 404 because no
    Organization has it."""
    organization = await organizations_acl.get_organization_by_slug(db, slug)
    if organization is None:
        raise EntityNotFoundException("Organization", slug)
    owner_party_id = await organizations_acl.get_owner_party_id(
        db, cast(uuid.UUID, organization.id)
    )
    if owner_party_id is None:
        raise EntityNotFoundException("Organization", slug)
    return organization, owner_party_id


async def _list_owner_items(
    db: AsyncSession,
    party_id: uuid.UUID,
    mode: ExchangeMode | None,
    offset: int,
    limit: int,
    storage: ObjectStorage | None,
    viewer_party_id: uuid.UUID | None,
) -> list[OwnerItemCardResponse]:
    rows = await groups_acl.list_owner_listed_items_page(
        db, party_id, listed_items(viewer_party_id), mode, offset, limit
    )
    names = await groups_acl.load_reserved_by_names(db, rows, viewer_party_id)
    photos = (
        await product_acl.first_approved_photo_by_product(db, {row.product_id for row in rows})
        if storage is not None
        else {}
    )

    def thumb_url(product_id: uuid.UUID) -> str | None:
        photo = photos.get(product_id)
        return None if photo is None or storage is None else storage.public_url(photo.thumb_key)

    return [
        OwnerItemCardResponse(
            item_id=row.item_id,
            product_name=row.product_name,
            condition=row.condition,
            mode=cast(ExchangeMode, row.mode),
            points_price=row.points_price,
            is_featured=row.featured_at is not None,
            thumb_url=thumb_url(row.product_id),
            added_at=row.created_at,
            reservation=names.row_reservation(row),
            pending_proposals=row.pending_proposals,
            proposed_by_me=row.proposed_by_me,
        )
        for row in rows
    ]


async def list_owner_recent_items(
    db: AsyncSession,
    party_id: uuid.UUID,
    limit: int,
    storage: ObjectStorage | None,
    viewer_party_id: uuid.UUID | None,
) -> list[OwnerItemCardResponse]:
    """The owner's first `limit` listed items: featured first, then newest."""
    return await _list_owner_items(db, party_id, None, 0, limit, storage, viewer_party_id)


async def list_owner_dates(
    db: AsyncSession, party_id: uuid.UUID, limit: int, *, own_only: bool = False
) -> list[OwnerNearestDateResponse]:
    """The party's `limit` earliest upcoming public dates, earliest first:
    terms of PUBLIC, non-deleted circles it leads or actively attends and
    events it authored or actively attends (`own_only`: only the ones it
    leads or authored); a term wins a tie. A fixed
    number of statements: terms, events, their places, then one
    organization lookup per distinct circle organizer and event author."""
    # Warsaw wall clock, the clock of `Term.occurs_on` and `Event.starts_at`.
    now = clock.local_now()
    terms = await groups_acl.list_upcoming_public_terms_for_party(
        db, party_id, now, limit, own_only=own_only
    )
    events = await groups_acl.list_upcoming_events_for_parties(
        db, [party_id], now, limit=limit, authored_only=own_only
    )
    locations = await locations_acl.get_locations_by_ids(
        db, {row.location_id for row in terms if row.location_id is not None}
    )
    # The circle's organizer slug: the party may only attend the circle.
    term_slugs = await groups_acl.resolve_organizer_slugs(
        db, {row.circle_group_id for row in terms}
    )
    event_slugs = await groups_acl.author_slugs(db, [upcoming.event for upcoming in events])

    term_dates = [
        OwnerNearestDateResponse(
            kind="TERM",
            id=term_id,
            name=group_name,
            starts_at=occurs_on,
            location_name=locations[location_id].label if location_id in locations else None,
            attendee_count=attendee_count,
            path=term_path(term_slugs[group_id], group_id, term_id),
        )
        for term_id, group_id, group_name, occurs_on, location_id, attendee_count in terms
    ]
    event_dates: list[OwnerNearestDateResponse] = []
    for upcoming in events:
        event_id = cast(uuid.UUID, upcoming.event.id)
        event_dates.append(
            OwnerNearestDateResponse(
                kind="EVENT",
                id=event_id,
                name=upcoming.event.name,
                starts_at=upcoming.event.starts_at,
                location_name=upcoming.location_name,
                attendee_count=upcoming.attendee_count,
                path=event_path(event_slugs[event_id], event_id),
            )
        )
    return merge_upcoming_dates(term_dates, event_dates, limit)


async def get_owner_nearest(
    db: AsyncSession, party_id: uuid.UUID, *, own_only: bool = False
) -> OwnerNearestDateResponse | None:
    """The first of `list_owner_dates`."""
    dates = await list_owner_dates(db, party_id, 1, own_only=own_only)
    return dates[0] if dates else None


async def _organization_link(
    db: AsyncSession, party_id: uuid.UUID
) -> OrganizationLinkResponse | None:
    """The Organization the person owns, as a separate page to link to."""
    organization = await organizations_acl.get_own_organization(db, party_id)
    if organization is None:
        return None
    return OrganizationLinkResponse(name=organization.name, slug=organization.slug)


def person_summary(profile: users_acl.UserProfile) -> OwnerSummaryResponse:
    """The person themself, on the person profile (`/<party-id>`): always
    their profile name and no slug, even when they also own an Organization
    (the profile links to it through `organization`)."""
    return OwnerSummaryResponse(
        party_id=profile.party_id, display_name=profile.display_name, slug=None
    )


async def party_owner_summary(
    db: AsyncSession, profile: users_acl.UserProfile
) -> OwnerSummaryResponse:
    """The owner of a party URL's items, meetings and group pages: the
    Organization's name and slug when the person owns an active one, else the
    person (`person_summary`). A set slug tells the client to redirect."""
    organization = await organizations_acl.get_own_organization(db, profile.party_id)
    if organization is None:
        return person_summary(profile)
    return OwnerSummaryResponse(
        party_id=profile.party_id, display_name=organization.name, slug=organization.slug
    )


async def _build_page(
    db: AsyncSession,
    owner: OwnerSummaryResponse,
    counts: OwnerItemCountsResponse,
    params: PageParams,
    mode: ExchangeMode | None,
    storage: ObjectStorage | None,
    principal: Principal | None,
    *,
    own_only: bool,
) -> OwnerItemsPageResponse:
    total = counts.GIFT + counts.SWAP + counts.POINTS if mode is None else getattr(counts, mode)
    items = await _list_owner_items(
        db,
        owner.party_id,
        mode,
        params.offset,
        params.size,
        storage,
        await groups_acl.resolve_viewer_party_id(db, principal),
    )
    return OwnerItemsPageResponse(
        owner=owner,
        nearest=await get_owner_nearest(db, owner.party_id, own_only=own_only),
        counts=counts,
        items=items,
        total=total,
        page=params.page,
        size=params.size,
    )


async def get_organization_owner_items(
    db: AsyncSession,
    slug: str,
    params: PageParams,
    mode: ExchangeMode | None,
    storage: ObjectStorage | None,
    principal: Principal | None = None,
) -> OwnerItemsPageResponse:
    organization, owner_party_id = await resolve_organization_owner(db, slug)
    owner = OwnerSummaryResponse(
        party_id=owner_party_id, display_name=organization.name, slug=organization.slug
    )
    counts = await groups_acl.owner_item_counts(db, owner_party_id)
    return await _build_page(db, owner, counts, params, mode, storage, principal, own_only=True)


async def get_party_owner_items(
    db: AsyncSession,
    party_id: uuid.UUID,
    params: PageParams,
    mode: ExchangeMode | None,
    storage: ObjectStorage | None,
    principal: Principal | None = None,
) -> OwnerItemsPageResponse:
    """404 when the party has no user profile (e.g. an Organization's own
    party), or when a person without an Organization has no listed item at
    all, so a bare party id does not reveal a private person's name. An
    Organization owner gets the Organization as the owner
    (`party_owner_summary`) even with nothing listed, and only own dates."""
    profile = await users_acl.get_profile_by_party(db, party_id)
    owner = await party_owner_summary(db, profile)
    counts = await groups_acl.owner_item_counts(db, party_id)
    if owner.slug is None and counts.GIFT + counts.SWAP + counts.POINTS == 0:
        raise EntityNotFoundException("Party", party_id)
    return await _build_page(
        db, owner, counts, params, mode, storage, principal, own_only=owner.slug is not None
    )


async def account_profile(db: AsyncSession, party_id: uuid.UUID) -> users_acl.UserProfile:
    """The person's profile when it belongs to an account; a family member
    added without one (e.g. a child) has no public page, so it 404s like an
    unknown party."""
    profile = await users_acl.get_profile_by_party(db, party_id)
    if profile.account_user_id is None:
        raise EntityNotFoundException("Party", party_id)
    return profile


async def get_party_profile(
    db: AsyncSession,
    party_id: uuid.UUID,
    storage: ObjectStorage | None,
    principal: Principal | None = None,
) -> PartyProfileResponse:
    """Every account's profile is public, also with nothing listed or
    planned yet (the page then shows empty boxes); 404 for a party without an
    account profile (`account_profile`). Exposed: the bio the person wrote
    for others, approved media, public dates and listed items. An
    Organization owner's visitors get only own dates, as on the
    Organization's pages; the owner still sees the attended ones."""
    profile = await account_profile(db, party_id)
    counts = await groups_acl.owner_item_counts(db, party_id)
    viewer_party_id = await groups_acl.resolve_viewer_party_id(db, principal)
    public_media = await media_acl.load_public_media(db, storage, party_id)
    organization = await _organization_link(db, party_id)
    is_me = viewer_party_id == party_id
    return PartyProfileResponse(
        owner=person_summary(profile),
        organization=organization,
        bio=profile.bio,
        logo=public_media.logo,
        avatar=public_media.avatar,
        cover=public_media.cover,
        gallery=public_media.gallery,
        page_layout=users_acl.resolve_profile_page_layout(profile.page_layout),
        palette_preset=profile.palette_preset,
        primary_color=profile.primary_color,
        accent_color=profile.accent_color,
        nearest=await get_owner_nearest(
            db, party_id, own_only=organization is not None and not is_me
        ),
        counts=counts,
        recent_items=await list_owner_recent_items(
            db, party_id, PROFILE_RECENT_ITEMS, storage, viewer_party_id
        ),
        is_me=is_me,
    )


BANNER_THUMB_RENDITION = "w400.webp"


async def _list_owner_meetings(
    db: AsyncSession, party_id: uuid.UUID, storage: ObjectStorage | None, *, own_only: bool
) -> list[OwnerMeetingResponse]:
    """`list_owner_dates` drawn as the search tiles: each term with its scene
    avatar and attendance points, each event with its banner thumbnail. Two
    statements on top, whatever the number of dates."""
    dates = await list_owner_dates(db, party_id, OWNER_MEETINGS_LIMIT, own_only=own_only)
    tiles = {
        row.id: row
        for row in await groups_acl.load_term_tiles(
            db, {date.id for date in dates if date.kind == "TERM"}
        )
    }
    banners = await groups_acl.load_event_banner_keys(
        db, {date.id for date in dates if date.kind == "EVENT"}
    )
    meetings = []
    for date in dates:
        tile = tiles.get(date.id) if date.kind == "TERM" else None
        banner = banners.get(date.id) if date.kind == "EVENT" else None
        meetings.append(
            OwnerMeetingResponse(
                **date.model_dump(),
                scene_avatar=None
                if tile is None
                else scenes_acl.scene_avatar(
                    storage,
                    tile.scene_avatar_media_key,
                    tile.scene_background_media_key,
                    tile.scene_background_fit,
                ),
                attendance_points=tile.attendance_points if tile is not None else 0,
                banner_thumb_url=None
                if banner is None or storage is None
                else storage.public_url(f"{banner}/{BANNER_THUMB_RENDITION}"),
            )
        )
    return meetings


async def get_organization_owner_meetings(
    db: AsyncSession, slug: str, storage: ObjectStorage | None
) -> OwnerMeetingsResponse:
    """`/<org-slug>/meetings`; 404 as for the Organization's items page."""
    organization, owner_party_id = await resolve_organization_owner(db, slug)
    return OwnerMeetingsResponse(
        owner=OwnerSummaryResponse(
            party_id=owner_party_id, display_name=organization.name, slug=organization.slug
        ),
        meetings=await _list_owner_meetings(db, owner_party_id, storage, own_only=True),
    )


async def get_party_owner_meetings(
    db: AsyncSession, party_id: uuid.UUID, storage: ObjectStorage | None
) -> OwnerMeetingsResponse:
    """`/<party-id>/meetings`, public like the profile (`account_profile`).
    The owner is Organization-first (`party_owner_summary`); an Organization
    owner gets only own dates, as on the Organization's URL."""
    profile = await account_profile(db, party_id)
    owner = await party_owner_summary(db, profile)
    return OwnerMeetingsResponse(
        owner=owner,
        meetings=await _list_owner_meetings(db, party_id, storage, own_only=owner.slug is not None),
    )
