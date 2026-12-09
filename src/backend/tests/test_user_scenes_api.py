"""The caller's own scene library `/api/scenes`: an owned unpublished draft,
the list with usage counts and the limit at a constant statement count,
404 for foreign and system ids, the PUT token and the refused admin-only
fields, the text check, the caller's plan limit (`plans.max_user_scenes`:
USER 3, an Organization owner 10) with its Polish 409s and the race-safe
cap under two concurrent creates."""

from __future__ import annotations

import asyncio
import uuid
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, func, select, text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.core.errors import BusinessConflictException, TextModerationRejected
from app.party.models import Party, PartyType
from app.plans.models import PlanCode
from app.scenes import service
from app.scenes.infrastructure import moderation_acl
from app.scenes.models import SceneCategory, SceneTemplate
from app.scenes.schemas import CreateSceneTemplateRequest
from tests.conftest import count_queries, set_plan_limits
from tests.test_group_scenes import auth, create_group, create_template, register
from tests.test_scene_templates_api import LAYOUT, SCENE_KEYS
from tests.test_term_scenes import _create_term

BASE = "/api/scenes"
NOT_FOUND = "Nie znaleziono sceny."
CHANGED = "Ktoś inny zmienił tę scenę. Odśwież stronę."
DISABLED = "Dodawanie własnych scen jest wyłączone."

# Principal and profile reads, the plan (USER 2 statements) and the list.
LIST_STATEMENTS_USER = 5

MY_KEYS = SCENE_KEYS | {"blocked", "avatar_uploaded", "usage", "created_at", "updated_at"}


async def _create(client: AsyncClient, token: str, name: str) -> Any:
    return await client.post(
        BASE, json={"name": name, "category": "BASIC", "layout": LAYOUT}, headers=auth(token)
    )


async def _created(client: AsyncClient, token: str, name: str) -> dict[str, Any]:
    response = await _create(client, token, name)
    assert response.status_code == 201, response.text
    return dict(response.json())


def _put_body(scene: dict[str, Any], **change: Any) -> dict[str, Any]:
    keys = ("name", "category", "organizer_role", "layout", "background_fit", "dark", "updated_at")
    return {**{key: scene[key] for key in keys}, **change}


async def _set_limit(db_session: AsyncSession, limit: int) -> None:
    await set_plan_limits(db_session, PlanCode.USER, scenes=limit)


async def _assign(db_session: AsyncSession, table: str, row_id: str, scene_id: str) -> None:
    """By SQL: the owner-aware assignability is tested on its own."""
    await db_session.execute(
        text(f"UPDATE {table} SET scene_template_id = :scene WHERE id = :id"),
        {"scene": uuid.UUID(scene_id), "id": uuid.UUID(row_id)},
    )
    await db_session.commit()


