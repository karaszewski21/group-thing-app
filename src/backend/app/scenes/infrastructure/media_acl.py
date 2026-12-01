"""Read-only ACL over the scene rows of `media`. An ad-hoc Core ref, never
`app.media`, so `app.scenes` stays a leaf: `app.media` reaches `app.groups`
through the groups ACL, and `app.groups` imports `app.scenes`."""

from __future__ import annotations

import uuid
from typing import Any, Literal

from sqlalchemy import ColumnElement, Exists, ScalarSelect, String, column, exists, select, table
from sqlalchemy.dialects import postgresql

SceneMediaKind = Literal["SCENE_BACKGROUND", "SCENE_AVATAR"]

_media = table(
    "media",
    column("id", postgresql.UUID(as_uuid=True)),
    column("kind", String),
    column("status", String),
    column("storage_key", String),
    column("created_at", postgresql.TIMESTAMP()),
    column("scene_group_id", postgresql.UUID(as_uuid=True)),
    column("scene_term_id", postgresql.UUID(as_uuid=True)),
)


def newest_approved_scene_key(
    kind: SceneMediaKind,
    *,
    group_id: ColumnElement[uuid.UUID] | None = None,
    term_id: ColumnElement[uuid.UUID] | None = None,
) -> ScalarSelect[str | None]:
    """The storage key of the target's newest APPROVED image of `kind`, as a
    correlated scalar subquery; exactly one of `group_id`/`term_id`."""
    if (group_id is None) == (term_id is None):
        raise TypeError("exactly one of group_id and term_id")
    target: ColumnElement[Any] = (
        _media.c.scene_group_id == group_id
        if group_id is not None
        else _media.c.scene_term_id == term_id
    )
    return (
        select(_media.c.storage_key)
        .where(target, _media.c.kind == kind, _media.c.status == "APPROVED")
        .order_by(_media.c.created_at.desc(), _media.c.id.desc())
        .limit(1)
        .scalar_subquery()
    )


def has_scene_media(term_id: ColumnElement[uuid.UUID]) -> Exists:
    """Whether the term holds any scene image, in any status."""
    return exists().where(_media.c.scene_term_id == term_id)
