"""Migration `0125_conversation_archive_term_org`: `conversations.reopened_at`,
`app_settings.message_archive_days` (7–365, default 90) and the TERM_ORG
unique index, with a downgrade deleting TERM_ORG threads. A test that moves
the shared session database down always upgrades it back to head, so later
tests see the full schema."""

from __future__ import annotations

from typing import Any

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from tests.test_inventory_location_migration import _alembic
from tests.test_wants_migration import _seeker, _upgrade_head

TERM_ORG_INDEX = "uq_conversations_term_id_asker_party_id_owner_party_id"
RANGE_CHECK = "ck_app_settings_message_archive_days_range"


def _schema(sync_conn: Connection) -> dict[str, Any]:
    inspector = inspect(sync_conn)
    return {
        "conversation_columns": {col["name"] for col in inspector.get_columns("conversations")},
        "conversation_indexes": {
            index["name"]: index for index in inspector.get_indexes("conversations")
        },
        "settings_columns": {col["name"]: col for col in inspector.get_columns("app_settings")},
        "settings_checks": {
            check["name"] for check in inspector.get_check_constraints("app_settings")
        },
    }


async def _read_schema(engine: AsyncEngine) -> dict[str, Any]:
    async with engine.connect() as conn:
        schema: dict[str, Any] = await conn.run_sync(_schema)
    await engine.dispose()
    return schema


async def test_migration0125_downgrade_deletesTermOrgThreadsAndDropsColumns(
    engine: AsyncEngine, database_url: str
) -> None:
    async with AsyncSession(engine) as db:
        asker = await _seeker(db)
        owner = await _seeker(db)
        await db.commit()
    async with engine.begin() as conn:
        conversation_id = await conn.scalar(
            text(
                "INSERT INTO conversations (kind, asker_party_id, owner_party_id, "
                "last_message_at, reopened_at, created_at, updated_at) VALUES ('TERM_ORG', "
                ":asker, :owner, now(), now(), now(), now()) RETURNING id"
            ),
            {"asker": asker, "owner": owner},
        )
        await conn.execute(
            text(
                "INSERT INTO messages (id, conversation_id, sender_party_id, body, created_at, "
                "updated_at) VALUES (gen_random_uuid(), :c, :asker, 'Pytanie', now(), now())"
            ),
            {"c": conversation_id, "asker": asker},
        )
        report_id = await conn.scalar(
            text(
                "INSERT INTO chat_reports (created_at, updated_at, reporter_party_id, "
                "reported_party_id, conversation_id, reason, snapshot) VALUES (now(), now(), "
                ":owner, :asker, :c, 'BOT', '[]'::jsonb) RETURNING id"
            ),
            {"owner": owner, "asker": asker, "c": conversation_id},
        )
    try:
        result = _alembic(database_url, "downgrade", "0124")
        assert result.returncode == 0, result.stderr
        await engine.dispose()
        below = await _read_schema(engine)
        async with engine.connect() as conn:
            remaining = await conn.scalar(
                text(
                    "SELECT (SELECT count(*) FROM conversations WHERE id = :c) "
                    "+ (SELECT count(*) FROM messages WHERE conversation_id = :c)"
                ),
                {"c": conversation_id},
            )
            report_conversation = await conn.scalar(
                text("SELECT conversation_id FROM chat_reports WHERE id = :r"), {"r": report_id}
            )
        await engine.dispose()

        assert remaining == 0
        assert report_conversation is None
        assert "reopened_at" not in below["conversation_columns"]
        assert TERM_ORG_INDEX not in below["conversation_indexes"]
        assert "message_archive_days" not in below["settings_columns"]
        assert RANGE_CHECK not in below["settings_checks"]
    finally:
        await _upgrade_head(engine, database_url)
        async with engine.begin() as conn:
            await conn.execute(text("DELETE FROM chat_reports WHERE id = :r"), {"r": report_id})
            for party in (asker, owner):
                await conn.execute(text("DELETE FROM parties WHERE id = :p"), {"p": party})
        await engine.dispose()

    head = await _read_schema(engine)
    assert "reopened_at" in head["conversation_columns"]
    unique = head["conversation_indexes"][TERM_ORG_INDEX]
    assert unique["unique"]
    assert unique["column_names"] == ["term_id", "asker_party_id", "owner_party_id"]
    assert "'TERM_ORG'" in unique["dialect_options"]["postgresql_where"]
    assert head["settings_columns"]["message_archive_days"]["nullable"] is False
    assert RANGE_CHECK in head["settings_checks"]
    async with engine.connect() as conn:
        days = await conn.scalar(text("SELECT message_archive_days FROM app_settings"))
    await engine.dispose()
    assert days == 90


@pytest.mark.parametrize("days", [6, 366])
async def test_messageArchiveDays_outOfRange_rejectedByCheck(
    db_session: AsyncSession, days: int
) -> None:
    with pytest.raises(IntegrityError, match=RANGE_CHECK):
        async with db_session.begin_nested():
            await db_session.execute(
                text("UPDATE app_settings SET message_archive_days = :days"), {"days": days}
            )
