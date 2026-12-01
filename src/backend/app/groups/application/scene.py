"""The active organizer's scene editor for a group or one term: the
editable state, the token-guarded layout/crop/dim PUT, the scene image
uploads and deletes, and the restore of the template.

Checks run 404 (missing or soft-deleted group, a term of one) → 403 (the
group's active organizer only, no ADMIN exception) → 400 (validators) →
locks → 409. Every write locks the group's party (the media owner lock),
then the target row `FOR NO KEY UPDATE`, then, when a term copies its
group's scene, the group row `FOR SHARE`, and re-checks the group and the
organizer under those locks.

Scene writes are Core updates and never bump the ORM version column
(`updated_at`), so the group and term edit forms get no spurious 409; the
editor's own token is `scene_updated_at` (naive UTC). A term's first scene
write is a copy-on-write: it pins the effective template and copies the
group's resolved layout, fit, dim and APPROVED images as fresh files.
Copied files are deleted again whenever the write's transaction fails."""

from __future__ import annotations

import logging
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal

from sqlalchemy import select, true, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import (
    AccessDeniedException,
    BusinessConflictException,
    EntityNotFoundException,
)
from app.db import mapped_transaction_conflicts
from app.moderation.status import ModerationStatus
from app.storage.service import ObjectStorage

from ..infrastructure import media_acl, scenes_acl
from ..models import Group, Term
from ..schemas import OrganizerSceneResponse, UpdateOwnerSceneRequest
from .circles import is_active_group_organizer

logger = logging.getLogger(__name__)

SceneTargetKind = Literal["group", "term"]
SceneImageSlot = Literal["background", "avatar"]

_SLOT_KINDS = {"background": media_acl.SCENE_BACKGROUND, "avatar": media_acl.SCENE_AVATAR}


class SceneChangedException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("Ktoś inny zmienił tę scenę. Odśwież stronę.")


@dataclass(frozen=True)
class SceneCaller:
    party_id: uuid.UUID
    user_id: uuid.UUID


@dataclass(frozen=True)
class SceneRef:
    """A resolved target: the group or term and the group behind it."""

    target: SceneTargetKind
    id: uuid.UUID
    group_id: uuid.UUID
    group_party_id: uuid.UUID

    @property
    def media_target(self) -> media_acl.SceneTarget:
        if self.target == "group":
            return media_acl.SceneTarget(group_id=self.id)
        return media_acl.SceneTarget(term_id=self.id)

    @property
    def is_term(self) -> bool:
        return self.target == "term"


def _naive_utc(value: datetime | None) -> datetime | None:
    if value is None or value.tzinfo is None:
        return value
    return value.astimezone(UTC).replace(tzinfo=None)


async def _resolve(db: AsyncSession, target: SceneTargetKind, target_id: uuid.UUID) -> SceneRef:
    """404 for a missing or soft-deleted group, or a term of one."""
    if target == "group":
        party_id = await db.scalar(
            select(Group.party_id).where(Group.id == target_id, Group.deleted_at.is_(None))
        )
        if party_id is None:
            raise EntityNotFoundException("Group", target_id)
        return SceneRef("group", target_id, target_id, party_id)
    row = (
        await db.execute(
            select(Term.circle_group_id, Group.party_id)
            .join(Group, Group.id == Term.circle_group_id)
            .where(Term.id == target_id, Group.deleted_at.is_(None))
        )
    ).first()
    if row is None:
        raise EntityNotFoundException("Term", target_id)
    return SceneRef("term", target_id, row.circle_group_id, row.party_id)


async def authorize(
    db: AsyncSession, target: SceneTargetKind, target_id: uuid.UUID, caller: SceneCaller
) -> SceneRef:
    """404 before 403: the target must exist and the caller must be the
    active organizer of its group (an ADMIN who is not gets 403)."""
    ref = await _resolve(db, target, target_id)
    if not await is_active_group_organizer(db, ref.group_id, caller.party_id):
        raise AccessDeniedException
    return ref


