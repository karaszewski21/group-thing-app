"""The group cap on `/api/groups/mine/new` and the creating branch of
`/api/groups/mine`: the caller's plan limit (`plans.max_active_groups`:
USER 3, an Organization owner 10) against the live groups they lead, its
Polish 409s with no partial rows, the idempotent `/mine` returning a full
body, the uncapped ADMIN paths and the race-safe cap under two concurrent
creates."""

from __future__ import annotations

import asyncio
import uuid
from typing import Any

from httpx import AsyncClient
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.core.errors import BusinessConflictException
from app.groups import service
from app.groups.models import Group, GroupRole, Leadership
from app.party.models import Party, PartyType
from app.plans.models import PlanCode
from tests.conftest import set_plan_limits
from tests.test_groups_moderation import _grant_admin_and_relogin

AT_USER_CAP = "Masz już 3 z 3 grup — to limit planu Użytkownik."
USER_DISABLED = "Zakładanie grup jest wyłączone w planie Użytkownik."


async def _headers(client: AsyncClient, email: str) -> dict[str, str]:
    response = await client.post(
        "/api/auth/register",
        json={"role": "ORGANIZER", "email": email, "password": "secret123"},
    )
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['token']}"}


async def _create(client: AsyncClient, headers: dict[str, str], name: str) -> Any:
    return await client.post("/api/groups/mine/new", json={"name": name}, headers=headers)


async def _created(client: AsyncClient, headers: dict[str, str], name: str) -> dict[str, Any]:
    response = await _create(client, headers, name)
    assert response.status_code == 201, response.text
    return dict(response.json())


async def _counts(db: AsyncSession) -> tuple[int, int]:
    groups = await db.scalar(select(func.count()).select_from(Group))
    parties = await db.scalar(
        select(func.count()).select_from(Party).where(Party.party_type == PartyType.ORGANIZATION)
    )
    return int(groups or 0), int(parties or 0)


