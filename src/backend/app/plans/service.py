"""The `plans` rows: the plan a person is on, its limits read fresh by every
capped write, and the admin's compare-on-write of both rows. Lock order:
the plans rows by `code`."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BusinessConflictException
from app.db import mapped_transaction_conflicts
from app.plans.infrastructure import organizations_acl
from app.plans.models import PLAN_NAMES, PLAN_ORDER, Plan, PlanCode
from app.plans.schemas import PlanResponse, PlansResponse, PlansUpdateRequest, PlanUpdate

MAX_ACTIVE_GROUPS_LIMIT = 100
MAX_FEATURED_ITEMS_LIMIT = 20
MAX_USER_SCENES_LIMIT = 100
EACH_PLAN_ONCE_MESSAGE = "Podaj limity każdego planu dokładnie raz."

_RANGES: tuple[tuple[str, str, int], ...] = (
    ("max_active_groups", "Aktywne grupy", MAX_ACTIVE_GROUPS_LIMIT),
    ("max_featured_items", "Wyróżnione rzeczy", MAX_FEATURED_ITEMS_LIMIT),
    ("max_user_scenes", "Własne sceny", MAX_USER_SCENES_LIMIT),
)


class PlansChangedException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("Ustawienia zostały zmienione w międzyczasie. Odśwież stronę.")


@dataclass(frozen=True)
class PlanLimits:
    """The limits of the plan a person is on, as the capped writes use them."""

    code: PlanCode
    name: str
    groups: int
    featured: int
    scenes: int


async def plan_code_for(db: AsyncSession, person_party_id: uuid.UUID) -> PlanCode:
    """Derived, never stored: owning an active Organization means
    `ORGANIZATION_BASIC`, otherwise `USER`. 1 statement without an
    Organization, 2 for an owner."""
    if await organizations_acl.owns_organization(db, person_party_id):
        return PlanCode.ORGANIZATION_BASIC
    return PlanCode.USER


async def limits_for(db: AsyncSession, person_party_id: uuid.UUID) -> PlanLimits:
    """The plan row read fresh, so an admin change applies to the next
    write. 2 statements for USER, 3 for an owner; no locks."""
    code = await plan_code_for(db, person_party_id)
    plan = (await db.execute(select(Plan).where(Plan.code == code))).scalar_one()
    return PlanLimits(
        code=code,
        name=PLAN_NAMES[code],
        groups=plan.max_active_groups,
        featured=plan.max_featured_items,
        scenes=plan.max_user_scenes,
    )


def _in_plan_order(plans: list[Plan]) -> list[Plan]:
    return sorted(plans, key=lambda plan: PLAN_ORDER.index(plan.code))


async def load_plans(db: AsyncSession) -> list[Plan]:
    """Every seeded plan, in `PLAN_ORDER`."""
    return _in_plan_order(list((await db.execute(select(Plan))).scalars()))


def plans_response(plans: list[Plan]) -> PlansResponse:
    return PlansResponse(
        plans=[
            PlanResponse(
                plan=plan.code,
                name=PLAN_NAMES[plan.code],
                max_active_groups=plan.max_active_groups,
                max_featured_items=plan.max_featured_items,
                max_user_scenes=plan.max_user_scenes,
                updated_at=plan.updated_at,
            )
            for plan in plans
        ]
    )


def _validate(body: PlansUpdateRequest) -> None:
    """Raises `ValueError` (400) with the Polish message that applies."""
    codes = [row.plan for row in body.plans]
    if sorted(codes) != sorted(PLAN_ORDER):
        raise ValueError(EACH_PLAN_ONCE_MESSAGE)
    for row in sorted(body.plans, key=lambda row: PLAN_ORDER.index(row.plan)):
        for field, label, limit in _RANGES:
            if not 0 <= getattr(row, field) <= limit:
                raise ValueError(
                    f"{label} w planie {PLAN_NAMES[row.plan]} muszą być liczbą całkowitą "
                    f"od 0 do {limit}."
                )


def _naive_utc(value: datetime) -> datetime:
    return value if value.tzinfo is None else value.astimezone(UTC).replace(tzinfo=None)


def _assign(plan: Plan, row: PlanUpdate) -> None:
    plan.max_active_groups = row.max_active_groups
    plan.max_featured_items = row.max_featured_items
    plan.max_user_scenes = row.max_user_scenes


async def update_plans(db: AsyncSession, body: PlansUpdateRequest) -> list[Plan]:
    """A full replace of every plan, each guarded by the `updated_at` the
    admin read: a change saved in between is a 409, never overwritten.
    Lowering a limit keeps the existing data (groups, featured marks, user
    scenes); it only blocks the next capped write."""
    _validate(body)
    rows = {row.plan: row for row in body.plans}
    async with mapped_transaction_conflicts(db):
        plans = list(
            (await db.execute(select(Plan).order_by(Plan.code).with_for_update())).scalars()
        )
        if any(plan.updated_at != _naive_utc(rows[plan.code].updated_at) for plan in plans):
            await db.rollback()
            raise PlansChangedException()
        for plan in plans:
            _assign(plan, rows[plan.code])
        await db.commit()
    for plan in plans:
        await db.refresh(plan)
    return _in_plan_order(plans)
