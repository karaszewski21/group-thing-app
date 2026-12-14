"""Anti-corruption layer over `app.analytics`: the ONLY `app.pages` module
that imports it. The Organization page's traffic for the stats reads, `None`
without a statement while `ANALYTICS_ENABLED` is false. It must not import
`..schemas`."""

from __future__ import annotations

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.analytics.application import reads
from app.analytics.schemas import GroupSourceVisitsResponse, OrganizationTrafficResponse
from app.config import settings
from app.core import clock

__all__ = ["GroupSourceVisitsResponse", "OrganizationTrafficResponse", "organization_traffic"]


async def organization_traffic(
    db: AsyncSession, organization_id: uuid.UUID
) -> OrganizationTrafficResponse | None:
    if not settings.analytics_enabled:
        return None
    return await reads.organization_traffic(
        db, organization_id=organization_id, today=clock.local_now().date()
    )
