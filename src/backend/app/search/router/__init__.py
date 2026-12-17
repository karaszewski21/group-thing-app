"""`/api/public/search` and `/api/public/items` routes of the global search.

Exposes the single `router` object (`from app.search.router import router`).
"""

from __future__ import annotations

from fastapi import APIRouter

from app.search.router.items import router as items_router
from app.search.router.search import router as search_router

router = APIRouter()
router.include_router(search_router)
router.include_router(items_router)

__all__ = ["router"]
