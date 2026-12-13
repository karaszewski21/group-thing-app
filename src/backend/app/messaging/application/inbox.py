"""The paged inbox and the unread badge, each in a fixed number of statements
whatever the number of conversations: the caller's profile, the audience
(3 for groups, 1 for events), the archive setting, one conversations/unread
statement, then for the inbox the caller's ban, one last-message statement,
one batched block lookup for the page's 1:1 counterparts and one batched
lookup each for item refs, group refs, term refs, event refs, organizers and
profiles. Read-only conversations are listed and counted; archived ones are
listed only in the archive view and never counted."""

from __future__ import annotations

import base64
import binascii
import uuid
from collections.abc import Iterable
from datetime import datetime
from typing import NamedTuple, cast

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import Principal

from ..infrastructure import (
    events_acl,
    groups_acl,
    inventory_acl,
    organizations_acl,
    repository,
    users_acl,
)
from ..models import Conversation, ConversationKind, Message
from ..schemas import (
    ConversationItemRef,
    InboxPage,
    InboxRowResponse,
    InboxView,
    LastMessage,
    ReadOnlyReason,
    UnreadCountResponse,
)
from .access import (
    ArchiveWindow,
    counterpart_party_id,
    last_activity_at,
    load_archive_window,
    read_only_reason,
)
from .conversations import counterpart_label, term_title
from .messages import UNKNOWN_SENDER_NAME

INVALID_CURSOR_MESSAGE = "Nieprawidłowy kursor listy rozmów."


class _Labels(NamedTuple):
    item_refs: dict[uuid.UUID, tuple[str, datetime | None]]
    owners: dict[uuid.UUID, organizations_acl.PartyLabel]
    group_refs: dict[uuid.UUID, tuple[str, groups_acl.GroupVisibility, datetime | None]]
    term_refs: dict[uuid.UUID, tuple[uuid.UUID, datetime]]
    event_refs: dict[uuid.UUID, tuple[str, uuid.UUID]]
    organizers: dict[uuid.UUID, uuid.UUID]
    names: dict[uuid.UUID, str]
    blocks: dict[uuid.UUID, repository.BlockDirection]


class _Context(NamedTuple):
    me: uuid.UUID
    banned: bool
    window: ArchiveWindow


def encode_cursor(activity_at: datetime, conversation_id: uuid.UUID) -> str:
    raw = f"{activity_at.isoformat()}|{conversation_id}".encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str) -> tuple[datetime, uuid.UUID]:
    """The naive-UTC `(activity_at, id)` keyset; anything else, including a
    timezone-aware timestamp, is a 400."""
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode()
        at, conversation_id = raw.split("|")
        activity_at = datetime.fromisoformat(at)
        if activity_at.tzinfo is not None:
            raise ValueError(INVALID_CURSOR_MESSAGE)
        return activity_at, uuid.UUID(conversation_id)
    except (binascii.Error, UnicodeDecodeError, ValueError):
        raise ValueError(INVALID_CURSOR_MESSAGE) from None


async def list_inbox(
    db: AsyncSession, principal: Principal, view: InboxView = "active", cursor: str | None = None
) -> InboxPage:
    keyset = decode_cursor(cursor) if cursor is not None else None
    me = await users_acl.get_caller_party_id(db, principal)
    audience = await groups_acl.get_chat_audience_for_party(db, me)
    event_ids = await events_acl.list_chat_event_ids_for_party(db, me)
    window = await load_archive_window(db)
    rows = await repository.select_inbox_rows(
        db,
        me,
        audience.led_group_ids,
        audience.member_group_ids,
        audience.attended_term_ids,
        event_ids,
        cutoff=window.cutoff,
        archived=view == "archived",
        cursor=keyset,
    )
    page = rows[: repository.INBOX_PAGE_SIZE]
    next_cursor: str | None = None
    if len(rows) > repository.INBOX_PAGE_SIZE:
        last = page[-1]
        next_cursor = encode_cursor(last.activity_at, cast(uuid.UUID, last.conversation.id))
    context = _Context(me, await repository.is_party_banned(db, me), window)
    conversations = [row.conversation for row in page]
    ids = [cast(uuid.UUID, conversation.id) for conversation in conversations]
    last_messages = await repository.last_messages_for(db, ids)
    labels = await _load_labels(db, me, conversations, last_messages.values())
    return InboxPage(
        items=[
            _to_row(row, last_messages[conversation_id], context, labels)
            for row, conversation_id in zip(page, ids, strict=True)
            if conversation_id in last_messages
        ],
        next_cursor=next_cursor,
        archive_after_days=window.days,
    )


