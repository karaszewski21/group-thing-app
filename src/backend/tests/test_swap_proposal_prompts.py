"""The listing owner's `SWAP_PROPOSED` bell is the pending-actions prompt
for one proposal (`notifications.proposal_id`). Once that proposal leaves
PROPOSED (accept, reject, withdraw, auto-reject on accept or unlist) the
bell is marked read in the same commit, so no prompt is left for a
resolved proposal; bells of proposals still pending stay unread."""

from __future__ import annotations

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.groups import service
from tests.test_term_item_listings import _auth, _notifications, _principal, _two_proposals


async def _unread_prompt_proposals(client: AsyncClient, token: str) -> set[str]:
    return {
        str(n["proposal_id"])
        for n in await _notifications(client, token, "SWAP_PROPOSED")
        if n["read_at"] is None
    }


async def test_rejectThenAccept_ownerPromptsReadOnlyForResolvedProposals(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    lister, _, _, _, _, proposal, rival = await _two_proposals(client, db_session, "spp1")
    assert await _unread_prompt_proposals(client, lister) == {str(proposal.id), str(rival.id)}

    rejected = await client.post(f"/api/swap-proposals/{rival.id}/reject", headers=_auth(lister))
    assert rejected.status_code == 200, rejected.text
    assert await _unread_prompt_proposals(client, lister) == {str(proposal.id)}

    accepted = await client.post(f"/api/swap-proposals/{proposal.id}/accept", headers=_auth(lister))
    assert accepted.status_code == 200, accepted.text
    assert await _unread_prompt_proposals(client, lister) == set()


async def test_acceptSwapProposal_rivalAutoRejected_ownerHasNoPromptLeft(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    lister, _, _, _, _, proposal, _ = await _two_proposals(client, db_session, "spp2")

    accepted = await client.post(f"/api/swap-proposals/{proposal.id}/accept", headers=_auth(lister))

    assert accepted.status_code == 200, accepted.text
    assert await _unread_prompt_proposals(client, lister) == set()
    assert len(await _notifications(client, lister, "SWAP_PROPOSED")) == 2


async def test_withdrawSwapProposal_ownerPromptRead_otherStaysUnread(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    lister, _, rival_token, _, _, proposal, rival = await _two_proposals(client, db_session, "spp3")

    withdrawn = await client.post(
        f"/api/swap-proposals/{rival.id}/withdraw", headers=_auth(rival_token)
    )

    assert withdrawn.status_code == 200, withdrawn.text
    assert await _unread_prompt_proposals(client, lister) == {str(proposal.id)}


async def test_unlistWithPendingProposals_ownerHasNoPromptLeft(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    lister, _, _, listed_item_id, _, _, _ = await _two_proposals(client, db_session, "spp4")

    await service.set_item_listing_preference(db_session, _principal(lister), listed_item_id, None)

    assert await _unread_prompt_proposals(client, lister) == set()
