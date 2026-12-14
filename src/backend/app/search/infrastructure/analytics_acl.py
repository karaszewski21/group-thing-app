"""Anti-corruption layer over `app.analytics`: the ONLY `app.search` module
that imports it. A pass-through to the server-event recorder used by
the public search route and to the phrase rule it applies before recording."""

from __future__ import annotations

from app.analytics.application.record import parse_visit_id, record_event
from app.analytics.domain.privacy import phrase_storable

__all__ = ["parse_visit_id", "phrase_storable", "record_event"]
