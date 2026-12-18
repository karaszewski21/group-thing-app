"""Writes and reads of scene templates: the admin's system templates and
each user's own scenes. Every load and lock takes a scope: `SYSTEM` (admin
templates, `owner_party_id IS NULL`), `USER` (any user's scene, for the
admin's block) or a party id (that party's own scenes); a row outside it is
a 404. Validation and the text check run
before any lock; uploads process the image and put the files before the
template row is locked, so the lock covers only the key swap. Lock order:
the `app_settings` row first, then the template row (`FOR NO KEY UPDATE`,
as it is an FK target of groups, terms and settings); an own-scene create
locks the owner's party row (`FOR NO KEY UPDATE`, the cap mutex) and then
only reads the caller's plan limit. A delete (own scene or admin) locks the
referencing groups, then the referencing terms (each `FOR NO KEY UPDATE` in
id order), then the template `FOR UPDATE`, so the foreign keys' `SET NULL` never waits on a row
a group or term save holds while it waits for the template. A blocked scene
is read-only for its owner (no save, upload or avatar clear) but can still
be deleted."""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import UTC, datetime
from typing import Final, Literal

from sqlalchemy import ColumnElement, Select, func, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BusinessConflictException, EntityNotFoundException
from app.core.pagination import PageParams
from app.db import mapped_transaction_conflicts
from app.outbox import service as outbox_service
from app.scenes import queries
from app.scenes.domain import layout as rules
from app.scenes.infrastructure import (
    groups_acl,
    moderation_acl,
    party_acl,
    plans_acl,
    settings_acl,
    users_acl,
)
from app.scenes.models import SceneCategory, SceneTemplate
from app.scenes.schemas import (
    AdminUserScenePage,
    AdminUserSceneResponse,
    CreateSceneTemplateRequest,
    MySceneListResponse,
    MySceneResponse,
    SceneTemplateAdminResponse,
    SceneTemplateListResponse,
    SceneUsage,
    UpdateSceneRequest,
    UpdateSceneTemplateRequest,
    UserSceneCounts,
)
from app.storage import images
from app.storage.outbox_listener import OBJECTS_DELETE
from app.storage.service import ObjectStorage

logger = logging.getLogger(__name__)

SCENE_NOT_FOUND_MESSAGE = "Nie znaleziono szablonu sceny."
USER_SCENE_NOT_FOUND_MESSAGE = "Nie znaleziono sceny."
UPLOAD_DISABLED_MESSAGE = "Dodawanie zdjęć jest chwilowo niedostępne"
SCENE_BLOCKED_MESSAGE = "Ta scena jest zablokowana przez administratora."
USER_SCENES_DISABLED_MESSAGE = "Dodawanie własnych scen jest wyłączone."

Slot = Literal["background", "avatar"]

SYSTEM: Final = "SYSTEM"
USER: Final = "USER"
Scope = Literal["SYSTEM", "USER"] | uuid.UUID


class SceneTemplateNotFound(EntityNotFoundException):
    """404 with the scope's Polish text instead of the generic English format."""

    def __init__(self, template_id: uuid.UUID, scope: Scope = SYSTEM) -> None:
        super().__init__("SceneTemplate", template_id)
        self.args = (SCENE_NOT_FOUND_MESSAGE if scope == SYSTEM else USER_SCENE_NOT_FOUND_MESSAGE,)


class SceneTemplateChangedException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("Ktoś inny zmienił tę scenę. Odśwież stronę.")


class DefaultSceneUnpublishException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__("To domyślna scena. Najpierw wybierz inną w ustawieniach.")


class DefaultSceneDeleteException(BusinessConflictException):
    def __init__(self) -> None:
        super().__init__(
            "To domyślna scena, nie można jej usunąć. Najpierw wybierz inną w ustawieniach."
        )


class SceneBlockedException(BusinessConflictException):
    """An admin-blocked user scene is read-only for its owner."""

    def __init__(self) -> None:
        super().__init__(SCENE_BLOCKED_MESSAGE)


def _scenes_word(count: int) -> str:
    """The Polish accusative of "scena" after a number."""
    if count == 1:
        return "scenę"
    if count % 10 in (2, 3, 4) and count % 100 not in (12, 13, 14):
        return "sceny"
    return "scen"


