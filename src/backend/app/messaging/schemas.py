"""`app.messaging` request/response models (spec requirements 14 and 16).
Fields that do not apply to a conversation's kind are `null`."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, model_validator

from .models import ChatReportReason, ChatReportStatus, ConversationKind

ReadOnlyReason = Literal[
    "CHAT_BANNED",
    "GROUP_DELETED",
    "GROUP_PUBLIC",
    "ORGANIZER_CHANGED",
    "BLOCKED_BY_ME",
    "BLOCKED",
    "ARCHIVED",
]
InboxView = Literal["active", "archived"]


class ConversationItemRef(BaseModel):
    id: uuid.UUID
    name: str
    deleted: bool
    # The owner's Organization slug, else their party id: the item page is
    # `/<owner_slug>/product/<id>`.
    owner_slug: str


class ConversationSummary(BaseModel):
    """The fields shared by `GET /{id}` and the inbox rows. `title` is
    built by the server; `term_occurs_on` is naive Warsaw wall-clock.
    `term_id` is set for TERM and TERM_ORG; `counterpart_is_organizer` is
    true for a TERM_ORG thread's asker."""

    id: uuid.UUID
    kind: ConversationKind
    title: str
    item: ConversationItemRef | None
    counterpart_name: str | None
    group_name: str | None
    term_id: uuid.UUID | None
    term_occurs_on: datetime | None
    counterpart_is_organizer: bool
    unread_count: int
    read_only_reason: ReadOnlyReason | None


class ConversationResponse(ConversationSummary):
    """`participant_count` counts account-backed parties (GROUP, TERM and
    EVENT). `archive_after_days` is the current archive setting."""

    participant_count: int | None
    archive_after_days: int


class OpenItemConversationRequest(BaseModel):
    """The owner names the other party by one of their open reservation or
    pending swap proposal on the item, never by a party id."""

    model_config = ConfigDict(extra="forbid")

    item_id: uuid.UUID
    reservation_id: uuid.UUID | None = None
    proposal_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _one_counterpart_reference(self) -> OpenItemConversationRequest:
        if self.reservation_id is not None and self.proposal_id is not None:
            raise ValueError("Podaj tylko jedno: rezerwację albo propozycję.")
        return self


class OpenGroupConversationRequest(BaseModel):
    group_id: uuid.UUID


class OpenTermConversationRequest(BaseModel):
    term_id: uuid.UUID


class OpenTermOrgConversationRequest(BaseModel):
    """Without `party_id` the caller asks the organizer; with it the current
    organizer writes to that attendee."""

    term_id: uuid.UUID
    party_id: uuid.UUID | None = None


class OpenEventConversationRequest(BaseModel):
    event_id: uuid.UUID


class MessageResponse(BaseModel):
    """`created_at` is naive UTC; `sender_name` is the sender's display name."""

    id: uuid.UUID
    body: str
    created_at: datetime
    is_mine: bool
    sender_name: str
    sender_is_organizer: bool


class MessagePage(BaseModel):
    """Ascending by `(created_at, id)`. Without a cursor or with `before`,
    `has_more` means older messages exist; with `after`, newer ones do."""

    items: list[MessageResponse]
    has_more: bool


class LastMessage(BaseModel):
    body: str
    sender_name: str
    is_mine: bool
    sender_is_organizer: bool
    created_at: datetime


class InboxRowResponse(ConversationSummary):
    last_message: LastMessage


class InboxPage(BaseModel):
    """Newest activity first; `next_cursor` is opaque, `null` on the last
    page."""

    items: list[InboxRowResponse]
    next_cursor: str | None
    archive_after_days: int


class UnreadCountResponse(BaseModel):
    count: int


class SendMessageRequest(BaseModel):
    """The 1–1000 character rule is checked on the trimmed body in
    `application/messages.py` so it answers with Polish copy."""

    body: str


class MarkReadRequest(BaseModel):
    message_id: uuid.UUID


REPORT_COMMENT_RAW_MAX_LENGTH = 2000


class ReportRequest(BaseModel):
    """`comment` is trimmed and checked (≤ 500 characters, moderation) in
    `application/safety.py`, so it answers with Polish copy. The schema bound
    is a generous cap on the raw string, so an oversized payload fails before
    any lookup while every comment the form can send still gets the Polish
    message."""

    model_config = ConfigDict(extra="forbid")

    reason: ChatReportReason
    comment: str | None = Field(default=None, max_length=REPORT_COMMENT_RAW_MAX_LENGTH)
    also_block: StrictBool


class ChatReportCreatedResponse(BaseModel):
    id: uuid.UUID


class BlockedPartyResponse(BaseModel):
    """`created_at` is naive UTC, when the block was made."""

    party_id: uuid.UUID
    name: str
    created_at: datetime


ChatReportTab = Literal["NEW", "RESOLVED"]


class ChatReportSnapshotEntry(BaseModel):
    body: str
    created_at: datetime


class ChatReportResponse(BaseModel):
    """`reports_against_count` counts every report against the reported
    person, whatever its status; times are naive UTC; `snapshot` is the
    reported person's messages at report time, oldest first."""

    id: uuid.UUID
    reported_party_id: uuid.UUID
    reported_name: str
    reports_against_count: int
    reason: ChatReportReason
    reporter_name: str
    comment: str | None
    status: ChatReportStatus
    created_at: datetime
    resolved_at: datetime | None
    snapshot: list[ChatReportSnapshotEntry]


class ChatReportCounts(BaseModel):
    new: int
    resolved: int


class ChatReportList(BaseModel):
    items: list[ChatReportResponse]
    counts: ChatReportCounts


class ChatReportCountResponse(BaseModel):
    count: int


class ChatBanResponse(BaseModel):
    """`reason` is the reason of the report that caused the ban (`null` once
    that report is gone); `created_at` is naive UTC."""

    party_id: uuid.UUID
    name: str
    created_at: datetime
    reason: ChatReportReason | None
    reports_against_count: int
