"""Messaging reads, the keyset message cursor, and the Core hot-row
statements of the send and read paths.

The send path is serialized per conversation: `lock_conversation_for_send`
takes the row lock and `insert_message` stamps `created_at` strictly after
the conversation's `last_message_at`, so `(created_at, id)` order equals
commit order and an `after=` poll never skips a committed row.
The ORM `Conversation` instance is never modified on those paths:
`bump_last_message_at` and `upsert_read_marker` are Core statements that set
`updated_at` themselves, since it has no column default.

The inbox and unread aggregates take the caller's audience as plain id sets
(from `groups_acl.get_chat_audience_for_party` and
`events_acl.list_chat_event_ids_for_party`) and the archive cutoff, and are
one statement each, whatever the row count. A conversation is archived when
`greatest(last_message_at, reopened_at, created_at)` is older than the
cutoff; the inbox is keyset-paginated on
`activity_at = greatest(last_message_at, reopened_at)` then `id`."""

from __future__ import annotations

import uuid
from collections.abc import Collection
from datetime import datetime, timedelta
from typing import Any, Literal, NamedTuple, cast

from sqlalchemy import (
    ColumnElement,
    SQLColumnExpression,
    and_,
    column,
    delete,
    exists,
    func,
    literal,
    or_,
    select,
    table,
    true,
    tuple_,
    update,
)
from sqlalchemy.dialects.postgresql import UUID, insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from ..models import (
    ChatBan,
    ChatReport,
    ChatReportReason,
    ChatReportStatus,
    Conversation,
    ConversationKind,
    ConversationRead,
    Message,
    PartyBlock,
)

PAGE_SIZE = 50
INBOX_PAGE_SIZE = 20
REPORT_SNAPSHOT_SIZE = 20
_ONE_MICROSECOND = timedelta(microseconds=1)
ONE_TO_ONE_KINDS = (ConversationKind.ITEM, ConversationKind.TERM_ORG)

# An ad-hoc Core table ref: the report path only locks the reporter's row.
_parties = table("parties", column("id", UUID(as_uuid=True)))

# "BY_ME": the caller blocked the other party; "BY_OTHER": the other way.
BlockDirection = Literal["BY_ME", "BY_OTHER"]


class InboxRow(NamedTuple):
    conversation: Conversation
    unread_count: int
    activity_at: datetime


async def get_conversation(db: AsyncSession, conversation_id: uuid.UUID) -> Conversation | None:
    """`populate_existing`: the Core bump does not touch identity-map
    instances, so a cached row is refreshed rather than returned stale."""
    return await db.get(Conversation, conversation_id, populate_existing=True)


async def find_item_conversation(
    db: AsyncSession, item_id: uuid.UUID, asker_party_id: uuid.UUID, owner_party_id: uuid.UUID
) -> Conversation | None:
    result = await db.execute(
        select(Conversation).where(
            Conversation.kind == ConversationKind.ITEM,
            Conversation.item_id == item_id,
            Conversation.asker_party_id == asker_party_id,
            Conversation.owner_party_id == owner_party_id,
        )
    )
    return result.scalar_one_or_none()


async def find_term_org_conversation(
    db: AsyncSession,
    term_id: uuid.UUID,
    asker_party_id: uuid.UUID,
    owner_party_id: uuid.UUID | None,
) -> Conversation | None:
    """The `(term, asker, owner)` thread; with no owner, the asker's newest
    thread on the term whoever its organizer was."""
    query = select(Conversation).where(
        Conversation.kind == ConversationKind.TERM_ORG,
        Conversation.term_id == term_id,
        Conversation.asker_party_id == asker_party_id,
    )
    if owner_party_id is not None:
        query = query.where(Conversation.owner_party_id == owner_party_id)
    result = await db.execute(query.order_by(Conversation.created_at.desc()).limit(1))
    return result.scalar_one_or_none()