def limit_message(count: int, limit: int) -> str:
    """The 409 text of a create refused at the per-user limit."""
    if limit == 0:
        return USER_SCENES_DISABLED_MESSAGE
    return (
        f"Masz już {count} {_scenes_word(count)} — to limit. "
        "Usuń nieużywaną scenę, żeby dodać nową."
    )


def _in_scope(scope: Scope) -> ColumnElement[bool]:
    if scope == SYSTEM:
        return SceneTemplate.owner_party_id.is_(None)
    if scope == USER:
        return SceneTemplate.owner_party_id.is_not(None)
    return SceneTemplate.owner_party_id == scope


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


def _my_response(
    template: SceneTemplate, storage: ObjectStorage | None, usage: SceneUsage
) -> MySceneResponse:
    return MySceneResponse(
        **queries.scene_response(template, storage).model_dump(),
        blocked=template.blocked_at is not None,
        avatar_uploaded=template.avatar_media_key is not None,
        usage=usage,
        created_at=template.created_at,
        updated_at=template.updated_at,
    )


def _mine(party_id: uuid.UUID) -> Select[tuple[SceneTemplate, int, int]]:
    """The party's own scenes with their usage counts as correlated
    subqueries, so a list stays one statement."""
    return select(SceneTemplate, *groups_acl.usage_columns(SceneTemplate.id)).where(
        _in_scope(party_id)
    )


