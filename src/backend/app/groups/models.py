"""`app.groups` bounded context: Circles (`Group`), the person-side roles
played toward a Circle (`GroupRole`), the two relationships built on those
roles (`Leadership`, `Membership`), Term/NeededItem/Pledge, and the
item-listing exchange bridge into `app.inventory`.

`leaderships` lives in this module (not `app.users`) because this module
owns the invariant it enforces — "at most one active leader per Circle" —
per this domain's relationship-ownership rule: a relationship table lives
wherever the invariant it protects belongs.

Cross-module references (`parties.id`, `products.id`) are plain FK-id
columns, never a `relationship()` crossing the module boundary, per
`standards/backend/models.md`."""

from __future__ import annotations

import enum
import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Computed,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects import postgresql
from sqlalchemy.dialects.postgresql import TSVECTOR
from sqlalchemy.orm import Mapped, mapped_column

from app.core.base_model import BaseEntity


def _enum_column(enum_cls: type[enum.StrEnum], length: int) -> Enum:
    """See `app/party/models.py`'s identical helper for the full rationale."""
    return Enum(
        enum_cls,
        native_enum=False,
        length=length,
        values_callable=lambda cls: [member.value for member in cls],
    )


class GroupRoleType(enum.StrEnum):
    """`ORGANIZATOR` here is the groups-BC-scoped capacity that
    `Leadership.from_role_id` references — distinct from
    `app.users.models.UserRoleType.ORGANIZATOR`, which is the global,
    users-BC-owned "may found Circles at all" declaration. The same active
    `ORGANIZATOR` `GroupRole` row may back several concurrent `Leadership`
    rows (one person may lead many Circles)."""

    MEMBER = "MEMBER"
    ORGANIZATOR = "ORGANIZATOR"


class PledgeStatus(enum.StrEnum):
    OPEN = "OPEN"
    CLAIMED = "CLAIMED"
    WITHDRAWN = "WITHDRAWN"
    FULFILLED = "FULFILLED"


class SwapProposalStatus(enum.StrEnum):
    PROPOSED = "PROPOSED"
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"


class GroupVisibility(enum.StrEnum):
    """`PUBLIC` (default): anyone with the link may RSVP to a Term.
    `PRIVATE`: only existing standing `Membership` members (or the active
    organizer) may RSVP or see the Circle's content; an outsider joins with
    the organizer's access code (`Group.join_code`), whose redemption creates
    the `Membership` — never anonymous per-term RSVP. Visibility changes only
    via `PATCH /groups/{id}` (`update_group`); it is fully independent of
    standing-`Membership` creation."""

    PUBLIC = "PUBLIC"
    PRIVATE = "PRIVATE"


class ItemVisibility(enum.StrEnum):
    """Who may see a listed item. `PUBLIC` (default): anyone who may see the
    owner's listings. `PRIVATE`: only people in the owner's private groups.
    Stored on `ItemListingPreference`, so an unlisted item has none."""

    PUBLIC = "PUBLIC"
    PRIVATE = "PRIVATE"


class PaymentMethod(enum.StrEnum):
    """How a price is paid, derived by the server from the payment link.
    `PLATFORM` is reserved for an own payment gateway; nothing writes it yet."""

    EXTERNAL_LINK = "EXTERNAL_LINK"
    PLATFORM = "PLATFORM"


class PaymentStatus(enum.StrEnum):
    """An attendee's payment for a Term, marked by hand by the organizer."""

    UNPAID = "UNPAID"
    PAID = "PAID"


