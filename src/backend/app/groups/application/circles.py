"""Circle CRUD and leadership transfer (strictly 1:N) use cases.

`circles` and `leaderships` are a single module: `assign_leadership` needs
`get_group` while `get_own_circle` / `update_group` need
`list_active_leaderships_for_party` / `_require_active_organizer`, so the
two form a genuine import cycle and are merged here per the import-cycle
rule (no `TYPE_CHECKING` / local-import hacks).

Ownership checks the coarse `AUTHORIZATION_MATRIX` can't express live here,
raising `AccessDeniedException` — per `standards/backend/security.md`.
"""

from __future__ import annotations

import logging
import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import cast

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import clock
from app.core.errors import (
    AccessDeniedException,
    BusinessConflictException,
    EntityNotFoundException,
)
from app.core.pagination import PageParams
from app.db import mapped_transaction_conflicts
from app.moderation import rules
from app.moderation.text_guard import TextField, check_text
from app.party.models import PartyType
from app.party.service import create_party

from ..infrastructure import locations_acl, media_acl, repository, scenes_acl
from ..models import Group, GroupRoleType, GroupVisibility, Leadership
from ..schemas import CreateCircleRequest, ModerationGroupResponse, UpdateGroupRequest
from .group_roles import get_or_create_active_group_role
from .term_payments import derive_payment_method, ensure_payment_url_has_price

logger = logging.getLogger(__name__)

# --- Groups (Circles) ---------------------------------------------------------


async def _check_description(description: str | None, current: str | None = None) -> None:
    """The description renders on the public group terms page and in search,
    so it passes the same checks as a product description."""
    rules.ensure_no_contact_info(description)
    await check_text(TextField.GROUP_DESCRIPTION, description, current)


async def create_circle(db: AsyncSession, data: CreateCircleRequest) -> Group:
    await check_text(TextField.GROUP_NAME, data.name)
    await _check_description(data.description)
    party = await create_party(db, PartyType.ORGANIZATION)
    group = Group(party_id=cast(uuid.UUID, party.id), name=data.name, description=data.description)
    db.add(group)
    await db.commit()
    await db.refresh(group)
    return group


async def get_own_circle(db: AsyncSession, organizer_party_id: uuid.UUID) -> Group | None:
    """`None` (not an exception) when the caller doesn't currently lead any
    Circle — mirrors `app.organizations.service.get_own_organization`'s
    resolve-or-None shape. Resolves via `list_active_leaderships_for_party`
    (already exists) rather than a new query — a party's "own circle" is
    whichever circle they currently, actively lead."""
    leaderships = await list_active_leaderships_for_party(db, organizer_party_id)
    if not leaderships:
        return None
    return await get_group(db, leaderships[0].to_group_id)


async def create_own_circle(
    db: AsyncSession,
    organizer_party_id: uuid.UUID,
    circle_name: str,
    description: str | None = None,
) -> Group:
    """Self-service 'become an Organizer': creates a brand-new Circle and
    assigns `organizer_party_id` as its leader in one call. Idempotent by
    design (mirrors `create_own_organization`) — a caller who already leads
    a Circle gets that same Circle back rather than a second one, so
    repeat/retry calls from the "Dodaj pierwszy termin" flow never create
    duplicate Group/Leadership rows. Callers must always derive
    `organizer_party_id` from the authenticated `Principal` (via
    `app.users.service.get_profile_by_principal`) — never from
    caller-supplied input — since `assign_leadership` itself performs no
    ownership check on who it's assigning."""
    existing = await get_own_circle(db, organizer_party_id)
    if existing is not None:
        return existing

    circle = await create_circle(db, CreateCircleRequest(name=circle_name, description=description))
    role = await get_or_create_active_group_role(db, organizer_party_id, GroupRoleType.ORGANIZATOR)
    leadership = Leadership(
        from_role_id=cast(uuid.UUID, role.id),
        to_group_id=cast(uuid.UUID, circle.id),
        valid_from=clock.local_now().date(),
        valid_to=None,
    )
    db.add(leadership)
    await db.commit()
    return circle


