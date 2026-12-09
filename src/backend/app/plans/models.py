"""Account plans (migration 0122)."""

from __future__ import annotations

import enum
from typing import Any

from sqlalchemy import CheckConstraint, Enum, Integer, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.base_model import BaseEntity


def _enum_column(enum_cls: type[enum.StrEnum], length: int) -> Enum:
    """See `app/party/models.py`'s identical helper for the full rationale."""
    return Enum(
        enum_cls,
        native_enum=False,
        length=length,
        values_callable=lambda cls: [member.value for member in cls],
    )


class PlanCode(enum.StrEnum):
    USER = "USER"
    ORGANIZATION_BASIC = "ORGANIZATION_BASIC"


PLAN_NAMES: dict[PlanCode, str] = {
    PlanCode.USER: "Użytkownik",
    PlanCode.ORGANIZATION_BASIC: "Organizacja Basic",
}
PLAN_ORDER: tuple[PlanCode, ...] = (PlanCode.USER, PlanCode.ORGANIZATION_BASIC)


class Plan(BaseEntity):
    """One seeded row per account plan, read fresh on every use. `updated_at`
    doubles as the compare token of the admin PUT. A limit of 0 turns the
    capped action off for that plan."""

    __tablename__ = "plans"
    __table_args__ = (
        UniqueConstraint("code", name="uq_plans_code"),
        CheckConstraint(
            "max_active_groups BETWEEN 0 AND 100", name="ck_plans_max_active_groups_range"
        ),
        CheckConstraint(
            "max_featured_items BETWEEN 0 AND 20", name="ck_plans_max_featured_items_range"
        ),
        CheckConstraint("max_user_scenes BETWEEN 0 AND 100", name="ck_plans_max_user_scenes_range"),
    )

    code: Mapped[PlanCode] = mapped_column(_enum_column(PlanCode, 30), nullable=False)
    max_active_groups: Mapped[int] = mapped_column(Integer, nullable=False)
    max_featured_items: Mapped[int] = mapped_column(Integer, nullable=False)
    max_user_scenes: Mapped[int] = mapped_column(Integer, nullable=False)

    def __eq__(self, other: Any) -> bool:
        """Business-key equality on `code` (never entity `id`)."""
        if not isinstance(other, Plan):
            return NotImplemented
        return self.code == other.code

    def __hash__(self) -> int:
        return hash(self.code)
