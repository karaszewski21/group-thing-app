"""Anti-corruption layer over `app.scenes`: the ONLY `app.settings` module
that imports the scenes context, and only its `queries`. `app.scenes` never
imports `app.settings` (it reads the default through its own Core ref)."""

from __future__ import annotations

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.scenes import queries
from app.storage.service import ObjectStorage


async def lock_published(db: AsyncSession, template_id: uuid.UUID) -> bool:
    """Locks the template `FOR SHARE` (after the settings row) and tells
    whether it exists and is published."""
    return await queries.lock_published(db, template_id)


def rendition_keys(prefix: str) -> list[str]:
    """The large and thumb keys under an upload prefix, in that order."""
    return queries.rendition_keys(prefix)


def rendition_urls(storage: ObjectStorage, prefix: str) -> tuple[str, str]:
    """The public `(url, thumb_url)` of an upload prefix."""
    rendition = queries.renditions(storage, prefix)
    return rendition.url, rendition.thumb_url