async def create_additional_circle(
    db: AsyncSession,
    organizer_party_id: uuid.UUID,
    circle_name: str,
    visibility: GroupVisibility | None = None,
    default_location_id: uuid.UUID | None = None,
    default_capacity: int | None = None,
    description: str | None = None,
    *,
    default_price: Decimal | None = None,
    default_payment_url: str | None = None,
) -> Group:
    """Non-idempotent twin of `create_own_circle` — always creates a brand
    new Circle and a brand new `Leadership` for `organizer_party_id`, never
    short-circuiting to an existing one. `create_own_circle`'s "return the
    existing Circle" behavior is correct for its own caller (the one-time
    "become an Organizer" onboarding flow), but is wrong for the Panel's
    "+ Dodaj grupę" button, whose whole point is letting an organizer who
    already leads one or more Circles add another — that action must never
    be a silent no-op.
    `visibility` lets the organizer pick Public/Private at creation time
    instead of always starting `PUBLIC` and editing afterward. A
    `default_location_id` must be one of the organizer's own (PERSON party)
    live places — not the Circle's ORGANIZATION party. A
    `default_payment_url` needs a `default_price` (400 before anything is
    created); the payment method is derived from the link."""
    ensure_payment_url_has_price(default_price, default_payment_url)
    if default_location_id is not None:
        await locations_acl.get_owned_location(db, default_location_id, organizer_party_id)
    circle = await create_circle(db, CreateCircleRequest(name=circle_name, description=description))
    if visibility is not None:
        circle.visibility = visibility
    circle.default_location_id = default_location_id
    circle.default_capacity = default_capacity
    circle.default_price = default_price
    circle.default_payment_url = default_payment_url
    circle.default_payment_method = derive_payment_method(default_payment_url)
    role = await get_or_create_active_group_role(db, organizer_party_id, GroupRoleType.ORGANIZATOR)
    leadership = Leadership(
        from_role_id=cast(uuid.UUID, role.id),
        to_group_id=cast(uuid.UUID, circle.id),
        valid_from=clock.local_now().date(),
        valid_to=None,
    )
    db.add(leadership)
    await db.commit()
    await db.refresh(circle)
    return circle


async def list_groups(db: AsyncSession) -> list[Group]:
    return await repository.list_groups(db)


async def list_groups_for_moderation(
    db: AsyncSession, params: PageParams, deleted: bool = False
) -> tuple[list[ModerationGroupResponse], int]:
    """One page of live (or, with `deleted`, soft-deleted) Circles plus their
    total under the same predicate."""
    rows = await repository.list_groups_for_moderation(db, params.offset, params.size, deleted)
    groups = [
        ModerationGroupResponse(
            id=cast(uuid.UUID, group.id),
            name=group.name,
            created_at=group.created_at,
            organizer_name=organizer_name,
            organizer_email=organizer_email,
            member_count=member_count,
            term_count=term_count,
            deleted_at=group.deleted_at,
            deleted_by_name=deleted_by_name,
        )
        for (
            group,
            organizer_name,
            organizer_email,
            member_count,
            term_count,
            deleted_by_name,
        ) in rows
    ]
    return groups, await repository.count_groups(db, deleted)


async def get_group(db: AsyncSession, group_id: uuid.UUID) -> Group:
    group = await repository.get_group(db, group_id)
    if group is None:
        raise EntityNotFoundException("Group", group_id)
    return group


async def get_group_including_deleted(db: AsyncSession, group_id: uuid.UUID) -> Group:
    group = await repository.get_group_including_deleted(db, group_id)
    if group is None:
        raise EntityNotFoundException("Group", group_id)
    return group


async def soft_delete_group(
    db: AsyncSession, group_id: uuid.UUID, actor_party_id: uuid.UUID | None, is_admin: bool
) -> None:
    """Hide the Circle everywhere (`get_group` 404s from now on). Only its
    active organizer or an ADMIN may delete it, and never while an upcoming
    Term still has active RSVPs. The Leadership is kept so restore brings the
    Circle back with its organizer."""
    group = await get_group(db, group_id)
    if not is_admin and (
        actor_party_id is None or not await is_active_group_organizer(db, group_id, actor_party_id)
    ):
        raise AccessDeniedException

    occurs_on = await repository.find_nearest_blocking_term_date(db, group_id, clock.local_now())
    if occurs_on is not None:
        raise BusinessConflictException(
            f"Grupy nie można usunąć — na termin {clock.format_term_day(occurs_on)} są zapisy. "
            "Spróbuj po tym terminie albo gdy uczestnicy się wypiszą."
        )

    group.deleted_at = datetime.utcnow()
    group.deleted_by_party_id = actor_party_id
    await db.commit()
    logger.info(
        "Group soft-deleted group_id=%s actor_party_id=%s is_admin=%s",
        group_id,
        actor_party_id,
        is_admin,
    )


