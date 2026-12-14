"""Routes of `app.analytics`.

Exposes `ingest_router`, `admin_router` and `organizer_router`
(`from app.analytics.router import admin_router, ingest_router, organizer_router`).
"""

from __future__ import annotations

from app.analytics.router.admin import router as admin_router
from app.analytics.router.ingest import router as ingest_router
from app.analytics.router.organizer import router as organizer_router

__all__ = ["admin_router", "ingest_router", "organizer_router"]
