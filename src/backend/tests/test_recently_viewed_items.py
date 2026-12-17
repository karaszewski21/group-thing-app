"""`GET /api/public/items?ids=…` — the item cards behind „Ostatnio oglądane”:
the search's product cards for the requested ids the viewer may see, listed
only, in the request order."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.inventory.models import InventoryItem
from app.search.application import search as search_service
from tests.conftest import count_queries, pg_error
from tests.test_event_item_reservations import _attendees, _listed_items
from tests.test_event_item_reservations import _take as _take_at_event
from tests.test_item_visibility import _world
from tests.test_search_api import META_KEYS, RESULT_KEYS
from tests.test_term_item_listings import _auth, _register, _register_personal_item

PATH = "/api/public/items"


async def _cards(
    client: AsyncClient, ids: list[uuid.UUID], token: str | None = None
) -> list[dict[str, Any]]:
    response = await client.get(
        PATH,
        params={"ids": [str(item_id) for item_id in ids]},
        headers=_auth(token) if token else {},
    )
    assert response.status_code == 200, response.text
    body: list[dict[str, Any]] = response.json()
    for card in body:
        assert set(card) == RESULT_KEYS
        assert card["kind"] == "product"
        assert set(card["meta"]) == META_KEYS["product"]
    return body


def _ids(cards: list[dict[str, Any]]) -> list[str]:
    return [card["id"] for card in cards]


async def test_itemsByIds_requestOrderDedupedWithCardShape(client: AsyncClient) -> None:
    owner, owner_party = await _register(client, "GUEST", "rv-order.o@example.com")
    first, second, third = await _listed_items(
        client,
        owner,
        ("Rvorder sanki", "GIFT"),
        ("Rvorder narty", "SWAP"),
        ("Rvorder kask", "GIFT"),
    )

    cards = await _cards(client, [third, first, third, second])

    assert _ids(cards) == [str(third), str(first), str(second)]
    assert cards[1]["title"] == "Rvorder sanki"
    assert cards[1]["href"] == f"/{owner_party}/product/{first}"
    assert cards[2]["meta"]["mode"] == "SWAP"


async def test_itemsByIds_unknownDraftUnlistedAndDeleted_skipped(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    owner, _ = await _register(client, "GUEST", "rv-skip.o@example.com")
    listed, unlisted, deleted = await _listed_items(
        client,
        owner,
        ("Rvskip rower", "GIFT"),
        ("Rvskip hulajnoga", "GIFT"),
        ("Rvskip piłka", "GIFT"),
    )
    drafter, _ = await _register(client, "GUEST", "rv-skip.d@example.com")
    draft = await _register_personal_item(client, drafter, "Rvskip lalka")
    unlist = await client.put(
        f"/api/item-listing-preferences/{unlisted}", json={"mode": None}, headers=_auth(owner)
    )
    assert unlist.status_code == 200, unlist.text
    # A listed item cannot be deleted through the API; a soft-deleted row
    # that still has its listing must be skipped all the same.
    await db_session.execute(
        update(InventoryItem)
        .where(InventoryItem.id == deleted)
        .values(deleted_at=datetime(2026, 1, 1))
    )
    await db_session.commit()

    for token in (None, owner, drafter):
        cards = await _cards(client, [uuid.uuid4(), draft, unlisted, deleted, listed], token)

        assert _ids(cards) == [str(listed)]


async def test_itemsByIds_privateItems_onlyForMemberOwnerAndCounterparty(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    world = await _world(client, db_session, "rv-vis")
    requested = [world.reserved, world.free, world.public]

    seen = {
        name: _ids(await _cards(client, requested, token))
        for name, token in (
            ("guest", None),
            ("stranger", world.stranger),
            ("member", world.member),
            ("owner", world.owner),
            ("counterparty", world.counterparty),
        )
    }

    everything = [str(world.reserved), str(world.free), str(world.public)]
    assert seen == {
        "guest": [str(world.public)],
        "stranger": [str(world.public)],
        "member": everything,
        "owner": everything,
        "counterparty": [str(world.reserved), str(world.public)],
    }


async def test_itemsByIds_reservedItem_reservedUntilOnlyForLoggedIn(client: AsyncClient) -> None:
    event_id, starts_at, (owner, taker) = await _attendees(client, "rv-until", "owner", "taker")
    stranger, _ = await _register(client, "GUEST", "rv-until.s@example.com")
    (item_id,) = await _listed_items(client, owner, ("Rvuntil rowerek", "GIFT"))
    status, body = await _take_at_event(client, event_id, item_id, taker)
    assert status == 200, body

    for token in (None, stranger, taker):
        (card,) = await _cards(client, [item_id], token)

        assert card["meta"]["reserved"] is True
        if token is None:
            assert card["meta"]["reserved_until"] is None
        else:
            assert datetime.fromisoformat(card["meta"]["reserved_until"]) == starts_at


@pytest.mark.parametrize(
    "params",
    [
        {},
        {"ids": "nie-uuid"},
        {"ids": [str(uuid.uuid4()) for _ in range(21)]},
    ],
)
async def test_itemsByIds_missingInvalidOrTooManyIds_returns400(
    client: AsyncClient, params: dict[str, Any]
) -> None:
    response = await client.get(PATH, params=params)

    assert response.status_code == 400, response.text


async def test_itemsByIds_cacheHeaders_differForAnonymousAndLoggedIn(client: AsyncClient) -> None:
    viewer, _ = await _register(client, "GUEST", "rv-cache.v@example.com")
    params = {"ids": [str(uuid.uuid4())]}

    anonymous = await client.get(PATH, params=params)
    logged_in = await client.get(PATH, params=params, headers=_auth(viewer))

    assert anonymous.status_code == logged_in.status_code == 200
    assert anonymous.json() == logged_in.json() == []
    assert anonymous.headers["cache-control"] == "public, max-age=0, s-maxage=60"
    assert logged_in.headers["cache-control"] == "private, no-store"
    assert anonymous.headers["vary"] == logged_in.headers["vary"] == "Authorization, Cookie"


async def test_itemsByIds_statementCount_sameForOneAndManyCards(
    client: AsyncClient, engine: AsyncEngine
) -> None:
    owner, _ = await _register(client, "GUEST", "rv-count.o@example.com")
    viewer, _ = await _register(client, "GUEST", "rv-count.v@example.com")
    other, _ = await _register(client, "ORGANIZER", "rv-count.x@example.com")
    item_ids = await _listed_items(
        client,
        owner,
        ("Rvcount sanki", "GIFT"),
        ("Rvcount narty", "SWAP"),
        ("Rvcount kask", "GIFT"),
    )
    item_ids += await _listed_items(client, other, ("Rvcount rower", "GIFT"))

    for token in (None, viewer):
        with count_queries(engine) as one:
            assert len(await _cards(client, item_ids[:1], token)) == 1
        with count_queries(engine) as many:
            assert len(await _cards(client, item_ids, token)) == len(item_ids)

        assert len(one) == len(many) <= 5


async def test_itemsByIds_statementTimeout_returns503WithoutCacheHeaders(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def cancelled(*args: Any, **kwargs: Any) -> Any:
        raise pg_error("57014", "SELECT")

    monkeypatch.setattr(search_service, "_product_results", cancelled)

    response = await client.get(PATH, params={"ids": [str(uuid.uuid4())]})

    assert response.status_code == 503, response.text
    assert response.json()["message"] == "Nie udało się teraz wczytać ostatnio oglądanych rzeczy."
    assert "cache-control" not in response.headers
