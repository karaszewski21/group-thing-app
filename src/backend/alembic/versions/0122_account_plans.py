"""account plans

The seeded `plans` table: one row per account plan (`USER`,
`ORGANIZATION_BASIC`) with its limits `max_active_groups` (0–100),
`max_featured_items` (0–20) and `max_user_scenes` (0–100) under
`ck_plans_*_range`, one row per code (`uq_plans_code`). The plan's limits
replace the global `app_settings.max_featured_items` (0113) and
`max_user_scenes` (0119), so both columns and their CHECKs are dropped.

Schema and seed in one revision, a recorded exception to the
separate-schema-and-data rule following 0113: the limits are read with
`scalar_one()` and every capped write (group, featured item, own scene)
needs both rows, so a head with the table but no rows would make those
writes fail. The rows are seeded with explicit `id`, `created_at` and
`updated_at` (BaseEntity has no server default for the timestamps):
USER 3/3/3, ORGANIZATION_BASIC 10/5/10.

Plain, lossy downgrade: re-adds both `app_settings` columns at their
original defaults (3 and 20) with their CHECKs and drops `plans`; the
per-plan values are lost.

Revision ID: 0122
Revises: 0121
Create Date: 2026-12-08
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0122"
down_revision: str | None = "0121"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

_NOW_UTC = "(now() AT TIME ZONE 'UTC')"
_FEATURED_CHECK = "ck_app_settings_max_featured_items_range"
_SCENES_CHECK = "ck_app_settings_max_user_scenes_range"


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.create_table(
        "plans",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("code", sa.String(30), nullable=False),
        sa.Column("max_active_groups", sa.Integer(), nullable=False),
        sa.Column("max_featured_items", sa.Integer(), nullable=False),
        sa.Column("max_user_scenes", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_plans"),
        sa.UniqueConstraint("code", name="uq_plans_code"),
        sa.CheckConstraint(
            "max_active_groups BETWEEN 0 AND 100", name="ck_plans_max_active_groups_range"
        ),
        sa.CheckConstraint(
            "max_featured_items BETWEEN 0 AND 20", name="ck_plans_max_featured_items_range"
        ),
        sa.CheckConstraint(
            "max_user_scenes BETWEEN 0 AND 100", name="ck_plans_max_user_scenes_range"
        ),
    )
    op.execute(
        "INSERT INTO plans (id, code, max_active_groups, max_featured_items, "
        "max_user_scenes, created_at, updated_at) VALUES "
        f"(gen_random_uuid(), 'USER', 3, 3, 3, {_NOW_UTC}, {_NOW_UTC}), "
        f"(gen_random_uuid(), 'ORGANIZATION_BASIC', 10, 5, 10, {_NOW_UTC}, {_NOW_UTC})"
    )

    op.drop_constraint(_FEATURED_CHECK, "app_settings", type_="check")
    op.drop_constraint(_SCENES_CHECK, "app_settings", type_="check")
    op.drop_column("app_settings", "max_featured_items")
    op.drop_column("app_settings", "max_user_scenes")


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.add_column(
        "app_settings",
        sa.Column("max_featured_items", sa.Integer(), nullable=False, server_default=sa.text("3")),
    )
    op.alter_column("app_settings", "max_featured_items", server_default=None)
    op.create_check_constraint(
        _FEATURED_CHECK, "app_settings", "max_featured_items BETWEEN 0 AND 20"
    )
    op.add_column(
        "app_settings",
        sa.Column("max_user_scenes", sa.Integer(), nullable=False, server_default=sa.text("20")),
    )
    op.create_check_constraint(_SCENES_CHECK, "app_settings", "max_user_scenes BETWEEN 0 AND 100")
    op.drop_table("plans")
