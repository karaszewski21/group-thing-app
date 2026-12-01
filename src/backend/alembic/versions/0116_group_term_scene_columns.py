"""group and term scene columns

Schema only: nullable `groups.scene_template_id` and
`terms.scene_template_id` (no backfill, so every group starts without a
scene) with the RESTRICT FKs `fk_groups_scene_template_id_scene_templates`
and `fk_terms_scene_template_id_scene_templates`. A term's template
overrides its group's; NULL inherits. No indexes: nothing filters by
template.

Plain, lossy downgrade: drops the FKs, then the columns, losing every
chosen scene.

Revision ID: 0116
Revises: 0115
Create Date: 2026-11-30
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0116"
down_revision: str | None = "0115"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

_TABLES = ("groups", "terms")


def _fk(table: str) -> str:
    return f"fk_{table}_scene_template_id_scene_templates"


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    for table in _TABLES:
        op.add_column(
            table,
            sa.Column("scene_template_id", postgresql.UUID(as_uuid=True), nullable=True),
        )
        op.create_foreign_key(
            _fk(table),
            table,
            "scene_templates",
            ["scene_template_id"],
            ["id"],
            ondelete="RESTRICT",
        )


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    for table in reversed(_TABLES):
        op.drop_constraint(_fk(table), table, type_="foreignkey")
        op.drop_column(table, "scene_template_id")
