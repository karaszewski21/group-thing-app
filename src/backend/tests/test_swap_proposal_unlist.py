"""Pending swap proposals are resolved when the listing they target stops
being a SWAP listing: clearing the mode or switching it to GIFT or POINTS
rejects every PROPOSED proposal, releases each proposer's offered item and
tells the proposer. A SWAP -> SWAP save (a visibility change) keeps them."""

from __future__ import annotations

import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.groups import service
from app.groups.models import ItemVisibility, SwapProposal, SwapProposalStatus
from app.inventory.application.inventory_items import get_item_balance
from app.inventory.models import BalanceStatus, InventoryItem, ReservationType
from app.moderation.status import ModerationStatus
from tests.test_points_listing import _photo
from tests.test_term_item_listings import (
    _auth,
    _notifications,
    _principal,
    _propose_in_term,
    _swap_listing,
)


async def _stored_status(db_session: AsyncSession, proposal_id: object) -> SwapProposalStatus:
    return (
        await db_session.execute(
            select(SwapProposal.status)
            .where(SwapProposal.id == proposal_id)
            .execution_options(populate_existing=True)
        )
    ).scalar_one()


@pytest.mark.parametrize("new_mode", [None, ReservationType.GIFT])
async def test_setListingPreference_leavesSwapWithPendingProposal_rejectsAndReleasesOffered(
    client: AsyncClient, db_session: AsyncSession, new_mode: ReservationType | None
) -> None:
    prefix = "unlist" if new_mode is None else "togift"
    (
        lister_token,
        taker_token,
        _,
        term_id,
        listed_item_id,
        offered_item_id,
    ) = await _swap_listing(client, db_session, prefix)
    proposal = await _propose_in_term(
        db_session, _principal(taker_token), listed_item_id, offered_item_id, term_id
    )

    await service.set_item_listing_preference(
        db_session, _principal(lister_token), listed_item_id, new_mode
    )

    stored = (
        await db_session.execute(
            select(SwapProposal)
            .where(SwapProposal.id == proposal.id)
            .execution_options(populate_existing=True)
        )
    ).scalar_one()
    assert stored.status == SwapProposalStatus.REJECTED
    offered_balance = await get_item_balance(db_session, offered_item_id)
    assert offered_balance.status == BalanceStatus.AVAILABLE
    [rejected] = await _notifications(client, taker_token, "SWAP_REJECTED")
    assert rejected["kind"] == "SWAP_REJECTED"


async def test_setListingPreference_swapToSwapVisibilityChange_keepsPendingProposal(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    lister_token, taker_token, _, term_id, listed_item_id, offered_item_id = await _swap_listing(
        client, db_session, "swapkeep"
    )
    proposal = await _propose_in_term(
        db_session, _principal(taker_token), listed_item_id, offered_item_id, term_id
    )

    await service.set_item_listing_preference(
        db_session,
        _principal(lister_token),
        listed_item_id,
        ReservationType.SWAP,
        ItemVisibility.PRIVATE,
    )

    assert await _stored_status(db_session, proposal.id) == SwapProposalStatus.PROPOSED
    offered_balance = await get_item_balance(db_session, offered_item_id)
    assert offered_balance.status == BalanceStatus.IN_TRANSIT
    assert await _notifications(client, taker_token, "SWAP_REJECTED") == []


async def test_setListingPreference_swapToPoints_rejectsPendingProposal(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    lister_token, taker_token, _, term_id, listed_item_id, offered_item_id = await _swap_listing(
        client, db_session, "swappoints"
    )
    proposal = await _propose_in_term(
        db_session, _principal(taker_token), listed_item_id, offered_item_id, term_id
    )
    listed = (
        await db_session.execute(select(InventoryItem).where(InventoryItem.id == listed_item_id))
    ).scalar_one()
    listed.points_value = 40
    me = await client.get("/api/people/me", headers=_auth(lister_token))
    await _photo(
        db_session,
        listed.product_id,
        uuid.UUID(me.json()["account_user_id"]),
        ModerationStatus.APPROVED,
    )

    await service.set_item_listing_preference(
        db_session, _principal(lister_token), listed_item_id, ReservationType.POINTS
    )

    assert await _stored_status(db_session, proposal.id) == SwapProposalStatus.REJECTED
    offered_balance = await get_item_balance(db_session, offered_item_id)
    assert offered_balance.status == BalanceStatus.AVAILABLE
    [rejected] = await _notifications(client, taker_token, "SWAP_REJECTED")
    assert rejected["message"] == (
        "Twoja propozycja zamiany za „Lista swappoints” została odrzucona"
        " — właściciel nie wymienia już tej rzeczy"
    )
