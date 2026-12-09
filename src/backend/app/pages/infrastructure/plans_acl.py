"""Anti-corruption layer over `app.plans`: the ONLY `app.pages` module that
imports the plans module. It exposes the caller's derived plan code, every
plan row (for the upgrade offer) and the plan names. It must not import
`..schemas`."""

from __future__ import annotations

from app.plans.models import PLAN_NAMES, Plan, PlanCode
from app.plans.service import load_plans, plan_code_for

__all__ = [
    "PLAN_NAMES",
    "Plan",
    "PlanCode",
    "load_plans",
    "plan_code_for",
]
