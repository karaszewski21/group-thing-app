"""`app.users` business logic: account+profile bootstrapping and the
`UserRole` lifecycle."""

from __future__ import annotations

import re
import uuid
from collections.abc import Collection
from datetime import date, datetime
from typing import cast

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import account_tokens
from app.auth.models import Permission, User, user_permissions
from app.core.auth_deps import Principal
from app.core.errors import BusinessConflictException, EntityNotFoundException
from app.core.security import hash_password
from app.moderation.text_guard import TextField, check_text
from app.party.models import Party, PartyType
from app.party.service import create_party

from .models import UserProfile, UserRole, UserRoleType
from .schemas import (
    RegisterRequest,
    UpdateMyProfileAppearanceRequest,
    UpdateMyProfileRequest,
    normalize_email,
)

_USERNAME_MAX_LENGTH = 50
# Anything outside this set is stripped from the email local-part before
# it's used as a `users.username` value (a `String(50)`, no format
# constraint of its own beyond length/uniqueness).
_USERNAME_SANITIZE_PATTERN = re.compile(r"[^a-zA-Z0-9._-]")


class DuplicateEmailException(BusinessConflictException):
    """Raised when `RegisterRequest.email` already belongs to an existing
    `UserProfile` — rendered by the frontend as spec.md's fixed duplicate-
    email message (Core Requirement 7)."""

    def __init__(self) -> None:
        super().__init__("Ten email jest już zarejestrowany, zaloguj się")


async def create_account(db: AsyncSession, username: str, password: str | None) -> User:
    """`password=None` stores a NULL hash: an account that signs in only
    through an identity provider."""
    user = User(
        username=username,
        password_hash=hash_password(password) if password is not None else None,
    )
    db.add(user)
    await db.flush()
    for permission in (Permission.READ, Permission.EDIT):
        await db.execute(
            user_permissions.insert().values(user_id=user.id, permission=permission.value)
        )
    return user


async def create_account_and_profile(
    db: AsyncSession,
    username: str,
    password: str | None,
    display_name: str,
    email: str | None,
) -> tuple[Party, UserProfile]:
    """Bootstraps a brand-new login + `Party(PERSON)` + `UserProfile` +
    the always-granted `UserRole(USER)`, in one flushed (uncommitted) unit
    — the caller (`register`, `app.families.service.create_family`) owns
    the transaction boundary."""
    user = await create_account(db, username, password)
    party = await create_party(db, PartyType.PERSON)
    profile = UserProfile(
        party_id=cast(uuid.UUID, party.id),
        account_user_id=cast(uuid.UUID, user.id),
        display_name=display_name,
        email=email,
    )
    db.add(profile)
    role = UserRole(
        party_id=cast(uuid.UUID, party.id),
        role_type=UserRoleType.USER,
        valid_from=date.today(),
        valid_to=None,
    )
    db.add(role)
    await db.flush()
    return party, profile


async def get_profile_by_principal(db: AsyncSession, principal: Principal) -> UserProfile:
    user = (
        await db.execute(select(User).where(User.username == principal.username))
    ).scalar_one_or_none()
    if user is None:
        raise EntityNotFoundException("User", principal.username)
    profile = (
        await db.execute(select(UserProfile).where(UserProfile.account_user_id == user.id))
    ).scalar_one_or_none()
    if profile is None:
        raise EntityNotFoundException("UserProfile", principal.username)
    return profile


async def find_party_id_by_principal(db: AsyncSession, principal: Principal) -> uuid.UUID | None:
    """The caller's party in one statement, `None` without a profile."""
    return (
        await db.execute(
            select(UserProfile.party_id)
            .join(User, User.id == UserProfile.account_user_id)
            .where(User.username == principal.username)
        )
    ).scalar_one_or_none()


async def update_my_profile(
    db: AsyncSession, principal: Principal, data: UpdateMyProfileRequest
) -> UserProfile:
    """The caller's own name and "O mnie", both text-moderated like every
    other user-written text."""
    profile = await get_profile_by_principal(db, principal)
    bio = data.bio or None
    await check_text(TextField.PROFILE_NAME, data.display_name, profile.display_name)
    await check_text(TextField.PROFILE_BIO, bio, profile.bio)
    profile.display_name = data.display_name
    profile.bio = bio
    await db.commit()
    await db.refresh(profile)
    return profile


