"""`/api/item-listing-preferences`, `/api/inventory-items/mine`,
`/api/term-item-listings`, `/api/swap-proposals` and the
`/api/reservations/{id}/confirm-transaction` routes — the exchange-mechanism HTTP layer over
`application/term_item_listings.py`'s set/list/browse/take/propose/accept/
reject/withdraw/confirm use cases. Take/propose live in `item_reservations.py`."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import Principal, require_any
from app.core.pagination import Pagination
from app.db import get_db
from app.groups import service
from app.groups.application import term_item_listings
from app.groups.application.term_item_listings import (
    TermAlreadyResolvedException,
    set_item_featured,
)
from app.groups.schemas import (
    AcceptedSwapProposalResponse,
    BrowseTermItemListingResponse,
    CancelTransactionResponse,
    ConfirmTransactionResponse,
    ExchangeMode,
    ItemListingPreferenceResponse,
    MyInventoryItemResponse,
    MyInventoryItemsPageResponse,
    SetItemFeaturedRequest,
    SetItemListingPreferenceRequest,
    SwapProposalOfferResponse,
    SwapProposalResponse,
)
from app.storage.service import ObjectStorage, get_storage
from app.users.service import get_profile_by_principal

router = APIRouter(tags=["groups"])

DbSession = Annotated[AsyncSession, Depends(get_db)]
Storage = Annotated[ObjectStorage | None, Depends(get_storage)]
ReadPrincipal = Annotated[Principal, Depends(require_any("READ", "mcp:read"))]
EditPrincipal = Annotated[Principal, Depends(require_any("EDIT", "mcp:edit"))]


@router.put(
    "/api/item-listing-preferences/{item_id}",
    response_model=ItemListingPreferenceResponse | None,
)
async def set_item_listing_preference(
    item_id: uuid.UUID,
    body: SetItemListingPreferenceRequest,
    db: DbSession,
    principal: EditPrincipal,
) -> ItemListingPreferenceResponse | None:
    preference = await service.set_item_listing_preference(
        db, principal, item_id, body.mode, body.visibility, body.points_price
    )
    return ItemListingPreferenceResponse.model_validate(preference) if preference else None


@router.put(
    "/api/item-listing-preferences/{item_id}/featured",
    response_model=ItemListingPreferenceResponse,
)
async def put_item_featured(
    item_id: uuid.UUID, body: SetItemFeaturedRequest, db: DbSession, principal: EditPrincipal
) -> ItemListingPreferenceResponse:
    preference = await set_item_featured(db, principal, item_id, body.featured)
    return ItemListingPreferenceResponse.model_validate(preference)


# Registered by `app.main` ahead of inventory's router, so the literal
# `mine` segment is matched here before `GET /api/inventory-items/{item_id}`
# could try to parse it as an `int`.
@router.get("/api/inventory-items/mine", response_model=list[MyInventoryItemResponse])
async def list_my_inventory_items(
    db: DbSession, principal: ReadPrincipal, storage: Storage
) -> list[MyInventoryItemResponse]:
    return await service.list_my_inventory_items(db, principal, storage)


@router.get("/api/inventory-items/mine/page", response_model=MyInventoryItemsPageResponse)
async def list_my_inventory_items_page(
    db: DbSession,
    principal: ReadPrincipal,
    storage: Storage,
    pagination: Pagination,
    mode: ExchangeMode | None = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
) -> MyInventoryItemsPageResponse:
    """`Moje rzeczy` page by page, newest first: `mode` keeps one listing
    mode, `q` matches part of the name."""
    return await service.list_my_inventory_items_page(
        db,
        principal,
        pagination,
        mode,
        q.strip() or None if q else None,
        storage,
    )


# Declared before `GET /api/term-item-listings/{item_id}/swap-proposals` so the
# literal `mine`/`browse` segments are not parsed as `item_id: uuid.UUID` — same
# ordering caveat as `pledges.py`'s `list_my_pledges` (see comment there).
@router.get("/api/term-item-listings/mine", response_model=list[BrowseTermItemListingResponse])
async def list_my_term_item_listings(
    term_id: uuid.UUID, db: DbSession, principal: ReadPrincipal
) -> list[BrowseTermItemListingResponse]:
    profile = await get_profile_by_principal(db, principal)
    return await service.list_my_term_item_listings(db, term_id, profile.party_id)


@router.get(
    "/api/term-item-listings/mine-as-taker", response_model=list[BrowseTermItemListingResponse]
)
async def list_my_active_taken_term_item_listings(
    term_id: uuid.UUID, db: DbSession, principal: ReadPrincipal
) -> list[BrowseTermItemListingResponse]:
    profile = await get_profile_by_principal(db, principal)
    return await service.list_my_active_taken_term_item_listings(db, term_id, profile.party_id)


@router.get("/api/term-item-listings/browse", response_model=list[BrowseTermItemListingResponse])
async def list_browsable_term_item_listings(
    term_id: uuid.UUID, db: DbSession, principal: ReadPrincipal
) -> list[BrowseTermItemListingResponse]:
    profile = await get_profile_by_principal(db, principal)
    return await service.list_browsable_term_item_listings(db, term_id, profile.party_id)


@router.get(
    "/api/term-item-listings/{item_id}/swap-proposals",
    response_model=list[SwapProposalOfferResponse],
)
async def list_swap_proposals_for_my_item(
    item_id: uuid.UUID, db: DbSession, principal: ReadPrincipal
) -> list[SwapProposalOfferResponse]:
    return await service.list_swap_proposals_for_my_item(db, principal, item_id)


@router.post(
    "/api/swap-proposals/{proposal_id}/accept", response_model=AcceptedSwapProposalResponse
)
async def accept_swap_proposal(
    proposal_id: uuid.UUID, db: DbSession, principal: EditPrincipal
) -> AcceptedSwapProposalResponse:
    return await service.accept_swap_proposal(db, principal, proposal_id)


@router.post("/api/swap-proposals/{proposal_id}/reject", response_model=SwapProposalResponse)
async def reject_swap_proposal(
    proposal_id: uuid.UUID, db: DbSession, principal: EditPrincipal
) -> SwapProposalResponse:
    proposal = await service.reject_swap_proposal(db, principal, proposal_id)
    return SwapProposalResponse.model_validate(proposal)


@router.post("/api/swap-proposals/{proposal_id}/withdraw", response_model=SwapProposalResponse)
async def withdraw_swap_proposal(
    proposal_id: uuid.UUID, db: DbSession, principal: EditPrincipal
) -> SwapProposalResponse:
    proposal = await term_item_listings.withdraw_swap_proposal(db, principal, proposal_id)
    return SwapProposalResponse.model_validate(proposal)


@router.post(
    "/api/reservations/{reservation_id}/confirm-transaction",
    response_model=ConfirmTransactionResponse,
)
async def confirm_transaction(
    reservation_id: uuid.UUID, db: DbSession, principal: EditPrincipal
) -> ConfirmTransactionResponse | JSONResponse:
    """Maps `TermAlreadyResolvedException` (Group 3's marker for "the other
    party already resolved this transaction") to an explicit 409 body with
    `already_resolved=True` — distinct from the generic `BusinessConflictException`
    409 envelope (e.g. the "term hasn't ended yet" conflict), per spec.md
    Requirement 3 and this group's acceptance criteria."""
    try:
        reservation = await service.confirm_transaction(db, principal, reservation_id)
    except TermAlreadyResolvedException:
        body_out = ConfirmTransactionResponse(
            reservation_id=reservation_id, status="ALREADY_RESOLVED", already_resolved=True
        )
        return JSONResponse(status_code=409, content=jsonable_encoder(body_out.model_dump()))
    return ConfirmTransactionResponse(
        reservation_id=reservation_id, status=reservation.status.value, already_resolved=False
    )


@router.post(
    "/api/reservations/{reservation_id}/cancel-transaction",
    response_model=CancelTransactionResponse,
)
async def cancel_transaction(
    reservation_id: uuid.UUID, db: DbSession, principal: EditPrincipal
) -> CancelTransactionResponse | JSONResponse:
    """The cancel counterpart of `confirm_transaction` above — same
    `TermAlreadyResolvedException` -> 409 mapping and verb-suffix sibling
    route naming (`.../confirm-transaction` / `.../cancel-transaction`),
    per `standards/backend/api.md`."""
    try:
        reservation = await service.cancel_transaction(db, principal, reservation_id)
    except TermAlreadyResolvedException:
        body_out = CancelTransactionResponse(
            reservation_id=reservation_id, status="ALREADY_RESOLVED", already_resolved=True
        )
        return JSONResponse(status_code=409, content=jsonable_encoder(body_out.model_dump()))
    return CancelTransactionResponse(
        reservation_id=reservation_id, status=reservation.status.value, already_resolved=False
    )
