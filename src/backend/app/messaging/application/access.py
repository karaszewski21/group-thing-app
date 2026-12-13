"""Per-request access to a conversation: there is no participant table, so
who may read a chat is computed from current groups and events data,
soft-deleted Circles included. Lookups raise 404 before any 403.

Whether a readable chat is also writable is decided by one pure function,
`read_only_reason`, shared by `GET /{id}`, the send path, the open paths and
the inbox (which feeds it batched inputs)."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from typing import NamedTuple, cast

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AccessDeniedException

from ..infrastructure import events_acl, groups_acl, repository, settings_acl
from ..models import Conversation, ConversationKind
from ..schemas import ReadOnlyReason


class Access(NamedTuple):
    read_only_reason: ReadOnlyReason | None
    organizer_party_id: uuid.UUID | None
    group: groups_acl.Group | None
    term: groups_acl.Term | None
    event: events_acl.Event | None
    archive_after_days: int


class Scope(NamedTuple):
    """What a permitted caller's chat hangs on: the Circle (GROUP, TERM,
    TERM_ORG), the Term, the event, the current organizer (or event author)
    and, for the 1:1 kinds, the other party."""

    kind: ConversationKind
    group: groups_acl.Group | None = None
    term: groups_acl.Term | None = None
    event: events_acl.Event | None = None
    organizer_party_id: uuid.UUID | None = None
    counterpart_party_id: uuid.UUID | None = None


class ArchiveWindow(NamedTuple):
    days: int
    cutoff: datetime


def counterpart_party_id(conversation: Conversation, me: uuid.UUID) -> uuid.UUID:
    """The other party of a 1:1 (ITEM or TERM_ORG) thread."""
    counterpart = (
        conversation.owner_party_id
        if me == conversation.asker_party_id
        else conversation.asker_party_id
    )
    assert counterpart is not None
    return counterpart


def last_activity_at(conversation: Conversation) -> datetime:
    """`greatest(last_message_at, reopened_at, created_at)`, NULLs ignored."""
    return max(
        at
        for at in (conversation.last_message_at, conversation.reopened_at, conversation.created_at)
        if at is not None
    )


def read_only_reason(
    kind: ConversationKind,
    *,
    banned: bool,
    group_deleted_at: datetime | None,
    group_visibility: groups_acl.GroupVisibility | None,
    thread_owner_party_id: uuid.UUID | None,
    current_organizer_party_id: uuid.UUID | None,
    block: repository.BlockDirection | None,
    last_activity_at: datetime | None,
    cutoff: datetime,
) -> ReadOnlyReason | None:
    """The first reason that applies, in a fixed order. `ARCHIVED` is last,
    so "the reason is ARCHIVED" means nothing else blocks writing.
    `last_activity_at` is `None` for a conversation not created yet."""
    if banned:
        return "CHAT_BANNED"
    if group_deleted_at is not None:
        return "GROUP_DELETED"
    if kind == ConversationKind.GROUP and group_visibility == groups_acl.GroupVisibility.PUBLIC:
        return "GROUP_PUBLIC"
    if kind == ConversationKind.TERM_ORG and thread_owner_party_id != current_organizer_party_id:
        return "ORGANIZER_CHANGED"
    if kind in repository.ONE_TO_ONE_KINDS:
        if block == "BY_ME":
            return "BLOCKED_BY_ME"
        if block == "BY_OTHER":
            return "BLOCKED"
    if last_activity_at is not None and last_activity_at < cutoff:
        return "ARCHIVED"
    return None


async def load_archive_window(db: AsyncSession) -> ArchiveWindow:
    """Naive UTC, like every audit timestamp the archive rule compares."""
    days = await settings_acl.read_message_archive_days(db)
    return ArchiveWindow(days, datetime.utcnow() - timedelta(days=days))


async def _organizer_party_id(db: AsyncSession, group_id: uuid.UUID) -> uuid.UUID | None:
    organizers = await groups_acl.list_current_organizer_party_ids(db, [group_id])
    return organizers.get(group_id)


async def group_scope(db: AsyncSession, group: groups_acl.Group, party_id: uuid.UUID) -> Scope:
    """The Circle's active organizer or an active member; otherwise 403."""
    group_id = cast(uuid.UUID, group.id)
    if not await groups_acl.is_in_circle(db, group_id, party_id, include_deleted=True):
        raise AccessDeniedException
    return Scope(
        ConversationKind.GROUP,
        group=group,
        organizer_party_id=await _organizer_party_id(db, group_id),
    )


