"""Migration `0121_multiple_swap_proposals`: the unique partial index on
pending proposals per (listing item, proposer), `matchable_listings` without
the PROPOSED filter, and the downgrade mapping WITHDRAWN back to REJECTED.
A test that moves the shared session database down always upgrades it back
to head, so later tests see the full schema."""

from __future__ import annotations

import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from tests.test_inventory_location_migration import _alembic
from tests.test_want_similar_migration import _listing
from tests.test_wants_migration import _seeker, _upgrade_head

INDEX_NAME = "uq_swap_proposals_listing_item_id_proposer_party_id_proposed"
INSERT_PROPOSAL = (
    "INSERT INTO swap_proposals (id, created_at, updated_at, proposer_party_id, "
    "listing_item_id, offered_item_id, proposer_reservation_id, status) "
    "VALUES (:id, now(), now(), :proposer, :listing, gen_random_uuid(), gen_random_uuid(), "
    ":status)"
)


def _proposal(proposer: uuid.UUID, listing: uuid.UUID, status: str) -> dict[str, object]:
    return {"id": uuid.uuid4(), "proposer": proposer, "listing": listing, "status": status}


async def _schema_state(engine: AsyncEngine) -> dict[str, object]:
    async with engine.connect() as conn:
        state = {
            "index": await conn.scalar(
                text(f"SELECT to_regclass('public.{INDEX_NAME}') IS NOT NULL")
            ),
            "view": await conn.scalar(text("SELECT pg_get_viewdef('matchable_listings')")),
        }
    await engine.dispose()
    return state


async def test_migration0121_downgradeUpgrade_roundTrip(
    engine: AsyncEngine, database_url: str
) -> None:
    try:
        result = _alembic(database_url, "downgrade", "0120")
        assert result.returncode == 0, result.stderr
        await engine.dispose()
        below = await _schema_state(engine)

        assert below["index"] is False
        assert "PROPOSED" in str(below["view"])
    finally:
        await _upgrade_head(engine, database_url)

    head = await _schema_state(engine)
    assert head["index"] is True
    assert "swap_proposals" not in str(head["view"])


async def test_uniqueIndex_twoProposedForSamePair_rejected(db_session: AsyncSession) -> None:
    proposer = await _seeker(db_session)
    listing = uuid.uuid4()
    await db_session.execute(text(INSERT_PROPOSAL), _proposal(proposer, listing, "PROPOSED"))
    await db_session.execute(text(INSERT_PROPOSAL), _proposal(proposer, listing, "REJECTED"))

    with pytest.raises(IntegrityError, match=INDEX_NAME):
        async with db_session.begin_nested():
            await db_session.execute(
                text(INSERT_PROPOSAL), _proposal(proposer, listing, "PROPOSED")
            )


async def test_matchableListings_listingWithPendingProposal_stillMatchable(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    item_id = await _listing(client, "multi.swap.view@example.com", "Rower górski")
    proposer = await _seeker(db_session)
    await db_session.execute(text(INSERT_PROPOSAL), _proposal(proposer, item_id, "PROPOSED"))

    listed = await db_session.scalar(
        text("SELECT count(*) FROM matchable_listings WHERE item_id = :id"), {"id": item_id}
    )

    assert listed == 1


async def test_migration0121_downgrade_mapsWithdrawnAndDeletesItsBellAndUnsentMail(
    engine: AsyncEngine, database_url: str
) -> None:
    async with AsyncSession(engine) as db:
        party = await _seeker(db)
        await db.commit()
    proposal = _proposal(party, uuid.uuid4(), "WITHDRAWN")
    async with engine.begin() as conn:
        await conn.execute(text(INSERT_PROPOSAL), proposal)
        notification_id = await conn.scalar(
            text(
                "INSERT INTO notifications (party_id, kind, message, created_at, updated_at) "
                "VALUES (:party, 'SWAP_WITHDRAWN', 'm', now(), now()) RETURNING id"
            ),
            {"party": party},
        )
        await conn.execute(
            text(
                "INSERT INTO email_messages (id, created_at, updated_at, idempotency_key, "
                "party_id, stream, category, template, notification_id, notification_kind, "
                "status, send_after, expires_at) VALUES (gen_random_uuid(), now(), now(), "
                ":key, :party, 'NOTIFICATION', 'RESERVATIONS', 'notification', :notification, "
                "'SWAP_WITHDRAWN', 'PENDING', now(), now() + interval '1 day')"
            ),
            {
                "key": f"notification:{notification_id}",
                "party": party,
                "notification": notification_id,
            },
        )
    try:
        result = _alembic(database_url, "downgrade", "0120")
        assert result.returncode == 0, result.stderr
        await engine.dispose()
        async with engine.connect() as conn:
            status = await conn.scalar(
                text("SELECT status FROM swap_proposals WHERE id = :id"), {"id": proposal["id"]}
            )
            bells = await conn.scalar(
                text("SELECT count(*) FROM notifications WHERE party_id = :party"), {"party": party}
            )
            mails = await conn.scalar(
                text("SELECT count(*) FROM email_messages WHERE party_id = :party"),
                {"party": party},
            )
        await engine.dispose()

        assert (status, bells, mails) == ("REJECTED", 0, 0)
    finally:
        await _upgrade_head(engine, database_url)
        async with engine.begin() as conn:
            await conn.execute(
                text("DELETE FROM swap_proposals WHERE id = :id"), {"id": proposal["id"]}
            )
            await conn.execute(text("DELETE FROM email_messages WHERE party_id = :p"), {"p": party})
            await conn.execute(text("DELETE FROM notifications WHERE party_id = :p"), {"p": party})
            await conn.execute(text("DELETE FROM parties WHERE id = :p"), {"p": party})
        await engine.dispose()
