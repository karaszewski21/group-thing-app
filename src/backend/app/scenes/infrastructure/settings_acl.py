"""Read-only ACL over `app_settings.default_scene_template_id` and
`max_user_scenes`. An ad-hoc
Core ref, never `app.settings`, which imports `app.scenes` for its own
check (no import cycle)."""

from __future__ import annotations

import uuid

from sqlalchemy import Integer, ScalarSelect, column, select, table
from sqlalchemy.dialects import postgresql
from sqlalchemy.ext.asyncio import AsyncSession

_app_settings = table(
    "app_settings",
    column("default_scene_template_id", postgresql.UUID(as_uuid=True)),
    column("max_user_scenes", Integer()),
)


def default_template_id_subquery() -> ScalarSelect[uuid.UUID | None]:
    """`(SELECT default_scene_template_id FROM app_settings)`; the table holds
    exactly one row."""
    return select(_app_settings.c.default_scene_template_id).scalar_subquery()


async def read_default_template_id(db: AsyncSession) -> uuid.UUID | None:
    return await db.scalar(select(_app_settings.c.default_scene_template_id))


async def lock_default_template_id(db: AsyncSession) -> uuid.UUID | None:
    """Locks the settings row `FOR SHARE`, so the default cannot change
    until the caller's transaction ends. The settings row is always locked
    before a template row."""
    return await db.scalar(
        select(_app_settings.c.default_scene_template_id).with_for_update(read=True)
    )


async def read_max_user_scenes(db: AsyncSession) -> int:
    """How many own scenes one party may keep; 0 turns creation off."""
    return int(await db.scalar(select(_app_settings.c.max_user_scenes)) or 0)
