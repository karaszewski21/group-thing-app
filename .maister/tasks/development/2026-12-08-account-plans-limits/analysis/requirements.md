# Requirements: Account Plans (Użytkownik / Organizacja Basic) — Limits & Statistics

## TL;DR
There are two free plans, derived from the account: a person is on Użytkownik, and a person who owns an active Organization is on Organizacja Basic. Each plan has three limits, editable by an admin in a new `plans` table at `/admin/plans`: active groups (3/10), featured items (3/5) and own scenes (3/10). Users see their plan and usage under „Twój plan” in Konto. Organization owners, and admins for any Organization, see statistics: attendees, returning attendees, items given and items swapped, each all-time and for the last 30 days.

## Key Decisions
- Plan derived from Organization ownership; switches automatically when an Organization is founded — no stored per-party plan.
- Limits in a new `plans` table (one row per plan), admin-editable — Pro will be one more row.
- Reuse existing patterns (person-party lock + count + Polish 409; /admin/settings-style admin page; account/org-page cards).
- Admin can also read any Organization's statistics (added in Phase 5).
- Demo code — no grandfathering, lossy downgrade.

## Open Questions / Risks
- Admin stats UI placement: there may be no admin Organizations list today. The spec must pick the smallest surface, e.g. an `/admin/organizations` list with a stats view.
- The group cap needs `create_circle` made atomic under the person lock, and this runs on the onboarding path.

## Initial description
Plany kont: wersja dla Użytkownika (osoba, za darmo) i Organizacji Basic (za darmo). Na razie wszystkie konta darmowe, bez płatności przez aplikację i bez prowizji 5% (PLATFORM pozostaje niezaimplementowana). Limity zależne od planu zamiast globalnego ustawienia admina; statystyki dla Organizacji Basic.

## Q&A (all rounds)
### Phase 1
- Limity edytowalne w panelu admina → yes (DB, not constants).
- Konta ponad limitem → „to jest kod demo - dawaj od poczatku” (no back-compat).
- Rzeczy oddane/wymienione → przekazane na spotkaniach i wydarzeniach organizacji.
- Okres → od początku + ostatnie 30 dni.
### Phase 2 (all recommended)
- New `app/plans` module + `plans` table, `GET/PUT /api/admin/plans` (new matrix row at the end), `/admin/plans` page; drop `app_settings.max_featured_items` / `max_user_scenes`.
- Group cap applies to `/api/groups/mine/new` and the creating branch of `/api/groups/mine`. Admin `assign_leadership`/`restore_group` may exceed it. `POST /api/groups` (no leader) is not capped.
- Attendee = unique person party with a counted RSVP to a past term (groups the owner currently leads, live, terms not deleted) or a past event (authored by the owner). Excludes the organizer/author, deduplicated across terms and events, children not counted.
- Returning attendee: all-time = ≥2 distinct past meetings; 30 days = attended a meeting in the last 30 days AND had an earlier one. The window uses the meeting date (`occurs_on`/`starts_at`).
- Items: GIFT („oddane”) and SWAP („wymienione”, both items count) are separate; POINTS is excluded. Only FULFILLED reservations at the owner's terms/events count. The 30-day window uses `inventory_transactions.occurred_at`.
- Active group = `group_ids_for(organizer_only=True, include_deleted=False)`; deleting a group frees a slot.
- 0 = feature off. Ranges: groups 0–100, featured 0–20, scenes 0–100.
- `GET /api/plans/me` returns plan, limits and usage. It feeds the „Twój plan” section, and the scene library reuses it.
- Owner stats: `GET /api/organizations/mine/stats` (matrix row 49). It returns 404 if the caller owns no Organization, with `private, no-store`.
- 0122 downgrade: plain lossy.
### Phase 5
- Plan changes automatically on Organization founding (no plan choice, no admin assignment).
- Reuse existing patterns: lock + count + 409 like scenes/featured; `/admin/plans` modelled on `/admin/settings`; cards/tables like the account and organization page.
- Admins can also see any Organization's statistics. Add an ADMIN read, e.g. `GET /api/admin/organizations/{id}/stats` on a new matrix row at the end, and the minimal admin UI to reach it.

