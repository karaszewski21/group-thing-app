"""Pydantic request/response models for `/api/admin/settings`. The request
checks only the shape; the range and the published default with a Polish
message are applied by `service.py`, so those are 400s with that message."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, StrictInt


class MeetingAvatarResponse(BaseModel):
    """The two public renditions of the system meeting avatar."""

    url: str
    thumb_url: str


class AppSettingsResponse(BaseModel):
    """Every setting plus `updated_at`, the token the PUT sends back."""

    max_featured_items: int
    default_scene_template_id: uuid.UUID | None
    meeting_avatar: MeetingAvatarResponse | None
    max_user_scenes: int
    updated_at: datetime


class AppSettingsUpdateRequest(BaseModel):
    """A full replace; `updated_at` is the value the client read. The
    default scene key must be present (`null` clears it)."""

    model_config = ConfigDict(extra="forbid")

    max_featured_items: StrictInt
    default_scene_template_id: uuid.UUID | None
    max_user_scenes: StrictInt
    updated_at: datetime