async def restore_group(db: AsyncSession, group_id: uuid.UUID) -> None:
    group = await get_group_including_deleted(db, group_id)
    if group.deleted_at is None:
        raise BusinessConflictException("Grupa nie jest usunięta")
    deleted_at, deleted_by_party_id = group.deleted_at, group.deleted_by_party_id
    group.deleted_at = None
    group.deleted_by_party_id = None
    await db.commit()
    logger.info(
        "Group restored group_id=%s deleted_by_party_id=%s deleted_at=%s",
        group_id,
        deleted_by_party_id,
        deleted_at,
    )


async def update_group(
    db: AsyncSession,
    group_id: uuid.UUID,
    caller_party_id: uuid.UUID,
    data: UpdateGroupRequest,
) -> Group:
    """In-place circle rename (plus optional `visibility` change). Only the
    Circle's currently active organizer may update it — enforced here, not
    by the coarse matrix. `visibility` is only applied `is not None` — a
    caller who omits it leaves the current value untouched. Switching
    visibility in either direction here is intentionally unrestricted (the
    organizer's own call); `visibility` change and standing-`Membership`
    creation are two fully independent actions.
    `default_location_id`/`default_capacity` apply only when present in
    `model_fields_set` (`null` clears); a newly assigned location must be one
    of the caller's own live places — re-sending the current id is not
    re-checked, so a soft-deleted or handed-over default survives a save.
    `description` follows `model_fields_set` too and is checked before any
    write. `default_price`/`default_payment_url` follow it independently;
    the merged pair is checked (a link needs a price) before any write and
    the payment method is re-derived from the merged link.
    `scene_template_id` follows `model_fields_set` (`null` = the admin
    default); a different value is applied under the group's party lock and
    row lock (see `_lock_template_change`), an equal one is a no-op."""
    group = await get_group(db, group_id)
    await _require_active_organizer(db, group_id, caller_party_id)
    fields = data.model_fields_set
    price = data.default_price if "default_price" in fields else group.default_price
    payment_url = (
        data.default_payment_url if "default_payment_url" in fields else group.default_payment_url
    )
    ensure_payment_url_has_price(price, payment_url)
    await check_text(TextField.GROUP_NAME, data.name, group.name)
    if "description" in fields:
        await _check_description(data.description, group.description)
    if (
        "default_location_id" in fields
        and data.default_location_id is not None
        and data.default_location_id != group.default_location_id
    ):
        await locations_acl.get_owned_location(db, data.default_location_id, caller_party_id)
    async with mapped_transaction_conflicts(db):
        if "scene_template_id" in fields and data.scene_template_id != group.scene_template_id:
            await _lock_template_change(db, group, data.scene_template_id)
        group.name = data.name
        if data.visibility is not None:
            group.visibility = data.visibility
        if "default_location_id" in fields:
            group.default_location_id = data.default_location_id
        if "default_capacity" in fields:
            group.default_capacity = data.default_capacity
        group.default_price = price
        group.default_payment_url = payment_url
        group.default_payment_method = derive_payment_method(payment_url)
        if "description" in fields:
            group.description = data.description
        if "scene_template_id" in fields:
            group.scene_template_id = data.scene_template_id
        await db.commit()
    await db.refresh(group)
    return group


async def _lock_template_change(
    db: AsyncSession, group: Group, template_id: uuid.UUID | None
) -> None:
    """A different template: the group's party (media owner) lock, then the
    row `FOR NO KEY UPDATE`, then the template `FOR SHARE`. Only under those
    locks is the custom layout tested and cleared (token bumped), so a scene
    PUT that committed after the unlocked read cannot outlive the template
    change. The own images, crop and dim stay. A Core update, so the form's
    version column is bumped only by the ORM flush of the form fields."""
    await media_acl.lock_owner(db, group.party_id)
    await db.refresh(group, with_for_update={"key_share": True})
    if template_id is not None:
        await scenes_acl.check_assignable(db, template_id, group.scene_template_id)
    if template_id != group.scene_template_id and group.custom_layout is not None:
        await db.execute(
            update(Group)
            .where(Group.id == group.id)
            .values(custom_layout=None, scene_updated_at=datetime.utcnow())
            .execution_options(synchronize_session=False)
        )


