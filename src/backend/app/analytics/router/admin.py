"""`GET /api/admin/analytics` — the admin dashboard (matrix row 96, ADMIN)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core import clock
from app.core.auth_deps import Principal, require_any
from app.core.cache_headers import set_personalised_cache_headers
from app.db import get_db

from ..application import reads
from ..schemas import AdminAnalyticsResponse

router = APIRouter(tags=["analytics"])


@router.get("/api/admin/analytics", response_model=AdminAnalyticsResponse)
async def get_admin_analytics(
    db: Annotated[AsyncSession, Depends(get_db)],
    response: Response,
    principal: Annotated[Principal, Depends(require_any("ADMIN"))],
    period: str = "",
) -> AdminAnalyticsResponse:
    """`period` is 7, 30 or 90 days ending yesterday, else 400. With
    analytics off every key but `enabled` is null and nothing is read."""
    if period not in {str(days) for days in reads.PERIODS}:
        raise ValueError(reads.PERIOD_MESSAGE)
    if settings.analytics_enabled:
        overview = await reads.admin_overview(
            db, period=int(period), today=clock.local_now().date()
        )
    else:
        overview = reads.disabled_overview()
    set_personalised_cache_headers(response, principal)
    return overview
