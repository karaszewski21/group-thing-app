"""Anti-corruption layer over `app.organizations`: the ONLY `app.messaging`
module that imports the organizations vertical. Must not import
`..schemas` (cycle)."""

from __future__ import annotations

import uuid
from collections.abc import Collection
from typing import NamedTuple

from sqlalchemy.ext.asyncio import AsyncSession

from app.groups.domain.organizer_slug import derive_party_slug
from app.organizations.service import get_own_organizations_by_party_ids

__all__ = ["PartyLabel", "list_party_labels"]


class PartyLabel(NamedTuple):
    slug: str
    organization_name: str | None


async def list_party_labels(
    db: AsyncSession, party_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, PartyLabel]:
    """Each party's public-URL prefix — its own Organization slug, else its
    party id (`derive_party_slug`) — and that Organization's name, in one
    statement."""
    organizations = await get_own_organizations_by_party_ids(db, party_ids)
    labels: dict[uuid.UUID, PartyLabel] = {}
    for party_id in party_ids:
        organization = organizations.get(party_id)
        labels[party_id] = PartyLabel(
            slug=derive_party_slug(party_id, organization.slug if organization else None),
            organization_name=organization.name if organization else None,
        )
    return labels
