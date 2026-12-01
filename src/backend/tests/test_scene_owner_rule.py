"""The scene owner rule (`app/scenes/queries.py`): the response built from a
row's template and owner columns (custom layout, own background with its fit
and dim, the own-then-template avatar chain, template-less custom scenes,
`customized`), and `owner_scene_columns` in SQL (the term owns its scene with
its own template, layout or scene media; only APPROVED media; the visibility
gate; the dim only with an own background)."""

from __future__ import annotations

import json
import uuid
from datetime import datetime
from typing import Any, cast

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.groups.models import Group, Term
from app.scenes import queries
from app.storage.service import ObjectStorage

_TEMPLATE_LAYOUT: dict[str, Any] = {
    "total": 2,
    "rest": 0,
    "seat_size": 4.0,
    "organizer": [80.0, 20.0],
    "rest_point": [140.0, 180.0],
    "seats": [[50.0, 100.0], [100.0, 100.0]],
}
_CUSTOM_LAYOUT: dict[str, Any] = {**_TEMPLATE_LAYOUT, "seat_size": 6.0}
_TEMPLATE_FIT = {"zoom": 1.5, "x": 0.5, "y": 0.0}
_OWN_FIT = {"zoom": 2.0, "x": -0.5, "y": 0.25}


class _Storage:
    def public_url(self, key: str) -> str:
        return f"https://cdn.test/{key}"


_STORAGE = cast(ObjectStorage, _Storage())


def _row(**change: Any) -> dict[str, Any]:
    """A row with a light template (background, fit, no avatar) and no
    customization."""
    base: dict[str, Any] = {
        "scene_id": uuid.uuid4(),
        "scene_name": "Ognisko",
        "scene_category": "BASIC",
        "scene_organizer_role": "Prowadzący",
        "scene_layout": _TEMPLATE_LAYOUT,
        "scene_background_media_key": "scenes/t/background/1",
        "scene_background_fit": _TEMPLATE_FIT,
        "scene_avatar_media_key": None,
        "scene_dark": True,
        "scene_is_published": True,
        "scene_custom_layout": None,
        "scene_own_background_key": None,
        "scene_own_background_fit": None,
        "scene_own_background_dim": 0,
        "scene_own_avatar_key": None,
    }
    return {**base, **change}


def _url(prefix: str) -> str:
    return f"https://cdn.test/{prefix}/w1600.webp"


def test_sceneFromRow_customLayoutAndOwnBackground_overrideTemplateWithFitAndDim() -> None:
    plain = queries.scene_response_from_row(_row(), _STORAGE)
    custom = queries.scene_response_from_row(
        _row(
            scene_custom_layout=_CUSTOM_LAYOUT,
            scene_own_background_key="media/p/bg",
            scene_own_background_fit=_OWN_FIT,
            scene_own_background_dim=30,
        ),
        _STORAGE,
    )

    assert plain is not None and custom is not None
    assert plain.layout.seat_size == 4.0
    assert plain.background is not None and plain.background.url == _url("scenes/t/background/1")
    assert plain.background_fit is not None and plain.background_fit.zoom == 1.5
    assert (plain.background_dim, plain.customized) == (0, False)
    assert custom.layout.seat_size == 6.0
    assert custom.background is not None and custom.background.url == _url("media/p/bg")
    assert custom.background_fit is not None and custom.background_fit.model_dump() == _OWN_FIT
    assert (custom.background_dim, custom.customized) == (30, True)
    assert custom.id is not None
    assert (custom.name, custom.category, custom.dark) == ("Ognisko", "BASIC", True)


def test_sceneFromRow_ownBackgroundWithoutFit_ownDefaultFitNotTemplates() -> None:
    scene = queries.scene_response_from_row(
        _row(scene_own_background_key="media/p/bg", scene_own_background_dim=12), _STORAGE
    )

    assert scene is not None
    assert scene.background_fit is None
    assert scene.background_dim == 12
    assert scene.customized is True


