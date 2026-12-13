"""The admin chat moderation queue (spec requirements 14-16): reports by
tab, the NEW count for the nav counter, ban from a report, dismissal, the
bans list and unban.

A ban or a dismissal takes its locks in one order: the reported person's
Party row `FOR NO KEY UPDATE`, then the acted-on report `FOR UPDATE`. Two
admins acting on reports against the same person therefore serialise on the
Party row (no deadlock between a ban's update of every NEW report and another
admin's locked report), and the second one on an already resolved report gets
the 409. A ban resolves every NEW report against the person in the same
transaction; inserting the ban is idempotent (`ON CONFLICT (party_id) DO
NOTHING`), as is unban."""

from __future__ import annotations

import logging
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import Principal
from app.core.errors import BusinessConflictException, EntityNotFoundException
from app.db import mapped_transaction_conflicts

from ..infrastructure import repository, users_acl
from ..models import ChatReport, ChatReportStatus
from ..schemas import (
    ChatBanResponse,
    ChatReportCounts,
    ChatReportList,
    ChatReportResponse,
    ChatReportSnapshotEntry,
    ChatReportTab,
)
from .messages import UNKNOWN_SENDER_NAME, sender_names

logger = logging.getLogger(__name__)

LIST_LIMIT = 100

_TAB_STATUSES: dict[ChatReportTab, tuple[ChatReportStatus, ...]] = {
    "NEW": (ChatReportStatus.NEW,),
    "RESOLVED": (ChatReportStatus.BANNED, ChatReportStatus.DISMISSED),
}


class ReportAlreadyResolvedException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("To zgłoszenie zostało już rozpatrzone.")


async def list_reports(db: AsyncSession, tab: ChatReportTab) -> ChatReportList:
    rows = await repository.list_reports(db, _TAB_STATUSES[tab], LIST_LIMIT)
    new, resolved = await repository.count_reports_by_resolution(db)
    names = await sender_names(
        db,
        {report.reported_party_id for report, _ in rows}
        | {report.reporter_party_id for report, _ in rows},
    )
    return ChatReportList(
        items=[
            ChatReportResponse(
                id=report.id,
                reported_party_id=report.reported_party_id,
                reported_name=names.get(report.reported_party_id, UNKNOWN_SENDER_NAME),
                reports_against_count=against,
                reason=report.reason,
                reporter_name=names.get(report.reporter_party_id, UNKNOWN_SENDER_NAME),
                comment=report.comment,
                status=report.status,
                created_at=report.created_at,
                resolved_at=report.resolved_at,
                snapshot=[ChatReportSnapshotEntry.model_validate(e) for e in report.snapshot],
            )
            for report, against in rows
        ],
        counts=ChatReportCounts(new=new, resolved=resolved),
    )


async def count_new_reports(db: AsyncSession) -> int:
    new, _ = await repository.count_reports_by_resolution(db)
    return new


async def _lock_new_report(db: AsyncSession, report_id: uuid.UUID) -> uuid.UUID:
    """Locks the reported person's Party row, then the report, and returns
    the reported person: 404, then 409 if the report is resolved."""
    reported = await repository.get_report_reported_party_id(db, report_id)
    if reported is None:
        raise EntityNotFoundException("ChatReport", report_id)
    await repository.lock_party(db, reported)
    locked = await repository.lock_report(db, report_id)
    if locked is None:
        raise EntityNotFoundException("ChatReport", report_id)
    if locked[1] != ChatReportStatus.NEW:
        raise ReportAlreadyResolvedException
    return reported


async def ban_from_report(db: AsyncSession, principal: Principal, report_id: uuid.UUID) -> None:
    admin = await users_acl.get_caller_party_id(db, principal)
    async with mapped_transaction_conflicts(db):
        reported = await _lock_new_report(db, report_id)
        await repository.insert_ban(db, reported, report_id, admin)
        await repository.resolve_reports(
            db, ChatReport.reported_party_id == reported, ChatReportStatus.BANNED, admin
        )
        await db.commit()
    logger.info("Chat ban created party=%s report_id=%s admin=%s", reported, report_id, admin)


async def dismiss_report(db: AsyncSession, principal: Principal, report_id: uuid.UUID) -> None:
    admin = await users_acl.get_caller_party_id(db, principal)
    async with mapped_transaction_conflicts(db):
        await _lock_new_report(db, report_id)
        await repository.resolve_reports(
            db, ChatReport.id == report_id, ChatReportStatus.DISMISSED, admin
        )
        await db.commit()
    logger.info("Chat report dismissed report_id=%s admin=%s", report_id, admin)


async def list_bans(db: AsyncSession) -> list[ChatBanResponse]:
    rows = await repository.list_bans(db, LIST_LIMIT)
    names = await sender_names(db, {ban.party_id for ban, _, _ in rows})
    return [
        ChatBanResponse(
            party_id=ban.party_id,
            name=names.get(ban.party_id, UNKNOWN_SENDER_NAME),
            created_at=ban.created_at,
            reason=reason,
            reports_against_count=against,
        )
        for ban, reason, against in rows
    ]


async def unban(db: AsyncSession, principal: Principal, party_id: uuid.UUID) -> None:
    admin = await users_acl.get_caller_party_id(db, principal)
    async with mapped_transaction_conflicts(db):
        await repository.delete_ban(db, party_id)
        await db.commit()
    logger.info("Chat ban lifted party=%s admin=%s", party_id, admin)
