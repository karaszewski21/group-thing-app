"""Anti-corruption layer over the party row lock of `app.media`."""

from __future__ import annotations

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.media import lock_owner


async def lock_party(db: AsyncSession, party_id: uuid.UUID) -> None:
    """`FOR NO KEY UPDATE` on the party row: the per-owner scene cap mutex,
    which does not block inserts whose foreign key references the party."""
    await lock_owner(db, party_id)
