"""Anti-corruption layer over `app.plans`: the ONLY `app.groups` module that
imports the plans context. The caller's plan limits, read fresh with no
locks (USER 2 statements, an Organization owner 3)."""

from __future__ import annotations

from app.plans.service import PlanLimits, limits_for

__all__ = ["PlanLimits", "limits_for"]
