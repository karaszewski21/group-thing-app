"""Anti-corruption layer over `app.scenes`: the ONLY `app.search` module
that imports the scenes context. It feeds the term and group columns to the
one resolution rule (`app.scenes.queries.effective_template_id`), exposes
the `scene_templates` table for the LEFT JOIN and builds the tile avatar.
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
    "group_scene",
    "resolve_scene",
    "scene_avatar",
]


def resolve_scene(term_col: Any, group_col: Any) -> ColumnElement[uuid.UUID]:
    """Term → group → admin default."""
    return queries.effective_template_id(term_col, group_col)


def group_scene(group_col: Any) -> ColumnElement[uuid.UUID]:
    """Group → admin default."""
    return queries.effective_template_id(group_col)
