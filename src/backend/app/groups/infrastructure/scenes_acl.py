"""Anti-corruption layer over `app.scenes`: the ONLY `app.groups` module
that imports the scenes context. The rule for which scene applies lives in
`app.scenes.queries.effective_template_id`; this module only feeds it the
term and group columns."""

from __future__ import annotations

import uuid
from collections.abc import Collection, Mapping
from typing import Any, cast

from sqlalchemy import ColumnElement, Row, Select, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import QueryableAttribute

from app.scenes import queries
from app.scenes.models import SceneTemplate
from app.scenes.schemas import SceneAvatarResponse, SceneResponse
from app.storage.service import ObjectStorage

from ..models import Group, Term

__all__ = [
    "SceneAvatarResponse",
    "SceneResponse",
    "check_assignable",
    "group_scene",
    "join_scene",
    "load_group_scenes",
    "load_term_scenes",
    "resolve_scene",
    "scene_columns",
    "scene_from_row",
]

NOT_ASSIGNABLE_MESSAGE = "Wybierz scenę systemową albo jedną ze swoich scen."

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


def join_scene(statement: Select[Any], left: Any, template_id: ColumnElement[Any]) -> Select[Any]:
    """LEFT JOIN `scene_templates` from `left` on the resolved template id."""
    return statement.join_from(left, SceneTemplate, SceneTemplate.id == template_id, isouter=True)


def scene_from_row(row: Row[Any], storage: ObjectStorage | None) -> SceneResponse | None:
    """The `scene_columns` of a `join_scene` row; `None` without a template."""
    return queries.scene_response_from_row(cast(Mapping[str, Any], row._mapping), storage)


async def load_term_scenes(
    db: AsyncSession, storage: ObjectStorage | None, term_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, SceneResponse | None]:
    """The resolved scene of each term, in one statement."""
    if not term_ids:
        return {}
    statement = (
        select(Term.id.label("owner_id"), *scene_columns())
        .select_from(Term)
        .join(Group, Group.id == Term.circle_group_id)
        .where(Term.id.in_(term_ids))
    )
    rows = await db.execute(
        join_scene(statement, Group, resolve_scene(Term.scene_template_id, Group.scene_template_id))
    )
    return {row.owner_id: scene_from_row(row, storage) for row in rows}


async def load_group_scenes(
    db: AsyncSession, storage: ObjectStorage | None, group_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, SceneResponse | None]:
    """The resolved scene of each group, in one statement."""
    if not group_ids:
        return {}
    statement = (
        select(Group.id.label("owner_id"), *scene_columns())
        .select_from(Group)
        .where(Group.id.in_(group_ids))
    )
    rows = await db.execute(join_scene(statement, Group, group_scene(Group.scene_template_id)))
    return {row.owner_id: scene_from_row(row, storage) for row in rows}


async def check_assignable(
    db: AsyncSession,
    template_id: uuid.UUID,
    caller_party_id: uuid.UUID,
    current_id: uuid.UUID | None,
) -> None:
    """Locks the template `FOR SHARE`, so call it after locking the group or
    term row. A published system template, the caller's own unblocked scene
    or the row's current one passes; anything else (incl. a scene deleted
    meanwhile) is a 400."""
    if not await queries.assignable(db, template_id, caller_party_id, current_id):
        raise ValueError(NOT_ASSIGNABLE_MESSAGE)
