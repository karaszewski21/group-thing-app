"""Read-only ACL over `app_settings.message_archive_days`. An ad-hoc Core
table ref, never `app.settings`, which only `app.main` may import."""

from __future__ import annotations

from sqlalchemy import Integer, column, select, table
from sqlalchemy.ext.asyncio import AsyncSession

_app_settings = table("app_settings", column("message_archive_days", Integer))


async def read_message_archive_days(db: AsyncSession) -> int:
    """One statement; the table holds exactly one row."""
    days = await db.scalar(select(_app_settings.c.message_archive_days))
    assert days is not None
    return int(days)
