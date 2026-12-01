"""Admin writes and reads of scene templates. Validation runs before any
lock; uploads process the image and put the files before the template row
is locked, so the lock covers only the key swap. Lock order: the
`app_settings` row first, then the template row (`FOR NO KEY UPDATE`, as it
is an FK target of groups, terms and settings)."""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import UTC, datetime
from typing import Literal

from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BusinessConflictException, EntityNotFoundException
from app.db import mapped_transaction_conflicts
from app.outbox import service as outbox_service
from app.scenes import queries
from app.scenes.domain import layout as rules
from app.scenes.infrastructure import settings_acl
from app.scenes.models import SceneCategory, SceneTemplate
from app.scenes.schemas import (
    CreateSceneTemplateRequest,
    SceneTemplateAdminResponse,
    SceneTemplateListResponse,
    UpdateSceneTemplateRequest,
)
from app.storage import images
from app.storage.outbox_listener import OBJECTS_DELETE
from app.storage.service import ObjectStorage

logger = logging.getLogger(__name__)

SCENE_NOT_FOUND_MESSAGE = "Nie znaleziono szablonu sceny."
UPLOAD_DISABLED_MESSAGE = "Dodawanie zdjęć jest chwilowo niedostępne"

Slot = Literal["background", "avatar"]


class SceneTemplateNotFound(EntityNotFoundException):
    """404 with the Polish text instead of the generic English format."""

    def __init__(self, template_id: uuid.UUID) -> None:
        super().__init__("SceneTemplate", template_id)
        self.args = (SCENE_NOT_FOUND_MESSAGE,)


class SceneTemplateChangedException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("Ktoś inny zmienił tę scenę. Odśwież stronę.")


class DefaultSceneUnpublishException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("To domyślna scena. Najpierw wybierz inną w ustawieniach.")


def _naive_utc(value: datetime) -> datetime:
    return value if value.tzinfo is None else value.astimezone(UTC).replace(tzinfo=None)


def _ordered(query: Select[tuple[SceneTemplate]]) -> Select[tuple[SceneTemplate]]:
    """The admin order: category ordinal, `sort_order`, name."""
    return query.order_by(queries.category_ordinal(), SceneTemplate.sort_order, SceneTemplate.name)


def _admin_response(
    template: SceneTemplate, storage: ObjectStorage | None, default_id: uuid.UUID | None
) -> SceneTemplateAdminResponse:
    return SceneTemplateAdminResponse(
        **queries.scene_response(template, storage).model_dump(),
        sort_order=template.sort_order,
        avatar_uploaded=template.avatar_media_key is not None,
        is_default=template.id == default_id,
        created_at=template.created_at,
        updated_at=template.updated_at,
    )


async def _response(
    db: AsyncSession, template: SceneTemplate, storage: ObjectStorage | None
) -> SceneTemplateAdminResponse:
    return _admin_response(template, storage, await settings_acl.read_default_template_id(db))


async def _load(db: AsyncSession, template_id: uuid.UUID) -> SceneTemplate:
    template = await db.get(SceneTemplate, template_id)
    if template is None:
        raise SceneTemplateNotFound(template_id)
    return template


