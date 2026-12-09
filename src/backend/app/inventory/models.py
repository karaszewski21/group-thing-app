"""Wypożyczalnia (item inventory and circulation) ORM models and the item-movement ledger.

`Inventory` / `InventoryItem` / `InventoryBalance` / `Reservation` model
where items are and who is about to receive them. `Account` /
`InventoryTransaction` / `InventoryEntry` form an append-only ledger of
item movements between inventories: every inventory has exactly one
INVENTORY account, the single EXTERNAL account stands for the world outside
the system, and each movement is one balanced transaction of -1/+1 entries
per item. `InventoryItem.inventory_id` (where the item is) /
`owner_inventory_id` (whose it is) are the projection of that ledger (see
`docs/system-wypozyczalni-inventory-accounting.md`).
`InventoryItem.product_id` points at `app.product.models.Product`, the
shared product catalog.

Cross-module references (`users.id`, `products.id`, `terms.id`, `events.id`,
`locations.id`) are plain FK-id columns, never a `relationship()` crossing the
module boundary, per `standards/backend/models.md`.
"""

from __future__ import annotations

import enum
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.base_model import BaseEntity


def _enum_column(enum_cls: type[enum.StrEnum], length: int) -> Enum:
    """A `String`-backed column for a `StrEnum` that actually round-trips as
    the enum type on read, not a bare `str` — see `app/party/models.py`'s
    identical helper for the full rationale (`native_enum=False` keeps the
    DDL plain `VARCHAR`; `values_callable` stores/reads `.value`)."""
    return Enum(
        enum_cls,
        native_enum=False,
        length=length,
        values_callable=lambda cls: [member.value for member in cls],
    )


class AccountType(enum.StrEnum):
    INVENTORY = "INVENTORY"
    EXTERNAL = "EXTERNAL"


class MovementType(enum.StrEnum):
    """GIFT/SWAP/POINTS share their values with `ReservationType`, so a
    fulfilled reservation maps to `MovementType(reservation_type.value)`.
    LEND/RETURN are no longer posted but stay loadable for existing item
    history."""

    REGISTER = "REGISTER"
    REMOVE = "REMOVE"
    GIFT = "GIFT"
    LEND = "LEND"
    RETURN = "RETURN"
    SWAP = "SWAP"
    POINTS = "POINTS"


class InventoryType(enum.StrEnum):
    PERSONAL = "PERSONAL"
    PICKUP_POINT = "PICKUP_POINT"


class ItemCondition(enum.StrEnum):
    NEW = "NEW"
    LIKE_NEW = "LIKE_NEW"
    GOOD = "GOOD"
    FAIR = "FAIR"
    POOR = "POOR"


class BalanceStatus(enum.StrEnum):
    """`LENT` is the state of an item away from its owner on a loan; no
    flow sets it at the moment."""

    AVAILABLE = "AVAILABLE"
    RESERVED = "RESERVED"
    IN_TRANSIT = "IN_TRANSIT"
    LENT = "LENT"


class ReservationType(enum.StrEnum):
    """Only `SWAP`/`GIFT`/`POINTS` reservations are created; `LEND`/`RETURN`
    stay loadable for existing rows."""

    LEND = "LEND"
    RETURN = "RETURN"
    SWAP = "SWAP"
    GIFT = "GIFT"
    POINTS = "POINTS"


class ItemListingStatus(enum.StrEnum):
    """`ACTIVE` exactly when an `item_listing_preferences` row exists for the
    item (written in the same transaction as every pref insert/delete);
    `DRAFT` otherwise."""

    DRAFT = "DRAFT"
    ACTIVE = "ACTIVE"


class ReservationStatus(enum.StrEnum):
    PENDING = "PENDING"
    CONFIRMED = "CONFIRMED"
    CANCELLED = "CANCELLED"
    FULFILLED = "FULFILLED"


class Account(BaseEntity):
    """A ledger account: the INVENTORY account of exactly one `Inventory`,
    or the single EXTERNAL account (`inventory_id IS NULL`) that items come
    from on REGISTER and go to on REMOVE. The owner is derived through
    `inventory.owner_user_id`."""

    __tablename__ = "accounts"
    __table_args__ = (
        UniqueConstraint("inventory_id", name="uq_accounts_inventory_id"),
        CheckConstraint(
            "(account_type = 'INVENTORY' AND inventory_id IS NOT NULL) "
            "OR (account_type = 'EXTERNAL' AND inventory_id IS NULL)",
            name="ck_accounts_inventory_id_account_type",
        ),
        Index(
            "uq_accounts_account_type_external",
            "account_type",
            unique=True,
            postgresql_where=text("account_type = 'EXTERNAL'"),
        ),
    )

    account_type: Mapped[AccountType] = mapped_column(_enum_column(AccountType, 20), nullable=False)
    inventory_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("inventories.id", name="fk_accounts_inventory_id_inventories"),
        nullable=True,
    )

    inventory: Mapped[Inventory | None] = relationship("Inventory", lazy="raise")

    def __eq__(self, other: Any) -> bool:
        """Business-key equality on `(account_type, inventory_id)`, never
        the surrogate id."""
        if not isinstance(other, Account):
            return NotImplemented
        return (self.account_type, self.inventory_id) == (other.account_type, other.inventory_id)

    def __hash__(self) -> int:
        return hash((self.account_type, self.inventory_id))


