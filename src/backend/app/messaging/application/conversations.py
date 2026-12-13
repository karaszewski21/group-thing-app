"""Get-or-create for ITEM, TERM_ORG, GROUP, TERM and EVENT conversations
(checks run in a fixed order), `GET /{id}` and `POST /{id}/reopen`, plus the
title rule the inbox shares.

Each open function returns `(response, created)` so the router answers 201
for a new row and 200 for an existing one. An existing archived row is
reopened (`reopen_if_archived`); a banned caller cannot create one, nor can
either side of a block create a 1:1 thread. Inserts run in a savepoint; a
loser of the unique-index race re-selects the winner and returns 200. Only
a new ITEM or TERM_ORG thread opened by its asker is recorded by the rate
limiter; the item owner and the organizer are exempt."""

from __future__ import annotations

import uuid
from collections.abc import Awaitable, Callable, Collection
from datetime import datetime, timedelta
from typing import cast

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import clock
from app.core.auth_deps import Principal
from app.core.errors import (
    AccessDeniedException,
    BusinessConflictException,
    EntityNotFoundException,
)

from ..infrastructure import (
    events_acl,
    groups_acl,
    inventory_acl,
    organizations_acl,
    repository,
    users_acl,
)
from ..models import Conversation, ConversationKind
from ..schemas import ConversationItemRef, ConversationResponse
from .access import (
    Access,
    Scope,
    access_for,
    counterpart_party_id,
    event_scope,
    group_scope,
    resolve_access,
    term_scope,
)
from .messages import ReadOnlyConversationException, load_accessible
from .send_limiter import limiter


def term_title(occurs_on: datetime) -> str:
    return f"Termin: {clock.format_term_day(occurs_on)} {occurs_on:%H:%M}"


def counterpart_label(
    conversation: Conversation,
    me: uuid.UUID,
    owner: organizations_acl.PartyLabel,
    names: dict[uuid.UUID, str],
) -> str | None:
    """A 1:1 thread's other party: the owner's Organization name when the
    other party is the owner and has one, else the profile name."""
    counterpart = counterpart_party_id(conversation, me)
    if counterpart == conversation.owner_party_id and owner.organization_name is not None:
        return owner.organization_name
    return names.get(counterpart)


class OwnItemConversationException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("Nie możesz zapytać o własną rzecz")


class PublicGroupChatException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("Czat grupy jest dostępny tylko w grupach prywatnych")


class InactiveCounterpartyException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("Ta rezerwacja lub propozycja nie jest już aktywna.")


class BlockedByCounterpartException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("Nie możesz rozpocząć rozmowy z tą osobą.")


class NoOrganizerException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("Ta grupa nie ma teraz organizatora.")


class OrganizerAskingException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("Jesteś organizatorem tego terminu.")


class NotAttendingException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("Ta osoba nie jest zapisana na ten termin.")


class NoAccountException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("Ta osoba nie ma konta — nie można do niej napisać.")


async def reopen_if_archived(
    db: AsyncSession, conversation: Conversation, access: Access
) -> tuple[Conversation, Access]:
    """Sets `reopened_at` only when the reason is `ARCHIVED` — the last
    reason, so a banned or blocked chat is never unlocked — and commits.
    Otherwise a no-op."""
    if access.read_only_reason != "ARCHIVED":
        return conversation, access
    conversation_id = cast(uuid.UUID, conversation.id)
    cutoff = datetime.utcnow() - timedelta(days=access.archive_after_days)
    await repository.reopen(db, conversation_id, cutoff)
    await db.commit()
    reopened = await repository.get_conversation(db, conversation_id)
    assert reopened is not None
    return reopened, access._replace(read_only_reason=None)


async def _open_existing(
    db: AsyncSession, conversation: Conversation, me: uuid.UUID, scope: Scope
) -> tuple[ConversationResponse, bool]:
    access = await access_for(db, scope, me, conversation)
    conversation, access = await reopen_if_archived(db, conversation, access)
    return await _to_response(db, conversation, me, access), False


async def _creatable_access(db: AsyncSession, me: uuid.UUID, scope: Scope) -> Access:
    """The access a new conversation would have; 409 for a banned caller
    and, for the 1:1 kinds, for a block either way."""
    access = await access_for(db, scope, me, None)
    if access.read_only_reason in ("CHAT_BANNED", "BLOCKED_BY_ME"):
        raise ReadOnlyConversationException(access.read_only_reason)
    if access.read_only_reason == "BLOCKED":
        raise BlockedByCounterpartException
    return access


