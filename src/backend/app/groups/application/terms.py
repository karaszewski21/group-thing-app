"""`Term` / `NeededItem` use cases, with the organizer-ownership gate
co-located with the mutations it guards (per `standards/backend/security.md`)."""

from __future__ import annotations

import uuid
from datetime import datetime, time
from typing import Any, cast

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import clock
from app.core.auth_deps import Principal
from app.core.errors import BusinessConflictException, EntityNotFoundException
from app.core.pagination import Page, PageParams
from app.db import mapped_transaction_conflicts
from app.moderation import rules
from app.moderation.text_guard import TextField, check_text
from app.storage.service import ObjectStorage
from app.users.service import get_profile_by_principal

from ..infrastructure import (
    locations_acl,
    media_acl,
    notifications_bridge,
    points_acl,
    repository,
    scenes_acl,
)
from ..infrastructure.slug_resolver import resolve_organizer_slugs
from ..models import NeededItem, Pledge, PledgeStatus, Term
from ..schemas import (
    CreateNeededItemRequest,
    CreateTermRequest,
    ModerationTermResponse,
    MyTermResponse,
    MyTermRole,
    TermPeriod,
    TermResponse,
    UpdateNeededItemRequest,
    UpdateTermRequest,
)
from .circles import _require_active_organizer, get_group, is_active_group_organizer
from .term_payments import derive_payment_method, ensure_payment_url_has_price

TERM_LOCATION_REQUIRED_MESSAGE = "Wybierz miejsce terminu."
ATTENDANCE_LEVEL_MESSAGE = "Wybierz jeden z dozwolonych poziomów punktów."
ATTENDANCE_LEVEL_FROZEN_MESSAGE = (
    "Obecność jest już zatwierdzona — nie można zmienić punktów za obecność."
)


async def _allowed_level(db: AsyncSession, level: int | None) -> int:
    """`level` when it is one of the config's current levels (400
    otherwise); `None` -> the lowest level."""
    levels = (await points_acl.attendance_rules(db)).levels
    if level is None:
        return levels[0]
    if level not in levels:
        raise ValueError(ATTENDANCE_LEVEL_MESSAGE)
    return level


async def create_term(db: AsyncSession, principal: Principal, data: CreateTermRequest) -> Term:
    """Omitted `location_id`/`capacity` copy the Circle's current defaults by
    value (later default changes never propagate). A term needs a place:
    neither a sent one nor the Circle's default -> 400. Only a caller-supplied
    place other than the Circle's default is ownership-checked — the default
    (inherited or re-sent) is the Circle's own and may even be soft-deleted.
    `price`/`payment_url` follow the spec's inheritance table (see
    `CreateTermRequest`); the payment method is derived from the link.
    `scene_template_id` is never copied from the Circle: omitted or `null`
    keeps the term inheriting the Circle's scene."""
    profile = await get_profile_by_principal(db, principal)
    group = await get_group(db, data.group_id)
    await _require_active_organizer(db, data.group_id, profile.party_id)
    await check_text(TextField.TERM_DESCRIPTION, data.description)

    if "location_id" in data.model_fields_set:
        location_id = data.location_id
        if location_id is not None and location_id != group.default_location_id:
            await locations_acl.get_owned_location(db, location_id, profile.party_id)
    else:
        location_id = group.default_location_id
    if location_id is None:
        raise ValueError(TERM_LOCATION_REQUIRED_MESSAGE)
    capacity = data.capacity if "capacity" in data.model_fields_set else group.default_capacity
    price = data.price if "price" in data.model_fields_set else group.default_price
    if "payment_url" in data.model_fields_set:
        payment_url = data.payment_url
    elif "price" in data.model_fields_set and data.price is None:
        payment_url = None  # an explicit free term does not inherit the link
    else:
        payment_url = group.default_payment_url
    ensure_payment_url_has_price(price, payment_url)
    attendance_points = await _allowed_level(db, data.attendance_points)
    if data.scene_template_id is not None:
        await scenes_acl.check_assignable(db, data.scene_template_id, None)

    term = Term(
        circle_group_id=data.group_id,
        occurs_on=data.occurs_on,
        description=data.description,
        location_id=location_id,
        capacity=capacity,
        price=price,
        payment_url=payment_url,
        payment_method=derive_payment_method(payment_url),
        attendance_points=attendance_points,
        scene_template_id=data.scene_template_id,
    )
    db.add(term)
    await db.commit()
    await db.refresh(term)
    return term


