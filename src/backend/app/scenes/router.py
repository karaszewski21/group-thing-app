"""Scene routes, mounted by `app.main`: the ADMIN template editor API
(matrix row 84), the ADMIN user-scene list with its block switch and delete
(row 85),
the public list of published templates (the
`/api/public/` GET row) and the caller's own scenes (rows 86-87, login
only; the owner always comes from the principal)."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import Principal, require_any
from app.core.pagination import Pagination
from app.db import get_db
from app.storage.images import MAX_UPLOAD_BYTES
from app.storage.service import ObjectStorage, get_storage

from . import service
from .infrastructure import users_acl
from .schemas import (
    AdminUserScenePage,
    AdminUserSceneResponse,
    CreateSceneTemplateRequest,
    MySceneListResponse,
    MySceneResponse,
    SceneTemplateAdminResponse,
    SceneTemplateListResponse,
    SetSceneBlockedRequest,
    UpdateSceneRequest,
    UpdateSceneTemplateRequest,
)

admin_router = APIRouter(prefix="/api/admin/scene-templates", tags=["scenes"])
admin_user_router = APIRouter(prefix="/api/admin/user-scenes", tags=["scenes"])
public_router = APIRouter(tags=["scenes"])
user_router = APIRouter(prefix="/api/scenes", tags=["scenes"])

DbSession = Annotated[AsyncSession, Depends(get_db)]
Storage = Annotated[ObjectStorage | None, Depends(get_storage)]
AdminPrincipal = Annotated[Principal, Depends(require_any("ADMIN"))]
ReadPrincipal = Annotated[Principal, Depends(require_any("READ"))]
EditPrincipal = Annotated[Principal, Depends(require_any("EDIT"))]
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


@admin_router.delete("/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_template(
    template_id: uuid.UUID, db: DbSession, _principal: AdminPrincipal
) -> None:
    await service.delete_template(db, template_id)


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


@admin_user_router.get("", response_model=AdminUserScenePage)
async def list_user_scenes(
    db: DbSession,
    storage: Storage,
    _principal: AdminPrincipal,
    pagination: Pagination,
    blocked: Annotated[bool | None, Query()] = None,
) -> AdminUserScenePage:
    """`blocked` absent lists every user scene, `true` the blocked ones,
    `false` the active ones."""
    return await service.list_user_scenes(db, storage, blocked, pagination)


@admin_user_router.put("/{scene_id}/blocked", response_model=AdminUserSceneResponse)
async def set_user_scene_blocked(
    scene_id: uuid.UUID,
    body: SetSceneBlockedRequest,
    db: DbSession,
    storage: Storage,
    _principal: AdminPrincipal,
) -> AdminUserSceneResponse:
    return await service.set_user_scene_blocked(db, storage, scene_id, body.blocked)


@admin_user_router.delete("/{scene_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user_scene(scene_id: uuid.UUID, db: DbSession, _principal: AdminPrincipal) -> None:
    await service.delete_user_scene(db, scene_id)


@public_router.get("/api/public/scene-templates", response_model=SceneTemplateListResponse)
async def list_published_templates(db: DbSession, storage: Storage) -> SceneTemplateListResponse:
    return await service.list_published(db, storage)


@user_router.get("", response_model=MySceneListResponse)
async def list_my_scenes(
    db: DbSession, storage: Storage, principal: ReadPrincipal
) -> MySceneListResponse:
    caller = await users_acl.get_caller_profile(db, principal)
    return await service.list_my_scenes(db, storage, caller.party_id)


@user_router.post("", response_model=MySceneResponse, status_code=status.HTTP_201_CREATED)
async def create_my_scene(
    body: CreateSceneTemplateRequest, db: DbSession, storage: Storage, principal: EditPrincipal
) -> MySceneResponse:
    caller = await users_acl.get_caller_profile(db, principal)
    return await service.create_my_scene(db, storage, caller.party_id, body)


@user_router.get("/{scene_id}", response_model=MySceneResponse)
async def get_my_scene(
    scene_id: uuid.UUID, db: DbSession, storage: Storage, principal: ReadPrincipal
) -> MySceneResponse:
    caller = await users_acl.get_caller_profile(db, principal)
    return await service.get_my_scene(db, storage, scene_id, caller.party_id)


@user_router.put("/{scene_id}", response_model=MySceneResponse)
async def update_my_scene(
    scene_id: uuid.UUID,
    body: UpdateSceneRequest,
    db: DbSession,
    storage: Storage,
    principal: EditPrincipal,
) -> MySceneResponse:
    caller = await users_acl.get_caller_profile(db, principal)
    return await service.update_my_scene(db, storage, scene_id, caller.party_id, body)


@user_router.delete("/{scene_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_my_scene(scene_id: uuid.UUID, db: DbSession, principal: EditPrincipal) -> None:
    caller = await users_acl.get_caller_profile(db, principal)
    await service.delete_my_scene(db, scene_id, caller.party_id)


@user_router.post("/{scene_id}/background", response_model=MySceneResponse)
async def set_my_background(
    scene_id: uuid.UUID,
    db: DbSession,
    storage: Storage,
    principal: EditPrincipal,
    file: ImageFile,
) -> MySceneResponse:
    """Multipart `file`; reads at most one byte past the upload limit."""
    caller = await users_acl.get_caller_profile(db, principal)
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    return await service.set_my_background(db, storage, scene_id, caller.party_id, data)


@user_router.post("/{scene_id}/avatar", response_model=MySceneResponse)
async def set_my_avatar(
    scene_id: uuid.UUID,
    db: DbSession,
    storage: Storage,
    principal: EditPrincipal,
    file: ImageFile,
) -> MySceneResponse:
    """Multipart `file`; reads at most one byte past the upload limit."""
    caller = await users_acl.get_caller_profile(db, principal)
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    return await service.set_my_avatar(db, storage, scene_id, caller.party_id, data)


@user_router.delete("/{scene_id}/avatar", response_model=MySceneResponse)
async def clear_my_avatar(
    scene_id: uuid.UUID, db: DbSession, storage: Storage, principal: EditPrincipal
) -> MySceneResponse:
    caller = await users_acl.get_caller_profile(db, principal)
    return await service.clear_my_avatar(db, storage, scene_id, caller.party_id)
