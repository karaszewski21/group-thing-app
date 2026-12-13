"""Personal chat blocks (spec requirements 9–11): one-directional, chat-only
and limited to the 1:1 kinds. The blocker sees `BLOCKED_BY_ME`, the blocked
person `BLOCKED`; neither can send nor create a new 1:1 thread with the
other. Group chats and reservations are unaffected."""

from __future__ import annotations

import uuid
from datetime import datetime

from httpx import AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.groups import service as groups_service
from app.inventory.models import Reservation, ReservationStatus
from app.messaging.models import PartyBlock
from app.users.models import UserProfile
from tests.test_conversation_archive import _backdate, _reopened_at
from tests.test_conversation_inbox import (
    _auth,
    _create_circle,
    _create_inventory,
    _create_item,
    _open,
    _register,
    _send,
)
from tests.test_item_conversations import _reserve

BLOCKED_BY_ME_SEND = "Ta osoba jest zablokowana — odblokuj ją, aby napisać."
BLOCKED_SEND = "Nie możesz już pisać w tej rozmowie."
BLOCKED_CREATE = "Nie możesz rozpocząć rozmowy z tą osobą."
GROUP_BLOCK = "Blokować można tylko w rozmowach prywatnych."
BLOCK_KEYS = {"party_id", "name", "created_at"}


class _Pair:
    def __init__(
        self,
        asker_token: str,
        asker: uuid.UUID,
        owner_token: str,
        owner: uuid.UUID,
        inventory_id: uuid.UUID,
        item_id: uuid.UUID,
        conversation_id: str,
    ) -> None:
        self.asker_token = asker_token
        self.asker = asker
        self.owner_token = owner_token
        self.owner = owner
        self.inventory_id = inventory_id
        self.item_id = item_id
        self.conversation_id = conversation_id


async def _pair(client: AsyncClient, prefix: str) -> _Pair:
    asker_token, asker = await _register(client, f"{prefix}.asker@example.com")
    owner_token, owner = await _register(client, f"{prefix}.owner@example.com")
    inventory_id = await _create_inventory(client, owner_token)
    item_id = await _create_item(client, owner_token, inventory_id, f"{prefix} rzecz")
    conversation_id = await _open(client, asker_token, "item", item_id)
    await _send(client, asker_token, conversation_id, "Czy jest dostępna?")
    return _Pair(asker_token, asker, owner_token, owner, inventory_id, item_id, conversation_id)


async def _block(client: AsyncClient, token: str, conversation_id: str, method: str = "PUT") -> int:
    response = await client.request(
        method, f"/api/conversations/{conversation_id}/block", headers=_auth(token)
    )
    return response.status_code


async def _reason(client: AsyncClient, token: str, conversation_id: str) -> str | None:
    response = await client.get(f"/api/conversations/{conversation_id}", headers=_auth(token))
    assert response.status_code == 200, response.text
    reason: str | None = response.json()["read_only_reason"]
    return reason


async def _send_status(
    client: AsyncClient, token: str, conversation_id: str
) -> tuple[int, str | None]:
    response = await client.post(
        f"/api/conversations/{conversation_id}/messages",
        json={"body": "Halo"},
        headers=_auth(token),
    )
    return response.status_code, response.json().get("message")