async def get_term(db: AsyncSession, term_id: uuid.UUID) -> Term:
    term = await repository.get_term(db, term_id)
    if term is None:
        raise EntityNotFoundException("Term", term_id)
    return term


async def get_term_any(db: AsyncSession, term_id: uuid.UUID) -> Term:
    """Keep-live twin of `get_term`: also returns Terms of a soft-deleted
    Circle (404 only when the row is missing)."""
    term = await repository.get_term_any(db, term_id)
    if term is None:
        raise EntityNotFoundException("Term", term_id)
    return term


async def list_terms(db: AsyncSession, circle_group_id: uuid.UUID) -> list[Term]:
    return await repository.list_terms_for_group(db, circle_group_id)


def _today_start() -> datetime:
    return datetime.combine(clock.local_now().date(), time.min)


def _upcoming(period: TermPeriod | None) -> bool | None:
    return None if period is None else period is TermPeriod.UPCOMING


async def _term_responses(
    db: AsyncSession,
    terms: list[Term],
    *,
    with_counts: bool,
    with_scenes: bool = False,
    storage: ObjectStorage | None = None,
    viewer_party_id: uuid.UUID | None = None,
) -> list[TermResponse]:
    """`TermResponse`s with their places (one batched lookup), for the
    circle's organizer the non-withdrawn signup counts (one grouped query)
    and, `with_scenes`, the resolved scenes (one batched lookup, own images
    by `viewer_party_id`'s PRIVATE gate)."""
    term_ids = [cast(uuid.UUID, term.id) for term in terms]
    counts = await repository.count_active_attendances_by_term(db, term_ids) if with_counts else {}
    locations = await locations_acl.get_locations_by_ids(
        db, {term.location_id for term in terms if term.location_id is not None}
    )
    scenes = (
        await scenes_acl.load_term_scenes(db, storage, term_ids, viewer_party_id=viewer_party_id)
        if with_scenes
        else {}
    )
    responses = []
    for term in terms:
        response = TermResponse.model_validate(term)
        response.scene = scenes.get(cast(uuid.UUID, term.id))
        if with_counts:
            response.attendee_count, response.child_count = counts.get(
                cast(uuid.UUID, term.id), (0, 0)
            )
        if term.location_id is not None:
            response.location = locations_acl.location_ref_response(
                locations.get(term.location_id)
            )
        responses.append(response)
    return responses


async def list_group_terms_page(
    db: AsyncSession,
    group_id: uuid.UUID,
    caller_party_id: uuid.UUID | None,
    period: TermPeriod | None,
    params: PageParams,
    storage: ObjectStorage | None = None,
) -> Page[TermResponse]:
    """One page of a Circle's Terms with their resolved scenes.
    `attendee_count`/`child_count` are filled only for the Circle's active
    organizer."""
    await get_group(db, group_id)
    rows, total = await repository.list_terms_page(
        db, group_id, _upcoming(period), _today_start(), params.offset, params.size
    )
    is_organizer = caller_party_id is not None and await is_active_group_organizer(
        db, group_id, caller_party_id
    )
    items = await _term_responses(
        db,
        [term for term, _ in rows],
        with_counts=is_organizer,
        with_scenes=True,
        storage=storage,
        viewer_party_id=caller_party_id,
    )
    return Page(items=items, total=total, page=params.page, size=params.size)


async def list_my_terms_page(
    db: AsyncSession,
    party_id: uuid.UUID,
    role: MyTermRole,
    params: PageParams,
) -> Page[MyTermResponse]:
    """One page of the Terms of the circles the caller leads (with signup
    counts) or of the PRIVATE circles they or their family belong to (without
    them), latest date first."""
    circles = (
        repository.group_ids_for(party_id, organizer_only=True)
        if role is MyTermRole.LED
        else repository.my_member_circle_ids(
            party_id,
            await repository.list_family_party_ids(db, party_id),
            only_private=True,
            exclude_led=True,
        )
    )
    rows, total = await repository.list_terms_page(
        db, circles, None, _today_start(), params.offset, params.size
    )
    terms = [term for term, _ in rows]
    responses = await _term_responses(db, terms, with_counts=role is MyTermRole.LED)
    slugs = await resolve_organizer_slugs(db, {term.circle_group_id for term in terms})
    items = [
        MyTermResponse(
            **response.model_dump(
                exclude={"created_at", "updated_at", "scene_template_id", "scene"}
            ),
            group_name=group_name,
            organizer_slug=slugs[term.circle_group_id],
        )
        for response, (term, group_name) in zip(responses, rows, strict=True)
    ]
    return Page(items=items, total=total, page=params.page, size=params.size)


