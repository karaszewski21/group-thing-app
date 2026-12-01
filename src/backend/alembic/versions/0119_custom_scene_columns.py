"""custom scene columns

Schema only: the organizer's scene customization on `groups` and `terms`,
four nullable columns each with no backfill. `custom_layout` is the JSONB
stage (NULL = the template's layout), `custom_background_fit` the JSONB crop
`{zoom, x, y}` of the own background (NULL = `{1, 0, 0}`),
`custom_background_dim` the 0-60 dim (NULL is read as 30, CHECKs
`ck_groups_custom_background_dim_range` / `ck_terms_custom_background_dim_range`)
and `scene_updated_at` the editor's naive-UTC conflict token (NULL = never
written).

Plain, lossy downgrade: drops the CHECKs, then the columns, losing every
customization.

Revision ID: 0119
Revises: 0118
Create Date: 2026-12-01
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0119"
down_revision: str | None = "0118"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

_TABLES = ("groups", "terms")
_COLUMNS = ("custom_layout", "custom_background_fit", "custom_background_dim", "scene_updated_at")


def _check(table: str) -> str:
    return f"ck_{table}_custom_background_dim_range"


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    for table in _TABLES:
        op.add_column(table, sa.Column("custom_layout", postgresql.JSONB(), nullable=True))
        op.add_column(table, sa.Column("custom_background_fit", postgresql.JSONB(), nullable=True))
        op.add_column(table, sa.Column("custom_background_dim", sa.SmallInteger(), nullable=True))
        op.add_column(table, sa.Column("scene_updated_at", sa.DateTime(), nullable=True))
        op.create_check_constraint(
            _check(table),
            table,
            "custom_background_dim IS NULL OR custom_background_dim BETWEEN 0 AND 60",
        )


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    for table in reversed(_TABLES):
        op.drop_constraint(_check(table), table, type_="check")
        for column in reversed(_COLUMNS):
            op.drop_column(table, column)
