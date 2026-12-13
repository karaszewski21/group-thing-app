"""Reporting a 1:1 chat's counterpart to the admins (spec requirements 12,
13 and 16): a snapshot of the reported person's last 20 messages, one
report per reporter and reported person per 24 h, none from a banned
account, an optional block, a `CHAT_REPORTED` bell to every ADMIN and at
most one admin-alert mail per admin and reported person per day."""

from __future__ import annotations

import uuid
from collections.abc import Generator
from datetime import datetime, timedelta

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.config import settings
from app.email.models import EmailMessage, EmailStream, EmailTemplate
from app.messaging.application import admin_moderation
from app.messaging.models import ChatBan, ChatReport, ChatReportStatus, PartyBlock
from app.moderation import text_guard
from app.notifications.models import Notification, NotificationKind
from app.users import service as users_service
from app.users.models import UserProfile
from tests.conftest import count_queries
from tests.test_category_tree import _admin
from tests.test_chat_blocks import _block, _pair
from tests.test_conversation_inbox import (
    _auth,
    _create_circle,
    _open,
    _register,
    _send,
)

REPORT_AGAIN = "Ta osoba została już przez Ciebie zgłoszona — administrator się tym zajmie."
BANNED = "Twoje konto ma zablokowaną możliwość pisania na czacie."
NOT_ONE_TO_ONE = "Zgłaszać można tylko rozmowy prywatne."


class _RejectingClassifier:
    model_id = "fake/bielik-guard"

    def scores(self, text: str) -> dict[str, float]:
        return {"SEX": 1.0}


@pytest.fixture
def _restore_classifier() -> Generator[None, None, None]:
    yield
    text_guard.set_classifier(None)


async def _report(
    client: AsyncClient,
    token: str,
    conversation_id: str,
    reason: str = "SPAM",
    comment: str | None = None,
    also_block: bool = False,
) -> Response:
    return await client.post(
        f"/api/conversations/{conversation_id}/report",
        json={"reason": reason, "comment": comment, "also_block": also_block},
        headers=_auth(token),
    )


async def _grant_admin(db_session: AsyncSession, party_id: uuid.UUID) -> None:
    await db_session.execute(
        text(
            "INSERT INTO user_permissions (user_id, permission) "
            "SELECT account_user_id, 'ADMIN' FROM user_profiles WHERE party_id = :party_id"
        ),
        {"party_id": party_id},
    )
    await db_session.commit()