async def find_group_conversation(db: AsyncSession, group_id: uuid.UUID) -> Conversation | None:
    result = await db.execute(
        select(Conversation).where(
            Conversation.kind == ConversationKind.GROUP, Conversation.group_id == group_id
        )
    )
    return result.scalar_one_or_none()


async def find_term_conversation(db: AsyncSession, term_id: uuid.UUID) -> Conversation | None:
    result = await db.execute(
        select(Conversation).where(
            Conversation.kind == ConversationKind.TERM, Conversation.term_id == term_id
        )
    )
    return result.scalar_one_or_none()


async def find_event_conversation(db: AsyncSession, event_id: uuid.UUID) -> Conversation | None:
    result = await db.execute(
        select(Conversation).where(
            Conversation.kind == ConversationKind.EVENT, Conversation.event_id == event_id
        )
    )
    return result.scalar_one_or_none()


async def get_message_anchor(
    db: AsyncSession, conversation_id: uuid.UUID, message_id: uuid.UUID
) -> Message | None:
    """The message only when it belongs to `conversation_id`; `None` for an
    unknown id or one from another conversation."""
    result = await db.execute(
        select(Message).where(Message.id == message_id, Message.conversation_id == conversation_id)
    )
    return result.scalar_one_or_none()


async def list_messages_page(
    db: AsyncSession,
    conversation_id: uuid.UUID,
    *,
    before: Message | None = None,
    after: Message | None = None,
) -> tuple[list[Message], bool]:
    """Up to `PAGE_SIZE` messages ascending by `(created_at, id)`, plus
    `has_more` from the extra row. No cursor: the newest page, `has_more`
    meaning older ones exist. `before`: the page immediately older than the
    anchor. `after`: the strictly newer page, `has_more` meaning more newer
    ones exist. Anchors come from `get_message_anchor`."""
    stmt = select(Message).where(Message.conversation_id == conversation_id).limit(PAGE_SIZE + 1)
    if after is not None:
        stmt = stmt.where(
            tuple_(Message.created_at, Message.id)
            > tuple_(literal(after.created_at), literal(after.id))
        ).order_by(Message.created_at, Message.id)
        rows = list(await db.scalars(stmt))
        return rows[:PAGE_SIZE], len(rows) > PAGE_SIZE
    if before is not None:
        stmt = stmt.where(
            tuple_(Message.created_at, Message.id)
            < tuple_(literal(before.created_at), literal(before.id))
        )
    stmt = stmt.order_by(Message.created_at.desc(), Message.id.desc())
    rows = list(await db.scalars(stmt))
    return rows[:PAGE_SIZE][::-1], len(rows) > PAGE_SIZE


async def lock_conversation_for_send(
    db: AsyncSession, conversation_id: uuid.UUID
) -> datetime | None:
    """`SELECT last_message_at … FOR UPDATE`: serializes sends to one
    conversation until the transaction ends."""
    return await db.scalar(
        select(Conversation.last_message_at)
        .where(Conversation.id == conversation_id)
        .with_for_update()
    )


async def insert_message(
    db: AsyncSession,
    conversation_id: uuid.UUID,
    sender_party_id: uuid.UUID,
    body: str,
    last_message_at: datetime | None,
) -> Message:
    """`last_message_at` is the value read under `lock_conversation_for_send`;
    `created_at` is `max(utcnow, last_message_at + 1µs)`, strictly increasing
    within the conversation."""
    created_at = datetime.utcnow()
    if last_message_at is not None:
        created_at = max(created_at, last_message_at + _ONE_MICROSECOND)
    message = Message(
        conversation_id=conversation_id,
        sender_party_id=sender_party_id,
        body=body,
        created_at=created_at,
    )
    db.add(message)
    await db.flush()
    return message


async def bump_last_message_at(db: AsyncSession, conversation_id: uuid.UUID, at: datetime) -> None:
    """`last_message_at = GREATEST(coalesce(last_message_at, :at), :at)`."""
    await db.execute(
        update(Conversation)
        .where(Conversation.id == conversation_id)
        .values(
            last_message_at=func.greatest(func.coalesce(Conversation.last_message_at, at), at),
            updated_at=at,
        )
        .execution_options(synchronize_session=False)
    )


