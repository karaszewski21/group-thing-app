"""`/api/admin/chat-reports` and `/api/admin/chat-bans`: the ADMIN chat
moderation queue and bans list (authorization matrix row 94)."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import Principal, require_any
from app.db import get_db

from . import service
from .schemas import ChatBanResponse, ChatReportCountResponse, ChatReportList, ChatReportTab

router = APIRouter(prefix="/api/admin", tags=["messaging"])

DbSession = Annotated[AsyncSession, Depends(get_db)]
AdminPrincipal = Annotated[Principal, Depends(require_any("ADMIN"))]


@router.get("/chat-reports", response_model=ChatReportList)
async def list_reports(
    db: DbSession,
    _principal: AdminPrincipal,
    report_status: Annotated[ChatReportTab, Query(alias="status")] = "NEW",
) -> ChatReportList:
    """The 100 newest reports of the tab: NEW, or RESOLVED (banned and
    dismissed), with the counts of both tabs."""
    return await service.list_reports(db, report_status)


# Declared before the `/chat-reports/{report_id}/…` routes.
@router.get("/chat-reports/count", response_model=ChatReportCountResponse)
async def count_new_reports(db: DbSession, _principal: AdminPrincipal) -> ChatReportCountResponse:
    return ChatReportCountResponse(count=await service.count_new_reports(db))


@router.post("/chat-reports/{report_id}/ban", status_code=status.HTTP_204_NO_CONTENT)
async def ban_from_report(report_id: uuid.UUID, db: DbSession, principal: AdminPrincipal) -> None:
    await service.ban_from_report(db, principal, report_id)


@router.post("/chat-reports/{report_id}/dismiss", status_code=status.HTTP_204_NO_CONTENT)
async def dismiss_report(report_id: uuid.UUID, db: DbSession, principal: AdminPrincipal) -> None:
    await service.dismiss_report(db, principal, report_id)


@router.get("/chat-bans", response_model=list[ChatBanResponse])
async def list_bans(db: DbSession, _principal: AdminPrincipal) -> list[ChatBanResponse]:
    return await service.list_bans(db)


@router.delete("/chat-bans/{party_id}", status_code=status.HTTP_204_NO_CONTENT)
async def unban(party_id: uuid.UUID, db: DbSession, principal: AdminPrincipal) -> None:
    await service.unban(db, principal, party_id)