async def get_scene(
    db: AsyncSession, storage: ObjectStorage | None, ref: SceneRef
) -> OrganizerSceneResponse:
    """The editor state, from a fresh select of the target."""
    state = await scenes_acl.load_owner_scene_state(
        db,
        storage,
        group_id=None if ref.is_term else ref.id,
        term_id=ref.id if ref.is_term else None,
    )
    owner = media_acl.SceneTarget(group_id=ref.group_id) if state.inherits else ref.media_target
    images = await media_acl.load_scene_media(db, storage, owner)
    if state.inherits:
        images = {
            kind: image
            for kind, image in images.items()
            if image.status == ModerationStatus.APPROVED
        }
    template = state.template
    layout = state.custom_layout
    if layout is None and template is not None:
        layout = template.layout.model_dump()
    return OrganizerSceneResponse(
        target=ref.target,
        inherits=state.inherits,
        template=template,
        layout=None if layout is None else scenes_acl.SceneLayout.model_validate(layout),
        layout_customized=state.custom_layout is not None,
        background=images.get(media_acl.SCENE_BACKGROUND),
        avatar=images.get(media_acl.SCENE_AVATAR),
        background_fit=(
            None
            if state.custom_background_fit is None
            else scenes_acl.BackgroundFit.model_validate(state.custom_background_fit)
        ),
        background_dim=(
            scenes_acl.DEFAULT_DIM
            if state.custom_background_dim is None
            else state.custom_background_dim
        ),
        scene_updated_at=state.scene_updated_at,
        own_template_id=state.own_template_id,
    )


@dataclass(frozen=True)
class _Locked:
    owns: bool
    scene_updated_at: datetime | None


async def _lock(db: AsyncSession, ref: SceneRef, caller: SceneCaller) -> _Locked:
    """Group party → target row `FOR NO KEY UPDATE`, then the 404/403
    re-check under the locks (the group may have been deleted or the
    leadership ended since the unlocked check)."""
    await media_acl.lock_owner(db, ref.group_party_id)
    if ref.is_term:
        row = (
            await db.execute(
                select(Term.scene_updated_at, scenes_acl.term_owns_scene().label("owns"))
                .where(Term.id == ref.id)
                .with_for_update(key_share=True, of=Term)
            )
        ).first()
    else:
        row = (
            await db.execute(
                select(Group.scene_updated_at, true().label("owns"))
                .where(Group.id == ref.id)
                .with_for_update(key_share=True)
            )
        ).first()
    live = await db.scalar(
        select(Group.id).where(Group.id == ref.group_id, Group.deleted_at.is_(None))
    )
    if row is None or live is None:
        raise EntityNotFoundException("Term" if ref.is_term else "Group", ref.id)
    if not await is_active_group_organizer(db, ref.group_id, caller.party_id):
        raise AccessDeniedException
    return _Locked(owns=row.owns, scene_updated_at=row.scene_updated_at)


async def _write(db: AsyncSession, ref: SceneRef, **values: Any) -> None:
    """A Core update of the target's scene columns; never the ORM version."""
    model: type[Group] | type[Term] = Term if ref.is_term else Group
    await db.execute(
        update(model)
        .where(model.id == ref.id)
        .values(**values)
        .execution_options(synchronize_session=False)
    )


async def _copy_on_write(
    db: AsyncSession,
    storage: ObjectStorage | None,
    ref: SceneRef,
    locked: _Locked,
    caller: SceneCaller,
) -> list[str]:
    """A term's first scene write: pin the effective template and copy the
    group's resolved layout, fit, dim and APPROVED images. Returns the
    copied storage keys; nothing to do for a group or an owning term."""
    if not ref.is_term or locked.owns:
        return []
    group = await scenes_acl.lock_group_scene_for_copy(db, ref.group_id)
    await _write(
        db,
        ref,
        scene_template_id=group.template_id,
        custom_layout=group.layout,
        custom_background_fit=group.background_fit,
        custom_background_dim=group.background_dim,
    )
    return await media_acl.copy_scene_media(
        db,
        storage,
        media_acl.SceneTarget(group_id=ref.group_id),
        ref.media_target,
        ref.group_party_id,
        caller.user_id,
    )


async def _delete_copies(storage: ObjectStorage | None, keys: list[str]) -> None:
    if storage is None or not keys:
        return
    try:
        await storage.delete(keys)
    except Exception:
        logger.exception("Could not delete the copied files of a failed scene write")


async def _copying_write(
    db: AsyncSession,
    storage: ObjectStorage | None,
    ref: SceneRef,
    caller: SceneCaller,
    apply: Callable[[], Awaitable[None]],
    *,
    check: Callable[[_Locked], None] | None = None,
) -> None:
    """Lock, `check` (before any copy), copy-on-write, `apply`, commit. On
    any failure the session is rolled back and the copied files are
    deleted."""
    copied: list[str] = []
    try:
        async with mapped_transaction_conflicts(db):
            locked = await _lock(db, ref, caller)
            if check is not None:
                check(locked)
            copied = await _copy_on_write(db, storage, ref, locked, caller)
            await apply()
            await db.commit()
    except Exception:
        await db.rollback()
        await _delete_copies(storage, copied)
        raise


