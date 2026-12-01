"""drop group layout mode

Schema only: drops `groups.layout_mode` (CIRCLE/PITCH/TABLE, added by
0035). Scene templates (0115–0116) replace the hard-coded layouts.

Lossy downgrade: re-adds `layout_mode VARCHAR(10) NOT NULL DEFAULT
'CIRCLE'`, so every group comes back as CIRCLE whatever it was before.

Revision ID: 0117
Revises: 0116
Create Date: 2026-11-30
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0117"
down_revision: str | None = "0116"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.drop_column("groups", "layout_mode")


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.add_column(
        "groups",
        sa.Column("layout_mode", sa.String(length=10), nullable=False, server_default="CIRCLE"),
    )
