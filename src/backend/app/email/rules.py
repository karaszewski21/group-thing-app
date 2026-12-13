"""Pure rules of the email module: which bell kinds are mailed, the
preference defaults, the idempotency keys and the timing constants.

Bell kinds arrive as plain strings, so this module never imports
`app.notifications`. Datetimes here are naive; callers pass the Warsaw wall
clock where a helper says `local_dt` and naive UTC elsewhere.
"""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from datetime import date, datetime, time, timedelta
from typing import NamedTuple

from app.email.models import EmailCategory


class KindRule(NamedTuple):
    category: EmailCategory
    subject: str
    cta_label: str


WANT_MATCH_KIND = "WANT_MATCH_FOUND"
TERM_CONFIRMATION_KIND = "TERM_CONFIRMATION_NEEDED"

KIND_RULES: dict[str, KindRule] = {
    "TERM_ITEM_LISTING_TAKEN": KindRule(
        EmailCategory.RESERVATIONS, "Ktoś wziął Twoją rzecz", "Zobacz szczegóły"
    ),
    "SWAP_PROPOSED": KindRule(
        EmailCategory.RESERVATIONS, "Ktoś chce wymienić się z Tobą", "Zobacz propozycję"
    ),
    "SWAP_ACCEPTED": KindRule(
        EmailCategory.RESERVATIONS, "Twoja propozycja wymiany została przyjęta", "Zobacz wymianę"
    ),
    "SWAP_REJECTED": KindRule(
        EmailCategory.RESERVATIONS, "Twoja propozycja wymiany została odrzucona", "Zobacz szczegóły"
    ),
    "SWAP_WITHDRAWN": KindRule(
        EmailCategory.RESERVATIONS, "Propozycja wymiany została wycofana", "Zobacz rzecz"
    ),
    TERM_CONFIRMATION_KIND: KindRule(
        EmailCategory.RESERVATIONS, "Potwierdź, czy przekazanie się odbyło", "Potwierdź"
    ),
    "RESERVATION_CANCELLED": KindRule(
        EmailCategory.RESERVATIONS, "Rezerwacja została anulowana", "Zobacz szczegóły"
    ),
    WANT_MATCH_KIND: KindRule(EmailCategory.WANTS, "Mamy coś, czego szukasz", "Zobacz"),
}


class AlertRule(NamedTuple):
    subject: str
    cta_label: str


CHAT_REPORT_KIND = "CHAT_REPORTED"

# System mail to staff: TRANSACTIONAL, no category, so it cannot be
# unsubscribed from and skips the bell-mail checks.
ADMIN_ALERT_RULES: dict[str, AlertRule] = {
    CHAT_REPORT_KIND: AlertRule("Nowe zgłoszenie na czacie", "Zobacz zgłoszenia"),
}

WANTS_DEFAULT_ENABLED = True

CATEGORY_DEFAULTS: dict[EmailCategory, bool] = {
    EmailCategory.RESERVATIONS: True,
    EmailCategory.WANTS: WANTS_DEFAULT_ENABLED,
    EmailCategory.MEETINGS: True,
    EmailCategory.MESSAGES: False,
    EmailCategory.ORGANIZER_DIGESTS: False,
}

VISIBLE_CATEGORIES: tuple[EmailCategory, ...] = (EmailCategory.RESERVATIONS, EmailCategory.WANTS)

CATEGORY_LABELS: dict[EmailCategory, str] = {
    EmailCategory.RESERVATIONS: "Rezerwacje i wymiany",
    EmailCategory.WANTS: "Szukam",
}

BATCH_SIZE = 50
BACKOFF_MINUTES = (1, 5, 15, 60, 240)
MAX_ATTEMPTS = 6
STUCK_SENDING_AFTER = timedelta(minutes=10)
NOTIFICATION_TTL = timedelta(hours=24)
QUIET_HOURS_START = time(22, 0)
QUIET_HOURS_END = time(7, 0)
VERIFY_TOKEN_TTL = timedelta(hours=48)
RESET_TOKEN_TTL = timedelta(hours=1)
TOKEN_REQUEST_MIN_INTERVAL = timedelta(seconds=60)
TOKEN_REQUESTS_PER_HOUR = 5
WEBHOOK_MAX_SKEW = timedelta(minutes=5)
# Seconds, because it bounds `asyncio.wait_for` and the SMTP socket.
SEND_TIMEOUT = 10.0


def normalize_address(value: str) -> str:
    """The compared form of an address (`email_suppressions.address_normalized`),
    the Python twin of SQL `lower(btrim(...))`."""
    return value.strip().lower()


def is_quiet(local_dt: datetime) -> bool:
    """True between 22:00 and 07:00 Warsaw, when only TRANSACTIONAL mail goes."""
    moment = local_dt.time()
    return moment >= QUIET_HOURS_START or moment < QUIET_HOURS_END


def send_window_day(local_dt: datetime) -> date:
    """The Warsaw date of the send window `local_dt` falls into: from 22:00
    a non-urgent mail can go only the next morning, so it counts as the next
    day (the per-day want-match and chat-report idempotency keys)."""
    if local_dt.time() >= QUIET_HOURS_START:
        return local_dt.date() + timedelta(days=1)
    return local_dt.date()


def quiet_send_after(local_dt: datetime) -> datetime:
    """`local_dt` outside quiet hours, else the 07:00 Warsaw that ends them."""
    if not is_quiet(local_dt):
        return local_dt
    return datetime.combine(send_window_day(local_dt), QUIET_HOURS_END)


def next_send_after(now: datetime, attempts: int) -> datetime:
    """The retry time after `attempts` failed attempts (1-based)."""
    index = min(max(attempts, 1), len(BACKOFF_MINUTES)) - 1
    return now + timedelta(minutes=BACKOFF_MINUTES[index])


def category_enabled(rows: Mapping[str, bool], category: EmailCategory) -> bool:
    """`rows` maps one party's stored categories to `enabled`; a missing row
    means the category's default. An `ALL=false` row switches everything off."""
    if rows.get(EmailCategory.ALL) is False:
        return False
    return rows.get(category, CATEGORY_DEFAULTS.get(category, False))


def notification_key(notification_id: uuid.UUID) -> str:
    return f"notification:{notification_id}"


def want_match_key(want_id: uuid.UUID, day: date) -> str:
    return f"want_match:{want_id}:{day.isoformat()}"


def term_confirmation_key(source_id: uuid.UUID, party_id: uuid.UUID) -> str:
    """`source_id` is the proposal id when set, else the reservation id."""
    return f"term_confirmation:{source_id}:{party_id}"


def chat_report_key(reported_party_id: uuid.UUID, admin_party_id: uuid.UUID, day: date) -> str:
    return f"chat_report:{reported_party_id}:{admin_party_id}:{day.isoformat()}"


def auth_key(token_id: uuid.UUID) -> str:
    return f"auth:{token_id}"


def password_changed_key(token_id: uuid.UUID) -> str:
    return f"auth:{token_id}:changed"
