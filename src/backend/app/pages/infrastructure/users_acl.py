"""Anti-corruption layer over `app.users`: the ONLY `app.pages` module that
imports the users vertical. It loads a party's `UserProfile` (name, bio,
appearance), resolves the effective profile page layout and the caller's
party (one statement, a 404 without a profile). It must not import
`..schemas`."""

from __future__ import annotations

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import Principal
from app.core.errors import EntityNotFoundException
from app.users.models import UserProfile
from app.users.profile_layouts import resolve_profile_page_layout
from app.users.service import find_party_id_by_principal, get_profile_by_party

__all__ = [
    "UserProfile",
    "get_caller_party_id",
    "get_profile_by_party",
    "resolve_profile_page_layout",
]


async def get_caller_party_id(db: AsyncSession, principal: Principal) -> uuid.UUID:
    """`find_party_id_by_principal` in its single statement; no profile is
    the 404 `get_profile_by_principal` gives."""
    party_id = await find_party_id_by_principal(db, principal)
    if party_id is None:
        raise EntityNotFoundException("UserProfile", principal.username)
    return party_id