class Inventory(BaseEntity):
    """A user's warehouse. `location` is a single free-text label, not a
    normalized Address — no evidence anywhere in the source docs of a
    structured address shape beyond display text."""

    __tablename__ = "inventories"

    owner_user_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("users.id", name="fk_inventories_owner_user_id_users"),
        nullable=False,
    )
    inventory_type: Mapped[InventoryType] = mapped_column(
        _enum_column(InventoryType, 20), nullable=False
    )
    location: Mapped[str | None] = mapped_column(String(500), nullable=True)


class InventoryItem(BaseEntity):
    """A concrete unit of a `Product` on a shelf. Matches the reference
    doc's `InventoryItem` fields exactly (`inventoryId`, `productId`,
    `condition`, `addedAt`) — no own `name`/`description`, those live on the
    referenced `Product`."""

    __tablename__ = "inventory_items"
    __table_args__ = (
        Index(
            "ix_inventory_items_location_id",
            "location_id",
            postgresql_where=text("location_id IS NOT NULL"),
        ),
        Index("ix_inventory_items_owner_inventory_id", "owner_inventory_id"),
    )

    inventory_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("inventories.id", name="fk_inventory_items_inventory_id_inventories"),
        nullable=False,
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("products.id", name="fk_inventory_items_product_id_products"),
        nullable=False,
    )
    condition: Mapped[ItemCondition] = mapped_column(
        _enum_column(ItemCondition, 20), nullable=False
    )
    listing_status: Mapped[ItemListingStatus] = mapped_column(
        _enum_column(ItemListingStatus, 20),
        nullable=False,
        default=ItemListingStatus.DRAFT,
        server_default=text("'DRAFT'"),
    )
    added_at: Mapped[datetime] = mapped_column(DateTime(), nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)
    # Whose the item is: equal to `inventory_id` except while the item is
    # away from its owner (a LEND until its RETURN). Maintained by the
    # ledger's projection in `infrastructure/ledger.py`.
    owner_inventory_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("inventories.id", name="fk_inventory_items_owner_inventory_id_inventories"),
        nullable=False,
    )
    # The item's pickup place, a `Location` of the `locations` module. Set on
    # create and by PATCH, cleared by a GIFT/SWAP transfer. No `ON DELETE`:
    # locations are only ever soft-deleted.
    location_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("locations.id", name="fk_inventory_items_location_id_locations"),
        nullable=True,
    )
    # 20, 40 or 60 points from the category's size class and the condition,
    # set on create and when the condition or product changes (migration
    # 0104). Never exposed in a response.
    points_value: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)


class InventoryBalance(BaseEntity):
    """Availability/status Value Object for an `InventoryItem` — kept as its
    own 1:1 table (not columns merged onto `InventoryItem`) since the
    reference doc treats it as a distinct, explicitly-named concept."""

    __tablename__ = "inventory_balances"

    item_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("inventory_items.id", name="fk_inventory_balances_item_id_inventory_items"),
        nullable=False,
    )
    status: Mapped[BalanceStatus] = mapped_column(_enum_column(BalanceStatus, 20), nullable=False)
    reserved_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)
    due_date: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)


