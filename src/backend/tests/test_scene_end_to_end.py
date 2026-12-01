"""End-to-end scene customization over HTTP: the organizer's editor writes,
the public term view, an admin takedown with the template fallback, a term
copy that survives its group's takedown (accepted risk M5), the PRIVATE gate
on the organizer's own write responses and the search tiles a non-member of
a PRIVATE group gets."""

from __future__ import annotations

import json
import uuid
from typing import Any

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.media.models import Media
from tests.test_group_scenes import auth, register
from tests.test_moderation import _admin_headers
from tests.test_organizer_scene_api import (
    OWN_FIT,
    _create_term,
    _file,
    _organizer_group,
    _put_body,
    _scene_url,
)
from tests.test_scene_privacy import _private_customized_group, url


async def _reject(client: AsyncClient, admin: dict[str, str], media_id: str) -> None:
    response = await client.post(
        "/api/moderation/decisions",
        json={"subject_type": "MEDIA", "subject_id": media_id, "outcome": "REJECTED"},
        headers=admin,
    )
    assert response.status_code == 204, response.text


async def _public_term_scene(client: AsyncClient, group_id: str, term_id: str) -> dict[str, Any]:
    response = await client.get(f"/api/public/groups/{group_id}?term_id={term_id}")
    assert response.status_code == 200, response.text
    return dict(response.json()["term"]["scene"])


async def test_groupFlow_putUploadTakedown_templateBackgroundOwnLayout_rejectedForOrganizer(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, group, _ = await _organizer_group(client, db_session, "see")
    term_id = await _create_term(client, token, group["id"])
    path = _scene_url("groups", group["id"])
    uploaded = await client.post(f"{path}/background", files=_file(21), headers=auth(token))
    assert uploaded.status_code == 200, uploaded.text
    saved = await client.put(
        path, json=_put_body(uploaded.json()["scene_updated_at"]), headers=auth(token)
    )
    assert saved.status_code == 200, saved.text
    own_url = uploaded.json()["background"]["url"]
    template_url = saved.json()["template"]["background"]["url"]
    assert own_url != template_url

    shown = await _public_term_scene(client, group["id"], term_id)

    assert shown["background"]["url"] == own_url
    assert (shown["background_fit"], shown["background_dim"]) == (OWN_FIT, 40)
    assert shown["layout"]["seat_size"] == 6.0
    assert shown["customized"] is True

    admin = await _admin_headers(client, db_session, "see.admin@example.com")
    await _reject(client, admin, uploaded.json()["background"]["id"])

    fallback = await _public_term_scene(client, group["id"], term_id)
    editor = await client.get(path, headers=auth(token))

    assert fallback["background"]["url"] == template_url
    assert fallback["background_dim"] == 0
    assert fallback["layout"]["seat_size"] == 6.0
    assert fallback["customized"] is True
    assert editor.status_code == 200, editor.text
    assert editor.json()["background"]["status"] == "REJECTED"
    assert editor.json()["layout_customized"] is True


async def test_termCopy_survivesGroupTakedown_rejectedSeparately(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, group, _ = await _organizer_group(client, db_session, "sem")
    term_id = await _create_term(client, token, group["id"])
    group_bg = await client.post(
        _scene_url("groups", group["id"], "/background"), files=_file(22), headers=auth(token)
    )
    assert group_bg.status_code == 200, group_bg.text
    copied = await client.put(
        _scene_url("terms", term_id), json=_put_body(None, dim=20), headers=auth(token)
    )
    assert copied.status_code == 200, copied.text
    term_bg = copied.json()["background"]
    assert term_bg["id"] != group_bg.json()["background"]["id"]
    template_url = copied.json()["template"]["background"]["url"]

    admin = await _admin_headers(client, db_session, "sem.admin@example.com")
    await _reject(client, admin, group_bg.json()["background"]["id"])

    group_view = await client.get(f"/api/groups/{group['id']}", headers=auth(token))
    term_scene = await _public_term_scene(client, group["id"], term_id)
    term_editor = await client.get(_scene_url("terms", term_id), headers=auth(token))

    assert group_view.json()["scene"]["background"]["url"] == template_url
    assert term_scene["background"]["url"] == term_bg["url"]
    assert term_scene["background_dim"] == 20
    assert term_editor.json()["background"]["status"] == "APPROVED"
    term_row = await db_session.scalar(
        select(Media)
        .where(Media.id == uuid.UUID(term_bg["id"]))
        .execution_options(populate_existing=True)
    )
    assert term_row is not None and term_row.status == "APPROVED"


async def test_privateGroup_organizerWriteResponses_carryOwnImages(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, group_id, _, term_id = await _private_customized_group(client, db_session, "sew")
    group = (await client.get(f"/api/groups/{group_id}", headers=auth(token))).json()

    patched_group = await client.patch(
        f"/api/groups/{group_id}", json={"name": group["name"]}, headers=auth(token)
    )
    created_term = await client.post(
        "/api/terms",
        json={
            "group_id": group_id,
            "occurs_on": "2099-01-05T18:00:00",
            "location_id": (await client.get(f"/api/terms/{term_id}", headers=auth(token))).json()[
                "location"
            ]["id"],
        },
        headers=auth(token),
    )
    patched_term = await client.patch(
        f"/api/terms/{term_id}", json={"description": "Opis"}, headers=auth(token)
    )

    for response in (patched_group, created_term, patched_term):
        assert response.status_code in (200, 201), response.text
        scene = response.json()["scene"]
        assert scene["background"]["url"] == url("media/sew/bg")
        assert scene["avatar"]["url"] == url("media/sew/av")
        assert scene["background_dim"] == 40


async def test_privateGroup_nonMemberSearch_neverCarriesOwnImageKeys(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    organizer, _, _, _ = await _private_customized_group(client, db_session, "ses")
    outsider, _ = await register(client, "ses.outsider@example.com", "GUEST")
    own = await client.get(
        "/api/public/search?mode=events&q=ses&scope=mine", headers=auth(organizer)
    )
    assert "media/ses/av" in json.dumps(own.json())

    responses = [
        await client.get("/api/public/search?mode=events&q=ses"),
        await client.get("/api/public/search?mode=events"),
        await client.get("/api/public/search?mode=events&q=ses&scope=all", headers=auth(outsider)),
        await client.get("/api/public/search?mode=events&scope=all", headers=auth(outsider)),
    ]

    for response in responses:
        assert response.status_code == 200, response.text
        assert "media/ses" not in json.dumps(response.json())