class Group(BaseEntity):
    """A class/activity Circle."""

    __tablename__ = "groups"
    __table_args__ = (
        CheckConstraint("default_price > 0", name="ck_groups_default_price_positive"),
        CheckConstraint(
            "default_payment_url IS NULL OR default_price IS NOT NULL",
            name="ck_groups_default_payment_url_requires_price",
        ),
        CheckConstraint(
            "num_nonnulls(default_payment_url, default_payment_method) IN (0, 2)",
            name="ck_groups_default_payment_method_url",
        ),
        CheckConstraint(
            "default_payment_url IS NULL OR default_payment_url ILIKE 'https://%'",
            name="ck_groups_default_payment_url_https",
        ),
        CheckConstraint(
            "custom_background_dim IS NULL OR custom_background_dim BETWEEN 0 AND 60",
            name="ck_groups_custom_background_dim_range",
        ),
    )

    party_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("parties.id", name="fk_groups_party_id_parties"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    # At most 500 code points after the strip, enforced by the request schemas.
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    visibility: Mapped[GroupVisibility] = mapped_column(
        _enum_column(GroupVisibility, 10),
        nullable=False,
        server_default="PUBLIC",
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)
    deleted_by_party_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("parties.id", name="fk_groups_deleted_by_party_id_parties"),
        nullable=True,
    )
    # The Circle's defaults, copied by value into each new Term (migration 0058).
    default_location_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("locations.id", name="fk_groups_default_location_id_locations"),
        nullable=True,
    )
    default_capacity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Złoty; copied by value into each new Term like the defaults above (migration 0106).
    default_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    default_payment_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    default_payment_method: Mapped[PaymentMethod | None] = mapped_column(
        _enum_column(PaymentMethod, 20), nullable=True
    )
    join_code: Mapped[str | None] = mapped_column(String(6), nullable=True)
    # Migration 0116; NULL = the admin default scene.
    scene_template_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey(
            "scene_templates.id",
            ondelete="RESTRICT",
            name="fk_groups_scene_template_id_scene_templates",
        ),
        nullable=True,
    )
    # The organizer's scene customization (migration 0119): NULL layout = the
    # template's, NULL fit = `{1, 0, 0}`, NULL dim = 30. `scene_updated_at` is the
    # scene editor's naive-UTC conflict token, separate from `updated_at`.
    custom_layout: Mapped[dict[str, Any] | None] = mapped_column(
        postgresql.JSONB(none_as_null=True), nullable=True
    )
    custom_background_fit: Mapped[dict[str, Any] | None] = mapped_column(
        postgresql.JSONB(none_as_null=True), nullable=True
    )
    custom_background_dim: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    scene_updated_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)


# Trigram index for `fold_pl(:q) <% fold_pl(groups.name)` (migration 0094).
Index(
    "ix_groups_name_trgm",
    func.fold_pl(Group.name).label("name_folded"),
    postgresql_using="gin",
    postgresql_ops={"name_folded": "gin_trgm_ops"},
)
# Trigram index for `fold_pl(:q) <% fold_pl(groups.description)` (migration 0096).
Index(
    "ix_groups_description_trgm",
    func.fold_pl(Group.description).label("description_folded"),
    postgresql_using="gin",
    postgresql_ops={"description_folded": "gin_trgm_ops"},
)


class GroupRole(BaseEntity):
    """A person's capacity toward the groups BC. No scope column (no
    "which Circle") — the specific Circle binding lives on `Leadership`/
    `Membership`, not here; see module docstring."""

    __tablename__ = "group_roles"

    party_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("parties.id", name="fk_group_roles_party_id_parties"),
        nullable=False,
    )
    role_type: Mapped[GroupRoleType] = mapped_column(
        _enum_column(GroupRoleType, 20), nullable=False
    )
    valid_from: Mapped[date] = mapped_column(Date(), nullable=False)
    valid_to: Mapped[date | None] = mapped_column(Date(), nullable=True)


class Leadership(BaseEntity):
    """`GroupRole(ORGANIZATOR)` -> `Group`, strictly 1:N: at most one row
    with `valid_to IS NULL` per `to_group_id` (enforced by a partial unique
    index in the migration, not just application logic)."""

    __tablename__ = "leaderships"

    from_role_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("group_roles.id", name="fk_leaderships_from_role_id_group_roles"),
        nullable=False,
    )
    to_group_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("groups.id", name="fk_leaderships_to_group_id_groups"),
        nullable=False,
    )
    valid_from: Mapped[date] = mapped_column(Date(), nullable=False)
    valid_to: Mapped[date | None] = mapped_column(Date(), nullable=True)


class Membership(BaseEntity):
    """`GroupRole(MEMBER)` -> `Group`, N:N: many simultaneously-active rows
    per `from_role_id`/`to_group_id` are allowed (no uniqueness
    constraint, unlike `Leadership`). Connects an individual family
    member's `GroupRole`, not the family as a whole — see
    `app.families.models.FamilyMembership` for family-side membership."""

    __tablename__ = "memberships"

    from_role_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("group_roles.id", name="fk_memberships_from_role_id_group_roles"),
        nullable=False,
    )
    to_group_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("groups.id", name="fk_memberships_to_group_id_groups"),
        nullable=False,
    )
    valid_from: Mapped[date] = mapped_column(Date(), nullable=False)
    valid_to: Mapped[date | None] = mapped_column(Date(), nullable=True)


