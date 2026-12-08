"""Batched reads shared by the swap-offer lists and "Moje rezerwacje"
(`my_reservations`): the item-path prefixes and Organization names of many parties and the
TERM/EVENT/PERSONAL context of many reservation legs, each in a constant number of statements.

`build_swap_offers` turns pending `SwapProposal`s into
`SwapProposalOfferResponse` rows for the owner's `/actions.proposals`, the
proposer's `/actions.my_proposal` and
`GET /api/term-item-listings/{item_id}/swap-proposals`: proposer legs,
proposer names, their Organizations, offered products, terms, circles and
events are one statement each (none for an empty set), whatever the number
of proposals or distinct proposers. A proposer is shown by their active
Organization's name, else their profile name."""

from __future__ import annotations

import uuid
from collections.abc import Collection, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Literal, cast

from sqlalchemy.ext.asyncio import AsyncSession

from ..domain.organizer_slug import derive_party_slug
from ..infrastructure import events_acl, inventory_bridge, organizations_acl, repository
from ..models import SwapProposal
from ..schemas import SwapProposalOfferResponse

ContextKind = Literal["TERM", "EVENT", "PERSONAL"]


@dataclass(frozen=True)
class PartyRef:
    # Public-URL prefix (`derive_party_slug`).
    prefix: str
    # The party's active Organization name, else `None`.
    organization_name: str | None


async def party_public_refs(
    db: AsyncSession, party_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, PartyRef]:
    """Each party's public-URL prefix and Organization name, with one
    Organization lookup for all of them."""
    organizations = await organizations_acl.get_own_organizations_by_party_ids(db, party_ids)
    refs = {}
    for party_id in party_ids:
        organization = organizations.get(party_id)
        refs[party_id] = PartyRef(
            derive_party_slug(party_id, organization.slug if organization else None),
            organization.name if organization else None,
        )
    return refs


@dataclass(frozen=True)
class Context:
    kind: ContextKind
    # The term's circle name or the event's name; `None` for a personal pickup.
    name: str | None
    # Naive Warsaw wall clock (`Term.occurs_on` / `Event.starts_at`).
    occurs_at: datetime | None


_PERSONAL = Context("PERSONAL", None, None)


@dataclass(frozen=True)
class ContextLookup:
    terms: dict[uuid.UUID, tuple[uuid.UUID, datetime]]
    circle_names: dict[uuid.UUID, str]
    events: dict[uuid.UUID, events_acl.Event]

    def resolve(self, term_id: uuid.UUID | None, event_id: uuid.UUID | None) -> Context:
        """A term or event no longer found reads as a personal pickup."""
        if term_id is not None and term_id in self.terms:
            group_id, occurs_on = self.terms[term_id]
            return Context("TERM", self.circle_names.get(group_id), occurs_on)
        if event_id is not None and event_id in self.events:
            event = self.events[event_id]
            return Context("EVENT", event.name, event.starts_at)
        return _PERSONAL


async def load_contexts(
    db: AsyncSession, term_ids: Collection[uuid.UUID], event_ids: Collection[uuid.UUID]
) -> ContextLookup:
    """Terms, their circles and events in at most three statements."""
    terms = await repository.list_chat_term_refs(db, term_ids)
    circle_names = await repository.list_group_names(
        db, {group_id for group_id, _ in terms.values()}
    )
    events = await events_acl.get_events_by_ids(db, event_ids)
    return ContextLookup(terms, circle_names, events)


async def build_swap_offers(
    db: AsyncSession, proposals: Sequence[SwapProposal]
) -> list[SwapProposalOfferResponse]:
    """One offer per proposal, in the given order. The offered item is the
    proposer's own, so its path takes the proposer's prefix; the context is
    the proposer leg's term or event."""
    if not proposals:
        return []
    legs = {
        cast(uuid.UUID, leg.id): leg
        for leg in await inventory_bridge.list_reservations_by_ids(
            db, {proposal.proposer_reservation_id for proposal in proposals}
        )
    }
    proposer_ids = {proposal.proposer_party_id for proposal in proposals}
    names = {
        party_id: name
        for party_id, name in await repository.list_profile_names_by_party_ids(
            db, list(proposer_ids)
        )
    }
    refs = await party_public_refs(db, proposer_ids)
    products = await inventory_bridge.list_item_products(
        db, {proposal.offered_item_id for proposal in proposals}
    )
    contexts = await load_contexts(
        db,
        {leg.term_id for leg in legs.values() if leg.term_id is not None},
        {leg.event_id for leg in legs.values() if leg.event_id is not None},
    )

    offers = []
    for proposal in proposals:
        leg = legs.get(proposal.proposer_reservation_id)
        context = contexts.resolve(leg.term_id, leg.event_id) if leg is not None else _PERSONAL
        offers.append(
            SwapProposalOfferResponse(
                id=cast(uuid.UUID, proposal.id),
                proposer_party_id=proposal.proposer_party_id,
                proposer_display_name=(
                    refs[proposal.proposer_party_id].organization_name
                    or names[proposal.proposer_party_id]
                ),
                offered_item_id=proposal.offered_item_id,
                offered_product_name=products[proposal.offered_item_id][1],
                offered_item_path=(
                    f"/{refs[proposal.proposer_party_id].prefix}/product/{proposal.offered_item_id}"
                ),
                context_kind=context.kind,
                context_name=context.name,
                occurs_at=context.occurs_at,
                created_at=proposal.created_at,
            )
        )
    return offers