async def list_terms_for_moderation(
    db: AsyncSession, params: PageParams
) -> tuple[list[ModerationTermResponse], int]:
    """ADMIN overview: one page of Terms across every Circle, latest first,
    with their active signup counts (one grouped query), their places (one
    batched lookup, without the owner's party id), plus the total."""
    rows = await repository.list_terms_for_moderation(db, params.offset, params.size)
    counts = await repository.count_active_attendances_by_term(
        db, [cast(uuid.UUID, term.id) for term, _ in rows]
    )
    locations = await locations_acl.get_locations_by_ids(
        db, {term.location_id for term, _ in rows if term.location_id is not None}
    )
    responses = []
    for term, group_name in rows:
        attendee_count, child_count = counts.get(cast(uuid.UUID, term.id), (0, 0))
        responses.append(
            ModerationTermResponse(
                id=cast(uuid.UUID, term.id),
                group_id=term.circle_group_id,
                group_name=group_name,
                occurs_on=term.occurs_on,
                description=term.description,
                created_at=term.created_at,
                attendee_count=attendee_count,
                child_count=child_count,
                location=locations_acl.public_location_response(
                    locations.get(term.location_id) if term.location_id is not None else None
                ),
                capacity=term.capacity,
            )
        )
    return responses, await repository.count_terms(db)


async def update_term(
    db: AsyncSession, term_id: uuid.UUID, caller_party_id: uuid.UUID, data: UpdateTermRequest
) -> Term:
    """Partial in-place term edit. Only the parent Circle's currently active
    organizer may edit — enforced here, not by the coarse matrix. The place
    cannot be cleared (`null` -> 400). A newly assigned place is
    ownership-checked; re-sending the current one or the
    Circle's default (mirrors `create_term`) is not. A changed
    `attendance_points` must be one of the config's current levels.
    `price`/`payment_url` follow `model_fields_set` independently; the
    merged pair is checked (a link needs a price) before any assignment and
    the payment method is re-derived from the merged link.
    `scene_template_id` follows `model_fields_set`: a different template is
    applied under the group's party lock and the term row lock (see
    `_lock_template_change`); `null` on a term that owns its scene is the
    full „Jak w grupie” reset (see `_reset_to_group_scene`)."""
    term = await get_term(db, term_id)
    await _require_active_organizer(db, term.circle_group_id, caller_party_id)
    fields = data.model_fields_set
    if "location_id" in fields and data.location_id is None:
        raise ValueError(TERM_LOCATION_REQUIRED_MESSAGE)
    price = data.price if "price" in fields else term.price
    payment_url = data.payment_url if "payment_url" in fields else term.payment_url
    ensure_payment_url_has_price(price, payment_url)
    await check_text(TextField.TERM_DESCRIPTION, data.description, term.description)
    # Re-sending the current level is a no-op, even when it was retired or
    # the attendance list is already closed.
    level: int | None = None
    if data.attendance_points is not None and data.attendance_points != term.attendance_points:
        if term.attendance_closed_at is not None:
            raise BusinessConflictException(ATTENDANCE_LEVEL_FROZEN_MESSAGE)
        level = await _allowed_level(db, data.attendance_points)
    if (
        "location_id" in fields
        and data.location_id is not None
        and data.location_id != term.location_id
    ):
        group = await get_group(db, term.circle_group_id)
        if data.location_id != group.default_location_id:
            await locations_acl.get_owned_location(db, data.location_id, caller_party_id)

    async with mapped_transaction_conflicts(db):
        if "scene_template_id" in fields:
            if data.scene_template_id is None:
                await _reset_to_group_scene(db, term)
            elif data.scene_template_id != term.scene_template_id:
                await _lock_template_change(db, term, data.scene_template_id)
        if level is not None:
            term.attendance_points = level
        if data.occurs_on is not None:
            term.occurs_on = data.occurs_on
        if data.description is not None:
            term.description = data.description
        if "location_id" in fields:
            term.location_id = data.location_id
        if "capacity" in fields:
            term.capacity = data.capacity
        if "scene_template_id" in fields:
            term.scene_template_id = data.scene_template_id
        term.price = price
        term.payment_url = payment_url
        term.payment_method = derive_payment_method(payment_url)
        await db.commit()
    await db.refresh(term)
    return term


