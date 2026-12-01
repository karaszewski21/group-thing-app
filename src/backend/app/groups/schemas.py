"""Pydantic request/response models for `/api/groups`, `/api/leaderships`,
`/api/memberships`, `/api/terms`, `/api/needed-items` and `/api/pledges`."""

from __future__ import annotations

import enum
import uuid
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Literal
from urllib.parse import urlsplit

from pydantic import (
    AliasChoices,
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StrictInt,
    field_validator,
    model_validator,
)
from pydantic_core import PydanticCustomError

from app.inventory.models import BalanceStatus, ItemCondition, ItemListingStatus, ReservationType

from .infrastructure.locations_acl import (
    LocalityResponse,
    LocationRefResponse,
    PublicLocationResponse,
)
from .infrastructure.media_acl import OwnerMediaResponse
from .infrastructure.scenes_acl import BackgroundFit, SceneLayout, SceneResponse
from .models import (
    GroupRoleType,
    GroupVisibility,
    ItemVisibility,
    PaymentMethod,
    PaymentStatus,
    PledgeStatus,
    SwapProposalStatus,
)

# Listing-time offer subset: an item is offered as a gift, a swap or for points.
_OFFERABLE_RESERVATION_TYPES = frozenset(
    {ReservationType.SWAP, ReservationType.GIFT, ReservationType.POINTS}
)


class GroupResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    party_id: uuid.UUID
    name: str
    organizer_slug: str | None = None
    visibility: GroupVisibility
    default_location: LocationRefResponse | None = None
    default_capacity: int | None = None
    default_price: Decimal | None = None
    default_payment_url: str | None = None
    default_payment_method: PaymentMethod | None = None
    description: str | None = None
    created_at: datetime
    updated_at: datetime
    # Every Term of the Circle; filled only by `GET /api/groups/{id}`.
    term_count: int | None = None
    # The organizer's pick (NULL = the admin default); `scene` is resolved.
    scene_template_id: uuid.UUID | None = None
    scene: SceneResponse | None = None


class ModerationGroupResponse(BaseModel):
    """`GET /api/groups/moderation` (ADMIN-only) row: every Circle in the
    system with its current organizer (if any — a Circle can be
    leaderless, e.g. right after registration) and aggregated member/term
    counts, for spotting empty or abandoned Circles at a glance."""

    id: uuid.UUID
    name: str
    created_at: datetime
    organizer_name: str | None
    organizer_email: str | None
    member_count: int
    term_count: int
    deleted_at: datetime | None = None
    deleted_by_name: str | None = None


def _reject_blank_name(value: str) -> str:
    trimmed = value.strip()
    if not trimmed:
        raise ValueError("name must not be blank")
    return trimmed


GROUP_DESCRIPTION_MAX_LENGTH = 500


def _normalize_description(value: str | None) -> str | None:
    """Stripped, blank → `None`. The limit counts code points after the
    strip (as the form's counter does), so it lives here rather than in
    `Field(max_length=...)`, which Pydantic checks before the strip."""
    if value is None:
        return None
    trimmed = value.strip()
    if not trimmed:
        return None
    if len(trimmed) > GROUP_DESCRIPTION_MAX_LENGTH:
        raise ValueError(f"Opis może mieć najwyżej {GROUP_DESCRIPTION_MAX_LENGTH} znaków.")
    return trimmed


PRICE_MESSAGE = "Podaj kwotę od 0,01 do 100 000 zł albo zostaw puste."
PAYMENT_URL_MESSAGE = "Link musi zaczynać się od https://"
PAYMENT_URL_LENGTH_MESSAGE = "Link do płatności może mieć najwyżej 500 znaków."
MAX_PRICE = Decimal("100000")
PAYMENT_URL_MAX_LENGTH = 500
_CENT = Decimal("0.01")


def _validate_price(value: object) -> Decimal | None:
    """`mode="before"`: a number or a numeric string, > 0, ≤ 100 000 and at
    most 2 decimals, returned quantized to cents (`"25.5"` -> `25.50`).
    `bool` is rejected before Pydantic could read it as an int, and "25,5"
    is not a number here (the client normalizes the comma). The finiteness
    check comes before any comparison (`NaN` compares with an error)."""
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, int | float | str | Decimal):
        raise PydanticCustomError("value_error", PRICE_MESSAGE)
    try:
        price = Decimal(str(value).strip())
    except InvalidOperation:
        raise PydanticCustomError("value_error", PRICE_MESSAGE) from None
    if not price.is_finite() or price <= 0 or price > MAX_PRICE:
        raise PydanticCustomError("value_error", PRICE_MESSAGE)
    quantized = price.quantize(_CENT)
    if quantized != price:  # more than 2 decimals ("25.50" is fine)
        raise PydanticCustomError("value_error", PRICE_MESSAGE)
    return quantized


