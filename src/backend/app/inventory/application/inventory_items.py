"""`InventoryItem` use cases for `app.inventory`, plus the ownership
gate guarding the edit/delete surface (co-located with the mutations it
guards, per `standards/backend/security.md`)."""

from __future__ import annotations

import uuid
from collections.abc import Awaitable, Callable, Collection
from datetime import datetime

from sqlalchemy import column, func, select, table
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import Principal
from app.core.errors import (
    AccessDeniedException,
    BusinessConflictException,
    EntityNotFoundException,
)
from app.db import mapped_transaction_conflicts
from app.inventory.application.identity import get_user_id_by_principal
from app.inventory.application.inventory import get_inventory
from app.inventory.infrastructure import locations_acl, points_acl, repository
from app.inventory.infrastructure.ledger import MovementLeg, post_movement
from app.inventory.infrastructure.repository import AvailableItemView
from app.inventory.models import (
    BalanceStatus,
    Inventory,
    InventoryBalance,
    InventoryItem,
    ItemCondition,
    ItemListingStatus,
    MovementType,
    ReservationType,
)
from app.inventory.schemas import UpdateInventoryItemRequest
from app.product import service as product_service

OnItemRegistered = Callable[
    [AsyncSession, InventoryItem, Inventory, ReservationType], Awaitable[None]
]


async def register_item(
    db: AsyncSession,
    inventory_id: uuid.UUID,
    product_id: uuid.UUID,
    condition: str,
    *,
    location_id: uuid.UUID,
    owner_user_id: uuid.UUID | None = None,
    listing_mode: ReservationType | None = None,
    on_registered: OnItemRegistered | None = None,
) -> InventoryItem:
    """Registers a new item in `inventory_id` and posts its REGISTER
    movement from EXTERNAL in the same commit. With a `listing_mode` the item
    starts ACTIVE and the flushed item is handed to `on_registered` (the
    router injects `app.groups`' listing-preference insert — inventory
    never imports groups) before that single commit, so a failing hook
    persists nothing. `location_id` must be one of the inventory owner's
    live saved places (404 unknown or deleted, then 403 foreign)."""
    if listing_mode is not None and on_registered is None:
        raise ValueError("listing_mode requires an on_registered hook")
    inventory = await get_inventory(db, inventory_id)
    if owner_user_id is not None and inventory.owner_user_id != owner_user_id:
        raise AccessDeniedException
    await _require_owned_location(db, inventory.owner_user_id, location_id)
    product = await product_service.get_product(db, product_id)
    item_condition = ItemCondition(condition)

    item = InventoryItem(
        inventory_id=inventory_id,
        owner_inventory_id=inventory_id,
        product_id=product_id,
        condition=item_condition,
        listing_status=(
            ItemListingStatus.DRAFT if listing_mode is None else ItemListingStatus.ACTIVE
        ),
        added_at=datetime.utcnow(),
        location_id=location_id,
        points_value=await points_acl.item_points_value(db, product_id, item_condition),
    )
    db.add(item)
    await db.flush()

    balance = InventoryBalance(item_id=item.id, status=BalanceStatus.AVAILABLE)
    db.add(balance)
    await post_movement(
        db,
        movement_type=MovementType.REGISTER,
        legs=[MovementLeg(item, None, inventory_id, None)],
        description=f"{MovementType.REGISTER}: {product.name}",
        occurred_at=item.added_at,
    )
    if listing_mode is not None and on_registered is not None:
        await db.flush()
        await on_registered(db, item, inventory, listing_mode)
    await db.commit()
    await db.refresh(item)
    return item


async def _require_owned_location(
    db: AsyncSession, owner_user_id: uuid.UUID, location_id: uuid.UUID
) -> None:
    party_id = await repository.find_party_id_by_user_id(db, owner_user_id)
    if party_id is None:
        raise EntityNotFoundException("UserProfile", owner_user_id)
    await locations_acl.get_owned_location(db, location_id, party_id)


async def get_item(db: AsyncSession, item_id: uuid.UUID) -> InventoryItem:
    item = await repository.get_item(db, item_id)
    if item is None:
        raise EntityNotFoundException("InventoryItem", item_id)
    if item.deleted_at is not None:
        raise EntityNotFoundException("InventoryItem", item_id)
    return item


async def get_item_for_update(db: AsyncSession, item_id: uuid.UUID) -> InventoryItem:
    """`get_item` under a FOR NO KEY UPDATE lock on the item row, for a caller
    that changes its listing status."""
    item = await repository.get_item_for_update(db, item_id)
    if item is None or item.deleted_at is not None:
        raise EntityNotFoundException("InventoryItem", item_id)
    return item


