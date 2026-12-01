"""`/api/groups` routes — circles, their public-page views, RSVP, the
caller's own attendances, and per-circle leadership /
membership listings.

Handler declaration order is load-bearing: the literal `/api/groups/mine/...`
and `/api/groups/moderation` routes are declared BEFORE
`GET /api/groups/{group_id}` so FastAPI (which matches in registration order)
does not swallow the literal segments into `{group_id}`. The anonymous circle
page and access reads live under `/api/public/groups/{group_id}`.
"""

from __future__ import annotations

import uuid
from typing import Annotated, cast

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import OptionalPrincipal, Principal, require_any
from app.core.cache_headers import set_personalised_cache_headers
from app.core.errors import EntityNotFoundException
from app.core.pagination import Page, Pagination
from app.db import get_db
from app.groups import service
from app.groups.application import attendance_points
from app.groups.infrastructure import scenes_acl
from app.groups.models import Group
from app.groups.schemas import (
    CreateCircleRequest,
    CreateOwnCircleRequest,
    CreateRsvpRequest,
    FamilyExchangeDetailResponse,
    GroupAccessResponse,
    GroupExchangeSummaryResponse,
    GroupMemberResponse,
    GroupResponse,
    LeadershipResponse,
    MembershipResponse,
    ModerationGroupResponse,
    MyAttendanceResponse,
    PaymentStatusRequest,
    PresenceRequest,
    PublicCircleResponse,
    RsvpResponse,
    TermAttendanceResponse,
    TermAttendeeResponse,
    UpdateGroupRequest,
    WithdrawAttendanceResponse,
)
from app.storage.service import ObjectStorage, get_storage
from app.users.service import get_profile_by_principal

router = APIRouter(tags=["groups"])

DbSession = Annotated[AsyncSession, Depends(get_db)]
ReadPrincipal = Annotated[Principal, Depends(require_any("READ", "mcp:read"))]
EditPrincipal = Annotated[Principal, Depends(require_any("EDIT", "mcp:edit"))]
ModerationPrincipal = Annotated[Principal, Depends(require_any("ADMIN"))]
Storage = Annotated[ObjectStorage | None, Depends(get_storage)]


# --- Groups (Circles) --------------------------------------------------------


async def _group_response(
    db: AsyncSession,
    group: Group,
    storage: ObjectStorage | None,
    viewer_party_id: uuid.UUID | None,
) -> GroupResponse:
    """A single `GroupResponse` with its organizer slug, default location and
    resolved scene (own images by `viewer_party_id`'s PRIVATE gate)."""
    group_id = cast(uuid.UUID, group.id)
    response = GroupResponse.model_validate(group)
    response.organizer_slug = await service.resolve_organizer_slug(db, group_id)
    response.default_location = service.location_ref_response(
        await service.get_location(db, group.default_location_id)
    )
    scenes = await scenes_acl.load_group_scenes(
        db, storage, [group_id], viewer_party_id=viewer_party_id
    )
    response.scene = scenes.get(group_id)
    return response


@router.post("/api/groups", response_model=GroupResponse, status_code=status.HTTP_201_CREATED)
async def create_circle(
    body: CreateCircleRequest, db: DbSession, storage: Storage, principal: EditPrincipal
) -> GroupResponse:
    group = await service.create_circle(db, body)
    viewer_party_id = await service.resolve_viewer_party_id(db, principal)
    return await _group_response(db, group, storage, viewer_party_id)


@router.post("/api/groups/mine", response_model=GroupResponse, status_code=status.HTTP_201_CREATED)
async def create_my_circle(
    body: CreateOwnCircleRequest, db: DbSession, storage: Storage, principal: EditPrincipal
) -> GroupResponse:
    """Idempotent 'become an Organizer' — a caller who already leads a
    Circle gets that same Circle back. Used by the one-time first-circle
    onboarding flow; NOT for the Panel's "+ Dodaj grupę" (see
    `create_additional_my_circle` below)."""
    profile = await get_profile_by_principal(db, principal)
    circle = await service.create_own_circle(db, profile.party_id, body.name, body.description)
    return await _group_response(db, circle, storage, profile.party_id)


@router.post(
    "/api/groups/mine/new", response_model=GroupResponse, status_code=status.HTTP_201_CREATED
)
async def create_additional_my_circle(
    body: CreateOwnCircleRequest, db: DbSession, storage: Storage, principal: EditPrincipal
) -> GroupResponse:
    """Non-idempotent — always creates a brand new Circle led by the caller.
    The Panel's "+ Dodaj grupę" button (adding another Circle to an
    organizer who already leads one or more) targets this, never
    `/api/groups/mine` above, whose idempotency would make that button a
    silent no-op for a repeat organizer."""
    profile = await get_profile_by_principal(db, principal)
    circle = await service.create_additional_circle(
        db,
        organizer_party_id=profile.party_id,
        circle_name=body.name,
        visibility=body.visibility,
        default_location_id=body.default_location_id,
        default_capacity=body.default_capacity,
        description=body.description,
        default_price=body.default_price,
        default_payment_url=body.default_payment_url,
    )
    return await _group_response(db, circle, storage, profile.party_id)