async def test_createGroup_atUserCap_409AndNoPartialRows(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _headers(client, "gcap.user@example.com")
    for index in range(3):
        await _created(client, headers, f"Krąg {index}")
    before = await _counts(db_session)

    refused = await _create(client, headers, "Czwarty")

    assert refused.status_code == 409, refused.text
    assert refused.json()["message"] == AT_USER_CAP
    assert await _counts(db_session) == before


async def test_createGroup_organizationOwner_createsFourth(client: AsyncClient) -> None:
    headers = await _headers(client, "gcap.owner@example.com")
    founded = await client.post(
        "/api/organizations/mine", json={"name": "Fundacja Grup"}, headers=headers
    )
    assert founded.status_code == 201, founded.text

    for index in range(4):
        await _created(client, headers, f"Krąg {index}")


async def test_createGroup_limitZero_409OnBothCreatePaths(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _headers(client, "gcap.zero@example.com")
    await set_plan_limits(db_session, PlanCode.USER, groups=0)

    additional = await _create(client, headers, "Krąg")
    own = await client.post("/api/groups/mine", json={"name": "Krąg"}, headers=headers)

    assert additional.status_code == 409, additional.text
    assert additional.json()["message"] == USER_DISABLED
    assert own.status_code == 409, own.text
    assert own.json()["message"] == USER_DISABLED


async def test_createGroup_afterDeletingOne_slotFreed(client: AsyncClient) -> None:
    headers = await _headers(client, "gcap.delete@example.com")
    groups = [await _created(client, headers, f"Krąg {index}") for index in range(3)]

    deleted = await client.delete(f"/api/groups/{groups[0]['id']}", headers=headers)
    assert deleted.status_code == 204, deleted.text

    await _created(client, headers, "Nowy")


async def test_createOwnCircle_repeatAtCap_returnsExistingFullBody(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _headers(client, "gcap.mine@example.com")
    first = await client.post("/api/groups/mine", json={"name": "Mój Krąg"}, headers=headers)
    assert first.status_code == 201, first.text
    await set_plan_limits(db_session, PlanCode.USER, groups=0)

    repeat = await client.post("/api/groups/mine", json={"name": "Inny"}, headers=headers)

    assert repeat.status_code == 201, repeat.text
    body = repeat.json()
    assert body["id"] == first.json()["id"]
    assert body["name"] == "Mój Krąg"
    assert body["organizer_slug"] == first.json()["organizer_slug"]
    assert body["organizer_slug"]


async def test_adminCreateAndRestore_overTheCap_uncapped(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _headers(client, "gcap.organizer@example.com")
    groups = [await _created(client, headers, f"Krąg {index}") for index in range(3)]
    deleted = await client.delete(f"/api/groups/{groups[0]['id']}", headers=headers)
    assert deleted.status_code == 204, deleted.text
    await _created(client, headers, "Zastępczy")
    await _headers(client, "gcap.admin@example.com")
    admin = await _grant_admin_and_relogin(
        client, db_session, "gcap.admin@example.com", "secret123"
    )
    await set_plan_limits(db_session, PlanCode.USER, groups=0)

    restored = await client.post(f"/api/groups/{groups[0]['id']}/restore", headers=admin)
    leaderless = await client.post("/api/groups", json={"name": "Krąg Admina"}, headers=admin)

    assert restored.status_code == 204, restored.text
    assert leaderless.status_code == 201, leaderless.text
    led = await client.get(f"/api/groups/{groups[0]['id']}", headers=headers)
    assert led.status_code == 200, led.text


async def _seed_person(engine: AsyncEngine) -> uuid.UUID:
    async with AsyncSession(engine) as seed:
        party = Party(party_type=PartyType.PERSON)
        seed.add(party)
        await seed.flush()
        party_id = uuid.UUID(str(party.id))
        await seed.commit()
    return party_id


async def _delete_led_groups(engine: AsyncEngine, party_id: uuid.UUID) -> None:
    async with AsyncSession(engine) as cleanup:
        role_ids = select(GroupRole.id).where(GroupRole.party_id == party_id)
        group_ids = list(
            (
                await cleanup.scalars(
                    select(Leadership.to_group_id).where(Leadership.from_role_id.in_(role_ids))
                )
            ).all()
        )
        group_party_ids = list(
            (await cleanup.scalars(select(Group.party_id).where(Group.id.in_(group_ids)))).all()
        )
        await cleanup.execute(delete(Leadership).where(Leadership.from_role_id.in_(role_ids)))
        await cleanup.execute(delete(Group).where(Group.id.in_(group_ids)))
        await cleanup.execute(delete(Party).where(Party.id.in_(group_party_ids)))
        await cleanup.execute(delete(GroupRole).where(GroupRole.party_id == party_id))
        await cleanup.execute(delete(Party).where(Party.id == party_id))
        await cleanup.commit()


async def test_createGroup_concurrentAtLastSlot_oneSucceedsOne409(engine: AsyncEngine) -> None:
    """Two sessions race for the last of the seeded USER default's 3 slots;
    the person Party lock serializes them, so the loser counts the winner's
    group. Committed rows are deleted leaves-first in `finally`."""
    party_id = await _seed_person(engine)
    try:
        async with AsyncSession(engine) as seed:
            for index in range(2):
                await service.create_additional_circle(seed, party_id, f"Krąg {index}")
        async with AsyncSession(engine) as first, AsyncSession(engine) as second:
            results = await asyncio.gather(
                service.create_additional_circle(first, party_id, "Ostatni"),
                service.create_additional_circle(second, party_id, "Ostatni"),
                return_exceptions=True,
            )
        refused = [result for result in results if isinstance(result, BaseException)]
        assert len(refused) == 1, results
        assert isinstance(refused[0], BusinessConflictException)
        assert str(refused[0]) == AT_USER_CAP
        async with AsyncSession(engine) as check:
            assert await service.count_active_led_groups(check, party_id) == 3
    finally:
        await _delete_led_groups(engine, party_id)
        await engine.dispose()


async def test_createGroup_adminRaisesUserLimit_nextCreateUsesIt(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _headers(client, "gcap.raise@example.com")
    for index in range(3):
        await _created(client, headers, f"Krąg {index}")
    refused = await _create(client, headers, "Czwarty")
    assert refused.status_code == 409, refused.text
    await _headers(client, "gcap.raise.admin@example.com")
    admin = await _grant_admin_and_relogin(
        client, db_session, "gcap.raise.admin@example.com", "secret123"
    )
    plans = (await client.get("/api/admin/plans", headers=admin)).json()["plans"]
    keys = ("plan", "max_active_groups", "max_featured_items", "max_user_scenes", "updated_at")
    rows = [{key: plan[key] for key in keys} for plan in plans]
    rows[0]["max_active_groups"] = 4
    saved = await client.put("/api/admin/plans", json={"plans": rows}, headers=admin)
    assert saved.status_code == 200, saved.text

    await _created(client, headers, "Czwarty")
    fifth = await _create(client, headers, "Piąty")

    assert fifth.status_code == 409, fifth.text
    assert fifth.json()["message"] == "Masz już 4 z 4 grup — to limit planu Użytkownik."