def _normalize_payment_url(value: str | None) -> str | None:
    """Stripped, blank -> `None`; at most 500 characters after the strip
    (hence no `Field(max_length)`), `https` with a host, no userinfo
    (`user:pass@`, which hides the real host), a valid port and no backslash,
    whitespace or control characters. The stripped value is returned as typed
    (no trailing slash added), which is what the client's `parsePaymentUrl` returns. Not a free
    text: never passed to `check_text`/`ensure_no_contact_info`."""
    if value is None:
        return None
    trimmed = value.strip()
    if not trimmed:
        return None
    if len(trimmed) > PAYMENT_URL_MAX_LENGTH:
        raise PydanticCustomError("value_error", PAYMENT_URL_LENGTH_MESSAGE)
    if "\\" in trimmed or any(char.isspace() or not char.isprintable() for char in trimmed):
        raise PydanticCustomError("value_error", PAYMENT_URL_MESSAGE)
    try:
        parts = urlsplit(trimmed)
        parts.port  # noqa: B018 - raises ValueError on a non-numeric or out-of-range port
    except ValueError:
        raise PydanticCustomError("value_error", PAYMENT_URL_MESSAGE) from None
    if parts.scheme.lower() != "https" or not parts.hostname:
        raise PydanticCustomError("value_error", PAYMENT_URL_MESSAGE)
    if "@" in parts.netloc:  # userinfo hides the real host: https://bank.pl@evil.tld
        raise PydanticCustomError("value_error", PAYMENT_URL_MESSAGE)
    return trimmed


