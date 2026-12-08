"""Public, unauthenticated circle-view use cases: the assembled public
circle page, the caller's own attendances, and the public RSVP.

D3: `get_public_circle_view`'s inline organizer block is kept inline (not
routed through `slug_resolver` or `_resolve_organizer`) and keeps its
500-on-missing-profile behavior; `_resolve_organizer` keeps its
`None`-on-missing-profile behavior. All three share the slug rule via
`domain.organizer_slug.derive_organizer_slug`. The inline block reads the
organizer's organization once and derives both `organizer_slug` and
`organization` from it.
"""

from __future__ import annotations

import uuid
from datetime import datetime, time
from typing import cast

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import clock
from app.core.auth_deps import Principal
from app.core.errors import AccessDeniedException, EntityNotFoundException
from app.storage.service import ObjectStorage
from app.users.models import UserProfile
from app.users.service import get_profile_by_party, get_profile_by_principal

from ..domain.organizer_slug import derive_organizer_slug
from ..infrastructure import (
    locations_acl,
    organizations_acl,
    product_bridge,
    repository,
    scenes_acl,
)
from ..models import GroupVisibility, Term, TermAttendance
from ..schemas import (
    GroupAccessDetails,
    GroupAccessResponse,
    MyAttendanceResponse,
    MyPledgeResponse,
    PublicCircleResponse,
    PublicGuardianResponse,
    PublicNeededItemResponse,
    PublicTermResponse,
    RsvpResponse,
)
from .circles import (
    _group_role_party_id,
    get_current_leadership,
    get_group,
    is_active_group_organizer,
)
from .term_item_listings import list_public_term_item_listings
from .terms import get_term, list_needed_item_views, list_terms


async def _resolve_organizer(db: AsyncSession, group_id: uuid.UUID) -> tuple[str | None, str]:
    """`(display_name, slug)` for a Circle's active organizer, resolving the
    active `Leadership` -> `GroupRole` party id chain ONCE and deriving both
    from it — instead of `_resolve_organizer_display_name` and
    `resolve_organizer_slug` each re-running that chain per circle in
    `list_my_attendances`.

    `display_name` is the organizer's Organization name, else their profile
    name — the label events and search use too. It is `None` when the Circle
    has no active `Leadership` OR the organizer party has neither an
    Organization nor a `UserProfile` — a missing organizer profile must
    degrade gracefully, not 500 the whole attendances response (mirrors how
    `create_rsvp` catches `EntityNotFoundException` for
    `get_profile_by_principal`). `slug` is never `None` (`derive_organizer_slug`).

    `resolve_organizer_slug` is kept as-is for its other callers; both use
    `derive_organizer_slug`."""
    leadership = await get_current_leadership(db, group_id)
    if leadership is None:
        return None, derive_organizer_slug(group_id, None, None)

    organizer_party_id = await _group_role_party_id(db, leadership.from_role_id)

    organization = await organizations_acl.get_own_organization(db, organizer_party_id)
    display_name: str | None = None
    if organization is not None:
        display_name = organization.name
    else:
        try:
            organizer_profile = await get_profile_by_party(db, organizer_party_id)
            display_name = organizer_profile.display_name
        except EntityNotFoundException:
            display_name = None

    slug = derive_organizer_slug(
        group_id, organizer_party_id, organization.slug if organization is not None else None
    )
    return display_name, slug


async def list_my_attendances(db: AsyncSession, party_id: uuid.UUID) -> list[MyAttendanceResponse]:
    """The caller's own Term RSVPs, newest class last.

    One joined `select(TermAttendance, Term, Group)` (these entities carry no
    ORM `relationship()` — `lazy="raise"` + cross-BC FK-id only, per
    `standards/backend/models.md` — so an explicit multi-entity join is the
    correct eager form, not `joinedload`), with SQL-level ordering per
    `standards/backend/queries.md` (no in-Python sort). Chosen ordering (A4):
    chronological ascending by `Term.occurs_on`, then `TermAttendance.id` —
    deterministic and consistent with `list_terms`.

    Organizer `display_name` + `slug` are resolved once per DISTINCT circle in
    the result (a caller typically attends 1-3 circles) — the same bounded-loop
    precedent as `list_group_memberships_for_family`, not an N+1 over rows.
    """
    rows = await repository.list_my_attendances_joined(db, party_id)

    distinct_group_ids = {cast(uuid.UUID, group.id) for _attendance, _term, group in rows}
    organizer_info: dict[int, tuple[str | None, str]] = {
        group_id: await _resolve_organizer(db, group_id) for group_id in distinct_group_ids
    }
    locations = await locations_acl.get_locations_by_ids(
        db, {term.location_id for _attendance, term, _group in rows if term.location_id is not None}
    )
    counts = await repository.count_active_attendances_by_term(
        db, [cast(uuid.UUID, term.id) for _attendance, term, _group in rows]
    )

    responses: list[MyAttendanceResponse] = []
    for attendance, term, group in rows:
        display_name, slug = organizer_info[cast(uuid.UUID, group.id)]
        responses.append(
            MyAttendanceResponse(
                attendance_id=cast(uuid.UUID, attendance.id),
                term_id=cast(uuid.UUID, term.id),
                occurs_on=term.occurs_on,
                description=term.description,
                child_count=attendance.child_count,
                group_id=cast(uuid.UUID, group.id),
                group_name=group.name,
                organizer_display_name=display_name,
                organizer_slug=slug,
                location=locations_acl.public_location_response(
                    locations.get(term.location_id) if term.location_id is not None else None
                ),
                capacity=term.capacity,
                attendee_count=counts.get(cast(uuid.UUID, term.id), (0, 0))[0],
                price=term.price,
                payment_url=term.payment_url,
                payment_method=term.payment_method,
                payment_status=attendance.payment_status,
            )
        )
    return responses


