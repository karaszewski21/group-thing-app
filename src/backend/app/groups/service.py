"""`app.groups` business logic: Circle CRUD, leadership transfer (strictly
1:N), membership join/leave (N:N, per individual `GroupRole`), Term/
NeededItem/Pledge, and the item-exchange bridge into `app.inventory`
(one-directional dependency only).

This module is a flat re-export facade over the `domain/`, `application/`
and `infrastructure/` layers; `app.groups.router` and the cross-slice
consumers in `app.families` / `app.pages` / `app.users` import every
symbol they need from here.

Ownership checks the coarse `AUTHORIZATION_MATRIX` can't express (only the
active organizer of a Circle may create its Terms, only the pledging party
may withdraw their own Pledge, ...) live in `application/`, raising
`AccessDeniedException` — per `standards/backend/security.md`'s guidance.
"""

from __future__ import annotations

from app.groups.application.attendance import withdraw_attendance
from app.groups.application.chat_audience import (
    ChatAudience,
    get_chat_audience_for_party,
    list_active_attendee_party_ids,
)
from app.groups.application.circles import (
    assign_leadership,
    build_leadership_responses,
    create_additional_circle,
    create_circle,
    create_own_circle,
    get_current_leadership,
    get_group,
    get_group_including_deleted,
    is_active_group_organizer,
    list_active_leaderships_for_party,
    list_groups,
    list_groups_for_moderation,
    list_leaderships,
    remove_leadership,
    restore_group,
    soft_delete_group,
    update_group,
)
from app.groups.application.event_reservations import (
    OpenEventReservationCounts,
    cancel_open_event_reservations,
    count_open_event_reservations,
)
from app.groups.application.exchange_summary import (
    get_family_exchange_offers,
    get_group_exchange_summary,
    list_group_member_party_ids,
)
from app.groups.application.item_visibility import can_view_item
from app.groups.application.join_code import (
    get_join_code,
    redeem_join_code,
    regenerate_join_code,
)
from app.groups.application.memberships import (
    add_active_membership,
    build_membership_responses,
    end_membership,
    list_group_members,
    list_memberships_for_circle,
    list_memberships_for_party,
    list_term_attendees,
)
from app.groups.application.organizer_stats import (
    EMPTY_ORGANIZER_STATS,
    OrganizerStats,
    StatPair,
    organizer_stats,
)
from app.groups.application.owner_items import owner_item_counts
from app.groups.application.pledges import (
    create_pledge,
    get_pledge,
    list_pledges,
    withdraw_pledge,
)
from app.groups.application.public_view import (
    create_rsvp,
    get_group_access,
    get_public_circle_view,
    list_my_attendances,
    list_my_pledges,
)
from app.groups.application.reserved_by import (
    ReservedByNames,
    load_reserved_by_names,
    resolve_viewer_party_id,
)
from app.groups.application.term_item_listings import (
    accept_swap_proposal,
    cancel_transaction,
    confirm_transaction,
    list_browsable_term_item_listings,
    list_my_active_taken_term_item_listings,
    list_my_inventory_items,
    list_my_inventory_items_page,
    list_my_term_item_listings,
    list_swap_proposals_for_my_item,
    propose_item_swap,
    reject_swap_proposal,
    set_item_listing_preference,
    take_item,
)
from app.groups.application.terms import (
    create_needed_item,
    create_term,
    get_needed_item_view,
    get_term,
    get_term_any,
    list_group_terms_page,
    list_my_terms_page,
    list_needed_item_views,
    list_needed_item_views_for_terms,
    list_terms,
    list_terms_for_moderation,
    soft_delete_needed_item,
    update_needed_item,
    update_term,
)
from app.groups.infrastructure.events_acl import (
    author_slugs,
    count_upcoming_authored_events,
    list_upcoming_events_for_parties,
    load_event_banner_keys,
)
from app.groups.infrastructure.locations_acl import (
    get_location,
    get_locations_by_ids,
    location_ref_response,
)
from app.groups.infrastructure.repository import (
    active_leadership_clause,
    active_membership_clause,
    count_active_led_groups,
    count_featured_preferences,
    count_owner_available_items_by_mode,
    count_owner_public_groups,
    count_owner_public_terms,
    count_terms_by_group,
    get_swap_proposal,
    group_ids_for,
    has_active_attendance,
    holds_active_leadership,
    is_in_circle,
    item_listing_preferences_select,
    list_chat_group_refs,
    list_chat_term_refs,
    list_current_organizer_party_ids,
    list_group_upcoming_terms,
    list_owner_listed_items_page,
    list_owner_public_groups,
    list_upcoming_public_terms_for_party,
    load_term_tiles,
    with_pending_proposals,
)
from app.groups.infrastructure.slug_resolver import (
    resolve_organizer_slug,
    resolve_organizer_slugs,
)
from app.groups.infrastructure.visibility import (
    VisibilityScope,
    groups_visible_to,
    items_visible_to,
    owner_shares_group_with,
    terms_visible_to,
)

