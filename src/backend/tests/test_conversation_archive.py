"""Computed archive, reopen, the paged inbox and the ban reason (spec
requirements 16 and 18–20): a conversation whose
`greatest(last_message_at, reopened_at, created_at)` is older than
`app_settings.message_archive_days` is read-only `ARCHIVED`, left out of the
active inbox and the unread badge, and listed in the archive view; any open
call or `POST /{id}/reopen` brings it back; the inbox is keyset-paginated by
`(greatest(last_message_at, reopened_at), id)`."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.groups import service as groups_service
from app.messaging.application.inbox import encode_cursor
from app.messaging.models import ChatBan, Conversation, ConversationKind, Message
from app.plans.models import PlanCode
from tests.conftest import count_queries, set_plan_limits
from tests.test_conversation_inbox import (
    _auth,
    _create_circle,
    _create_inventory,
    _create_item,
    _open,
    _register,
    _send,
    _unread,
)

ARCHIVED_SEND = "Rozmowa jest w archiwum — wznów ją, aby napisać."
BANNED_SEND = "Twoje konto ma zablokowaną możliwość pisania na czacie."


async def _backdate(db_session: AsyncSession, conversation_id: str, days: int) -> None:
    old = datetime.utcnow() - timedelta(days=days)
    await db_session.execute(
        update(Conversation)
        .where(Conversation.id == uuid.UUID(conversation_id))
        .values(last_message_at=old, created_at=old)
    )
    await db_session.commit()


async def _reopened_at(db_session: AsyncSession, conversation_id: str) -> datetime | None:
    return await db_session.scalar(
        select(Conversation.reopened_at)
        .where(Conversation.id == uuid.UUID(conversation_id))
        .execution_options(populate_existing=True)
    )


async def _inbox(
    client: AsyncClient, token: str, view: str = "active", cursor: str | None = None
) -> dict[str, object]:
    params = {"view": view} if cursor is None else {"view": view, "cursor": cursor}
    response = await client.get("/api/conversations", params=params, headers=_auth(token))
    assert response.status_code == 200, response.text
    body: dict[str, object] = response.json()
    assert set(body) == {"items", "next_cursor", "archive_after_days"}
    return body


def _ids(page: dict[str, object]) -> list[str]:
    items = page["items"]
    assert isinstance(items, list)
    return [row["id"] for row in items]


async def _item_thread(client: AsyncClient, prefix: str) -> tuple[str, str, str]:
    """`(asker_token, owner_token, conversation_id)` with one owner message."""
    asker_token, _ = await _register(client, f"{prefix}.asker@example.com")
    owner_token, _ = await _register(client, f"{prefix}.owner@example.com")
    item_id = await _create_item(
        client, owner_token, await _create_inventory(client, owner_token), f"{prefix} rzecz"
    )
    conversation_id = await _open(client, asker_token, "item", item_id)
    await _send(client, owner_token, conversation_id, "Jest dostępna")
    return asker_token, owner_token, conversation_id


async def test_archive_quietThread_outOfActiveAndUnread_inArchivedReadOnly_markReadWorks(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    asker_token, owner_token, conversation_id = await _item_thread(client, "arch.quiet")
    assert await _unread(client, asker_token) == 1
    await _backdate(db_session, conversation_id, 91)

    active = await _inbox(client, asker_token)
    archived = await _inbox(client, asker_token, "archived")
    detail = await client.get(f"/api/conversations/{conversation_id}", headers=_auth(asker_token))
    send = await client.post(
        f"/api/conversations/{conversation_id}/messages",
        json={"body": "Halo?"},
        headers=_auth(owner_token),
    )
    messages = await client.get(
        f"/api/conversations/{conversation_id}/messages", headers=_auth(asker_token)
    )
    read = await client.post(
        f"/api/conversations/{conversation_id}/read",
        json={"message_id": messages.json()["items"][-1]["id"]},
        headers=_auth(asker_token),
    )

    assert _ids(active) == [] and active["archive_after_days"] == 90
    assert active["next_cursor"] is None
    assert await _unread(client, asker_token) == 0
    assert _ids(archived) == [conversation_id]
    assert archived["items"][0]["read_only_reason"] == "ARCHIVED"  # type: ignore[index]
    assert detail.json()["read_only_reason"] == "ARCHIVED"
    assert detail.json()["archive_after_days"] == 90
    assert send.status_code == 409 and send.json()["message"] == ARCHIVED_SEND
    assert read.status_code == 204


async def test_reopen_archivedAndActive_writableSortsFirst_activeUnchanged(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    asker_token, owner_token, archived_id = await _item_thread(client, "arch.reopen")
    other_owner_token, _ = await _register(client, "arch.reopen.other@example.com")
    other_inventory = await _create_inventory(client, other_owner_token)
    recent_item = await _create_item(client, other_owner_token, other_inventory, "arch.druga")
    recent_id = await _open(client, asker_token, "item", recent_item)
    await _send(client, other_owner_token, recent_id, "Nowsza")
    await _backdate(db_session, archived_id, 100)

    reopened = await client.post(
        f"/api/conversations/{archived_id}/reopen", headers=_auth(asker_token)
    )
    active = await _inbox(client, asker_token)
    again = await client.post(f"/api/conversations/{recent_id}/reopen", headers=_auth(asker_token))

    assert reopened.status_code == 200, reopened.text
    assert reopened.json()["read_only_reason"] is None
    assert reopened.json()["id"] == archived_id
    assert _ids(active) == [archived_id, recent_id]  # reopened before any new message
    assert again.status_code == 200 and again.json()["read_only_reason"] is None
    assert await _reopened_at(db_session, recent_id) is None
    await _send(client, owner_token, archived_id, "Znów piszę")


async def test_openCall_existingArchivedGroupAndItem_reopens(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    asker_token, _, item_conversation_id = await _item_thread(client, "arch.open")
    org_token, _ = await _register(client, "arch.open.org@example.com", "ORGANIZER")
    group_id = await _create_circle(client, org_token, "Arch krąg", "PRIVATE")
    group_conversation_id = await _open(client, org_token, "group", group_id)
    await _send(client, org_token, group_conversation_id, "Witajcie")
    await _backdate(db_session, item_conversation_id, 120)
    await _backdate(db_session, group_conversation_id, 120)
    item_id = (
        await client.get(f"/api/conversations/{item_conversation_id}", headers=_auth(asker_token))
    ).json()["item"]["id"]

    item_open = await client.post(
        "/api/conversations/item", json={"item_id": item_id}, headers=_auth(asker_token)
    )
    group_open = await client.post(
        "/api/conversations/group", json={"group_id": str(group_id)}, headers=_auth(org_token)
    )

    assert item_open.status_code == 200 and item_open.json()["read_only_reason"] is None
    assert group_open.status_code == 200 and group_open.json()["read_only_reason"] is None
    assert await _reopened_at(db_session, item_conversation_id) is not None
    assert await _reopened_at(db_session, group_conversation_id) is not None


async def test_archiveDays_settingChange_appliesOnNextRead(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    asker_token, _, conversation_id = await _item_thread(client, "arch.setting")
    await _backdate(db_session, conversation_id, 10)
    assert _ids(await _inbox(client, asker_token)) == [conversation_id]
    assert await _unread(client, asker_token) == 1

    await db_session.execute(text("UPDATE app_settings SET message_archive_days = 7"))
    await db_session.commit()

    active = await _inbox(client, asker_token)
    assert _ids(active) == [] and active["archive_after_days"] == 7
    assert _ids(await _inbox(client, asker_token, "archived")) == [conversation_id]
    assert await _unread(client, asker_token) == 0


async def test_archiveCutoff_justInsideStaysActive_justPastIsArchived(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    asker_token, _, inside_id = await _item_thread(client, "arch.cut.in")
    other_owner_token, _ = await _register(client, "arch.cut.past.owner@example.com")
    past_item = await _create_item(
        client, other_owner_token, await _create_inventory(client, other_owner_token), "Za próg"
    )
    past_id = await _open(client, asker_token, "item", past_item)
    await _send(client, other_owner_token, past_id, "Stara")
    now = datetime.utcnow()
    for conversation_id, at in (
        (inside_id, now - timedelta(days=90) + timedelta(minutes=5)),
        (past_id, now - timedelta(days=90) - timedelta(minutes=5)),
    ):
        await db_session.execute(
            update(Conversation)
            .where(Conversation.id == uuid.UUID(conversation_id))
            .values(last_message_at=at, created_at=at)
        )
    await db_session.commit()

    assert _ids(await _inbox(client, asker_token)) == [inside_id]
    assert _ids(await _inbox(client, asker_token, "archived")) == [past_id]
    assert await _unread(client, asker_token) == 1


async def test_inbox_cursorPagesOf20_tieOnActivityById_invalidCursor400(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await set_plan_limits(db_session, PlanCode.USER, groups=30)
    org_token, org = await _register(client, "arch.pages.org@example.com", "ORGANIZER")
    base = datetime.utcnow() - timedelta(hours=1)
    expected: list[tuple[datetime, uuid.UUID]] = []
    for index in range(21):
        group_id = await _create_circle(client, org_token, f"Arch strona {index}", "PRIVATE")
        # Rows 19 and 20 share one activity time, so the page edge splits a tie.
        at = base - timedelta(minutes=min(index, 19))
        conversation = Conversation(
            kind=ConversationKind.GROUP, group_id=group_id, last_message_at=at
        )
        db_session.add(conversation)
        await db_session.flush()
        db_session.add(
            Message(conversation_id=conversation.id, sender_party_id=org, body="x", created_at=at)
        )
        expected.append((at, conversation.id))
    await db_session.commit()
    order = [str(cid) for _, cid in sorted(expected, key=lambda e: (e[0], e[1]), reverse=True)]

    first = await _inbox(client, org_token)
    assert isinstance(first["next_cursor"], str)
    second = await _inbox(client, org_token, cursor=first["next_cursor"])
    invalid = await client.get(
        "/api/conversations", params={"cursor": "nie-kursor"}, headers=_auth(org_token)
    )

    assert _ids(first) == order[:20]
    assert _ids(second) == order[20:]
    assert second["next_cursor"] is None
    assert invalid.status_code == 400
    assert invalid.json()["message"] == "Nieprawidłowy kursor listy rozmów."


async def test_inbox_timezoneAwareCursor_400(client: AsyncClient) -> None:
    token, _ = await _register(client, "arch.tzcursor@example.com")
    aware = encode_cursor(datetime.now(UTC), uuid.uuid4())

    response = await client.get(
        "/api/conversations", params={"cursor": aware}, headers=_auth(token)
    )

    assert response.status_code == 400
    assert response.json()["message"] == "Nieprawidłowy kursor listy rozmów."


async def test_bannedCaller_groupChat_chatBannedSend409_reopenNoOp_createRefused(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    org_token, org = await _register(client, "arch.ban.org@example.com", "ORGANIZER")
    member_token, member = await _register(client, "arch.ban.member@example.com")
    group_id = await _create_circle(client, org_token, "Arch ban", "PRIVATE")
    other_group_id = await _create_circle(client, org_token, "Arch ban drugi", "PRIVATE")
    for circle in (group_id, other_group_id):
        await groups_service.add_active_membership(db_session, circle, member)
    conversation_id = await _open(client, member_token, "group", group_id)
    await _send(client, org_token, conversation_id, "Cześć")
    await _backdate(db_session, conversation_id, 200)
    db_session.add(ChatBan(party_id=member, created_by_party_id=org))
    await db_session.commit()

    detail = await client.get(f"/api/conversations/{conversation_id}", headers=_auth(member_token))
    send = await client.post(
        f"/api/conversations/{conversation_id}/messages",
        json={"body": "Hej"},
        headers=_auth(member_token),
    )
    reopen = await client.post(
        f"/api/conversations/{conversation_id}/reopen", headers=_auth(member_token)
    )
    create = await client.post(
        "/api/conversations/group",
        json={"group_id": str(other_group_id)},
        headers=_auth(member_token),
    )

    assert detail.json()["read_only_reason"] == "CHAT_BANNED"
    assert send.status_code == 409 and send.json()["message"] == BANNED_SEND
    assert reopen.status_code == 200 and reopen.json()["read_only_reason"] == "CHAT_BANNED"
    assert await _reopened_at(db_session, conversation_id) is None
    assert create.status_code == 409 and create.json()["message"] == BANNED_SEND
    org_detail = await client.get(f"/api/conversations/{conversation_id}", headers=_auth(org_token))
    assert org_detail.json()["read_only_reason"] == "ARCHIVED"  # the ban is the member's only


async def test_archivedView_oneVersusThreeRows_sameStatementCount(
    client: AsyncClient, db_session: AsyncSession, engine: AsyncEngine
) -> None:
    asker_token, _ = await _register(client, "arch.count.asker@example.com")
    owner_token, _ = await _register(client, "arch.count.owner@example.com")
    inventory = await _create_inventory(client, owner_token)

    async def archived_thread(index: int) -> None:
        item_id = await _create_item(client, owner_token, inventory, f"Arch licznik {index}")
        conversation_id = await _open(client, asker_token, "item", item_id)
        await _send(client, owner_token, conversation_id, "Stara")
        await _backdate(db_session, conversation_id, 150)

    await archived_thread(0)
    with count_queries(engine) as one:
        one_page = await _inbox(client, asker_token, "archived")
    for index in (1, 2):
        await archived_thread(index)
    with count_queries(engine) as three:
        three_page = await _inbox(client, asker_token, "archived")

    assert len(_ids(one_page)) == 1 and len(_ids(three_page)) == 3
    assert len(three) == len(one)