def test_sceneFromRow_avatarChain_ownAvatarThenOwnBackgroundThenTemplate() -> None:
    own_avatar = queries.scene_response_from_row(
        _row(
            scene_own_avatar_key="media/p/av",
            scene_own_background_key="media/p/bg",
            scene_own_background_fit=_OWN_FIT,
            scene_avatar_media_key="scenes/t/avatar/1",
        ),
        _STORAGE,
    )
    own_background = queries.scene_response_from_row(
        _row(
            scene_own_background_key="media/p/bg",
            scene_own_background_fit=_OWN_FIT,
            scene_avatar_media_key="scenes/t/avatar/1",
        ),
        _STORAGE,
    )
    template_avatar = queries.scene_response_from_row(
        _row(scene_avatar_media_key="scenes/t/avatar/1"), _STORAGE
    )
    template_background = queries.scene_response_from_row(_row(), _STORAGE)

    assert own_avatar is not None and own_avatar.avatar is not None
    assert (own_avatar.avatar.url, own_avatar.avatar.fit) == (_url("media/p/av"), None)
    assert own_background is not None and own_background.avatar is not None
    assert own_background.avatar.url == _url("media/p/bg")
    assert own_background.avatar.fit is not None
    assert own_background.avatar.fit.model_dump() == _OWN_FIT
    assert template_avatar is not None and template_avatar.avatar is not None
    assert template_avatar.avatar.url == _url("scenes/t/avatar/1")
    assert template_background is not None and template_background.avatar is not None
    assert template_background.avatar.url == _url("scenes/t/background/1")
    assert template_background.avatar.fit is not None
    assert template_background.avatar.fit.model_dump() == _TEMPLATE_FIT


def test_sceneFromRow_withoutTemplate_customSceneOrNone() -> None:
    no_template = {
        "scene_id": None,
        "scene_name": None,
        "scene_category": None,
        "scene_organizer_role": None,
        "scene_layout": None,
        "scene_background_media_key": None,
        "scene_background_fit": None,
        "scene_avatar_media_key": None,
        "scene_dark": None,
        "scene_is_published": None,
    }
    custom = queries.scene_response_from_row(
        _row(**no_template, scene_custom_layout=_CUSTOM_LAYOUT), _STORAGE
    )
    only_avatar = queries.scene_response_from_row(
        _row(**no_template, scene_own_avatar_key="media/p/av"), _STORAGE
    )

    assert custom is not None
    assert (custom.id, custom.name, custom.category, custom.organizer_role) == (
        None,
        None,
        None,
        None,
    )
    assert (custom.dark, custom.is_published, custom.customized) == (False, False, True)
    assert custom.layout.seat_size == 6.0
    assert (custom.background, custom.background_fit, custom.avatar) == (None, None, None)
    assert custom.background_dim == 0
    assert only_avatar is None


def test_sceneFromRow_ownImageHiddenOrNoStorage_customizedFollowsShownImages() -> None:
    hidden = queries.scene_response_from_row(_row(scene_own_background_fit=_OWN_FIT), _STORAGE)
    shown_avatar = queries.scene_response_from_row(
        _row(scene_own_avatar_key="media/p/av"), _STORAGE
    )
    no_storage = queries.scene_response_from_row(
        _row(scene_own_background_key="media/p/bg", scene_own_background_dim=30), None
    )

    assert hidden is not None and hidden.customized is False
    assert hidden.background_fit is not None and hidden.background_fit.model_dump() == _TEMPLATE_FIT
    assert shown_avatar is not None and shown_avatar.customized is True
    assert no_storage is not None
    assert (no_storage.background, no_storage.avatar, no_storage.customized) == (None, None, False)
    assert no_storage.background_dim == 0


