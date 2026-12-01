"""Anti-corruption layer over `app.scenes`: the ONLY `app.search` module
that imports the scenes context. It feeds the term and group columns to the
one resolution rule (`app.scenes.queries.effective_template_id`) and to the
owner rule (`owner_scene_columns`), exposes the `scene_templates` table for
the LEFT JOIN and builds the tile avatar. Own images are not gated: search
already shows a PRIVATE row only to its members.
It must not import `..schemas`."""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import ColumnElement

from app.scenes import queries
from app.scenes.models import SceneTemplate
from app.scenes.queries import scene_avatar
from app.scenes.schemas import SceneAvatarResponse

__all__ = [
    "SceneAvatarResponse",
    "SceneTemplate",
    "group_owner_columns",
    "group_scene",
    "resolve_scene",
    "term_owner_columns",
    "scene_avatar",
]


def resolve_scene(term_col: Any, group_col: Any) -> ColumnElement[uuid.UUID]:
    """Term → group → admin default."""
    return queries.effective_template_id(term_col, group_col)


def group_scene(group_col: Any) -> ColumnElement[uuid.UUID]:
    """Group → admin default."""
    return queries.effective_template_id(group_col)


def term_owner_columns(term: Any, group: Any) -> dict[str, ColumnElement[Any]]:
    """The term's or, when it inherits, its group's customization, by label."""
    return _by_label(queries.owner_scene_columns(group, term, True))


def group_owner_columns(group: Any) -> dict[str, ColumnElement[Any]]:
    """The group's customization, by label."""
    return _by_label(queries.owner_scene_columns(group, None, True))


def _by_label(columns: list[ColumnElement[Any]]) -> dict[str, ColumnElement[Any]]:
    return {column.key: column for column in columns if column.key is not None}
