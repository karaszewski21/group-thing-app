"""`/api/admin/users`: the ADMIN list of registered accounts (matrix row 98)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import Principal, require_any
from app.core.pagination import Pagination
from app.db import get_db

from . import admin_reads
from .schemas import AdminAccountPage

admin_router = APIRouter(prefix="/api/admin/users", tags=["users"])

DbSession = Annotated[AsyncSession, Depends(get_db)]
AdminPrincipal = Annotated[Principal, Depends(require_any("ADMIN"))]


@admin_router.get("", response_model=AdminAccountPage)
async def list_accounts(
    db: DbSession,
    _principal: AdminPrincipal,
    pagination: Pagination,
    q: Annotated[str | None, Query(max_length=100)] = None,
) -> AdminAccountPage:
    """Newest first; `q` matches the display name or e-mail, case ignored."""
    return await admin_reads.list_accounts(db, q, pagination)
