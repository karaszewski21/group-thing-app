"""`app.organizations` business logic: Organization CRUD and the
self-service "create my organization" flow. Ownership checks the coarse
`AUTHORIZATION_MATRIX` can't express (only the owning party may update
their own Organization) live here, raising `AccessDeniedException` — per
`standards/backend/security.md`'s guidance."""

from __future__ import annotations

import uuid
from collections.abc import Collection
from datetime import date
from typing import cast

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AccessDeniedException, EntityNotFoundException
from app.media import service as media_service
from app.moderation.text_guard import TextField, check_text
from app.party.models import PartyType
from app.party.service import create_party
from app.storage.service import ObjectStorage
from app.users.models import UserRoleType
from app.users.service import get_or_create_active_user_role

from .models import Organization, OrganizationMembership, OrganizationRole, OrganizationRoleType
from .schemas import CreateOwnOrganizationRequest, UpdateOrganizationRequest
from .slugs import MAX_SLUG_LENGTH, RESERVED_SLUGS, is_circle_pseudo_slug, slugify

# --- Organizations -------------------------------------------------------------


async def _slug_taken(db: AsyncSession, slug: str) -> bool:
    result = await db.execute(select(Organization.id).where(Organization.slug == slug))
    return result.scalar_one_or_none() is not None


def _is_uuid_shaped(candidate: str) -> bool:
    """`/<uuid>/items` is the party-id owner page, so a slug that parses as a
    UUID would be read as a party id."""
    try:
        uuid.UUID(candidate)
    except ValueError:
        return False
    return True


async def _generate_unique_slug(db: AsyncSession, name: str) -> str:
    """Derives a slug from `name`, appending `-2`, `-3`, ... until it is
    neither reserved (`RESERVED_SLUGS`, UUID-shaped or a `k-<12 hex>` circle
    pseudo-slug) nor already taken by another Organization — this is the
    whitelist enforcement point: an organizer can never end up with `/panel`,
    `/login`, etc. as their page, they silently get `panel-2` instead rather
    than a rejected save. The base is trimmed so a suffixed slug still fits
    `MAX_SLUG_LENGTH`."""
    base = slugify(name)
    candidate = base
    suffix = 2
    while (
        candidate in RESERVED_SLUGS
        or _is_uuid_shaped(candidate)
        or is_circle_pseudo_slug(candidate)
        or await _slug_taken(db, candidate)
    ):
        ending = f"-{suffix}"
        candidate = base[: MAX_SLUG_LENGTH - len(ending)].rstrip("-") + ending
        suffix += 1
    return candidate


async def create_organization(db: AsyncSession, name: str) -> Organization:
    await check_text(TextField.ORGANIZATION_NAME, name)
    party = await create_party(db, PartyType.ORGANIZATION)
    slug = await _generate_unique_slug(db, name)
    organization = Organization(party_id=cast(uuid.UUID, party.id), name=name, slug=slug)
    db.add(organization)
    await db.commit()
    await db.refresh(organization)
    return organization


async def get_organization(db: AsyncSession, organization_id: uuid.UUID) -> Organization:
    organization = await db.get(Organization, organization_id)
    if organization is None:
        raise EntityNotFoundException("Organization", organization_id)
    return organization


async def get_organization_by_slug(db: AsyncSession, slug: str) -> Organization | None:
    """Public lookup for the `/<slug>` page — `None` (not an exception) so
    the router can turn a miss into a 404 with the slug in the message."""
    return (
        await db.execute(select(Organization).where(Organization.slug == slug))
    ).scalar_one_or_none()


async def get_own_organization(db: AsyncSession, owner_party_id: uuid.UUID) -> Organization | None:
    """`None` (not an exception) when the caller has no Organization yet —
    callers decide whether that's a 404 (`GET /me`) or a "go ahead and
    create one" signal (`POST /mine`). Should a party ever hold several
    active OWNER memberships, the earliest wins rather than a 500."""
    membership = (
        await db.execute(
            select(OrganizationMembership)
            .join(OrganizationRole, OrganizationRole.id == OrganizationMembership.from_role_id)
            .where(
                OrganizationRole.party_id == owner_party_id,
                OrganizationRole.role_type == OrganizationRoleType.OWNER,
                OrganizationMembership.valid_to.is_(None),
            )
            .order_by(OrganizationMembership.created_at, OrganizationMembership.id)
            .limit(1)
        )
    ).scalar_one_or_none()
    if membership is None:
        return None
    return await get_organization(db, cast(uuid.UUID, membership.to_organization_id))


async def get_own_organizations_by_party_ids(
    db: AsyncSession, party_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, Organization]:
    """`get_own_organization` for many owners in one statement; a party
    without an Organization is simply absent from the result, and the
    earliest active membership wins as there."""
    if not party_ids:
        return {}
    rows = await db.execute(
        select(OrganizationRole.party_id, Organization)
        .join(OrganizationMembership, OrganizationMembership.from_role_id == OrganizationRole.id)
        .join(Organization, Organization.id == OrganizationMembership.to_organization_id)
        .where(
            OrganizationRole.party_id.in_(set(party_ids)),
            OrganizationRole.role_type == OrganizationRoleType.OWNER,
            OrganizationMembership.valid_to.is_(None),
        )
        .order_by(OrganizationMembership.created_at.desc(), OrganizationMembership.id.desc())
    )
    return {party_id: organization for party_id, organization in rows.tuples()}


