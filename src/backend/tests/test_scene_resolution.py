"""How an organizer's scene resolves against templates: a term's first
scene write pins the effective template and copies its group's scene, an
admin template edit leaves a custom layout alone, and the group/term
PATCH rules (R6): a different template clears only the custom layout, an
explicit `null` on a term that owns its scene is the full „Jak w grupie”
reset, and the party lock → row lock → test order survives a racing scene
PUT (audit M4)."""

from __future__ import annotations

import json
import uuid
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.groups.infrastructure import media_acl
from app.groups.models import Group, Term
from tests.conftest import count_queries
from tests.fake_storage import FakeStorage
from tests.test_group_scenes import auth, create_template
from tests.test_organizer_scene_api import (
    CUSTOM_LAYOUT,
    OWN_FIT,
    _create_term,
    _deleted_keys,
    _file,
    _organizer_group,
    _put_body,
    _scene_media,
    _scene_url,
)


async def _group(db: AsyncSession, group_id: str) -> Group:
    row = await db.scalar(
        select(Group)
        .where(Group.id == uuid.UUID(group_id))
        .execution_options(populate_existing=True)
    )
    assert row is not None
    return row


async def _term(db: AsyncSession, term_id: str) -> Term:
    row = await db.scalar(
        select(Term).where(Term.id == uuid.UUID(term_id)).execution_options(populate_existing=True)
    )
    assert row is not None
    return row


async def _customize(client: AsyncClient, token: str, target: str, target_id: str) -> Any:
    """Own background and avatar, then the custom layout, fit and dim 40;
    returns the final editor state."""
    path = _scene_url(target, target_id)
    for slot, seed in (("background", 11), ("avatar", 12)):
        uploaded = await client.post(f"{path}/{slot}", files=_file(seed), headers=auth(token))
        assert uploaded.status_code == 200, uploaded.text
    state = (await client.get(path, headers=auth(token))).json()
    saved = await client.put(path, json=_put_body(state["scene_updated_at"]), headers=auth(token))
    assert saved.status_code == 200, saved.text
    return saved.json()


def _index(statements: list[str], table: str, lock: str) -> int:
    matches = [i for i, sql in enumerate(statements) if f"FROM {table}" in sql and lock in sql]
    assert matches, f"no {lock} on {table}"
    return matches[0]


def _party_locks(statements: list[str]) -> list[str]:
    return [sql for sql in statements if "FROM parties" in sql and "FOR NO KEY UPDATE" in sql]


