"""Withdrawing a pending swap proposal (implementation/spec.md FR5): only
the proposer may withdraw, only while the proposal is PROPOSED; the offered
item becomes available again and the listing owner gets a SWAP_WITHDRAWN
bell, mailed through the outbox."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.email.models import EmailCategory, EmailMessage
from app.groups import service
from app.groups.infrastructure import repository
from app.groups.models import SwapProposal, SwapProposalStatus
from app.inventory.application.inventory_items import get_item_balance
from app.inventory.models import BalanceStatus
from app.users.service import get_profile_by_principal
from tests.test_term_item_listings import (
    _auth,
    _notifications,
    _principal,
    _propose_in_term,
    _register,
    _swap_listing,
)

RESOLVED = "Ta propozycja została już rozstrzygnięta"


async def _stored_status(db_session: AsyncSession, proposal_id: object) -> SwapProposalStatus:
    return (
        await db_session.execute(
            select(SwapProposal.status)
            .where(SwapProposal.id == proposal_id)
            .execution_options(populate_existing=True)
        )
    ).scalar_one()


async def test_withdrawSwapProposal_proposer_withdrawsReleasesOfferedAndNotifiesOwner(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "email_enabled", True)
    monkeypatch.setattr(settings, "email_notifications_enabled", True)
    lister, taker, _, term_id, listed, offered = await _swap_listing(client, db_session, "spw1")
    proposal = await _propose_in_term(db_session, _principal(taker), listed, offered, term_id)
    proposer = await get_profile_by_principal(db_session, _principal(taker))
    owner = await get_profile_by_principal(db_session, _principal(lister))

    response = await client.post(
        f"/api/swap-proposals/{proposal.id}/withdraw", headers=_auth(taker)
    )

    assert response.status_code == 200, response.text
    assert response.json()["id"] == str(proposal.id)
    assert response.json()["status"] == "WITHDRAWN"
    assert await _stored_status(db_session, proposal.id) == SwapProposalStatus.WITHDRAWN
    assert (await get_item_balance(db_session, offered)).status == BalanceStatus.AVAILABLE
    [bell] = await _notifications(client, lister, "SWAP_WITHDRAWN")
    assert bell["message"] == (
        f"Propozycja zamiany od „{proposer.display_name}” za „Lista spw1” została wycofana"
    )
    assert bell["link_path"] == f"/{owner.party_id}/product/{listed}"
    mail = (
        await db_session.execute(
            select(EmailMessage).where(
                EmailMessage.party_id == owner.party_id,
                EmailMessage.notification_kind == "SWAP_WITHDRAWN",
            )
        )
    ).scalar_one()
    assert mail.notification_id == uuid.UUID(str(bell["id"]))
    assert mail.category == EmailCategory.RESERVATIONS


async def test_withdrawSwapProposal_notTheProposer_returns403(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    lister, taker, _, term_id, listed, offered = await _swap_listing(client, db_session, "spw2")
    proposal = await _propose_in_term(db_session, _principal(taker), listed, offered, term_id)
    stranger, _ = await _register(client, "GUEST", "spw2.stranger@example.com")

    by_owner = await client.post(
        f"/api/swap-proposals/{proposal.id}/withdraw", headers=_auth(lister)
    )
    by_stranger = await client.post(
        f"/api/swap-proposals/{proposal.id}/withdraw", headers=_auth(stranger)
    )

    assert by_owner.status_code == 403, by_owner.text
    assert by_stranger.status_code == 403, by_stranger.text
    assert await _stored_status(db_session, proposal.id) == SwapProposalStatus.PROPOSED


async def test_withdrawSwapProposal_unknownId_returns404(client: AsyncClient) -> None:
    token, _ = await _register(client, "GUEST", "spw3@example.com")

    response = await client.post(
        f"/api/swap-proposals/{uuid.uuid4()}/withdraw", headers=_auth(token)
    )

    assert response.status_code == 404, response.text


async def test_withdrawSwapProposal_alreadyRejected_returns409Resolved(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    lister, taker, _, term_id, listed, offered = await _swap_listing(client, db_session, "spw4")
    proposal = await _propose_in_term(db_session, _principal(taker), listed, offered, term_id)
    await service.reject_swap_proposal(db_session, _principal(lister), proposal.id)

    response = await client.post(
        f"/api/swap-proposals/{proposal.id}/withdraw", headers=_auth(taker)
    )

    assert response.status_code == 409, response.text
    assert response.json()["message"] == RESOLVED


async def test_withdrawSwapProposal_ownerAcceptsWhileWaitingOnLock_returns409(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    lister, taker, _, term_id, listed, offered = await _swap_listing(client, db_session, "spw5")
    proposal = await _propose_in_term(db_session, _principal(taker), listed, offered, term_id)
    original_lock = repository.lock_item_listing_preference
    raced = False

    async def lock_after_owner_accepts(db: AsyncSession, item_id: uuid.UUID) -> Any:
        nonlocal raced
        if not raced:
            raced = True
            await service.accept_swap_proposal(db, _principal(lister), proposal.id)
        return await original_lock(db, item_id)

    monkeypatch.setattr(repository, "lock_item_listing_preference", lock_after_owner_accepts)

    response = await client.post(
        f"/api/swap-proposals/{proposal.id}/withdraw", headers=_auth(taker)
    )

    assert response.status_code == 409, response.text
    assert response.json()["message"] == RESOLVED
    assert await _stored_status(db_session, proposal.id) == SwapProposalStatus.ACCEPTED
    assert await _notifications(client, lister, "SWAP_WITHDRAWN") == []


async def test_withdrawSwapProposal_afterUnlist_returns409(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """Unlisting auto-rejects the proposal; a withdraw from a stale page
    finds no preference, carries on and answers the resolved 409."""
    lister, taker, _, term_id, listed, offered = await _swap_listing(client, db_session, "spw6")
    proposal = await _propose_in_term(db_session, _principal(taker), listed, offered, term_id)
    await service.set_item_listing_preference(db_session, _principal(lister), listed, None)

    response = await client.post(
        f"/api/swap-proposals/{proposal.id}/withdraw", headers=_auth(taker)
    )

    assert response.status_code == 409, response.text
    assert response.json()["message"] == RESOLVED


async def test_withdrawSwapProposal_thenReproposeSameOffer_createsNewPendingProposal(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """The 0121 unique index covers only PROPOSED rows, so a proposer who
    withdrew may offer again for the same item, even the same thing."""
    lister, taker, _, term_id, listed, offered = await _swap_listing(client, db_session, "spw7")
    first = await _propose_in_term(db_session, _principal(taker), listed, offered, term_id)
    withdrawn = await client.post(f"/api/swap-proposals/{first.id}/withdraw", headers=_auth(taker))
    assert withdrawn.status_code == 200, withdrawn.text

    again = await client.post(
        f"/api/items/{listed}/propose",
        json={"context": {"kind": "TERM", "id": str(term_id)}, "offered_item_id": str(offered)},
        headers=_auth(taker),
    )

    assert again.status_code in (200, 201), again.text
    rows = (
        await db_session.execute(
            select(SwapProposal.id, SwapProposal.status)
            .where(SwapProposal.listing_item_id == listed)
            .execution_options(populate_existing=True)
        )
    ).all()
    statuses = {row.id: row.status for row in rows}
    assert statuses.pop(first.id) == SwapProposalStatus.WITHDRAWN
    [(second_id, second_status)] = statuses.items()
    assert second_status == SwapProposalStatus.PROPOSED
    assert (await get_item_balance(db_session, offered)).status != BalanceStatus.AVAILABLE
    actions = await client.get(f"/api/public/items/{listed}/actions", headers=_auth(taker))
    assert actions.json()["my_proposal"]["id"] == str(second_id)
    assert actions.json()["pending_proposals"] == 1
