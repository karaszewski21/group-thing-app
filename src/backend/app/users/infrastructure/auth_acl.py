"""Anti-corruption layer over `app.auth` for the admin account list: the
sign-in methods and permissions of many accounts in one statement."""

from __future__ import annotations

import uuid
from collections.abc import Collection
from dataclasses import dataclass

from sqlalchemy import exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import IdentityProvider, User, UserIdentity, user_permissions


@dataclass(frozen=True)
class AccountSummary:
    has_password: bool
    has_google: bool
    permissions: list[str]


async def account_summaries(
    db: AsyncSession, user_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, AccountSummary]:
    """One statement; an id without a `users` row is absent from the result,
    and `permissions` is sorted."""
    if not user_ids:
        return {}
    permissions = (
        select(func.array_agg(user_permissions.c.permission))
        .where(user_permissions.c.user_id == User.id)
        .scalar_subquery()
    )
    has_google = exists().where(
        UserIdentity.user_id == User.id, UserIdentity.provider == IdentityProvider.GOOGLE
    )
    rows = await db.execute(
        select(User.id, User.password_hash.is_not(None), has_google, permissions).where(
            User.id.in_(set(user_ids))
        )
    )
    return {
        user_id: AccountSummary(
            has_password=has_password, has_google=google, permissions=sorted(set(perms or ()))
        )
        for user_id, has_password, google, perms in rows.tuples()
    }
