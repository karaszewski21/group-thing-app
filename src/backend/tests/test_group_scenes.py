"""Group scene assignment (`PATCH /api/groups/{id}`): a published template,
an unpublished one only when it is already the current one, `null` falling
back to the admin default, the organizer gate and the `GroupResponse` keys."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.groups.application import circles
from app.scenes.models import SceneCategory, SceneTemplate

GROUP_KEYS = {
    "id",
    "party_id",
    "name",
    "organizer_slug",
    "visibility",
    "default_location",
    "default_capacity",
    "default_price",
    "default_payment_url",
    "default_payment_method",
    "description",
    "created_at",
    "updated_at",
    "term_count",
    "scene_template_id",
    "scene",
}
SCENE_KEYS = {
    "id",
    "name",
    "category",
    "organizer_role",
    "layout",
    "background",
    "background_fit",
    "avatar",
    "dark",
    "is_published",
    "is_user_scene",
}
UNPUBLISHED_MESSAGE = "Wybierz scenę systemową albo jedną ze swoich scen."

_LAYOUT = {
    "total": 2,
    "rest": 0,
    "seat_size": 4.0,
    "organizer": [80.0, 20.0],
    "rest_point": [140.0, 180.0],
    "seats": [[50.0, 100.0], [100.0, 100.0]],
}


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def register(client: AsyncClient, email: str, role: str = "ORGANIZER") -> tuple[str, str]:
    response = await client.post(
        "/api/auth/register", json={"role": role, "email": email, "password": "secret123"}
    )
    assert response.status_code == 201, response.text
    return response.json()["token"], response.json()["party_id"]


async def create_group(client: AsyncClient, token: str, name: str) -> dict[str, Any]:
    response = await client.post("/api/groups/mine", json={"name": name}, headers=auth(token))
    assert response.status_code == 201, response.text
    return dict(response.json())


async def create_template(db_session: AsyncSession, name: str, *, published: bool = True) -> str:
    """A template row written directly (the admin API is tested elsewhere),
    with a background so the resolved scene carries storage URLs."""
    template = SceneTemplate(
        name=name,
        category=SceneCategory.HOME,
        layout=_LAYOUT,
        background_media_key=f"scenes/{uuid.uuid4()}/background",
        is_published=published,
    )
    db_session.add(template)
    await db_session.commit()
    return str(template.id)


async def set_published(db_session: AsyncSession, template_id: str, published: bool) -> None:
    await db_session.execute(
        text("UPDATE scene_templates SET is_published = :published WHERE id = :id"),
        {"id": uuid.UUID(template_id), "published": published},
    )
    await db_session.commit()


async def set_default(db_session: AsyncSession, template_id: str | None) -> None:
    await db_session.execute(
        text("UPDATE app_settings SET default_scene_template_id = :id"),
        {"id": uuid.UUID(template_id) if template_id is not None else None},
    )
    await db_session.commit()


async def patch_scene(
    client: AsyncClient, token: str, group: dict[str, Any], template_id: str | None
) -> Any:
    return await client.patch(
        f"/api/groups/{group['id']}",
        json={"name": group["name"], "scene_template_id": template_id},
        headers=auth(token),
    )


async def test_patchGroup_publishedTemplate_returnsResolvedScene(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "gscene.published@example.com")
    group = await create_group(client, token, "Krąg Sceny")
    template_id = await create_template(db_session, "Ognisko")

    response = await patch_scene(client, token, group, template_id)

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["scene_template_id"] == template_id
    assert set(body["scene"]) == SCENE_KEYS
    assert body["scene"]["id"] == template_id
    assert body["scene"]["background"]["url"]
    fetched = await client.get(f"/api/groups/{group['id']}", headers=auth(token))
    assert set(fetched.json()) == GROUP_KEYS
    assert fetched.json()["scene"]["id"] == template_id


async def test_patchGroup_unpublishedTemplate_400UnlessCurrent(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "gscene.unpublished@example.com")
    group = await create_group(client, token, "Krąg Wycofany")
    draft_id = await create_template(db_session, "Szkic", published=False)
    current_id = await create_template(db_session, "Boisko")

    rejected = await patch_scene(client, token, group, draft_id)
    unknown = await patch_scene(client, token, group, str(uuid.uuid4()))
    assigned = await patch_scene(client, token, group, current_id)
    await set_published(db_session, current_id, False)
    resaved = await patch_scene(client, token, group, current_id)

    assert rejected.status_code == 400
    assert rejected.json()["message"] == UNPUBLISHED_MESSAGE
    assert unknown.status_code == 400
    assert assigned.status_code == 200
    assert resaved.status_code == 200, resaved.text
    assert resaved.json()["scene"]["id"] == current_id
    assert resaved.json()["scene"]["is_published"] is False


async def test_patchGroup_nullScene_fallsBackToAdminDefault(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "gscene.null@example.com")
    group = await create_group(client, token, "Krąg Domyślny")
    own_id = await create_template(db_session, "Własna")
    default_id = await create_template(db_session, "Domyślna")
    assert (await patch_scene(client, token, group, own_id)).status_code == 200

    cleared_without_default = await patch_scene(client, token, group, None)
    await set_default(db_session, default_id)
    listed = await client.get("/api/groups", headers=auth(token))
    omitted = await client.patch(
        f"/api/groups/{group['id']}", json={"name": "Krąg Domyślny"}, headers=auth(token)
    )

    assert cleared_without_default.status_code == 200
    assert cleared_without_default.json()["scene_template_id"] is None
    assert cleared_without_default.json()["scene"] is None
    row = next(row for row in listed.json() if row["id"] == group["id"])
    assert row["scene_template_id"] is None
    assert row["scene"]["id"] == default_id
    assert omitted.json()["scene_template_id"] is None
    assert omitted.json()["scene"]["id"] == default_id


async def test_patchGroup_nonOrganizerScene_returns403(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "gscene.owner@example.com")
    group = await create_group(client, token, "Krąg Cudzy")
    template_id = await create_template(db_session, "Plaża")
    guest_token, _ = await register(client, "gscene.guest@example.com", "GUEST")

    response = await patch_scene(client, guest_token, group, template_id)

    assert response.status_code == 403
    fetched = await client.get(f"/api/groups/{group['id']}", headers=auth(token))
    assert fetched.json()["scene_template_id"] is None


async def test_sceneRoute_afterRemoval_notFound(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "gscene.noroute@example.com")
    group = await create_group(client, token, "Krąg Bez Edytora")
    body = {"layout": _LAYOUT}

    group_put = await client.put(f"/api/groups/{group['id']}/scene", json=body, headers=auth(token))
    term_put = await client.put(f"/api/terms/{uuid.uuid4()}/scene", json=body, headers=auth(token))

    assert group_put.status_code in (404, 405)
    assert term_put.status_code in (404, 405)


async def test_groupScene_keySet_phaseOneShape(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "gscene.keys@example.com")
    group = await create_group(client, token, "Krąg Kluczy")
    template_id = await create_template(db_session, "Klucze")
    assert (await patch_scene(client, token, group, template_id)).status_code == 200

    fetched = await client.get(f"/api/groups/{group['id']}", headers=auth(token))

    scene = fetched.json()["scene"]
    assert set(scene) == SCENE_KEYS
    assert len(scene) == 11
    assert scene["is_user_scene"] is False


async def test_groupScene_ownScene_assignedAndRendered(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "gscene.own@example.com")
    group = await create_group(client, token, "Krąg Mojej Sceny")
    created = await client.post(
        "/api/scenes",
        json={"name": "Moja scena", "category": "HOME", "layout": _LAYOUT},
        headers=auth(token),
    )
    assert created.status_code == 201, created.text
    scene_id = created.json()["id"]

    response = await patch_scene(client, token, group, scene_id)

    assert response.status_code == 200, response.text
    fetched = await client.get(f"/api/groups/{group['id']}", headers=auth(token))
    scene = fetched.json()["scene"]
    assert set(scene) == SCENE_KEYS
    assert scene["id"] == scene_id
    assert scene["is_user_scene"] is True
    assert scene["is_published"] is False


async def test_patchGroupScene_saveCommittedDuringTextCheck_409KeepsConcurrentSave(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    token, _ = await register(client, "gscene.race@example.com")
    group = await create_group(client, token, "Krąg Wyścigu")
    template_id = await create_template(db_session, "Wyścig")
    check_text = circles.check_text

    async def check_then_concurrent_save(*args: Any, **kwargs: Any) -> None:
        await check_text(*args, **kwargs)
        # Another form save lands while the classifier runs (unlocked row).
        await db_session.execute(
            text(
                "UPDATE groups SET name = 'Zapis równoległy',"
                " updated_at = updated_at + interval '1 second' WHERE id = :id"
            ),
            {"id": uuid.UUID(group["id"])},
        )

    monkeypatch.setattr(circles, "check_text", check_then_concurrent_save)

    response = await patch_scene(client, token, group, template_id)

    assert response.status_code == 409, response.text
    monkeypatch.undo()
    fetched = await client.get(f"/api/groups/{group['id']}", headers=auth(token))
    assert fetched.json()["name"] == "Zapis równoległy"
    assert fetched.json()["scene_template_id"] is None


async def create_new_group(
    client: AsyncClient, token: str, name: str, template_id: str | None
) -> Any:
    return await client.post(
        "/api/groups/mine/new",
        json={"name": name, "scene_template_id": template_id},
        headers=auth(token),
    )


async def test_createNewGroup_withOwnOrSystemScene_assigned(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "gscene.create@example.com")
    system_id = await create_template(db_session, "Ognisko")
    own = await client.post(
        "/api/scenes",
        json={"name": "Moja sala", "category": "HOME", "layout": _LAYOUT},
        headers=auth(token),
    )
    assert own.status_code == 201, own.text

    with_system = await create_new_group(client, token, "Krąg Ogniska", system_id)
    with_own = await create_new_group(client, token, "Krąg Sali", own.json()["id"])

    assert with_system.status_code == 201, with_system.text
    assert with_system.json()["scene_template_id"] == system_id
    assert with_system.json()["scene"]["id"] == system_id
    assert with_own.status_code == 201, with_own.text
    assert with_own.json()["scene"]["id"] == own.json()["id"]
    assert with_own.json()["scene"]["is_user_scene"] is True


async def test_createNewGroup_unassignableScene_400AndNoGroup(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "gscene.create.bad@example.com")
    other_token, _ = await register(client, "gscene.create.other@example.com")
    draft_id = await create_template(db_session, "Szkic", published=False)
    foreign = await client.post(
        "/api/scenes",
        json={"name": "Cudza", "category": "HOME", "layout": _LAYOUT},
        headers=auth(other_token),
    )
    assert foreign.status_code == 201, foreign.text

    draft = await create_new_group(client, token, "Krąg Szkicu", draft_id)
    not_mine = await create_new_group(client, token, "Krąg Cudzy", foreign.json()["id"])

    assert draft.status_code == 400
    assert draft.json()["message"] == UNPUBLISHED_MESSAGE
    assert not_mine.status_code == 400
    created = await db_session.scalar(
        text("SELECT count(*) FROM groups WHERE name IN ('Krąg Szkicu', 'Krąg Cudzy')")
    )
    assert created == 0
