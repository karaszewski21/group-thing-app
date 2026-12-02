"""Anti-corruption layer over `app.users`: resolves the caller of the
own-scene routes and the owner names of the admin list. It must not import
`..schemas`."""

from __future__ import annotations

import uuid
from collections.abc import Collection
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import AuthenticationRequiredException, Principal
from app.core.errors import EntityNotFoundException
from app.users.models import UserProfile
from app.users.service import get_profile_by_principal


@dataclass(frozen=True)
class CallerProfile:
    party_id: uuid.UUID


async def get_caller_profile(db: AsyncSession, principal: Principal) -> CallerProfile:
    """A token whose account has no `UserProfile` is treated as not
    authenticated (401), not as a missing resource."""
    try:
        profile = await get_profile_by_principal(db, principal)
    except EntityNotFoundException:
        raise AuthenticationRequiredException from None
    if profile.account_user_id is None:
        raise AuthenticationRequiredException
    return CallerProfile(party_id=profile.party_id)


async def display_names(db: AsyncSession, party_ids: Collection[uuid.UUID]) -> dict[uuid.UUID, str]:
    """`{party_id: display_name}` in one statement; a party without a
    profile is missing from the result."""
    if not party_ids:
        return {}
    rows = await db.execute(
        select(UserProfile.party_id, UserProfile.display_name).where(
            UserProfile.party_id.in_(set(party_ids))
        )
    )
    return dict(rows.tuples().all())
