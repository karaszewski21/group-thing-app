"""`/api/public/organizers/{slug}/…` and `/api/public/parties/{party_id}…` —
the owner items, meetings and (on party URLs) group pages and the person
profile behind `/:partyId`."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import OptionalPrincipal
from app.core.cache_headers import PUBLIC_CACHE_CONTROL, set_personalised_cache_headers
from app.core.pagination import Pagination
from app.db import get_db
from app.storage.service import ObjectStorage, get_storage

from ..application import organization_page, owner_pages
from ..infrastructure.groups_acl import ExchangeMode
from ..schemas import (
    OrganizationGroupsResponse,
    OrganizationGroupTermsResponse,
    OwnerItemsPageResponse,
    OwnerMeetingsResponse,
    PartyProfileResponse,
)

router = APIRouter(tags=["pages"])

DbSession = Annotated[AsyncSession, Depends(get_db)]
Storage = Annotated[ObjectStorage | None, Depends(get_storage)]


@router.get("/api/public/organizers/{slug}/items", response_model=OwnerItemsPageResponse)
async def get_organization_owner_items(
    slug: str,
    db: DbSession,
    storage: Storage,
    pagination: Pagination,
    response: Response,
    mode: ExchangeMode | None = None,
    principal: OptionalPrincipal = None,
) -> OwnerItemsPageResponse:
    """Unauthenticated — matched by the `GET ^/api/public/` PUBLIC row
    in `AUTHORIZATION_MATRIX`. 404 as for `get_organizer_page`, including for
    `k-…` pseudo-slugs."""
    page = await owner_pages.get_organization_owner_items(
        db, slug, pagination, mode, storage, principal
    )
    set_personalised_cache_headers(response, principal)
    return page


@router.get("/api/public/parties/{party_id}/items", response_model=OwnerItemsPageResponse)
async def get_party_owner_items(
    party_id: uuid.UUID,
    db: DbSession,
    storage: Storage,
    pagination: Pagination,
    response: Response,
    mode: ExchangeMode | None = None,
    principal: OptionalPrincipal = None,
) -> OwnerItemsPageResponse:
    """Unauthenticated — matched by the `GET ^/api/public/` PUBLIC row
    in `AUTHORIZATION_MATRIX`. The owner is the person's Organization when they
    own an active one; 404 when the party has no account profile, or when it
    lists nothing and owns no Organization."""
    page = await owner_pages.get_party_owner_items(
        db, party_id, pagination, mode, storage, principal
    )
    set_personalised_cache_headers(response, principal)
    return page


@router.get("/api/public/parties/{party_id}", response_model=PartyProfileResponse)
async def get_party_profile(
    party_id: uuid.UUID,
    db: DbSession,
    storage: Storage,
    response: Response,
    principal: OptionalPrincipal = None,
) -> PartyProfileResponse:
    """Unauthenticated — matched by the `GET ^/api/public/` PUBLIC row
    in `AUTHORIZATION_MATRIX`. 404 when the party has no user profile or
    nothing public (see `owner_items.get_party_profile`)."""
    profile = await owner_pages.get_party_profile(db, party_id, storage, principal)
    set_personalised_cache_headers(response, principal)
    return profile


@router.get("/api/public/organizers/{slug}/meetings", response_model=OwnerMeetingsResponse)
async def get_organization_owner_meetings(
    slug: str, db: DbSession, storage: Storage, response: Response
) -> OwnerMeetingsResponse:
    """Unauthenticated — matched by the `GET ^/api/public/` PUBLIC row
    in `AUTHORIZATION_MATRIX`. Not personalised, so the plain public header."""
    meetings = await owner_pages.get_organization_owner_meetings(db, slug, storage)
    response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL
    return meetings


@router.get("/api/public/parties/{party_id}/meetings", response_model=OwnerMeetingsResponse)
async def get_party_owner_meetings(
    party_id: uuid.UUID, db: DbSession, storage: Storage, response: Response
) -> OwnerMeetingsResponse:
    """Unauthenticated — matched by the `GET ^/api/public/` PUBLIC row
    in `AUTHORIZATION_MATRIX`. 404 as for `get_party_profile`."""
    meetings = await owner_pages.get_party_owner_meetings(db, party_id, storage)
    response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL
    return meetings


@router.get("/api/public/parties/{party_id}/groups", response_model=OrganizationGroupsResponse)
async def get_party_groups(
    party_id: uuid.UUID, db: DbSession, storage: Storage, response: Response
) -> OrganizationGroupsResponse:
    """Unauthenticated — matched by the `GET ^/api/public/` PUBLIC row
    in `AUTHORIZATION_MATRIX`. Not personalised, so the plain public header;
    404 as for `get_party_profile`."""
    groups = await organization_page.get_party_groups(db, party_id, storage)
    response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL
    return groups


@router.get(
    "/api/public/parties/{party_id}/groups/{group_id}/terms",
    response_model=OrganizationGroupTermsResponse,
)
async def get_party_group_terms(
    party_id: uuid.UUID,
    group_id: uuid.UUID,
    db: DbSession,
    storage: Storage,
    response: Response,
) -> OrganizationGroupTermsResponse:
    """Unauthenticated — matched by the `GET ^/api/public/` PUBLIC row
    in `AUTHORIZATION_MATRIX`. 404 as for `get_party_groups`, and for a group
    that is not one of the party's PUBLIC groups."""
    page = await organization_page.get_party_group_terms(db, party_id, group_id, storage)
    response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL
    return page
