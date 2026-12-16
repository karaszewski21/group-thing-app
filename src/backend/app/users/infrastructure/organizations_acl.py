"""Anti-corruption layer over `app.organizations` for the admin account
list: the Organization each person owns, if any."""

from __future__ import annotations

import uuid
from collections.abc import Collection
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.organizations import service as organizations_service


@dataclass(frozen=True)
class OwnedOrganization:
    name: str
    slug: str


async def owned_organizations(
    db: AsyncSession, person_party_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, OwnedOrganization]:
    """One statement; a person without an Organization is absent."""
    organizations = await organizations_service.get_own_organizations_by_party_ids(
        db, person_party_ids
    )
    return {
        party_id: OwnedOrganization(name=organization.name, slug=organization.slug)
        for party_id, organization in organizations.items()
    }
