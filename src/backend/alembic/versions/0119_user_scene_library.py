"""user scene library

Schema only, no backfill (every existing template stays a system template):

- `scene_templates.owner_party_id` (nullable; FK
  `fk_scene_templates_owner_party_id_parties` with no ON DELETE action, index
  `ix_scene_templates_owner_party_id`); NULL = a system template, otherwise
  the party's own scene;
- `scene_templates.blocked_at` (nullable naive UTC) under
  `ck_scene_templates_blocked_user_scene`, so only user scenes can be blocked;
- `fk_groups_scene_template_id_scene_templates` and
  `fk_terms_scene_template_id_scene_templates` recreated `ON DELETE SET NULL`
  under the same names (the admin default FK stays RESTRICT);
- `app_settings.max_user_scenes` (NOT NULL, default 20) under
  `ck_app_settings_max_user_scenes_range` (0–100).

The partial indexes `ix_groups_scene_template_id`/`ix_terms_scene_template_id`
behind the SET NULL scan are built CONCURRENTLY by 0120, so this revision is
fully transactional: a failure rolls all of it back and a rerun starts clean.
Recreating the two FKs validates `groups` and `terms` under their locks, so
deploy off-peak.

Guarded downgrade: refused while any user scene exists, before anything is
dropped (dropping `owner_party_id` would turn them into system templates).
Recovery: restore the pre-0119 dump, or by SQL in one transaction stage
`storage.objects_delete` outbox rows for the user scenes' renditions and
delete them (the FKs null the group and term references). Otherwise it
reverses in dependency order.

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
_OWNER_FK = "fk_scene_templates_owner_party_id_parties"
_OWNER_INDEX = "ix_scene_templates_owner_party_id"
_BLOCKED_CHECK = "ck_scene_templates_blocked_user_scene"
_LIMIT_CHECK = "ck_app_settings_max_user_scenes_range"

_RECOVERY = (
    "Restore the pre-0119 dump, or by SQL in one transaction: insert "
    "outbox_entries rows with event_type 'storage.objects_delete' and payload "
    '{"keys": [...]} (at most 1000 keys each, as '
    "0069_vinted_categories.py::_STAGE_PHOTO_FILES_DELETE) holding each user "
    "scene's background_media_key and avatar_media_key renditions "
    "(<key>/w1600.webp, <key>/w400.webp), then run "
    "DELETE FROM scene_templates WHERE owner_party_id IS NOT NULL "
    "(the FKs null the group and term references); then downgrade again."
)


def _fk(table: str) -> str:
    return f"fk_{table}_scene_template_id_scene_templates"


def _refuse_while_user_scenes() -> None:
    count = (
        op.get_bind()
        .execute(sa.text("SELECT count(*) FROM scene_templates WHERE owner_party_id IS NOT NULL"))
        .scalar_one()
    )
    if count:
        raise RuntimeError(f"Cannot downgrade 0119: {count} user scene(s) exist. {_RECOVERY}")


def _recreate_scene_fks(ondelete: str) -> None:
    for table in _TABLES:
        op.drop_constraint(_fk(table), table, type_="foreignkey")
        op.create_foreign_key(
            _fk(table),
            table,
            "scene_templates",
            ["scene_template_id"],
            ["id"],
            ondelete=ondelete,
        )


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.add_column(
        "scene_templates",
        sa.Column("owner_party_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(_OWNER_FK, "scene_templates", "parties", ["owner_party_id"], ["id"])
    op.create_index(_OWNER_INDEX, "scene_templates", ["owner_party_id"])
    op.add_column("scene_templates", sa.Column("blocked_at", sa.DateTime(), nullable=True))
    op.create_check_constraint(
        _BLOCKED_CHECK, "scene_templates", "blocked_at IS NULL OR owner_party_id IS NOT NULL"
    )
    _recreate_scene_fks("SET NULL")
    op.add_column(
        "app_settings",
        sa.Column("max_user_scenes", sa.Integer(), nullable=False, server_default=sa.text("20")),
    )
    op.create_check_constraint(_LIMIT_CHECK, "app_settings", "max_user_scenes BETWEEN 0 AND 100")


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("LOCK TABLE scene_templates IN SHARE MODE")
    _refuse_while_user_scenes()
    op.drop_constraint(_LIMIT_CHECK, "app_settings", type_="check")
    op.drop_column("app_settings", "max_user_scenes")
    _recreate_scene_fks("RESTRICT")
    op.drop_constraint(_BLOCKED_CHECK, "scene_templates", type_="check")
    op.drop_column("scene_templates", "blocked_at")
    op.drop_index(_OWNER_INDEX, table_name="scene_templates")
    op.drop_constraint(_OWNER_FK, "scene_templates", type_="foreignkey")
    op.drop_column("scene_templates", "owner_party_id")
