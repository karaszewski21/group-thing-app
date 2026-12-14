"""`app.analytics` infrastructure: read-only ACLs over the source tables,
each through ad-hoc Core `table()`/`column()` refs and never another
module's models. Every ACL hands back selects in the daily-row shape of
`metric_select`, so the rollup inserts their union as it is."""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import ColumnElement, Numeric, Select, String, cast, literal, null, select
from sqlalchemy.dialects import postgresql

UUID_TYPE = postgresql.UUID(as_uuid=True)


def metric_select(
    metric: str,
    value: ColumnElement[Any],
    *,
    dimension: str = "",
    dim_value: ColumnElement[str] | None = None,
    scope_type: str = "site",
    scope_id: ColumnElement[uuid.UUID] | None = None,
) -> Select[Any]:
    """One daily row (or one per group, with a `group_by`): the columns
    `scope_type, scope_id, metric, dimension, dim_value, value`."""
    return select(
        literal(scope_type, String).label("scope_type"),
        (cast(null(), UUID_TYPE) if scope_id is None else scope_id).label("scope_id"),
        literal(metric, String).label("metric"),
        literal(dimension, String).label("dimension"),
        (literal("", String) if dim_value is None else dim_value).label("dim_value"),
        cast(value, Numeric(14, 2)).label("value"),
    )


def party_select(party_id: ColumnElement[uuid.UUID], at: ColumnElement[Any]) -> Select[Any]:
    """One action of a party for the actions-based active users: the columns
    `party_id, at` (naive UTC)."""
    return select(party_id.label("party_id"), at.label("at"))
