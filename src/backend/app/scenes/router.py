"""Scene template routes, mounted by `app.main`: the ADMIN editor API
(matrix row 84) and the public list of published templates (the
`/api/public/` GET row)."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import Principal, require_any
from app.db import get_db
from app.storage.images import MAX_UPLOAD_BYTES
from app.storage.service import ObjectStorage, get_storage

from . import service
from .schemas import (
    CreateSceneTemplateRequest,
    SceneTemplateAdminResponse,
    SceneTemplateListResponse,
    UpdateSceneTemplateRequest,
)

admin_router = APIRouter(prefix="/api/admin/scene-templates", tags=["scenes"])
public_router = APIRouter(tags=["scenes"])

DbSession = Annotated[AsyncSession, Depends(get_db)]
Storage = Annotated[ObjectStorage | None, Depends(get_storage)]
AdminPrincipal = Annotated[Principal, Depends(require_any("ADMIN"))]
ImageFile = Annotated[UploadFile, File()]


@admin_router.get("", response_model=list[SceneTemplateAdminResponse])
async def list_templates(
    db: DbSession, storage: Storage, _principal: AdminPrincipal
) -> list[SceneTemplateAdminResponse]:
    return await service.list_templates(db, storage)


@admin_router.post(
    "", response_model=SceneTemplateAdminResponse, status_code=status.HTTP_201_CREATED
)
async def create_template(
    body: CreateSceneTemplateRequest, db: DbSession, storage: Storage, _principal: AdminPrincipal
) -> SceneTemplateAdminResponse:
    return await service.create_template(db, storage, body)


@admin_router.get("/{template_id}", response_model=SceneTemplateAdminResponse)
async def get_template(
    template_id: uuid.UUID, db: DbSession, storage: Storage, _principal: AdminPrincipal
) -> SceneTemplateAdminResponse:
    return await service.get_template(db, storage, template_id)


@admin_router.put("/{template_id}", response_model=SceneTemplateAdminResponse)
async def update_template(
    template_id: uuid.UUID,
    body: UpdateSceneTemplateRequest,
    db: DbSession,
    storage: Storage,
    _principal: AdminPrincipal,
) -> SceneTemplateAdminResponse:
    return await service.update_template(db, storage, template_id, body)


@admin_router.post("/{template_id}/background", response_model=SceneTemplateAdminResponse)
async def set_background(
    template_id: uuid.UUID,
    db: DbSession,
    storage: Storage,
    _principal: AdminPrincipal,
    file: ImageFile,
) -> SceneTemplateAdminResponse:
    """Multipart `file`; reads at most one byte past the upload limit."""
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    return await service.set_background(db, storage, template_id, data)


@admin_router.post("/{template_id}/avatar", response_model=SceneTemplateAdminResponse)
async def set_avatar(
    template_id: uuid.UUID,
    db: DbSession,
    storage: Storage,
    _principal: AdminPrincipal,
    file: ImageFile,
) -> SceneTemplateAdminResponse:
    """Multipart `file`; reads at most one byte past the upload limit."""
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    return await service.set_avatar(db, storage, template_id, data)


@admin_router.delete("/{template_id}/avatar", response_model=SceneTemplateAdminResponse)
async def clear_avatar(
    template_id: uuid.UUID, db: DbSession, storage: Storage, _principal: AdminPrincipal
) -> SceneTemplateAdminResponse:
    return await service.clear_avatar(db, storage, template_id)


@public_router.get("/api/public/scene-templates", response_model=SceneTemplateListResponse)
async def list_published_templates(db: DbSession, storage: Storage) -> SceneTemplateListResponse:
    return await service.list_published(db, storage)
