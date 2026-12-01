"""The one rule for which scene applies, the SQL pieces joining queries use,
and the response builders. Resolution ignores `is_published`: an assigned
template keeps rendering after the admin unpublishes it.

The template is `effective_template_id`; the organizer's customization on
top of it comes from the owner (`owner_scene_columns`): a term owns its
scene once it has its own template, layout or scene media, else it shows
its group's."""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from typing import Any

from sqlalchemy import Case, ColumnElement, case, func, null, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.scenes.domain.layout import DEFAULT_DIM
from app.scenes.infrastructure import media_acl, settings_acl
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


def owner_scene_columns(
    group: Any, term: Any | None, own_media_visible: ColumnElement[bool] | bool
) -> list[ColumnElement[Any]]:
    """The owner's customization for a joining query: `group` and `term` are
    `Group`/`Term` (or aliases) with `id`, `scene_template_id` and the
    `custom_*` columns; `term` is `None` for group reads. The own image keys
    are the newest APPROVED ones, NULL where `own_media_visible` is false;
    the dim is `COALESCE(dim, 30)` with an own background key, else 0.

    Labels: `scene_custom_layout`, `scene_own_background_key`,
    `scene_own_background_fit`, `scene_own_background_dim`,
    `scene_own_avatar_key`."""

    def own_key(kind: media_acl.SceneMediaKind) -> ColumnElement[Any]:
        group_key = media_acl.newest_approved_scene_key(kind, group_id=group.id)
        if term is None:
            return group_key
        return _owner(term, media_acl.newest_approved_scene_key(kind, term_id=term.id), group_key)

    def owner_value(field: str) -> ColumnElement[Any]:
        group_value = getattr(group, field)
        return group_value if term is None else _owner(term, getattr(term, field), group_value)

    background_key = _visible(own_key("SCENE_BACKGROUND"), own_media_visible)
    return [
        owner_value("custom_layout").label("scene_custom_layout"),
        background_key.label("scene_own_background_key"),
        owner_value("custom_background_fit").label("scene_own_background_fit"),
        case(
            (
                background_key.is_not(None),
                func.coalesce(owner_value("custom_background_dim"), DEFAULT_DIM),
            ),
            else_=0,
        ).label("scene_own_background_dim"),
        _visible(own_key("SCENE_AVATAR"), own_media_visible).label("scene_own_avatar_key"),
    ]


def term_owns_scene(term: Any) -> ColumnElement[bool]:
    """The term owns its scene: its own template, a custom layout or any scene
    media of its own; otherwise it shows its group's."""
    return or_(
        term.scene_template_id.is_not(None),
        term.custom_layout.is_not(None),
        media_acl.has_scene_media(term.id),
    )


def _owner(
    term: Any, term_value: ColumnElement[Any], group_value: ColumnElement[Any]
) -> ColumnElement[Any]:
    """The term's value when the term owns its scene, else the group's."""
    return case((term_owns_scene(term), term_value), else_=group_value)


def _visible(key: ColumnElement[Any], visible: ColumnElement[bool] | bool) -> ColumnElement[Any]:
    if visible is True:
        return key
    if visible is False:
        return null()
    return case((visible, key), else_=null())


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


def _fit(value: Mapping[str, Any] | None) -> BackgroundFit | None:
    return None if value is None else BackgroundFit.model_validate(value)


def _scene(storage: ObjectStorage | None, values: Mapping[str, Any]) -> SceneResponse:
    """A template alone: no dim, not customized."""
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
        background_fit=_fit(fit),
        background_dim=0,
        avatar=scene_avatar(storage, values["avatar_media_key"], background_key, fit),
        dark=values["dark"],
        is_published=values["is_published"],
        customized=False,
    )


def scene_response(template: SceneTemplate, storage: ObjectStorage | None) -> SceneResponse:
    return _scene(storage, {field: getattr(template, field) for field in _SCENE_FIELDS})


def scene_response_from_row(
    row: Mapping[str, Any], storage: ObjectStorage | None
) -> SceneResponse | None:
    """Reads the `scene_columns` and `owner_scene_columns` of a row
    (`row._mapping`): the custom layout over the template's, the own
    background with its fit and dim over the template's, and the avatar
    chain own avatar → own background → template avatar → template
    background. Own images count only with storage. `None` without a
    template and a custom layout."""
    has_template = row["scene_id"] is not None
    custom_layout = row["scene_custom_layout"]
    if not has_template and custom_layout is None:
        return None
    own_background = row["scene_own_background_key"] if storage is not None else None
    own_avatar = row["scene_own_avatar_key"] if storage is not None else None
    template_background = row["scene_background_media_key"]
    if own_background is not None:
        background_key, fit = own_background, row["scene_own_background_fit"]
    else:
        background_key, fit = template_background, row["scene_background_fit"]
    return SceneResponse(
        id=row["scene_id"],
        name=row["scene_name"],
        category=row["scene_category"],
        organizer_role=row["scene_organizer_role"],
        layout=SceneLayout.model_validate(
            custom_layout if custom_layout is not None else row["scene_layout"]
        ),
        background=(
            None
            if storage is None or background_key is None
            else renditions(storage, background_key)
        ),
        background_fit=_fit(fit),
        background_dim=row["scene_own_background_dim"] if own_background is not None else 0,
        avatar=scene_avatar(storage, own_avatar, own_background, row["scene_own_background_fit"])
        or scene_avatar(
            storage,
            row["scene_avatar_media_key"],
            template_background,
            row["scene_background_fit"],
        ),
        dark=bool(row["scene_dark"]),
        is_published=bool(row["scene_is_published"]),
        customized=(
            custom_layout is not None or own_background is not None or own_avatar is not None
        ),
    )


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
