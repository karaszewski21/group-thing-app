"""Pydantic models for scene templates. The requests describe only the
structure; ranges and texts are checked by `domain/layout.py` in the
service, so their Polish message is the 400's top-level `message`."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, StrictBool, StrictInt

from app.scenes.models import SceneCategory


class SceneLayout(BaseModel):
    """A 160 × 200 point stage: `seats` in fill order, `total − rest` long."""

    model_config = ConfigDict(extra="forbid")

    total: StrictInt
    rest: StrictInt
    seat_size: float
    organizer: tuple[float, float]
    rest_point: tuple[float, float]
    seats: list[tuple[float, float]]


class BackgroundFit(BaseModel):
    model_config = ConfigDict(extra="forbid")

    zoom: float
    x: float
    y: float


class SceneBackgroundResponse(BaseModel):
    url: str
    thumb_url: str


class SceneAvatarResponse(BaseModel):
    """`fit` is set only when the avatar is the background."""

    url: str
    thumb_url: str
    fit: BackgroundFit | None


class SceneResponse(BaseModel):
    """The embedded and public shape of a scene: a template, with the
    organizer's customization on top when embedded. `id`, `name` and
    `category` are the template's, `None` only for a custom scene without
    one. `background_dim` (percent) is non-zero only with the organizer's
    own background; `customized` tells whether a custom layout or an own
    image is shown."""

    id: uuid.UUID | None
    name: str | None
    category: SceneCategory | None
    organizer_role: str | None
    layout: SceneLayout
    background: SceneBackgroundResponse | None
    background_fit: BackgroundFit | None
    background_dim: int
    avatar: SceneAvatarResponse | None
    dark: bool
    is_published: bool
    customized: bool


class SceneTemplateListResponse(BaseModel):
    templates: list[SceneResponse]
    default_template_id: uuid.UUID | None


class SceneTemplateAdminResponse(SceneResponse):
    """`updated_at` is the token of the next PUT."""

    id: uuid.UUID
    name: str
    category: SceneCategory
    sort_order: int
    avatar_uploaded: bool
    is_default: bool
    created_at: datetime
    updated_at: datetime


class CreateSceneTemplateRequest(BaseModel):
    """A draft: unpublished, light, `sort_order` 0, no media."""

    model_config = ConfigDict(extra="forbid")

    name: str
    category: str
    layout: SceneLayout


class UpdateSceneTemplateRequest(BaseModel):
    """A full replace; `updated_at` is the value the client read."""

    model_config = ConfigDict(extra="forbid")

    name: str
    category: str
    organizer_role: str | None
    layout: SceneLayout
    background_fit: BackgroundFit | None
    dark: StrictBool
    is_published: StrictBool
    sort_order: StrictInt
    updated_at: datetime
