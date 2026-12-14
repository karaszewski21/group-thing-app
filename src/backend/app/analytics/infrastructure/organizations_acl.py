"""Read-only ACL over `organizations`: the id behind a public page slug."""

from __future__ import annotations

from typing import Any

from sqlalchemy import ScalarSelect, String, column, func, select, table

from . import UUID_TYPE

_organizations = table("organizations", column("id", UUID_TYPE), column("slug", String))


def organization_id_by_slug(slug: str) -> ScalarSelect[Any]:
    """A scalar subquery: the id of the Organization whose slug is `slug`
    (case-insensitive), or NULL."""
    return (
        select(_organizations.c.id)
        .where(func.lower(_organizations.c.slug) == slug.lower())
        .limit(1)
        .scalar_subquery()
    )
