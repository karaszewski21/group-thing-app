"""`POST /api/conversations/item` get-or-create (spec requirement 12's exact
check order: unknown 404 → own item 409 → existing 200 → deleted 404 →
limiter 429 → insert 201) and `GET /api/conversations/{id}` access for
ITEM threads (asker or owner only, 404 before 403). The thread is keyed by
the item's *current permanent* owner, so an ownership change opens a new
thread while the old one stays readable for its two parties."""

from __future__ import annotations

import uuid
from datetime import datetime

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.groups.models import SwapProposal, SwapProposalStatus
from app.inventory.models import InventoryItem, Reservation, ReservationStatus, ReservationType
from app.messaging.application.send_limiter import limiter
from app.messaging.infrastructure import repository
from app.messaging.models import Conversation
from app.users.models import UserProfile
from tests.conftest import create_location, leaf_category_ids

CONVERSATION_KEYS = {
    "id",
    "kind",
    "title",
    "item",
    "counterpart_name",
    "group_name",
    "term_id",
    "term_occurs_on",
    "counterpart_is_organizer",
    "unread_count",
    "read_only_reason",
    "participant_count",
    "archive_after_days",
}


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def _register(client: AsyncClient, email: str) -> tuple[str, uuid.UUID]:
    response = await client.post(
        "/api/auth/register", json={"role": "GUEST", "email": email, "password": "secret123"}
    )
    assert response.status_code == 201, response.text
    return response.json()["token"], uuid.UUID(response.json()["party_id"])


async def _create_inventory(client: AsyncClient, token: str) -> uuid.UUID:
    response = await client.post(
        "/api/inventories",
        json={"inventory_type": "PERSONAL", "location": None},
        headers=_auth(token),
    )
    assert response.status_code == 201, response.text
    return uuid.UUID(response.json()["id"])


async def _create_item(
    client: AsyncClient, token: str, inventory_id: uuid.UUID, name: str
) -> uuid.UUID:
    product = await client.post(
        "/api/products/resolve",
        json={"name": name, "category_id": (await leaf_category_ids(client, _auth(token)))[0]},
        headers=_auth(token),
    )
    assert product.status_code == 200, product.text
    item = await client.post(
        "/api/inventory-items",
        json={
            "inventory_id": str(inventory_id),
            "product_id": product.json()["id"],
            "condition": "GOOD",
            "location_id": await create_location(client, _auth(token)),
        },
        headers=_auth(token),
    )
    assert item.status_code == 201, item.text
    return uuid.UUID(item.json()["id"])


async def _open(client: AsyncClient, token: str, item_id: uuid.UUID | str) -> tuple[int, dict]:
    response = await client.post(
        "/api/conversations/item", json={"item_id": str(item_id)}, headers=_auth(token)
    )
    return response.status_code, response.json()


async def _display_name(db_session: AsyncSession, party_id: uuid.UUID) -> str:
    return (
        await db_session.execute(
            select(UserProfile.display_name).where(UserProfile.party_id == party_id)
        )
    ).scalar_one()


async def _update_item(db_session: AsyncSession, item_id: uuid.UUID, **values: object) -> None:
    item = await db_session.get(InventoryItem, item_id)
    assert item is not None
    for key, value in values.items():
        setattr(item, key, value)
    await db_session.commit()