async def set_item_listing_status(
    db: AsyncSession, item_id: uuid.UUID, listing_status: ItemListingStatus
) -> None:
    """Flush only — the caller (`app.groups`' listing-preference writes)
    owns the commit that also inserts or deletes the preference row."""
    item = await repository.get_item(db, item_id)
    if item is None:
        raise EntityNotFoundException("InventoryItem", item_id)
    item.listing_status = listing_status
    await db.flush()


async def find_item_including_deleted(db: AsyncSession, item_id: uuid.UUID) -> InventoryItem | None:
    """The item even when soft-deleted; `None` only for an unknown id."""
    return await repository.get_item(db, item_id)


async def list_product_names_for_items(
    db: AsyncSession, item_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, str]:
    """Batched read backing the term-end prompt's item names; reaches
    soft-deleted items like `find_item_including_deleted`."""
    return await repository.list_product_names_for_items(db, item_ids)


async def list_items(db: AsyncSession, inventory_id: uuid.UUID) -> list[InventoryItem]:
    return await repository.list_items_for_inventory(db, inventory_id)


async def list_items_with_product_name(
    db: AsyncSession, inventory_id: uuid.UUID
) -> list[tuple[InventoryItem, str]]:
    """Joined read backing `GET /api/inventory-items`'s response — the
    product name is resolved via one SQL join instead of the caller having
    to separately fetch the whole product catalog to label each item."""
    return await repository.list_items_for_inventory_with_product_name(db, inventory_id)


async def list_available_items_with_product(
    db: AsyncSession, item_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, AvailableItemView]:
    """Batched read backing the term page thumbnails."""
    return await repository.list_available_items_with_product(db, item_ids)


async def get_item_with_product_name(db: AsyncSession, item_id: uuid.UUID) -> tuple[InventoryItem, str]:
    """Joined read backing `GET /api/inventory-items/{id}`'s response."""
    row = await repository.get_item_with_product_name(db, item_id)
    if row is None or row[0].deleted_at is not None:
        raise EntityNotFoundException("InventoryItem", item_id)
    return row


async def get_item_balance(db: AsyncSession, item_id: uuid.UUID) -> InventoryBalance:
    balance = await repository.find_item_balance(db, item_id)
    if balance is None:
        raise EntityNotFoundException("InventoryBalance", item_id)
    return balance


async def get_active_reservation_id_for_item(
    db: AsyncSession, item_id: uuid.UUID, status: BalanceStatus
) -> uuid.UUID | None:
    """Resolves the item's in-flight `Reservation.id` for
    `InventoryBalanceResponse.reservation_id` (bug #4c) — `None` without
    querying unless `status` is `RESERVED`/`IN_TRANSIT` (the only statuses
    where a `PENDING`/`CONFIRMED` reservation can exist for the item), so
    the common `AVAILABLE`/`LENT` case costs nothing extra.
    Reuses `repository.list_active_reservations_for_item`'s query shape
    (same as `list_active_reservations_for_taker`, scoped by item) — no new
    query pattern. At most one active reservation exists per item at a time
    (the balance lock invariant), so the single match (if any) is it."""
    if status not in (BalanceStatus.RESERVED, BalanceStatus.IN_TRANSIT):
        return None
    reservations = await repository.list_active_reservations_for_item(db, item_id)
    if not reservations:
        return None
    return max(reservations, key=lambda r: r.reserved_at).id


async def resolve_owning_inventory(db: AsyncSession, item: InventoryItem) -> Inventory:
    """The item's owning inventory (`owner_inventory_id`). Use this for
    ownership/permission decisions (edit/delete, listing preferences) —
    never the raw `inventory_id`, which is where the item is now and points
    at the borrower's inventory during a loan."""
    return await get_inventory(db, item.owner_inventory_id)


# Ad-hoc Core reference to `app.groups`' `item_listing_preferences` table —
# never `app.groups.models.ItemListingPreference`, per `standards/backend/
# models.md`'s cross-module rule (mirrors `app.category.service`'s identical
# `_products` reference into `app.product`). `item_id` is the only column
# `_has_standing_listing` needs.
_item_listing_preferences = table("item_listing_preferences", column("item_id"))


