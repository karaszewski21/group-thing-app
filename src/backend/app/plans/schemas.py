"""Pydantic request/response models for `/api/admin/plans`. The request
checks only the shape; each plan once and the ranges with a Polish message
are applied by `service.py`, so those are 400s with that message."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, StrictInt

from app.plans.models import PlanCode


class PlanResponse(BaseModel):
    """One plan's limits plus `updated_at`, the token the PUT sends back."""

    plan: PlanCode
    name: str
    max_active_groups: int
    max_featured_items: int
    max_user_scenes: int
    updated_at: datetime


class PlansResponse(BaseModel):
    """Every plan, in `PLAN_ORDER`."""

    plans: list[PlanResponse]


class PlanUpdate(BaseModel):
    """One plan's new limits; `updated_at` is the value the client read."""

    model_config = ConfigDict(extra="forbid")

    plan: PlanCode
    max_active_groups: StrictInt
    max_featured_items: StrictInt
    max_user_scenes: StrictInt
    updated_at: datetime


class PlansUpdateRequest(BaseModel):
    """A full replace: every plan exactly once."""

    model_config = ConfigDict(extra="forbid")

    plans: list[PlanUpdate]
