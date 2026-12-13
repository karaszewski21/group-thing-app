"""Messaging tables (migration 0061). No `relationship()`: every reference is
a plain FK id column, per `standards/backend/models.md`. The hot rows
(`conversations.last_message_at`, `conversation_reads`) are written with Core
statements; `updated_at` has no column default, so those statements set it
explicitly."""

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
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Mapped, mapped_column

from app.core.base_model import BaseEntity


class ConversationKind(enum.StrEnum):
    ITEM = "ITEM"
    GROUP = "GROUP"
    TERM = "TERM"
    EVENT = "EVENT"
    TERM_ORG = "TERM_ORG"


class ChatReportReason(enum.StrEnum):
    NATARCZYWY = "NATARCZYWY"
    BOT = "BOT"
    SPAM = "SPAM"


class ChatReportStatus(enum.StrEnum):
    NEW = "NEW"
    BANNED = "BANNED"
    DISMISSED = "DISMISSED"


def _enum_column(enum_cls: type[enum.StrEnum], length: int) -> Enum:
    return Enum(
        enum_cls,
        native_enum=False,
        length=length,
        values_callable=lambda cls: [member.value for member in cls],
    )


class Conversation(BaseEntity):
    """ITEM rows carry `item_id`, `asker_party_id` and `owner_party_id` (the
    item's owner when the thread was opened); GROUP rows carry `group_id`;
    TERM rows carry `term_id` and the Term's `group_id`; EVENT rows carry
    `event_id` and are deleted with their event (migration 0071); TERM_ORG
    rows carry `term_id`, the Term's `group_id`, `asker_party_id` and
    `owner_party_id` (the organizer when the thread was opened; migration
    0125). `reopened_at` is set when an archived conversation is reopened."""

    __tablename__ = "conversations"
    __table_args__ = (
        Index(
            "uq_conversations_group_id",
            "group_id",
            unique=True,
            postgresql_where=text("kind = 'GROUP'"),
        ),
        Index(
            "uq_conversations_term_id",
            "term_id",
            unique=True,
            postgresql_where=text("kind = 'TERM'"),
        ),
        Index(
            "uq_conversations_event_id",
            "event_id",
            unique=True,
            postgresql_where=text("kind = 'EVENT'"),
        ),
        Index(
            "uq_conversations_item_id_asker_party_id_owner_party_id",
            "item_id",
            "asker_party_id",
            "owner_party_id",
            unique=True,
            postgresql_where=text("kind = 'ITEM'"),
        ),
        Index(
            "uq_conversations_term_id_asker_party_id_owner_party_id",
            "term_id",
            "asker_party_id",
            "owner_party_id",
            unique=True,
            postgresql_where=text("kind = 'TERM_ORG'"),
        ),
        Index("ix_conversations_asker_party_id", "asker_party_id"),
        Index("ix_conversations_owner_party_id", "owner_party_id"),
        Index("ix_conversations_group_id", "group_id"),
        Index("ix_conversations_event_id", "event_id"),
    )

    kind: Mapped[ConversationKind] = mapped_column(
        _enum_column(ConversationKind, 10), nullable=False
    )
    item_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("inventory_items.id", name="fk_conversations_item_id_inventory_items"),
        nullable=True,
    )
    group_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("groups.id", name="fk_conversations_group_id_groups"),
        nullable=True,
    )
    term_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("terms.id", name="fk_conversations_term_id_terms"),
        nullable=True,
    )
    event_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("events.id", name="fk_conversations_event_id_events", ondelete="CASCADE"),
        nullable=True,
    )
    asker_party_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("parties.id", name="fk_conversations_asker_party_id_parties"),
        nullable=True,
    )
    owner_party_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("parties.id", name="fk_conversations_owner_party_id_parties"),
        nullable=True,
    )
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)
    reopened_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)


class Message(BaseEntity):
    __tablename__ = "messages"
    __table_args__ = (
        Index("ix_messages_conversation_id_created_at_id", "conversation_id", "created_at", "id"),
    )

    conversation_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey(
            "conversations.id",
            name="fk_messages_conversation_id_conversations",
            ondelete="CASCADE",
        ),
        nullable=False,
    )
    sender_party_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("parties.id", name="fk_messages_sender_party_id_parties"),
        nullable=False,
    )
    body: Mapped[str] = mapped_column(String(1000), nullable=False)