class ItemHasStandingListingException(BusinessConflictException):
    """Raised when deleting an item that still has a standing `app.groups.
    ItemListingPreference` (an active "zamienię"/"oddam" mode,
    possibly with pending `SwapProposal`s against it) — deleting it out from
    under that listing would orphan the preference row and leave any
    proposer's locked counter-offer item stuck with no way to resolve."""

    def __init__(self, item_id: uuid.UUID) -> None:
        super().__init__(
            f"Nie można usunąć rzeczy {item_id} — jest wystawiona jako dostępna do "
            "wymiany. Wyłącz tryb oddam/zamienię dla tej rzeczy, zanim ją usuniesz."
        )


async def _has_standing_listing(db: AsyncSession, item_id: uuid.UUID) -> bool:
    result = await db.execute(
        select(func.count())
        .select_from(_item_listing_preferences)
        .where(_item_listing_preferences.c.item_id == item_id)
    )
    return int(result.scalar_one()) > 0


async def _require_item_owner(
    db: AsyncSession, item_id: uuid.UUID, principal: Principal
) -> InventoryItem:
    """Ownership gate for the edit/delete surface: only the owner of the
    inventory holding an item may mutate it. Inventory deals in raw
    `users.id` (see `get_user_id_by_principal`), never `party_id`."""
    acting_user_id = await get_user_id_by_principal(db, principal)
    item = await get_item(db, item_id)
    inventory = await resolve_owning_inventory(db, item)
    if inventory.owner_user_id != acting_user_id:
        raise AccessDeniedException
    return item


OnItemRevalued = Callable[[AsyncSession, uuid.UUID, int], Awaitable[None]]


async def update_item(
    db: AsyncSession,
    item_id: uuid.UUID,
    principal: Principal,
    data: UpdateInventoryItemRequest,
    *,
    on_revalued: OnItemRevalued | None = None,
) -> InventoryItem:
    """PATCH an item's `condition`, `location_id` and/or re-point it to
    another `product_id`. Allowed regardless of the item's `InventoryBalance`
    status — a reserved item can still be corrected, and an open personal
    pickup follows the item's current place without a notification.

    A product or condition change locks the item row before any attribute
    is assigned, recomputes `points_value` and hands it to `on_revalued`
    (the router injects `app.groups`' POINTS price clamp, which then locks
    the preference: item before preference). A deadlock or serialization
    failure is a 409."""
    async with mapped_transaction_conflicts(db):
        item = await _require_item_owner(db, item_id, principal)
        product_changes = data.product_id is not None and data.product_id != item.product_id
        condition_changes = data.condition is not None and data.condition != item.condition
        if product_changes or condition_changes:
            item = await get_item_for_update(db, item_id)
            if data.product_id is not None and data.product_id != item.product_id:
                await product_service.get_product(db, data.product_id)
                item.product_id = data.product_id
            if data.condition is not None and data.condition != item.condition:
                item.condition = data.condition
            item.points_value = await points_acl.item_points_value(
                db, item.product_id, item.condition
            )
            if on_revalued is not None:
                await on_revalued(db, item_id, item.points_value)
        if data.location_id is not None:
            acting_user_id = await get_user_id_by_principal(db, principal)
            await _require_owned_location(db, acting_user_id, data.location_id)
            item.location_id = data.location_id
        await db.commit()
    await db.refresh(item)
    return item


async def soft_delete_item(db: AsyncSession, item_id: uuid.UUID, principal: Principal) -> None:
    """Soft-deletes an item by posting its REMOVE movement to EXTERNAL,
    which sets `deleted_at`. Blocked with a 409 when the item's balance is
    not `AVAILABLE` (a reserved/in-transit item can't be withdrawn from
    inventory), when it still has a standing `app.groups.
    ItemListingPreference` (see `ItemHasStandingListingException`), and, by
    `post_movement`, when the item is away from its home inventory. The 1:1
    `InventoryBalance` row is left in place."""
    item = await _require_item_owner(db, item_id, principal)
    if await _has_standing_listing(db, item_id):
        raise ItemHasStandingListingException(item_id)
    balance = await get_item_balance(db, item_id)
    if balance.status != BalanceStatus.AVAILABLE:
        raise BusinessConflictException(
            "Nie można usunąć — rzecz jest zarezerwowana"
        )
    product = await product_service.get_product(db, item.product_id)
    await post_movement(
        db,
        movement_type=MovementType.REMOVE,
        legs=[MovementLeg(item, item.inventory_id, None, None)],
        description=f"{MovementType.REMOVE}: {product.name}",
        occurred_at=datetime.utcnow(),
    )
    await db.commit()
