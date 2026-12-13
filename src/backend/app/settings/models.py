"""App-wide admin settings (migration 0113)."""

from __future__ import annotations

import uuid

from sqlalchemy import ForeignKey, Index, Integer, String, text
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Mapped, mapped_column

from app.core.base_model import BaseEntity


class AppSettings(BaseEntity):
    """The single row of app-wide admin settings (`uq_app_settings_singleton`
    on `((true))`), read fresh on every use. `updated_at` doubles as the
    compare token of the admin PUT. The per-account limits moved to
    `app.plans` (migration 0122)."""

    __tablename__ = "app_settings"
    __table_args__ = (Index("uq_app_settings_singleton", text("(true)"), unique=True),)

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
    # Migration 0125: conversations without activity for this many days are
    # archived (7–365 under `ck_app_settings_message_archive_days_range`).
    message_archive_days: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("90")
    )
