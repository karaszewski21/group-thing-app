"""App-wide admin settings (migration 0113)."""

from __future__ import annotations

import uuid

from sqlalchemy import CheckConstraint, ForeignKey, Index, Integer, String, text
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Mapped, mapped_column

from app.core.base_model import BaseEntity


class AppSettings(BaseEntity):
    """The single row of app-wide admin settings (`uq_app_settings_singleton`
    on `((true))`), read fresh on every use. `updated_at` doubles as the
    compare token of the admin PUT. `max_featured_items` caps how many
    listed items one owner may feature at once; 0 turns featuring off.
    `max_user_scenes` caps how many own scenes one party may keep (0119)."""

    __tablename__ = "app_settings"
    __table_args__ = (
        CheckConstraint(
            "max_featured_items BETWEEN 0 AND 20",
            name="ck_app_settings_max_featured_items_range",
        ),
        CheckConstraint(
            "max_user_scenes BETWEEN 0 AND 100",
            name="ck_app_settings_max_user_scenes_range",
        ),
        Index("uq_app_settings_singleton", text("(true)"), unique=True),
    )

    max_featured_items: Mapped[int] = mapped_column(Integer, nullable=False)
    # Migration 0118: the scene of groups and terms without one, and the
    # storage prefix of the system meeting avatar.
    default_scene_template_id: Mapped[uuid.UUID | None] = mapped_column(
        postgresql.UUID(as_uuid=True),
        ForeignKey(
            "scene_templates.id",
            ondelete="RESTRICT",
            name="fk_app_settings_default_scene_template_id_scene_templates",
        ),
        nullable=True,
    )
    meeting_avatar_key: Mapped[str | None] = mapped_column(String(200), nullable=True)
    max_user_scenes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=20, server_default=text("20")
    )