async def reopen(db: AsyncSession, conversation_id: uuid.UUID, cutoff: datetime) -> None:
    """`reopened_at = utcnow` only while the conversation is still archived,
    so concurrent reopens are a single effective write."""
    now = datetime.utcnow()
    await db.execute(
        update(Conversation)
        .where(Conversation.id == conversation_id, archived_clause(cutoff))
        .values(reopened_at=now, updated_at=now)
        .execution_options(synchronize_session=False)
    )


async def is_party_banned(db: AsyncSession, party_id: uuid.UUID) -> bool:
    return bool(await db.scalar(select(exists().where(ChatBan.party_id == party_id))))


async def block_direction(
    db: AsyncSession, me: uuid.UUID, other: uuid.UUID
) -> BlockDirection | None:
    return (await block_directions(db, me, [other])).get(other)


async def block_directions(
    db: AsyncSession, me: uuid.UUID, others: Collection[uuid.UUID]
) -> dict[uuid.UUID, BlockDirection]:
    """The block between the caller and each of `others`, one statement (none
    for empty input). The caller's own block wins when both exist."""
    if not others:
        return {}
    ids = list(others)
    rows = await db.execute(
        select(PartyBlock.blocker_party_id, PartyBlock.blocked_party_id).where(
            or_(
                and_(PartyBlock.blocker_party_id == me, PartyBlock.blocked_party_id.in_(ids)),
                and_(PartyBlock.blocked_party_id == me, PartyBlock.blocker_party_id.in_(ids)),
            )
        )
    )
    directions: dict[uuid.UUID, BlockDirection] = {}
    for blocker, blocked in rows.tuples():
        if blocker == me:
            directions[blocked] = "BY_ME"
        else:
            directions.setdefault(blocker, "BY_OTHER")
    return directions


async def insert_block(db: AsyncSession, blocker: uuid.UUID, blocked: uuid.UUID) -> None:
    now = datetime.utcnow()
    await db.execute(
        insert(PartyBlock)
        .values(
            id=uuid.uuid4(),
            blocker_party_id=blocker,
            blocked_party_id=blocked,
            created_at=now,
            updated_at=now,
        )
        .on_conflict_do_nothing(
            index_elements=[PartyBlock.blocker_party_id, PartyBlock.blocked_party_id]
        )
    )


async def delete_block(db: AsyncSession, blocker: uuid.UUID, blocked: uuid.UUID) -> None:
    await db.execute(
        delete(PartyBlock).where(
            PartyBlock.blocker_party_id == blocker, PartyBlock.blocked_party_id == blocked
        )
    )


async def list_blocks(db: AsyncSession, blocker: uuid.UUID) -> list[PartyBlock]:
    """The caller's blocks, newest first."""
    result = await db.scalars(
        select(PartyBlock)
        .where(PartyBlock.blocker_party_id == blocker)
        .order_by(PartyBlock.created_at.desc(), PartyBlock.id.desc())
    )
    return list(result)


async def lock_party(db: AsyncSession, party_id: uuid.UUID) -> None:
    """`FOR NO KEY UPDATE` on a party row: serialises one reporter's reports,
    or the admin actions on one reported person's reports, without blocking
    inserts that reference the party."""
    await db.execute(
        select(_parties.c.id).where(_parties.c.id == party_id).with_for_update(key_share=True)
    )


async def has_report_since(
    db: AsyncSession, reporter: uuid.UUID, reported: uuid.UUID, since: datetime
) -> bool:
    return bool(
        await db.scalar(
            select(
                exists().where(
                    ChatReport.reporter_party_id == reporter,
                    ChatReport.reported_party_id == reported,
                    ChatReport.created_at > since,
                )
            )
        )
    )


