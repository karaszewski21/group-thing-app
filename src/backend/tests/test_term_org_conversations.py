"""`POST /api/conversations/term-org` (spec requirements 5–7): a 1:1 thread
between a Term's asker and the Circle's organizer at open time. Without
`party_id` the caller asks (404 private non-member → 409 no organizer →
409 self); with `party_id` the current organizer writes to an active,
account-backed attendee. An organizer change leaves the old thread
read-only (`ORGANIZER_CHANGED`) and the next open starts a new one; a
soft-deleted Circle returns an existing thread read-only, else 404."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import clock
from app.groups import service as groups_service
from app.groups.models import Group
from app.messaging.application.send_limiter import limiter
from app.messaging.models import ChatBan, PartyBlock
from tests.conftest import create_location, seed_legacy_guest


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def _register(client: AsyncClient, role: str, email: str) -> tuple[str, uuid.UUID]:
    response = await client.post(
        "/api/auth/register", json={"role": role, "email": email, "password": "secret123"}
    )
    assert response.status_code == 201, response.text
    return response.json()["token"], uuid.UUID(response.json()["party_id"])


async def _circle_and_term(
    client: AsyncClient, token: str, name: str, visibility: str = "PUBLIC"
) -> tuple[uuid.UUID, uuid.UUID, datetime]:
    circle = await client.post(
        "/api/groups/mine/new", json={"name": name, "visibility": visibility}, headers=_auth(token)
    )
    assert circle.status_code == 201, circle.text
    occurs_on = (clock.local_now() + timedelta(days=3)).replace(microsecond=0)
    term = await client.post(
        "/api/terms",
        json={
            "location_id": await create_location(client, _auth(token)),
            "group_id": circle.json()["id"],
            "occurs_on": occurs_on.isoformat(),
        },
        headers=_auth(token),
    )
    assert term.status_code == 201, term.text
    return uuid.UUID(circle.json()["id"]), uuid.UUID(term.json()["id"]), occurs_on


async def _rsvp(client: AsyncClient, token: str, group_id: uuid.UUID, term_id: uuid.UUID) -> str:
    response = await client.post(
        f"/api/groups/{group_id}/rsvp",
        json={"term_id": str(term_id), "child_count": 1},
        headers=_auth(token),
    )
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


async def _open(
    client: AsyncClient, token: str, term_id: uuid.UUID, party_id: uuid.UUID | None = None
) -> tuple[int, dict]:
    body = {"term_id": str(term_id)}
    if party_id is not None:
        body["party_id"] = str(party_id)
    response = await client.post("/api/conversations/term-org", json=body, headers=_auth(token))
    return response.status_code, response.json()


async def _end_leadership(client: AsyncClient, token: str, group_id: uuid.UUID) -> None:
    leadership = await client.get(f"/api/groups/{group_id}/leadership", headers=_auth(token))
    assert leadership.status_code == 200, leadership.text
    ended = await client.post(
        f"/api/leaderships/{leadership.json()['id']}/end", headers=_auth(token)
    )
    assert ended.status_code == 200, ended.text


async def test_openTermOrg_askerBeforeRsvp_201ThenInboxRowAndRefusalOrder(
    client: AsyncClient,
) -> None:
    org_token, _ = await _register(client, "ORGANIZER", "to.ask.org@example.com")
    asker_token, _ = await _register(client, "GUEST", "to.ask.asker@example.com")
    group_id, term_id, occurs_on = await _circle_and_term(client, org_token, "To pytania")
    _, private_term, _ = await _circle_and_term(client, org_token, "To prywatny", "PRIVATE")
    leaderless_token, _ = await _register(client, "ORGANIZER", "to.ask.leaderless@example.com")
    leaderless_group, leaderless_term, _ = await _circle_and_term(
        client, leaderless_token, "To bez organizatora"
    )
    await _end_leadership(client, leaderless_token, leaderless_group)

    created_status, created = await _open(client, asker_token, term_id)
    again_status, again = await _open(client, asker_token, term_id)
    self_status, self_body = await _open(client, org_token, term_id)
    private_status, _ = await _open(client, asker_token, private_term)
    leaderless_status, leaderless = await _open(client, asker_token, leaderless_term)
    unknown_status, _ = await _open(client, asker_token, uuid.uuid4())
    sent = await client.post(
        f"/api/conversations/{created['id']}/messages",
        json={"body": "Czy mogę przyjść z rowerem?"},
        headers=_auth(asker_token),
    )
    asker_inbox = await client.get("/api/conversations", headers=_auth(asker_token))
    org_inbox = await client.get("/api/conversations", headers=_auth(org_token))

    assert created_status == 201, created
    assert again_status == 200 and again["id"] == created["id"]
    assert created["kind"] == "TERM_ORG"
    assert created["title"] == created["group_name"] == "To pytania"
    assert created["term_id"] == str(term_id)
    assert created["term_occurs_on"] == occurs_on.isoformat()
    assert created["counterpart_is_organizer"] is True
    assert created["read_only_reason"] is None and created["participant_count"] is None
    assert self_status == 409 and self_body["message"] == "Jesteś organizatorem tego terminu."
    assert private_status == 404
    assert leaderless_status == 409
    assert leaderless["message"] == "Ta grupa nie ma teraz organizatora."
    assert unknown_status == 404
    assert sent.status_code == 201, sent.text
    asker_rows = [row for row in asker_inbox.json()["items"] if row["id"] == created["id"]]
    org_rows = [row for row in org_inbox.json()["items"] if row["id"] == created["id"]]
    assert len(asker_rows) == 1 and len(org_rows) == 1
    assert asker_rows[0]["kind"] == "TERM_ORG"
    assert asker_rows[0]["title"] == "To pytania"
    assert asker_rows[0]["term_occurs_on"] == occurs_on.isoformat()
    assert asker_rows[0]["counterpart_is_organizer"] is True
    assert org_rows[0]["counterpart_is_organizer"] is False
    assert org_rows[0]["unread_count"] == 1


async def test_openTermOrg_organizerWithPartyId_onlyActiveAttendeesWithAccount(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    org_token, org_party_id = await _register(client, "ORGANIZER", "to.org.org@example.com")
    attendee_token, attendee_party_id = await _register(
        client, "GUEST", "to.org.attendee@example.com"
    )
    withdrawn_token, withdrawn_party_id = await _register(
        client, "GUEST", "to.org.withdrawn@example.com"
    )
    _, stranger_party_id = await _register(client, "GUEST", "to.org.stranger@example.com")
    group_id, term_id, _ = await _circle_and_term(client, org_token, "To organizator")
    await _rsvp(client, attendee_token, group_id, term_id)
    withdrawn_rsvp = await _rsvp(client, withdrawn_token, group_id, term_id)
    withdraw = await client.post(
        f"/api/groups/mine/attendances/{withdrawn_rsvp}/withdraw", headers=_auth(withdrawn_token)
    )
    assert withdraw.status_code == 200, withdraw.text
    guest_party_id = await seed_legacy_guest(db_session, "Gość To", term_id=term_id)

    created_status, created = await _open(client, org_token, term_id, attendee_party_id)
    attendee_status, attendee_view = await _open(client, attendee_token, term_id)
    not_organizer_status, _ = await _open(client, attendee_token, term_id, org_party_id)
    refusals = [
        await _open(client, org_token, term_id, party_id)
        for party_id in (stranger_party_id, withdrawn_party_id, org_party_id, guest_party_id)
    ]

    assert created_status == 201, created
    assert created["counterpart_is_organizer"] is False
    assert attendee_status == 200 and attendee_view["id"] == created["id"]
    assert attendee_view["counterpart_is_organizer"] is True
    assert not_organizer_status == 403
    not_attending = "Ta osoba nie jest zapisana na ten termin."
    assert [(status, body["message"]) for status, body in refusals] == [
        (409, not_attending),
        (409, not_attending),
        (409, not_attending),
        (409, "Ta osoba nie ma konta — nie można do niej napisać."),
    ]


async def test_openTermOrg_organizerChange_oldThreadReadOnlyAndNextOpenIsNew(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    org_token, _ = await _register(client, "ORGANIZER", "to.change.org@example.com")
    new_org_token, new_org_party_id = await _register(
        client, "ORGANIZER", "to.change.new@example.com"
    )
    asker_token, _ = await _register(client, "GUEST", "to.change.asker@example.com")
    group_id, term_id, _ = await _circle_and_term(client, org_token, "To zmiana")
    _, old_thread = await _open(client, asker_token, term_id)
    await groups_service.assign_leadership(
        db_session, group_id, new_org_party_id, clock.local_now().date()
    )

    old_view = await client.get(f"/api/conversations/{old_thread['id']}", headers=_auth(org_token))
    refused = await client.post(
        f"/api/conversations/{old_thread['id']}/messages",
        json={"body": "Halo?"},
        headers=_auth(asker_token),
    )
    new_status, new_thread = await _open(client, asker_token, term_id)
    by_new_org = await client.get(
        f"/api/conversations/{new_thread['id']}", headers=_auth(new_org_token)
    )

    assert old_view.status_code == 200, old_view.text
    assert old_view.json()["read_only_reason"] == "ORGANIZER_CHANGED"
    assert refused.status_code == 409
    assert refused.json()["message"] == "Organizator się zmienił — rozmowa jest tylko do odczytu."
    assert new_status == 201 and new_thread["id"] != old_thread["id"]
    assert new_thread["read_only_reason"] is None
    assert by_new_org.status_code == 200, by_new_org.text


async def test_openTermOrg_softDeletedGroup_existingThreadReadOnlyElse404(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    org_token, _ = await _register(client, "ORGANIZER", "to.deleted.org@example.com")
    asker_token, asker_party_id = await _register(client, "GUEST", "to.deleted.asker@example.com")
    late_token, _ = await _register(client, "GUEST", "to.deleted.late@example.com")
    group_id, term_id, _ = await _circle_and_term(client, org_token, "To usunięta")
    _, thread = await _open(client, asker_token, term_id)
    group = await db_session.get(Group, group_id)
    assert group is not None
    group.deleted_at = datetime.utcnow()
    await db_session.commit()

    asker_status, asker_view = await _open(client, asker_token, term_id)
    owner_status, owner_view = await _open(client, org_token, term_id, asker_party_id)
    late_status, _ = await _open(client, late_token, term_id)

    assert asker_status == 200 and asker_view["id"] == thread["id"]
    assert asker_view["read_only_reason"] == "GROUP_DELETED"
    assert owner_status == 200 and owner_view["id"] == thread["id"]
    assert owner_view["read_only_reason"] == "GROUP_DELETED"
    assert late_status == 404


async def test_openTermOrg_askerLimitedBannedOrBlocked_refused_organizerExemptFromLimiter(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    org_token, org_party_id = await _register(client, "ORGANIZER", "to.safety.org@example.com")
    limited_token, limited_party_id = await _register(
        client, "GUEST", "to.safety.limited@example.com"
    )
    banned_token, banned_party_id = await _register(client, "GUEST", "to.safety.banned@example.com")
    blocked_token, blocked_party_id = await _register(
        client, "GUEST", "to.safety.blocked@example.com"
    )
    attendee_token, attendee_party_id = await _register(
        client, "GUEST", "to.safety.attendee@example.com"
    )
    group_id, term_id, _ = await _circle_and_term(client, org_token, "To bezpieczeństwo")
    await _rsvp(client, attendee_token, group_id, term_id)
    db_session.add(ChatBan(party_id=banned_party_id, created_by_party_id=org_party_id))
    db_session.add(PartyBlock(blocker_party_id=org_party_id, blocked_party_id=blocked_party_id))
    await db_session.commit()
    for _ in range(20):
        limiter.record_new_conversation(limited_party_id)
        limiter.record_new_conversation(org_party_id)

    limited = await client.post(
        "/api/conversations/term-org",
        json={"term_id": str(term_id)},
        headers=_auth(limited_token),
    )
    banned_status, banned = await _open(client, banned_token, term_id)
    blocked_status, blocked = await _open(client, blocked_token, term_id)
    organizer_status, _ = await _open(client, org_token, term_id, attendee_party_id)

    assert limited.status_code == 429, limited.text
    assert limited.json()["message"].startswith("Za dużo nowych rozmów")
    assert banned_status == 409
    assert banned["message"] == "Twoje konto ma zablokowaną możliwość pisania na czacie."
    assert blocked_status == 409
    assert blocked["message"] == "Nie możesz rozpocząć rozmowy z tą osobą."
    assert organizer_status == 201
