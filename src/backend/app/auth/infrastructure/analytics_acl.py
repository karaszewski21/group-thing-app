"""Anti-corruption layer over `app.analytics`: the ONLY `app.auth` module
that imports it. A pass-through to the server-event recorder used by
the login and Google sign-in routes."""

from __future__ import annotations

from app.analytics.application.record import parse_visit_id, record_event

__all__ = ["parse_visit_id", "record_event"]
