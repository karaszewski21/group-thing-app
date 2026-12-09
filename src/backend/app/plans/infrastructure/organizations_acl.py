"""The only `app.organizations` import of `app.plans`: whether a person owns
an active Organization, which decides the plan."""

from __future__ import annotations

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.organizations import service as organizations_service


async def owns_organization(db: AsyncSession, person_party_id: uuid.UUID) -> bool:
    """1 statement for a person without an Organization, 2 for an owner."""
    return await organizations_service.get_own_organization(db, person_party_id) is not None
