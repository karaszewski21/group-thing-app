"""scene templates

Schema only: the `scene_templates` table of admin-authored scenes. `layout`
is the JSONB stage (160 × 200 points, the organizer point, the seats and
the rest point), `background_fit` the JSONB crop `{zoom, x, y}` (NULL = no
crop), `background_media_key` and `avatar_media_key` storage prefixes with
`w1600.webp` and `w400.webp` under them. `dark`, `is_published` and
`sort_order` default to false, false and 0. Nothing references the table
yet; 0116 and 0118 add the RESTRICT FKs.

Lossy downgrade: stages one `storage.objects_delete` outbox entry per stored
prefix (both renditions, so far under the 1000-key limit) in the same
transaction, then drops the table and every template.

Revision ID: 0115
Revises: 0114
Create Date: 2026-11-30
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0115"
down_revision: str | None = "0114"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

_STAGE_MEDIA_DELETE = sa.text(
    "INSERT INTO outbox_entries "
    "(id, event_type, payload, status, attempts, created_at, updated_at) "
    "SELECT gen_random_uuid(), 'storage.objects_delete', "
    "jsonb_build_object('keys', jsonb_build_array("
    "m.prefix || '/w1600.webp', m.prefix || '/w400.webp')), "
    "'PENDING', 0, timezone('utc', now()), timezone('utc', now()) "
    "FROM (SELECT background_media_key AS prefix FROM scene_templates "
    "WHERE background_media_key IS NOT NULL "
    "UNION ALL SELECT avatar_media_key FROM scene_templates "
    "WHERE avatar_media_key IS NOT NULL) m"
)


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.create_table(
        "scene_templates",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("category", sa.String(length=20), nullable=False),
        sa.Column("organizer_role", sa.String(length=40), nullable=True),
        sa.Column("layout", postgresql.JSONB(), nullable=False),
        sa.Column("background_media_key", sa.String(length=200), nullable=True),
        sa.Column("background_fit", postgresql.JSONB(), nullable=True),
        sa.Column("avatar_media_key", sa.String(length=200), nullable=True),
        sa.Column("dark", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("is_published", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("sort_order", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_scene_templates"),
    )


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute(_STAGE_MEDIA_DELETE)
    op.drop_table("scene_templates")