async def update_scene(
    db: AsyncSession,
    storage: ObjectStorage | None,
    ref: SceneRef,
    caller: SceneCaller,
    body: UpdateOwnerSceneRequest,
) -> OrganizerSceneResponse:
    """A full replace of the custom layout, crop and dim, guarded by the
    token the editor read (compared like `IS NOT DISTINCT FROM`: `None`
    matches only a never-written target)."""
    layout = scenes_acl.validate_layout(body.layout.model_dump())
    fit = scenes_acl.validate_fit(
        None if body.background_fit is None else body.background_fit.model_dump()
    )
    dim = scenes_acl.validate_dim(body.background_dim)
    token = _naive_utc(body.scene_updated_at)

    def check(locked: _Locked) -> None:
        if locked.scene_updated_at != token:
            raise SceneChangedException()

    async def apply() -> None:
        await _write(
            db,
            ref,
            custom_layout=layout,
            custom_background_fit=fit,
            custom_background_dim=dim,
            scene_updated_at=datetime.utcnow(),
        )

    await _copying_write(db, storage, ref, caller, apply, check=check)
    return await get_scene(db, storage, ref)


def _image_reset(slot: SceneImageSlot) -> dict[str, Any]:
    """The token bump of an image change; a new or removed background also
    drops the crop made for the old one."""
    values: dict[str, Any] = {"scene_updated_at": datetime.utcnow()}
    if slot == "background":
        values["custom_background_fit"] = None
    return values


async def upload_image(
    db: AsyncSession,
    storage: ObjectStorage | None,
    ref: SceneRef,
    caller: SceneCaller,
    slot: SceneImageSlot,
    data: bytes,
) -> OrganizerSceneResponse:
    """The new scene image of `slot`, APPROVED and public at once. The image
    is processed and stored before any lock; under the owner lock
    `on_locked` locks the target, re-checks it, does the copy-on-write and
    the token bump, and hands the copied keys to the upload's cleanup."""

    async def on_locked(session: AsyncSession) -> list[str]:
        locked = await _lock(session, ref, caller)
        copied = await _copy_on_write(session, storage, ref, locked, caller)
        try:
            await _write(session, ref, **_image_reset(slot))
        except Exception:
            await _delete_copies(storage, copied)
            raise
        return copied

    async with mapped_transaction_conflicts(db):
        await media_acl.upload_media(
            db,
            storage,
            ref.group_party_id,
            caller.user_id,
            _SLOT_KINDS[slot],
            data,
            target=ref.media_target,
            on_locked=on_locked,
        )
    return await get_scene(db, storage, ref)


async def delete_image(
    db: AsyncSession,
    storage: ObjectStorage | None,
    ref: SceneRef,
    caller: SceneCaller,
    slot: SceneImageSlot,
) -> OrganizerSceneResponse:
    """„Usuń tło” / „Użyj tła sceny”: removes the target's images of `slot`
    (any status, files through the outbox) and bumps the token. An
    inheriting term first copies its group's scene, so only that image goes;
    otherwise idempotent."""

    async def apply() -> None:
        await media_acl.delete_scene_media(db, ref.media_target, [_SLOT_KINDS[slot]])
        await _write(db, ref, **_image_reset(slot))

    await _copying_write(db, storage, ref, caller, apply)
    return await get_scene(db, storage, ref)


async def restore_template(
    db: AsyncSession, storage: ObjectStorage | None, ref: SceneRef, caller: SceneCaller
) -> OrganizerSceneResponse:
    """„Przywróć szablon”: clears the custom layout, crop and dim and the own
    images, and bumps the token. A term keeps its pinned template. On an
    inheriting term there is nothing of its own to clear: a no-op that
    copies nothing and keeps the token."""
    async with mapped_transaction_conflicts(db):
        locked = await _lock(db, ref, caller)
        if ref.is_term and not locked.owns:
            await db.rollback()
        else:
            await media_acl.delete_scene_media(
                db, ref.media_target, [media_acl.SCENE_BACKGROUND, media_acl.SCENE_AVATAR]
            )
            await _write(
                db,
                ref,
                custom_layout=None,
                custom_background_fit=None,
                custom_background_dim=None,
                scene_updated_at=datetime.utcnow(),
            )
            await db.commit()
    return await get_scene(db, storage, ref)
