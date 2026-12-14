"""The caller's account reads: their plan with its usage
(`GET /api/plans/me`) and the private stats of an Organization's past
meetings, for its owner (`GET /api/organizations/mine/stats`) or an admin
(`GET /api/admin/organizations/{slug}/stats`). Each is a fixed number of
statements: the plan USER 6 / ORGANIZATION_BASIC 7, the owner stats 7, the
admin stats 6 (one less each while analytics is off), each stats read
including its `SET LOCAL statement_timeout` (`app.core.stats_timeout`, a
cancelled statement answering 503). The plan comes through `plans_acl`, the
usage counts and the stats SQL through `groups_acl` and `scenes_acl`, the
page traffic through `analytics_acl`, the caller and the Organization through
`users_acl` and `organizations_acl`."""

from __future__ import annotations

import uuid
from typing import cast

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import Principal
from app.core.errors import EntityNotFoundException
from app.core.stats_timeout import stats_time_limit

from ..infrastructure import (
    analytics_acl,
    groups_acl,
    organizations_acl,
    plans_acl,
    scenes_acl,
    users_acl,
)
from ..schemas import (
    MyPlanResponse,
    OrganizationOwnerStatsResponse,
    PlanQuotaResponse,
    PlanUpgradeResponse,
    StatPairResponse,
)

_UPGRADE_PLAN = plans_acl.PlanCode.ORGANIZATION_BASIC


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


async def _owner_stats(
    db: AsyncSession, organization_id: uuid.UUID, owner_party_id: uuid.UUID | None
) -> OrganizationOwnerStatsResponse:
    stats = (
        groups_acl.EMPTY_ORGANIZER_STATS
        if owner_party_id is None
        else await groups_acl.organizer_stats(db, owner_party_id)
    )
    return OrganizationOwnerStatsResponse(
        has_past_meetings=stats.has_past_meetings,
        attendees=_pair(stats.attendees),
        returning=_pair(stats.returning),
        items_given=_pair(stats.items_given),
        items_swapped=_pair(stats.items_swapped),
        traffic=await analytics_acl.organization_traffic(db, organization_id),
    )


async def my_organization_stats(
    db: AsyncSession, principal: Principal
) -> OrganizationOwnerStatsResponse:
    """The caller's own Organization: 404 without one, so there is no 403
    path and nobody reads another Organization's numbers here."""
    async with stats_time_limit(db):
        party_id = await users_acl.get_caller_party_id(db, principal)
        organization = await organizations_acl.get_own_organization(db, party_id)
        if organization is None:
            raise EntityNotFoundException("Organization", "mine")
        return await _owner_stats(db, cast(uuid.UUID, organization.id), party_id)


async def organization_stats_for_admin(
    db: AsyncSession, slug: str
) -> OrganizationOwnerStatsResponse:
    """Any Organization by its slug, 404 when unknown; one without an active
    owner has no meetings, so all zeros."""
    async with stats_time_limit(db):
        organization = await organizations_acl.get_organization_by_slug(db, slug)
        if organization is None:
            raise EntityNotFoundException("Organization", slug)
        organization_id = cast(uuid.UUID, organization.id)
        owner_party_id = await organizations_acl.get_owner_party_id(db, organization_id)
        return await _owner_stats(db, organization_id, owner_party_id)
