"""Admin chat moderation (spec requirements 14-16): a ban from a report
resolves every NEW report against that person, a dismissal only the one, a
resolved report answers 409; a banned account reads but cannot write or
start chats until it is unbanned; every route is ADMIN-only."""

from __future__ import annotations

import uuid

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.groups import service as groups_service
from app.messaging.models import ChatBan, ChatReport, ChatReportReason, ChatReportStatus
from app.users.models import UserProfile
from tests.conftest import count_queries
from tests.test_category_tree import _admin
from tests.test_chat_blocks import _pair
from tests.test_chat_reports import _report
from tests.test_conversation_inbox import (
    _auth,
    _create_circle,
    _create_inventory,
    _create_item,
    _create_term,
    _open,
    _register,
    _rsvp,
    _send,
)

RESOLVED = "To zgłoszenie zostało już rozpatrzone."
BANNED = "Twoje konto ma zablokowaną możliwość pisania na czacie."


async def _party_of(db_session: AsyncSession, email: str) -> uuid.UUID:
    party_id = await db_session.scalar(
        select(UserProfile.party_id).where(UserProfile.email == email)
    )
    assert party_id is not None
    return party_id


async def _seed_report(
    db_session: AsyncSession, reporter: uuid.UUID, reported: uuid.UUID
) -> uuid.UUID:
    report = ChatReport(
        reporter_party_id=reporter,
        reported_party_id=reported,
        reason=ChatReportReason.SPAM,
        snapshot=[],
    )
    db_session.add(report)
    await db_session.commit()
    return report.id


async def _statuses(db_session: AsyncSession, ids: list[str]) -> list[ChatReportStatus]:
    db_session.expire_all()
    rows = await db_session.execute(
        select(ChatReport.id, ChatReport.status).where(
            ChatReport.id.in_([uuid.UUID(i) for i in ids])
        )
    )
    by_id = {str(report_id): status for report_id, status in rows.tuples()}
    return [by_id[i] for i in ids]