__all__ = [
    "count_terms_by_group",
    "ChatAudience",
    "EMPTY_ORGANIZER_STATS",
    "OpenEventReservationCounts",
    "OrganizerStats",
    "ReservedByNames",
    "StatPair",
    "VisibilityScope",
    "accept_swap_proposal",
    "active_leadership_clause",
    "active_membership_clause",
    "add_active_membership",
    "assign_leadership",
    "author_slugs",
    "build_leadership_responses",
    "build_membership_responses",
    "can_view_item",
    "cancel_open_event_reservations",
    "cancel_transaction",
    "confirm_transaction",
    "count_active_led_groups",
    "count_featured_preferences",
    "count_open_event_reservations",
    "count_owner_available_items_by_mode",
    "count_owner_public_groups",
    "count_owner_public_terms",
    "count_upcoming_authored_events",
    "create_additional_circle",
    "create_circle",
    "create_needed_item",
    "create_own_circle",
    "create_pledge",
    "create_rsvp",
    "create_term",
    "end_membership",
    "get_chat_audience_for_party",
    "get_current_leadership",
    "get_family_exchange_offers",
    "get_group",
    "get_group_access",
    "get_group_exchange_summary",
    "get_group_including_deleted",
    "get_join_code",
    "get_location",
    "get_locations_by_ids",
    "get_needed_item_view",
    "get_pledge",
    "get_public_circle_view",
    "get_swap_proposal",
    "get_term",
    "get_term_any",
    "group_ids_for",
    "groups_visible_to",
    "has_active_attendance",
    "holds_active_leadership",
    "is_active_group_organizer",
    "is_in_circle",
    "items_visible_to",
    "item_listing_preferences_select",
    "load_reserved_by_names",
    "list_active_attendee_party_ids",
    "list_active_leaderships_for_party",
    "list_browsable_term_item_listings",
    "list_chat_group_refs",
    "list_chat_term_refs",
    "list_current_organizer_party_ids",
    "list_group_member_party_ids",
    "list_group_members",
    "list_group_upcoming_terms",
    "list_groups",
    "list_groups_for_moderation",
    "list_leaderships",
    "list_memberships_for_circle",
    "list_memberships_for_party",
    "list_my_active_taken_term_item_listings",
    "list_my_attendances",
    "list_my_inventory_items",
    "list_my_inventory_items_page",
    "list_my_pledges",
    "list_my_term_item_listings",
    "list_needed_item_views",
    "list_needed_item_views_for_terms",
    "list_owner_listed_items_page",
    "list_owner_public_groups",
    "list_pledges",
    "list_swap_proposals_for_my_item",
    "list_term_attendees",
    "list_terms",
    "list_terms_for_moderation",
    "list_upcoming_events_for_parties",
    "load_event_banner_keys",
    "load_term_tiles",
    "list_upcoming_public_terms_for_party",
    "list_group_terms_page",
    "list_my_terms_page",
    "location_ref_response",
    "organizer_stats",
    "owner_item_counts",
    "owner_shares_group_with",
    "propose_item_swap",
    "redeem_join_code",
    "regenerate_join_code",
    "reject_swap_proposal",
    "remove_leadership",
    "resolve_organizer_slug",
    "resolve_organizer_slugs",
    "resolve_viewer_party_id",
    "restore_group",
    "set_item_listing_preference",
    "soft_delete_group",
    "soft_delete_needed_item",
    "take_item",
    "terms_visible_to",
    "update_group",
    "update_needed_item",
    "update_term",
    "with_pending_proposals",
    "withdraw_attendance",
    "withdraw_pledge",
]
