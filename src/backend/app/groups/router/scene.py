"""The organizer scene editor routes, `/api/{groups|terms}/{id}/scene`: the
GET (matrix rows 26/32), the PUT and the DELETEs (row 85) and the image
uploads (rows 27/33). Every route answers 200 with the fresh
`OrganizerSceneResponse`; the active-organizer check lives in
`application/scene.py`."""

from __future__ import annotations

import uuid
from typing import Annotated, Literal, cast

from fastapi import APIRouter, Depends, File, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth_deps import Principal, require_any
from app.db import get_db
from app.groups.application import scene
from app.groups.schemas import OrganizerSceneResponse, UpdateOwnerSceneRequest
from app.storage.images import MAX_UPLOAD_BYTES
from app.storage.service import ObjectStorage, get_storage
from app.users.service import get_profile_by_principal

router = APIRouter(tags=["groups"])

DbSession = Annotated[AsyncSession, Depends(get_db)]
Storage = Annotated[ObjectStorage | None, Depends(get_storage)]
ReadPrincipal = Annotated[Principal, Depends(require_any("READ", "mcp:read"))]
EditPrincipal = Annotated[Principal, Depends(require_any("EDIT", "mcp:edit"))]
ImageFile = Annotated[UploadFile, File()]
TargetPath = Literal["groups", "terms"]

_TARGETS: dict[str, scene.SceneTargetKind] = {"groups": "group", "terms": "term"}
_SCENE_PATH = "/api/{target}/{target_id}/scene"


async def _authorize(
    db: AsyncSession, principal: Principal, target: TargetPath, target_id: uuid.UUID
) -> tuple[scene.SceneRef, scene.SceneCaller]:
    """The caller's profile (404 without one), then the target (404) and
    the organizer check (403)."""
    profile = await get_profile_by_principal(db, principal)
    caller = scene.SceneCaller(
        party_id=profile.party_id, user_id=cast(uuid.UUID, profile.account_user_id)
    )
    return await scene.authorize(db, _TARGETS[target], target_id, caller), caller


@router.get(_SCENE_PATH, response_model=OrganizerSceneResponse)
async def get_scene(
    target: TargetPath,
    target_id: uuid.UUID,
    db: DbSession,
    storage: Storage,
    principal: ReadPrincipal,
) -> OrganizerSceneResponse:
    ref, _ = await _authorize(db, principal, target, target_id)
    return await scene.get_scene(db, storage, ref)


@router.put(_SCENE_PATH, response_model=OrganizerSceneResponse)
async def update_scene(
    target: TargetPath,
    target_id: uuid.UUID,
    body: UpdateOwnerSceneRequest,
    db: DbSession,
    storage: Storage,
    principal: EditPrincipal,
) -> OrganizerSceneResponse:
    ref, caller = await _authorize(db, principal, target, target_id)
    return await scene.update_scene(db, storage, ref, caller, body)


@router.post(_SCENE_PATH + "/{slot}", response_model=OrganizerSceneResponse)
async def upload_scene_image(
    target: TargetPath,
    target_id: uuid.UUID,
    slot: scene.SceneImageSlot,
    db: DbSession,
    storage: Storage,
    principal: EditPrincipal,
    file: ImageFile,
) -> OrganizerSceneResponse:
    """Multipart `file` (JPEG/PNG/WebP, ≤ 15 MB); reads at most one byte
    past the upload limit, after the 404/403 checks."""
    ref, caller = await _authorize(db, principal, target, target_id)
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    return await scene.upload_image(db, storage, ref, caller, slot, data)


@router.delete(_SCENE_PATH + "/custom", response_model=OrganizerSceneResponse)
async def restore_scene_template(
    target: TargetPath,
    target_id: uuid.UUID,
    db: DbSession,
    storage: Storage,
    principal: EditPrincipal,
) -> OrganizerSceneResponse:
    ref, caller = await _authorize(db, principal, target, target_id)
    return await scene.restore_template(db, storage, ref, caller)


@router.delete(_SCENE_PATH + "/{slot}", response_model=OrganizerSceneResponse)
async def delete_scene_image(
    target: TargetPath,
    target_id: uuid.UUID,
    slot: scene.SceneImageSlot,
    db: DbSession,
    storage: Storage,
    principal: EditPrincipal,
) -> OrganizerSceneResponse:
    ref, caller = await _authorize(db, principal, target, target_id)
    return await scene.delete_image(db, storage, ref, caller, slot)
