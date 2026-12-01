"""`/api/admin/settings` routes, mounted by `app.main`: ADMIN-only (matrix
row 83), plus the public meeting-avatar read (the `/api/public/` GET row)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, File, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import Principal, require_any
from app.db import get_db
from app.storage.images import MAX_UPLOAD_BYTES
from app.storage.service import ObjectStorage, get_storage

from . import service
from .schemas import AppSettingsResponse, AppSettingsUpdateRequest, MeetingAvatarResponse

router = APIRouter(prefix="/api/admin/settings", tags=["settings"])
public_router = APIRouter(tags=["settings"])

DbSession = Annotated[AsyncSession, Depends(get_db)]
Storage = Annotated[ObjectStorage | None, Depends(get_storage)]
AdminPrincipal = Annotated[Principal, Depends(require_any("ADMIN"))]
ImageFile = Annotated[UploadFile, File()]


@router.get("", response_model=AppSettingsResponse)
async def get_settings(
    db: DbSession, storage: Storage, _principal: AdminPrincipal
) -> AppSettingsResponse:
    return service.settings_response(await service.load_settings(db), storage)


@router.put("", response_model=AppSettingsResponse)
async def update_settings(
    body: AppSettingsUpdateRequest, db: DbSession, storage: Storage, _principal: AdminPrincipal
) -> AppSettingsResponse:
    return service.settings_response(await service.update_settings(db, body), storage)


@router.post("/meeting-avatar", response_model=AppSettingsResponse)
async def set_meeting_avatar(
    db: DbSession, storage: Storage, _principal: AdminPrincipal, file: ImageFile
) -> AppSettingsResponse:
    """Multipart `file`; reads at most one byte past the upload limit."""
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    return service.settings_response(await service.set_meeting_avatar(db, storage, data), storage)


@router.delete("/meeting-avatar", response_model=AppSettingsResponse)
async def clear_meeting_avatar(
    db: DbSession, storage: Storage, _principal: AdminPrincipal
) -> AppSettingsResponse:
    """Idempotent."""
    return service.settings_response(await service.clear_meeting_avatar(db), storage)


@public_router.get(
    "/api/public/settings/meeting-avatar", response_model=MeetingAvatarResponse | None
)
async def get_meeting_avatar(db: DbSession, storage: Storage) -> MeetingAvatarResponse | None:
    """The JSON `null` when nothing is uploaded or storage is off."""
    return await service.get_meeting_avatar(db, storage)