async def test_report_snapshotHoldsReportedPersonsLast20OldestFirst_alsoBlockCreatesBlock(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    pair = await _pair(client, "rep.snap")
    for index in range(22):
        await _send(client, pair.owner_token, pair.conversation_id, f"Wiadomość {index}")
    await _send(client, pair.asker_token, pair.conversation_id, "Od zgłaszającego")

    response = await _report(
        client, pair.asker_token, pair.conversation_id, "NATARCZYWY", "  Pisze bez przerwy ", True
    )

    assert response.status_code == 201, response.text
    assert set(response.json()) == {"id"}
    report = await db_session.get(ChatReport, uuid.UUID(response.json()["id"]))
    assert report is not None
    assert (report.reporter_party_id, report.reported_party_id) == (pair.asker, pair.owner)
    assert str(report.conversation_id) == pair.conversation_id
    assert report.reason == "NATARCZYWY" and report.status == ChatReportStatus.NEW
    assert report.comment == "Pisze bez przerwy"
    assert [entry["body"] for entry in report.snapshot] == [
        f"Wiadomość {index}" for index in range(2, 22)
    ]
    assert all(set(entry) == {"body", "created_at"} for entry in report.snapshot)
    blocks = (await db_session.execute(select(PartyBlock))).scalars().all()
    assert [(row.blocker_party_id, row.blocked_party_id) for row in blocks] == [
        (pair.asker, pair.owner)
    ]


async def test_report_sameReportedWithin24h409_after24hAllowed_bannedReporter409(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    pair = await _pair(client, "rep.rate")
    first = await _report(client, pair.asker_token, pair.conversation_id)
    second = await _report(client, pair.asker_token, pair.conversation_id, "BOT")
    await db_session.execute(
        update(ChatReport).values(created_at=datetime.utcnow() - timedelta(hours=25))
    )
    await db_session.commit()
    third = await _report(client, pair.asker_token, pair.conversation_id, "BOT")
    db_session.add(ChatBan(party_id=pair.owner, created_by_party_id=pair.asker))
    await db_session.commit()
    banned = await _report(client, pair.owner_token, pair.conversation_id)

    assert first.status_code == 201, first.text
    assert second.status_code == 409 and second.json()["message"] == REPORT_AGAIN
    assert third.status_code == 201, third.text
    assert banned.status_code == 409 and banned.json()["message"] == BANNED


async def test_report_bellToEveryAdmin_oneAdminAlertMailPerReportedPersonPerDay(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "email_enabled", True)
    monkeypatch.setattr(settings, "email_notifications_enabled", False)
    pair = await _pair(client, "rep.bell")
    other_token, _ = await _register(client, "rep.bell.other@example.com")
    other_id = await _open(client, other_token, "item", pair.item_id)
    _, admin_one = await _register(client, "rep.bell.admin1@example.com")
    _, admin_two = await _register(client, "rep.bell.admin2@example.com")
    for admin in (admin_one, admin_two):
        await _grant_admin(db_session, admin)

    first = await _report(client, pair.asker_token, pair.conversation_id, "BOT")
    second = await _report(client, other_token, other_id, "SPAM")

    assert (first.status_code, second.status_code) == (201, 201)
    admins = await users_service.list_admin_party_ids(db_session)
    assert {admin_one, admin_two} <= set(admins)
    assert pair.owner not in admins
    bells = (
        (
            await db_session.execute(
                select(Notification).where(Notification.kind == NotificationKind.CHAT_REPORTED)
            )
        )
        .scalars()
        .all()
    )
    assert sorted(bell.party_id for bell in bells) == sorted([*admins, *admins])
    name = await db_session.scalar(
        select(UserProfile.display_name).where(UserProfile.party_id == pair.owner)
    )
    assert {bell.message for bell in bells} == {
        f"Nowe zgłoszenie na czacie: {name} — Bot / konto automatyczne.",
        f"Nowe zgłoszenie na czacie: {name} — Spam lub oszustwo.",
    }
    assert {bell.link_path for bell in bells} == {"/admin/chat-reports"}
    mails = (
        (
            await db_session.execute(
                select(EmailMessage).where(EmailMessage.template == EmailTemplate.ADMIN_ALERT)
            )
        )
        .scalars()
        .all()
    )
    assert sorted(mail.party_id for mail in mails) == sorted(admins)
    assert all(mail.stream == EmailStream.TRANSACTIONAL and mail.category is None for mail in mails)
    assert all(mail.idempotency_key.startswith(f"chat_report:{pair.owner}:") for mail in mails)


@pytest.mark.usefixtures("_restore_classifier")
async def test_report_commentRejected400_moderationUnavailable503_tooLong400_noReport(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    pair = await _pair(client, "rep.mod")
    monkeypatch.setattr(settings, "moderation_text_enabled", True)
    text_guard.set_classifier(_RejectingClassifier())
    rejected = await _report(client, pair.asker_token, pair.conversation_id, comment="brzydko")
    text_guard.set_classifier(None)
    unavailable = await _report(client, pair.asker_token, pair.conversation_id, comment="Uwaga")
    too_long = await _report(client, pair.asker_token, pair.conversation_id, comment="x" * 501)
    oversized = await _report(client, pair.asker_token, pair.conversation_id, comment="x" * 2001)

    assert rejected.status_code == 400
    assert rejected.json()["message"] == (
        "Komentarz do zgłoszenia narusza zasady społeczności. Zmień go i spróbuj ponownie."
    )
    assert unavailable.status_code == 503
    assert too_long.status_code == 400
    assert too_long.json()["message"] == "Komentarz może mieć najwyżej 500 znaków."
    assert oversized.status_code == 400
    assert set(oversized.json()["fieldErrors"]) == {"comment"}
    assert (await db_session.execute(select(ChatReport))).scalars().all() == []


async def test_report_groupThread409_blockedCallerMayStillReport201(
    client: AsyncClient,
) -> None:
    pair = await _pair(client, "rep.kinds")
    org_token, _ = await _register(client, "rep.kinds.org@example.com", "ORGANIZER")
    group_id = await _create_circle(client, org_token, "Rep krąg", "PRIVATE")
    group_conversation_id = await _open(client, org_token, "group", group_id)
    assert await _block(client, pair.owner_token, pair.conversation_id) == 204

    on_group = await _report(client, org_token, group_conversation_id)
    blocked_reports = await _report(client, pair.asker_token, pair.conversation_id)

    assert on_group.status_code == 409 and on_group.json()["message"] == NOT_ONE_TO_ONE
    assert blocked_reports.status_code == 201, blocked_reports.text


async def test_adminReportCount_returnsNewCountInOneStatement(
    client: AsyncClient, db_session: AsyncSession, engine: AsyncEngine
) -> None:
    admin = await _admin(client, db_session, "rep.count.admin@example.com")
    pair = await _pair(client, "rep.count")
    other_token, _ = await _register(client, "rep.count.other@example.com")
    other_id = await _open(client, other_token, "item", pair.item_id)
    await _report(client, pair.asker_token, pair.conversation_id)
    dismissed = await _report(client, other_token, other_id)
    await client.post(f"/api/admin/chat-reports/{dismissed.json()['id']}/dismiss", headers=admin)

    response = await client.get("/api/admin/chat-reports/count", headers=admin)
    with count_queries(engine) as statements:
        count = await admin_moderation.count_new_reports(db_session)

    assert response.status_code == 200, response.text
    assert response.json() == {"count": 1}
    assert count == 1
    assert len(statements) == 1


async def test_adminReportList_newAndResolvedTabs_exactKeysAndCounts_badStatus400(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    admin = await _admin(client, db_session, "rep.list.admin@example.com")
    pair = await _pair(client, "rep.list")
    await _send(client, pair.owner_token, pair.conversation_id, "Kup teraz!")
    other_token, _ = await _register(client, "rep.list.other@example.com")
    other_id = await _open(client, other_token, "item", pair.item_id)
    await _report(client, pair.asker_token, pair.conversation_id, "SPAM", "Oszust")
    dismissed = await _report(client, other_token, other_id, "BOT")
    await client.post(f"/api/admin/chat-reports/{dismissed.json()['id']}/dismiss", headers=admin)
    names = dict(
        (
            await db_session.execute(
                select(UserProfile.party_id, UserProfile.display_name).where(
                    UserProfile.party_id.in_([pair.owner, pair.asker])
                )
            )
        )
        .tuples()
        .all()
    )

    new = await client.get("/api/admin/chat-reports?status=NEW", headers=admin)
    resolved = await client.get("/api/admin/chat-reports?status=RESOLVED", headers=admin)
    bad = await client.get("/api/admin/chat-reports?status=BANNED", headers=admin)

    assert new.status_code == 200, new.text
    assert set(new.json()) == {"items", "counts"}
    assert new.json()["counts"] == {"new": 1, "resolved": 1}
    [row] = new.json()["items"]
    assert set(row) == {
        "id",
        "reported_party_id",
        "reported_name",
        "reports_against_count",
        "reason",
        "reporter_name",
        "comment",
        "status",
        "created_at",
        "resolved_at",
        "snapshot",
    }
    assert (row["reported_party_id"], row["reported_name"], row["reporter_name"]) == (
        str(pair.owner),
        names[pair.owner],
        names[pair.asker],
    )
    assert (row["reason"], row["comment"], row["status"], row["resolved_at"]) == (
        "SPAM",
        "Oszust",
        "NEW",
        None,
    )
    assert row["reports_against_count"] == 2
    assert [set(entry) for entry in row["snapshot"]] == [{"body", "created_at"}]
    assert row["snapshot"][0]["body"] == "Kup teraz!"
    [done] = resolved.json()["items"]
    assert (done["status"], done["reason"], done["snapshot"]) == ("DISMISSED", "BOT", [])
    assert done["resolved_at"] is not None
    assert bad.status_code == 400