async def _lock(db: AsyncSession, template_id: uuid.UUID) -> SceneTemplate:
    template = (
        await db.execute(
            select(SceneTemplate)
            .where(SceneTemplate.id == template_id)
            .with_for_update(key_share=True)
            .execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()
    if template is None:
        await db.rollback()
        raise SceneTemplateNotFound(template_id)
    return template


async def list_templates(
    db: AsyncSession, storage: ObjectStorage | None
) -> list[SceneTemplateAdminResponse]:
    default_id = await settings_acl.read_default_template_id(db)
    templates = (await db.execute(_ordered(select(SceneTemplate)))).scalars()
    return [_admin_response(template, storage, default_id) for template in templates]


async def list_published(
    db: AsyncSession, storage: ObjectStorage | None
) -> SceneTemplateListResponse:
    default_id = await settings_acl.read_default_template_id(db)
    templates = (
        await db.execute(_ordered(select(SceneTemplate).where(SceneTemplate.is_published)))
    ).scalars()
    scenes = [queries.scene_response(template, storage) for template in templates]
    return SceneTemplateListResponse(
        templates=scenes,
        default_template_id=default_id if any(s.id == default_id for s in scenes) else None,
    )


async def get_template(
    db: AsyncSession, storage: ObjectStorage | None, template_id: uuid.UUID
) -> SceneTemplateAdminResponse:
    return await _response(db, await _load(db, template_id), storage)


async def create_template(
    db: AsyncSession, storage: ObjectStorage | None, body: CreateSceneTemplateRequest
) -> SceneTemplateAdminResponse:
    template = SceneTemplate(
        name=rules.validate_name(body.name),
        category=SceneCategory(rules.validate_category(body.category)),
        layout=rules.validate_layout(body.layout.model_dump()),
    )
    db.add(template)
    await db.commit()
    await db.refresh(template)
    return await _response(db, template, storage)


async def update_template(
    db: AsyncSession,
    storage: ObjectStorage | None,
    template_id: uuid.UUID,
    body: UpdateSceneTemplateRequest,
) -> SceneTemplateAdminResponse:
    """A full replace guarded by the `updated_at` the admin read. The
    default template cannot be unpublished."""
    name = rules.validate_name(body.name)
    category = SceneCategory(rules.validate_category(body.category))
    organizer_role = rules.validate_organizer_role(body.organizer_role)
    layout = rules.validate_layout(body.layout.model_dump())
    fit = rules.validate_fit(
        None if body.background_fit is None else body.background_fit.model_dump()
    )
    sort_order = rules.validate_sort_order(body.sort_order)
    async with mapped_transaction_conflicts(db):
        default_id = await settings_acl.lock_default_template_id(db)
        template = await _lock(db, template_id)
        if template.updated_at != _naive_utc(body.updated_at):
            await db.rollback()
            raise SceneTemplateChangedException()
        if template.id == default_id and not body.is_published:
            await db.rollback()
            raise DefaultSceneUnpublishException()
        template.name = name
        template.category = category
        template.organizer_role = organizer_role
        template.layout = layout
        template.background_fit = fit
        template.dark = body.dark
        template.is_published = body.is_published
        template.sort_order = sort_order
        await db.commit()
    await db.refresh(template)
    return _admin_response(template, storage, default_id)


async def _set_media(
    db: AsyncSession,
    storage: ObjectStorage | None,
    template_id: uuid.UUID,
    data: bytes,
    slot: Slot,
) -> SceneTemplateAdminResponse:
    """Puts both renditions under a fresh `scenes/{id}/{slot}/{uuid}` prefix
    with no lock held, then locks the template only to swap the key and
    stage the old files' deletion. On any failure the new files go."""
    if storage is None:
        raise BusinessConflictException(UPLOAD_DISABLED_MESSAGE)
    await _load(db, template_id)
    processed = await asyncio.to_thread(images.process_upload, data)
    prefix = f"scenes/{template_id}/{slot}/{uuid.uuid4()}"
    large_key, thumb_key = queries.rendition_keys(prefix)
    stored: list[str] = []
    try:
        await storage.put(large_key, processed.large, "image/webp", public=True)
        stored.append(large_key)
        await storage.put(thumb_key, processed.thumb, "image/webp", public=True)
        stored.append(thumb_key)
        async with mapped_transaction_conflicts(db):
            template = await _lock(db, template_id)
            if slot == "background":
                previous = template.background_media_key
                template.background_media_key = prefix
                template.background_fit = None
            else:
                previous = template.avatar_media_key
                template.avatar_media_key = prefix
            if previous is not None:
                await outbox_service.append(
                    db,
                    event_type=OBJECTS_DELETE,
                    payload={"keys": queries.rendition_keys(previous)},
                )
            await db.commit()
    except Exception:
        await db.rollback()
        if stored:
            try:
                await storage.delete(stored)
            except Exception:
                logger.exception("Could not delete orphaned scene files %s", stored)
        raise
    await db.refresh(template)
    return await _response(db, template, storage)


async def set_background(
    db: AsyncSession, storage: ObjectStorage | None, template_id: uuid.UUID, data: bytes
) -> SceneTemplateAdminResponse:
    """Replaces the background and resets `background_fit` to NULL."""
    return await _set_media(db, storage, template_id, data, "background")


async def set_avatar(
    db: AsyncSession, storage: ObjectStorage | None, template_id: uuid.UUID, data: bytes
) -> SceneTemplateAdminResponse:
    return await _set_media(db, storage, template_id, data, "avatar")


async def clear_avatar(
    db: AsyncSession, storage: ObjectStorage | None, template_id: uuid.UUID
) -> SceneTemplateAdminResponse:
    """Idempotent: the avatar falls back to the background."""
    template = await _load(db, template_id)
    if template.avatar_media_key is not None:
        async with mapped_transaction_conflicts(db):
            template = await _lock(db, template_id)
            previous = template.avatar_media_key
            if previous is not None:
                template.avatar_media_key = None
                await outbox_service.append(
                    db,
                    event_type=OBJECTS_DELETE,
                    payload={"keys": queries.rendition_keys(previous)},
                )
            await db.commit()
        await db.refresh(template)
    return await _response(db, template, storage)