async def _load(db: AsyncSession, template_id: uuid.UUID, scope: Scope) -> SceneTemplate:
    template = (
        await db.execute(
            select(SceneTemplate)
            .where(SceneTemplate.id == template_id, _in_scope(scope))
            .execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()
    if template is None:
        raise SceneTemplateNotFound(template_id, scope)
    return template


async def _lock(
    db: AsyncSession, template_id: uuid.UUID, scope: Scope, *, key_share: bool = True
) -> SceneTemplate:
    """`FOR NO KEY UPDATE` by default; `key_share=False` (`FOR UPDATE`) only
    for a delete."""
    template = (
        await db.execute(
            select(SceneTemplate)
            .where(SceneTemplate.id == template_id, _in_scope(scope))
            .with_for_update(key_share=key_share)
            .execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()
    if template is None:
        await db.rollback()
        raise SceneTemplateNotFound(template_id, scope)
    return template


def _ensure_not_blocked(template: SceneTemplate) -> None:
    if template.blocked_at is not None:
        raise SceneBlockedException()


async def list_templates(
    db: AsyncSession, storage: ObjectStorage | None
) -> list[SceneTemplateAdminResponse]:
    default_id = await settings_acl.read_default_template_id(db)
    templates = (
        await db.execute(_ordered(select(SceneTemplate).where(_in_scope(SYSTEM))))
    ).scalars()
    return [_admin_response(template, storage, default_id) for template in templates]


async def list_published(
    db: AsyncSession, storage: ObjectStorage | None
) -> SceneTemplateListResponse:
    default_id = await settings_acl.read_default_template_id(db)
    templates = (
        await db.execute(
            _ordered(select(SceneTemplate).where(_in_scope(SYSTEM), SceneTemplate.is_published))
        )
    ).scalars()
    scenes = [queries.scene_response(template, storage) for template in templates]
    return SceneTemplateListResponse(
        templates=scenes,
        default_template_id=default_id if any(s.id == default_id for s in scenes) else None,
    )


async def get_template(
    db: AsyncSession, storage: ObjectStorage | None, template_id: uuid.UUID
) -> SceneTemplateAdminResponse:
    return await _response(db, await _load(db, template_id, SYSTEM), storage)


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
        template = await _lock(db, template_id, SYSTEM)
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
    scope: Scope,
) -> SceneTemplate:
    """Puts both renditions under a fresh `scenes/{id}/{slot}/{uuid}` prefix
    with no lock held, then locks the template only to swap the key and
    stage the old files' deletion. A blocked scene is refused before the
    upload and again under the lock. The read transaction ends before the
    image work and the storage calls, so no connection idles in a
    transaction meanwhile. On any failure the new files go."""
    if storage is None:
        raise BusinessConflictException(UPLOAD_DISABLED_MESSAGE)
    _ensure_not_blocked(await _load(db, template_id, scope))
    await db.rollback()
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
            template = await _lock(db, template_id, scope)
            _ensure_not_blocked(template)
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
    return template


async def set_background(
    db: AsyncSession, storage: ObjectStorage | None, template_id: uuid.UUID, data: bytes
) -> SceneTemplateAdminResponse:
    """Replaces the background and resets `background_fit` to NULL."""
    template = await _set_media(db, storage, template_id, data, "background", SYSTEM)
    return await _response(db, template, storage)


async def set_avatar(
    db: AsyncSession, storage: ObjectStorage | None, template_id: uuid.UUID, data: bytes
) -> SceneTemplateAdminResponse:
    template = await _set_media(db, storage, template_id, data, "avatar", SYSTEM)
    return await _response(db, template, storage)


async def _clear_avatar(db: AsyncSession, template_id: uuid.UUID, scope: Scope) -> SceneTemplate:
    """Idempotent: the avatar falls back to the background. A blocked scene
    is refused before the no-avatar shortcut, so the answer never depends on
    whether an avatar is set."""
    template = await _load(db, template_id, scope)
    _ensure_not_blocked(template)
    if template.avatar_media_key is not None:
        async with mapped_transaction_conflicts(db):
            template = await _lock(db, template_id, scope)
            if template.blocked_at is not None:
                await db.rollback()
                raise SceneBlockedException()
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
    return template


async def clear_avatar(
    db: AsyncSession, storage: ObjectStorage | None, template_id: uuid.UUID
) -> SceneTemplateAdminResponse:
    return await _response(db, await _clear_avatar(db, template_id, SYSTEM), storage)


async def list_my_scenes(
    db: AsyncSession, storage: ObjectStorage | None, party_id: uuid.UUID
) -> MySceneListResponse:
    """Every own scene, blocked ones included, by name (case-insensitive),
    then creation. `max_scenes` is the caller's plan limit."""
    max_scenes = await plans_acl.max_user_scenes(db, party_id)
    rows = await db.execute(
        _mine(party_id).order_by(func.lower(SceneTemplate.name), SceneTemplate.created_at)
    )
    return MySceneListResponse(
        scenes=[
            _my_response(template, storage, SceneUsage(groups=groups, terms=terms))
            for template, groups, terms in rows.tuples()
        ],
        max_scenes=max_scenes,
    )


async def get_my_scene(
    db: AsyncSession, storage: ObjectStorage | None, template_id: uuid.UUID, party_id: uuid.UUID
) -> MySceneResponse:
    row = (
        await db.execute(
            _mine(party_id)
            .where(SceneTemplate.id == template_id)
            .execution_options(populate_existing=True)
        )
    ).one_or_none()
    if row is None:
        raise SceneTemplateNotFound(template_id, party_id)
    template, groups, terms = row
    return _my_response(template, storage, SceneUsage(groups=groups, terms=terms))


async def count_own_scenes(db: AsyncSession, party_id: uuid.UUID) -> int:
    """The party's own scenes, blocked ones included: the cap's predicate,
    so the count may exceed a lowered limit."""
    return (
        await db.scalar(select(func.count()).select_from(SceneTemplate).where(_in_scope(party_id)))
        or 0
    )


async def create_my_scene(
    db: AsyncSession,
    storage: ObjectStorage | None,
    party_id: uuid.UUID,
    body: CreateSceneTemplateRequest,
) -> MySceneResponse:
    """A draft owned by the caller. Under the party lock, the count of the
    caller's scenes (blocked included) must stay below the plan limit, so
    two concurrent creates never pass it."""
    name = rules.validate_name(body.name)
    category = SceneCategory(rules.validate_category(body.category))
    layout = rules.validate_layout(body.layout.model_dump())
    await moderation_acl.check_scene_texts(name, None)
    async with mapped_transaction_conflicts(db):
        await party_acl.lock_party(db, party_id)
        limit = await plans_acl.max_user_scenes(db, party_id)
        count = await count_own_scenes(db, party_id)
        if count >= limit:
            await db.rollback()
            raise BusinessConflictException(limit_message(count, limit))
        template = SceneTemplate(
            name=name,
            category=category,
            layout=layout,
            owner_party_id=party_id,
            is_published=False,
            sort_order=0,
        )
        db.add(template)
        await db.commit()
    await db.refresh(template)
    return _my_response(template, storage, SceneUsage(groups=0, terms=0))


async def update_my_scene(
    db: AsyncSession,
    storage: ObjectStorage | None,
    template_id: uuid.UUID,
    party_id: uuid.UUID,
    body: UpdateSceneRequest,
) -> MySceneResponse:
    """A full replace guarded by the `updated_at` the owner read. A blocked
    scene is refused before the text check, which skips unchanged texts and
    runs with no transaction open, and again under the lock before the token
    is compared."""
    name = rules.validate_name(body.name)
    category = SceneCategory(rules.validate_category(body.category))
    organizer_role = rules.validate_organizer_role(body.organizer_role)
    layout = rules.validate_layout(body.layout.model_dump())
    fit = rules.validate_fit(
        None if body.background_fit is None else body.background_fit.model_dump()
    )
    stored = await _load(db, template_id, party_id)
    _ensure_not_blocked(stored)
    current_texts = (stored.name, stored.organizer_role)
    await db.rollback()
    await moderation_acl.check_scene_texts(name, organizer_role, current_texts)
    async with mapped_transaction_conflicts(db):
        template = await _lock(db, template_id, party_id)
        if template.blocked_at is not None:
            await db.rollback()
            raise SceneBlockedException()
        if template.updated_at != _naive_utc(body.updated_at):
            await db.rollback()
            raise SceneTemplateChangedException()
        template.name = name
        template.category = category
        template.organizer_role = organizer_role
        template.layout = layout
        template.background_fit = fit
        template.dark = body.dark
        await db.commit()
    return await get_my_scene(db, storage, template_id, party_id)


async def set_my_background(
    db: AsyncSession,
    storage: ObjectStorage | None,
    template_id: uuid.UUID,
    party_id: uuid.UUID,
    data: bytes,
) -> MySceneResponse:
    """Replaces the background and resets `background_fit` to NULL."""
    await _set_media(db, storage, template_id, data, "background", party_id)
    return await get_my_scene(db, storage, template_id, party_id)


async def set_my_avatar(
    db: AsyncSession,
    storage: ObjectStorage | None,
    template_id: uuid.UUID,
    party_id: uuid.UUID,
    data: bytes,
) -> MySceneResponse:
    await _set_media(db, storage, template_id, data, "avatar", party_id)
    return await get_my_scene(db, storage, template_id, party_id)


async def clear_my_avatar(
    db: AsyncSession, storage: ObjectStorage | None, template_id: uuid.UUID, party_id: uuid.UUID
) -> MySceneResponse:
    await _clear_avatar(db, template_id, party_id)
    return await get_my_scene(db, storage, template_id, party_id)


async def _delete_scene(db: AsyncSession, template_id: uuid.UUID, scope: Scope) -> None:
    """Deletes a scene, blocked or not, in the module's lock order. Its
    image files go to the outbox in one row, and the foreign keys' `ON
    DELETE SET NULL` detach every group and term using it, which then fall
    back to the group's scene or the admin default. The default template
    itself is refused; only a system template can be it."""
    await _load(db, template_id, scope)
    async with mapped_transaction_conflicts(db):
        if scope == SYSTEM and await settings_acl.lock_default_template_id(db) == template_id:
            await db.rollback()
            raise DefaultSceneDeleteException()
        await groups_acl.lock_referencing_groups(db, template_id)
        await groups_acl.lock_referencing_terms(db, template_id)
        template = await _lock(db, template_id, scope, key_share=False)
        keys = [
            key
            for prefix in (template.background_media_key, template.avatar_media_key)
            if prefix is not None
            for key in queries.rendition_keys(prefix)
        ]
        if keys:
            await outbox_service.append(db, event_type=OBJECTS_DELETE, payload={"keys": keys})
        await db.delete(template)
        await db.commit()


async def delete_my_scene(db: AsyncSession, template_id: uuid.UUID, party_id: uuid.UUID) -> None:
    await _delete_scene(db, template_id, party_id)


async def delete_template(db: AsyncSession, template_id: uuid.UUID) -> None:
    await _delete_scene(db, template_id, SYSTEM)


async def delete_user_scene(db: AsyncSession, template_id: uuid.UUID) -> None:
    """The admin's delete of any user's scene."""
    await _delete_scene(db, template_id, USER)


def _with_usage(
    query_filter: ColumnElement[bool],
) -> Select[tuple[SceneTemplate, int, int]]:
    """User scenes matching `query_filter` with their usage counts as
    correlated subqueries."""
    return select(SceneTemplate, *groups_acl.usage_columns(SceneTemplate.id)).where(
        _in_scope(USER), query_filter
    )


async def _admin_user_responses(
    db: AsyncSession,
    storage: ObjectStorage | None,
    rows: list[tuple[SceneTemplate, int, int]],
) -> list[AdminUserSceneResponse]:
    """Builds the admin items with the owner names from one batched lookup."""
    names = await users_acl.display_names(
        db, {template.owner_party_id for template, _, _ in rows if template.owner_party_id}
    )
    responses = []
    for template, groups, terms in rows:
        owner_party_id = template.owner_party_id
        assert owner_party_id is not None  # the USER scope selects owned rows only
        responses.append(
            AdminUserSceneResponse(
                id=template.id,
                name=template.name,
                organizer_role=template.organizer_role,
                owner_party_id=owner_party_id,
                owner_name=names.get(owner_party_id, ""),
                avatar=queries.scene_avatar(
                    storage,
                    template.avatar_media_key,
                    template.background_media_key,
                    template.background_fit,
                ),
                usage=SceneUsage(groups=groups, terms=terms),
                blocked=template.blocked_at is not None,
                created_at=template.created_at,
            )
        )
    return responses


async def list_user_scenes(
    db: AsyncSession, storage: ObjectStorage | None, blocked: bool | None, params: PageParams
) -> AdminUserScenePage:
    """Every user's scenes, newest first; `blocked` `None` lists all, else
    only the blocked or only the active ones. Three statements whatever the
    page: the counts, the page with its usage, the owner names."""
    is_blocked = SceneTemplate.blocked_at.is_not(None)
    all_count, blocked_count = (
        await db.execute(
            select(func.count(), func.count().filter(is_blocked)).where(_in_scope(USER))
        )
    ).one()
    counts = UserSceneCounts(all=all_count, active=all_count - blocked_count, blocked=blocked_count)
    if blocked is None:
        query_filter: ColumnElement[bool] = true()
        total = counts.all
    elif blocked:
        query_filter, total = is_blocked, counts.blocked
    else:
        query_filter, total = SceneTemplate.blocked_at.is_(None), counts.active
    rows = list(
        (
            await db.execute(
                _with_usage(query_filter)
                .order_by(SceneTemplate.created_at.desc(), SceneTemplate.id.desc())
                .offset(params.offset)
                .limit(params.size)
            )
        ).tuples()
    )
    return AdminUserScenePage(
        items=await _admin_user_responses(db, storage, rows),
        total=total,
        page=params.page,
        size=params.size,
        counts=counts,
    )


async def set_user_scene_blocked(
    db: AsyncSession, storage: ObjectStorage | None, template_id: uuid.UUID, blocked: bool
) -> AdminUserSceneResponse:
    """Sets or clears `blocked_at` under `FOR NO KEY UPDATE`; idempotent, so
    a repeated block keeps the first time. The ORM update bumps `updated_at`,
    so an owner editor holding the old token gets the blocked 409. A system
    or missing id is a 404."""
    async with mapped_transaction_conflicts(db):
        template = await _lock(db, template_id, USER)
        if blocked and template.blocked_at is None:
            template.blocked_at = datetime.utcnow()
        elif not blocked and template.blocked_at is not None:
            template.blocked_at = None
        await db.commit()
    rows = list(
        (
            await db.execute(
                _with_usage(SceneTemplate.id == template_id).execution_options(
                    populate_existing=True
                )
            )
        ).tuples()
    )
    if not rows:
        raise SceneTemplateNotFound(template_id, USER)
    return (await _admin_user_responses(db, storage, rows))[0]
