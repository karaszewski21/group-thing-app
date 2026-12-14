"""Read-only ACL over the account tables: signups, verified e-mails, the
first signup and the user → party mapping (`user_profiles.account_user_id`,
`party_id_by_username` for the beacon's caller)."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import (
    DateTime,
    ScalarSelect,
    Select,
    String,
    and_,
    case,
    column,
    exists,
    func,
    select,
    table,
)

from . import UUID_TYPE, metric_select

GOOGLE_LINK_WINDOW = timedelta(minutes=1)

user_profiles = table(
    "user_profiles",
    column("party_id", UUID_TYPE),
    column("account_user_id", UUID_TYPE),
    column("created_at", DateTime),
    column("email_verified_at", DateTime),
)
_users = table("users", column("id", UUID_TYPE), column("username", String))
_identities = table(
    "user_identities",
    column("user_id", UUID_TYPE),
    column("provider", String),
    column("created_at", DateTime),
)


def first_signup_select() -> Select[tuple[datetime | None]]:
    """The oldest account's `created_at` (naive UTC), or NULL."""
    return select(func.min(user_profiles.c.created_at)).where(
        user_profiles.c.account_user_id.is_not(None)
    )


def party_id_by_username(username: str) -> ScalarSelect[Any]:
    """A scalar subquery: the party of the account `username`, or NULL."""
    return (
        select(user_profiles.c.party_id)
        .join(_users, _users.c.id == user_profiles.c.account_user_id)
        .where(_users.c.username == username)
        .scalar_subquery()
    )


def daily_rows(start: datetime, end: datetime) -> list[Select[Any]]:
    """`signups` (total and by `method`) and `email_verified` in `[start, end)`.
    A signup is GOOGLE when the account got a Google identity within a
    minute of its creation, otherwise EMAIL."""
    p, i = user_profiles.c, _identities.c
    signed_up = and_(p.account_user_id.is_not(None), p.created_at >= start, p.created_at < end)
    google = exists().where(
        i.user_id == p.account_user_id,
        i.provider == "GOOGLE",
        i.created_at >= p.created_at - GOOGLE_LINK_WINDOW,
        i.created_at <= p.created_at + GOOGLE_LINK_WINDOW,
    )
    methods = (
        select(case((google, "GOOGLE"), else_="EMAIL").label("method"))
        .select_from(user_profiles)
        .where(signed_up)
        .subquery("signup_methods")
    )
    return [
        metric_select("signups", func.count()).select_from(user_profiles).where(signed_up),
        metric_select("signups", func.count(), dimension="method", dim_value=methods.c.method)
        .select_from(methods)
        .group_by(methods.c.method),
        metric_select("email_verified", func.count())
        .select_from(user_profiles)
        .where(p.email_verified_at >= start, p.email_verified_at < end),
    ]