async def _seed(db_session: AsyncSession) -> dict[str, uuid.UUID]:
    ids = {name: uuid.uuid4() for name in ("party", "user", "group", "pinned", "custom", "media")}
    ids["inheriting"] = uuid.uuid4()
    ids["template"] = uuid.uuid4()
    statements = [
        (
            "INSERT INTO parties (id, party_type, active, created_at, updated_at) "
            "VALUES (:party, 'ORGANIZATION', true, now(), now())",
            {"party": ids["party"]},
        ),
        (
            "INSERT INTO users (id, username, password_hash, created_at, updated_at) "
            "VALUES (:user, :name, 'x', now(), now())",
            {"user": ids["user"], "name": f"owner-rule-{ids['user'].hex[:12]}"},
        ),
        (
            "INSERT INTO scene_templates (id, name, category, layout, is_published, dark, "
            "sort_order, created_at, updated_at) "
            "VALUES (:id, 'Ognisko', 'BASIC', CAST(:layout AS jsonb), true, false, 0, "
            "now(), now())",
            {"id": ids["template"], "layout": _json(_TEMPLATE_LAYOUT)},
        ),
        (
            "INSERT INTO groups (id, party_id, name, visibility, custom_layout, "
            "custom_background_fit, created_at, updated_at) "
            "VALUES (:group, :party, 'Krąg reguły', 'PUBLIC', CAST(:layout AS jsonb), "
            "CAST(:fit AS jsonb), now(), now())",
            {
                "group": ids["group"],
                "party": ids["party"],
                "layout": _json(_CUSTOM_LAYOUT),
                "fit": _json(_OWN_FIT),
            },
        ),
    ]
    for term, template in (
        ("inheriting", None),
        ("pinned", ids["template"]),
        ("custom", None),
        ("media", None),
    ):
        statements.append(
            (
                "INSERT INTO terms (id, circle_group_id, occurs_on, scene_template_id, "
                "custom_layout, custom_background_dim, created_at, updated_at) "
                "VALUES (:term, :group, now(), :template, CAST(:layout AS jsonb), :dim, "
                "now(), now())",
                {
                    "term": ids[term],
                    "group": ids["group"],
                    "template": template,
                    "layout": _json(_TEMPLATE_LAYOUT) if term == "custom" else None,
                    "dim": 45 if term == "media" else None,
                },
            )
        )
    media = (
        "INSERT INTO media (owner_party_id, kind, storage_key, size_bytes, content_sha256, "
        "status, uploaded_by_user_id, scene_group_id, scene_term_id, created_at, updated_at) "
        "VALUES (:party, :kind, :key, 1, :sha, :status, :user, :group, :term, :at, now())"
    )
    for kind, key, status, group, term, at in (
        (
            "SCENE_BACKGROUND",
            "media/g/bg-old",
            "APPROVED",
            ids["group"],
            None,
            datetime(2026, 1, 1),
        ),
        (
            "SCENE_BACKGROUND",
            "media/g/bg-new",
            "APPROVED",
            ids["group"],
            None,
            datetime(2026, 2, 1),
        ),
        (
            "SCENE_AVATAR",
            "media/g/av-rejected",
            "REJECTED",
            ids["group"],
            None,
            datetime(2026, 3, 1),
        ),
        ("SCENE_AVATAR", "media/t/av-pending", "PENDING", None, ids["media"], datetime(2026, 3, 1)),
    ):
        statements.append(
            (
                media,
                {
                    "party": ids["party"],
                    "user": ids["user"],
                    "kind": kind,
                    "key": key,
                    "sha": uuid.uuid4().hex * 2,
                    "status": status,
                    "group": group,
                    "term": term,
                    "at": at,
                },
            )
        )
    for statement, params in statements:
        await db_session.execute(text(statement), params)
    await db_session.commit()
    return ids


def _json(value: Any) -> str:
    return json.dumps(value)


async def test_ownerSceneColumns_termOwnerRuleApprovedMediaAndVisibility(
    db_session: AsyncSession,
) -> None:
    ids = await _seed(db_session)

    async def owner_rows(visible: bool) -> dict[uuid.UUID, Any]:
        rows = await db_session.execute(
            select(Term.id, *queries.owner_scene_columns(Group, Term, visible))
            .join(Group, Group.id == Term.circle_group_id)
            .where(Term.circle_group_id == ids["group"])
        )
        return {row.id: row for row in rows}

    async def group_row() -> Any:
        return (
            await db_session.execute(
                select(*queries.owner_scene_columns(Group, None, True)).where(
                    Group.id == ids["group"]
                )
            )
        ).one()

    shown, hidden, group = await owner_rows(True), await owner_rows(False), await group_row()

    inheriting = shown[ids["inheriting"]]
    assert inheriting.scene_custom_layout == _CUSTOM_LAYOUT
    assert inheriting.scene_own_background_key == "media/g/bg-new"
    assert inheriting.scene_own_background_fit == _OWN_FIT
    assert inheriting.scene_own_background_dim == 30
    assert inheriting.scene_own_avatar_key is None
    for owning in ("pinned", "custom", "media"):
        row = shown[ids[owning]]
        assert row.scene_own_background_key is None
        assert row.scene_own_background_fit is None
        assert row.scene_own_background_dim == 0
        assert row.scene_own_avatar_key is None
    assert shown[ids["pinned"]].scene_custom_layout is None
    assert shown[ids["custom"]].scene_custom_layout == _TEMPLATE_LAYOUT
    assert shown[ids["media"]].scene_custom_layout is None
    hidden_inheriting = hidden[ids["inheriting"]]
    assert hidden_inheriting.scene_custom_layout == _CUSTOM_LAYOUT
    assert (hidden_inheriting.scene_own_background_key, hidden_inheriting.scene_own_avatar_key) == (
        None,
        None,
    )
    assert hidden_inheriting.scene_own_background_dim == 0
    assert (group.scene_own_background_key, group.scene_own_background_dim) == (
        "media/g/bg-new",
        30,
    )
    assert group.scene_custom_layout == _CUSTOM_LAYOUT