async def _lock_term_scene(db: AsyncSession, term: Term) -> None:
    """The group's party (media owner) lock, then the term row `FOR NO KEY
    UPDATE` — the scene editor's lock order."""
    group = await get_group(db, term.circle_group_id)
    await media_acl.lock_owner(db, group.party_id)
    await db.refresh(term, with_for_update={"key_share": True})


async def _write_scene(db: AsyncSession, term: Term, **values: Any) -> None:
    """A Core update of scene columns; the form's version column is bumped
    only by the ORM flush of the form fields."""
    await db.execute(
        update(Term)
        .where(Term.id == term.id)
        .values(**values)
        .execution_options(synchronize_session=False)
    )


async def _lock_template_change(db: AsyncSession, term: Term, template_id: uuid.UUID) -> None:
    """A different template: locks, then the template `FOR SHARE`. Only
    under the locks is the custom layout tested and cleared (token bumped),
    so a scene PUT that committed after the unlocked read cannot outlive the
    change. The own images, crop and dim stay."""
    await _lock_term_scene(db, term)
    await scenes_acl.check_assignable(db, template_id, term.scene_template_id)
    if template_id != term.scene_template_id and term.custom_layout is not None:
        await _write_scene(db, term, custom_layout=None, scene_updated_at=datetime.utcnow())


async def _reset_to_group_scene(db: AsyncSession, term: Term) -> None:
    """„Jak w grupie”: when the term owns its scene (tested under the
    locks), its template, custom columns and token go back to NULL and its
    own scene images are deleted (files through the outbox). A term that
    shows its group's scene is left alone."""
    await _lock_term_scene(db, term)
    owns = await db.scalar(select(scenes_acl.term_owns_scene()).where(Term.id == term.id))
    if not owns:
        return
    await media_acl.delete_scene_media(
        db,
        media_acl.SceneTarget(term_id=cast(uuid.UUID, term.id)),
        [media_acl.SCENE_BACKGROUND, media_acl.SCENE_AVATAR],
    )
    await _write_scene(
        db,
        term,
        scene_template_id=None,
        custom_layout=None,
        custom_background_fit=None,
        custom_background_dim=None,
        scene_updated_at=None,
    )


def _needed_item_view(item: NeededItem, *, claimed: bool) -> dict[str, Any]:
    """The shape `NeededItemResponse` / `PublicNeededItemResponse` expect.
    `claimed` = an active (non-withdrawn) pledge exists for this item."""
    return {
        "id": item.id,
        "term_id": item.term_id,
        "name": item.name,
        "description": item.description,
        "claimed": claimed,
        "created_at": item.created_at,
        "updated_at": item.updated_at,
    }


async def create_needed_item(
    db: AsyncSession, principal: Principal, data: CreateNeededItemRequest
) -> dict[str, Any]:
    profile = await get_profile_by_principal(db, principal)
    term = await get_term(db, data.term_id)
    await _require_active_organizer(db, term.circle_group_id, profile.party_id)
    await _check_needed_item_name(data.name)
    await _check_needed_item_description(data.description)

    needed_item = NeededItem(term_id=data.term_id, name=data.name, description=data.description)
    db.add(needed_item)
    await db.commit()
    return await get_needed_item_view(db, cast(uuid.UUID, needed_item.id))


async def _check_needed_item_name(name: str, current: str | None = None) -> None:
    """Needed-item names render on the anonymous public term page, so they
    pass the same checks as product names."""
    rules.ensure_no_contact_info(name)
    await check_text(TextField.PRODUCT_NAME, name, current)


async def _check_needed_item_description(
    description: str | None, current: str | None = None
) -> None:
    """The description renders on the public term page too, checked like a
    product description."""
    rules.ensure_no_contact_info(description)
    await check_text(TextField.PRODUCT_DESCRIPTION, description, current)


async def get_needed_item(db: AsyncSession, needed_item_id: uuid.UUID) -> NeededItem:
    """ORM getter — kept as the dependency of `pledges` /
    `_require_needed_item_organizer`. A soft-deleted row, or one whose
    Circle is soft-deleted, is a 404."""
    needed_item = await repository.get_needed_item(db, needed_item_id)
    if needed_item is None:
        raise EntityNotFoundException("NeededItem", needed_item_id)
    if needed_item.deleted_at is not None:
        raise EntityNotFoundException("NeededItem", needed_item_id)
    await get_term(db, needed_item.term_id)
    return needed_item