@router.get("/api/groups", response_model=list[GroupResponse])
async def list_groups(
    db: DbSession, storage: Storage, principal: ReadPrincipal
) -> list[GroupResponse]:
    groups = await service.list_groups(db)
    locations = await service.get_locations_by_ids(
        db, {group.default_location_id for group in groups if group.default_location_id}
    )
    scenes = await scenes_acl.load_group_scenes(
        db,
        storage,
        [cast(uuid.UUID, group.id) for group in groups],
        viewer_party_id=await service.resolve_viewer_party_id(db, principal),
    )
    responses = []
    for group in groups:
        response = GroupResponse.model_validate(group)
        response.scene = scenes.get(cast(uuid.UUID, group.id))
        if group.default_location_id is not None:
            response.default_location = service.location_ref_response(
                locations.get(group.default_location_id)
            )
        responses.append(response)
    return responses


@router.get("/api/public/groups/{group_id}", response_model=PublicCircleResponse)
async def get_public_circle(
    group_id: uuid.UUID, db: DbSession, storage: Storage, term_id: uuid.UUID | None = None
) -> PublicCircleResponse:
    """Unauthenticated — the page a shared `/<slug>/group/<groupId>/term/<termId>`
    (or term-less `/<slug>/group/<groupId>`) link resolves to, matched by the
    `GET ^/api/public/` PUBLIC row in `AUTHORIZATION_MATRIX`.

    `term_id` given: that exact Term drives the view (404 if it does not
    exist or belongs to another Circle). `term_id` omitted: the nearest
    upcoming Term is picked (else the most recent past Term)."""
    return await service.get_public_circle_view(db, group_id, term_id, storage=storage)


@router.get("/api/public/groups/{group_id}/access", response_model=GroupAccessResponse)
async def get_group_access(
    group_id: uuid.UUID,
    db: DbSession,
    storage: Storage,
    response: Response,
    principal: OptionalPrincipal = None,
    term_id: uuid.UUID | None = None,
) -> GroupAccessResponse:
    """Unauthenticated-friendly, like `get_public_circle` above. A valid session token is
    optionally honoured to resolve `access.is_member`/`access.is_organizer`;
    a missing/malformed/expired token degrades to both `False`, never a 401
    — replaces the frontend's previous "any auth token = member view"
    heuristic with a real, server-resolved relationship."""
    access = await service.get_group_access(db, group_id, term_id, principal, storage)
    set_personalised_cache_headers(response, principal)
    return access


