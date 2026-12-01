"""app settings scene columns

Schema only: nullable `app_settings.default_scene_template_id` (the scene
of groups and terms without one; RESTRICT FK
`fk_app_settings_default_scene_template_id_scene_templates`) and
`meeting_avatar_key` String(200) (the storage prefix of the system meeting
avatar, with `w1600.webp` and `w400.webp` under it). No backfill: no
default scene and no avatar.

Lossy downgrade: stages a `storage.objects_delete` outbox entry for the
meeting avatar's two renditions in the same transaction, then drops the FK
and both columns.

Revision ID: 0118
Revises: 0117
Create Date: 2026-11-30
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0118"
down_revision: str | None = "0117"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

_FK = "fk_app_settings_default_scene_template_id_scene_templates"

_STAGE_AVATAR_DELETE = sa.text(
    "INSERT INTO outbox_entries "
    "(id, event_type, payload, status, attempts, created_at, updated_at) "
    "SELECT gen_random_uuid(), 'storage.objects_delete', "
    "jsonb_build_object('keys', jsonb_build_array("
    "meeting_avatar_key || '/w1600.webp', meeting_avatar_key || '/w400.webp')), "
    "'PENDING', 0, timezone('utc', now()), timezone('utc', now()) "
    "FROM app_settings WHERE meeting_avatar_key IS NOT NULL"
)


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.add_column(
        "app_settings",
        sa.Column("default_scene_template_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.add_column(
        "app_settings", sa.Column("meeting_avatar_key", sa.String(length=200), nullable=True)
    )
    op.create_foreign_key(
        _FK,
        "app_settings",
        "scene_templates",
        ["default_scene_template_id"],
        ["id"],
        ondelete="RESTRICT",
    )


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute(_STAGE_AVATAR_DELETE)
    op.drop_constraint(_FK, "app_settings", type_="foreignkey")
    op.drop_column("app_settings", "meeting_avatar_key")
    op.drop_column("app_settings", "default_scene_template_id")