async def report_snapshot(
    db: AsyncSession, conversation_id: uuid.UUID, sender: uuid.UUID
) -> list[dict[str, Any]]:
    """The sender's last `REPORT_SNAPSHOT_SIZE` messages in the
    conversation, oldest first, as JSON-ready `{body, created_at}`."""
    rows = await db.execute(
        select(Message.body, Message.created_at)
        .where(Message.conversation_id == conversation_id, Message.sender_party_id == sender)
        .order_by(Message.created_at.desc(), Message.id.desc())
        .limit(REPORT_SNAPSHOT_SIZE)
    )
    return [
        {"body": body, "created_at": created_at.isoformat()}
        for body, created_at in reversed(rows.all())
    ]


async def insert_report(
    db: AsyncSession,
    *,
    reporter: uuid.UUID,
    reported: uuid.UUID,
    conversation_id: uuid.UUID,
    reason: ChatReportReason,
    comment: str | None,
    snapshot: list[dict[str, Any]],
) -> uuid.UUID:
    report = ChatReport(
        reporter_party_id=reporter,
        reported_party_id=reported,
        conversation_id=conversation_id,
        reason=reason,
        comment=comment,
        snapshot=snapshot,
    )
    db.add(report)
    await db.flush()
    return cast(uuid.UUID, report.id)


def _reports_against(party_id: SQLColumnExpression[uuid.UUID]) -> ColumnElement[int]:
    """Every report against `party_id`, whatever its status (correlated)."""
    against = aliased(ChatReport)
    return (
        select(func.count())
        .select_from(against)
        .where(against.reported_party_id == party_id)
        .scalar_subquery()
    )


async def list_reports(
    db: AsyncSession, statuses: Collection[ChatReportStatus], limit: int
) -> list[tuple[ChatReport, int]]:
    """The newest `limit` reports in `statuses`, each with the number of
    reports against its reported person; one statement."""
    rows = await db.execute(
        select(ChatReport, _reports_against(ChatReport.reported_party_id))
        .where(ChatReport.status.in_(list(statuses)))
        .order_by(ChatReport.created_at.desc(), ChatReport.id.desc())
        .limit(limit)
    )
    return [(report, count) for report, count in rows.tuples()]


async def count_reports_by_resolution(db: AsyncSession) -> tuple[int, int]:
    """`(new, resolved)` over all reports, one statement."""
    is_new = ChatReport.status == ChatReportStatus.NEW
    row = (
        await db.execute(
            select(
                func.count().filter(is_new),
                func.count().filter(~is_new),
            ).select_from(ChatReport)
        )
    ).one()
    return int(row[0]), int(row[1])


async def get_report_reported_party_id(db: AsyncSession, report_id: uuid.UUID) -> uuid.UUID | None:
    """The report's reported person, unlocked (it never changes)."""
    reported: uuid.UUID | None = await db.scalar(
        select(ChatReport.reported_party_id).where(ChatReport.id == report_id)
    )
    return reported


async def lock_report(
    db: AsyncSession, report_id: uuid.UUID
) -> tuple[uuid.UUID, ChatReportStatus] | None:
    """`(reported_party_id, status)` of the report, row-locked `FOR UPDATE`."""
    row = (
        await db.execute(
            select(ChatReport.reported_party_id, ChatReport.status)
            .where(ChatReport.id == report_id)
            .with_for_update()
        )
    ).one_or_none()
    return None if row is None else (row[0], row[1])


async def resolve_reports(
    db: AsyncSession,
    where: ColumnElement[bool],
    status: ChatReportStatus,
    resolved_by: uuid.UUID,
) -> None:
    """Moves the NEW reports matching `where` to `status`."""
    now = datetime.utcnow()
    await db.execute(
        update(ChatReport)
        .where(where, ChatReport.status == ChatReportStatus.NEW)
        .values(status=status, resolved_at=now, resolved_by_party_id=resolved_by, updated_at=now)
    )


async def insert_ban(
    db: AsyncSession, party_id: uuid.UUID, report_id: uuid.UUID, created_by: uuid.UUID
) -> None:
    now = datetime.utcnow()
    await db.execute(
        insert(ChatBan)
        .values(
            id=uuid.uuid4(),
            party_id=party_id,
            report_id=report_id,
            created_by_party_id=created_by,
            created_at=now,
            updated_at=now,
        )
        .on_conflict_do_nothing(index_elements=[ChatBan.party_id])
    )