class Term(BaseEntity):
    """A concrete class/meeting occurrence for a Circle."""

    __tablename__ = "terms"
    # Backs the upcoming-term lookups (`circle_group_id IN (...)` plus
    # `occurs_on >= now`) on the public organizer page (migration 0053).
    __table_args__ = (
        Index("ix_terms_circle_group_id_occurs_on", "circle_group_id", "occurs_on"),
        Index("ix_terms_search_vector", "search_vector", postgresql_using="gin"),
        # Candidates of the attendance auto-close job (migration 0104).
        Index(
            "ix_terms_occurs_on_attendance_open",
            "occurs_on",
            postgresql_where=text("attendance_closed_at IS NULL"),
        ),
        CheckConstraint("attendance_points >= 0", name="ck_terms_attendance_points_nonnegative"),
        CheckConstraint(
            "num_nonnulls(attendance_closed_at, attendance_min_present, "
            "attendance_present_count, attendance_rewarded) IN (0, 4)",
            name="ck_terms_attendance_closed",
        ),
        CheckConstraint("price > 0", name="ck_terms_price_positive"),
        CheckConstraint(
            "payment_url IS NULL OR price IS NOT NULL",
            name="ck_terms_payment_url_requires_price",
        ),
        CheckConstraint(
            "num_nonnulls(payment_url, payment_method) IN (0, 2)",
            name="ck_terms_payment_method_url",
        ),
        CheckConstraint(
            "payment_url IS NULL OR payment_url ILIKE 'https://%'",
            name="ck_terms_payment_url_https",
        ),
        CheckConstraint(
            "custom_background_dim IS NULL OR custom_background_dim BETWEEN 0 AND 60",
            name="ck_terms_custom_background_dim_range",
        ),
    )

    circle_group_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("groups.id", name="fk_terms_circle_group_id_groups"),
        nullable=False,
    )
    # Date *and* wall-clock start time of the class (the time matters to
    # guardians — "which hour do we show up?"). Naive Europe/Warsaw wall
    # clock, unlike the naive UTC `created_at`/`updated_at` audit columns;
    # compare it only against `app.core.clock.local_now()`.
    occurs_on: Mapped[datetime] = mapped_column(DateTime(), nullable=False)
    description: Mapped[str | None] = mapped_column(String(2000), nullable=True)
    location_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("locations.id", name="fk_terms_location_id_locations"),
        nullable=True,
    )
    capacity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Migration 0116; NULL = the group's scene, then the admin default.
    scene_template_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey(
            "scene_templates.id",
            ondelete="RESTRICT",
            name="fk_terms_scene_template_id_scene_templates",
        ),
        nullable=True,
    )
    # The organizer's scene customization (migration 0119), as on `Group`: NULL layout =
    # the template's, NULL fit = `{1, 0, 0}`, NULL dim = 30. `scene_updated_at` is the
    # scene editor's naive-UTC conflict token, separate from `updated_at`.
    custom_layout: Mapped[dict[str, Any] | None] = mapped_column(
        postgresql.JSONB(none_as_null=True), nullable=True
    )
    custom_background_fit: Mapped[dict[str, Any] | None] = mapped_column(
        postgresql.JSONB(none_as_null=True), nullable=True
    )
    custom_background_dim: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    scene_updated_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)
    # Generated by PostgreSQL (migration 0090) from the description only; the
    # group, organization and location names are joined at query time.
    # Deferred with raiseload, so entity selects never load it.
    search_vector: Mapped[str] = mapped_column(
        TSVECTOR,
        Computed(
            "setweight(to_tsvector('simple'::regconfig, fold_pl(coalesce(description, ''))), 'C')",
            persisted=True,
        ),
        deferred=True,
        deferred_raiseload=True,
    )
    # The points level an attendee earns for being present (migration 0104).
    attendance_points: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    # Naive UTC. Set once when the attendance list closes, together with the
    # frozen close result below: all four are NULL or all are set.
    attendance_closed_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)
    attendance_min_present: Mapped[int | None] = mapped_column(Integer, nullable=True)
    attendance_present_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    attendance_rewarded: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    # Złoty; NULL = free (migration 0106).
    price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    payment_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    payment_method: Mapped[PaymentMethod | None] = mapped_column(
        _enum_column(PaymentMethod, 20), nullable=True
    )


