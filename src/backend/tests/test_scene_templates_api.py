"""Scene templates admin API and the public list (`app/scenes`): drafts, the
category-ordinal order, Polish 400s, 404, the stale and default-unpublish
409s, ADMIN only, and the published-only public read."""

from __future__ import annotations

import io
import uuid
from typing import Any

from httpx import AsyncClient
from PIL import Image
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.scenes.models import SceneCategory, SceneTemplate
from tests.fake_storage import FakeStorage
from tests.test_category_tree import _admin, _register

BASE = "/api/admin/scene-templates"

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
ADMIN_KEYS = SCENE_KEYS | {
    "sort_order",
    "avatar_uploaded",
    "is_default",
    "created_at",
    "updated_at",
}

LAYOUT: dict[str, Any] = {
    "total": 2,
    "rest": 0,
    "seat_size": 4.0,
    "organizer": [80.0, 20.0],
    "rest_point": [140.0, 180.0],
    "seats": [[50.0, 100.0], [100.0, 100.0]],
}


async def _create(
    client: AsyncClient, headers: dict[str, str], name: str, category: str = "HOME"
) -> dict[str, Any]:
    response = await client.post(
        BASE, json={"name": name, "category": category, "layout": LAYOUT}, headers=headers
    )
    assert response.status_code == 201, response.text
    return dict(response.json())


def _update_body(template: dict[str, Any], **change: Any) -> dict[str, Any]:
    body = {
        key: template[key]
        for key in (
            "name",
            "category",
            "organizer_role",
            "layout",
            "background_fit",
            "dark",
            "is_published",
            "sort_order",
            "updated_at",
        )
    }
    return {**body, **change}


async def _put(
    client: AsyncClient, headers: dict[str, str], template: dict[str, Any], **change: Any
) -> Any:
    return await client.put(
        f"{BASE}/{template['id']}", json=_update_body(template, **change), headers=headers
    )


async def _user_scene(client: AsyncClient, db_session: AsyncSession, email: str) -> str:
    """A scene owned by a freshly registered person, published so only the
    owner filter can hide it."""
    registered = await client.post(
        "/api/auth/register", json={"role": "GUEST", "email": email, "password": "secret123"}
    )
    assert registered.status_code == 201, registered.text
    template = SceneTemplate(
        name="Cudza",
        category=SceneCategory.HOME,
        layout=LAYOUT,
        is_published=True,
        owner_party_id=uuid.UUID(registered.json()["party_id"]),
    )
    db_session.add(template)
    await db_session.commit()
    return str(template.id)


async def _set_default(db_session: AsyncSession, template_id: str | None) -> None:
    await db_session.execute(
        text("UPDATE app_settings SET default_scene_template_id = :id"), {"id": template_id}
    )
    await db_session.commit()


async def test_createTemplate_admin_returns201DraftAdminShape(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "scenes-create@example.com")

    created = await _create(client, headers, "  Ognisko  ", "NEIGHBOURS")

    assert set(created) == ADMIN_KEYS
    assert created["name"] == "Ognisko"
    assert created["category"] == "NEIGHBOURS"
    assert created["layout"] == LAYOUT
    assert (created["is_published"], created["dark"], created["sort_order"]) == (False, False, 0)
    assert created["background"] is None and created["avatar"] is None
    assert (created["avatar_uploaded"], created["is_default"]) == (False, False)
    fetched = await client.get(f"{BASE}/{created['id']}", headers=headers)
    assert fetched.status_code == 200
    assert fetched.json() == created


async def test_listTemplates_admin_bareArrayInCategoryOrdinalOrderWithDefault(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "scenes-list@example.com")
    # Alphabetically KIDS < MARKET < SPORT; the ordinal order is MARKET, KIDS, SPORT.
    trip = await _create(client, headers, "A wyjazd", "SPORT")
    party_b = await _create(client, headers, "B impreza", "KIDS")
    party_a = await _create(client, headers, "A impreza", "KIDS")
    sport = await _create(client, headers, "Z boisko", "MARKET")
    published = await _put(client, headers, party_b, is_published=True)
    assert published.status_code == 200, published.text
    await _set_default(db_session, party_b["id"])

    response = await client.get(BASE, headers=headers)

    assert response.status_code == 200
    body = response.json()
    assert isinstance(body, list)
    ours = [
        t["id"] for t in body if t["id"] in {trip["id"], party_a["id"], party_b["id"], sport["id"]}
    ]
    assert ours == [sport["id"], party_a["id"], party_b["id"], trip["id"]]
    assert {t["id"]: t["is_default"] for t in body}[party_b["id"]] is True
    assert {t["id"]: t["is_default"] for t in body}[party_a["id"]] is False


