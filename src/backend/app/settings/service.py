"""The single `app_settings` row: the fresh read used by every consumer, the
admin's compare-on-write and the system meeting avatar. Lock order: the
settings row first, then a scene template (as in the template PUT)."""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BusinessConflictException
from app.db import mapped_transaction_conflicts
from app.outbox import service as outbox_service
from app.settings.infrastructure import scenes_acl
from app.settings.models import AppSettings
from app.settings.schemas import (
    AppSettingsResponse,
    AppSettingsUpdateRequest,
    MeetingAvatarResponse,
)
from app.storage import images
from app.storage.outbox_listener import OBJECTS_DELETE
from app.storage.service import ObjectStorage

logger = logging.getLogger(__name__)

MAX_FEATURED_ITEMS_LIMIT = 20
_MAX_FEATURED_ITEMS_LABEL = "Limit wyróżnionych rzeczy"
MAX_USER_SCENES_LIMIT = 100
_MAX_USER_SCENES_LABEL = "Limit scen na użytkownika"
DEFAULT_SCENE_UNPUBLISHED_MESSAGE = "Domyślna scena musi być opublikowanym szablonem."
UPLOAD_DISABLED_MESSAGE = "Dodawanie zdjęć jest chwilowo niedostępne"
MEETING_AVATAR_PREFIX = "settings/meeting-avatar"


class AppSettingsChangedException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("Ustawienia zostały zmienione w międzyczasie. Odśwież stronę.")


async def load_settings(db: AsyncSession) -> AppSettings:
    """The seeded settings row, read fresh on every use, so a change applies
    to the next read."""
    return (await db.execute(select(AppSettings))).scalar_one()


async def _lock_settings(db: AsyncSession) -> AppSettings:
    return (await db.execute(select(AppSettings).with_for_update())).scalar_one()


async def max_featured_items(db: AsyncSession) -> int:
    return (await load_settings(db)).max_featured_items


def _meeting_avatar(
    storage: ObjectStorage | None, avatar_key: str | None
) -> MeetingAvatarResponse | None:
    if storage is None or avatar_key is None:
        return None
    url, thumb_url = scenes_acl.rendition_urls(storage, avatar_key)
    return MeetingAvatarResponse(url=url, thumb_url=thumb_url)


def settings_response(settings: AppSettings, storage: ObjectStorage | None) -> AppSettingsResponse:
    return AppSettingsResponse(
        max_featured_items=settings.max_featured_items,
        default_scene_template_id=settings.default_scene_template_id,
        meeting_avatar=_meeting_avatar(storage, settings.meeting_avatar_key),
        max_user_scenes=settings.max_user_scenes,
        updated_at=settings.updated_at,
    )


async def get_meeting_avatar(
    db: AsyncSession, storage: ObjectStorage | None
) -> MeetingAvatarResponse | None:
    """The public read: the renditions, or `None` when nothing is uploaded
    or storage is off."""
    return _meeting_avatar(storage, (await load_settings(db)).meeting_avatar_key)


def _validate_range(value: int, label: str, limit: int) -> None:
    if value < 0:
        raise ValueError(f"{label} musi być liczbą całkowitą ≥ 0.")
    if value > limit:
        raise ValueError(f"{label} musi być liczbą całkowitą ≤ {limit}.")


def _validate(body: AppSettingsUpdateRequest) -> None:
    """Raises `ValueError` (400) with the Polish message that applies."""
    _validate_range(body.max_featured_items, _MAX_FEATURED_ITEMS_LABEL, MAX_FEATURED_ITEMS_LIMIT)
    _validate_range(body.max_user_scenes, _MAX_USER_SCENES_LABEL, MAX_USER_SCENES_LIMIT)


def _naive_utc(value: datetime) -> datetime:
    return value if value.tzinfo is None else value.astimezone(UTC).replace(tzinfo=None)


async def update_settings(db: AsyncSession, body: AppSettingsUpdateRequest) -> AppSettings:
    """A full replace guarded by the `updated_at` the admin read: a change
    saved in between is a 409, never overwritten. The compare comes before
    the published check, so a stale form asks for a refresh rather than
    rejecting a template unpublished meanwhile. Lowering a limit keeps the
    existing featured marks and user scenes."""
    _validate(body)
    async with mapped_transaction_conflicts(db):
        settings = await _lock_settings(db)
        if settings.updated_at != _naive_utc(body.updated_at):
            await db.rollback()
            raise AppSettingsChangedException()
        template_id = body.default_scene_template_id
        if template_id is not None and not await scenes_acl.lock_published(db, template_id):
            await db.rollback()
            raise ValueError(DEFAULT_SCENE_UNPUBLISHED_MESSAGE)
        settings.max_featured_items = body.max_featured_items
        settings.default_scene_template_id = template_id
        settings.max_user_scenes = body.max_user_scenes
        await db.commit()
    await db.refresh(settings)
    return settings


async def _stage_delete(db: AsyncSession, prefix: str) -> None:
    await outbox_service.append(
        db, event_type=OBJECTS_DELETE, payload={"keys": scenes_acl.rendition_keys(prefix)}
    )


async def set_meeting_avatar(
    db: AsyncSession, storage: ObjectStorage | None, data: bytes
) -> AppSettings:
    """Puts both renditions under a fresh `settings/meeting-avatar/{uuid}`
    prefix with no lock held, then locks the settings row only to swap the
    key and stage the old files' deletion. On any failure the new files go."""
    if storage is None:
        raise BusinessConflictException(UPLOAD_DISABLED_MESSAGE)
    processed = await asyncio.to_thread(images.process_upload, data)
    prefix = f"{MEETING_AVATAR_PREFIX}/{uuid.uuid4()}"
    large_key, thumb_key = scenes_acl.rendition_keys(prefix)
    stored: list[str] = []
    try:
        await storage.put(large_key, processed.large, "image/webp", public=True)
        stored.append(large_key)
        await storage.put(thumb_key, processed.thumb, "image/webp", public=True)
        stored.append(thumb_key)
        async with mapped_transaction_conflicts(db):
            settings = await _lock_settings(db)
            previous = settings.meeting_avatar_key
            settings.meeting_avatar_key = prefix
            if previous is not None:
                await _stage_delete(db, previous)
            await db.commit()
    except Exception:
        await db.rollback()
        if stored:
            try:
                await storage.delete(stored)
            except Exception:
                logger.exception("Could not delete orphaned meeting avatar files %s", stored)
        raise
    await db.refresh(settings)
    return settings


async def clear_meeting_avatar(db: AsyncSession) -> AppSettings:
    """Idempotent: `updated_at` moves only when an avatar was cleared."""
    settings = await load_settings(db)
    if settings.meeting_avatar_key is not None:
        async with mapped_transaction_conflicts(db):
            settings = await _lock_settings(db)
            previous = settings.meeting_avatar_key
            if previous is not None:
                settings.meeting_avatar_key = None
                await _stage_delete(db, previous)
            await db.commit()
        await db.refresh(settings)
    return settings