class ConversationRead(BaseEntity):
    __tablename__ = "conversation_reads"
    __table_args__ = (
        Index(
            "uq_conversation_reads_conversation_id_party_id",
            "conversation_id",
            "party_id",
            unique=True,
        ),
    )

    conversation_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey(
            "conversations.id",
            name="fk_conversation_reads_conversation_id_conversations",
            ondelete="CASCADE",
        ),
        nullable=False,
    )
    party_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("parties.id", name="fk_conversation_reads_party_id_parties"),
        nullable=False,
    )
    last_read_at: Mapped[datetime] = mapped_column(DateTime(), nullable=False)


def _party_fk(table: str, column: str) -> ForeignKey:
    return ForeignKey("parties.id", name=f"fk_{table}_{column}_parties")


class PartyBlock(BaseEntity):
    """A one-directional personal chat block (migration 0124)."""

    __tablename__ = "party_blocks"
    __table_args__ = (
        UniqueConstraint(
            "blocker_party_id",
            "blocked_party_id",
            name="uq_party_blocks_blocker_party_id_blocked_party_id",
        ),
        CheckConstraint("blocker_party_id <> blocked_party_id", name="ck_party_blocks_not_self"),
        Index("ix_party_blocks_blocked_party_id", "blocked_party_id"),
    )

    blocker_party_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        _party_fk("party_blocks", "blocker_party_id"),
        nullable=False,
    )
    blocked_party_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        _party_fk("party_blocks", "blocked_party_id"),
        nullable=False,
    )


class ChatReport(BaseEntity):
    """A report about a person to the admins (migration 0124). `snapshot`
    holds the reported person's messages at report time; `resolved_at` and
    `resolved_by_party_id` are set when the status leaves NEW."""

    __tablename__ = "chat_reports"
    __table_args__ = (
        CheckConstraint("reason IN ('NATARCZYWY', 'BOT', 'SPAM')", name="ck_chat_reports_reason"),
        CheckConstraint("status IN ('NEW', 'BANNED', 'DISMISSED')", name="ck_chat_reports_status"),
        CheckConstraint(
            "(status = 'NEW') = (resolved_at IS NULL)", name="ck_chat_reports_resolved"
        ),
        CheckConstraint("reporter_party_id <> reported_party_id", name="ck_chat_reports_not_self"),
        Index("ix_chat_reports_status_created_at", "status", "created_at"),
        Index(
            "ix_chat_reports_reporter_party_id_reported_party_id_created_at",
            "reporter_party_id",
            "reported_party_id",
            "created_at",
        ),
        Index("ix_chat_reports_reported_party_id", "reported_party_id"),
    )

    reporter_party_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        _party_fk("chat_reports", "reporter_party_id"),
        nullable=False,
    )
    reported_party_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        _party_fk("chat_reports", "reported_party_id"),
        nullable=False,
    )
    conversation_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey(
            "conversations.id",
            name="fk_chat_reports_conversation_id_conversations",
            ondelete="SET NULL",
        ),
        nullable=True,
    )
    reason: Mapped[ChatReportReason] = mapped_column(
        _enum_column(ChatReportReason, 20), nullable=False
    )
    comment: Mapped[str | None] = mapped_column(String(500), nullable=True)
    snapshot: Mapped[list[dict[str, Any]]] = mapped_column(postgresql.JSONB, nullable=False)
    status: Mapped[ChatReportStatus] = mapped_column(
        _enum_column(ChatReportStatus, 10),
        nullable=False,
        default=ChatReportStatus.NEW,
        server_default=text("'NEW'"),
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)
    resolved_by_party_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        _party_fk("chat_reports", "resolved_by_party_id"),
        nullable=True,
    )


class ChatBan(BaseEntity):
    """An admin chat ban, at most one per party (migration 0124)."""

    __tablename__ = "chat_bans"
    __table_args__ = (UniqueConstraint("party_id", name="uq_chat_bans_party_id"),)

    party_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        _party_fk("chat_bans", "party_id"),
        nullable=False,
    )
    report_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey(
            "chat_reports.id", name="fk_chat_bans_report_id_chat_reports", ondelete="SET NULL"
        ),
        nullable=True,
    )
    created_by_party_id: Mapped[uuid.UUID] = mapped_column(
        postgresql.UUID(as_uuid=True),
        _party_fk("chat_bans", "created_by_party_id"),
        nullable=False,
    )
