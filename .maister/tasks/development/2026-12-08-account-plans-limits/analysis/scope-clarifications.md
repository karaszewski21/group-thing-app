# Scope Clarifications (Phase 2)

## TL;DR
The user chose the recommended option for every decision. Plan limits go in a new `plans` table, edited on a new admin page. The group limit binds users only. Statistics count unique attendees of meetings that already took place, returning attendees (2+ meetings), and items given and swapped as separate numbers. Users see a "Twój plan" section. Owner statistics come from a separate private read.

## Key Decisions
- **plan-limits-storage**: new `app/plans` module + `plans` table (one row per plan: USER, ORGANIZATION_BASIC, with limit columns), `GET/PUT /api/admin/plans` on a new matrix row at the end, new `/admin/plans` page. Pro will be one more row. The two `app_settings` limit columns are removed.
- **group-cap-entry-points**: the limit applies to `/api/groups/mine/new` and to the creating branch of `/api/groups/mine`. Admin `assign_leadership` and `restore_group` may exceed it. `POST /api/groups` (no leader) is not capped.
- **attendee-definition**: unique person parties with a counted (non-withdrawn) RSVP to terms or events that have already occurred. The organizer and the event author are excluded. A person is counted once across terms and events. Children are not counted.
- **returning-and-window**: all-time counts people with ≥2 distinct past meetings. The 30-day value counts people who attended a meeting in the last 30 days and also attended an earlier one. Attendees are dated by the meeting date (`occurs_on`/`starts_at`). Items are dated by `inventory_transactions.occurred_at`.
- **counted-meetings**: terms of groups the owner currently leads (not soft-deleted, terms not deleted), plus events the owner authored.
- **item-stat-split**: "oddane" (GIFT) and "wymienione" (SWAP; both items of a swap count) are separate numbers. POINTS sales are excluded.
- **active-group-definition**: `group_ids_for(organizer_only=True, include_deleted=False)`. Deleting a group frees a slot.
- **limit-zero-ranges**: 0 means the feature is off. Ranges: groups 0–100, featured 0–20, scenes 0–100.
- **user-plan-visibility**: `GET /api/plans/me` returns plan, limits and usage. It feeds the "Twój plan" section in the account view, and the scene library reuses it.
- **stats-endpoint**: `GET /api/organizations/mine/stats` (matrix row 49). It returns 404 when the caller owns no Organization, with `private, no-store`.
- **migration-0122-downgrade**: a plain lossy downgrade that drops `plans` and restores the `app_settings` columns with their defaults.
- (Phase 1) Demo code: no grandfathering.
