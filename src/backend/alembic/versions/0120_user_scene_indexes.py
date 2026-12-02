"""user scene indexes

Adds the partial indexes `ix_groups_scene_template_id` and
`ix_terms_scene_template_id` (`WHERE scene_template_id IS NOT NULL`, declared
on `app/groups/models.py`) behind the `ON DELETE SET NULL` scan of 0119, the
scene delete's locks and the usage counts.

Built and dropped CONCURRENTLY in `autocommit_block()`, as 0053/0077, and
kept in its own revision so that a failed build leaves 0119 fully applied. An
interrupted build leaves an INVALID index behind, which `upgrade` drops
first; `CREATE INDEX CONCURRENTLY IF NOT EXISTS` then keeps a valid index
that is already there (a database that ran the first draft of 0119, which
built these indexes itself), so a rerun recovers.

Revision ID: 0120
Revises: 0119
Create Date: 2026-12-01
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0120"
down_revision: str | None = "0119"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

_TABLES = ("groups", "terms")


def _index(table: str) -> str:
    return f"ix_{table}_scene_template_id"


def _is_invalid(name: str) -> bool:
    return bool(
        op.get_bind()
        .execute(
            sa.text(
                "SELECT NOT i.indisvalid FROM pg_index i "
                "JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relname = :name"
            ),
            {"name": name},
        )
        .scalar()
    )


def upgrade() -> None:
    with op.get_context().autocommit_block():
        for table in _TABLES:
            name = _index(table)
            if _is_invalid(name):
                op.execute(f"DROP INDEX CONCURRENTLY IF EXISTS {name}")
            op.execute(
                f"CREATE INDEX CONCURRENTLY IF NOT EXISTS {name} ON {table} "
                "(scene_template_id) WHERE scene_template_id IS NOT NULL"
            )


def downgrade() -> None:
    with op.get_context().autocommit_block():
        for table in reversed(_TABLES):
            op.execute(f"DROP INDEX CONCURRENTLY IF EXISTS {_index(table)}")
