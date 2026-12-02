"""Core refs to `groups` and `terms`: the usage counts of a scene and the
row locks a scene delete takes before the foreign keys detach them. Never
imports `app.groups`, which imports `app.scenes` through its own ACL
(no import cycle)."""

from __future__ import annotations

import uuid

from sqlalchemy import ColumnExpressionArgument, DateTime, Label, column, func, select, table
from sqlalchemy.dialects import postgresql
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.expression import TableClause

_UUID = postgresql.UUID(as_uuid=True)

_groups = table(
    "groups",
    column("id", _UUID),
    column("scene_template_id", _UUID),
    column("deleted_at", DateTime()),
)
_terms = table(
    "terms",
    column("id", _UUID),
    column("circle_group_id", _UUID),
    column("scene_template_id", _UUID),
)


def usage_columns(
    template_id: ColumnExpressionArgument[uuid.UUID],
) -> tuple[Label[int], Label[int]]:
    """Correlated counts labelled `usage_groups` and `usage_terms`: the live
    (not soft-deleted) groups using the scene, and the terms using it whose
    group is live, past terms included."""
    groups = (
        select(func.count())
        .select_from(_groups)
        .where(_groups.c.scene_template_id == template_id, _groups.c.deleted_at.is_(None))
        .scalar_subquery()
        .label("usage_groups")
    )
    terms = (
        select(func.count())
        .select_from(_terms)
        .join(_groups, _groups.c.id == _terms.c.circle_group_id)
        .where(_terms.c.scene_template_id == template_id, _groups.c.deleted_at.is_(None))
        .scalar_subquery()
        .label("usage_terms")
    )
    return groups, terms


async def _lock_referencing(db: AsyncSession, rows: TableClause, template_id: uuid.UUID) -> None:
    await db.execute(
        select(rows.c.id)
        .where(rows.c.scene_template_id == template_id)
        .order_by(rows.c.id)
        .with_for_update(key_share=True)
    )


async def lock_referencing_groups(db: AsyncSession, template_id: uuid.UUID) -> None:
    """`FOR NO KEY UPDATE` on every group using the scene (soft-deleted ones
    too, the foreign key nulls them all), in id order."""
    await _lock_referencing(db, _groups, template_id)


async def lock_referencing_terms(db: AsyncSession, template_id: uuid.UUID) -> None:
    """`FOR NO KEY UPDATE` on every term using the scene, in id order."""
    await _lock_referencing(db, _terms, template_id)