class CreateCircleRequest(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    description: str | None = None

    _strip_description = field_validator("description")(_normalize_description)


class UpdateGroupRequest(BaseModel):
    """In-place circle update — the active-organizer check lives in
    `service.update_group`, not the matrix. `name` is required;
    `visibility` applies only when non-null; the defaults
    (place, capacity, price, payment link) and `description` apply only when
    present in `model_fields_set` (omitted = keep, `null` or blank = clear).
    The resulting link needs a price (400); the payment method is derived
    from it, never sent."""

    name: str = Field(min_length=1, max_length=255)
    visibility: GroupVisibility | None = None
    default_location_id: uuid.UUID | None = None
    default_capacity: int | None = Field(default=None, ge=1, le=10000)
    default_price: Decimal | None = None
    default_payment_url: str | None = None
    description: str | None = None
    # Applied when present: an id must be published (or already the current
    # one), `null` falls back to the admin default.
    scene_template_id: uuid.UUID | None = None

    _strip_name = field_validator("name")(_reject_blank_name)
    _strip_description = field_validator("description")(_normalize_description)
    _check_price = field_validator("default_price", mode="before")(_validate_price)
    _check_payment_url = field_validator("default_payment_url")(_normalize_payment_url)


# Alias for call sites that speak of "circles" rather than "groups".
UpdateCircleRequest = UpdateGroupRequest


class CreateOwnCircleRequest(BaseModel):
    """`visibility` and the defaults (place, capacity, price, payment link)
    are honoured by `/mine/new` only; `/mine` ignores them. A link needs a
    price (400). `description` applies on both when a Circle is created."""

    name: str = Field(min_length=1, max_length=255)
    visibility: GroupVisibility | None = None
    default_location_id: uuid.UUID | None = None
    default_capacity: int | None = Field(default=None, ge=1, le=10000)
    default_price: Decimal | None = None
    default_payment_url: str | None = None
    description: str | None = None

    _strip_description = field_validator("description")(_normalize_description)
    _check_price = field_validator("default_price", mode="before")(_validate_price)
    _check_payment_url = field_validator("default_payment_url")(_normalize_payment_url)


class GroupRoleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    party_id: uuid.UUID
    role_type: GroupRoleType
    valid_from: date
    valid_to: date | None


class LeadershipResponse(BaseModel):
    """`organizer_party_id` is denormalized (resolved by a join in
    `service.py`, not stored on the row) so callers don't need a second
    round trip through `GroupRoleResponse` just to find out who this is."""

    id: uuid.UUID
    from_role_id: uuid.UUID
    to_group_id: uuid.UUID
    organizer_party_id: uuid.UUID
    valid_from: date
    valid_to: date | None


class AssignLeadershipRequest(BaseModel):
    group_id: uuid.UUID
    organizer_party_id: uuid.UUID
    valid_from: date


class MembershipResponse(BaseModel):
    """`member_party_id` is denormalized the same way as
    `LeadershipResponse.organizer_party_id`."""

    id: uuid.UUID
    from_role_id: uuid.UUID
    to_group_id: uuid.UUID
    member_party_id: uuid.UUID
    valid_from: date
    valid_to: date | None


class ModerationTermResponse(BaseModel):
    """`GET /api/terms/moderation` (ADMIN-only) row: a Term of any Circle
    with the Circle's name and its active (non-withdrawn) signup counts."""

    id: uuid.UUID
    group_id: uuid.UUID
    group_name: str
    occurs_on: datetime
    description: str | None
    created_at: datetime
    attendee_count: int
    child_count: int
    location: PublicLocationResponse | None
    capacity: int | None


class TermResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    # Read from `Term.circle_group_id`; the API calls it `group_id`.
    group_id: uuid.UUID = Field(validation_alias=AliasChoices("group_id", "circle_group_id"))
    occurs_on: datetime
    description: str | None
    created_at: datetime
    updated_at: datetime
    attendee_count: int | None = None
    child_count: int | None = None
    location: LocationRefResponse | None = None
    capacity: int | None = None
    price: Decimal | None = None
    payment_url: str | None = None
    payment_method: PaymentMethod | None = None
    # The term's own pick (NULL = as in the group); `scene` is resolved.
    scene_template_id: uuid.UUID | None = None
    scene: SceneResponse | None = None


class TermPeriod(enum.StrEnum):
    """`upcoming`: from the start of today (Warsaw) on, earliest first;
    `past`: before it, latest first."""

    UPCOMING = "upcoming"
    PAST = "past"


class MyTermRole(enum.StrEnum):
    """`led`: circles the caller leads; `member`: PRIVATE circles the caller
    or their family belongs to, without the led ones."""

    LED = "led"
    MEMBER = "member"


class MyTermResponse(BaseModel):
    """`GET /api/groups/mine/terms` row: only what a `/meetings` card shows —
    the Term with its circle's name and public-URL slug, so the panel needs no
    per-circle read. `attendee_count`/`child_count` are set for led terms."""

    id: uuid.UUID
    group_id: uuid.UUID
    group_name: str
    organizer_slug: str
    occurs_on: datetime
    description: str | None
    location: LocationRefResponse | None
    capacity: int | None
    attendee_count: int | None
    child_count: int | None
    price: Decimal | None
    payment_url: str | None
    payment_method: PaymentMethod | None


class CreateTermRequest(BaseModel):
    """`location_id`/`capacity` omitted -> copied from the Circle's defaults
    (told apart via `model_fields_set`); a term without any place is rejected.
    `price`/`payment_url` follow the inheritance table: an omitted field
    copies the Circle's default by value, except that an explicit
    `price: null` with `payment_url` omitted gives a free term without the
    Circle's link. A resulting link without a price is a 400; the payment
    method is derived from the link, never sent."""

    group_id: uuid.UUID
    occurs_on: datetime
    description: str | None = Field(default=None, max_length=2000)
    location_id: uuid.UUID | None = None
    capacity: int | None = Field(default=None, ge=1, le=10000)
    price: Decimal | None = None
    payment_url: str | None = None
    # One of the config's `attendance_levels`; omitted -> the lowest one.
    attendance_points: int | None = None
    # Omitted or `null` -> as in the group (never copied); an id -> override.
    scene_template_id: uuid.UUID | None = None

    _check_price = field_validator("price", mode="before")(_validate_price)
    _check_payment_url = field_validator("payment_url")(_normalize_payment_url)


class UpdateTermRequest(BaseModel):
    """`occurs_on`/`description`/`attendance_points` apply only when
    non-null; `location_id`/`capacity`/`price`/`payment_url` apply when
    present in `model_fields_set` (`null` clears the capacity, the price and
    the link; a `null` place is rejected). `price` and `payment_url` are
    independent: clearing the price of a term that keeps its link is a 400
    (send `payment_url: null` too)."""

    occurs_on: datetime | None = None
    description: str | None = Field(default=None, max_length=2000)
    location_id: uuid.UUID | None = None
    capacity: int | None = Field(default=None, ge=1, le=10000)
    price: Decimal | None = None
    payment_url: str | None = None
    attendance_points: int | None = None
    # Applied when present: an id overrides, `null` inherits the group's.
    scene_template_id: uuid.UUID | None = None

    _check_price = field_validator("price", mode="before")(_validate_price)
    _check_payment_url = field_validator("payment_url")(_normalize_payment_url)


class NeededItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    term_id: uuid.UUID
    name: str
    description: str | None
    # An active (non-withdrawn) pledge exists — the organizer's term tile
    # shows a "ktoś przyniesie" mark; who exactly is on the term page.
    claimed: bool
    created_at: datetime
    updated_at: datetime


class CreateNeededItemRequest(BaseModel):
    term_id: uuid.UUID
    name: str = Field(min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=500)

    _strip_name = field_validator("name")(_reject_blank_name)


class UpdateNeededItemRequest(BaseModel):
    """`name` applies only when non-null."""

    name: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=500)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str | None) -> str | None:
        return None if value is None else _reject_blank_name(value)


class PledgeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    needed_item_id: uuid.UUID
    pledged_by_party_id: uuid.UUID
    status: PledgeStatus
    created_at: datetime
    updated_at: datetime


class CreatePledgeRequest(BaseModel):
    needed_item_id: uuid.UUID


class PublicNeededItemResponse(BaseModel):
    id: uuid.UUID
    name: str
    description: str | None
    # `claimed` = someone has an active pledge for this item (single-claim);
    # `claimed_by_name` is that pledger's display name (or `None`).
    claimed: bool
    claimed_by_name: str | None
    claimed_by_party_id: uuid.UUID | None


class ReservedByResponse(BaseModel):
    """A listed item's reserved badge. `by_name` is the party who would
    receive the item (the taker or swap counterparty, or the proposer of a
    pending swap proposal), `None` for an anonymous viewer; `by_me` is true
    when the viewer is that party."""

    by_name: str | None
    by_me: bool