async def _load_labels(
    db: AsyncSession,
    me: uuid.UUID,
    conversations: list[Conversation],
    last_messages: Iterable[Message],
) -> _Labels:
    group_ids = {c.group_id for c in conversations if c.group_id is not None}
    counterparts = {
        counterpart_party_id(c, me) for c in conversations if c.kind in repository.ONE_TO_ONE_KINDS
    }
    party_ids = {m.sender_party_id for m in last_messages} | counterparts
    profiles = await users_acl.list_chat_profiles_by_party_ids(db, party_ids)
    return _Labels(
        item_refs=await inventory_acl.list_item_refs(
            db, {c.item_id for c in conversations if c.item_id is not None}
        ),
        owners=await organizations_acl.list_party_labels(
            db, {c.owner_party_id for c in conversations if c.owner_party_id is not None}
        ),
        group_refs=await groups_acl.list_chat_group_refs(db, group_ids),
        term_refs=await groups_acl.list_chat_term_refs(
            db, {c.term_id for c in conversations if c.term_id is not None}
        ),
        event_refs=await events_acl.list_chat_event_refs(
            db, {c.event_id for c in conversations if c.event_id is not None}
        ),
        organizers=await groups_acl.list_current_organizer_party_ids(db, group_ids),
        names={party_id: name for party_id, (name, _) in profiles.items()},
        blocks=await repository.block_directions(db, me, counterparts),
    )


def _to_row(
    row: repository.InboxRow, last: Message, context: _Context, labels: _Labels
) -> InboxRowResponse:
    """Titles and read-only rules match `GET /{id}`."""
    conversation = row.conversation
    me = context.me
    item: ConversationItemRef | None = None
    counterpart_name: str | None = None
    group_name: str | None = None
    term_occurs_on: datetime | None = None
    group_deleted_at: datetime | None = None
    visibility: groups_acl.GroupVisibility | None = None
    organizer: uuid.UUID | None = None
    block: repository.BlockDirection | None = None
    if conversation.kind in repository.ONE_TO_ONE_KINDS:
        assert conversation.owner_party_id is not None
        owner = labels.owners[conversation.owner_party_id]
        counterpart_name = counterpart_label(conversation, me, owner, labels.names)
        block = labels.blocks.get(counterpart_party_id(conversation, me))
    if conversation.kind == ConversationKind.ITEM:
        assert conversation.item_id is not None
        title, deleted_at = labels.item_refs[conversation.item_id]
        item = ConversationItemRef(
            id=conversation.item_id,
            name=title,
            deleted=deleted_at is not None,
            owner_slug=labels.owners[cast(uuid.UUID, conversation.owner_party_id)].slug,
        )
    elif conversation.kind == ConversationKind.EVENT:
        assert conversation.event_id is not None
        title, organizer = labels.event_refs[conversation.event_id]
    else:
        assert conversation.group_id is not None
        group_name, visibility, group_deleted_at = labels.group_refs[conversation.group_id]
        organizer = labels.organizers.get(conversation.group_id)
        title = group_name
        if conversation.kind in (ConversationKind.TERM, ConversationKind.TERM_ORG):
            assert conversation.term_id is not None
            _, occurs_on = labels.term_refs[conversation.term_id]
            term_occurs_on = occurs_on
            if conversation.kind == ConversationKind.TERM:
                title = term_title(occurs_on)
    reason: ReadOnlyReason | None = read_only_reason(
        conversation.kind,
        banned=context.banned,
        group_deleted_at=group_deleted_at,
        group_visibility=visibility,
        thread_owner_party_id=conversation.owner_party_id,
        current_organizer_party_id=organizer,
        block=block,
        last_activity_at=last_activity_at(conversation),
        cutoff=context.window.cutoff,
    )
    return InboxRowResponse(
        id=conversation.id,
        kind=conversation.kind,
        title=title,
        item=item,
        counterpart_name=counterpart_name,
        group_name=group_name,
        term_id=conversation.term_id,
        term_occurs_on=term_occurs_on,
        counterpart_is_organizer=conversation.kind == ConversationKind.TERM_ORG
        and me == conversation.asker_party_id,
        unread_count=row.unread_count,
        read_only_reason=reason,
        last_message=LastMessage(
            body=last.body,
            sender_name=labels.names.get(last.sender_party_id, UNKNOWN_SENDER_NAME),
            is_mine=last.sender_party_id == me,
            sender_is_organizer=last.sender_party_id == organizer,
            created_at=last.created_at,
        ),
    )


async def count_unread(db: AsyncSession, principal: Principal) -> UnreadCountResponse:
    me = await users_acl.get_caller_party_id(db, principal)
    audience = await groups_acl.get_chat_audience_for_party(db, me)
    event_ids = await events_acl.list_chat_event_ids_for_party(db, me)
    window = await load_archive_window(db)
    total = await repository.sum_unread(
        db,
        me,
        audience.led_group_ids,
        audience.member_group_ids,
        audience.attended_term_ids,
        event_ids,
        cutoff=window.cutoff,
    )
    return UnreadCountResponse(count=total)
