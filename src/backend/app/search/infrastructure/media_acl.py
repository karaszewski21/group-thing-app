"""Anti-corruption layer over `app.media`: the ONLY `app.search` module that
imports the media vertical. It exposes the storage keys of an
Organization's newest APPROVED logo and cover as correlated subqueries for
the meetings select. It must not import `..schemas`."""

from __future__ import annotations

import uuid

from sqlalchemy import ScalarSelect, SQLColumnExpression, select

from app.media.models import Media, MediaKind
from app.moderation.status import ModerationStatus

__all__ = ["cover_key", "logo_key"]


def _newest_approved_key(
    party_id: SQLColumnExpression[uuid.UUID], kind: MediaKind
) -> ScalarSelect[str]:
    """The slot's public image: the newest APPROVED row, as `load_public_media`."""
    return (
        select(Media.storage_key)
        .where(
            Media.owner_party_id == party_id,
            Media.kind == kind,
            Media.status == ModerationStatus.APPROVED,
        )
        .order_by(Media.created_at.desc(), Media.id.desc())
        .limit(1)
        .scalar_subquery()
    )


def logo_key(party_id: SQLColumnExpression[uuid.UUID]) -> ScalarSelect[str]:
    return _newest_approved_key(party_id, MediaKind.LOGO)


def cover_key(party_id: SQLColumnExpression[uuid.UUID]) -> ScalarSelect[str]:
    return _newest_approved_key(party_id, MediaKind.COVER)