async def test_block_itemThread_blockerSeesBlockedByMe_otherBlocked_bothSends409_idempotent(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    pair = await _pair(client, "blk.basic")

    first = await _block(client, pair.owner_token, pair.conversation_id)
    again = await _block(client, pair.owner_token, pair.conversation_id)

    assert (first, again) == (204, 204)
    assert await _reason(client, pair.owner_token, pair.conversation_id) == "BLOCKED_BY_ME"
    assert await _reason(client, pair.asker_token, pair.conversation_id) == "BLOCKED"
    assert await _send_status(client, pair.owner_token, pair.conversation_id) == (
        409,
        BLOCKED_BY_ME_SEND,
    )
    assert await _send_status(client, pair.asker_token, pair.conversation_id) == (
        409,
        BLOCKED_SEND,
    )
    rows = (await db_session.execute(select(PartyBlock))).scalars().all()
    assert [(row.blocker_party_id, row.blocked_party_id) for row in rows] == [
        (pair.owner, pair.asker)
    ]
    stranger_token, _ = await _register(client, "blk.basic.stranger@example.com")
    assert await _block(client, stranger_token, pair.conversation_id) == 403
    assert await _block(client, pair.owner_token, str(uuid.uuid4())) == 404


async def test_block_newOneToOneOpenAcrossBlock_409InBothDirections(
    client: AsyncClient,
) -> None:
    pair = await _pair(client, "blk.open")
    asker_item = await _create_item(
        client, pair.asker_token, await _create_inventory(client, pair.asker_token), "blk rower"
    )
    other_owner_item = await _create_item(client, pair.owner_token, pair.inventory_id, "blk lampa")
    assert await _block(client, pair.owner_token, pair.conversation_id) == 204

    blocked_opens = await client.post(
        "/api/conversations/item",
        json={"item_id": str(other_owner_item)},
        headers=_auth(pair.asker_token),
    )
    blocker_opens = await client.post(
        "/api/conversations/item",
        json={"item_id": str(asker_item)},
        headers=_auth(pair.owner_token),
    )
    existing = await client.post(
        "/api/conversations/item",
        json={"item_id": str(pair.item_id)},
        headers=_auth(pair.asker_token),
    )

    assert blocked_opens.status_code == 409 and blocked_opens.json()["message"] == BLOCKED_CREATE
    assert blocker_opens.status_code == 409
    assert blocker_opens.json()["message"] == BLOCKED_BY_ME_SEND
    assert existing.status_code == 200 and existing.json()["read_only_reason"] == "BLOCKED"


async def test_blocks_listNewestFirstWithName_unblockByPartyAndThread_idempotent(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    first = await _pair(client, "blk.list1")
    me_token = first.owner_token
    second_asker_token, second_asker = await _register(client, "blk.list2.asker@example.com")
    second_item = await _create_item(client, me_token, first.inventory_id, "blk drugi")
    second_id = await _open(client, second_asker_token, "item", second_item)
    assert await _block(client, me_token, first.conversation_id) == 204
    assert await _block(client, me_token, second_id) == 204
    await db_session.execute(
        update(PartyBlock)
        .where(PartyBlock.blocked_party_id == first.asker)
        .values(created_at=datetime(2026, 1, 1))
    )
    await db_session.commit()

    listed = await client.get("/api/conversations/blocks", headers=_auth(me_token))
    other_view = await client.get("/api/conversations/blocks", headers=_auth(first.asker_token))
    profiles = await db_session.execute(
        select(UserProfile.party_id, UserProfile.display_name).where(
            UserProfile.party_id.in_([first.asker, second_asker])
        )
    )
    names = {party_id: name for party_id, name in profiles.tuples()}

    assert listed.status_code == 200, listed.text
    assert all(set(row) == BLOCK_KEYS for row in listed.json())
    assert [(row["party_id"], row["name"]) for row in listed.json()] == [
        (str(second_asker), names[second_asker]),
        (str(first.asker), names[first.asker]),
    ]
    assert other_view.json() == []

    by_party = await client.delete(
        f"/api/conversations/blocks/{first.asker}", headers=_auth(me_token)
    )
    by_party_again = await client.delete(
        f"/api/conversations/blocks/{first.asker}", headers=_auth(me_token)
    )
    by_thread = await _block(client, me_token, second_id, "DELETE")
    by_thread_again = await _block(client, me_token, second_id, "DELETE")

    assert (by_party.status_code, by_party_again.status_code) == (204, 204)
    assert (by_thread, by_thread_again) == (204, 204)
    assert await _reason(client, me_token, first.conversation_id) is None
    assert await _reason(client, first.asker_token, first.conversation_id) is None
    assert (await client.get("/api/conversations/blocks", headers=_auth(me_token))).json() == []


async def test_block_groupThread409_groupChatAndReservationUnaffectedByOneToOneBlock(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    pair = await _pair(client, "blk.group")
    org_token, _ = await _register(client, "blk.group.org@example.com", "ORGANIZER")
    group_id = await _create_circle(client, org_token, "Blk krąg", "PRIVATE")
    for member in (pair.asker, pair.owner):
        await groups_service.add_active_membership(db_session, group_id, member)
    await db_session.commit()
    group_conversation_id = await _open(client, pair.owner_token, "group", group_id)
    reservation_id = await _reserve(db_session, pair.item_id, pair.asker, pair.owner)

    on_group = await client.put(
        f"/api/conversations/{group_conversation_id}/block", headers=_auth(pair.owner_token)
    )
    assert await _block(client, pair.owner_token, pair.conversation_id) == 204

    assert on_group.status_code == 409 and on_group.json()["message"] == GROUP_BLOCK
    assert await _reason(client, pair.asker_token, group_conversation_id) is None
    assert (await _send_status(client, pair.asker_token, group_conversation_id))[0] == 201
    status = await db_session.scalar(
        select(Reservation.status)
        .where(Reservation.id == reservation_id)
        .execution_options(populate_existing=True)
    )
    assert status == ReservationStatus.PENDING


async def test_reopen_archivedBlockedThread_staysBlockedNotReopened_unblockLeavesItArchived(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    pair = await _pair(client, "blk.reopen")
    assert await _block(client, pair.owner_token, pair.conversation_id) == 204
    await _backdate(db_session, pair.conversation_id, 100)

    reopened = await client.post(
        f"/api/conversations/{pair.conversation_id}/reopen", headers=_auth(pair.owner_token)
    )
    reopened_by_open = await client.post(
        "/api/conversations/item",
        json={"item_id": str(pair.item_id)},
        headers=_auth(pair.asker_token),
    )
    sends = [
        await _send_status(client, token, pair.conversation_id)
        for token in (pair.owner_token, pair.asker_token)
    ]
    reopened_at = await _reopened_at(db_session, pair.conversation_id)
    assert await _block(client, pair.owner_token, pair.conversation_id, "DELETE") == 204

    assert reopened.status_code == 200, reopened.text
    assert reopened.json()["read_only_reason"] == "BLOCKED_BY_ME"
    assert reopened_by_open.status_code == 200, reopened_by_open.text
    assert reopened_by_open.json()["read_only_reason"] == "BLOCKED"
    assert sends == [(409, BLOCKED_BY_ME_SEND), (409, BLOCKED_SEND)]
    assert reopened_at is None
    assert await _reason(client, pair.owner_token, pair.conversation_id) == "ARCHIVED"
