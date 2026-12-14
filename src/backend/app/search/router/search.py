"""`GET /api/public/search` — the global search behind `/search`."""

from __future__ import annotations

import uuid
from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Header, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import OptionalPrincipal
from app.core.cache_headers import set_personalised_cache_headers
from app.core.pagination import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, PageParams
from app.db import get_db
from app.storage.service import ObjectStorage, get_storage

from ..application import search as search_service
from ..infrastructure.analytics_acl import parse_visit_id, phrase_storable, record_event
from ..infrastructure.groups_acl import ExchangeMode, VisibilityScope
from ..infrastructure.inventory_acl import ItemCondition
from ..schemas import SearchPage

router = APIRouter(tags=["search"])

DbSession = Annotated[AsyncSession, Depends(get_db)]
Storage = Annotated[ObjectStorage | None, Depends(get_storage)]

# The search is public: deep pages (large OFFSETs over the full match) are a
# 400, not an expensive scan.
MAX_SEARCH_PAGE = 50
MAX_RADIUS_KM = 100


def _search_page(
    page: Annotated[int, Query(ge=1, le=MAX_SEARCH_PAGE)] = 1,
    size: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = DEFAULT_PAGE_SIZE,
) -> PageParams:
    return PageParams(page=page, size=size)


SearchPagination = Annotated[PageParams, Depends(_search_page)]


@router.get("/api/public/search", response_model=SearchPage)
async def search(
    db: DbSession,
    storage: Storage,
    pagination: SearchPagination,
    response: Response,
    background_tasks: BackgroundTasks,
    q: Annotated[str, Query(max_length=100)] = "",
    mode: search_service.SearchMode = "items",
    scope: Literal["mine", "all"] = "all",
    category: uuid.UUID | None = None,
    condition: ItemCondition | None = None,
    offer_type: ExchangeMode | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    locality: Annotated[str | None, Query(pattern=r"^\d{7}$")] = None,
    radius: Annotated[int | None, Query(ge=0, le=MAX_RADIUS_KM)] = None,
    principal: OptionalPrincipal = None,
    x_visit_id: Annotated[str | None, Header(alias="X-Visit-Id")] = None,
) -> SearchPage:
    """Unauthenticated — matched by the `GET ^/api/public/.*$` PUBLIC row in
    `AUTHORIZATION_MATRIX`; a valid token personalises the results. 400 for
    a query under 2 folded characters (a blank one is an items browse of
    `category`), a bad parameter, a page past
    `MAX_SEARCH_PAGE`, a filter of the other mode, `date_to` before
    `date_from`, an unknown category or locality, or a `radius` (km around
    `locality`, in both modes) without a locality. A guest
    always searches everywhere. A first page with a phrase is recorded as an
    anonymous `search` analytics event, the phrase kept only when
    `phrase_storable` allows it."""
    page = await search_service.search(
        db,
        principal,
        q,
        mode,
        VisibilityScope(scope),
        search_service.SearchFilters(
            category_id=category,
            condition=condition,
            offer_type=offer_type,
            date_from=date_from,
            date_to=date_to,
            locality_id=locality,
            radius_km=radius,
        ),
        pagination,
        storage,
    )
    phrase = q.strip()
    if pagination.page == 1 and len(phrase) >= 2:
        props: dict[str, object] = {"mode": mode, "total": page.total}
        if phrase_storable(phrase):
            props["phrase"] = phrase
        record_event(
            background_tasks,
            "search",
            party_id=None,
            visit_id=parse_visit_id(x_visit_id),
            props=props,
        )
    set_personalised_cache_headers(response, principal)
    return page