async def update_my_profile_appearance(
    db: AsyncSession, principal: Principal, data: UpdateMyProfileAppearanceRequest
) -> UserProfile:
    """The caller's public profile appearance ("Wygląd strony"): exactly the
    fields present in the request; the bio is text-moderated as in
    `update_my_profile`."""
    profile = await get_profile_by_principal(db, principal)
    fields = data.model_fields_set
    if "bio" in fields:
        await check_text(TextField.PROFILE_BIO, data.bio, profile.bio)
        profile.bio = data.bio
    for name in ("page_layout", "palette_preset", "primary_color", "accent_color"):
        if name in fields:
            setattr(profile, name, getattr(data, name))
    await db.commit()
    await db.refresh(profile)
    return profile


AVATAR_UPLOAD_DISABLED_MESSAGE = "Dodawanie zdjęć jest chwilowo niedostępne"


async def get_profile(db: AsyncSession, user_profile_id: uuid.UUID) -> UserProfile:
    profile = await db.get(UserProfile, user_profile_id)
    if profile is None:
        raise EntityNotFoundException("UserProfile", user_profile_id)
    return profile


async def get_profile_by_party(db: AsyncSession, party_id: uuid.UUID) -> UserProfile:
    profile = (
        await db.execute(select(UserProfile).where(UserProfile.party_id == party_id))
    ).scalar_one_or_none()
    if profile is None:
        raise EntityNotFoundException("UserProfile", party_id)
    return profile


async def list_chat_profiles_by_party_ids(
    db: AsyncSession, party_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, tuple[str, bool]]:
    """`{party_id: (display_name, has_account)}`; `has_account` is False for
    an anonymous guest profile."""
    if not party_ids:
        return {}
    result = await db.execute(
        select(
            UserProfile.party_id,
            UserProfile.display_name,
            UserProfile.account_user_id.is_not(None),
        ).where(UserProfile.party_id.in_(party_ids))
    )
    return {
        party_id: (display_name, has_account)
        for party_id, display_name, has_account in result.all()
    }


async def list_admin_party_ids(db: AsyncSession) -> list[uuid.UUID]:
    """The parties of every account holding the `ADMIN` permission, in one
    statement; an account without a profile has no party and is left out."""
    result = await db.scalars(
        select(UserProfile.party_id)
        .join(user_permissions, user_permissions.c.user_id == UserProfile.account_user_id)
        .where(user_permissions.c.permission == Permission.ADMIN.value)
        .distinct()
        .order_by(UserProfile.party_id)
    )
    return list(result)


async def get_profile_by_account_user_id(
    db: AsyncSession, account_user_id: uuid.UUID
) -> UserProfile:
    """The inverse of `UserProfile.account_user_id` — used by
    `app.groups.application.term_item_listings` to map a `inventory.
    Reservation.reserved_by_user_id` (an account `users.id`) back to the
    taking party for display, since that reservation is the only place the
    taker is recorded once listings became fully derived."""
    profile = (
        await db.execute(select(UserProfile).where(UserProfile.account_user_id == account_user_id))
    ).scalar_one_or_none()
    if profile is None:
        raise EntityNotFoundException("UserProfile", account_user_id)
    return profile