async def list_my_pledges(db: AsyncSession, party_id: uuid.UUID) -> list[MyPledgeResponse]:
    """The caller's own "obiecałem przynieść" list — non-withdrawn pledges
    joined to need / term / circle, class date ascending. Organizer slug
    resolved once per DISTINCT circle (same bounded-loop precedent as
    `list_my_attendances`), for the public-term deep link."""
    rows = await repository.list_my_pledges_joined(db, party_id)

    distinct_group_ids = {cast(uuid.UUID, group.id) for _pledge, _name, _desc, _term, group in rows}
    slug_by_group: dict[int, str] = {
        group_id: (await _resolve_organizer(db, group_id))[1] for group_id in distinct_group_ids
    }

    return [
        MyPledgeResponse(
            pledge_id=cast(uuid.UUID, pledge.id),
            status=pledge.status,
            item_name=item_name,
            item_description=item_description,
            term_id=cast(uuid.UUID, term.id),
            group_id=cast(uuid.UUID, group.id),
            group_name=group.name,
            occurs_on=term.occurs_on,
            organizer_slug=slug_by_group[cast(uuid.UUID, group.id)],
        )
        for pledge, item_name, item_description, term, group in rows
    ]


async def _listing_thumb_urls(
    db: AsyncSession, product_ids: dict[uuid.UUID, uuid.UUID], storage: ObjectStorage | None
) -> dict[uuid.UUID, str]:
    """Item id -> public URL of its product's (`product_ids`: item id ->
    product id) first APPROVED photo, in one batched statement regardless of
    the number of listings."""
    if storage is None or not product_ids:
        return {}
    photos = await product_bridge.first_approved_photo_by_product(db, set(product_ids.values()))
    return {
        item_id: storage.public_url(photos[product_id].thumb_key)
        for item_id, product_id in product_ids.items()
        if product_id in photos
    }


