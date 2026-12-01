"""Anti-corruption layer over `app.scenes`: the ONLY `app.groups` module
that imports the scenes context. The rules for which scene applies and who
owns its customization live in `app.scenes.queries`
(`effective_template_id`, `owner_scene_columns`); this module only feeds
them the term and group columns and the viewer's PRIVATE-image gate
(`visibility.own_scene_media_visible_to`)."""

from __future__ import annotations

import uuid
from collections.abc import Collection, Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any, cast

from sqlalchemy import ColumnElement, Row, Select, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import QueryableAttribute

from app.scenes import queries
from app.scenes.domain.layout import DEFAULT_DIM, validate_dim, validate_fit, validate_layout
from app.scenes.models import SceneTemplate
from app.scenes.schemas import BackgroundFit, SceneAvatarResponse, SceneLayout, SceneResponse
from app.storage.service import ObjectStorage

from ..models import Group, Term
from .visibility import own_scene_media_visible_to

__all__ = [
    "DEFAULT_DIM",
    "BackgroundFit",
    "GroupSceneCopy",
    "OwnerSceneState",
    "SceneAvatarResponse",
    "SceneLayout",
    "SceneResponse",
    "check_assignable",
    "load_owner_scene_state",
    "lock_group_scene_for_copy",
    "term_owns_scene",
    "validate_dim",
    "validate_fit",
    "validate_layout",
    "group_scene",
    "join_scene",
    "load_group_scenes",
    "load_term_scenes",
    "owner_scene_columns",
    "resolve_scene",
    "scene_columns",
    "scene_from_row",
]

UNPUBLISHED_TEMPLATE_MESSAGE = "Wybierz opublikowaną scenę."

_Column = ColumnElement[Any] | QueryableAttribute[Any]


def _expression(column: _Column) -> ColumnElement[Any]:
    return column.expression if isinstance(column, QueryableAttribute) else column


def resolve_scene(term_col: _Column, group_col: _Column) -> ColumnElement[uuid.UUID]:
    """Term → group → admin default."""
    return queries.effective_template_id(_expression(term_col), _expression(group_col))


def group_scene(group_col: _Column) -> ColumnElement[uuid.UUID]:
    """Group → admin default."""
    return queries.effective_template_id(_expression(group_col))


def scene_columns() -> list[ColumnElement[Any]]:
    """The template columns of a `join_scene` query, labelled `scene_<field>`."""
    return queries.scene_columns(SceneTemplate)


def owner_scene_columns(
    group: type[Group], term: type[Term] | None, own_media_visible: ColumnElement[bool] | bool
) -> list[ColumnElement[Any]]:
    """The owner's customization columns of a `join_scene` query (`term`
    `None` for a group read); every row `scene_from_row` reads selects them
    beside `scene_columns`."""
    return queries.owner_scene_columns(group, term, own_media_visible)


def join_scene(statement: Select[Any], left: Any, template_id: ColumnElement[Any]) -> Select[Any]:
    """LEFT JOIN `scene_templates` from `left` on the resolved template id."""
    return statement.join_from(left, SceneTemplate, SceneTemplate.id == template_id, isouter=True)


def scene_from_row(row: Row[Any], storage: ObjectStorage | None) -> SceneResponse | None:
    """The `scene_columns` and `owner_scene_columns` of a `join_scene` row;
    `None` without a template and a custom layout."""
    return queries.scene_response_from_row(cast(Mapping[str, Any], row._mapping), storage)


async def load_term_scenes(
    db: AsyncSession,
    storage: ObjectStorage | None,
    term_ids: Collection[uuid.UUID],
    *,
    viewer_party_id: uuid.UUID | None,
    own_media_visible: bool | None = None,
) -> dict[uuid.UUID, SceneResponse | None]:
    """The resolved scene of each term, in one statement. The own images
    show to `viewer_party_id` by `own_scene_media_visible_to`, unless the
    caller already decided the gate (`own_media_visible`)."""
    if not term_ids:
        return {}
    visible = (
        own_scene_media_visible_to(viewer_party_id)
        if own_media_visible is None
        else own_media_visible
    )
    statement = (
        select(
            Term.id.label("owner_id"),
            *scene_columns(),
            *owner_scene_columns(Group, Term, visible),
        )
        .select_from(Term)
        .join(Group, Group.id == Term.circle_group_id)
        .where(Term.id.in_(term_ids))
    )
    rows = await db.execute(
        join_scene(statement, Group, resolve_scene(Term.scene_template_id, Group.scene_template_id))
    )
    return {row.owner_id: scene_from_row(row, storage) for row in rows}


async def load_group_scenes(
    db: AsyncSession,
    storage: ObjectStorage | None,
    group_ids: Collection[uuid.UUID],
    *,
    viewer_party_id: uuid.UUID | None,
) -> dict[uuid.UUID, SceneResponse | None]:
    """The resolved scene of each group, in one statement; the own images
    show to `viewer_party_id` by `own_scene_media_visible_to`."""
    if not group_ids:
        return {}
    statement = (
        select(
            Group.id.label("owner_id"),
            *scene_columns(),
            *owner_scene_columns(Group, None, own_scene_media_visible_to(viewer_party_id)),
        )
        .select_from(Group)
        .where(Group.id.in_(group_ids))
    )
    rows = await db.execute(join_scene(statement, Group, group_scene(Group.scene_template_id)))
    return {row.owner_id: scene_from_row(row, storage) for row in rows}