class NeededItem(BaseEntity):
    """A "we need X for this Term" request: a plain `name` (no product or
    category link) plus an optional free-text refinement (`description` —
    e.g. "rozmiar 1/2", "czerwona")."""

    __tablename__ = "needed_items"

    term_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("terms.id", name="fk_needed_items_term_id_terms"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)


class Pledge(BaseEntity):
    """ "I'll bring it" declaration bridging a Party to a NeededItem — a
    pure declaration: no item is registered, reserved or moved.
    `pledged_by_party_id` is a cross-module reference straight to
    `parties.id` (not to any one BC's role/profile table). `FULFILLED` is no
    longer set but stays loadable for existing rows."""

    __tablename__ = "pledges"

    needed_item_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("needed_items.id", name="fk_pledges_needed_item_id_needed_items"),
        nullable=False,
    )
    pledged_by_party_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("parties.id", name="fk_pledges_pledged_by_party_id_parties"),
        nullable=False,
    )
    status: Mapped[PledgeStatus] = mapped_column(_enum_column(PledgeStatus, 20), nullable=False)


class TermAttendance(BaseEntity):
    """A single-term RSVP — deliberately not a GroupRole/Membership (a
    circle-wide, standing capacity); this is scoped to exactly one Term,
    per scope-clarifications.md Decision #1. `party_id` may point at either
    a fully-registered UserProfile's party (an already-logged-in guardian
    RSVPing from the authenticated app — not built by this task, but not
    precluded either) or, in the anonymous-RSVP case this task builds, a
    freshly-created Party with an account_user_id=None UserProfile — see
    app.families.service.create_lightweight_family_member's identical
    shape."""

    __tablename__ = "term_attendances"
    __table_args__ = (
        CheckConstraint(
            "(payment_status = 'PAID') = (paid_marked_at IS NOT NULL)",
            name="ck_term_attendances_paid_marked",
        ),
    )

    term_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("terms.id", name="fk_term_attendances_term_id_terms"),
        nullable=False,
    )
    party_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("parties.id", name="fk_term_attendances_party_id_parties"),
        nullable=False,
    )
    child_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # `NULL` = active RSVP; non-null = the guardian withdrew. Nullable-
    # timestamp shape follows `NeededItem.deleted_at`.
    withdrawn_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)
    # Naive UTC; non-NULL = the organizer marked the party present.
    present_marked_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)
    payment_status: Mapped[PaymentStatus] = mapped_column(
        _enum_column(PaymentStatus, 10),
        nullable=False,
        default=PaymentStatus.UNPAID,
        server_default="UNPAID",
    )
    # Naive UTC; set exactly while `payment_status` is PAID.
    paid_marked_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)