async def delete_ban(db: AsyncSession, party_id: uuid.UUID) -> None:
    await db.execute(delete(ChatBan).where(ChatBan.party_id == party_id))


async def list_bans(
    db: AsyncSession, limit: int
) -> list[tuple[ChatBan, ChatReportReason | None, int]]:
    """The newest `limit` bans with the reason of the report that caused
    each (`None` once that report is gone) and the number of reports
    against the person; one statement."""
    rows = await db.execute(
        select(ChatBan, ChatReport.reason, _reports_against(ChatBan.party_id))
        .outerjoin(ChatReport, ChatReport.id == ChatBan.report_id)
        .order_by(ChatBan.created_at.desc(), ChatBan.id.desc())
        .limit(limit)
    )
    return [(ban, reason, count) for ban, reason, count in rows.tuples()]


async def upsert_read_marker(
    db: AsyncSession, conversation_id: uuid.UUID, party_id: uuid.UUID, read_at: datetime
) -> None:
    """Moves the party's `last_read_at` forward to `read_at`, never back."""
    now = datetime.utcnow()
    stmt = insert(ConversationRead).values(
        id=uuid.uuid4(),
        conversation_id=conversation_id,
        party_id=party_id,
        last_read_at=read_at,
        created_at=now,
        updated_at=now,
    )
    await db.execute(
        stmt.on_conflict_do_update(
            index_elements=[ConversationRead.conversation_id, ConversationRead.party_id],
            set_={
                "last_read_at": func.greatest(
                    ConversationRead.last_read_at, stmt.excluded.last_read_at
                ),
                "updated_at": now,
            },
        )
    )


def _audience_filter(
    party_id: uuid.UUID,
    led_group_ids: Collection[uuid.UUID],
    member_group_ids: Collection[uuid.UUID],
    attended_term_ids: Collection[uuid.UUID],
    event_ids: Collection[uuid.UUID],
) -> ColumnElement[bool]:
    """ITEM and TERM_ORG chats are their asker's and owner's. EVENT chats are
    matched only when the caller has any (authored or actively attended)
    events."""
    clauses: list[ColumnElement[bool]] = [
        and_(
            Conversation.kind.in_(ONE_TO_ONE_KINDS),
            or_(
                Conversation.asker_party_id == party_id,
                Conversation.owner_party_id == party_id,
            ),
        ),
        and_(
            Conversation.kind == ConversationKind.GROUP,
            Conversation.group_id.in_([*led_group_ids, *member_group_ids]),
        ),
        and_(
            Conversation.kind == ConversationKind.TERM,
            or_(
                Conversation.term_id.in_(list(attended_term_ids)),
                Conversation.group_id.in_(list(led_group_ids)),
            ),
        ),
    ]
    if event_ids:
        clauses.append(
            and_(
                Conversation.kind == ConversationKind.EVENT,
                Conversation.event_id.in_(list(event_ids)),
            )
        )
    return or_(*clauses)


def _unread_join(party_id: uuid.UUID) -> tuple[ColumnElement[bool], ColumnElement[bool]]:
    """Join conditions for the caller's read row and the messages unread by
    the caller: newer than the marker (or no marker) and not sent by them."""
    read_on = and_(
        ConversationRead.conversation_id == Conversation.id,
        ConversationRead.party_id == party_id,
    )
    unread_on = and_(
        Message.conversation_id == Conversation.id,
        Message.sender_party_id != party_id,
        or_(
            ConversationRead.last_read_at.is_(None),
            Message.created_at > ConversationRead.last_read_at,
        ),
    )
    return read_on, unread_on


def activity_at() -> ColumnElement[datetime]:
    """The inbox sort key; never NULL for listed rows (`last_message_at` is
    set)."""
    return func.greatest(Conversation.last_message_at, Conversation.reopened_at)


