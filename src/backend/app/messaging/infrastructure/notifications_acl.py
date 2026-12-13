"""Anti-corruption layer over `app.notifications`: the ONLY `app.messaging`
module that imports the notifications vertical. A chat report's admin bells
(and, through the batch path, their admin-alert mails) are written here
inside the report's own transaction; nothing here commits. It must not
import `..schemas`."""

from __future__ import annotations

from app.notifications.models import NotificationKind
from app.notifications.service import NotificationEntry, create_notifications

__all__ = ["NotificationEntry", "NotificationKind", "create_notifications"]