class ItemListingPreference(BaseEntity):
    """A standing "I'll swap/gift this item" mode set on one of the
    owner's own items from `Moje rzeczy` — not scoped to any Term. Whether
    it's actually visible/takeable for a given Term is derived at read time
    (`application/term_item_listings.py`) from the owner's `TermAttendance`
    (or organizer status) for that Term and the item's current
    `InventoryBalance`, never cached here — same "derived, never stored"
    principle the exchange mechanism already applies to takeability.
    `item_id` is a deliberate loose pointer into
    `app.inventory.InventoryItem` — no `ForeignKeyConstraint`, per `standards/backend/models.md`'s
    cross-module-reference rule. One row per item; clearing the mode deletes
    the row rather than nulling it out, and so does a fulfilled GIFT/SWAP
    (`confirm_transaction`) — the item then belongs to someone else, who
    sets their own mode."""

    __tablename__ = "item_listing_preferences"
    __table_args__ = (
        CheckConstraint(
            "(mode = 'POINTS') = (points_price IS NOT NULL)",
            name="ck_item_listing_preferences_points_price",
        ),
        CheckConstraint(
            "points_price IS NULL OR points_price > 0",
            name="ck_item_listing_preferences_points_price_positive",
        ),
        # An owner's featured listings, for the cap count (migration 0114).
        Index(
            "ix_item_listing_preferences_owner_party_id_featured",
            "owner_party_id",
            postgresql_where=text("featured_at IS NOT NULL"),
        ),
    )

    # Loose cross-BC pointer into `app.inventory.InventoryItem` — no FK.
    # Unique: at most one standing preference per item.
    item_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True), nullable=False, unique=True
    )
    owner_party_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("parties.id", name="fk_item_listing_preferences_owner_party_id_parties"),
        nullable=False,
    )
    # One of `ReservationType`'s GIFT/SWAP/POINTS values (validated in
    # schemas.py against `_OFFERABLE_RESERVATION_TYPES`) — plain string, not
    # the inventory enum type itself, per the module-boundary rule.
    mode: Mapped[str] = mapped_column(String(20), nullable=False)
    visibility: Mapped[ItemVisibility] = mapped_column(
        _enum_column(ItemVisibility, 10),
        nullable=False,
        server_default="PUBLIC",
        default=ItemVisibility.PUBLIC,
    )
    # The owner-set price in points, set exactly for a POINTS listing.
    points_price: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    # When the owner featured this listing (naive UTC); never exposed, only
    # `is_featured` and the featured-first order.
    featured_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)

    @property
    def is_featured(self) -> bool:
        return self.featured_at is not None


class SwapProposal(BaseEntity):
    """A proposer's "I'll trade my item for yours" offer against a target
    listing: the proposer's own item/leg (`offered_item_id`,
    `proposer_reservation_id`) is already locked (a real `Reservation`
    exists) before the target party ever sees the proposal; the target's
    own leg is only created once they `ACCEPT`. `listing_item_id`,
    `offered_item_id`, and `proposer_reservation_id` are deliberate loose
    pointers into `app.inventory` — no `ForeignKeyConstraint` — mirroring
    `ItemListingPreference.item_id`'s cross-BC-pointer convention, per
    `standards/backend/models.md`.
    `term_ended_notified_at` is the idempotency marker the term-end scanner
    (Group 4) sets the first time it notifies about this proposal's swap
    legs once `ACCEPTED` — giveaway (GIFT) reservations have no
    groups-owned row to carry an equivalent marker, hence the separate
    `GiveawayTermEndMarker` below."""

    __tablename__ = "swap_proposals"
    __table_args__ = (
        Index(
            "ix_swap_proposals_listing_item_id_proposed",
            "listing_item_id",
            postgresql_where=text("status = 'PROPOSED'"),
        ),
        # A viewer's own pending proposals (migration 0095).
        Index("ix_swap_proposals_proposer_party_id_status", "proposer_party_id", "status"),
    )

    proposer_party_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("parties.id", name="fk_swap_proposals_proposer_party_id_parties"),
        nullable=False,
    )
    # Loose cross-BC pointer into `app.inventory.InventoryItem` (the
    # target listing's item) — no FK, same precedent as
    # `ItemListingPreference.item_id`.
    listing_item_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True), nullable=False
    )
    # Loose cross-BC pointer into `app.inventory.InventoryItem` (the
    # proposer's own item being offered) — no FK.
    offered_item_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True), nullable=False
    )
    # Loose cross-BC pointer into `app.inventory.Reservation` (the
    # proposer's own already-locked leg) — no FK.
    proposer_reservation_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True), nullable=False
    )
    status: Mapped[SwapProposalStatus] = mapped_column(
        _enum_column(SwapProposalStatus, 20), nullable=False
    )
    term_ended_notified_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)


class GiveawayTermEndMarker(BaseEntity):
    """Idempotency marker for the term-end scanner
    (`application/term_end_scan`) on a GIFT `Reservation`. This groups-owned
    row carries the "already notified" flag so inventory's `Reservation` needs no column for it.
    `reservation_id` is a loose cross-BC pointer — no FK, same precedent as
    `SwapProposal`'s `*_item_id`/`proposer_reservation_id` fields."""

    __tablename__ = "giveaway_term_end_markers"

    reservation_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True), nullable=False, unique=True
    )
    notified_at: Mapped[datetime] = mapped_column(DateTime(), nullable=False)