async def term_scope(db: AsyncSession, term: groups_acl.Term, party_id: uuid.UUID) -> Scope:
    """The active organizer of the Term's Circle or a non-withdrawn
    attendee, whatever the Term's date; otherwise 403."""
    group = await groups_acl.get_group_including_deleted(db, term.circle_group_id)
    allowed = await groups_acl.is_in_circle(
        db, term.circle_group_id, party_id, organizer_only=True, include_deleted=True
    ) or await groups_acl.has_active_attendance(db, cast(uuid.UUID, term.id), party_id)
    if not allowed:
        raise AccessDeniedException
    return Scope(
        ConversationKind.TERM,
        group=group,
        term=term,
        organizer_party_id=await _organizer_party_id(db, term.circle_group_id),
    )


async def event_scope(db: AsyncSession, event: events_acl.Event, party_id: uuid.UUID) -> Scope:
    """The event's author or an active attendee, whatever the event's date;
    otherwise 403."""
    event_id = cast(uuid.UUID, event.id)
    allowed = event.author_party_id == party_id or await events_acl.has_active_attendance(
        db, event_id, party_id
    )
    if not allowed:
        raise AccessDeniedException
    return Scope(ConversationKind.EVENT, event=event, organizer_party_id=event.author_party_id)


async def _one_to_one_scope(
    db: AsyncSession, conversation: Conversation, party_id: uuid.UUID
) -> Scope:
    """An ITEM or TERM_ORG thread belongs to its asker and the owner it was
    opened with, even after an ownership or organizer change."""
    if party_id not in (conversation.asker_party_id, conversation.owner_party_id):
        raise AccessDeniedException
    counterpart = counterpart_party_id(conversation, party_id)
    if conversation.kind == ConversationKind.ITEM:
        return Scope(ConversationKind.ITEM, counterpart_party_id=counterpart)
    assert conversation.group_id is not None and conversation.term_id is not None
    return Scope(
        ConversationKind.TERM_ORG,
        group=await groups_acl.get_group_including_deleted(db, conversation.group_id),
        term=await groups_acl.get_term_any(db, conversation.term_id),
        organizer_party_id=await _organizer_party_id(db, conversation.group_id),
        counterpart_party_id=counterpart,
    )


async def access_for(
    db: AsyncSession, scope: Scope, party_id: uuid.UUID, conversation: Conversation | None
) -> Access:
    """The caller's access once `scope` is permitted: the archive setting, the
    caller's ban and, for 1:1 kinds, the block with the counterpart. A
    TERM_ORG thread not created yet would be owned by the current organizer."""
    window = await load_archive_window(db)
    banned = await repository.is_party_banned(db, party_id)
    block = (
        await repository.block_direction(db, party_id, scope.counterpart_party_id)
        if scope.counterpart_party_id is not None
        else None
    )
    reason = read_only_reason(
        scope.kind,
        banned=banned,
        group_deleted_at=scope.group.deleted_at if scope.group is not None else None,
        group_visibility=scope.group.visibility if scope.group is not None else None,
        thread_owner_party_id=(
            conversation.owner_party_id if conversation is not None else scope.organizer_party_id
        ),
        current_organizer_party_id=scope.organizer_party_id,
        block=block,
        last_activity_at=last_activity_at(conversation) if conversation is not None else None,
        cutoff=window.cutoff,
    )
    return Access(
        reason, scope.organizer_party_id, scope.group, scope.term, scope.event, window.days
    )


async def resolve_scope(db: AsyncSession, conversation: Conversation, party_id: uuid.UUID) -> Scope:
    if conversation.kind in repository.ONE_TO_ONE_KINDS:
        return await _one_to_one_scope(db, conversation, party_id)
    if conversation.kind == ConversationKind.GROUP:
        assert conversation.group_id is not None
        group = await groups_acl.get_group_including_deleted(db, conversation.group_id)
        return await group_scope(db, group, party_id)
    if conversation.kind == ConversationKind.TERM:
        assert conversation.term_id is not None
        term = await groups_acl.get_term_any(db, conversation.term_id)
        return await term_scope(db, term, party_id)
    if conversation.kind == ConversationKind.EVENT:
        assert conversation.event_id is not None
        event = await events_acl.get_event(db, conversation.event_id)
        return await event_scope(db, event, party_id)
    raise AssertionError(f"Unknown conversation kind {conversation.kind}")


async def resolve_access(
    db: AsyncSession, conversation: Conversation, party_id: uuid.UUID
) -> Access:
    """Shared by every `/{id}` endpoint: 403 before the read-only reason."""
    scope = await resolve_scope(db, conversation, party_id)
    return await access_for(db, scope, party_id, conversation)
