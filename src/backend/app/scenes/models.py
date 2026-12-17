"""Scene templates (migration 0115; owners and blocking since 0119)."""

from __future__ import annotations

import enum
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    text,
)
from sqlalchemy.dialects import postgresql
from sqlalchemy.dialects.postgresql import JSONB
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


class SceneCategory(enum.StrEnum):
    """The declaration order is the display order in the app and the plugin."""

    MARKET = "MARKET"
    KIDS = "KIDS"
    WORKSHOP = "WORKSHOP"
    CULTURE = "CULTURE"
    GAMES = "GAMES"
    HOME = "HOME"
    NEIGHBOURS = "NEIGHBOURS"
    SPORT = "SPORT"
    HOLIDAYS = "HOLIDAYS"


class SceneTemplate(BaseEntity):
    """A 160 × 200 point stage with seats, a background and an avatar.
    `background_media_key` and `avatar_media_key` are storage prefixes with
    `w1600.webp` and `w400.webp` under them; a NULL `avatar_media_key` means
    the avatar comes from the background. `updated_at` is the PUT token.
    A NULL `owner_party_id` is a system (admin) template; otherwise the
    scene belongs to that party, and only such a user scene can be blocked."""

    __tablename__ = "scene_templates"
    __table_args__ = (
        CheckConstraint(
            "blocked_at IS NULL OR owner_party_id IS NOT NULL",
            name="ck_scene_templates_blocked_user_scene",
        ),
        Index("ix_scene_templates_owner_party_id", "owner_party_id"),
    )

    name: Mapped[str] = mapped_column(String(80), nullable=False)
    category: Mapped[SceneCategory] = mapped_column(_enum_column(SceneCategory, 20), nullable=False)
    organizer_role: Mapped[str | None] = mapped_column(String(40), nullable=True)
    layout: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    background_media_key: Mapped[str | None] = mapped_column(String(200), nullable=True)
    background_fit: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    avatar_media_key: Mapped[str | None] = mapped_column(String(200), nullable=True)
    dark: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    is_published: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    sort_order: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, default=0, server_default=text("0")
    )
    # No ON DELETE action, like `wants.seeker_party_id`: account deletion,
    # when built, must handle it.
    owner_party_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey("parties.id", name="fk_scene_templates_owner_party_id_parties"),
        nullable=True,
    )
    blocked_at: Mapped[datetime | None] = mapped_column(DateTime(), nullable=True)