async def open_item_conversation(
    db: AsyncSession,
    principal: Principal,
    item_id: uuid.UUID,
    reservation_id: uuid.UUID | None = None,
    proposal_id: uuid.UUID | None = None,
) -> tuple[ConversationResponse, bool]:
    """The asker's thread with the item's owner or, given the owner's open
    reservation or pending swap proposal on the item, the owner's thread
    with that counterparty."""
    me = await users_acl.get_caller_party_id(db, principal)
    item = await inventory_acl.find_item_including_deleted(db, item_id)
    if item is None:
        raise EntityNotFoundException("InventoryItem", item_id)
    owner_party_id = await inventory_acl.get_owner_party_id(db, item)
    if reservation_id is not None or proposal_id is not None:
        if owner_party_id != me:
            if item.deleted_at is not None or not await groups_acl.can_view_item(db, item_id, me):
                raise EntityNotFoundException("InventoryItem", item_id)
            raise AccessDeniedException
        counterparty = await _item_counterparty(db, item_id, reservation_id, proposal_id)
        # The thread the counterparty opens with „Napisz do właściciela”.
        if counterparty == me:
            raise OwnItemConversationException
        return await _open_item_thread(db, item_id, me, asker=counterparty, owner=me)
    if owner_party_id == me:
        raise OwnItemConversationException

    item_deleted = item.deleted_at is not None

    async def ensure_visible() -> None:
        if item_deleted or not await groups_acl.can_view_item(db, item_id, me):
            raise EntityNotFoundException("InventoryItem", item_id)

    return await _open_item_thread(
        db, item_id, me, asker=me, owner=owner_party_id, before_create=ensure_visible
    )


async def _open_item_thread(
    db: AsyncSession,
    item_id: uuid.UUID,
    me: uuid.UUID,
    *,
    asker: uuid.UUID,
    owner: uuid.UUID,
    before_create: Callable[[], Awaitable[None]] | None = None,
) -> tuple[ConversationResponse, bool]:
    """The ITEM thread `(item, asker, owner)` opened by `me`, either side.
    Creating one runs `before_create`, then the creatable-access refusals;
    only the asker's creations count toward the new-conversation limiter."""
    limited = me == asker
    scope = Scope(ConversationKind.ITEM, counterpart_party_id=owner if limited else asker)

    def find() -> Awaitable[Conversation | None]:
        return repository.find_item_conversation(db, item_id, asker, owner)

    existing = await find()
    if existing is not None:
        return await _open_existing(db, existing, me, scope)
    if before_create is not None:
        await before_create()
    access = await _creatable_access(db, me, scope)
    if limited:
        limiter.check_new_conversation(me)
    conversation = Conversation(
        kind=ConversationKind.ITEM, item_id=item_id, asker_party_id=asker, owner_party_id=owner
    )
    existing, created = await _insert_or_reselect(db, conversation, find)
    if created and limited:
        limiter.record_new_conversation(me)
    return await _to_response(db, existing, me, access), created


async def _item_counterparty(
    db: AsyncSession,
    item_id: uuid.UUID,
    reservation_id: uuid.UUID | None,
    proposal_id: uuid.UUID | None,
) -> uuid.UUID:
    """The reserver of an open reservation, or the proposer of a pending
    swap proposal, on this item: unknown 404, otherwise inactive 409."""
    if reservation_id is not None:
        reservation = await inventory_acl.get_reservation(db, reservation_id)
        if reservation.item_id != item_id or reservation.status not in (
            inventory_acl.ReservationStatus.PENDING,
            inventory_acl.ReservationStatus.CONFIRMED,
        ):
            raise InactiveCounterpartyException
        return await users_acl.get_party_id_by_account_user_id(db, reservation.reserved_by_user_id)
    assert proposal_id is not None
    proposal = await groups_acl.get_swap_proposal(db, proposal_id)
    if proposal is None:
        raise EntityNotFoundException("SwapProposal", proposal_id)
    if (
        proposal.listing_item_id != item_id
        or proposal.status != groups_acl.SwapProposalStatus.PROPOSED
    ):
        raise InactiveCounterpartyException
    return proposal.proposer_party_id