async def get_owner_party_id(db: AsyncSession, organization_id: uuid.UUID) -> uuid.UUID | None:
    """The reverse of `get_own_organization`: the party holding the active
    OWNER membership of the Organization (not `Organization.party_id`, which
    is the Organization's own party), or `None` when there is none. Should
    there ever be several, the earliest membership wins rather than a 500."""
    result = await db.execute(
        select(OrganizationRole.party_id)
        .join(
            OrganizationMembership,
            OrganizationMembership.from_role_id == OrganizationRole.id,
        )
        .where(
            OrganizationMembership.to_organization_id == organization_id,
            OrganizationRole.role_type == OrganizationRoleType.OWNER,
            OrganizationMembership.valid_to.is_(None),
        )
        .order_by(OrganizationMembership.created_at, OrganizationMembership.id)
        .limit(1)
    )
    return result.scalar_one_or_none()


async def create_own_organization(
    db: AsyncSession,
    owner_party_id: uuid.UUID,
    data: CreateOwnOrganizationRequest,
    storage: ObjectStorage | None = None,
    uploaded_by_user_id: uuid.UUID | None = None,
) -> Organization:
    """Self-service "create my organization": idempotent by design (per
    this module's 1:1 cardinality decision — see model docstrings) — a
    caller who already owns one gets that same Organization back rather
    than a second one, so the onboarding wizard's mandatory step can call
    this safely even on a retry/resume. A new Organization starts with a copy
    of the founder's profile media (`uploaded_by_user_id` given); their
    colors and layout stay on the profile."""
    existing = await get_own_organization(db, owner_party_id)
    if existing is not None:
        return existing

    organization = await create_organization(db, data.name)
    role = await get_or_create_active_organization_role(
        db, owner_party_id, OrganizationRoleType.OWNER
    )
    membership = OrganizationMembership(
        from_role_id=cast(uuid.UUID, role.id),
        to_organization_id=cast(uuid.UUID, organization.id),
        valid_from=date.today(),
        valid_to=None,
    )
    db.add(membership)
    # Founding an Organization grants the same global ORGANIZATOR capacity
    # self-registration's ORGANIZER branch does (`users.service.register`) —
    # per the user's explicit request, creating an Organization should
    # unlock the panel's organizer views/actions exactly like creating a
    # Circle does, not require a separate Circle first.
    await get_or_create_active_user_role(db, owner_party_id, UserRoleType.ORGANIZATOR)
    if uploaded_by_user_id is not None:
        await db.flush()
        await media_service.copy_media(
            db, storage, owner_party_id, organization.party_id, uploaded_by_user_id
        )
    await db.commit()
    return organization


async def update_organization(
    db: AsyncSession,
    organization_id: uuid.UUID,
    owner_party_id: uuid.UUID,
    data: UpdateOrganizationRequest,
) -> Organization:
    """Only the Organization's own OWNER may update it — enforced here,
    not by the coarse matrix, per `standards/backend/security.md`. Applies
    only the fields the request carried (`model_fields_set`): omitted =
    unchanged, explicit `null` = cleared (schema rejects `null` where a
    field can't be cleared)."""
    organization = await get_organization(db, organization_id)
    own = await get_own_organization(db, owner_party_id)
    if own is None or own.id != organization.id:
        raise AccessDeniedException("You do not own this Organization")

    # Moderate before any assignment so a rejected text leaves no partial write.
    if "name" in data.model_fields_set:
        await check_text(TextField.ORGANIZATION_NAME, data.name, organization.name)
    if "description" in data.model_fields_set:
        await check_text(
            TextField.ORGANIZATION_DESCRIPTION, data.description, organization.description
        )
    for field in data.model_fields_set:
        setattr(organization, field, getattr(data, field))
    await db.commit()
    await db.refresh(organization)
    return organization


# --- OrganizationRole ------------------------------------------------------------


async def get_or_create_active_organization_role(
    db: AsyncSession, party_id: uuid.UUID, role_type: OrganizationRoleType
) -> OrganizationRole:
    """The same active role instance is reused across repeat grants for the
    same party — a role is a standing capacity, not a per-Organization
    record (mirrors `app.groups.service.get_or_create_active_group_role`)."""
    existing = (
        await db.execute(
            select(OrganizationRole).where(
                OrganizationRole.party_id == party_id,
                OrganizationRole.role_type == role_type,
                OrganizationRole.valid_to.is_(None),
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        return existing
    role = OrganizationRole(
        party_id=party_id, role_type=role_type, valid_from=date.today(), valid_to=None
    )
    db.add(role)
    await db.flush()
    return role
