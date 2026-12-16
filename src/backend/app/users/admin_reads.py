"""The ADMIN list of registered accounts (`GET /api/admin/users`)."""

from __future__ import annotations

import uuid

from sqlalchemy import ColumnElement, func, or_, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.pagination import PageParams

from .infrastructure.auth_acl import account_summaries
from .infrastructure.organizations_acl import owned_organizations
from .models import UserProfile
from .schemas import AdminAccountOrganization, AdminAccountPage, AdminAccountResponse


def _search_filter(q: str | None) -> ColumnElement[bool]:
    term = (q or "").strip()
    if not term:
        return true()
    return or_(
        UserProfile.display_name.icontains(term, autoescape=True),
        UserProfile.email.icontains(term, autoescape=True),
    )


async def list_accounts(db: AsyncSession, q: str | None, params: PageParams) -> AdminAccountPage:
    """Every profile backed by a login account (not lightweight family
    members), newest first, optionally matching `q` in the name or e-mail.
    Four statements whatever the page: the count, the page, the accounts'
    sign-in methods and permissions, the owned Organizations."""
    condition = UserProfile.account_user_id.is_not(None) & _search_filter(q)
    total = (await db.execute(select(func.count()).where(condition))).scalar_one()
    profiles = list(
        (
            await db.execute(
                select(UserProfile)
                .where(condition)
                .order_by(UserProfile.created_at.desc(), UserProfile.id.desc())
                .offset(params.offset)
                .limit(params.size)
            )
        ).scalars()
    )
    user_ids: list[uuid.UUID] = [p.account_user_id for p in profiles if p.account_user_id]
    summaries = await account_summaries(db, user_ids)
    organizations = await owned_organizations(db, [p.party_id for p in profiles])

    items: list[AdminAccountResponse] = []
    for profile in profiles:
        summary = summaries.get(profile.account_user_id) if profile.account_user_id else None
        organization = organizations.get(profile.party_id)
        items.append(
            AdminAccountResponse(
                party_id=profile.party_id,
                display_name=profile.display_name,
                email=profile.email,
                email_verified=profile.email_verified_at is not None,
                has_password=summary.has_password if summary else False,
                has_google=summary.has_google if summary else False,
                permissions=summary.permissions if summary else [],
                organization=(
                    AdminAccountOrganization(name=organization.name, slug=organization.slug)
                    if organization
                    else None
                ),
                created_at=profile.created_at,
            )
        )
    return AdminAccountPage(items=items, total=total, page=params.page, size=params.size)