class PublicItemListingResponse(BaseModel):
    """One exchange-mechanism offer for the public Term page, available or
    reserved (see `list_public_term_item_listings`). `id` is the item's id,
    same convention as `BrowseTermItemListingResponse`."""

    id: uuid.UUID
    item_id: uuid.UUID
    product_name: str
    condition: str
    offered_types: list[str]
    lister_party_id: uuid.UUID
    lister_display_name: str
    is_featured: bool
    # Public CDN URL of the product's first APPROVED photo, `None` when there
    # is none or storage is not configured.
    thumb_url: str | None = None
    # The listing preference's `created_at` (naive UTC).
    added_at: datetime
    # `None` while the item is available.
    reservation: ReservedByResponse | None


class PublicTermResponse(BaseModel):
    id: uuid.UUID
    occurs_on: datetime
    description: str | None
    needed_items: list[PublicNeededItemResponse]
    item_listings: list[PublicItemListingResponse]
    location: PublicLocationResponse | None
    capacity: int | None
    # Active (non-withdrawn) signups, compared against `capacity`.
    attendee_count: int
    # Points for attendance (0 = none): public information about the term.
    attendance_points: int
    # Public: anyone sees the price before signing up (never a payment status).
    price: Decimal | None
    payment_url: str | None
    payment_method: PaymentMethod | None
    scene_template_id: uuid.UUID | None
    # Term → group → admin default; `None` when none applies.
    scene: SceneResponse | None


class PublicGuardianResponse(BaseModel):
    party_id: uuid.UUID
    display_name: str


class PublicCircleOrganization(BaseModel):
    """The organizer's own Organization: its name and stored colors, reported
    as-is; the frontend decides how (and whether) to derive a palette from
    them. `palette_preset` is the stored preset key, or `None`."""

    name: str
    primary_color: str | None
    accent_color: str | None
    palette_preset: str | None


class PublicCircleResponse(BaseModel):
    """Never carries a per-child field — `guardians` exposes only the
    aggregate `child_count` each guardian RSVP'd with (see
    `TermAttendance`), so there is nothing per-attendee to leak."""

    id: uuid.UUID
    name: str
    organizer_display_name: str | None
    organizer_slug: str | None
    # Links the organizer's person profile (`/<party-id>`) when there is no
    # Organization; null when the circle has no leadership.
    organizer_party_id: uuid.UUID | None
    # Object whenever the organizer owns an Organization (even with all
    # colors null); null when there is none (a `k-…` slug or no leadership).
    organization: PublicCircleOrganization | None
    visibility: GroupVisibility
    term: PublicTermResponse | None
    guardians: list[PublicGuardianResponse]


class GroupAccessDetails(BaseModel):
    """The caller's relationship to a Circle, resolved server-side so the
    frontend never has to infer "can I see this / do I need a code" from
    raw auth-token presence — the previous `token ? private-view :
    public-view` frontend branching treated ANY logged-in principal as if
    they belonged to every Circle, which is wrong (see `GroupAccessResponse`)."""

    is_member: bool
    is_organizer: bool
    can_view_content: bool
    # The caller has an active (non-withdrawn) attendance on the response's `term`.
    is_attending: bool
    # ... and that attendance is not withdrawn.
    is_active_attendee: bool
    # The caller's own payment status on `term`; `None` without an active
    # attendance. Never exposed for anyone else.
    payment_status: PaymentStatus | None
    # The caller's own party (`None` when anonymous), so the scene seats the
    # caller's own sign-up first.
    viewer_party_id: uuid.UUID | None


class GroupAccessResponse(BaseModel):
    """`GET /api/public/groups/{group_id}/access` — the Circle's public
    identity plus the caller's resolved access, in one call. `group` reuses
    `PublicCircleResponse`'s already-privacy-safe shape (a `PRIVATE` group's
    response still omits `term`/`guardians` regardless of `access`)."""

    group: PublicCircleResponse
    access: GroupAccessDetails


# --- Listing-time exchange modes, as shown on item cards and reservations.

ExchangeMode = Literal["GIFT", "SWAP", "POINTS"]


class MyReservationResponse(BaseModel):
    """One row of `GET /api/reservations/mine`: an item the caller is about
    to receive. `PROPOSED` is the caller's swap offer still awaiting the
    owner (`reservation_id` `None`); `PENDING`/`CONFIRMED` is their open
    reservation."""

    item_id: uuid.UUID
    product_name: str
    thumb_url: str | None
    item_path: str
    owner_name: str
    mode: ExchangeMode
    status: Literal["PROPOSED", "PENDING", "CONFIRMED"]
    reservation_id: uuid.UUID | None
    context_kind: Literal["TERM", "EVENT", "PERSONAL"]
    # The term's circle name or the event's name; `None` for a personal pickup.
    context_name: str | None
    # Naive Warsaw wall clock (`Term.occurs_on` / `Event.starts_at`).
    occurs_at: datetime | None
    # Naive UTC, when the reservation or the proposal was made.
    reserved_at: datetime
    # The HOLD amount of a POINTS reservation; `None` for any other row.
    held_points: int | None