# --- Leadership (GroupRole(ORGANIZATOR) -> Group, strictly 1:N) ----------------


async def _group_role_party_id(db: AsyncSession, group_role_id: uuid.UUID) -> uuid.UUID:
    role = await repository.get_group_role(db, group_role_id)
    if role is None:
        raise EntityNotFoundException("GroupRole", group_role_id)
    return role.party_id


async def assign_leadership(
    db: AsyncSession, group_id: uuid.UUID, organizer_party_id: uuid.UUID, valid_from: date
) -> Leadership:
    await get_group(db, group_id)

    current = await get_current_leadership(db, group_id)
    if current is not None:
        current.valid_to = valid_from

    role = await get_or_create_active_group_role(db, organizer_party_id, GroupRoleType.ORGANIZATOR)
    leadership = Leadership(
        from_role_id=cast(uuid.UUID, role.id), to_group_id=group_id, valid_from=valid_from, valid_to=None
    )
    db.add(leadership)
    await db.commit()
    await db.refresh(leadership)
    return leadership


async def remove_leadership(
    db: AsyncSession,
    leadership_id: uuid.UUID,
    valid_to: date,
    caller_party_id: uuid.UUID | None,
    is_admin: bool,
) -> Leadership:
    """Only an ADMIN or the Circle's active organizer may end a Leadership.
    Deliberately ignores the Circle's `deleted_at`: ending a Leadership on a
    soft-deleted Circle stays allowed."""
    leadership = await repository.get_leadership(db, leadership_id)
    if leadership is None:
        raise EntityNotFoundException("Leadership", leadership_id)
    if not is_admin and (
        caller_party_id is None
        or not await is_active_group_organizer(db, leadership.to_group_id, caller_party_id)
    ):
        raise AccessDeniedException
    leadership.valid_to = valid_to
    await db.commit()
    await db.refresh(leadership)
    return leadership


async def build_leadership_responses(
    db: AsyncSession, leaderships: list[Leadership]
) -> list[dict[str, object]]:
    rows = []
    for leadership in leaderships:
        party_id = await _group_role_party_id(db, leadership.from_role_id)
        rows.append(
            {
                "id": leadership.id,
                "from_role_id": leadership.from_role_id,
                "to_group_id": leadership.to_group_id,
                "organizer_party_id": party_id,
                "valid_from": leadership.valid_from,
                "valid_to": leadership.valid_to,
            }
        )
    return rows


async def get_current_leadership(db: AsyncSession, group_id: uuid.UUID) -> Leadership | None:
    return await repository.find_current_leadership(db, group_id)


async def list_leaderships(db: AsyncSession, group_id: uuid.UUID) -> list[Leadership]:
    return await repository.list_leaderships_for_group(db, group_id)


async def list_active_leaderships_for_party(db: AsyncSession, party_id: uuid.UUID) -> list[Leadership]:
    """Every Circle `party_id` currently, actively leads."""
    role_ids = await repository.list_organizer_role_ids_for_party(db, party_id)
    if not role_ids:
        return []
    return await repository.list_active_leaderships_for_role_ids(db, role_ids)


async def is_active_group_organizer(
    db: AsyncSession, group_id: uuid.UUID, party_id: uuid.UUID
) -> bool:
    """Non-raising twin of `_require_active_organizer`: `party_id` holds the
    current Leadership of `group_id`, soft-deleted or not. Organizer writes
    load the live group first; `remove_leadership` and the term-organizer
    reads deliberately reach a deleted circle."""
    return bool(await db.scalar(select(repository.holds_active_leadership(party_id, group_id))))


async def _require_active_organizer(db: AsyncSession, group_id: uuid.UUID, party_id: uuid.UUID) -> None:
    if not await is_active_group_organizer(db, group_id, party_id):
        raise AccessDeniedException