async def open_term_org_conversation(
    db: AsyncSession,
    principal: Principal,
    term_id: uuid.UUID,
    party_id: uuid.UUID | None = None,
) -> tuple[ConversationResponse, bool]:
    """The caller asks the Term's current organizer, or the organizer writes
    to the active, account-backed attendee `party_id`. On a soft-deleted
    Circle only an existing thread is returned, read-only."""
    me = await users_acl.get_caller_party_id(db, principal)
    term = await groups_acl.get_term_any(db, term_id)
    group = await groups_acl.get_group_including_deleted(db, term.circle_group_id)
    if group.deleted_at is not None:
        asker, owner = (me, None) if party_id is None else (party_id, me)
        thread = await repository.find_term_org_conversation(db, term_id, asker, owner)
        if thread is None:
            raise EntityNotFoundException("Term", term_id)
        return await _to_response(db, thread, me, await resolve_access(db, thread, me)), False
    organizers = await groups_acl.list_current_organizer_party_ids(db, [term.circle_group_id])
    organizer = organizers.get(term.circle_group_id)
    if party_id is None:
        if group.visibility != groups_acl.GroupVisibility.PUBLIC and not (
            await groups_acl.is_in_circle(db, term.circle_group_id, me)
        ):
            raise EntityNotFoundException("Term", term_id)
        if organizer is None:
            raise NoOrganizerException
        if organizer == me:
            raise OrganizerAskingException
        asker, organizer_party_id, counterpart = me, organizer, organizer
    else:
        if organizer != me:
            raise AccessDeniedException
        if party_id == me or not await groups_acl.has_active_attendance(db, term_id, party_id):
            raise NotAttendingException
        profiles = await users_acl.list_chat_profiles_by_party_ids(db, [party_id])
        if party_id not in profiles or not profiles[party_id][1]:
            raise NoAccountException
        asker, organizer_party_id, counterpart = party_id, me, party_id
    scope = Scope(
        ConversationKind.TERM_ORG,
        group=group,
        term=term,
        organizer_party_id=organizer_party_id,
        counterpart_party_id=counterpart,
    )

    def find() -> Awaitable[Conversation | None]:
        return repository.find_term_org_conversation(db, term_id, asker, organizer_party_id)

    existing = await find()
    if existing is not None:
        return await _open_existing(db, existing, me, scope)
    access = await _creatable_access(db, me, scope)
    asks = party_id is None
    if asks:
        limiter.check_new_conversation(me)
    conversation = Conversation(
        kind=ConversationKind.TERM_ORG,
        term_id=term_id,
        group_id=term.circle_group_id,
        asker_party_id=asker,
        owner_party_id=organizer_party_id,
    )
    existing, created = await _insert_or_reselect(db, conversation, find)
    if created and asks:
        limiter.record_new_conversation(me)
    return await _to_response(db, existing, me, access), created


async def open_group_conversation(
    db: AsyncSession, principal: Principal, group_id: uuid.UUID
) -> tuple[ConversationResponse, bool]:
    me = await users_acl.get_caller_party_id(db, principal)
    group = await groups_acl.get_group_including_deleted(db, group_id)
    scope = await group_scope(db, group, me)

    def find() -> Awaitable[Conversation | None]:
        return repository.find_group_conversation(db, group_id)

    existing = await find()
    if existing is not None:
        return await _open_existing(db, existing, me, scope)
    if group.deleted_at is not None:
        raise EntityNotFoundException("Group", group_id)
    if group.visibility == groups_acl.GroupVisibility.PUBLIC:
        raise PublicGroupChatException
    access = await _creatable_access(db, me, scope)
    conversation = Conversation(kind=ConversationKind.GROUP, group_id=group_id)
    existing, created = await _insert_or_reselect(db, conversation, find)
    return await _to_response(db, existing, me, access), created


async def open_term_conversation(
    db: AsyncSession, principal: Principal, term_id: uuid.UUID
) -> tuple[ConversationResponse, bool]:
    me = await users_acl.get_caller_party_id(db, principal)
    term = await groups_acl.get_term_any(db, term_id)
    scope = await term_scope(db, term, me)

    def find() -> Awaitable[Conversation | None]:
        return repository.find_term_conversation(db, term_id)

    existing = await find()
    if existing is not None:
        return await _open_existing(db, existing, me, scope)
    assert scope.group is not None
    if scope.group.deleted_at is not None:
        raise EntityNotFoundException("Term", term_id)
    access = await _creatable_access(db, me, scope)
    conversation = Conversation(
        kind=ConversationKind.TERM, term_id=term_id, group_id=term.circle_group_id
    )
    existing, created = await _insert_or_reselect(db, conversation, find)
    return await _to_response(db, existing, me, access), created


async def open_event_conversation(
    db: AsyncSession, principal: Principal, event_id: uuid.UUID
) -> tuple[ConversationResponse, bool]:
    me = await users_acl.get_caller_party_id(db, principal)
    event = await events_acl.get_event(db, event_id)
    scope = await event_scope(db, event, me)

    def find() -> Awaitable[Conversation | None]:
        return repository.find_event_conversation(db, event_id)

    existing = await find()
    if existing is not None:
        return await _open_existing(db, existing, me, scope)
    access = await _creatable_access(db, me, scope)
    conversation = Conversation(kind=ConversationKind.EVENT, event_id=event_id)
    existing, created = await _insert_or_reselect(db, conversation, find)
    return await _to_response(db, existing, me, access), created