async def get_needed_item_view(db: AsyncSession, needed_item_id: uuid.UUID) -> dict[str, Any]:
    needed_item = await get_needed_item(db, needed_item_id)
    pledges = await repository.list_pledges_for_needed_item(db, needed_item_id)
    claimed = any(pledge.status != PledgeStatus.WITHDRAWN for pledge in pledges)
    return _needed_item_view(needed_item, claimed=claimed)


async def list_needed_item_views(db: AsyncSession, term_id: uuid.UUID) -> list[dict[str, Any]]:
    await get_term(db, term_id)
    claimed_ids = {
        needed_item_id
        for needed_item_id, _name, _party_id in await repository.list_active_pledges_for_term(
            db, term_id
        )
    }
    return [
        _needed_item_view(item, claimed=item.id in claimed_ids)
        for item in await repository.list_needed_items_for_term(db, term_id)
    ]


async def list_needed_item_views_for_terms(
    db: AsyncSession, term_ids: list[uuid.UUID]
) -> list[dict[str, Any]]:
    """The live needs of several Terms in one query, grouped by term. Terms
    that are unknown or in a soft-deleted Circle are skipped, but a single
    requested term keeps the 404 of `list_needed_item_views`."""
    if len(set(term_ids)) == 1:
        return await list_needed_item_views(db, term_ids[0])
    return [
        _needed_item_view(item, claimed=claimed)
        for item, claimed in await repository.list_live_needed_items_for_terms(db, set(term_ids))
    ]


async def _require_needed_item_organizer(
    db: AsyncSession, needed_item_id: uuid.UUID, caller_party_id: uuid.UUID
) -> NeededItem:
    needed_item = await get_needed_item(db, needed_item_id)
    term = await get_term(db, needed_item.term_id)
    await _require_active_organizer(db, term.circle_group_id, caller_party_id)
    return needed_item


async def update_needed_item(
    db: AsyncSession,
    needed_item_id: uuid.UUID,
    caller_party_id: uuid.UUID,
    data: UpdateNeededItemRequest,
) -> dict[str, Any]:
    """Partial in-place needed-item edit, gated on the parent term's Circle
    organizer. A soft-deleted item is a 404 (via `get_needed_item`)."""
    needed_item = await _require_needed_item_organizer(db, needed_item_id, caller_party_id)

    if data.name is not None and data.name != needed_item.name:
        await _check_needed_item_name(data.name, needed_item.name)
        needed_item.name = data.name
    if data.description is not None and data.description != needed_item.description:
        await _check_needed_item_description(data.description, needed_item.description)
        needed_item.description = data.description

    await db.commit()
    return await get_needed_item_view(db, needed_item_id)


async def soft_delete_needed_item(
    db: AsyncSession, needed_item_id: uuid.UUID, caller_party_id: uuid.UUID
) -> None:
    """Soft-delete a needed item in one transaction. Blocked (409) if any
    pledge is FULFILLED (an existing row: the status is no longer set);
    otherwise every OPEN/CLAIMED pledge is transitioned to WITHDRAWN, its
    party is notified, and `deleted_at` is stamped."""
    needed_item = await _require_needed_item_organizer(db, needed_item_id, caller_party_id)

    pledges = list(
        (await db.execute(select(Pledge).where(Pledge.needed_item_id == needed_item.id))).scalars()
    )

    if any(pledge.status == PledgeStatus.FULFILLED for pledge in pledges):
        raise BusinessConflictException("Nie można usunąć — rzecz została już dostarczona")

    affected_party_ids = [
        pledge.pledged_by_party_id
        for pledge in pledges
        if pledge.status in (PledgeStatus.OPEN, PledgeStatus.CLAIMED)
    ]
    for pledge in pledges:
        if pledge.status in (PledgeStatus.OPEN, PledgeStatus.CLAIMED):
            pledge.status = PledgeStatus.WITHDRAWN

    needed_item.deleted_at = datetime.utcnow()

    if affected_party_ids:
        for party_id in affected_party_ids:
            await notifications_bridge.create_notification(
                db,
                party_id=party_id,
                kind=notifications_bridge.NotificationKind.NEEDED_ITEM_REMOVED,
                message=(
                    f"Organizator usunął z listy rzecz, którą miałeś przynieść: {needed_item.name}"
                ),
                link_path="/",
            )

    await db.commit()