async def test_createScene_loggedIn_201OwnedUnpublishedNoMedia(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, party_id = await register(client, "uscene.create@example.com", "GUEST")

    response = await _create(client, token, "  Moja scena ")

    assert response.status_code == 201, response.text
    body = response.json()
    assert set(body) == MY_KEYS
    assert body["name"] == "Moja scena"
    assert body["is_published"] is False
    assert body["is_user_scene"] is True
    assert body["blocked"] is False
    assert body["avatar_uploaded"] is False
    assert body["background"] is None and body["avatar"] is None
    assert body["usage"] == {"groups": 0, "terms": 0}
    row = await db_session.get(SceneTemplate, uuid.UUID(body["id"]))
    assert row is not None
    assert row.owner_party_id == uuid.UUID(party_id)
    assert (row.is_published, row.sort_order, row.blocked_at) == (False, 0, None)


async def test_listScenes_mineOnlyWithUsageAndMax_constantQueryCount(
    client: AsyncClient, db_session: AsyncSession, engine: AsyncEngine
) -> None:
    token, _ = await register(client, "uscene.list@example.com")
    other, _ = await register(client, "uscene.list.other@example.com", "GUEST")
    await create_template(db_session, "Systemowa")
    await _created(client, other, "Cudza")
    first = await _created(client, token, "beta")

    with count_queries(engine) as single:
        one = await client.get(BASE, headers=auth(token))

    live = await create_group(client, token, "Krąg Żywy")
    created = await client.post(
        "/api/groups/mine/new", json={"name": "Krąg Usunięty"}, headers=auth(token)
    )
    assert created.status_code == 201, created.text
    gone = created.json()
    past_term = await _create_term(client, token, live["id"], 1)
    future_term = await _create_term(client, token, live["id"], 9)
    gone_term = await _create_term(client, token, gone["id"], 3)
    for group in (live, gone):
        await _assign(db_session, "groups", group["id"], first["id"])
    for term in (past_term, future_term, gone_term):
        assert term.status_code == 201, term.text
        await _assign(db_session, "terms", term.json()["id"], first["id"])
    await db_session.execute(
        text("UPDATE terms SET occurs_on = occurs_on - interval '30 days' WHERE id = :id"),
        {"id": uuid.UUID(past_term.json()["id"])},
    )
    await db_session.execute(
        text("UPDATE groups SET deleted_at = now() WHERE id = :id"), {"id": uuid.UUID(gone["id"])}
    )
    await db_session.commit()
    await _created(client, token, "Alfa")
    await _created(client, token, "alfa")

    with count_queries(engine) as three:
        listed = await client.get(BASE, headers=auth(token))

    assert one.status_code == 200, one.text
    assert listed.status_code == 200, listed.text
    body = listed.json()
    assert set(body) == {"scenes", "max_scenes"}
    assert body["max_scenes"] == 3
    assert [scene["name"] for scene in body["scenes"]] == ["Alfa", "alfa", "beta"]
    assert all(set(scene) == MY_KEYS for scene in body["scenes"])
    assert body["scenes"][2]["usage"] == {"groups": 1, "terms": 2}
    assert body["scenes"][0]["usage"] == {"groups": 0, "terms": 0}
    assert len(three) == len(single) == LIST_STATEMENTS_USER


async def test_getPut_foreignOrSystemId_404(client: AsyncClient, db_session: AsyncSession) -> None:
    token, _ = await register(client, "uscene.foreign@example.com", "GUEST")
    other, _ = await register(client, "uscene.foreign.other@example.com", "GUEST")
    foreign = await _created(client, other, "Cudza")
    system_id = await create_template(db_session, "Systemowa")
    own = await _created(client, token, "Moja")

    for scene_id in (foreign["id"], system_id, str(uuid.uuid4())):
        got = await client.get(f"{BASE}/{scene_id}", headers=auth(token))
        put = await client.put(
            f"{BASE}/{scene_id}", json=_put_body(own, name="Przejęta"), headers=auth(token)
        )
        assert got.status_code == 404, got.text
        assert got.json()["message"] == NOT_FOUND
        assert put.status_code == 404, put.text
        assert put.json()["message"] == NOT_FOUND
    mine = await client.get(f"{BASE}/{own['id']}", headers=auth(token))
    assert mine.status_code == 200, mine.text
    assert mine.json() == own


async def test_putScene_staleToken_409_freshTokenSaves(client: AsyncClient) -> None:
    token, _ = await register(client, "uscene.token@example.com", "GUEST")
    scene = await _created(client, token, "Moja")
    url = f"{BASE}/{scene['id']}"

    saved = await client.put(
        url,
        json=_put_body(scene, name="Nowa", organizer_role="Trener", dark=True),
        headers=auth(token),
    )
    stale = await client.put(url, json=_put_body(scene, name="Stara"), headers=auth(token))

    assert saved.status_code == 200, saved.text
    assert set(saved.json()) == MY_KEYS
    assert (saved.json()["name"], saved.json()["organizer_role"], saved.json()["dark"]) == (
        "Nowa",
        "Trener",
        True,
    )
    assert saved.json()["updated_at"] != scene["updated_at"]
    assert stale.status_code == 409, stale.text
    assert stale.json()["message"] == CHANGED


@pytest.mark.parametrize("extra", [{"is_published": True}, {"sort_order": 3}])
async def test_putScene_withIsPublishedOrSortOrder_400(
    client: AsyncClient, extra: dict[str, Any]
) -> None:
    token, _ = await register(client, f"uscene.extra.{uuid.uuid4().hex[:8]}@example.com")
    scene = await _created(client, token, "Moja")

    response = await client.put(
        f"{BASE}/{scene['id']}", json=_put_body(scene, **extra), headers=auth(token)
    )

    assert response.status_code == 400, response.text


async def test_createScene_textCheckRejects_400(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[tuple[str, str | None, str | None]] = []

    async def fake_check(field: Any, new: str | None, current: str | None = None) -> None:
        calls.append((str(field), new, current))
        if new is not None and "zakazane" in new:
            raise TextModerationRejected(f"odrzucone {field}")

    monkeypatch.setattr(moderation_acl, "check_text", fake_check)
    token, _ = await register(client, "uscene.text@example.com", "GUEST")

    rejected = await _create(client, token, "coś zakazane")
    scene = await _created(client, token, "Dobra")
    created_calls = list(calls)
    calls.clear()
    role_rejected = await client.put(
        f"{BASE}/{scene['id']}",
        json=_put_body(scene, organizer_role="zakazane"),
        headers=auth(token),
    )
    contact = await _create(client, token, "pisz na jan@example.com")

    assert rejected.status_code == 400, rejected.text
    assert rejected.json()["message"] == "odrzucone SCENE_NAME"
    assert created_calls == [
        ("SCENE_NAME", "coś zakazane", None),
        ("SCENE_NAME", "Dobra", None),
    ]
    assert role_rejected.status_code == 400, role_rejected.text
    assert role_rejected.json()["message"] == "odrzucone SCENE_ORGANIZER_ROLE"
    assert calls[:2] == [
        ("SCENE_NAME", "Dobra", "Dobra"),
        ("SCENE_ORGANIZER_ROLE", "zakazane", None),
    ]
    assert contact.status_code == 400, contact.text


async def test_createScene_atLimit_409PluralMessage_andLimitZeroText(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    token, _ = await register(client, "uscene.limit@example.com", "GUEST")
    await _set_limit(db_session, 2)
    await _created(client, token, "Pierwsza")
    await _created(client, token, "Druga")

    at_limit = await _create(client, token, "Trzecia")
    await _set_limit(db_session, 1)
    over_limit = await _create(client, token, "Trzecia")
    await _set_limit(db_session, 0)
    disabled = await _create(client, token, "Trzecia")
    listed = await client.get(BASE, headers=auth(token))

    assert at_limit.status_code == 409, at_limit.text
    assert at_limit.json()["message"] == (
        "Masz już 2 sceny — to limit. Usuń nieużywaną scenę, żeby dodać nową."
    )
    assert over_limit.status_code == 409, over_limit.text
    assert over_limit.json()["message"].startswith("Masz już 2 sceny — to limit.")
    assert disabled.status_code == 409, disabled.text
    assert disabled.json()["message"] == DISABLED
    assert listed.json()["max_scenes"] == 0
    assert len(listed.json()["scenes"]) == 2


async def test_scenes_organizationOwner_basicPlanLimitAndOneMoreStatement(
    client: AsyncClient, engine: AsyncEngine
) -> None:
    token, _ = await register(client, "uscene.owner@example.com", "GUEST")
    founded = await client.post(
        "/api/organizations/mine", json={"name": "Fundacja Scen"}, headers=auth(token)
    )
    assert founded.status_code == 201, founded.text
    for index in range(4):
        await _created(client, token, f"Scena {index}")

    with count_queries(engine) as statements:
        listed = await client.get(BASE, headers=auth(token))

    assert listed.status_code == 200, listed.text
    assert listed.json()["max_scenes"] == 10
    assert len(listed.json()["scenes"]) == 4
    assert len(statements) == LIST_STATEMENTS_USER + 1


async def test_createScene_statementCounts_planReadUnderPartyLock(
    client: AsyncClient, engine: AsyncEngine
) -> None:
    """The create reads the plan once (USER 2 statements, an owner 3)
    between the party lock and the count."""
    user, _ = await register(client, "uscene.count.user@example.com", "GUEST")
    owner, _ = await register(client, "uscene.count.owner@example.com", "GUEST")
    founded = await client.post(
        "/api/organizations/mine", json={"name": "Fundacja Liczenia Scen"}, headers=auth(owner)
    )
    assert founded.status_code == 201, founded.text

    with count_queries(engine) as user_statements:
        await _created(client, user, "Moja")
    with count_queries(engine) as owner_statements:
        await _created(client, owner, "Moja")

    assert len(user_statements) == 8
    assert len(owner_statements) == 9


@pytest.mark.parametrize(
    ("count", "word"),
    [(1, "scenę"), (2, "sceny"), (4, "sceny"), (5, "scen"), (12, "scen"), (22, "sceny")],
)
def test_limitMessage_polishPluralForms(count: int, word: str) -> None:
    assert service.limit_message(count, 5).startswith(f"Masz już {count} {word} — to limit.")


async def test_createScene_concurrentAtLimitMinusOne_oneSucceedsOne409(
    engine: AsyncEngine,
) -> None:
    """Two sessions race for the last free slot; the party lock serializes
    them, so the loser sees the winner's row. Committed rows are removed in
    `finally` (scenes, then the party), so no user scene outlives the test."""
    async with AsyncSession(engine) as seed:
        party = Party(party_type=PartyType.PERSON)
        seed.add(party)
        await seed.flush()
        party_id = party.id
        limit = await seed.scalar(text("SELECT max_user_scenes FROM plans WHERE code = 'USER'"))
        assert limit is not None and limit > 0
        for index in range(limit - 1):
            seed.add(
                SceneTemplate(
                    name=f"Scena {index}",
                    category=SceneCategory.BASIC,
                    layout=LAYOUT,
                    owner_party_id=party_id,
                )
            )
        await seed.commit()
    body = CreateSceneTemplateRequest.model_validate(
        {"name": "Ostatnia", "category": "BASIC", "layout": LAYOUT}
    )
    try:
        async with AsyncSession(engine) as first, AsyncSession(engine) as second:
            results = await asyncio.gather(
                service.create_my_scene(first, None, party_id, body),
                service.create_my_scene(second, None, party_id, body),
                return_exceptions=True,
            )
        refused = [result for result in results if isinstance(result, BaseException)]
        assert len(refused) == 1, results
        assert isinstance(refused[0], BusinessConflictException)
        async with AsyncSession(engine) as check:
            stored = await check.scalar(
                select(func.count())
                .select_from(SceneTemplate)
                .where(SceneTemplate.owner_party_id == party_id)
            )
        assert stored == limit
    finally:
        async with AsyncSession(engine) as cleanup:
            await cleanup.execute(
                delete(SceneTemplate).where(SceneTemplate.owner_party_id == party_id)
            )
            await cleanup.execute(delete(Party).where(Party.id == party_id))
            await cleanup.commit()
        await engine.dispose()
