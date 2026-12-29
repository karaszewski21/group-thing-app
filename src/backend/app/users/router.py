"""`/api/auth/register` and `/api/people` routes."""

from __future__ import annotations

import uuid
from typing import Annotated, cast

from fastapi import APIRouter, BackgroundTasks, Depends, File, Header, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.service import load_permissions
from app.config import settings
from app.core.auth_deps import Principal, require_any
from app.core.security import encode_login_token
from app.db import get_db
from app.groups.schemas import LeadershipResponse
from app.groups.service import build_leadership_responses, list_active_leaderships_for_party
from app.media import service as media
from app.media.models import MediaKind
from app.media.schemas import MediaFrame, OwnerMediaResponse, ReorderMediaRequest
from app.storage.images import MAX_UPLOAD_BYTES
from app.storage.service import ObjectStorage, get_storage

from . import service
from .infrastructure.analytics_acl import parse_visit_id, record_event
from .models import UserProfile
from .schemas import (
    MyProfileResponse,
    RegisterRequest,
    RegisterResponse,
    UpdateMyProfileAppearanceRequest,
    UpdateMyProfileRequest,
    UserProfileResponse,
)

router = APIRouter(tags=["users"])

DbSession = Annotated[AsyncSession, Depends(get_db)]
ReadPrincipal = Annotated[Principal, Depends(require_any("READ", "mcp:read"))]
EditPrincipal = Annotated[Principal, Depends(require_any("EDIT", "mcp:edit"))]
Storage = Annotated[ObjectStorage | None, Depends(get_storage)]


@router.post(
    "/api/auth/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED
)
async def register(
    body: RegisterRequest,
    db: DbSession,
    background_tasks: BackgroundTasks,
    x_visit_id: Annotated[str | None, Header(alias="X-Visit-Id")] = None,
) -> RegisterResponse:
    """Public — no `principal` dependency. The token carries the account's
    permissions as stored, like a login token."""
    user, party_id = await service.register(db, body)
    permissions = await load_permissions(db, cast(uuid.UUID, user.id))
    token = encode_login_token(
        user.username, permissions, settings.jwt_secret, settings.jwt_expiration_ms
    )
    record_event(
        background_tasks,
        "signup",
        party_id=party_id,
        visit_id=parse_visit_id(x_visit_id),
        props={"method": "EMAIL"},
    )
    return RegisterResponse(token=token, party_id=party_id, role=body.role)


async def _to_profile_response(db: DbSession, profile: UserProfile) -> UserProfileResponse:
    response = UserProfileResponse.model_validate(profile)
    response.is_organizer = await service.is_active_organizer(db, profile.party_id)
    return response


async def _to_my_profile_response(
    db: DbSession, profile: UserProfile, storage: ObjectStorage | None
) -> MyProfileResponse:
    """The caller's own profile, with their media in any moderation status and
    whether its email is verified (null while e-mail is off or it has none)."""
    response = MyProfileResponse.model_validate(profile)
    response.is_organizer = await service.is_active_organizer(db, profile.party_id)
    if settings.email_enabled and profile.email:
        response.email_verified = profile.email_verified_at is not None
    if storage is not None:
        response.media = await media.load_owner_media(db, storage, profile.party_id)
    return response


@router.get("/api/people/me", response_model=MyProfileResponse)
async def get_my_profile(
    db: DbSession, principal: ReadPrincipal, storage: Storage
) -> MyProfileResponse:
    profile = await service.get_profile_by_principal(db, principal)
    return await _to_my_profile_response(db, profile, storage)


@router.patch("/api/people/me", response_model=MyProfileResponse)
async def update_my_profile(
    body: UpdateMyProfileRequest, db: DbSession, principal: EditPrincipal, storage: Storage
) -> MyProfileResponse:
    profile = await service.update_my_profile(db, principal, body)
    return await _to_my_profile_response(db, profile, storage)


@router.patch("/api/people/me/appearance", response_model=MyProfileResponse)
async def update_my_profile_appearance(
    body: UpdateMyProfileAppearanceRequest,
    db: DbSession,
    principal: EditPrincipal,
    storage: Storage,
) -> MyProfileResponse:
    profile = await service.update_my_profile_appearance(db, principal, body)
    return await _to_my_profile_response(db, profile, storage)


@router.post(
    "/api/people/me/media", response_model=OwnerMediaResponse, status_code=status.HTTP_201_CREATED
)
async def upload_my_media(
    kind: MediaKind,
    db: DbSession,
    principal: EditPrincipal,
    storage: Storage,
    file: Annotated[UploadFile, File()],
) -> OwnerMediaResponse:
    """Multipart upload (`file`) of the caller's avatar, cover or a gallery
    photo, like an Organization's. Reads at most one byte past the limit."""
    profile = await service.get_profile_by_principal(db, principal)
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    return await media.upload_media(
        db, storage, profile.party_id, cast(uuid.UUID, profile.account_user_id), kind, data
    )


@router.patch("/api/people/me/media/order", response_model=list[OwnerMediaResponse])
async def reorder_my_media(
    body: ReorderMediaRequest, db: DbSession, principal: EditPrincipal, storage: Storage
) -> list[OwnerMediaResponse]:
    profile = await service.get_profile_by_principal(db, principal)
    return await media.reorder_gallery(db, storage, profile.party_id, body.media_ids)


@router.patch(
    "/api/people/me/media/{media_id}/frame",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
)
async def set_my_cover_frame(
    media_id: uuid.UUID, body: MediaFrame, db: DbSession, principal: EditPrincipal
) -> None:
    profile = await service.get_profile_by_principal(db, principal)
    await media.set_cover_frame(db, profile.party_id, media_id, body)


@router.delete(
    "/api/people/me/media/{media_id}", status_code=status.HTTP_204_NO_CONTENT, response_model=None
)
async def delete_my_media(media_id: uuid.UUID, db: DbSession, principal: EditPrincipal) -> None:
    profile = await service.get_profile_by_principal(db, principal)
    await media.delete_media(db, profile.party_id, media_id)


@router.get("/api/people/{user_profile_id}", response_model=UserProfileResponse)
async def get_profile(
    user_profile_id: uuid.UUID, db: DbSession, principal: ReadPrincipal
) -> UserProfileResponse:
    profile = await service.get_profile(db, user_profile_id)
    return await _to_profile_response(db, profile)


@router.get("/api/people/by-party/{party_id}", response_model=UserProfileResponse)
async def get_profile_by_party(
    party_id: uuid.UUID, db: DbSession, principal: ReadPrincipal
) -> UserProfileResponse:
    profile = await service.get_profile_by_party(db, party_id)
    return await _to_profile_response(db, profile)


@router.get("/api/people/{user_profile_id}/leaderships", response_model=list[LeadershipResponse])
async def list_leaderships_for_person(
    user_profile_id: uuid.UUID, db: DbSession, principal: ReadPrincipal
) -> list[LeadershipResponse]:
    profile = await service.get_profile(db, user_profile_id)
    leaderships = await list_active_leaderships_for_party(db, profile.party_id)
    rows = await build_leadership_responses(db, leaderships)
    return [LeadershipResponse(**row) for row in rows]
