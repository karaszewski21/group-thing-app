"""Pydantic request/response models for `/api/admin/settings`. The request
checks only the shape; the published default with a Polish message is
applied by `service.py`, so that is a 400 with that message. The
per-account limits moved to `app.plans`."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class MeetingAvatarResponse(BaseModel):
    """The two public renditions of the system meeting avatar."""

    url: str
    thumb_url: str


class AppSettingsResponse(BaseModel):
    """Every setting plus `updated_at`, the token the PUT sends back."""

    default_scene_template_id: uuid.UUID | None
    meeting_avatar: MeetingAvatarResponse | None
    updated_at: datetime


class AppSettingsUpdateRequest(BaseModel):
    """A full replace; `updated_at` is the value the client read. The
    default scene key must be present (`null` clears it)."""

    model_config = ConfigDict(extra="forbid")

    default_scene_template_id: uuid.UUID | None
    updated_at: datetime
