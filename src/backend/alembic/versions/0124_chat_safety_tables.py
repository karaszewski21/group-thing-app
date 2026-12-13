"""chat safety tables

Schema only, three new tables, no existing table touched:

- `party_blocks`: one-directional personal chat blocks, one row per
  (blocker, blocked) pair, never self;
- `chat_reports`: a report about a person with a JSONB snapshot of their
  messages; `conversation_id` is SET NULL when the thread is deleted, and
  `resolved_at` is set exactly when the status leaves NEW;
- `chat_bans`: an admin chat ban, at most one per party; `report_id` is SET
  NULL when the report is deleted.

The FKs to `parties` have no ON DELETE action, so account deletion, when it
is built, must handle them. The FKs take `SHARE ROW EXCLUSIVE` locks on
`parties` and `conversations`, hence the lock timeout.

The downgrade is unguarded and lossy. The older code cannot load the
`CHAT_REPORTED` notification kind or the `admin_alert` mail template
(`Enum(native_enum=False)` raises `LookupError`), so it deletes every such
bell and every `admin_alert` mail row whatever its status, then drops the
tables in reverse dependency order.

Revision ID: 0124
Revises: 0123
Create Date: 2026-12-11
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0124"
down_revision: str | None = "0123"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None


def _id() -> sa.Column[Any]:
    return sa.Column(
        "id",
        postgresql.UUID(as_uuid=True),
        server_default=sa.text("gen_random_uuid()"),
        nullable=False,
    )


def _timestamps() -> list[sa.Column[Any]]:
    return [
        sa.Column("created_at", sa.TIMESTAMP(), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(), nullable=False),
    ]


def _party_id(name: str, *, nullable: bool = False) -> sa.Column[Any]:
    return sa.Column(name, postgresql.UUID(as_uuid=True), nullable=nullable)


def _party_fk(table: str, column: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint([column], ["parties.id"], name=f"fk_{table}_{column}_parties")


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.create_table(
        "party_blocks",
        _id(),
        _party_id("blocker_party_id"),
        _party_id("blocked_party_id"),
        *_timestamps(),
        sa.PrimaryKeyConstraint("id", name="pk_party_blocks"),
        _party_fk("party_blocks", "blocker_party_id"),
        _party_fk("party_blocks", "blocked_party_id"),
        sa.UniqueConstraint(
            "blocker_party_id",
            "blocked_party_id",
            name="uq_party_blocks_blocker_party_id_blocked_party_id",
        ),
        sa.CheckConstraint("blocker_party_id <> blocked_party_id", name="ck_party_blocks_not_self"),
    )
    op.create_index("ix_party_blocks_blocked_party_id", "party_blocks", ["blocked_party_id"])

    op.create_table(
        "chat_reports",
        _id(),
        _party_id("reporter_party_id"),
        _party_id("reported_party_id"),
        sa.Column("conversation_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("reason", sa.String(20), nullable=False),
        sa.Column("comment", sa.String(500), nullable=True),
        sa.Column("snapshot", postgresql.JSONB(), nullable=False),
        sa.Column("status", sa.String(10), nullable=False, server_default=sa.text("'NEW'")),
        sa.Column("resolved_at", sa.TIMESTAMP(), nullable=True),
        _party_id("resolved_by_party_id", nullable=True),
        *_timestamps(),
        sa.PrimaryKeyConstraint("id", name="pk_chat_reports"),
        _party_fk("chat_reports", "reporter_party_id"),
        _party_fk("chat_reports", "reported_party_id"),
        _party_fk("chat_reports", "resolved_by_party_id"),
        sa.ForeignKeyConstraint(
            ["conversation_id"],
            ["conversations.id"],
            name="fk_chat_reports_conversation_id_conversations",
            ondelete="SET NULL",
        ),
        sa.CheckConstraint(
            "reason IN ('NATARCZYWY', 'BOT', 'SPAM')", name="ck_chat_reports_reason"
        ),
        sa.CheckConstraint(
            "status IN ('NEW', 'BANNED', 'DISMISSED')", name="ck_chat_reports_status"
        ),
        sa.CheckConstraint(
            "(status = 'NEW') = (resolved_at IS NULL)", name="ck_chat_reports_resolved"
        ),
        sa.CheckConstraint(
            "reporter_party_id <> reported_party_id", name="ck_chat_reports_not_self"
        ),
    )
    op.create_index("ix_chat_reports_status_created_at", "chat_reports", ["status", "created_at"])
    op.create_index(
        "ix_chat_reports_reporter_party_id_reported_party_id_created_at",
        "chat_reports",
        ["reporter_party_id", "reported_party_id", "created_at"],
    )
    op.create_index("ix_chat_reports_reported_party_id", "chat_reports", ["reported_party_id"])

    op.create_table(
        "chat_bans",
        _id(),
        _party_id("party_id"),
        sa.Column("report_id", postgresql.UUID(as_uuid=True), nullable=True),
        _party_id("created_by_party_id"),
        *_timestamps(),
        sa.PrimaryKeyConstraint("id", name="pk_chat_bans"),
        _party_fk("chat_bans", "party_id"),
        _party_fk("chat_bans", "created_by_party_id"),
        sa.ForeignKeyConstraint(
            ["report_id"],
            ["chat_reports.id"],
            name="fk_chat_bans_report_id_chat_reports",
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint("party_id", name="uq_chat_bans_party_id"),
    )


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("DELETE FROM notifications WHERE kind = 'CHAT_REPORTED'")
    op.execute("DELETE FROM email_messages WHERE template = 'admin_alert'")
    op.drop_table("chat_bans")
    op.drop_index("ix_chat_reports_reported_party_id", table_name="chat_reports")
    op.drop_index(
        "ix_chat_reports_reporter_party_id_reported_party_id_created_at",
        table_name="chat_reports",
    )
    op.drop_index("ix_chat_reports_status_created_at", table_name="chat_reports")
    op.drop_table("chat_reports")
    op.drop_index("ix_party_blocks_blocked_party_id", table_name="party_blocks")
    op.drop_table("party_blocks")
