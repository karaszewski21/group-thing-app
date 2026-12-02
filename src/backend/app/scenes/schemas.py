"""Pydantic models for scene templates. The requests describe only the
structure; ranges and texts are checked by `domain/layout.py` in the
service, so their Polish message is the 400's top-level `message`."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, StrictBool, StrictInt

from app.core.pagination import Page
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
    """The embedded and public shape of a template. `is_user_scene` marks a
    scene a user owns; the owner is never exposed."""

    id: uuid.UUID
    name: str
    category: SceneCategory
    organizer_role: str | None
    layout: SceneLayout
    background: SceneBackgroundResponse | None
    background_fit: BackgroundFit | None
    avatar: SceneAvatarResponse | None
    dark: bool
    is_published: bool
    is_user_scene: bool


class SceneTemplateListResponse(BaseModel):
    templates: list[SceneResponse]
    default_template_id: uuid.UUID | None


class SceneTemplateAdminResponse(SceneResponse):
    """`updated_at` is the token of the next PUT."""

    sort_order: int
    avatar_uploaded: bool
    is_default: bool
    created_at: datetime
    updated_at: datetime


class SceneUsage(BaseModel):
    """Live groups and the terms of live groups (past ones too) using a scene."""

    groups: int
    terms: int


class MySceneResponse(SceneResponse):
    """One of the caller's own scenes: `is_published` is always false and
    `is_user_scene` always true. `updated_at` is the token of the next PUT."""

    blocked: bool
    avatar_uploaded: bool
    usage: SceneUsage
    created_at: datetime
    updated_at: datetime


class MySceneListResponse(BaseModel):
    """The caller's scenes and the current per-user limit."""

    scenes: list[MySceneResponse]
    max_scenes: int


class AdminUserSceneResponse(BaseModel):
    """A user scene in the admin list; `avatar` is the uploaded avatar, else
    the background."""

    id: uuid.UUID
    name: str
    organizer_role: str | None
    owner_party_id: uuid.UUID
    owner_name: str
    avatar: SceneAvatarResponse | None
    usage: SceneUsage
    blocked: bool
    created_at: datetime


class UserSceneCounts(BaseModel):
    """Every user scene, the active ones and the blocked ones, whatever the
    page's filter."""

    all: int
    active: int
    blocked: int


class AdminUserScenePage(Page[AdminUserSceneResponse]):
    counts: UserSceneCounts


class SetSceneBlockedRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    blocked: StrictBool


class CreateSceneTemplateRequest(BaseModel):
    """A draft: unpublished, light, `sort_order` 0, no media. Used by the
    admin and the own-scene POST alike."""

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


class UpdateSceneRequest(BaseModel):
    """The own-scene full replace: the admin PUT without `is_published` and
    `sort_order` (sending either is a 400)."""

    model_config = ConfigDict(extra="forbid")

    name: str
    category: str
    organizer_role: str | None
    layout: SceneLayout
    background_fit: BackgroundFit | None
    dark: StrictBool
    updated_at: datetime