def archived_clause(cutoff: datetime) -> ColumnElement[bool]:
    return (
        func.greatest(
            Conversation.last_message_at, Conversation.reopened_at, Conversation.created_at
        )
        < cutoff
    )


async def select_inbox_rows(
    db: AsyncSession,
    party_id: uuid.UUID,
    led_group_ids: Collection[uuid.UUID],
    member_group_ids: Collection[uuid.UUID],
    attended_term_ids: Collection[uuid.UUID],
    event_ids: Collection[uuid.UUID] = (),
    *,
    cutoff: datetime,
    archived: bool = False,
    cursor: tuple[datetime, uuid.UUID] | None = None,
    limit: int = INBOX_PAGE_SIZE + 1,
) -> list[InboxRow]:
    """The caller's active (or archived) conversations that have a message,
    by `(activity_at, id)` descending and strictly below `cursor`, each with
    its exact unread count and its `activity_at` (the cursor value) — one
    statement."""
    read_on, unread_on = _unread_join(party_id)
    archive = archived_clause(cutoff)
    stmt = (
        select(Conversation, func.count(Message.id), activity_at())
        .outerjoin(ConversationRead, read_on)
        .outerjoin(Message, unread_on)
        .where(
            _audience_filter(
                party_id, led_group_ids, member_group_ids, attended_term_ids, event_ids
            ),
            Conversation.last_message_at.is_not(None),
            archive if archived else ~archive,
        )
    )
    if cursor is not None:
        stmt = stmt.where(
            tuple_(activity_at(), Conversation.id) < tuple_(literal(cursor[0]), literal(cursor[1]))
        )
    result = await db.execute(
        stmt.group_by(Conversation.id)
        .order_by(activity_at().desc(), Conversation.id.desc())
        .limit(limit)
        .execution_options(populate_existing=True)
    )
    return [InboxRow(*row) for row in result.tuples()]


async def sum_unread(
    db: AsyncSession,
    party_id: uuid.UUID,
    led_group_ids: Collection[uuid.UUID],
    member_group_ids: Collection[uuid.UUID],
    attended_term_ids: Collection[uuid.UUID],
    event_ids: Collection[uuid.UUID] = (),
    *,
    cutoff: datetime,
) -> int:
    """Exact unread total over every accessible active conversation,
    read-only ones included, archived ones left out, with no LIMIT — one
    statement."""
    return await _count_unread_where(
        db,
        party_id,
        and_(
            _audience_filter(
                party_id, led_group_ids, member_group_ids, attended_term_ids, event_ids
            ),
            ~archived_clause(cutoff),
        ),
    )


async def count_unread(db: AsyncSession, conversation_id: uuid.UUID, party_id: uuid.UUID) -> int:
    """One conversation's unread count for the caller (`GET /{id}`)."""
    return await _count_unread_where(db, party_id, Conversation.id == conversation_id)


async def _count_unread_where(
    db: AsyncSession, party_id: uuid.UUID, conversations: ColumnElement[bool]
) -> int:
    read_on, unread_on = _unread_join(party_id)
    total = await db.scalar(
        select(func.count(Message.id))
        .select_from(Conversation)
        .outerjoin(ConversationRead, read_on)
        .join(Message, unread_on)
        .where(conversations)
    )
    return total or 0


async def last_messages_for(
    db: AsyncSession, conversation_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, Message]:
    """The newest message of each conversation: one statement with a
    `LATERAL … LIMIT 1` per conversation (a backward scan of
    `ix_messages_conversation_id_created_at_id`), none for empty input."""
    if not conversation_ids:
        return {}
    newest = (
        select(Message)
        .where(Message.conversation_id == Conversation.id)
        .order_by(Message.created_at.desc(), Message.id.desc())
        .limit(1)
        .lateral()
    )
    rows = await db.scalars(
        select(aliased(Message, newest))
        .select_from(Conversation)
        .join(newest, true())
        .where(Conversation.id.in_(list(conversation_ids)))
    )
    return {message.conversation_id: message for message in rows}