async def check_assignable(
    db: AsyncSession, template_id: uuid.UUID, current_id: uuid.UUID | None
) -> None:
    """Locks the template `FOR SHARE`, so call it after locking the group or
    term row. A published template, or the row's current one (which the
    admin may have unpublished since), passes; anything else is a 400."""
    if not await queries.published_or_current(db, template_id, current_id):
        raise ValueError(UNPUBLISHED_TEMPLATE_MESSAGE)


def term_owns_scene() -> ColumnElement[bool]:
    """`Term` owns its scene: the rule behind `queries.owner_scene_columns`."""
    return queries.term_owns_scene(Term)


_OWNER_FIELDS = ("custom_layout", "custom_background_fit", "custom_background_dim")


def _owner_columns(owner: type[Group] | type[Term], prefix: str) -> list[ColumnElement[Any]]:
    return [getattr(owner, field).label(f"{prefix}_{field}") for field in _OWNER_FIELDS]


def _template_only(row: Row[Any], storage: ObjectStorage | None) -> SceneResponse | None:
    """The template of a `scene_columns` row alone: no custom layout, no own
    images (dim 0, not customized)."""
    if row.scene_id is None:
        return None
    mapping = {
        **row._mapping,
        "scene_custom_layout": None,
        "scene_own_background_key": None,
        "scene_own_background_fit": None,
        "scene_own_background_dim": 0,
        "scene_own_avatar_key": None,
    }
    return queries.scene_response_from_row(mapping, storage)


@dataclass(frozen=True)
class OwnerSceneState:
    """The organizer editor's view of a group or term: `inherits` for a term
    that does not own its scene (the custom values are then the group's),
    the effective template alone, the target row's own template id (null on
    a term that only inherits one), the owner's custom values and the target
    row's own token."""

    inherits: bool
    template: SceneResponse | None
    own_template_id: uuid.UUID | None
    custom_layout: dict[str, Any] | None
    custom_background_fit: dict[str, Any] | None
    custom_background_dim: int | None
    scene_updated_at: datetime | None


async def load_owner_scene_state(
    db: AsyncSession,
    storage: ObjectStorage | None,
    *,
    group_id: uuid.UUID | None = None,
    term_id: uuid.UUID | None = None,
) -> OwnerSceneState:
    """One fresh column select of exactly one target (no ORM entity, so a
    Core scene write is never hidden by the identity map)."""
    if term_id is not None:
        owns = term_owns_scene()
        statement = (
            select(
                Term.scene_updated_at.label("token"),
                Term.scene_template_id.label("own_template_id"),
                owns.label("owns"),
                *_owner_columns(Term, "term"),
                *_owner_columns(Group, "group"),
                *scene_columns(),
            )
            .select_from(Term)
            .join(Group, Group.id == Term.circle_group_id)
            .where(Term.id == term_id)
        )
        statement = join_scene(
            statement, Group, resolve_scene(Term.scene_template_id, Group.scene_template_id)
        )
    else:
        statement = (
            select(
                Group.scene_updated_at.label("token"),
                Group.scene_template_id.label("own_template_id"),
                *_owner_columns(Group, "group"),
                *scene_columns(),
            )
            .select_from(Group)
            .where(Group.id == group_id)
        )
        statement = join_scene(statement, Group, group_scene(Group.scene_template_id))
    row = (await db.execute(statement)).one()
    inherits = term_id is not None and not row.owns
    prefix = "term" if term_id is not None and not inherits else "group"
    return OwnerSceneState(
        inherits=inherits,
        template=_template_only(row, storage),
        own_template_id=row.own_template_id,
        custom_layout=row._mapping[f"{prefix}_custom_layout"],
        custom_background_fit=row._mapping[f"{prefix}_custom_background_fit"],
        custom_background_dim=row._mapping[f"{prefix}_custom_background_dim"],
        scene_updated_at=row.token,
    )


@dataclass(frozen=True)
class GroupSceneCopy:
    """What a term's copy-on-write takes from its group: the effective
    template id, the resolved layout (custom, else the template's), the fit
    and the dim."""

    template_id: uuid.UUID | None
    layout: dict[str, Any] | None
    background_fit: dict[str, Any] | None
    background_dim: int | None


async def lock_group_scene_for_copy(db: AsyncSession, group_id: uuid.UUID) -> GroupSceneCopy:
    """Locks the group row `FOR SHARE` (after the term row) and reads what
    the copy-on-write copies."""
    statement = (
        select(
            group_scene(Group.scene_template_id).label("template_id"),
            SceneTemplate.layout.label("template_layout"),
            *_owner_columns(Group, "group"),
        )
        .select_from(Group)
        .where(Group.id == group_id)
    )
    row = (
        await db.execute(
            join_scene(statement, Group, group_scene(Group.scene_template_id)).with_for_update(
                read=True, of=Group
            )
        )
    ).one()
    return GroupSceneCopy(
        template_id=row.template_id,
        layout=(
            row.group_custom_layout if row.group_custom_layout is not None else row.template_layout
        ),
        background_fit=row.group_custom_background_fit,
        background_dim=row.group_custom_background_dim,
    )