# --- The owner summary and per-mode counts, shared by the item page and,
# through `app.pages`' ACL, the owner pages.


class OwnerSummaryResponse(BaseModel):
    party_id: uuid.UUID
    # The owner's Organization name when they have one, else their profile name.
    display_name: str
    slug: str | None


class OwnerItemCountsResponse(BaseModel):
    # Reserved items included, so GIFT + SWAP + POINTS is every listed item.
    GIFT: int
    SWAP: int
    POINTS: int


class CreateRsvpRequest(BaseModel):
    term_id: uuid.UUID
    child_count: int = Field(ge=0, default=0)


class RsvpResponse(BaseModel):
    id: uuid.UUID
    term_id: uuid.UUID
    user_profile_id: uuid.UUID
    guardian_name: str
    child_count: int


# --- A Term's attendee list for its organizer
# (`GET /api/groups/{id}/terms/{id}/attendees`) -------------------------------


class TermAttendeeChildResponse(BaseModel):
    """An active CHILD member of an attendee's family, age only — no name
    or id is exposed to the organizer."""

    birth_year: int | None


class TermAttendeeResponse(BaseModel):
    """One RSVP'd party for a chosen Term, resolved for the organizer's
    attendee list. `family_id`/`family_name` are display-only — `None` for a
    family-less attendee (e.g. an anonymous guest party). `children` is
    youngest first, unknown years last."""

    party_id: uuid.UUID
    display_name: str
    child_count: int
    family_id: uuid.UUID | None
    family_name: str | None
    children: list[TermAttendeeChildResponse] = Field(default_factory=list)
    # The organizer marked the party present (`present_marked_at` set).
    present: bool
    # Holds the group's leadership: never paid nor counted at close.
    is_organizer: bool
    payment_status: PaymentStatus
    # The row was withdrawn (`withdrawn_at IS NOT NULL`), before or after the
    # close; a PAID one is a refund case.
    withdrawn: bool
    # Part of the attendance record (active while open, active at close once
    # closed); drives the counts.
    counted: bool


class TermAttendanceState(enum.StrEnum):
    """Derived from `clock.local_now()`: before `occurs_on`, from it until
    the list is closed, after the close."""

    NOT_STARTED = "NOT_STARTED"
    OPEN = "OPEN"
    CLOSED = "CLOSED"


class TermAttendanceResponse(BaseModel):
    """`GET /api/groups/{id}/terms/{id}/attendance`, organizer-only.
    `present_count`/`min_present` are live while open and frozen at close;
    `auto_close_on` is null once closed, `rewarded` null until then."""

    state: TermAttendanceState
    attendance_points: int
    allowed_levels: list[int]
    attendee_count: int
    present_count: int
    min_present: int
    # Naive Warsaw wall clock, like `TermResponse.occurs_on`.
    auto_close_on: datetime | None
    # Naive UTC audit timestamp.
    closed_at: datetime | None
    rewarded: bool | None


class PresenceRequest(BaseModel):
    """`PUT /api/groups/{id}/terms/{id}/attendees/{party_id}/presence`."""

    present: bool


class PaymentStatusRequest(BaseModel):
    """`PUT /api/groups/{id}/terms/{id}/attendees/{party_id}/payment`."""

    paid: bool


# --- A Group's standing member list (`GET /api/groups/{id}/members`) ----------


class GroupMemberResponse(BaseModel):
    """One party who RSVP'd (and did not withdraw) to at least one Term of
    a Group, resolved for the group details page — `terms_attended` is how
    many of the group's Terms they signed up for, `last_term_on` the most
    recent of those (Warsaw wall-clock, like `TermResponse.occurs_on`).
    `family_name` is display-only, `None` for a family-less party."""

    party_id: uuid.UUID
    display_name: str
    family_name: str | None
    terms_attended: int
    last_term_on: datetime


# --- My attendances (authenticated, `GET /api/groups/mine/attendances`) --------


class MyPledgeResponse(BaseModel):
    """One row of the caller's own "rzeczy, które obiecałem przynieść" list —
    carries enough to render a panel tile and rebuild the public-term link
    (`organizer_slug` + `group_id` + `term_id`)."""

    pledge_id: uuid.UUID
    status: PledgeStatus
    item_name: str
    item_description: str | None
    term_id: uuid.UUID
    group_id: uuid.UUID
    group_name: str
    occurs_on: datetime
    organizer_slug: str


class MyAttendanceResponse(BaseModel):
    """One row of the caller's own Term RSVPs — carries enough to render a
    panel tile (date, circle name, organizer) and rebuild the public-term
    link (`organizer_slug` + `group_id` + `term_id`) with no second request.
    `organizer_display_name` is `None` when the circle currently has no
    active organizer; `organizer_slug` is always usable (falls back to a
    stable hash — see `service.resolve_organizer_slug`)."""

    attendance_id: uuid.UUID
    term_id: uuid.UUID
    occurs_on: datetime
    description: str | None
    child_count: int
    group_id: uuid.UUID
    group_name: str
    organizer_display_name: str | None
    organizer_slug: str
    location: PublicLocationResponse | None
    capacity: int | None
    attendee_count: int
    price: Decimal | None
    payment_url: str | None
    payment_method: PaymentMethod | None
    # The caller's own payment status on this attendance.
    payment_status: PaymentStatus


