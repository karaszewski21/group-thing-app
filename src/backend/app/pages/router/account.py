"""`GET /api/plans/me`, `GET /api/organizations/mine/stats` and
`GET /api/admin/organizations/{slug}/stats`: the caller's plan and the
private Organization stats. Personal answers, so `private, no-store`."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import Principal, require_any
from app.core.cache_headers import set_personalised_cache_headers
from app.db import get_db

from ..application import account_reads
from ..schemas import MyPlanResponse, OrganizationOwnerStatsResponse

router = APIRouter(tags=["pages"])

DbSession = Annotated[AsyncSession, Depends(get_db)]
LoginPrincipal = Annotated[Principal, Depends(require_any("READ"))]
ReadPrincipal = Annotated[Principal, Depends(require_any("READ", "mcp:read"))]
AdminPrincipal = Annotated[Principal, Depends(require_any("ADMIN"))]


@router.get("/api/plans/me", response_model=MyPlanResponse)
async def get_my_plan(
    db: DbSession, response: Response, principal: LoginPrincipal
) -> MyPlanResponse:
    """`AUTHORIZATION_MATRIX` row 90: login READ only, no `mcp:*`."""
    plan = await account_reads.my_plan(db, principal)
    set_personalised_cache_headers(response, principal)
    return plan


@router.get("/api/organizations/mine/stats", response_model=OrganizationOwnerStatsResponse)
async def get_my_organization_stats(
    db: DbSession,
    response: Response,
    principal: ReadPrincipal,
) -> OrganizationOwnerStatsResponse:
    """Row 49 (`/api/organizations` READ). 404 without an Organization."""
    stats = await account_reads.my_organization_stats(db, principal)
    set_personalised_cache_headers(response, principal)
    return stats


@router.get("/api/admin/organizations/{slug}/stats", response_model=OrganizationOwnerStatsResponse)
async def get_organization_stats_for_admin(
    slug: str,
    db: DbSession,
    response: Response,
    principal: AdminPrincipal,
) -> OrganizationOwnerStatsResponse:
    """Row 91: ADMIN. 404 for an unknown slug."""
    stats = await account_reads.organization_stats_for_admin(db, slug)
    set_personalised_cache_headers(response, principal)
    return stats
