"""The caller's account reads: their plan with its usage
(`GET /api/plans/me`) and the private stats of an Organization's past
meetings, for its owner (`GET /api/organizations/mine/stats`) or an admin
(`GET /api/admin/organizations/{slug}/stats`). Each is a fixed number of
statements: the plan USER 6 / ORGANIZATION_BASIC 7, the owner stats 6, the
admin stats 5, each stats read including its `SET LOCAL statement_timeout`
(`STATS_STATEMENT_TIMEOUT`, a cancelled statement answering 503). The plan
comes through `plans_acl`, the usage counts and the stats SQL through
`groups_acl` and `scenes_acl`, the caller and the Organization through
`users_acl` and `organizations_acl`."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import cast

from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import Principal
from app.core.errors import EntityNotFoundException, ServiceUnavailableException

from ..infrastructure import groups_acl, organizations_acl, plans_acl, scenes_acl, users_acl
from ..schemas import (
    MyPlanResponse,
    OrganizationOwnerStatsResponse,
    PlanQuotaResponse,
    PlanUpgradeResponse,
    StatPairResponse,
)

_UPGRADE_PLAN = plans_acl.PlanCode.ORGANIZATION_BASIC
# Per stats transaction only (`SET LOCAL`), never the engine default.
STATS_STATEMENT_TIMEOUT = "5s"
QUERY_CANCELED = "57014"
STATS_TIMED_OUT_MESSAGE = "Liczenie statystyk trwa zbyt długo. Spróbuj ponownie za chwilę."


def _quota(plan: plans_acl.Plan) -> PlanQuotaResponse:
    return PlanQuotaResponse(
        groups=plan.max_active_groups,
        featured=plan.max_featured_items,
        scenes=plan.max_user_scenes,
    )


async def my_plan(db: AsyncSession, principal: Principal) -> MyPlanResponse:
    """The caller's derived plan, both plan rows read at once for the
    upgrade offer, and the usage by the cap predicates (live led groups,
    featured marks incl. PRIVATE, own scenes incl. blocked)."""
    party_id = await users_acl.get_caller_party_id(db, principal)
    code = await plans_acl.plan_code_for(db, party_id)
    plans = {plan.code: plan for plan in await plans_acl.load_plans(db)}
    usage = PlanQuotaResponse(
        groups=await groups_acl.count_active_led_groups(db, party_id),
        featured=await groups_acl.count_featured_preferences(db, party_id),
        scenes=await scenes_acl.count_own_scenes(db, party_id),
    )
    upgrade = (
        None
        if code == _UPGRADE_PLAN
        else PlanUpgradeResponse(
            plan=_UPGRADE_PLAN,
            name=plans_acl.PLAN_NAMES[_UPGRADE_PLAN],
            limits=_quota(plans[_UPGRADE_PLAN]),
        )
    )
    return MyPlanResponse(
        plan=code,
        name=plans_acl.PLAN_NAMES[code],
        limits=_quota(plans[code]),
        usage=usage,
        upgrade=upgrade,
    )


def _pair(pair: groups_acl.StatPair) -> StatPairResponse:
    return StatPairResponse(all_time=pair.all_time, last_30_days=pair.last_30_days)


def _stats_response(stats: groups_acl.OrganizerStats) -> OrganizationOwnerStatsResponse:
    return OrganizationOwnerStatsResponse(
        has_past_meetings=stats.has_past_meetings,
        attendees=_pair(stats.attendees),
        returning=_pair(stats.returning),
        items_given=_pair(stats.items_given),
        items_swapped=_pair(stats.items_swapped),
    )


@asynccontextmanager
async def _stats_time_limit(db: AsyncSession) -> AsyncIterator[None]:
    """Bounds every statement of the stats read by `STATS_STATEMENT_TIMEOUT`
    for the rest of the transaction; a cancelled one is a 503, any other
    database error propagates unchanged."""
    await db.execute(text(f"SET LOCAL statement_timeout = '{STATS_STATEMENT_TIMEOUT}'"))
    try:
        yield
    except DBAPIError as exc:
        if getattr(exc.orig, "sqlstate", None) == QUERY_CANCELED:
            raise ServiceUnavailableException(STATS_TIMED_OUT_MESSAGE) from exc
        raise


async def _owner_stats(
    db: AsyncSession, owner_party_id: uuid.UUID | None
) -> OrganizationOwnerStatsResponse:
    if owner_party_id is None:
        return _stats_response(groups_acl.EMPTY_ORGANIZER_STATS)
    return _stats_response(await groups_acl.organizer_stats(db, owner_party_id))


async def my_organization_stats(
    db: AsyncSession, principal: Principal
) -> OrganizationOwnerStatsResponse:
    """The caller's own Organization: 404 without one, so there is no 403
    path and nobody reads another Organization's numbers here."""
    async with _stats_time_limit(db):
        party_id = await users_acl.get_caller_party_id(db, principal)
        if await organizations_acl.get_own_organization(db, party_id) is None:
            raise EntityNotFoundException("Organization", "mine")
        return await _owner_stats(db, party_id)


async def organization_stats_for_admin(
    db: AsyncSession, slug: str
) -> OrganizationOwnerStatsResponse:
    """Any Organization by its slug, 404 when unknown; one without an active
    owner has no meetings, so all zeros."""
    async with _stats_time_limit(db):
        organization = await organizations_acl.get_organization_by_slug(db, slug)
        if organization is None:
            raise EntityNotFoundException("Organization", slug)
        owner_party_id = await organizations_acl.get_owner_party_id(
            db, cast(uuid.UUID, organization.id)
        )
        return await _owner_stats(db, owner_party_id)
