"""Migration `0124_chat_safety_tables`: `party_blocks`, `chat_reports` and
`chat_bans`, and the downgrade deleting every `CHAT_REPORTED` bell and every
`admin_alert` mail row. A test that moves the shared session database down
always upgrades it back to head, so later tests see the full schema."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from tests.test_inventory_location_migration import _alembic
from tests.test_wants_migration import _seeker, _upgrade_head

TABLES = {"party_blocks", "chat_reports", "chat_bans"}
INSERT_BLOCK = (
    "INSERT INTO party_blocks (id, created_at, updated_at, blocker_party_id, blocked_party_id) "
    "VALUES (gen_random_uuid(), now(), now(), :blocker, :blocked)"
)


def _schema(sync_conn: Connection) -> dict[str, Any]:
    inspector = inspect(sync_conn)
    tables = set(inspector.get_table_names())
    return {
        "tables": tables & TABLES,
        "constraints": {
            constraint["name"]
            for table in tables & TABLES
            for constraint in (
                *inspector.get_unique_constraints(table),
                *inspector.get_check_constraints(table),
                *inspector.get_indexes(table),
                *inspector.get_foreign_keys(table),
            )
        },
    }


async def _read_schema(engine: AsyncEngine) -> dict[str, Any]:
    async with engine.connect() as conn:
        schema: dict[str, Any] = await conn.run_sync(_schema)
    await engine.dispose()
    return schema


async def _count(engine: AsyncEngine, sql: str, party: uuid.UUID) -> int:
    async with engine.connect() as conn:
        value = await conn.scalar(text(sql), {"party": party})
    await engine.dispose()
    return int(value or 0)


async def test_migration0124_downgrade_dropsTablesBellsAndAdminAlertMail(
    engine: AsyncEngine, database_url: str
) -> None:
    async with AsyncSession(engine) as db:
        admin = await _seeker(db)
        reported = await _seeker(db)
        await db.commit()
    async with engine.begin() as conn:
        await conn.execute(text(INSERT_BLOCK), {"blocker": admin, "blocked": reported})
        report_id = await conn.scalar(
            text(
                "INSERT INTO chat_reports (created_at, updated_at, reporter_party_id, "
                "reported_party_id, reason, snapshot) VALUES (now(), now(), :reporter, "
                ":reported, 'SPAM', '[]'::jsonb) RETURNING id"
            ),
            {"reporter": admin, "reported": reported},
        )
        await conn.execute(
            text(
                "INSERT INTO chat_bans (created_at, updated_at, party_id, report_id, "
                "created_by_party_id) VALUES (now(), now(), :party, :report, :admin)"
            ),
            {"party": reported, "report": report_id, "admin": admin},
        )
        notification_id = await conn.scalar(
            text(
                "INSERT INTO notifications (party_id, kind, message, created_at, updated_at) "
                "VALUES (:party, 'CHAT_REPORTED', 'm', now(), now()) RETURNING id"
            ),
            {"party": admin},
        )
        await conn.execute(
            text(
                "INSERT INTO email_messages (id, created_at, updated_at, idempotency_key, "
                "party_id, stream, category, template, notification_id, notification_kind, "
                "status, send_after, expires_at, sent_at) VALUES (gen_random_uuid(), now(), "
                "now(), :key, :party, 'TRANSACTIONAL', NULL, 'admin_alert', :notification, "
                "'CHAT_REPORTED', 'SENT', now(), now() + interval '1 day', now())"
            ),
            {
                "key": f"chat_report:{notification_id}",
                "party": admin,
                "notification": notification_id,
            },
        )
    try:
        result = _alembic(database_url, "downgrade", "0123")
        assert result.returncode == 0, result.stderr
        await engine.dispose()
        below = await _read_schema(engine)
        bells = await _count(
            engine, "SELECT count(*) FROM notifications WHERE party_id = :party", admin
        )
        mails = await _count(
            engine, "SELECT count(*) FROM email_messages WHERE party_id = :party", admin
        )

        assert below["tables"] == set()
        assert (bells, mails) == (0, 0)
    finally:
        await _upgrade_head(engine, database_url)
        async with engine.begin() as conn:
            for party in (admin, reported):
                await conn.execute(text("DELETE FROM parties WHERE id = :p"), {"p": party})
        await engine.dispose()

    head = await _read_schema(engine)
    assert head["tables"] == TABLES
    assert {
        "uq_party_blocks_blocker_party_id_blocked_party_id",
        "ck_party_blocks_not_self",
        "ix_party_blocks_blocked_party_id",
        "ck_chat_reports_reason",
        "ck_chat_reports_status",
        "ck_chat_reports_resolved",
        "ck_chat_reports_not_self",
        "ix_chat_reports_status_created_at",
        "ix_chat_reports_reporter_party_id_reported_party_id_created_at",
        "ix_chat_reports_reported_party_id",
        "fk_chat_reports_conversation_id_conversations",
        "uq_chat_bans_party_id",
        "fk_chat_bans_report_id_chat_reports",
    } <= head["constraints"]


async def test_chatSafetyConstraints_selfBlockAndUnresolvedStatus_rejected(
    db_session: AsyncSession,
) -> None:
    me = await _seeker(db_session)
    other = await _seeker(db_session)

    with pytest.raises(IntegrityError, match="ck_party_blocks_not_self"):
        async with db_session.begin_nested():
            await db_session.execute(text(INSERT_BLOCK), {"blocker": me, "blocked": me})
    await db_session.execute(text(INSERT_BLOCK), {"blocker": me, "blocked": other})
    with pytest.raises(IntegrityError, match="uq_party_blocks_blocker_party_id_blocked_party_id"):
        async with db_session.begin_nested():
            await db_session.execute(text(INSERT_BLOCK), {"blocker": me, "blocked": other})
    with pytest.raises(IntegrityError, match="ck_chat_reports_resolved"):
        async with db_session.begin_nested():
            await db_session.execute(
                text(
                    "INSERT INTO chat_reports (created_at, updated_at, reporter_party_id, "
                    "reported_party_id, reason, snapshot, status) VALUES (now(), now(), :me, "
                    ":other, 'BOT', '[]'::jsonb, 'BANNED')"
                ),
                {"me": me, "other": other},
            )
