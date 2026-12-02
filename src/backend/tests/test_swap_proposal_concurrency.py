"""Several pending swap proposals per listed item (implementation/spec.md
FR1, FR3, FR4): each race between proposal paths ends with one winner and
a 409 for the loser, never a 500. Races are deterministic stand-ins: the
rival runs to its commit inside the monkeypatched lock call the loser is
about to make, so the loser re-checks after its lock and sees the rival's
result."""

from __future__ import annotations

import asyncio
import uuid
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.core import clock
from app.groups import service
from app.groups.infrastructure import inventory_bridge, repository
from app.groups.models import SwapProposal, SwapProposalStatus
from app.inventory.application.inventory_items import get_item_balance
from app.inventory.models import (
    BalanceStatus,
    InventoryItem,
    Reservation,
    ReservationStatus,
    ReservationType,
)
from tests import test_points_awards_contexts
from tests.test_event_item_reservations import _listed_items
from tests.test_points_purchase_flow import _committed_purge
from tests.test_term_item_listings import (
    _auth,
    _notifications,
    _principal,
    _propose_in_term,
    _register,
    _register_personal_item,
    _rsvp,
    _swap_listing,
    _two_proposals,
)

committed_client = test_points_awards_contexts.committed_client

NOT_LISTED = "Ta rzecz nie jest już wystawiona do zamiany"
RESOLVED = "Ta propozycja została już rozstrzygnięta"


async def _swap_offer(
    client: AsyncClient,
    db_session: AsyncSession,
    group_id: uuid.UUID,
    term_id: uuid.UUID,
    prefix: str,
) -> tuple[str, uuid.UUID]:
    """Another attendee with one SWAP-moded item to offer."""
    token, _ = await _register(client, "GUEST", f"{prefix}@example.com")
    await _rsvp(client, token, group_id, term_id)
    item_id = await _register_personal_item(client, token, f"Oferta {prefix}")
    await service.set_item_listing_preference(
        db_session, _principal(token), item_id, ReservationType.SWAP
    )
    return token, item_id


async def _another_swap_item(
    client: AsyncClient,
    db_session: AsyncSession,
    token: str,
    sibling_item_id: uuid.UUID,
) -> uuid.UUID:
    """A second SWAP-moded item in the inventory holding `sibling_item_id`
    (a user has one PERSONAL inventory)."""
    sibling = (
        await db_session.execute(select(InventoryItem).where(InventoryItem.id == sibling_item_id))
    ).scalar_one()
    response = await client.post(
        "/api/inventory-items",
        json={
            "inventory_id": str(sibling.inventory_id),
            "product_id": str(sibling.product_id),
            "condition": "GOOD",
            "location_id": str(sibling.location_id),
        },
        headers=_auth(token),
    )
    assert response.status_code == 201, response.text
    item_id = uuid.UUID(response.json()["id"])
    await service.set_item_listing_preference(
        db_session, _principal(token), item_id, ReservationType.SWAP
    )
    return item_id


async def _statuses(
    db_session: AsyncSession, proposal_ids: list[uuid.UUID]
) -> list[SwapProposalStatus]:
    rows = (
        await db_session.execute(
            select(SwapProposal.id, SwapProposal.status)
            .where(SwapProposal.id.in_(proposal_ids))
            .execution_options(populate_existing=True)
        )
    ).all()
    by_id = {row.id: row.status for row in rows}
    return [by_id[proposal_id] for proposal_id in proposal_ids]


async def _propose(
    client: AsyncClient, token: str, term_id: uuid.UUID, listing: uuid.UUID, offered: uuid.UUID
) -> Any:
    return await client.post(
        f"/api/items/{listing}/propose",
        json={"context": {"kind": "TERM", "id": str(term_id)}, "offered_item_id": str(offered)},
        headers=_auth(token),
    )