async def test_openItemConversation_newThenExisting_returns201Then200WithAccessRules(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    owner_token, owner_party_id = await _register(client, "ic.basic.owner@example.com")
    asker_token, asker_party_id = await _register(client, "ic.basic.asker@example.com")
    outsider_token, _ = await _register(client, "ic.basic.outsider@example.com")
    item_id = await _create_item(
        client, owner_token, await _create_inventory(client, owner_token), "Ic gitara"
    )

    created_status, created = await _open(client, asker_token, item_id)
    reopened_status, reopened = await _open(client, asker_token, item_id)
    own_status, own = await _open(client, owner_token, item_id)
    unknown_status, _ = await _open(client, asker_token, uuid.uuid4())

    assert created_status == 201, created
    assert reopened_status == 200 and reopened["id"] == created["id"]
    assert own_status == 409 and own["message"] == "Nie możesz zapytać o własną rzecz"
    assert unknown_status == 404
    assert set(created) == CONVERSATION_KEYS
    assert set(created["item"]) == {"id", "name", "deleted", "owner_slug"}
    assert created["kind"] == "ITEM" and created["title"] == "Ic gitara"
    assert created["item"] == {
        "id": str(item_id),
        "name": "Ic gitara",
        "deleted": False,
        "owner_slug": str(owner_party_id),
    }
    assert created["counterpart_name"] == await _display_name(db_session, owner_party_id)
    assert created["group_name"] is None and created["term_occurs_on"] is None
    assert created["participant_count"] is None and created["read_only_reason"] is None
    assert created["unread_count"] == 0

    by_owner = await client.get(f"/api/conversations/{created['id']}", headers=_auth(owner_token))
    by_outsider = await client.get(
        f"/api/conversations/{created['id']}", headers=_auth(outsider_token)
    )
    missing = await client.get(f"/api/conversations/{uuid.uuid4()}", headers=_auth(owner_token))

    assert by_owner.status_code == 200, by_owner.text
    assert set(by_owner.json()) == CONVERSATION_KEYS
    assert by_owner.json()["counterpart_name"] == await _display_name(db_session, asker_party_id)
    assert by_outsider.status_code == 403
    assert missing.status_code == 404


async def test_openItemConversation_lentOutItem_resolvesPermanentOwner(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    owner_token, owner_party_id = await _register(client, "ic.lent.owner@example.com")
    borrower_token, _ = await _register(client, "ic.lent.borrower@example.com")
    owner_inventory = await _create_inventory(client, owner_token)
    item_id = await _create_item(client, owner_token, owner_inventory, "Ic rowerek")
    await _update_item(
        db_session,
        item_id,
        inventory_id=await _create_inventory(client, borrower_token),
    )

    borrower_status, borrower_view = await _open(client, borrower_token, item_id)
    owner_status, _ = await _open(client, owner_token, item_id)

    assert borrower_status == 201, borrower_view
    assert borrower_view["counterpart_name"] == await _display_name(db_session, owner_party_id)
    assert owner_status == 409


async def test_openItemConversation_deletedItem_404WithoutThreadAnd200WithThread(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    owner_token, _ = await _register(client, "ic.deleted.owner@example.com")
    asker_token, _ = await _register(client, "ic.deleted.asker@example.com")
    late_token, _ = await _register(client, "ic.deleted.late@example.com")
    item_id = await _create_item(
        client, owner_token, await _create_inventory(client, owner_token), "Ic bęben"
    )
    created_status, created = await _open(client, asker_token, item_id)
    assert created_status == 201, created
    await _update_item(db_session, item_id, deleted_at=datetime.utcnow())

    late_status, _ = await _open(client, late_token, item_id)
    reopened_status, reopened = await _open(client, asker_token, item_id)
    own_status, _ = await _open(client, owner_token, item_id)

    assert late_status == 404
    assert reopened_status == 200 and reopened["id"] == created["id"]
    assert reopened["item"]["deleted"] is True
    assert own_status == 409


async def test_openItemConversation_ownershipChange_opensNewThreadAndOldStaysReadable(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    first_owner_token, first_owner_party_id = await _register(client, "ic.give.first@example.com")
    new_owner_token, new_owner_party_id = await _register(client, "ic.give.new@example.com")
    asker_token, _ = await _register(client, "ic.give.asker@example.com")
    item_id = await _create_item(
        client, first_owner_token, await _create_inventory(client, first_owner_token), "Ic flet"
    )
    _, old_thread = await _open(client, asker_token, item_id)
    new_owner_inventory = await _create_inventory(client, new_owner_token)
    await _update_item(
        db_session,
        item_id,
        inventory_id=new_owner_inventory,
        owner_inventory_id=new_owner_inventory,
    )

    new_status, new_thread = await _open(client, asker_token, item_id)
    first_owner_status, _ = await _open(client, first_owner_token, item_id)
    old_by_asker = await client.get(
        f"/api/conversations/{old_thread['id']}", headers=_auth(asker_token)
    )
    old_by_first_owner = await client.get(
        f"/api/conversations/{old_thread['id']}", headers=_auth(first_owner_token)
    )
    old_by_new_owner = await client.get(
        f"/api/conversations/{old_thread['id']}", headers=_auth(new_owner_token)
    )

    assert new_status == 201 and new_thread["id"] != old_thread["id"]
    assert new_thread["counterpart_name"] == await _display_name(db_session, new_owner_party_id)
    assert first_owner_status == 201
    assert old_by_asker.status_code == 200
    assert old_by_asker.json()["counterpart_name"] == await _display_name(
        db_session, first_owner_party_id
    )
    assert old_by_first_owner.status_code == 200
    assert old_by_new_owner.status_code == 403


async def test_openItemConversation_raceLoser_reselectsWinnerWith200AndRecordsNothing(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    owner_token, _ = await _register(client, "ic.race.owner@example.com")
    asker_token, asker_party_id = await _register(client, "ic.race.asker@example.com")
    inventory_id = await _create_inventory(client, owner_token)
    raced_item = await _create_item(client, owner_token, inventory_id, "Ic bębenek")
    next_item = await _create_item(client, owner_token, inventory_id, "Ic grzechotka")
    winner_status, winner = await _open(client, asker_token, raced_item)
    for _ in range(18):
        limiter.record_new_conversation(asker_party_id)
    real_find = repository.find_item_conversation
    calls: list[None] = []

    async def find_missing_the_winner_once(
        db: AsyncSession, item_id: uuid.UUID, asker: uuid.UUID, owner: uuid.UUID
    ) -> Conversation | None:
        calls.append(None)
        return None if len(calls) == 1 else await real_find(db, item_id, asker, owner)

    monkeypatch.setattr(repository, "find_item_conversation", find_missing_the_winner_once)
    loser_status, loser = await _open(client, asker_token, raced_item)
    monkeypatch.undo()
    twentieth_status, _ = await _open(client, asker_token, next_item)
    threads = await db_session.execute(
        select(func.count()).select_from(Conversation).where(Conversation.item_id == raced_item)
    )

    assert winner_status == 201, winner
    assert loser_status == 200, loser
    assert loser["id"] == winner["id"]
    assert threads.scalar_one() == 1
    assert twentieth_status == 201


async def test_openItemConversation_atNewConversationLimit_newIs429AndReopenIs200(
    client: AsyncClient,
) -> None:
    owner_token, _ = await _register(client, "ic.limit.owner@example.com")
    asker_token, asker_party_id = await _register(client, "ic.limit.asker@example.com")
    inventory_id = await _create_inventory(client, owner_token)
    first_item = await _create_item(client, owner_token, inventory_id, "Ic klocki")
    second_item = await _create_item(client, owner_token, inventory_id, "Ic puzzle")
    first_status, first = await _open(client, asker_token, first_item)
    for _ in range(19):
        limiter.record_new_conversation(asker_party_id)

    limited = await client.post(
        "/api/conversations/item", json={"item_id": str(second_item)}, headers=_auth(asker_token)
    )
    reopened_status, reopened = await _open(client, asker_token, first_item)

    assert first_status == 201
    assert limited.status_code == 429, limited.text
    assert limited.json()["message"].startswith("Za dużo nowych rozmów")
    assert "Retry-After" in limited.headers
    assert reopened_status == 200 and reopened["id"] == first["id"]


async def _create_organization(client: AsyncClient, token: str, name: str) -> None:
    response = await client.post(
        "/api/organizations/mine", json={"name": name}, headers=_auth(token)
    )
    assert response.status_code == 201, response.text


async def test_itemConversation_ownerOwnsOrganization_askerSeesOrganizationNameSenderStaysPerson(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    owner_token, owner_party_id = await _register(client, "ic.org.owner@example.com")
    asker_token, _ = await _register(client, "ic.org.asker@example.com")
    await _create_organization(client, owner_token, "Fundacja Ic Rozmowa")
    item_id = await _create_item(
        client, owner_token, await _create_inventory(client, owner_token), "Ic rower"
    )
    _, created = await _open(client, asker_token, item_id)
    sent = await client.post(
        f"/api/conversations/{created['id']}/messages",
        json={"body": "Dzień dobry"},
        headers=_auth(owner_token),
    )
    assert sent.status_code == 201, sent.text

    by_asker = await client.get(f"/api/conversations/{created['id']}", headers=_auth(asker_token))
    messages = await client.get(
        f"/api/conversations/{created['id']}/messages", headers=_auth(asker_token)
    )

    assert created["counterpart_name"] == "Fundacja Ic Rozmowa"
    assert by_asker.json()["counterpart_name"] == "Fundacja Ic Rozmowa"
    assert messages.status_code == 200, messages.text
    assert [m["sender_name"] for m in messages.json()["items"]] == [
        await _display_name(db_session, owner_party_id)
    ]


async def test_itemConversation_askerOwnsOrganization_ownerSeesAskerProfileName(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    owner_token, _ = await _register(client, "ic.orgasker.owner@example.com")
    asker_token, asker_party_id = await _register(client, "ic.orgasker.asker@example.com")
    await _create_organization(client, asker_token, "Fundacja Ic Pytająca")
    item_id = await _create_item(
        client, owner_token, await _create_inventory(client, owner_token), "Ic lampa"
    )
    _, created = await _open(client, asker_token, item_id)

    by_owner = await client.get(f"/api/conversations/{created['id']}", headers=_auth(owner_token))

    assert by_owner.status_code == 200, by_owner.text
    assert by_owner.json()["counterpart_name"] == await _display_name(db_session, asker_party_id)


INACTIVE = "Ta rezerwacja lub propozycja nie jest już aktywna."


async def _open_as_owner(
    client: AsyncClient, token: str, item_id: uuid.UUID, **counterpart: uuid.UUID
) -> tuple[int, dict]:
    body = {"item_id": str(item_id)} | {key: str(value) for key, value in counterpart.items()}
    response = await client.post("/api/conversations/item", json=body, headers=_auth(token))
    return response.status_code, response.json()


async def _account_user_id(db_session: AsyncSession, party_id: uuid.UUID) -> uuid.UUID:
    return (
        await db_session.execute(
            select(UserProfile.account_user_id).where(UserProfile.party_id == party_id)
        )
    ).scalar_one()


async def _reserve(
    db_session: AsyncSession,
    item_id: uuid.UUID,
    reserver_party_id: uuid.UUID,
    giver_party_id: uuid.UUID,
    status: ReservationStatus = ReservationStatus.PENDING,
) -> uuid.UUID:
    reservation = Reservation(
        item_id=item_id,
        reservation_type=ReservationType.GIFT,
        reserved_by_user_id=await _account_user_id(db_session, reserver_party_id),
        giver_user_id=await _account_user_id(db_session, giver_party_id),
        reserved_at=datetime.utcnow(),
        status=status,
    )
    db_session.add(reservation)
    await db_session.commit()
    return uuid.UUID(str(reservation.id))


async def _propose(
    db_session: AsyncSession,
    item_id: uuid.UUID,
    proposer_party_id: uuid.UUID,
    status: SwapProposalStatus = SwapProposalStatus.PROPOSED,
) -> uuid.UUID:
    proposal = SwapProposal(
        proposer_party_id=proposer_party_id,
        listing_item_id=item_id,
        offered_item_id=uuid.uuid4(),
        proposer_reservation_id=uuid.uuid4(),
        status=status,
    )
    db_session.add(proposal)
    await db_session.commit()
    return uuid.UUID(str(proposal.id))


async def test_openItemConversation_ownerWithReservationOrProposal_reusesCounterpartyThread(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    owner_token, owner_party_id = await _register(client, "ic.owner.owner@example.com")
    reserver_token, reserver_party_id = await _register(client, "ic.owner.reserver@example.com")
    proposer_token, proposer_party_id = await _register(client, "ic.owner.proposer@example.com")
    item_id = await _create_item(
        client, owner_token, await _create_inventory(client, owner_token), "Ic hulajnoga"
    )
    reservation_id = await _reserve(db_session, item_id, reserver_party_id, owner_party_id)
    proposal_id = await _propose(db_session, item_id, proposer_party_id)
    _, reserver_thread = await _open(client, reserver_token, item_id)

    by_reservation_status, by_reservation = await _open_as_owner(
        client, owner_token, item_id, reservation_id=reservation_id
    )
    by_proposal_status, by_proposal = await _open_as_owner(
        client, owner_token, item_id, proposal_id=proposal_id
    )
    proposer_status, proposer_view = await _open(client, proposer_token, item_id)
    plain_status, plain = await _open(client, owner_token, item_id)

    assert by_reservation_status == 200, by_reservation
    assert by_reservation["id"] == reserver_thread["id"]
    assert set(by_reservation) == CONVERSATION_KEYS
    assert by_reservation["counterpart_name"] == await _display_name(db_session, reserver_party_id)
    assert by_proposal_status == 201, by_proposal
    assert by_proposal["counterpart_name"] == await _display_name(db_session, proposer_party_id)
    assert proposer_status == 200 and proposer_view["id"] == by_proposal["id"]
    assert plain_status == 409 and plain["message"] == "Nie możesz zapytać o własną rzecz"


async def test_openItemConversation_ownerPath_refusalOrder404Before403Then409And400(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    owner_token, owner_party_id = await _register(client, "ic.refuse.owner@example.com")
    reserver_token, reserver_party_id = await _register(client, "ic.refuse.reserver@example.com")
    outsider_token, _ = await _register(client, "ic.refuse.outsider@example.com")
    inventory_id = await _create_inventory(client, owner_token)
    item_id = await _create_item(client, owner_token, inventory_id, "Ic sanki")
    other_item = await _create_item(client, owner_token, inventory_id, "Ic narty")
    hidden_item = await _create_item(client, owner_token, inventory_id, "Ic łyżwy")
    private = await client.put(
        f"/api/item-listing-preferences/{hidden_item}",
        json={"mode": "GIFT", "visibility": "PRIVATE"},
        headers=_auth(owner_token),
    )
    assert private.status_code == 200, private.text
    open_reservation = await _reserve(db_session, item_id, reserver_party_id, owner_party_id)
    cancelled = await _reserve(
        db_session, item_id, reserver_party_id, owner_party_id, ReservationStatus.CANCELLED
    )
    foreign = await _reserve(db_session, other_item, reserver_party_id, owner_party_id)
    rejected = await _propose(db_session, item_id, reserver_party_id, SwapProposalStatus.REJECTED)
    hidden_reservation = await _reserve(db_session, hidden_item, reserver_party_id, owner_party_id)

    visible_status, visible = await _open_as_owner(
        client, reserver_token, item_id, reservation_id=open_reservation
    )
    hidden_status, _ = await _open_as_owner(
        client, outsider_token, hidden_item, reservation_id=hidden_reservation
    )
    both = await client.post(
        "/api/conversations/item",
        json={
            "item_id": str(item_id),
            "reservation_id": str(open_reservation),
            "proposal_id": str(rejected),
        },
        headers=_auth(owner_token),
    )
    unknown_status, _ = await _open_as_owner(
        client, owner_token, item_id, reservation_id=uuid.uuid4()
    )
    refusals = [
        await _open_as_owner(client, owner_token, item_id, reservation_id=cancelled),
        await _open_as_owner(client, owner_token, item_id, reservation_id=foreign),
        await _open_as_owner(client, owner_token, item_id, proposal_id=rejected),
    ]

    assert visible_status == 403, visible
    assert hidden_status == 404
    assert both.status_code == 400, both.text
    assert any(
        "Podaj tylko jedno: rezerwację albo propozycję." in message
        for message in both.json()["fieldErrors"].values()
    )
    assert unknown_status == 404
    assert [(status, body["message"]) for status, body in refusals] == [(409, INACTIVE)] * 3
    threads = await db_session.execute(
        select(func.count()).select_from(Conversation).where(Conversation.item_id == item_id)
    )
    assert threads.scalar_one() == 0


async def test_openItemConversation_ownerOpen_exemptFromNewConversationLimiter(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    owner_token, owner_party_id = await _register(client, "ic.exempt.owner@example.com")
    _, reserver_party_id = await _register(client, "ic.exempt.reserver@example.com")
    item_id = await _create_item(
        client, owner_token, await _create_inventory(client, owner_token), "Ic deskorolka"
    )
    reservation_id = await _reserve(db_session, item_id, reserver_party_id, owner_party_id)
    for _ in range(20):
        limiter.record_new_conversation(owner_party_id)

    status, created = await _open_as_owner(
        client, owner_token, item_id, reservation_id=reservation_id
    )

    assert status == 201, created
    assert created["read_only_reason"] is None