async def get_conversation(
    db: AsyncSession, principal: Principal, conversation_id: uuid.UUID
) -> ConversationResponse:
    me = await users_acl.get_caller_party_id(db, principal)
    conversation = await repository.get_conversation(db, conversation_id)
    if conversation is None:
        raise EntityNotFoundException("Conversation", conversation_id)
    access = await resolve_access(db, conversation, me)
    return await _to_response(db, conversation, me, access)


async def reopen_conversation(
    db: AsyncSession, principal: Principal, conversation_id: uuid.UUID
) -> ConversationResponse:
    """`POST /{id}/reopen`, any kind: 404, then 403, then the idempotent
    reopen; the unchanged conversation when it is not archived."""
    me, conversation, access = await load_accessible(db, principal, conversation_id)
    conversation, access = await reopen_if_archived(db, conversation, access)
    return await _to_response(db, conversation, me, access)


async def _insert_or_reselect(
    db: AsyncSession,
    conversation: Conversation,
    find: Callable[[], Awaitable[Conversation | None]],
) -> tuple[Conversation, bool]:
    try:
        async with db.begin_nested():
            db.add(conversation)
            await db.flush()
    except IntegrityError:
        winner = await find()
        if winner is None:
            raise
        await db.commit()
        return winner, False
    await db.commit()
    return conversation, True


async def _participant_count(
    db: AsyncSession, organizer_party_id: uuid.UUID | None, party_ids: Collection[uuid.UUID]
) -> int:
    """Distinct account-backed parties among the organizer and `party_ids`;
    guest profiles are not counted."""
    parties = set(party_ids)
    if organizer_party_id is not None:
        parties.add(organizer_party_id)
    profiles = await users_acl.list_chat_profiles_by_party_ids(db, parties)
    return sum(1 for _, has_account in profiles.values() if has_account)


async def _to_response(
    db: AsyncSession, conversation: Conversation, me: uuid.UUID, access: Access
) -> ConversationResponse:
    item: ConversationItemRef | None = None
    counterpart_name: str | None = None
    group_name: str | None = None
    term_occurs_on: datetime | None = None
    participant_count: int | None = None
    if conversation.kind in repository.ONE_TO_ONE_KINDS:
        assert conversation.owner_party_id is not None
        owner = (await organizations_acl.list_party_labels(db, [conversation.owner_party_id]))[
            conversation.owner_party_id
        ]
        counterpart = counterpart_party_id(conversation, me)
        profiles = await users_acl.list_chat_profiles_by_party_ids(db, [counterpart])
        names = {party_id: name for party_id, (name, _) in profiles.items()}
        counterpart_name = counterpart_label(conversation, me, owner, names)
        if conversation.kind == ConversationKind.ITEM:
            assert conversation.item_id is not None
            name, deleted_at = (await inventory_acl.list_item_refs(db, [conversation.item_id]))[
                conversation.item_id
            ]
            item = ConversationItemRef(
                id=conversation.item_id,
                name=name,
                deleted=deleted_at is not None,
                owner_slug=owner.slug,
            )
            title = name
        else:
            assert access.group is not None and access.term is not None
            group_name = title = access.group.name
            term_occurs_on = access.term.occurs_on
    elif conversation.kind == ConversationKind.EVENT:
        assert access.event is not None
        title = access.event.name
        attendees = await events_acl.list_active_attendee_party_ids(
            db, cast(uuid.UUID, access.event.id)
        )
        participant_count = await _participant_count(db, access.organizer_party_id, attendees)
    else:
        assert access.group is not None
        group_name = access.group.name
        if access.term is None:
            title = group_name
            members = await groups_acl.list_group_member_party_ids(
                db, cast(uuid.UUID, access.group.id)
            )
        else:
            term_occurs_on = access.term.occurs_on
            title = term_title(term_occurs_on)
            members = await groups_acl.list_active_attendee_party_ids(
                db, cast(uuid.UUID, access.term.id)
            )
        participant_count = await _participant_count(db, access.organizer_party_id, members)
    conversation_id = cast(uuid.UUID, conversation.id)
    return ConversationResponse(
        id=conversation_id,
        kind=conversation.kind,
        title=title,
        item=item,
        counterpart_name=counterpart_name,
        group_name=group_name,
        term_id=conversation.term_id,
        term_occurs_on=term_occurs_on,
        counterpart_is_organizer=conversation.kind == ConversationKind.TERM_ORG
        and me == conversation.asker_party_id,
        unread_count=await repository.count_unread(db, conversation_id, me),
        read_only_reason=access.read_only_reason,
        participant_count=participant_count,
        archive_after_days=access.archive_after_days,
    )
