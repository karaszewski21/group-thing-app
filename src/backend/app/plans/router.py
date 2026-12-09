"""`/api/admin/plans` routes, mounted by `app.main`: ADMIN-only (matrix
row 89)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import Principal, require_any
from app.db import get_db

from . import service
from .schemas import PlansResponse, PlansUpdateRequest

router = APIRouter(prefix="/api/admin/plans", tags=["plans"])

DbSession = Annotated[AsyncSession, Depends(get_db)]
AdminPrincipal = Annotated[Principal, Depends(require_any("ADMIN"))]


@router.get("", response_model=PlansResponse)
async def get_plans(db: DbSession, _principal: AdminPrincipal) -> PlansResponse:
    return service.plans_response(await service.load_plans(db))


@router.put("", response_model=PlansResponse)
async def update_plans(
    body: PlansUpdateRequest, db: DbSession, _principal: AdminPrincipal
) -> PlansResponse:
    return service.plans_response(await service.update_plans(db, body))