## Functional requirements
1. A `plans` table holds rows USER and ORGANIZATION_BASIC with `max_active_groups`, `max_featured_items`, `max_user_scenes`, under CHECK ranges and an `updated_at` optimistic token. It is seeded with 3/3/3 and 10/5/10.
2. A plan resolver maps a person's party to their plan. It is ORGANIZATION_BASIC if `get_own_organization` returns one, otherwise USER.
3. Featured cap: `set_item_featured` reads the limit for the caller's plan. Messages are unchanged in style; they name the plan if useful.
4. Scene cap: `create_my_scene` and `list_my_scenes` (`max_scenes`) read the limit for the caller's plan.
5. Group cap: a new check under a person-party `FOR NO KEY UPDATE` lock, with group, Organization party and Leadership created in one transaction. It returns 409 with the Polish message „Masz już N z M grup — to limit planu X.” A limit of 0 means group creation is off.
6. Admin: GET/PUT `/api/admin/plans` (full replace of both rows, `updated_at` compare → 409 „Ustawienia zostały zmienione w międzyczasie. Odśwież stronę.”, StrictInt, Polish 400s). Frontend `/admin/plans` with a nav entry „Plans”. `/admin/settings` loses the two limit fields.
7. User: `GET /api/plans/me` returns `{plan, name, limits{groups,featured,scenes}, usage{...}}`. It drives the „Twój plan” section in AccountView, which links to „Załóż organizację” for persons, and the scene library count.
8. Owner stats: `GET /api/organizations/mine/stats` returns `{attendees, returning, items_given, items_swapped}`, each `{all_time, last_30_days}`. It appears as a panel on OrganizationOwnerPage, with an empty state.
9. Admin stats: the same payload for any Organization via an ADMIN route, plus a minimal admin UI.
10. Frontend shows „+ Dodaj grupę” with `aria-disabled` and a hint at the limit, and passes the 409 toast through verbatim.

## Similar features / reuse
- Cap pattern: `scenes/service.py::create_my_scene`, `groups/application/term_item_listings.py::set_item_featured`. Plural helpers: `scenes/service.py::limit_message`, `features/scenes/sceneUsage.ts`.
- Admin page with `updated_at` compare: `app/settings`, `features/admin/SettingsPage.tsx`, `settingsForm.ts`, `hooks/useAppSettings.ts`.
- Boundaries: ACL files per consumer (`infrastructure/plans_acl.py`), `tests/test_module_boundaries.py`.
- Stats aggregation examples: `groups/application/exchange_summary.py`, `attendance.py`. Counted attendance: `repository._counted_attendance`. Organizer exclusion: `attendance_points._not_an_organizer`.
- Account section: `features/account/AccountView.tsx` (plus the new uncommitted `AccountProfileSection.tsx` in the working tree; do not disturb it). Org owner page: `features/organization-public/OrganizationOwnerPage.tsx`.

## Visual assets
`analysis/design-context/INDEX.md`, with 4 approved mockups (binding): screen:admin-plans, screen:account-my-plan, screen:org-owner-stats, component:group-limit-notice.

## Scope boundaries
In scope: the items above. Out of scope: Pro plan, PLATFORM payments/commission, custom domain/subdomain, „powered by”, co-organizer team, billing.

## Technical considerations
- Migration 0122: create `plans` + seed; drop the two `app_settings` columns and their CHECKs. The downgrade is lossy.
- Matrix: new rows go at the end, before the catch-all. Do not insert between rows 83 and 87.
- `scenes` must not import `app.settings`. The new `app.plans` needs its own importer allowlist. `scenes` may read via a Core table ref or an ACL into `app.plans`, provided there is no cycle.
- Stats queries: statement count must be constant in rows. Use `clock.local_now()` for windows. `Reservation` keys users, not parties; map via `user_profiles.account_user_id`.
- Many tests and fixtures referencing `max_featured_items`/`max_user_scenes`/`max_scenes` need updating.
