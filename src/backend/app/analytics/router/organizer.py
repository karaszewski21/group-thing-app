"""`GET /api/groups/{group_id}/stats` — one group's stats for its active
organizer (matrix row 97, READ; the leadership check lives in the read)."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core import clock
from app.core.auth_deps import Principal, require_any
from app.core.cache_headers import set_personalised_cache_headers
from app.db import get_db

from ..application import reads
from ..schemas import GroupStatsResponse

router = APIRouter(tags=["analytics"])


@router.get("/api/groups/{group_id}/stats", response_model=GroupStatsResponse)
async def get_group_stats(
    group_id: uuid.UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
    response: Response,
    principal: Annotated[Principal, Depends(require_any("READ"))],
) -> GroupStatsResponse:
    """With analytics off every key but `enabled` is null and nothing is
    read, not even the group."""
    if settings.analytics_enabled:
        stats = await reads.group_stats(
            db, group_id=group_id, username=principal.username, now=clock.local_now()
        )
    else:
        stats = reads.disabled_group_stats()
    set_personalised_cache_headers(response, principal)
    return stats
