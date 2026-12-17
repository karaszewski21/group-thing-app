"""`GET /api/public/items` — the item cards behind „Ostatnio oglądane”."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response

from app.core.auth_deps import OptionalPrincipal
from app.core.cache_headers import set_personalised_cache_headers

from ..application import search as search_service
from ..schemas import ProductResult
from .search import DbSession, Storage

router = APIRouter(tags=["search"])

MAX_IDS = 20


@router.get("/api/public/items", response_model=list[ProductResult])
async def items_by_ids(
    db: DbSession,
    storage: Storage,
    response: Response,
    ids: Annotated[list[uuid.UUID], Query(min_length=1, max_length=MAX_IDS)],
    principal: OptionalPrincipal = None,
) -> list[ProductResult]:
    """Unauthenticated — matched by the `GET ^/api/public/.*$` PUBLIC row in
    `AUTHORIZATION_MATRIX`; a valid token personalises the cards. 1 to
    `MAX_IDS` repeated `ids`, else 400. The search's product cards of the
    listed items the viewer may see, in the request order, a repeated id
    once; hidden and unknown ids are skipped."""
    cards = await search_service.items_by_ids(db, principal, ids, storage)
    set_personalised_cache_headers(response, principal)
    return cards
