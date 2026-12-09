"""Anti-corruption layer over `app.groups`: the ONLY `app.pages` module that
imports the groups vertical. It exposes, through the groups facade, the
owner-page reads (the pending-proposals join and the paging and counting of the
owner's listed items, the per-mode counts, public
groups with their descriptions, upcoming public terms of a party or a group, the meetings page tiles
(term scenes and attendance points, event banners), the viewer's party and
the reservers' names, organizer slugs) and the upcoming-events reads groups
keeps for the owner pages, the plan usage counts (live led groups, featured
marks) and the organizer stats, plus the groups types the page schemas embed.
It must not import `..schemas`."""

from __future__ import annotations

from app.groups.schemas import (
    ExchangeMode,
    OwnerItemCountsResponse,
    OwnerSummaryResponse,
    ReservedByResponse,
)
from app.groups.service import (
    EMPTY_ORGANIZER_STATS,
    OrganizerStats,
    StatPair,
    author_slugs,
    count_active_led_groups,
    count_featured_preferences,
    count_owner_available_items_by_mode,
    count_owner_public_groups,
    count_owner_public_terms,
    count_upcoming_authored_events,
    list_group_upcoming_terms,
    list_owner_listed_items_page,
    list_owner_public_groups,
    list_upcoming_events_for_parties,
    list_upcoming_public_terms_for_party,
    load_event_banner_keys,
    load_reserved_by_names,
    load_term_tiles,
    organizer_stats,
    owner_item_counts,
    resolve_organizer_slugs,
    resolve_viewer_party_id,
    with_pending_proposals,
)

__all__ = [
    "EMPTY_ORGANIZER_STATS",
    "ExchangeMode",
    "OwnerItemCountsResponse",
    "OrganizerStats",
    "OwnerSummaryResponse",
    "ReservedByResponse",
    "StatPair",
    "author_slugs",
    "count_active_led_groups",
    "count_featured_preferences",
    "count_owner_available_items_by_mode",
    "count_owner_public_groups",
    "count_owner_public_terms",
    "count_upcoming_authored_events",
    "list_group_upcoming_terms",
    "list_owner_listed_items_page",
    "list_owner_public_groups",
    "list_upcoming_events_for_parties",
    "list_upcoming_public_terms_for_party",
    "load_event_banner_keys",
    "load_reserved_by_names",
    "load_term_tiles",
    "organizer_stats",
    "owner_item_counts",
    "resolve_organizer_slugs",
    "resolve_viewer_party_id",
    "with_pending_proposals",
]
