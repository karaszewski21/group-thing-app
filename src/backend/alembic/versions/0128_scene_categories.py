"""new scene categories

Data only: `scene_templates.category` is a plain VARCHAR(20), so the new set
(MARKET, KIDS, WORKSHOP, CULTURE, GAMES, HOME, NEIGHBOURS, SPORT, HOLIDAYS)
needs no schema change. The removed categories move to their nearest new
one: BASIC and PARTY → HOME, SCHOOL → KIDS, PUBLIC and TRIP → NEIGHBOURS.

The downgrade is unguarded and lossy: HOME → BASIC, KIDS → SCHOOL,
NEIGHBOURS → PUBLIC, and MARKET, WORKSHOP, CULTURE, GAMES → BASIC.

Revision ID: 0128
Revises: 0127
Create Date: 2026-12-17
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0128"
down_revision: str | None = "0127"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

_UPGRADE = {
    "BASIC": "HOME",
    "PARTY": "HOME",
    "SCHOOL": "KIDS",
    "PUBLIC": "NEIGHBOURS",
    "TRIP": "NEIGHBOURS",
}
_DOWNGRADE = {
    "HOME": "BASIC",
    "KIDS": "SCHOOL",
    "NEIGHBOURS": "PUBLIC",
    "MARKET": "BASIC",
    "WORKSHOP": "BASIC",
    "CULTURE": "BASIC",
    "GAMES": "BASIC",
}


def _remap(mapping: dict[str, str]) -> None:
    statement = sa.text("UPDATE scene_templates SET category = :new WHERE category = :old")
    for old, new in mapping.items():
        op.execute(statement.bindparams(old=old, new=new))


def upgrade() -> None:
    _remap(_UPGRADE)


def downgrade() -> None:
    _remap(_DOWNGRADE)
