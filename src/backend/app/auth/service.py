"""`app.auth` business logic shared by the login, register and Google
sign-in routes."""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import cast

from sqlalchemy import exists, func, literal, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core.errors import (
    EntityNotFoundException,
    ModerationUnavailable,
    TextModerationRejected,
)
from app.moderation.text_guard import TextField, check_text
from app.users import service as users_service
from app.users.models import UserProfile
from app.users.schemas import normalize_email

from .google import GoogleClaims
from .models import IdentityProvider, Permission, User, UserIdentity, user_permissions

logger = logging.getLogger(__name__)

_DISPLAY_NAME_MAX_LENGTH = 255


async def _grant_bootstrap_admin(db: AsyncSession, user_id: uuid.UUID) -> None:
    """Grants ADMIN, once, to an account whose verified email is listed in
    `BOOTSTRAP_ADMIN_EMAILS`, so a fresh database needs no manual SQL. An
    unverified email never qualifies: whoever registers the address first
    must not become admin."""
    emails = settings.bootstrap_admin_email_list
    if not emails:
        return
    granted = await db.execute(
        user_permissions.insert()
        .from_select(
            ["user_id", "permission"],
            select(UserProfile.account_user_id, literal(Permission.ADMIN.value)).where(
                UserProfile.account_user_id == user_id,
                UserProfile.email_verified_at.is_not(None),
                func.lower(UserProfile.email).in_(emails),
                ~exists().where(
                    user_permissions.c.user_id == user_id,
                    user_permissions.c.permission == Permission.ADMIN.value,
                ),
            ),
        )
        .returning(user_permissions.c.user_id)
    )
    if granted.first() is not None:
        await db.commit()
        logger.info("bootstrap admin granted: user_id=%s", user_id)


async def load_permissions(db: AsyncSession, user_id: uuid.UUID) -> list[str]:
    """The account's `user_permissions` rows, the `permissions` claim of its
    login token, after the bootstrap ADMIN grant."""
    await _grant_bootstrap_admin(db, user_id)
    result = await db.execute(
        select(user_permissions.c.permission).where(user_permissions.c.user_id == user_id)
    )
    return [row[0] for row in result]


class GoogleEmailTaken(Exception):
    """The Google email already belongs to a profile; accounts are never
    linked by email. 409."""


class GoogleEmailUnverified(Exception):
    """An unlinked Google account whose email Google has not verified. 403."""


class GoogleSignInFailed(Exception):
    """The account bootstrap hit an unclassified conflict twice. 401."""


@dataclass(frozen=True)
class GoogleSignIn:
    user: User
    party_id: uuid.UUID
    created: bool


async def find_identity(db: AsyncSession, subject: str) -> UserIdentity | None:
    return (
        await db.execute(
            select(UserIdentity).where(
                UserIdentity.provider == IdentityProvider.GOOGLE,
                UserIdentity.subject == subject,
            )
        )
    ).scalar_one_or_none()


async def _log_in_linked(
    db: AsyncSession, identity: UserIdentity, claims: GoogleClaims
) -> GoogleSignIn:
    """Refreshes the identity's email snapshot, marks the profile email
    verified when Google verifies that same address (case-insensitively) and
    it is not yet, and commits; a concurrent refresh of the same row raises
    `StaleDataError`."""
    identity.email = claims.email
    identity.email_verified = claims.email_verified
    user = await db.get(User, identity.user_id)
    if user is None:
        raise EntityNotFoundException("User", identity.user_id)
    profile = (
        await db.execute(select(UserProfile).where(UserProfile.account_user_id == user.id))
    ).scalar_one()
    if (
        claims.email_verified
        and profile.email_verified_at is None
        and profile.email is not None
        and normalize_email(profile.email) == normalize_email(claims.email)
    ):
        profile.email_verified_at = datetime.utcnow()
    party_id = profile.party_id
    await db.commit()
    return GoogleSignIn(user=user, party_id=party_id, created=False)


async def _google_display_name(name: str | None, email: str) -> str:
    """The Google name, moderated; the email-derived name when it is blank,
    rejected or moderation is unavailable, so sign-in never fails on it."""
    collapsed = " ".join((name or "").split())[:_DISPLAY_NAME_MAX_LENGTH].strip()
    if collapsed:
        try:
            await check_text(TextField.PROFILE_NAME, collapsed)
            return collapsed
        except (TextModerationRejected, ModerationUnavailable):
            pass
    return users_service.derive_display_name(email)


async def _bootstrap_google_account(
    db: AsyncSession, claims: GoogleClaims, display_name: str
) -> tuple[User, uuid.UUID]:
    async with db.begin_nested():
        user, party = await users_service.bootstrap_person_account(
            db,
            email=claims.email,
            password=None,
            display_name=display_name,
            email_verified=claims.email_verified,
        )
        db.add(
            UserIdentity(
                user_id=cast(uuid.UUID, user.id),
                provider=IdentityProvider.GOOGLE,
                subject=claims.subject,
                email=claims.email,
                email_verified=claims.email_verified,
            )
        )
        await db.flush()
    return user, cast(uuid.UUID, party.id)


async def sign_in_with_google(db: AsyncSession, claims: GoogleClaims) -> GoogleSignIn:
    """A linked identity logs in; otherwise an unverified email is a 403, a
    registered email a 409, and anything else a new GUEST account with the
    identity. An insert race is re-read (identity: log in, email: 409), else
    retried once; a second unclassified failure raises `GoogleSignInFailed`."""
    identity = await find_identity(db, claims.subject)
    if identity is not None:
        return await _log_in_linked(db, identity, claims)
    if not claims.email_verified:
        raise GoogleEmailUnverified()
    if await users_service.is_email_registered(db, claims.email):
        raise GoogleEmailTaken()

    display_name = await _google_display_name(claims.name, claims.email)
    for _attempt in range(2):
        try:
            user, party_id = await _bootstrap_google_account(db, claims, display_name)
        except IntegrityError:
            identity = await find_identity(db, claims.subject)
            if identity is not None:
                return await _log_in_linked(db, identity, claims)
            if await users_service.is_email_registered(db, claims.email):
                raise GoogleEmailTaken() from None
            continue
        await db.commit()
        return GoogleSignIn(user=user, party_id=party_id, created=True)
    raise GoogleSignInFailed()
