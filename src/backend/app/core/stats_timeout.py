"""The shared time limit of the stats reads: every statement of the read is
bounded by `STATS_STATEMENT_TIMEOUT` for the rest of its transaction
(`SET LOCAL`, never the engine default), and a cancelled statement answers
503 with `STATS_TIMED_OUT_MESSAGE`."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ServiceUnavailableException

__all__ = ["STATS_STATEMENT_TIMEOUT", "STATS_TIMED_OUT_MESSAGE", "stats_time_limit"]

STATS_STATEMENT_TIMEOUT = "5s"
QUERY_CANCELED = "57014"
STATS_TIMED_OUT_MESSAGE = "Liczenie statystyk trwa zbyt długo. Spróbuj ponownie za chwilę."


@asynccontextmanager
async def stats_time_limit(db: AsyncSession) -> AsyncIterator[None]:
    """Bounds every statement of the stats read by `STATS_STATEMENT_TIMEOUT`
    for the rest of the transaction; a cancelled one is a 503, any other
    database error propagates unchanged."""
    await db.execute(text(f"SET LOCAL statement_timeout = '{STATS_STATEMENT_TIMEOUT}'"))
    try:
        yield
    except DBAPIError as exc:
        if getattr(exc.orig, "sqlstate", None) == QUERY_CANCELED:
            raise ServiceUnavailableException(STATS_TIMED_OUT_MESSAGE) from exc
        raise