async def get_public_circle_view(
    db: AsyncSession,
    group_id: uuid.UUID,
    term_id: uuid.UUID | None = None,
    include_private_content: bool = False,
    storage: ObjectStorage | None = None,
    viewer_party_id: uuid.UUID | None = None,
) -> PublicCircleResponse:
    """Unauthenticated read assembled server-side in one call: organizer
    name (via the active `Leadership`: their Organization's name, else their
    profile name; `None` if the Circle currently has no organizer), the
    organizer's organization slug, one Term, its needed items, and the
    RSVP'd guardians' display names. Never reads or returns anything about
    children beyond each guardian's own aggregate
    `child_count` — there is no per-attendee child data anywhere in the
    schema to leak.

    `term_id` given: that exact Term drives the view — `EntityNotFoundException`
    (-> 404) when it does not exist or belongs to another Circle. `term_id`
    absent: the next upcoming Term is picked (falling back to the most
    recent past Term so the page is never empty; `None` when the Circle has
    zero Terms).

    A `PRIVATE` Circle gets the reduced response (no Term, no guardians)
    unless `include_private_content` — set only from server-resolved
    member/organizer roles. The reduced branch skips `term_id` validation
    so an outsider cannot probe which Terms exist.

    `storage` absent (the OG-preview callers): every listing's `thumb_url`
    is `None`. `viewer_party_id` shapes the listings' reserved badges
    (`None` = anonymous, no reserver names). PRIVATE items are listed only
    on a PRIVATE circle's full view (`include_private_content`)."""
    group = await get_group(db, group_id)

    organizer_display_name: str | None = None
    organizer_party_id: uuid.UUID | None = None
    organization = None
    leadership = await get_current_leadership(db, group_id)
    if leadership is not None:
        organizer_party_id = await _group_role_party_id(db, leadership.from_role_id)
        organization = await organizations_acl.get_own_organization(db, organizer_party_id)
        if organization is not None:
            organizer_display_name = organization.name
        else:
            organizer_profile = await get_profile_by_party(db, organizer_party_id)
            organizer_display_name = organizer_profile.display_name
    organizer_slug = derive_organizer_slug(
        group_id, organizer_party_id, organization.slug if organization is not None else None
    )
    public_organization = organizations_acl.public_organization(organization)

    if group.visibility == GroupVisibility.PRIVATE and not include_private_content:
        # Reduced response for a PRIVATE group: name + organizer only, no
        # terms/needed-items/offers/guardian names — an anonymous visitor
        # without the join link gets "this group is private" context, not a
        # bare 404, but nothing about its members or activity leaks.
        return PublicCircleResponse(
            id=cast(uuid.UUID, group.id),
            name=group.name,
            organizer_display_name=organizer_display_name,
            organizer_slug=organizer_slug,
            organizer_party_id=organizer_party_id,
            organization=public_organization,
            visibility=group.visibility,
            term=None,
            guardians=[],
        )

    term: Term | None = None
    if term_id is not None:
        term = await get_term(db, term_id)
        if term.circle_group_id != group_id:
            raise EntityNotFoundException("Term", term_id)
    else:
        terms = await list_terms(db, group_id)
        if terms:
            midnight_today = datetime.combine(clock.local_now().date(), time.min)
            upcoming = [t for t in terms if t.occurs_on >= midnight_today]
            term = min(upcoming, key=lambda t: t.occurs_on) if upcoming else terms[0]

    term_response: PublicTermResponse | None = None
    guardians: list[PublicGuardianResponse] = []
    if term is not None:
        needed_item_views = await list_needed_item_views(db, cast(uuid.UUID, term.id))
        active_pledges = await repository.list_active_pledges_for_term(db, cast(uuid.UUID, term.id))
        pledger_name_by_item = {item_id: name for item_id, name, _ in active_pledges}
        pledger_party_by_item = {item_id: party for item_id, _, party in active_pledges}
        item_listings = await list_public_term_item_listings(
            db,
            cast(uuid.UUID, term.id),
            viewer_party_id=viewer_party_id,
            include_private=include_private_content and group.visibility == GroupVisibility.PRIVATE,
        )
        thumb_urls = await _listing_thumb_urls(
            db, {row.listing.item_id: row.product_id for row in item_listings}, storage
        )
        location = await locations_acl.get_location(db, term.location_id)
        counts = await repository.count_active_attendances_by_term(db, [cast(uuid.UUID, term.id)])
        scenes = await scenes_acl.load_term_scenes(db, storage, [cast(uuid.UUID, term.id)])
        term_response = PublicTermResponse(
            id=cast(uuid.UUID, term.id),
            occurs_on=term.occurs_on,
            description=term.description,
            needed_items=[
                PublicNeededItemResponse(
                    id=view["id"],
                    name=view["name"],
                    description=view["description"],
                    claimed=view["claimed"],
                    claimed_by_name=pledger_name_by_item.get(view["id"]),
                    claimed_by_party_id=pledger_party_by_item.get(view["id"]),
                )
                for view in needed_item_views
            ],
            item_listings=[
                row.listing.model_copy(update={"thumb_url": thumb_urls.get(row.listing.item_id)})
                for row in item_listings
            ],
            location=locations_acl.public_location_response(location),
            capacity=term.capacity,
            attendee_count=counts.get(cast(uuid.UUID, term.id), (0, 0))[0],
            attendance_points=term.attendance_points,
            price=term.price,
            payment_url=term.payment_url,
            payment_method=term.payment_method,
            scene_template_id=term.scene_template_id,
            scene=scenes.get(cast(uuid.UUID, term.id)),
        )

        attendances = await repository.list_active_attendances_for_term(
            db, cast(uuid.UUID, term.id)
        )
        if attendances:
            party_ids = [attendance.party_id for attendance in attendances]
            profile_rows = await repository.list_profile_names_by_party_ids(db, party_ids)
            names_by_party_id = {row.party_id: row.display_name for row in profile_rows}
            guardians = [
                PublicGuardianResponse(
                    party_id=attendance.party_id,
                    display_name=names_by_party_id[attendance.party_id],
                )
                for attendance in attendances
                if attendance.party_id in names_by_party_id
            ]

    return PublicCircleResponse(
        id=cast(uuid.UUID, group.id),
        name=group.name,
        organizer_display_name=organizer_display_name,
        organizer_slug=organizer_slug,
        organizer_party_id=organizer_party_id,
        organization=public_organization,
        visibility=group.visibility,
        term=term_response,
        guardians=guardians,
    )


