"""media frame

Schema only: `media.frame_x`, `frame_y` (0-100, percent) and `frame_zoom`
(100-300, percent) say which part of a COVER the page's banner shows. All
three are NULL (centered, not enlarged) or all are set.

The downgrade is unguarded and lossy: every saved frame is dropped and the
banners are centered again; the images are untouched.

Revision ID: 0129
Revises: 0128
Create Date: 2026-12-29
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0129"
down_revision: str | None = "0128"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

_COLUMNS = ("frame_x", "frame_y", "frame_zoom")


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    for column in _COLUMNS:
        op.add_column("media", sa.Column(column, sa.SmallInteger(), nullable=True))
    op.create_check_constraint(
        "ck_media_frame",
        "media",
        "num_nulls(frame_x, frame_y, frame_zoom) = 3 OR ("
        "num_nulls(frame_x, frame_y, frame_zoom) = 0 AND kind = 'COVER' "
        "AND frame_x BETWEEN 0 AND 100 AND frame_y BETWEEN 0 AND 100 "
        "AND frame_zoom BETWEEN 100 AND 300)",
    )


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.drop_constraint("ck_media_frame", "media", type_="check")
    for column in reversed(_COLUMNS):
        op.drop_column("media", column)