async def test_putTemplate_errors_polish400_404_stale409_defaultUnpublish409_nonAdmin403(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "scenes-errors@example.com")
    template = await _create(client, headers, "Sala")

    invalid = await _put(client, headers, template, layout={**LAYOUT, "total": 101})
    bad_create = await client.post(
        BASE, json={"name": "X", "category": "BEACH", "layout": LAYOUT}, headers=headers
    )
    missing = await client.get(f"{BASE}/{uuid.uuid4()}", headers=headers)
    saved = await _put(client, headers, template, is_published=True, organizer_role=" Trener ")
    stale = await _put(client, headers, template, name="Inna")
    await _set_default(db_session, template["id"])
    unpublish = await _put(client, headers, saved.json(), is_published=False)
    user = await _register(client, "scenes-user@example.com")
    forbidden = [
        (await client.get(BASE, headers=user)).status_code,
        (await client.post(BASE, json={}, headers=user)).status_code,
        (await _put(client, user, template)).status_code,
    ]

    assert invalid.status_code == 400
    assert invalid.json()["message"] == "Liczba osób musi być od 1 do 100."
    assert bad_create.status_code == 400
    assert bad_create.json()["message"] == "Nieznana kategoria sceny."
    assert missing.status_code == 404
    assert missing.json()["message"] == "Nie znaleziono szablonu sceny."
    assert saved.status_code == 200, saved.text
    assert saved.json()["updated_at"] != template["updated_at"]
    assert saved.json()["organizer_role"] == "Trener"
    assert stale.status_code == 409
    assert stale.json()["message"] == "Ktoś inny zmienił tę scenę. Odśwież stronę."
    assert unpublish.status_code == 409
    assert unpublish.json()["message"] == "To domyślna scena. Najpierw wybierz inną w ustawieniach."
    assert forbidden == [403, 403, 403]


async def test_publicList_anonymous_onlyPublishedWithDefaultId(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "scenes-public@example.com")
    draft = await _create(client, headers, "Szkic")
    shown = await _create(client, headers, "Park", "NEIGHBOURS")
    published = await _put(client, headers, shown, is_published=True)
    assert published.status_code == 200, published.text

    before = await client.get("/api/public/scene-templates")
    await _set_default(db_session, shown["id"])
    after = await client.get("/api/public/scene-templates")

    assert before.status_code == 200
    assert set(before.json()) == {"templates", "default_template_id"}
    assert before.json()["default_template_id"] is None
    ids = [t["id"] for t in before.json()["templates"]]
    assert shown["id"] in ids and draft["id"] not in ids
    assert all(set(t) == SCENE_KEYS and t["is_published"] for t in before.json()["templates"])
    assert after.json()["default_template_id"] == shown["id"]


async def test_adminAndPublicLists_userScene_absent(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _admin(client, db_session, "scenes-user-lists@example.com")
    system = await _create(client, headers, "Systemowa")
    assert (await _put(client, headers, system, is_published=True)).status_code == 200
    user_scene_id = await _user_scene(client, db_session, "scenes-user-lists-owner@example.com")

    admin_list = await client.get(BASE, headers=headers)
    public_list = await client.get("/api/public/scene-templates")

    admin_ids = {t["id"] for t in admin_list.json()}
    public_ids = {t["id"] for t in public_list.json()["templates"]}
    assert system["id"] in admin_ids and system["id"] in public_ids
    assert user_scene_id not in admin_ids
    assert user_scene_id not in public_ids
    assert all(t["is_user_scene"] is False for t in admin_list.json())


async def test_adminGetPutUpload_userSceneId_notFound(
    client: AsyncClient, db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    headers = await _admin(client, db_session, "scenes-user-404@example.com")
    system = await _create(client, headers, "Wzorzec")
    user_scene_id = await _user_scene(client, db_session, "scenes-user-404-owner@example.com")
    url = f"{BASE}/{user_scene_id}"
    png = io.BytesIO()
    Image.new("RGB", (20, 20), (10, 30, 90)).save(png, "PNG")
    image = {"file": ("s.png", png.getvalue(), "image/png")}

    responses = [
        await client.get(url, headers=headers),
        await client.put(url, json=_update_body(system), headers=headers),
        await client.post(f"{url}/background", files=image, headers=headers),
        await client.post(f"{url}/avatar", files=image, headers=headers),
        await client.delete(f"{url}/avatar", headers=headers),
    ]

    assert [response.status_code for response in responses] == [404] * 5
    assert {response.json()["message"] for response in responses} == {
        "Nie znaleziono szablonu sceny."
    }
    assert fake_storage.objects == {}
