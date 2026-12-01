"""The one rule for which scene applies, the SQL pieces joining queries use,
and the response builders. Resolution ignores `is_published`: an assigned
template keeps rendering after the admin unpublishes it."""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from typing import Any

from sqlalchemy import Case, ColumnElement, case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.scenes.infrastructure import settings_acl
from app.scenes.models import SceneCategory, SceneTemplate
from app.scenes.schemas import (
    BackgroundFit,
    SceneAvatarResponse,
    SceneBackgroundResponse,
    SceneLayout,
    SceneResponse,
)
from app.storage.service import ObjectStorage

LARGE_RENDITION = "w1600.webp"
THUMB_RENDITION = "w400.webp"

_SCENE_FIELDS = (
    "id",
    "name",
    "category",
    "organizer_role",
    "layout",
    "background_media_key",
    "background_fit",
    "avatar_media_key",
    "dark",
    "is_published",
)


def effective_template_id(*candidates: ColumnElement[Any]) -> ColumnElement[uuid.UUID]:
    """`COALESCE(<candidates…>, (SELECT default_scene_template_id FROM
    app_settings))`: the first assigned template, else the admin default."""
    return func.coalesce(*candidates, settings_acl.default_template_id_subquery())


def category_ordinal(category: ColumnElement[Any] | None = None) -> Case[int]:
    """The declaration order of `SceneCategory`; `category` is a VARCHAR, so
    `ORDER BY category` would sort alphabetically."""
    return case(
        {member.value: index for index, member in enumerate(SceneCategory)},
        value=SceneTemplate.category if category is None else category,
    )


def scene_columns(template: type[SceneTemplate] | Any) -> list[ColumnElement[Any]]:
    """The columns a joining query selects, labelled `scene_<field>`;
    `template` is `SceneTemplate` or an `aliased(SceneTemplate)`."""
    return [getattr(template, field).label(f"scene_{field}") for field in _SCENE_FIELDS]


def renditions(storage: ObjectStorage, prefix: str) -> SceneBackgroundResponse:
    return SceneBackgroundResponse(
        url=storage.public_url(f"{prefix}/{LARGE_RENDITION}"),
        thumb_url=storage.public_url(f"{prefix}/{THUMB_RENDITION}"),
    )


def rendition_keys(prefix: str) -> list[str]:
    return [f"{prefix}/{LARGE_RENDITION}", f"{prefix}/{THUMB_RENDITION}"]


def scene_avatar(
    storage: ObjectStorage | None,
    avatar_key: str | None,
    background_key: str | None,
    fit: Mapping[str, Any] | None,
) -> SceneAvatarResponse | None:
    """An uploaded avatar, else the background with its fit, else none."""
    if storage is None:
        return None
    if avatar_key is not None:
        return SceneAvatarResponse(**renditions(storage, avatar_key).model_dump(), fit=None)
    if background_key is not None:
        return SceneAvatarResponse(
            **renditions(storage, background_key).model_dump(),
            fit=None if fit is None else BackgroundFit.model_validate(fit),
        )
    return None


def _scene(storage: ObjectStorage | None, values: Mapping[str, Any]) -> SceneResponse:
    background_key = values["background_media_key"]
    fit = values["background_fit"]
    return SceneResponse(
        id=values["id"],
        name=values["name"],
        category=values["category"],
        organizer_role=values["organizer_role"],
        layout=SceneLayout.model_validate(values["layout"]),
        background=(
            None
            if storage is None or background_key is None
            else renditions(storage, background_key)
        ),
        background_fit=None if fit is None else BackgroundFit.model_validate(fit),
        avatar=scene_avatar(storage, values["avatar_media_key"], background_key, fit),
        dark=values["dark"],
        is_published=values["is_published"],
    )


def scene_response(template: SceneTemplate, storage: ObjectStorage | None) -> SceneResponse:
    return _scene(storage, {field: getattr(template, field) for field in _SCENE_FIELDS})


def scene_response_from_row(
    row: Mapping[str, Any], storage: ObjectStorage | None
) -> SceneResponse | None:
    """Reads the `scene_columns` of a row (`row._mapping`); `None` when the
    LEFT JOIN found no template."""
    if row["scene_id"] is None:
        return None
    return _scene(storage, {field: row[f"scene_{field}"] for field in _SCENE_FIELDS})


async def published_or_current(
    db: AsyncSession, template_id: uuid.UUID, current_id: uuid.UUID | None
) -> bool:
    """Locks the template `FOR SHARE` (after the caller's own row) and tells
    whether it may be assigned: published, or already the current one."""
    published = await db.scalar(
        select(SceneTemplate.is_published)
        .where(SceneTemplate.id == template_id)
        .with_for_update(read=True)
    )
    return published is not None and (published or template_id == current_id)


async def lock_published(db: AsyncSession, template_id: uuid.UUID) -> bool:
    """Locks the template `FOR SHARE` and tells whether it exists and is
    published."""
    return await published_or_current(db, template_id, None)
