"""conversation archive and TERM_ORG

Columns and an index on existing tables, no backfill:

- `conversations.reopened_at` (nullable naive UTC), set when an archived
  conversation is reopened;
- `app_settings.message_archive_days` (NOT NULL, default 90) under
  `ck_app_settings_message_archive_days_range` (7–365);
- the partial unique index
  `uq_conversations_term_id_asker_party_id_owner_party_id` on TERM_ORG rows.
  It is built in the transaction, not CONCURRENTLY, because `conversations`
  is small.

`TERM_ORG` is a new value of the non-native `conversations.kind` VARCHAR, so
it needs no DDL.

The downgrade is unguarded and lossy. The older code cannot load the
TERM_ORG kind, so it deletes those conversations (their messages and reads
cascade, report references are set NULL), then drops the index, the CHECK
and both columns.

Revision ID: 0125
Revises: 0124
Create Date: 2026-12-11
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0125"
down_revision: str | None = "0124"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

_TERM_ORG_INDEX = "uq_conversations_term_id_asker_party_id_owner_party_id"
_RANGE_CHECK = "ck_app_settings_message_archive_days_range"


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.add_column("conversations", sa.Column("reopened_at", sa.DateTime(), nullable=True))
    op.add_column(
        "app_settings",
        sa.Column(
            "message_archive_days", sa.Integer(), nullable=False, server_default=sa.text("90")
        ),
    )
    op.create_check_constraint(
        _RANGE_CHECK, "app_settings", "message_archive_days BETWEEN 7 AND 365"
    )
    op.create_index(
        _TERM_ORG_INDEX,
        "conversations",
        ["term_id", "asker_party_id", "owner_party_id"],
        unique=True,
        postgresql_where=sa.text("kind = 'TERM_ORG'"),
    )


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("DELETE FROM conversations WHERE kind = 'TERM_ORG'")
    op.drop_index(_TERM_ORG_INDEX, table_name="conversations")
    op.drop_constraint(_RANGE_CHECK, "app_settings", type_="check")
    op.drop_column("app_settings", "message_archive_days")
    op.drop_column("conversations", "reopened_at")