async def test_acceptSwapProposal_concurrentAcceptOfRival_oneWinsOtherReturns409(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    lister, first, group_id, term_id, listed, first_item = await _swap_listing(
        client, db_session, "spc1"
    )
    second, second_item = await _swap_offer(client, db_session, group_id, term_id, "spc1-second")
    first_proposal = await _propose_in_term(
        db_session, _principal(first), listed, first_item, term_id
    )
    second_proposal = await _propose_in_term(
        db_session, _principal(second), listed, second_item, term_id
    )
    original_lock = repository.lock_item_listing_preference
    raced = False

    async def lock_after_rival_accepts(db: AsyncSession, item_id: uuid.UUID) -> Any:
        nonlocal raced
        if not raced:
            raced = True
            winner = await service.accept_swap_proposal(db, _principal(lister), second_proposal.id)
            assert winner.status == SwapProposalStatus.ACCEPTED
        return await original_lock(db, item_id)

    monkeypatch.setattr(repository, "lock_item_listing_preference", lock_after_rival_accepts)

    response = await client.post(
        f"/api/swap-proposals/{first_proposal.id}/accept", headers=_auth(lister)
    )

    assert response.status_code == 409, response.text
    assert response.json()["message"] == RESOLVED
    assert await _statuses(db_session, [first_proposal.id, second_proposal.id]) == [
        SwapProposalStatus.REJECTED,
        SwapProposalStatus.ACCEPTED,
    ]
    assert (await get_item_balance(db_session, first_item)).status == BalanceStatus.AVAILABLE


async def test_acceptSwapProposal_unlistedWhileWaitingOnLock_returns409NotListed(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    lister, taker, _, term_id, listed, offered = await _swap_listing(client, db_session, "spc2")
    proposal = await _propose_in_term(db_session, _principal(taker), listed, offered, term_id)
    original_lock = repository.lock_item_listing_preference
    raced = False

    async def lock_after_unlist(db: AsyncSession, item_id: uuid.UUID) -> Any:
        nonlocal raced
        if not raced:
            raced = True
            await service.set_item_listing_preference(db, _principal(lister), listed, None)
        return await original_lock(db, item_id)

    monkeypatch.setattr(repository, "lock_item_listing_preference", lock_after_unlist)

    response = await client.post(f"/api/swap-proposals/{proposal.id}/accept", headers=_auth(lister))

    assert response.status_code == 409, response.text
    assert response.json()["message"] == NOT_LISTED
    assert await _statuses(db_session, [proposal.id]) == [SwapProposalStatus.REJECTED]
    assert (await get_item_balance(db_session, offered)).status == BalanceStatus.AVAILABLE


async def test_acceptAndReject_afterUnlistFromStaleList_owner409StrangerForbidden(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    lister, taker, _, term_id, listed, offered = await _swap_listing(client, db_session, "spc3")
    proposal = await _propose_in_term(db_session, _principal(taker), listed, offered, term_id)
    stranger, _ = await _register(client, "GUEST", "spc3.stranger@example.com")
    await service.set_item_listing_preference(db_session, _principal(lister), listed, None)

    accept = await client.post(f"/api/swap-proposals/{proposal.id}/accept", headers=_auth(lister))
    reject = await client.post(f"/api/swap-proposals/{proposal.id}/reject", headers=_auth(lister))
    foreign = await client.post(
        f"/api/swap-proposals/{proposal.id}/accept", headers=_auth(stranger)
    )

    assert (accept.status_code, accept.json()["message"]) == (409, NOT_LISTED)
    assert (reject.status_code, reject.json()["message"]) == (409, NOT_LISTED)
    assert foreign.status_code == 403, foreign.text


async def test_proposeSwap_offeredItemHasPendingProposals_returns409(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    _, taker, group_id, term_id, listed, offered = await _swap_listing(client, db_session, "spc4")
    rival, rival_item = await _swap_offer(client, db_session, group_id, term_id, "spc4-rival")
    await _propose_in_term(db_session, _principal(rival), offered, rival_item, term_id)

    response = await _propose(client, taker, term_id, listed, offered)

    assert response.status_code == 409, response.text
    assert response.json()["message"] == (
        "Rzecz, którą oferujesz, ma propozycje zamiany — najpierw je rozstrzygnij."
    )
    assert (await get_item_balance(db_session, offered)).status == BalanceStatus.AVAILABLE


async def test_proposeSwap_samePairAgainWithOtherItem_returns409(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    _, taker, _, term_id, listed, offered = await _swap_listing(client, db_session, "spc5")
    other_item = await _another_swap_item(client, db_session, taker, offered)
    await _propose_in_term(db_session, _principal(taker), listed, offered, term_id)

    response = await _propose(client, taker, term_id, listed, other_item)

    assert response.status_code == 409, response.text
    assert response.json()["message"] == (
        "Masz już propozycję zamiany za tę rzecz — wycofaj ją, aby zaproponować inną."
    )
    assert (await get_item_balance(db_session, other_item)).status == BalanceStatus.AVAILABLE


async def test_rejectAndAccept_rivalAutoRejectedByAcceptFromStaleList_returns409Resolved(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """The owner's page still shows the rival after accepting another
    proposal; acting on it answers the resolved 409 and notifies no one
    again."""
    lister, _, rival_token, _, _, proposal, rival = await _two_proposals(client, db_session, "spc6")
    await service.accept_swap_proposal(db_session, _principal(lister), proposal.id)

    reject = await client.post(f"/api/swap-proposals/{rival.id}/reject", headers=_auth(lister))
    accept = await client.post(f"/api/swap-proposals/{rival.id}/accept", headers=_auth(lister))

    assert (reject.status_code, reject.json()["message"]) == (409, RESOLVED)
    assert (accept.status_code, accept.json()["message"]) == (409, RESOLVED)
    assert await _statuses(db_session, [proposal.id, rival.id]) == [
        SwapProposalStatus.ACCEPTED,
        SwapProposalStatus.REJECTED,
    ]
    assert len(await _notifications(client, rival_token, "SWAP_REJECTED")) == 1
    assert (await get_item_balance(db_session, rival.offered_item_id)).status == (
        BalanceStatus.AVAILABLE
    )


async def test_getItemForUpdate_heldLock_reservationInsertDoesNotWait_secondLockDoes(
    committed_client: AsyncClient, engine: AsyncEngine
) -> None:
    """The listing-preference write's item lock is `FOR NO KEY UPDATE`: a
    reservation insert for the item (its FK check takes `FOR KEY SHARE`, as
    accept and propose do while holding a preference lock) goes through,
    while a second listing writer of the same item waits."""
    client = committed_client
    suffix = uuid.uuid4().hex[:10]
    owner, owner_party = await _register(client, "GUEST", f"spc.lock.{suffix}@example.com")
    parties = [owner_party]
    try:
        (item_id,) = await _listed_items(client, owner, (f"Sanki spc.lock {suffix}", "SWAP"))
        async with AsyncSession(engine) as db:
            user_id = (
                await db.execute(
                    text("SELECT account_user_id FROM user_profiles WHERE party_id = :p"),
                    {"p": owner_party},
                )
            ).scalar_one()
        async with (
            AsyncSession(engine) as holder,
            AsyncSession(engine) as inserter,
            AsyncSession(engine) as writer,
        ):
            await inventory_bridge.get_item_for_update(holder, item_id)

            inserter.add(
                Reservation(
                    item_id=item_id,
                    reservation_type=ReservationType.SWAP,
                    reserved_by_user_id=user_id,
                    giver_user_id=user_id,
                    reserved_at=clock.local_now(),
                    status=ReservationStatus.PENDING,
                )
            )
            await asyncio.wait_for(inserter.flush(), timeout=5)
            await inserter.rollback()

            second = asyncio.create_task(inventory_bridge.get_item_for_update(writer, item_id))
            await asyncio.sleep(0.5)
            assert not second.done()
            await holder.rollback()
            await asyncio.wait_for(second, timeout=10)
            await writer.rollback()
    finally:
        await _committed_purge(engine, parties)