async def test_ban_resolvesEveryNewReportOfThePerson_dismissOnlyOne_resolved409_unknown404(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    admin = await _admin(client, db_session, "ban.all.admin@example.com")
    admin_party = await _party_of(db_session, "ban.all.admin@example.com")
    pair = await _pair(client, "ban.all")
    reports = [(await _report(client, pair.asker_token, pair.conversation_id)).json()["id"]]
    for index in (1, 2):
        token, _ = await _register(client, f"ban.all.other{index}@example.com")
        conversation_id = await _open(client, token, "item", pair.item_id)
        reports.append((await _report(client, token, conversation_id, "BOT")).json()["id"])
    other_pair = await _pair(client, "ban.else")
    untouched = (await _report(client, other_pair.asker_token, other_pair.conversation_id)).json()[
        "id"
    ]

    dismissed = await client.post(f"/api/admin/chat-reports/{reports[0]}/dismiss", headers=admin)
    after_dismiss = await _statuses(db_session, reports)
    banned = await client.post(f"/api/admin/chat-reports/{reports[1]}/ban", headers=admin)
    ban_again = await client.post(f"/api/admin/chat-reports/{reports[2]}/ban", headers=admin)
    dismiss_banned = await client.post(
        f"/api/admin/chat-reports/{reports[2]}/dismiss", headers=admin
    )
    unknown = await client.post(f"/api/admin/chat-reports/{uuid.uuid4()}/ban", headers=admin)

    assert dismissed.status_code == 204, dismissed.text
    assert after_dismiss == [ChatReportStatus.DISMISSED, ChatReportStatus.NEW, ChatReportStatus.NEW]
    assert banned.status_code == 204, banned.text
    assert await _statuses(db_session, [*reports, untouched]) == [
        ChatReportStatus.DISMISSED,
        ChatReportStatus.BANNED,
        ChatReportStatus.BANNED,
        ChatReportStatus.NEW,
    ]
    for response in (ban_again, dismiss_banned):
        assert response.status_code == 409 and response.json()["message"] == RESOLVED
    assert unknown.status_code == 404
    resolved = (
        (
            await db_session.execute(
                select(ChatReport).where(ChatReport.reported_party_id == pair.owner)
            )
        )
        .scalars()
        .all()
    )
    assert all(
        r.resolved_at is not None and r.resolved_by_party_id == admin_party for r in resolved
    )
    bans = (await db_session.execute(select(ChatBan))).scalars().all()
    assert [(ban.party_id, str(ban.report_id), ban.created_by_party_id) for ban in bans] == [
        (pair.owner, reports[1], admin_party)
    ]


def _lock_order(statements: list[str]) -> list[str]:
    """The locking statements in order: `parties` or `chat_reports`."""
    locks = [sql for sql in statements if "FOR NO KEY UPDATE" in sql or "FOR UPDATE" in sql]
    return [
        "parties" if "FROM parties" in sql and "FOR NO KEY UPDATE" in sql else "chat_reports"
        for sql in locks
    ]


async def test_banAndDismiss_lockReportedPartyBeforeReport(
    client: AsyncClient, db_session: AsyncSession, engine: AsyncEngine
) -> None:
    """Both take the reported person's Party row `FOR NO KEY UPDATE` before
    the report `FOR UPDATE`, so two admins banning one person from two NEW
    reports serialise instead of deadlocking."""
    admin = await _admin(client, db_session, "ban.order.admin@example.com")
    pair = await _pair(client, "ban.order")
    other_token, _ = await _register(client, "ban.order.other@example.com")
    other_conversation = await _open(client, other_token, "item", pair.item_id)
    first = (await _report(client, pair.asker_token, pair.conversation_id)).json()["id"]
    second = (await _report(client, other_token, other_conversation)).json()["id"]

    with count_queries(engine) as dismissing:
        dismissed = await client.post(f"/api/admin/chat-reports/{first}/dismiss", headers=admin)
    with count_queries(engine) as banning:
        banned = await client.post(f"/api/admin/chat-reports/{second}/ban", headers=admin)

    assert (dismissed.status_code, banned.status_code) == (204, 204)
    assert _lock_order(dismissing) == ["parties", "chat_reports"]
    assert _lock_order(banning) == ["parties", "chat_reports"]


async def test_bannedAccount_readsButCannotSendInGroupOrTermNorCreate_unbanRestores(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    admin = await _admin(client, db_session, "ban.send.admin@example.com")
    member_token, member = await _register(client, "ban.send.member@example.com")
    reporter_token, reporter = await _register(client, "ban.send.reporter@example.com")
    org_token, _ = await _register(client, "ban.send.org@example.com", "ORGANIZER")
    group_id = await _create_circle(client, org_token, "Ban krąg", "PRIVATE")
    await groups_service.add_active_membership(db_session, group_id, member)
    await db_session.commit()
    group_chat = await _open(client, member_token, "group", group_id)
    term_group_id = await _create_circle(client, org_token, "Ban terminy", "PUBLIC")
    term_id = await _create_term(client, org_token, term_group_id)
    await _rsvp(client, term_group_id, term_id, member_token)
    term_chat = await _open(client, member_token, "term", term_id)
    await _send(client, member_token, group_chat, "Przed banem")
    item_id = await _create_item(
        client, reporter_token, await _create_inventory(client, reporter_token), "Ban rzecz"
    )
    report_id = await _seed_report(db_session, reporter, member)

    banned = await client.post(f"/api/admin/chat-reports/{report_id}/ban", headers=admin)
    read = await client.get(
        f"/api/conversations/{group_chat}/messages", headers=_auth(member_token)
    )
    thread = await client.get(f"/api/conversations/{group_chat}", headers=_auth(member_token))
    sends = [
        await client.post(
            f"/api/conversations/{chat}/messages",
            json={"body": "Halo"},
            headers=_auth(member_token),
        )
        for chat in (group_chat, term_chat)
    ]
    create = await client.post(
        "/api/conversations/item", json={"item_id": str(item_id)}, headers=_auth(member_token)
    )
    unban = await client.delete(f"/api/admin/chat-bans/{member}", headers=admin)
    after = await client.post(
        f"/api/conversations/{group_chat}/messages",
        json={"body": "Po"},
        headers=_auth(member_token),
    )

    assert banned.status_code == 204, banned.text
    assert read.status_code == 200
    assert [message["body"] for message in read.json()["items"]] == ["Przed banem"]
    assert thread.json()["read_only_reason"] == "CHAT_BANNED"
    for response in (*sends, create):
        assert response.status_code == 409 and response.json()["message"] == BANNED
    assert unban.status_code == 204
    assert after.status_code == 201, after.text


async def test_listBans_exactKeys_unbanIdempotent204(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    admin = await _admin(client, db_session, "ban.list.admin@example.com")
    pair = await _pair(client, "ban.list")
    report = await _report(client, pair.asker_token, pair.conversation_id, "NATARCZYWY")
    await client.post(f"/api/admin/chat-reports/{report.json()['id']}/ban", headers=admin)
    name = await db_session.scalar(
        select(UserProfile.display_name).where(UserProfile.party_id == pair.owner)
    )

    listed = await client.get("/api/admin/chat-bans", headers=admin)
    first = await client.delete(f"/api/admin/chat-bans/{pair.owner}", headers=admin)
    again = await client.delete(f"/api/admin/chat-bans/{pair.owner}", headers=admin)
    after = await client.get("/api/admin/chat-bans", headers=admin)

    assert listed.status_code == 200, listed.text
    assert len(listed.json()) == 1
    ban = listed.json()[0]
    assert set(ban) == {"party_id", "name", "created_at", "reason", "reports_against_count"}
    assert (ban["party_id"], ban["name"], ban["reason"], ban["reports_against_count"]) == (
        str(pair.owner),
        name,
        "NATARCZYWY",
        1,
    )
    assert (first.status_code, again.status_code) == (204, 204)
    assert after.json() == []


async def test_adminChatRoutes_nonAdmin403(client: AsyncClient) -> None:
    token, party = await _register(client, "ban.guard.user@example.com")
    some_id = uuid.uuid4()

    responses = [
        await client.request(method, path, headers=_auth(token))
        for method, path in (
            ("GET", "/api/admin/chat-reports?status=NEW"),
            ("GET", "/api/admin/chat-reports/count"),
            ("POST", f"/api/admin/chat-reports/{some_id}/ban"),
            ("POST", f"/api/admin/chat-reports/{some_id}/dismiss"),
            ("GET", "/api/admin/chat-bans"),
            ("DELETE", f"/api/admin/chat-bans/{party}"),
        )
    ]

    assert [response.status_code for response in responses] == [403] * 6
