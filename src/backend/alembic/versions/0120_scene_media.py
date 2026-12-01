"""scene media

Schema only; lossy downgrade; stop the VPS B cron before downgrading.

Scene images of a group or a term become `media` rows of the group's party:
`kind` widens from VARCHAR(10) to VARCHAR(20) for `SCENE_BACKGROUND` and
`SCENE_AVATAR`, and the nullable targets `scene_group_id` / `scene_term_id`
(RESTRICT FKs `fk_media_scene_group_id_groups` / `fk_media_scene_term_id_terms`,
partial indexes `ix_media_scene_group_id` / `ix_media_scene_term_id`) say
whose scene a row belongs to. `ck_media_scene_target`: a scene kind has
exactly one target, every other kind none. The duplicate key and the
one-unmoderated-row-per-slot index are rebuilt with both targets under
`NULLS NOT DISTINCT`, so the profile and organization slots (both targets
NULL) behave as before and each scene target is its own slot.

Lossy, unguarded downgrade: stages one `storage.objects_delete` outbox entry
per scene row (both renditions, far under the 1000-key limit) in the same
transaction, deletes those rows, restores the old keys and drops the CHECK,
the indexes, the FKs and the columns, then narrows `kind` back.

Revision ID: 0120
Revises: 0119
Create Date: 2026-12-01
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0120"
down_revision: str | None = "0119"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

_OLD_UNIQUE = "uq_media_owner_party_id_kind_content_sha256"
_NEW_UNIQUE = "uq_media_owner_party_id_kind_scene_target_content_sha256"
_PENDING_SLOT = "uq_media_one_pending_per_slot"
_SCENE_TARGET_CHECK = "ck_media_scene_target"
# (column, referred table, FK name, index name)
_TARGETS = (
    ("scene_group_id", "groups", "fk_media_scene_group_id_groups", "ix_media_scene_group_id"),
    ("scene_term_id", "terms", "fk_media_scene_term_id_terms", "ix_media_scene_term_id"),
)
_HAS_TARGET = "scene_group_id IS NOT NULL OR scene_term_id IS NOT NULL"

_STAGE_SCENE_FILES_DELETE = sa.text(
    "INSERT INTO outbox_entries "
    "(id, event_type, payload, status, attempts, created_at, updated_at) "
    "SELECT gen_random_uuid(), 'storage.objects_delete', "
    "jsonb_build_object('keys', jsonb_build_array("
    "storage_key || '/w1600.webp', storage_key || '/w400.webp')), "
    "'PENDING', 0, timezone('utc', now()), timezone('utc', now()) "
    f"FROM media WHERE {_HAS_TARGET}"
)


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.alter_column(
        "media", "kind", type_=sa.String(20), existing_type=sa.String(10), existing_nullable=False
    )
    for column, referred, fk, index in _TARGETS:
        op.add_column("media", sa.Column(column, postgresql.UUID(as_uuid=True), nullable=True))
        op.create_foreign_key(fk, "media", referred, [column], ["id"], ondelete="RESTRICT")
        op.create_index(index, "media", [column], postgresql_where=sa.text(f"{column} IS NOT NULL"))
    op.create_check_constraint(
        _SCENE_TARGET_CHECK,
        "media",
        "num_nonnulls(scene_group_id, scene_term_id) = "
        "CASE WHEN kind IN ('SCENE_BACKGROUND', 'SCENE_AVATAR') THEN 1 ELSE 0 END",
    )
    op.drop_constraint(_OLD_UNIQUE, "media", type_="unique")
    op.create_unique_constraint(
        _NEW_UNIQUE,
        "media",
        ["owner_party_id", "kind", "scene_group_id", "scene_term_id", "content_sha256"],
        postgresql_nulls_not_distinct=True,
    )
    op.drop_index(_PENDING_SLOT, table_name="media")
    op.create_index(
        _PENDING_SLOT,
        "media",
        ["owner_party_id", "kind", "scene_group_id", "scene_term_id"],
        unique=True,
        postgresql_nulls_not_distinct=True,
        postgresql_where=sa.text(
            "status IN ('PENDING', 'NEEDS_REVIEW') "
            "AND kind IN ('LOGO', 'AVATAR', 'COVER', 'SCENE_BACKGROUND', 'SCENE_AVATAR')"
        ),
    )


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute(_STAGE_SCENE_FILES_DELETE)
    op.execute(f"DELETE FROM media WHERE {_HAS_TARGET}")
    op.drop_index(_PENDING_SLOT, table_name="media")
    op.create_index(
        _PENDING_SLOT,
        "media",
        ["owner_party_id", "kind"],
        unique=True,
        postgresql_where=sa.text(
            "status IN ('PENDING', 'NEEDS_REVIEW') AND kind IN ('LOGO', 'AVATAR', 'COVER')"
        ),
    )
    op.drop_constraint(_NEW_UNIQUE, "media", type_="unique")
    op.create_unique_constraint(_OLD_UNIQUE, "media", ["owner_party_id", "kind", "content_sha256"])
    op.drop_constraint(_SCENE_TARGET_CHECK, "media", type_="check")
    for column, _, fk, index in reversed(_TARGETS):
        op.drop_index(index, table_name="media")
        op.drop_constraint(fk, "media", type_="foreignkey")
        op.drop_column("media", column)
    op.alter_column(
        "media", "kind", type_=sa.String(10), existing_type=sa.String(20), existing_nullable=False
    )