class Reservation(BaseEntity):
    """The "cart" step preceding any change of possession. `reserved_by`
    always resolves to a `User`, never a `Group`/Family — see Insight 3 in
    the research synthesis. Its context is a Term, an Event or neither, never
    both. An open (PENDING/CONFIRMED) reservation with neither is a personal
    pickup; a terminal one with neither may also be one whose event was
    deleted."""

    __tablename__ = "reservations"
    __table_args__ = (
        CheckConstraint("num_nonnulls(term_id, event_id) <= 1", name="ck_reservations_context"),
        Index(
            "ix_reservations_event_id",
            "event_id",
            postgresql_where=text("event_id IS NOT NULL"),
        ),
        # The organizer stats' hand-overs by term (migration 0123).
        Index(
            "ix_reservations_term_id",
            "term_id",
            postgresql_where=text("term_id IS NOT NULL"),
        ),
        # A viewer's open reservations from either side (migration 0095).
        Index("ix_reservations_reserved_by_user_id_status", "reserved_by_user_id", "status"),
        Index("ix_reservations_giver_user_id_status", "giver_user_id", "status"),
    )

    item_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("inventory_items.id", name="fk_reservations_item_id_inventory_items"),
        nullable=False,
    )
    reservation_type: Mapped[ReservationType] = mapped_column(
        _enum_column(ReservationType, 20), nullable=False
    )
    reserved_by_user_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("users.id", name="fk_reservations_reserved_by_user_id_users"),
        nullable=False,
    )
    # Who physically held the item when this reservation was created — the
    # party handing it over. Captured once here because, for GIFT/SWAP,
    # possession changes permanently at fulfillment, after which the item's
    # current holder no longer names the giving side of the transaction.
    giver_user_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("users.id", name="fk_reservations_giver_user_id_users"),
        nullable=False,
    )
    # Plain FK-id column, no ORM relationship — `Term` lives in the `groups`
    # module, and `inventory` must not take an ORM-level dependency on it,
    # per `standards/backend/models.md`'s cross-module-reference convention.
    # Caller-supplied: the creating use case has already resolved its Term
    # or Event by then. The same holds for `event_id` (`app.events`).
    term_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("terms.id", name="fk_reservations_term_id_terms"),
        nullable=True,
    )
    event_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("events.id", name="fk_reservations_event_id_events", ondelete="SET NULL"),
        nullable=True,
    )
    # Self-referential — only populated for `SWAP`, pointing at the other
    # item's Reservation in the same exchange.
    paired_reservation_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("reservations.id", name="fk_reservations_paired_reservation_id_reservations"),
        nullable=True,
    )
    reserved_at: Mapped[datetime] = mapped_column(DateTime(), nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)
    status: Mapped[ReservationStatus] = mapped_column(
        _enum_column(ReservationStatus, 20), nullable=False
    )
    notes: Mapped[str | None] = mapped_column(String(1000), nullable=True)


class InventoryTransaction(BaseEntity):
    """One item movement: a balanced set of entries (per item -1 on the
    source account, +1 on the target account). Chronological order is
    `(occurred_at, id)`; `id` only breaks ties deterministically."""

    __tablename__ = "inventory_transactions"

    transaction_number: Mapped[str] = mapped_column(String(50), nullable=False)
    movement_type: Mapped[MovementType] = mapped_column(
        _enum_column(MovementType, 20), nullable=False
    )
    occurred_at: Mapped[datetime] = mapped_column(DateTime(), nullable=False)
    description: Mapped[str] = mapped_column(String(500), nullable=False)

    entries: Mapped[list[InventoryEntry]] = relationship(
        "InventoryEntry",
        back_populates="transaction",
        order_by="InventoryEntry.id",
        lazy="raise",
    )

    def __eq__(self, other: Any) -> bool:
        """Business-key equality on `transaction_number`."""
        if not isinstance(other, InventoryTransaction):
            return NotImplemented
        return self.transaction_number == other.transaction_number

    def __hash__(self) -> int:
        return hash(self.transaction_number)


class InventoryEntry(BaseEntity):
    """One line of a movement: `quantity` (-1 or +1) of `item_id` on
    `account_id`. `reservation_id` names the reservation of the movement's
    leg, NULL for REGISTER/REMOVE. No relationship to the item or the
    reservation: nothing reads them through the entry."""

    __tablename__ = "inventory_entries"
    __table_args__ = (
        Index("ix_inventory_entries_item_id_transaction_id", "item_id", "transaction_id"),
        # A reservation's movement, for the organizer stats (migration 0123).
        Index(
            "ix_inventory_entries_reservation_id",
            "reservation_id",
            postgresql_where=text("reservation_id IS NOT NULL"),
        ),
    )

    transaction_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey(
            "inventory_transactions.id",
            name="fk_inventory_entries_transaction_id_inventory_transactions",
        ),
        nullable=False,
    )
    account_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("accounts.id", name="fk_inventory_entries_account_id_accounts"),
        nullable=False,
    )
    item_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("inventory_items.id", name="fk_inventory_entries_item_id_inventory_items"),
        nullable=False,
    )
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    reservation_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("reservations.id", name="fk_inventory_entries_reservation_id_reservations"),
        nullable=True,
    )

    transaction: Mapped[InventoryTransaction] = relationship(
        InventoryTransaction, back_populates="entries", lazy="raise"
    )
    account: Mapped[Account] = relationship(Account, lazy="raise")
