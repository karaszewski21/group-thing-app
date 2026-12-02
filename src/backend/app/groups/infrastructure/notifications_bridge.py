"""Anti-corruption layer over `app.notifications`: the ONLY `app.groups`
module that imports the notifications vertical. `application/terms` and
`application/term_item_listings` build the Polish message themselves (the
groups BC owns its own copy) and stage it through this thin pass-through, so
it lands atomically with the caller's write on its trailing `db.commit()`."""

from __future__ import annotations

import uuid
from collections.abc import Collection

from sqlalchemy.ext.asyncio import AsyncSession

from app.notifications import service as notifications_service
from app.notifications.models import NotificationKind

__all__ = ["NotificationKind", "create_notification", "mark_swap_prompts_read"]


async def create_notification(
    db: AsyncSession,
    *,
    party_id: uuid.UUID,
    kind: NotificationKind,
    message: str,
    link_path: str | None = None,
    proposal_id: uuid.UUID | None = None,
) -> None:
    await notifications_service.create_notification(
        db,
        party_id=party_id,
        kind=kind,
        message=message,
        link_path=link_path,
        proposal_id=proposal_id,
    )


async def mark_swap_prompts_read(
    db: AsyncSession, *, owner_party_id: uuid.UUID, proposal_ids: Collection[uuid.UUID]
) -> None:
    """The listing owner's `SWAP_PROPOSED` bells of proposals that just left
    PROPOSED, marked read with the caller's write."""
    await notifications_service.mark_swap_prompts_read(db, owner_party_id, proposal_ids)
