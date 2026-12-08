"""Anti-corruption layer over `app.organizations`: the ONLY `app.groups`
module that imports the organizations vertical. Resolves a party's own
`Organization` (one or many at once) for Circle slugs, public URL prefixes
and the Organization-first display names (`swap_offers.party_public_refs`
for the swap proposer and the reservation owner, term listers, the personal
pickup owner), without a cross-boundary model or ORM relationship."""

from __future__ import annotations

import uuid
from collections.abc import Collection

from sqlalchemy.ext.asyncio import AsyncSession

from app.organizations import service as organizations_service
from app.organizations.models import Organization

from ..schemas import PublicCircleOrganization

__all__ = [
    "Organization",
    "get_own_organization",
    "get_own_organizations_by_party_ids",
    "public_organization",
]


async def get_own_organization(db: AsyncSession, party_id: uuid.UUID) -> Organization | None:
    return await organizations_service.get_own_organization(db, party_id)


async def get_own_organizations_by_party_ids(
    db: AsyncSession, party_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, Organization]:
    return await organizations_service.get_own_organizations_by_party_ids(db, party_ids)


def public_organization(organization: Organization | None) -> PublicCircleOrganization | None:
    if organization is None:
        return None
    return PublicCircleOrganization(
        name=organization.name,
        primary_color=organization.primary_color,
        accent_color=organization.accent_color,
        palette_preset=organization.palette_preset,
    )
