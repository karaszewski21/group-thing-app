"""Anti-corruption layer over `app.plans`: the ONLY `app.scenes` module that
imports the plans context."""

from __future__ import annotations

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.plans import service as plans_service


async def max_user_scenes(db: AsyncSession, party_id: uuid.UUID) -> int:
    """How many own scenes the caller's plan allows; 0 turns creation off.
    Read fresh with no locks (USER 2 statements, an Organization owner 3)."""
    return (await plans_service.limits_for(db, party_id)).scenes