@router.post(
    "/api/groups/{group_id}/rsvp",
    response_model=RsvpResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_rsvp(
    group_id: uuid.UUID, body: CreateRsvpRequest, db: DbSession, principal: EditPrincipal
) -> RsvpResponse:
    """Signs the caller's own party up for a term — an account is required.
    Idempotent per `(party, term)`; a repeat refreshes `child_count`."""
    return await service.create_rsvp(db, group_id, body.term_id, body.child_count, principal)


@router.get(
    "/api/groups/{group_id}/terms/{term_id}/attendees",
    response_model=list[TermAttendeeResponse],
)
async def list_term_attendees(
    group_id: uuid.UUID,
    term_id: uuid.UUID,
    db: DbSession,
    principal: EditPrincipal,
    response: Response,
) -> list[TermAttendeeResponse]:
    """The organizer's attendee list for a term — covered by row 27's blanket
    `GET ^/api/groups(/.*)?$` READ/EDIT rows, no new matrix row needed.
    Organizer-only check happens inside `service.list_term_attendees`. Names
    and payment marks: never kept by a shared cache."""
    attendees = await service.list_term_attendees(db, principal, group_id, term_id)
    set_personalised_cache_headers(response, principal)
    return attendees


@router.get(
    "/api/groups/{group_id}/terms/{term_id}/attendance",
    response_model=TermAttendanceResponse,
)
async def get_term_attendance(
    group_id: uuid.UUID, term_id: uuid.UUID, db: DbSession, principal: ReadPrincipal
) -> TermAttendanceResponse:
    """The organizer's attendance state and level for a term — covered by
    row 26. Organizer-only, checked inside `attendance_points`."""
    return await attendance_points.get_attendance(db, principal, group_id, term_id)


@router.post(
    "/api/groups/{group_id}/terms/{term_id}/attendance/close",
    response_model=TermAttendanceResponse,
)
async def close_term_attendance(
    group_id: uuid.UUID, term_id: uuid.UUID, db: DbSession, principal: EditPrincipal
) -> TermAttendanceResponse:
    """„Zatwierdź obecność” — covered by row 27. Organizer-only, 403 before
    the 409 of a list that is not open; returns the attendance read."""
    return await attendance_points.close_term_attendance(db, principal, group_id, term_id)


@router.put(
    "/api/groups/{group_id}/terms/{term_id}/attendees/{party_id}/presence",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def set_attendee_presence(
    group_id: uuid.UUID,
    term_id: uuid.UUID,
    party_id: uuid.UUID,
    body: PresenceRequest,
    db: DbSession,
    principal: EditPrincipal,
) -> None:
    """Ticks or unticks an RSVP'd party as present (matrix row 70).
    Organizer-only, 403 before the 409 of a list that is not open."""
    await attendance_points.set_presence(db, principal, group_id, term_id, party_id, body.present)


@router.put(
    "/api/groups/{group_id}/terms/{term_id}/attendees/{party_id}/payment",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def set_attendee_payment(
    group_id: uuid.UUID,
    term_id: uuid.UUID,
    party_id: uuid.UUID,
    body: PaymentStatusRequest,
    db: DbSession,
    principal: EditPrincipal,
) -> None:
    """Marks or unmarks a listed row as paid — matrix row 71; organizer-only;
    any attendance state."""
    await attendance_points.set_payment_status(
        db, principal, group_id, term_id, party_id, body.paid
    )


@router.get("/api/groups/{group_id}/members", response_model=list[GroupMemberResponse])
async def list_group_members(
    group_id: uuid.UUID, db: DbSession, principal: ReadPrincipal
) -> list[GroupMemberResponse]:
    """The group details page's standing member list — covered by row 26's
    blanket `GET ^/api/groups(/.*)?$` READ row, no new matrix row needed.
    Organizer-or-member check happens inside `service.list_group_members`."""
    return await service.list_group_members(db, principal, group_id)


@router.get("/api/groups/mine/attendances", response_model=list[MyAttendanceResponse])
async def list_my_attendances(
    db: DbSession, principal: ReadPrincipal, response: Response
) -> list[MyAttendanceResponse]:
    """The caller's own Term RSVPs (R10). Registered ahead of `get_group`
    below so the literal `mine/attendances` segments aren't consumed by
    `{group_id}: int` path conversion. Caller's party is derived from the
    principal — no ownership check beyond authentication + READ. The
    caller's own payment status: never kept by a shared cache."""
    profile = await get_profile_by_principal(db, principal)
    attendances = await service.list_my_attendances(db, profile.party_id)
    set_personalised_cache_headers(response, principal)
    return attendances


@router.post(
    "/api/groups/mine/attendances/{attendance_id}/withdraw",
    response_model=WithdrawAttendanceResponse,
)
async def withdraw_attendance(
    attendance_id: uuid.UUID, db: DbSession, principal: EditPrincipal
) -> WithdrawAttendanceResponse:
    """Idempotent withdrawal of the caller's own Term RSVP. Registered
    among the other literal `/mine/...` routes above, ahead of `get_group`
    below, for the same route-ordering reason as `list_my_attendances`.
    Covered by row 27's blanket `POST ^/api/groups(/.*)?$` EDIT row — no
    new matrix row needed (see `test_authorization_matrix.py`)."""
    attendance = await service.withdraw_attendance(db, principal, attendance_id)
    return WithdrawAttendanceResponse.model_validate(attendance)


@router.get("/api/groups/moderation", response_model=Page[ModerationGroupResponse])
async def list_groups_for_moderation(
    db: DbSession, principal: ModerationPrincipal, pagination: Pagination, deleted: bool = False
) -> Page[ModerationGroupResponse]:
    """ADMIN-only: every live Circle (or, with `deleted=true`, every
    soft-deleted one) with its current organizer and member/term counts.
    Registered ahead of `get_group` below so the literal `moderation`
    segment isn't consumed by `{group_id}` path conversion — same reasoning
    as `list_my_attendances` above."""
    groups, total = await service.list_groups_for_moderation(db, pagination, deleted)
    return Page(items=groups, total=total, page=pagination.page, size=pagination.size)


@router.post("/api/groups/{group_id}/restore", status_code=status.HTTP_204_NO_CONTENT)
async def restore_group(group_id: uuid.UUID, db: DbSession, principal: ModerationPrincipal) -> None:
    await service.restore_group(db, group_id)
    return None


@router.patch("/api/groups/{group_id}", response_model=GroupResponse)
async def update_group(
    group_id: uuid.UUID,
    body: UpdateGroupRequest,
    db: DbSession,
    storage: Storage,
    principal: EditPrincipal,
) -> GroupResponse:
    profile = await get_profile_by_principal(db, principal)
    group = await service.update_group(db, group_id, profile.party_id, body)
    return await _group_response(db, group, storage, profile.party_id)


@router.delete("/api/groups/{group_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_group(group_id: uuid.UUID, db: DbSession, principal: EditPrincipal) -> None:
    """Soft delete by the active organizer or an ADMIN. An ADMIN without a
    `UserProfile` may still delete; the actor is then recorded as unknown."""
    try:
        actor_party_id: uuid.UUID | None = (await get_profile_by_principal(db, principal)).party_id
    except EntityNotFoundException:
        actor_party_id = None
    is_admin = "PERMISSION_ADMIN" in principal.authorities
    await service.soft_delete_group(db, group_id, actor_party_id, is_admin)
    return None


@router.get("/api/groups/{group_id}", response_model=GroupResponse)
async def get_group(
    group_id: uuid.UUID, db: DbSession, storage: Storage, principal: ReadPrincipal
) -> GroupResponse:
    group = await service.get_group(db, group_id)
    viewer_party_id = await service.resolve_viewer_party_id(db, principal)
    response = await _group_response(db, group, storage, viewer_party_id)
    response.term_count = (await service.count_terms_by_group(db, [group_id])).get(group_id, 0)
    return response


@router.get(
    "/api/groups/{group_id}/exchange-summary", response_model=GroupExchangeSummaryResponse
)
async def get_exchange_summary(
    group_id: uuid.UUID, db: DbSession, principal: ReadPrincipal
) -> GroupExchangeSummaryResponse:
    """`shares_item`/`brings_item` per family currently in `group_id`.
    Membership/leadership check happens inside `service.get_group_exchange_summary`
    (raises `AccessDeniedException` -> 403 via the global exception handler) —
    no additional check needed here, covered by row 26's blanket
    `GET ^/api/groups(/.*)?$` READ row."""
    profile = await get_profile_by_principal(db, principal)
    return await service.get_group_exchange_summary(db, group_id, profile.party_id)


@router.get(
    "/api/groups/{group_id}/families/{family_id}/exchange-offers",
    response_model=FamilyExchangeDetailResponse,
)
async def get_family_exchange_offers(
    group_id: uuid.UUID, family_id: uuid.UUID, db: DbSession, principal: ReadPrincipal
) -> FamilyExchangeDetailResponse:
    """Every active exchange-mechanism offer from any guardian of
    `family_id`, for `group_id`'s current Term. Membership/leadership and
    family-in-group checks happen inside `service.get_family_exchange_offers`
    (raises `AccessDeniedException` -> 403 / `EntityNotFoundException` -> 404
    via the global exception handlers) — covered by row 26's blanket
    `GET ^/api/groups(/.*)?$` READ row, no additional matrix row needed."""
    profile = await get_profile_by_principal(db, principal)
    return await service.get_family_exchange_offers(db, group_id, family_id, profile.party_id)


@router.get("/api/groups/{group_id}/leadership", response_model=LeadershipResponse | None)
async def get_current_leadership(
    group_id: uuid.UUID, db: DbSession, principal: ReadPrincipal
) -> LeadershipResponse | None:
    await service.get_group(db, group_id)
    leadership = await service.get_current_leadership(db, group_id)
    if leadership is None:
        return None
    rows = await service.build_leadership_responses(db, [leadership])
    return LeadershipResponse(**rows[0])


@router.get("/api/groups/{group_id}/leaderships", response_model=list[LeadershipResponse])
async def list_leaderships(
    group_id: uuid.UUID, db: DbSession, principal: ReadPrincipal
) -> list[LeadershipResponse]:
    await service.get_group(db, group_id)
    leaderships = await service.list_leaderships(db, group_id)
    rows = await service.build_leadership_responses(db, leaderships)
    return [LeadershipResponse(**row) for row in rows]


@router.get("/api/groups/{group_id}/memberships", response_model=list[MembershipResponse])
async def list_memberships_for_circle(
    group_id: uuid.UUID, db: DbSession, principal: ReadPrincipal
) -> list[MembershipResponse]:
    await service.get_group(db, group_id)
    memberships = await service.list_memberships_for_circle(db, group_id)
    rows = await service.build_membership_responses(db, memberships)
    return [MembershipResponse(**row) for row in rows]