class WithdrawAttendanceResponse(BaseModel):
    """Bare `TermAttendance` row returned by
    `POST /api/groups/mine/attendances/{id}/withdraw` — `withdrawn_at`
    is the field callers check to confirm the (idempotent) withdrawal."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    term_id: uuid.UUID
    party_id: uuid.UUID
    child_count: int
    withdrawn_at: datetime | None


# --- ItemListingPreference (authenticated, `/api/item-listing-preferences`,
# `/api/term-item-listings`) -----------------------------------------------


class SetItemListingPreferenceRequest(BaseModel):
    """`mode=None` clears the item's standing listing preference. An omitted
    `visibility` keeps the current one (PUBLIC for a new row); it is refused
    without a mode, so a visibility change can never clear the listing.
    `points_price` is only for POINTS, where it is optional: an omitted one
    keeps the current price or takes the clamped suggestion."""

    mode: ReservationType | None = None
    visibility: ItemVisibility | None = None
    points_price: int | None = None

    @field_validator("mode")
    @classmethod
    def _validate_mode(cls, value: ReservationType | None) -> ReservationType | None:
        if value is not None and value not in _OFFERABLE_RESERVATION_TYPES:
            raise ValueError("mode may only be SWAP, GIFT or POINTS")
        return value

    @model_validator(mode="after")
    def _visibility_needs_mode(self) -> SetItemListingPreferenceRequest:
        if self.visibility is not None and self.mode is None:
            raise ValueError("Ustaw tryb, żeby wybrać widoczność.")
        return self

    @model_validator(mode="after")
    def _price_needs_points_mode(self) -> SetItemListingPreferenceRequest:
        if self.points_price is not None and self.mode != ReservationType.POINTS:
            raise ValueError("Cena w punktach dotyczy tylko oferty za punkty.")
        return self


class ItemListingPreferenceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    item_id: uuid.UUID
    owner_party_id: uuid.UUID
    mode: str
    visibility: ItemVisibility
    points_price: int | None
    is_featured: bool
    created_at: datetime
    updated_at: datetime


class SetItemFeaturedRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    featured: StrictBool


class MyInventoryItemResponse(BaseModel):
    """One row of `GET /api/inventory-items/mine` — an item physically in
    the caller's PERSONAL inventory together with its
    standing `ItemListingPreference.mode` and `visibility` (both `None` =
    not offered), so
    `Moje rzeczy` only ever shows and seeds toggles for items at home.
    `photos_moderation_pending` is true while the item's product has a
    PENDING/NEEDS_REVIEW photo; it is informational only and does not
    block listing the item.
    `thumb_url` is the product's first APPROVED photo (400 px), `None`
    without one or without object storage. `location_id` is the item's
    place as stored, soft-deleted or not. `points_value` is the value the
    item stored when it was saved (owner only, `None` before valuation);
    `points_price` is the price of a POINTS listing, `None` otherwise."""

    id: uuid.UUID
    inventory_id: uuid.UUID
    owner_inventory_id: uuid.UUID
    product_id: uuid.UUID
    product_name: str
    condition: ItemCondition
    added_at: datetime
    created_at: datetime
    updated_at: datetime
    listing_mode: ReservationType | None
    listing_visibility: ItemVisibility | None
    listing_status: ItemListingStatus
    location_id: uuid.UUID | None
    points_value: int | None
    points_price: int | None
    # False for an item without a listing preference (a DRAFT).
    is_featured: bool
    photos_moderation_pending: bool
    thumb_url: str | None = None
    # As `GET /api/inventory-items/{id}/balance` reports them.
    balance_status: BalanceStatus
    reservation_id: uuid.UUID | None


class MyInventoryItemCountsResponse(BaseModel):
    # Over every item at home, ignoring the `mode` and `q` filters.
    ALL: int
    GIFT: int
    SWAP: int
    POINTS: int


class MyInventoryItemsPageResponse(BaseModel):
    """One page of `GET /api/inventory-items/mine/page`, newest first."""

    counts: MyInventoryItemCountsResponse
    items: list[MyInventoryItemResponse]
    total: int
    page: int
    size: int


class BrowseTermItemListingResponse(BaseModel):
    """One row of "Twoje wystawione rzeczy" (`list_my_term_item_listings`)
    or "Rzeczy od innych" (`list_browsable_term_item_listings`) — one
    `ItemListingPreference`, resolved against `term_id`, plus the cross-BC
    display data (product name/condition from `app.inventory`/
    `app.product`, lister display name from `app.users`) and derived
    status (`resolved_reservation_id`/`taken_by_party_id`, from the item's
    own live `Reservation` history — see `_resolve_listing_status`; a
    pending swap proposer's reservation or party is never exposed). `id` is
    the item's id: one derived listing per item, not per creation event."""

    id: uuid.UUID
    term_id: uuid.UUID
    item_id: uuid.UUID
    lister_party_id: uuid.UUID
    offered_types: list[str]
    resolved_reservation_id: uuid.UUID | None
    taken_by_party_id: uuid.UUID | None
    product_name: str
    condition: str
    lister_display_name: str
    created_at: datetime
    updated_at: datetime


# --- Item reservations (authenticated, `/api/items/{item_id}/take|propose`) and
# swap proposals (`/api/swap-proposals`) -------------------------------------


class ItemContextResponse(BaseModel):
    """The term or event an item is reserved in. `name` is the circle's name
    for a term; `starts_at` is naive Warsaw wall clock."""

    kind: Literal["TERM", "EVENT"]
    id: uuid.UUID
    name: str
    starts_at: datetime
    path: str
    has_started: bool


class ReservationContextRef(BaseModel):
    """Where a take/propose happens: a term or event by id, or a personal
    pickup at the owner's place, which carries no id."""

    kind: Literal["PERSONAL", "TERM", "EVENT"]
    id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _id_matches_kind(self) -> ReservationContextRef:
        if self.kind == "PERSONAL" and self.id is not None:
            raise ValueError("Odbiór osobisty nie ma identyfikatora")
        if self.kind != "PERSONAL" and self.id is None:
            raise ValueError("Podaj identyfikator terminu albo wydarzenia")
        return self


class ItemTakeRequest(BaseModel):
    """`GIFT` and `POINTS` are taken directly; a SWAP goes through the
    propose route. `points_price` is the price the buyer saw, required for
    POINTS and refused otherwise."""

    context: ReservationContextRef
    reservation_type: ReservationType
    points_price: int | None = None

    @model_validator(mode="after")
    def _price_only_for_points(self) -> ItemTakeRequest:
        if self.reservation_type == ReservationType.POINTS and self.points_price is None:
            raise ValueError("Podaj cenę w punktach.")
        if self.reservation_type != ReservationType.POINTS and self.points_price is not None:
            raise ValueError("Cena w punktach dotyczy tylko oferty za punkty.")
        return self


class ItemProposeRequest(BaseModel):
    context: ReservationContextRef
    offered_item_id: uuid.UUID


class ItemTakeResponse(BaseModel):
    """`context` is null for a personal pickup."""

    item_id: uuid.UUID
    product_name: str
    context: ItemContextResponse | None


class ItemActionsOwnerResponse(OwnerSummaryResponse):
    items_total: int


ItemActionsViewer = Literal["ANONYMOUS", "OWN", "OTHER"]


class ItemContextOptionResponse(ItemContextResponse):
    """An upcoming term or event the owner takes part in. `eligible` is
    whether the logged-in, non-owner viewer may reserve in it."""

    location_name: str | None
    eligible: bool


class ItemLocationResponse(BaseModel):
    """The item's own place as the viewer may see it: the owner gets the
    address (and `deleted_at` once removed); anyone else, anonymous viewers
    included, only the locality, with both other fields null."""

    locality: LocalityResponse
    formatted_address: str | None
    deleted_at: datetime | None


class ItemPartyReservationResponse(BaseModel):
    """The caller's part in the item's open reservation or pending swap
    proposal. `role` is GIVER for the item's holder, RECEIVER for the party
    who would get it; the flags follow the write paths' own rules.
    `held_points` is the HOLD amount of a POINTS reservation (both parties
    see it), `None` otherwise."""

    role: Literal["GIVER", "RECEIVER"]
    reservation_id: uuid.UUID | None
    proposal_id: uuid.UUID | None
    reservation_type: ReservationType
    personal_pickup: bool
    can_confirm: bool
    can_cancel: bool
    can_accept: bool
    can_reject: bool
    held_points: int | None


class ItemActionsResponse(BaseModel):
    """The item page's action read model. `mode` is null without a listing
    preference; `available` means listed (ACTIVE), AVAILABLE and without a
    pending swap proposal; `reservation` is the reserved badge (null while
    nobody reserves the item); `visibility` is the listing's visibility for
    its owner and null for anyone else or without a listing preference;
    `contexts` holds at most 5 upcoming contexts the viewer may see.
    `points_price` is the price of a POINTS listing, `None` otherwise."""

    mode: ExchangeMode | None
    points_price: int | None
    is_featured: bool
    visibility: ItemVisibility | None
    available: bool
    reservation: ReservedByResponse | None
    party_reservation: ItemPartyReservationResponse | None
    owner: ItemActionsOwnerResponse
    viewer: ItemActionsViewer
    location: ItemLocationResponse | None
    contexts: list[ItemContextOptionResponse]
    personal_pickup_available: bool


class JoinCodeResponse(BaseModel):
    """The only schema that carries a Circle's join code — organizer-only."""

    code: str


class RedeemJoinCodeRequest(BaseModel):
    code: str = Field(pattern=r"^[0-9]{6}$")


class RedeemJoinCodeResponse(BaseModel):
    """`created` is false when the caller already had access (organizer or
    active member) — nothing was inserted."""

    created: bool


class SwapProposalResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    proposer_party_id: uuid.UUID
    listing_item_id: uuid.UUID
    offered_item_id: uuid.UUID
    proposer_reservation_id: uuid.UUID
    status: SwapProposalStatus
    created_at: datetime
    updated_at: datetime


class AcceptedSwapProposalResponse(SwapProposalResponse):
    """Accept response: the proposal plus where and when the swap happens.
    For an event swap `term_id`/`group_id` are null, `term_occurs_on` is the
    event start and `group_name` the event name; a personal swap has all four
    null."""

    term_id: uuid.UUID | None
    term_occurs_on: datetime | None
    group_id: uuid.UUID | None
    group_name: str | None
    event_id: uuid.UUID | None = None
    event_slug: str | None = None


class SwapProposalOfferResponse(BaseModel):
    """One pending offer against one of the caller's own SWAP-listed items
    (`GET /api/term-item-listings/{item_id}/swap-proposals`) — enough to
    render "X oferuje Y" and let the owner `acceptSwapProposal` directly,
    without a second round trip to resolve the proposer's name or their
    offered item's product."""

    id: uuid.UUID
    proposer_party_id: uuid.UUID
    proposer_display_name: str
    offered_item_id: uuid.UUID
    offered_product_name: str
    created_at: datetime


# --- Group exchange summary (authenticated,
# `/api/groups/{id}/exchange-summary`,
# `/api/groups/{id}/families/{family_id}/exchange-offers`) ------------------


class FamilyExchangeSummary(BaseModel):
    """One family's "udostępnia rzecz"/"przynosi na zajęcia" status marks
    for the group's current Term, in `get_group_exchange_summary`'s
    stable, family-order-preserving output — see
    `app/groups/application/exchange_summary.py`."""

    family_id: uuid.UUID
    shares_item: bool
    brings_item: bool


class GroupExchangeSummaryResponse(BaseModel):
    """`GET /api/groups/{id}/exchange-summary` body — one
    `FamilyExchangeSummary` per family currently in the group."""

    families: list[FamilyExchangeSummary]


class FamilyExchangeOffer(BaseModel):
    """One active exchange-mechanism offer from any guardian of a given
    family, for the family card's "DO WYMIANY W GRUPIE" section — field
    shape reused 1:1 from `BrowseTermItemListingResponse` (`product_name`,
    `condition`, `offered_types`), per spec.md's reuse note."""

    id: uuid.UUID
    item_id: uuid.UUID
    product_name: str
    condition: str
    offered_types: list[str]


class FamilyExchangeDetailResponse(BaseModel):
    """`GET /api/groups/{id}/families/{family_id}/exchange-offers` body —
    every active offer from any guardian of the requested family."""

    family_id: uuid.UUID
    offers: list[FamilyExchangeOffer]


# --- Transaction confirmation (authenticated,
# `/api/reservations/{id}/confirm-transaction`) -----------------------------


class ConfirmTransactionResponse(BaseModel):
    """`already_resolved` is the explicit discriminator the frontend uses
    to render "too late, the other party already resolved this" distinctly
    from a generic error, per spec.md Requirement 3. It is only ever `True`
    when this response accompanies a 409 (the reservation itself carries no
    "already resolved" status of its own — see `TermAlreadyResolvedException`)."""

    reservation_id: uuid.UUID
    status: str
    already_resolved: bool = False


class CancelTransactionResponse(BaseModel):
    """Same `status`/`already_resolved` discriminator pattern as
    `ConfirmTransactionResponse` — see that model's docstring."""

    reservation_id: uuid.UUID
    status: str
    already_resolved: bool = False


# --- Organizer scene editor (`/api/{groups|terms}/{id}/scene`) ---------------


class UpdateOwnerSceneRequest(BaseModel):
    """A full replace of the owner's custom layout, crop and dim. Ranges are
    checked by the scenes validators in the service (Polish 400s);
    `scene_updated_at` is the token the editor read (`null` before the
    first write)."""

    model_config = ConfigDict(extra="forbid")

    layout: SceneLayout
    background_fit: BackgroundFit | None
    background_dim: StrictInt
    scene_updated_at: datetime | None


class OrganizerSceneResponse(BaseModel):
    """The organizer's editable scene of a group or term. `inherits`: a term
    that does not own its scene yet, shown with its group's values (the
    first write copies them). `template` is the effective template alone;
    `background`/`avatar` the owner's newest scene image of each kind in any
    status (an inheriting term: the group's APPROVED ones);
    `scene_updated_at` is always the target row's token; `own_template_id`
    the target row's own `scene_template_id` (null on a term that inherits
    its group's template, unlike `template`)."""

    target: Literal["group", "term"]
    inherits: bool
    template: SceneResponse | None
    layout: SceneLayout | None
    layout_customized: bool
    background: OwnerMediaResponse | None
    avatar: OwnerMediaResponse | None
    background_fit: BackgroundFit | None
    background_dim: int
    scene_updated_at: datetime | None
    own_template_id: uuid.UUID | None
