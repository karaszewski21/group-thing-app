"""hand-over stats indexes

Adds the partial indexes `ix_reservations_term_id` (`WHERE term_id IS NOT
NULL`) and `ix_inventory_entries_reservation_id` (`WHERE reservation_id IS
NOT NULL`), declared on `app/inventory/models.py`, behind the organizer
stats' hand-over count (`app/inventory/application/hand_over_stats.py`):
the reservations of the owner's past terms and the ledger entries of the
recent movements.

Built and dropped CONCURRENTLY in `autocommit_block()`, as 0120, and kept in
its own revision so that a failed build leaves 0122 fully applied. An
interrupted build leaves an INVALID index behind, which `upgrade` drops
first; `CREATE INDEX CONCURRENTLY IF NOT EXISTS` then keeps a valid index
that is already there, so a rerun recovers.

Revision ID: 0123
Revises: 0122
Create Date: 2026-12-08
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0123"
down_revision: str | None = "0122"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

# (index, table, column)
_INDEXES = (
    ("ix_reservations_term_id", "reservations", "term_id"),
    ("ix_inventory_entries_reservation_id", "inventory_entries", "reservation_id"),
)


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
        for name, table, column in _INDEXES:
            if _is_invalid(name):
                op.execute(f"DROP INDEX CONCURRENTLY IF EXISTS {name}")
            op.execute(
                f"CREATE INDEX CONCURRENTLY IF NOT EXISTS {name} ON {table} "
                f"({column}) WHERE {column} IS NOT NULL"
            )


def downgrade() -> None:
    with op.get_context().autocommit_block():
        for name, _table, _column in reversed(_INDEXES):
            op.execute(f"DROP INDEX CONCURRENTLY IF EXISTS {name}")
