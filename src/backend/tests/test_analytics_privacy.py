"""What the analytics keep about people: a search phrase reaches the daily
sums only folded, from at least 3 distinct visits, without a digit run or
`@` and at most 60 characters long; `analytics_daily` has no column naming
a person or a visit; the runbook's objection `DELETE` removes every raw row
of every visit in which the account appeared and nothing else."""

from __future__ import annotations

import uuid
from datetime import timedelta
from decimal import Decimal

from httpx import AsyncClient
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.analytics.application import rollup
from app.analytics.models import AnalyticsEvent
from tests.test_analytics_rollup import _account, _at, _rows, _site, _today

_OBJECTION_DELETE = """
    DELETE FROM analytics_events
    WHERE party_id = :p
       OR visit_id IN (SELECT visit_id FROM analytics_events
                       WHERE party_id = :p AND visit_id IS NOT NULL)
"""


def _search(phrase: str, visit_id: uuid.UUID, hour: int, total: int = 4) -> AnalyticsEvent:
    day = _today() - timedelta(days=2)
    return AnalyticsEvent(
        name="search",
        occurred_at=_at(day, hour),
        visit_id=visit_id,
        props={"phrase": phrase, "mode": "items", "total": total},
    )


def _visits(count: int) -> list[uuid.UUID]:
    return [uuid.uuid4() for _ in range(count)]


async def _phrases(db: AsyncSession) -> dict[tuple[str, str], Decimal]:
    rows = await _rows(db, _today() - timedelta(days=2))
    return {
        (metric, dim_value): value
        for (_, _, metric, dimension, dim_value), value in rows.items()
        if dimension == "phrase"
    }


async def _roll_up(client: AsyncClient, db: AsyncSession, email: str) -> dict[str, Decimal]:
    day = _today() - timedelta(days=2)
    await _account(client, db, email, _at(day, 8))
    await db.commit()
    await rollup.run_rollup(db, today=day + timedelta(days=1))
    rows = await _rows(db, day)
    return {metric: rows.get(_site(metric), Decimal(0)) for metric in ("searches", "searches_zero")}


async def test_runRollup_phraseFromThreeDistinctVisits_storedFoldedAndTwoVisitsNot(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    bike, jacket, pram = _visits(3), _visits(2), _visits(3)
    db_session.add_all(
        [
            *(_search("Rower", visit, 10) for visit in bike),
            _search("ROWER ", bike[0], 11),
            *(_search("Kurtka", visit, 10) for visit in jacket),
            _search("kurtka", jacket[0], 11),
            *(_search("Wózek", visit, 12, total=0) for visit in pram),
        ]
    )

    sums = await _roll_up(client, db_session, "privacy.phrases@example.com")

    assert sums == {"searches": 10, "searches_zero": 3}
    assert await _phrases(db_session) == {
        ("search_phrase", "rower"): 4,
        ("search_phrase", "wozek"): 3,
        ("search_phrase_zero", "wozek"): 3,
    }


async def test_runRollup_phraseWithDigitRunAtOrOverlong_neverStored(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    phrases = ("iphone 123", "jan@example.com", "a" * 61, "iphone 12")
    db_session.add_all(
        _search(phrase, visit, 10, total=0) for phrase in phrases for visit in _visits(3)
    )

    sums = await _roll_up(client, db_session, "privacy.rules@example.com")

    assert sums == {"searches": 12, "searches_zero": 12}
    assert await _phrases(db_session) == {
        ("search_phrase", "iphone 12"): 3,
        ("search_phrase_zero", "iphone 12"): 3,
    }


async def test_analyticsDaily_columns_nameNoPersonOrVisit(db_session: AsyncSession) -> None:
    columns = set(
        await db_session.scalars(
            text(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_name = 'analytics_daily'"
            )
        )
    )

    assert columns == {
        "id",
        "day",
        "metric",
        "scope_type",
        "scope_id",
        "dimension",
        "dim_value",
        "value",
        "created_at",
    }


async def test_objectionDelete_removesEveryRowOfTheAccountsVisitsAndKeepsOthers(
    db_session: AsyncSession,
) -> None:
    person, other_person = uuid.uuid4(), uuid.uuid4()
    logged_in, later, foreign, anonymous = _visits(4)
    at = _at(_today())
    removed = [
        AnalyticsEvent(name="page_view", occurred_at=at, visit_id=logged_in, landing=True),
        AnalyticsEvent(name="login", occurred_at=at, visit_id=logged_in, party_id=person),
        AnalyticsEvent(name="search", occurred_at=at, visit_id=logged_in, props={"phrase": "x"}),
        AnalyticsEvent(name="page_view", occurred_at=at, visit_id=later, party_id=person),
        AnalyticsEvent(name="login", occurred_at=at, party_id=person),
    ]
    kept = [
        AnalyticsEvent(name="page_view", occurred_at=at, visit_id=foreign, party_id=other_person),
        AnalyticsEvent(name="search", occurred_at=at, visit_id=anonymous, props={"phrase": "x"}),
    ]
    db_session.add_all([*removed, *kept])
    await db_session.flush()
    kept_ids = {event.id for event in kept}
    await db_session.commit()

    await db_session.execute(text(_OBJECTION_DELETE), {"p": person})
    await db_session.commit()

    remaining = set(await db_session.scalars(select(AnalyticsEvent.id)))
    assert remaining == kept_ids
