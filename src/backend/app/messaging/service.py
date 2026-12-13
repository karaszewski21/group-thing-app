"""`app.messaging` use cases: a flat re-export facade over `application/`
for `app.messaging.router` and `app.messaging.admin_router`."""

from __future__ import annotations

from app.messaging.application.admin_moderation import (
    ban_from_report,
    count_new_reports,
    dismiss_report,
    list_bans,
    list_reports,
    unban,
)
from app.messaging.application.conversations import (
    get_conversation,
    open_event_conversation,
    open_group_conversation,
    open_item_conversation,
    open_term_conversation,
    open_term_org_conversation,
    reopen_conversation,
)
from app.messaging.application.inbox import count_unread, list_inbox
from app.messaging.application.messages import list_messages, send_message
from app.messaging.application.read_markers import mark_read
from app.messaging.application.safety import (
    block_conversation,
    list_blocks,
    report_conversation,
    unblock_conversation,
    unblock_party,
)

__all__ = [
    "ban_from_report",
    "block_conversation",
    "count_new_reports",
    "count_unread",
    "dismiss_report",
    "get_conversation",
    "list_bans",
    "list_blocks",
    "list_inbox",
    "list_messages",
    "list_reports",
    "mark_read",
    "open_event_conversation",
    "open_group_conversation",
    "open_item_conversation",
    "open_term_conversation",
    "open_term_org_conversation",
    "reopen_conversation",
    "report_conversation",
    "send_message",
    "unban",
    "unblock_conversation",
    "unblock_party",
]