async def test_termFirstWrite_pinsEffectiveTemplate_copiesSceneAsNewFiles_groupUnchanged(
    client: AsyncClient, db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    token, group, template_id = await _organizer_group(client, db_session, "rsa")
    group_state = await _customize(client, token, "groups", group["id"])
    group_keys = {
        (row.kind, row.large_key) for row in await _scene_media(db_session, group_id=group["id"])
    }
    put_term = await _create_term(client, token, group["id"])
    avatar_term = await _create_term(client, token, group["id"])

    saved = await client.put(
        _scene_url("terms", put_term), json=_put_body(None, dim=55), headers=auth(token)
    )
    removed = await client.delete(_scene_url("terms", avatar_term, "/avatar"), headers=auth(token))

    assert saved.status_code == 200, saved.text
    assert (saved.json()["inherits"], saved.json()["template"]["id"]) == (False, template_id)
    assert saved.json()["background_dim"] == 55
    copies = await _scene_media(db_session, term_id=put_term)
    assert {row.kind for row in copies} == {"SCENE_BACKGROUND", "SCENE_AVATAR"}
    for row in copies:
        assert row.status == "APPROVED"
        assert (row.kind, row.large_key) not in group_keys
        assert fake_storage.objects[row.large_key].public is True
    assert str((await _term(db_session, put_term)).scene_template_id) == template_id
    assert removed.status_code == 200, removed.text
    copied = removed.json()
    assert copied["layout"] == group_state["layout"]
    assert (copied["background_fit"], copied["background_dim"]) == (OWN_FIT, 40)
    assert (copied["avatar"], copied["background"]["status"]) == (None, "APPROVED")
    after = await client.get(_scene_url("groups", group["id"]), headers=auth(token))
    assert after.json() == group_state
    assert {
        (row.kind, row.large_key) for row in await _scene_media(db_session, group_id=group["id"])
    } == group_keys


async def test_adminTemplateLayoutEdit_leavesCustomLayoutUnchanged(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, group, template_id = await _organizer_group(client, db_session, "rsb")
    customized = await client.put(
        _scene_url("groups", group["id"]), json=_put_body(None), headers=auth(token)
    )
    assert customized.status_code == 200, customized.text
    edited_layout = {**CUSTOM_LAYOUT, "seat_size": 9.0, "seats": [[30.0, 90.0]], "total": 1}
    await db_session.execute(
        text("UPDATE scene_templates SET layout = CAST(:layout AS jsonb) WHERE id = :id"),
        {"id": uuid.UUID(template_id), "layout": json.dumps(edited_layout)},
    )
    await db_session.commit()

    state = await client.get(_scene_url("groups", group["id"]), headers=auth(token))

    assert state.json()["template"]["layout"]["seat_size"] == 9.0
    assert state.json()["layout"] == customized.json()["layout"]
    assert state.json()["layout"]["seat_size"] == 6.0
    assert state.json()["layout_customized"] is True


async def test_patchGroup_differentTemplate_clearsOnlyLayout_equalValueTakesNoPartyLock(
    client: AsyncClient, db_session: AsyncSession, engine: AsyncEngine
) -> None:
    token, group, template_id = await _organizer_group(client, db_session, "rsc")
    customized = await _customize(client, token, "groups", group["id"])
    other_id = await create_template(db_session, "Inny rsc")
    body = {"name": group["name"], "scene_template_id": template_id}

    with count_queries(engine) as statements:
        equal = await client.patch(f"/api/groups/{group['id']}", json=body, headers=auth(token))
    assert equal.status_code == 200, equal.text
    assert _party_locks(statements) == []
    assert (await _group(db_session, group["id"])).custom_layout is not None

    changed = await client.patch(
        f"/api/groups/{group['id']}",
        json={**body, "scene_template_id": other_id},
        headers=auth(token),
    )

    assert changed.status_code == 200, changed.text
    row = await _group(db_session, group["id"])
    assert str(row.scene_template_id) == other_id
    assert row.custom_layout is None
    assert (row.custom_background_fit, row.custom_background_dim) == (OWN_FIT, 40)
    assert row.scene_updated_at is not None
    state = (await client.get(_scene_url("groups", group["id"]), headers=auth(token))).json()
    assert state["scene_updated_at"] != customized["scene_updated_at"]
    assert state["layout_customized"] is False
    assert state["background"]["id"] == customized["background"]["id"]
    assert state["avatar"]["id"] == customized["avatar"]["id"]


async def test_patchTerm_differentTemplate_clearsOnlyLayout(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, group, template_id = await _organizer_group(client, db_session, "rsd")
    term_id = await _create_term(client, token, group["id"])
    customized = await _customize(client, token, "terms", term_id)
    other_id = await create_template(db_session, "Inny rsd")

    same = await client.patch(
        f"/api/terms/{term_id}", json={"scene_template_id": template_id}, headers=auth(token)
    )
    assert (await _term(db_session, term_id)).custom_layout is not None
    changed = await client.patch(
        f"/api/terms/{term_id}", json={"scene_template_id": other_id}, headers=auth(token)
    )

    assert same.status_code == 200, same.text
    assert changed.status_code == 200, changed.text
    assert changed.json()["scene_template_id"] == other_id
    row = await _term(db_session, term_id)
    assert row.custom_layout is None
    assert (row.custom_background_fit, row.custom_background_dim) == (OWN_FIT, 40)
    state = (await client.get(_scene_url("terms", term_id), headers=auth(token))).json()
    assert state["inherits"] is False
    assert state["layout_customized"] is False
    assert state["scene_updated_at"] != customized["scene_updated_at"]
    assert state["background"]["id"] == customized["background"]["id"]
    assert state["avatar"]["id"] == customized["avatar"]["id"]


async def test_patchTermNull_ownedScene_fullReset_inheritingTermUnaffected(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, group, template_id = await _organizer_group(client, db_session, "rse")
    owned = await _create_term(client, token, group["id"])
    inheriting = await _create_term(client, token, group["id"])
    await _customize(client, token, "terms", owned)
    own_keys = {
        key
        for row in await _scene_media(db_session, term_id=owned)
        for key in (row.large_key, row.thumb_key)
    }
    group_before = (await client.get(_scene_url("groups", group["id"]), headers=auth(token))).json()

    reset = await client.patch(
        f"/api/terms/{owned}", json={"scene_template_id": None}, headers=auth(token)
    )
    untouched = await client.patch(
        f"/api/terms/{inheriting}", json={"scene_template_id": None}, headers=auth(token)
    )

    assert reset.status_code == 200, reset.text
    assert reset.json()["scene_template_id"] is None
    assert reset.json()["scene"]["id"] == template_id
    row = await _term(db_session, owned)
    assert (row.scene_template_id, row.custom_layout) == (None, None)
    assert (row.custom_background_fit, row.custom_background_dim) == (None, None)
    assert row.scene_updated_at is None
    assert await _scene_media(db_session, term_id=owned) == []
    assert own_keys <= await _deleted_keys(db_session)
    state = (await client.get(_scene_url("terms", owned), headers=auth(token))).json()
    assert (state["inherits"], state["scene_updated_at"]) == (True, None)
    assert untouched.status_code == 200, untouched.text
    inheriting_row = await _term(db_session, inheriting)
    assert (inheriting_row.scene_template_id, inheriting_row.scene_updated_at) == (None, None)
    group_after = (await client.get(_scene_url("groups", group["id"]), headers=auth(token))).json()
    assert group_after == group_before


async def test_patchGroup_scenePutCommitsBeforeLock_layoutStillCleared(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    token, group, _ = await _organizer_group(client, db_session, "rsf")
    other_id = await create_template(db_session, "Inny rsf")
    original_lock = media_acl.lock_owner

    async def put_lands_first(db: AsyncSession, owner_party_id: uuid.UUID) -> None:
        await db.execute(
            update(Group)
            .where(Group.id == uuid.UUID(group["id"]))
            .values(custom_layout=CUSTOM_LAYOUT, scene_updated_at=text("now()"))
            .execution_options(synchronize_session=False)
        )
        await original_lock(db, owner_party_id)

    monkeypatch.setattr(media_acl, "lock_owner", put_lands_first)
    assert (await _group(db_session, group["id"])).custom_layout is None

    changed = await client.patch(
        f"/api/groups/{group['id']}",
        json={"name": group["name"], "scene_template_id": other_id},
        headers=auth(token),
    )

    assert changed.status_code == 200, changed.text
    row = await _group(db_session, group["id"])
    assert str(row.scene_template_id) == other_id
    assert row.custom_layout is None


async def test_patchNewTemplate_locksPartyThenRowThenTemplateForShare(
    client: AsyncClient, db_session: AsyncSession, engine: AsyncEngine
) -> None:
    token, group, _ = await _organizer_group(client, db_session, "rsg")
    term_id = await _create_term(client, token, group["id"])
    group_target = await create_template(db_session, "Grupa rsg")
    term_target = await create_template(db_session, "Termin rsg")

    with count_queries(engine) as group_statements:
        group_patch = await client.patch(
            f"/api/groups/{group['id']}",
            json={"name": group["name"], "scene_template_id": group_target},
            headers=auth(token),
        )
    with count_queries(engine) as term_statements:
        term_patch = await client.patch(
            f"/api/terms/{term_id}", json={"scene_template_id": term_target}, headers=auth(token)
        )

    assert group_patch.status_code == 200, group_patch.text
    assert term_patch.status_code == 200, term_patch.text
    for statements, table in ((group_statements, "groups"), (term_statements, "terms")):
        party = _index(statements, "parties", "FOR NO KEY UPDATE")
        target_row = _index(statements, table, "FOR NO KEY UPDATE")
        template = _index(statements, "scene_templates", "FOR SHARE")
        assert party < target_row < template