async def get_or_create_active_user_role(
    db: AsyncSession, party_id: uuid.UUID, role_type: UserRoleType
) -> UserRole:
    """The same active role instance is reused across repeat grants for the
    same party — a role is a standing capacity, not a per-event record."""
    existing = (
        await db.execute(
            select(UserRole).where(
                UserRole.party_id == party_id,
                UserRole.role_type == role_type,
                UserRole.valid_to.is_(None),
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        return existing
    role = UserRole(party_id=party_id, role_type=role_type, valid_from=date.today(), valid_to=None)
    db.add(role)
    await db.flush()
    return role


async def is_active_organizer(db: AsyncSession, party_id: uuid.UUID) -> bool:
    """Whether `party_id` currently holds an active `UserRole(ORGANIZATOR)`
    grant — independent of whether they've created/lead any Circle yet.
    Registration grants this role on its own (see `register()`'s ORGANIZER
    branch); frontend organizer-view gating must check this directly rather
    than inferring it from Circle/Leadership ownership, or a freshly
    registered organizer who hasn't created a circle yet (e.g. skipped
    onboarding) would incorrectly see the guest view."""
    existing = (
        await db.execute(
            select(UserRole).where(
                UserRole.party_id == party_id,
                UserRole.role_type == UserRoleType.ORGANIZATOR,
                UserRole.valid_to.is_(None),
            )
        )
    ).scalar_one_or_none()
    return existing is not None


async def derive_username_from_email(db: AsyncSession, email: str) -> str:
    """Email local-part, lowercased and sanitized to fit `String(50)`,
    collision-checked against `User.username` with numeric suffixes
    (`jan.kowalski`, `jan.kowalski2`, `jan.kowalski3`, ...)."""
    local_part = email.split("@", 1)[0].lower()
    base = _USERNAME_SANITIZE_PATTERN.sub("", local_part)[:_USERNAME_MAX_LENGTH] or "user"

    candidate = base
    suffix = 2
    while True:
        existing = (
            await db.execute(select(User).where(User.username == candidate))
        ).scalar_one_or_none()
        if existing is None:
            return candidate
        suffix_str = str(suffix)
        candidate = base[: _USERNAME_MAX_LENGTH - len(suffix_str)] + suffix_str
        suffix += 1


def derive_display_name(email: str) -> str:
    """Email local-part, title-cased with separators turned into spaces
    (e.g. `jan.kowalski@example.com` -> `Jan Kowalski`)."""
    local_part = email.split("@", 1)[0]
    return re.sub(r"[._-]+", " ", local_part).strip().title() or local_part


async def is_email_registered(db: AsyncSession, email: str) -> bool:
    """Case-insensitive, like `uq_user_profiles_email_lower`: family-created
    profiles store the email as typed."""
    return (
        await db.execute(
            select(UserProfile.id)
            .where(func.lower(UserProfile.email) == normalize_email(email))
            .limit(1)
        )
    ).first() is not None


async def bootstrap_person_account(
    db: AsyncSession,
    *,
    email: str,
    password: str | None,
    display_name: str | None = None,
    email_verified: bool = False,
) -> tuple[User, Party]:
    """A new person's login, `Party(PERSON)`, profile, `UserRole(USER)`,
    READ/EDIT permissions and solo Family, flushed but not committed. Raises
    `DuplicateEmailException` when the email already has a profile;
    `email_verified` marks the profile email verified from the start."""
    if await is_email_registered(db, email):
        raise DuplicateEmailException()

    username = await derive_username_from_email(db, email)
    name = display_name or derive_display_name(email)
    party, profile = await create_account_and_profile(db, username, password, name, email)
    if email_verified:
        profile.email_verified_at = datetime.utcnow()

    # Deferred import: app.families.bootstrap imports create_account_and_profile
    # from this module at module load time, so a top-level import here would
    # trigger a circular-import ImportError while this module is still
    # mid-initialization.
    from app.families.service import create_solo_family_for_party

    await create_solo_family_for_party(db, cast(uuid.UUID, party.id), name)

    user = await db.get(User, profile.account_user_id)
    if user is None:
        raise EntityNotFoundException("User", profile.account_user_id)
    return user, party


async def _bootstrap_registration(db: AsyncSession, data: RegisterRequest) -> tuple[User, Party]:
    async with db.begin_nested():
        user, party = await bootstrap_person_account(db, email=data.email, password=data.password)
        if data.role == "ORGANIZER":
            await get_or_create_active_user_role(
                db, cast(uuid.UUID, party.id), UserRoleType.ORGANIZATOR
            )
        await account_tokens.issue_verification(
            db,
            user_id=cast(uuid.UUID, user.id),
            party_id=cast(uuid.UUID, party.id),
            email=data.email,
        )
    return user, party


async def register(db: AsyncSession, data: RegisterRequest) -> tuple[User, uuid.UUID]:
    """Returns `(user, party_id)` so the router can build the enriched
    `RegisterResponse`. No longer calls `bootstrap_family_for_party` or
    `create_own_circle` under any role (spec.md Core Requirements 3-4) —
    ORGANIZER registration only grants the `UserRole(ORGANIZATOR)`
    capacity; circle creation moves to the onboarding wizard's
    `POST /api/groups/mine` step. It does, unconditionally for every role,
    ensure the new party has a resolvable solo Family (spec.md Core
    Requirements 3-4) — distinct from the removed organizer-role-triggered
    bootstrap, this one is not role-gated and exists purely so the party
    renders correctly in a group's family-orbit visualization.

    A unique-index race is re-read: a taken email is the Polish 409;
    anything else (a username taken between the check and the insert) is
    retried once with a freshly derived username, and a second failure is
    the same 409."""
    for _attempt in range(2):
        try:
            user, party = await _bootstrap_registration(db, data)
        except IntegrityError:
            if await is_email_registered(db, data.email):
                raise DuplicateEmailException() from None
            continue
        await db.commit()
        return user, cast(uuid.UUID, party.id)
    raise DuplicateEmailException()