async def get_group_access(
    db: AsyncSession,
    group_id: uuid.UUID,
    term_id: uuid.UUID | None,
    principal: Principal | None,
    storage: ObjectStorage | None = None,
) -> GroupAccessResponse:
    """`group` is `get_public_circle_view`'s response, with the full `PRIVATE`
    content only for an active member or the organizer (roles resolved
    server-side first; an unresolvable principal is treated as anonymous).
    `access` replaces the frontend's previous "any auth token means the
    private/member view" heuristic with a real, server-resolved
    relationship.

    `can_view_content`: `True` for any `PUBLIC` group (unauthenticated
    included); for `PRIVATE`, only when `is_member` or `is_organizer`."""
    profile: UserProfile | None = None
    if principal is not None:
        try:
            profile = await get_profile_by_principal(db, principal)
        except EntityNotFoundException:
            profile = None

    is_member = False
    is_organizer = False
    if profile is not None:
        is_organizer = await is_active_group_organizer(db, group_id, profile.party_id)
        is_member = await repository.is_in_circle(db, group_id, profile.party_id)

    group_response = await get_public_circle_view(
        db,
        group_id,
        term_id,
        include_private_content=is_member or is_organizer,
        storage=storage,
        viewer_party_id=profile.party_id if profile is not None else None,
    )
    is_attending = profile is not None and any(
        guardian.party_id == profile.party_id for guardian in group_response.guardians
    )
    attendance = (
        await repository.get_active_attendance(db, group_response.term.id, profile.party_id)
        if profile is not None and group_response.term is not None
        else None
    )
    is_active_attendee = attendance is not None

    can_view_content = group_response.visibility != GroupVisibility.PRIVATE or is_member

    return GroupAccessResponse(
        group=group_response,
        access=GroupAccessDetails(
            is_member=is_member,
            is_organizer=is_organizer,
            can_view_content=can_view_content,
            is_attending=is_attending,
            is_active_attendee=is_active_attendee,
            payment_status=attendance.payment_status if attendance is not None else None,
            viewer_party_id=profile.party_id if profile is not None else None,
        ),
    )


async def create_rsvp(
    db: AsyncSession,
    group_id: uuid.UUID,
    term_id: uuid.UUID,
    child_count: int,
    principal: Principal,
) -> RsvpResponse:
    """Attaches a `TermAttendance` to the caller's own party, idempotent per
    `(party, term.id)` (an existing row's `child_count` is refreshed in
    place). A withdrawn row is reactivated; while the list is open presence
    must be confirmed again, after the close it stays as frozen; payment
    status is kept. An account is required; a PRIVATE group also requires
    standing membership or the organizer role. The ownership check
    (`term.circle_group_id == group_id`) runs first."""
    term = await get_term(db, term_id)
    if term.circle_group_id != group_id:
        raise EntityNotFoundException("Term", term_id)
    group = await get_group(db, group_id)

    try:
        profile = await get_profile_by_principal(db, principal)
    except EntityNotFoundException:
        raise AccessDeniedException from None
    if profile.account_user_id is None:
        raise AccessDeniedException

    if group.visibility == GroupVisibility.PRIVATE and not await repository.is_in_circle(
        db, group_id, profile.party_id
    ):
        # Membership itself is only ever granted through the organizer's
        # access code, never by this route.
        raise AccessDeniedException

    existing = (
        await db.execute(
            select(TermAttendance).where(
                TermAttendance.term_id == term.id,
                TermAttendance.party_id == profile.party_id,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        existing.child_count = child_count
        if existing.withdrawn_at is not None:
            existing.withdrawn_at = None
            if term.attendance_closed_at is None:
                existing.present_marked_at = None
        attendance = existing
    else:
        attendance = TermAttendance(
            term_id=cast(uuid.UUID, term.id),
            party_id=profile.party_id,
            child_count=child_count,
        )
        db.add(attendance)
    await db.commit()
    await db.refresh(attendance)
    return RsvpResponse(
        id=cast(uuid.UUID, attendance.id),
        term_id=cast(uuid.UUID, term.id),
        user_profile_id=cast(uuid.UUID, profile.id),
        guardian_name=profile.display_name,
        child_count=child_count,
    )
