"""Personal blocks and reports (spec requirements 9–13), both limited to
the 1:1 kinds (ITEM, TERM_ORG).

A block is one-directional and chat-only; block and unblock are single
idempotent statements. A report is written in its own transaction after
moderation: the reporter's Party row lock serialises the ban and 24-hour
re-checks, then the snapshot, the report, the optional block and a
`CHAT_REPORTED` bell to every ADMIN (whose admin-alert mail the batch
notification path stages) commit together."""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core import clock
from app.core.auth_deps import Principal
from app.core.errors import BusinessConflictException
from app.db import mapped_transaction_conflicts
from app.moderation.text_guard import TextField, check_text

from ..infrastructure import notifications_acl, repository, users_acl
from ..models import ChatReportReason
from ..schemas import BlockedPartyResponse
from .access import counterpart_party_id
from .messages import (
    UNKNOWN_SENDER_NAME,
    ReadOnlyConversationException,
    load_accessible,
    sender_names,
)

logger = logging.getLogger(__name__)

MAX_COMMENT_LENGTH = 500
REPORT_WINDOW = timedelta(hours=24)
ADMIN_REPORTS_PATH = "/admin/chat-reports"

REASON_LABELS: dict[ChatReportReason, str] = {
    ChatReportReason.NATARCZYWY: "Natarczywe wiadomości",
    ChatReportReason.BOT: "Bot / konto automatyczne",
    ChatReportReason.SPAM: "Spam lub oszustwo",
}


class NotOneToOneBlockException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("Blokować można tylko w rozmowach prywatnych.")


class NotOneToOneReportException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("Zgłaszać można tylko rozmowy prywatne.")


class AlreadyReportedException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__(
            "Ta osoba została już przez Ciebie zgłoszona — administrator się tym zajmie."
        )


async def _one_to_one_counterpart(
    db: AsyncSession,
    principal: Principal,
    conversation_id: uuid.UUID,
    refusal: type[BusinessConflictException],
) -> tuple[uuid.UUID, uuid.UUID]:
    """`(me, counterpart)`: 404, then 403, then 409 for a chat that is not
    1:1."""
    me, conversation, _ = await load_accessible(db, principal, conversation_id)
    if conversation.kind not in repository.ONE_TO_ONE_KINDS:
        raise refusal()
    return me, counterpart_party_id(conversation, me)


async def block_conversation(
    db: AsyncSession, principal: Principal, conversation_id: uuid.UUID
) -> None:
    me, counterpart = await _one_to_one_counterpart(
        db, principal, conversation_id, NotOneToOneBlockException
    )
    await repository.insert_block(db, me, counterpart)
    await db.commit()


async def unblock_conversation(
    db: AsyncSession, principal: Principal, conversation_id: uuid.UUID
) -> None:
    me, counterpart = await _one_to_one_counterpart(
        db, principal, conversation_id, NotOneToOneBlockException
    )
    await repository.delete_block(db, me, counterpart)
    await db.commit()


async def list_blocks(db: AsyncSession, principal: Principal) -> list[BlockedPartyResponse]:
    me = await users_acl.get_caller_party_id(db, principal)
    blocks = await repository.list_blocks(db, me)
    names = await sender_names(db, {block.blocked_party_id for block in blocks})
    return [
        BlockedPartyResponse(
            party_id=block.blocked_party_id,
            name=names.get(block.blocked_party_id, UNKNOWN_SENDER_NAME),
            created_at=block.created_at,
        )
        for block in blocks
    ]


async def unblock_party(db: AsyncSession, principal: Principal, party_id: uuid.UUID) -> None:
    me = await users_acl.get_caller_party_id(db, principal)
    await repository.delete_block(db, me, party_id)
    await db.commit()


def _clean_comment(comment: str | None) -> str | None:
    text = (comment or "").strip()
    if len(text) > MAX_COMMENT_LENGTH:
        raise ValueError(f"Komentarz może mieć najwyżej {MAX_COMMENT_LENGTH} znaków.")
    return text or None


async def _ensure_may_report(db: AsyncSession, me: uuid.UUID, reported: uuid.UUID) -> None:
    if await repository.is_party_banned(db, me):
        raise ReadOnlyConversationException("CHAT_BANNED")
    if await repository.has_report_since(db, me, reported, datetime.utcnow() - REPORT_WINDOW):
        raise AlreadyReportedException


async def report_conversation(
    db: AsyncSession,
    principal: Principal,
    conversation_id: uuid.UUID,
    reason: ChatReportReason,
    comment: str | None,
    also_block: bool,
) -> uuid.UUID:
    """Allowed whatever the block state; only a ban stops it. The read
    transaction is committed before moderation, so no connection idles in a
    transaction during it."""
    me, reported = await _one_to_one_counterpart(
        db, principal, conversation_id, NotOneToOneReportException
    )
    text = _clean_comment(comment)
    await _ensure_may_report(db, me, reported)
    await db.commit()

    await check_text(TextField.CHAT_REPORT_COMMENT, text)

    async with mapped_transaction_conflicts(db):
        await repository.lock_party(db, me)
        await _ensure_may_report(db, me, reported)
        snapshot = await repository.report_snapshot(db, conversation_id, reported)
        report_id = await repository.insert_report(
            db,
            reporter=me,
            reported=reported,
            conversation_id=conversation_id,
            reason=reason,
            comment=text,
            snapshot=snapshot,
        )
        if also_block:
            await repository.insert_block(db, me, reported)
        name = (await sender_names(db, [reported])).get(reported, UNKNOWN_SENDER_NAME)
        message = clock.fit_notification_message(
            f"Nowe zgłoszenie na czacie: {name} — {REASON_LABELS[reason]}."
        )
        await notifications_acl.create_notifications(
            db,
            [
                notifications_acl.NotificationEntry(
                    party_id=admin,
                    kind=notifications_acl.NotificationKind.CHAT_REPORTED,
                    message=message,
                    link_path=ADMIN_REPORTS_PATH,
                    topic_id=reported,
                )
                for admin in await users_acl.list_admin_party_ids(db)
            ],
        )
        await db.commit()
    logger.info("Chat report created report_id=%s reporter=%s reported=%s", report_id, me, reported)
    return report_id
