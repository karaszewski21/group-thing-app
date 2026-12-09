# Gap Analysis: Account plans (Użytkownik / Organizacja Basic), per-plan limits, owner statistics

## TL;DR
- No plan concept exists. Two global admin caps (`app_settings.max_featured_items`, `max_user_scenes`) must become per-plan values, still admin-editable (binding clarification 1). There is no group cap at all today.
- The plan can be derived from Organization ownership (`organizations/service.get_own_organization`): no route ends an OWNER membership, so a person cannot fall back from Basic in practice. Limits go in a new seeded `plans` table owned by a new `app/plans` module. A Pro row can be added later, plus a stored assignment if Pro needs one.
- Featured and scene caps only change where the limit comes from. The group cap is new. It needs `create_circle` (two commits, no lock) refactored into one locked transaction.
- Owner stats need a new authenticated read. No presence marking exists on events and reservations carry no fulfilment timestamp, so "attendee", "returning attendee" and the 30-day window need exact definitions before the spec.
- Risk medium-high, effort medium-high. No grandfathering (clarification 2).

## Key Decisions
- Characteristics: modifies existing code (featured/scene caps, settings, group creation), creates new entities (plans table and module, stats endpoint, admin page), data operations (plan-limit CRUD, aggregate reads), UI heavy (admin page, owner stats panel, usage display). No reproducible defect.
- Plan is **derived, not stored per party** (recommended). Organizations can't be deleted and ownership can't be ended through any route, so the derivation is stable. Each Group also has an ORGANIZATION party, so `party_type` can't tell plans apart.
- Limits **in the DB** (clarification 1): one row per plan code (`USER`, `ORGANIZATION_BASIC`) with `max_led_groups`, `max_featured_items`, `max_user_scenes`. Seeded in migration 0122, which also drops the two `app_settings` columns and their CHECKs.
- No grandfathering (clarification 2): no "keep existing over-limit rows" logic and no data-preserving migration. Caps refuse only new creates, which is the existing behaviour anyway. No extra code is needed for over-limit accounts.
- "Rzeczy oddane/wymienione" = FULFILLED GIFT/SWAP reservations whose `term_id` is a term of a group the owner leads or whose `event_id` is an event the owner authored (clarification 3). Each stat has an all-time value and a last-30-days value (clarification 4).

## Open Questions / Risks
- `create_circle` commits on its own, then the caller commits the Leadership. A cap built on top of it would race. It must become one transaction under the person-party `FOR NO KEY UPDATE` lock inside `mapped_transaction_conflicts`. This is on the onboarding path (`/mine`, the first-term stepper).
- Reservations key by user ids (`reserved_by_user_id`, `giver_user_id`) and have no `fulfilled_at`. A 30-day window on hand-overs must read `inventory_transactions.occurred_at` through `inventory_entries.reservation_id` (or use `reservations.updated_at`, which is less precise).
- `EventAttendance` has no presence field. `TermAttendance` presence is optional and only marked by organizers. "Present-only" stats would read close to 0 for events.
- Boundary guards: `test_module_boundaries.py` pins the `app.settings` importers exactly and forbids scenes → settings. A new `app/plans` module needs its own importer and allowed sets. The matrix test pins row order, so new rows go at the end, before the catch-all.
- `app/pages` statement-count pins: the stats must not go into the public cached layout read.
- ~15 backend and ~12 frontend tests set the limits through `app_settings`/`max_scenes` and must be rewritten. Several frontend fixtures (`AppPage`, `PaymentForms`, `GroupForm*`, `TermEditForm*`, `ScenePicker`) carry `max_scenes`.

## Summary
- **Risk Level**: Medium-High
- **Estimated Effort**: Medium-High
- **Detected Characteristics**: modifies_existing_code, creates_new_entities, involves_data_operations, ui_heavy

## Task Characteristics
- Has reproducible defect: no
- Modifies existing code: yes
- Creates new entities: yes
- Involves data operations: yes
- UI heavy: yes

## Gaps Identified

### Missing Features
- **Plan concept**: no plan, tier or limit-per-account. Ripgrep finds no `plan` model or enum. Ownership is resolvable via `get_own_organization` (organizations/service.py L93).
- **Plan limits storage plus admin editing**: only `app_settings` (single row) exists. There is no per-plan table, admin API or `/admin/plans` UI.
- **Group cap**: none. Entry points: `POST /api/groups` (groups/router/circles.py L81, leaderless, EDIT, not called by the frontend), `POST /api/groups/mine` (L89, idempotent), `POST /api/groups/mine/new` (L102, "+ Dodaj grupę" in `GroupsView.tsx` L252 / `GroupCreateView.tsx`), `POST /api/leaderships` (ADMIN only, `assign_leadership`), `POST /api/groups/{id}/restore` (ADMIN, `restore_group`).
- **Owner statistics**: none. Public `_stats` (pages/application/organization_page.py L69) has only `group_count`/`item_count`/`meeting_count`.
- **User-facing plan display**: the user cannot see their plan or their limits anywhere except the scene library's "N z max".

### Incomplete Features
- **Featured cap** (`term_item_listings.py::set_item_featured` L356–393): reads the global `max_featured_items` via `groups/infrastructure/settings_acl.py`. It needs the caller's plan limit.
- **Scene cap** (`scenes/service.py::create_my_scene` L433, `list_my_scenes` L399 → `max_scenes`): reads `app_settings` via the raw Core `scenes/infrastructure/settings_acl.py`. It needs the plan limit.
- **Admin settings** (`settings/*`, `SettingsPage.tsx` "Limit wyróżnionych rzeczy" L199 and "Limit scen na użytkownika" L264): these fields move to the plans admin.

### Behavioral Changes Needed
- Featured: from a global 3 (admin) to 3 / 5 per plan.
- Scenes: from a global 20 (admin) to 3 / 10 per plan.
- Groups: from unlimited to 3 / 10 actively led live groups.
- Plan change takes effect immediately: founding an Organization raises the limits at once.

## User Journey Impact Assessment

| Dimension | Current | After | Assessment |
|-----------|---------|-------|------------|
| Reachability (limits, admin) | `/admin/settings` fields | `/admin/plans` (new nav entry) or a section in `/admin/settings` | OK if a nav entry is added |
| Reachability (plan, user) | none | Account view "Twój plan" section (recommended) | Needs a decision, see I-5 |
| Discoverability of the group limit | n/a (no limit) | 409 message on "+ Dodaj grupę" only | 3/10 if only the error shows; 7/10 with "N z M" |
| Owner stats | none | Owner view of the organization page (`OrganizationOwnerPage.tsx`) | 7/10, on the owner's own page |
| Flow integration | — | Onboarding `/mine` keeps working (first group is always under the limit unless an admin sets 0) | OK |

Personas: person (Użytkownik), Organization owner (Basic), admin (edits limits). Anonymous visitors and other users must never see the stats.

## Data Lifecycle Analysis

### Entity: Plan limits (new)

| Operation | Backend | UI | Access | Status |
|-----------|---------|-----|--------|--------|
| CREATE | Seed in migration 0122 (Pro later = new migration row) | not needed | — | OK by design |
| READ | missing (admin GET; consumers via ACL) | missing | missing | Gap |
| UPDATE | missing (admin PUT, `updated_at` 409 like settings) | missing | missing | Gap |
| DELETE | not needed (fixed plan set) | — | — | OK by design |

### Entity: Plan assignment
Derived, with no CRUD. "Basic" iff the person holds an active `OrganizationMembership` via `OrganizationRole(OWNER)`. Organization creation (`create_own_organization`) is the only transition. There is no route that ends ownership or deletes an Organization (organizations/router.py has media DELETE only).

### Entity: Owner statistics (read-only aggregate)
READ: backend, hook and panel are all missing. The data sources exist: `TermAttendance` (`withdrawn_at`, `present_marked_at`, `child_count`), `EventAttendance` (`withdrawn_at`, no presence), `Reservation` (`term_id`/`event_id`, `status` FULFILLED, `reservation_type`), `InventoryTransaction.occurred_at`.

**Completeness**: about 30% (sources exist, but no API, UI or access path for limits and stats).
**Orphaned Operations**: none if limit READ/UPDATE and the user-facing plan READ ship together. Admin-editable limits without the admin page would be an orphaned UPDATE (see C-1).
**Missing Touchpoints**: account view (plan and usage), the groups page "+ Dodaj grupę" (usage/limit), scene library "N z M" (value now per plan), FeaturedToggle (server 409 only).

## Issues Requiring Decisions

### Critical (Must Decide Before Proceeding)
1. **Where the plan limits live and how the admin edits them.** (Limits must be in the DB.)
   - Options:
     - A: new `app/plans` module + `plans` table + `GET/PUT /api/admin/plans` (new matrix row appended) + new `/admin/plans` page (nav "Plans")
     - B: add per-plan columns to `app_settings` and keep editing in `/admin/settings`
     - C: `plan_limits` key/value rows (plan, feature, value)
   - Recommendation: A. It keeps one row per plan, so Pro is one more seeded row. Consumers reach it through `groups/infrastructure/plans_acl.py` and `scenes/infrastructure/plans_acl.py` (scenes may not import `app.settings`). Admin PUT is a full replace with an `updated_at` 409.
2. **Group cap at admin and leaderless entry points.**
   - Options:
     - A: cap `/mine/new` and the creating branch of `/mine` only. Admin `assign_leadership` and `restore_group` are allowed to exceed (admin override). `POST /api/groups` stays leaderless and uncapped.
     - B: also refuse `assign_leadership`/`restore_group` with 409 at the leader's limit.
     - C: A, plus restricting `POST /api/groups` to ADMIN.
   - Recommendation: A. Both admin paths are ADMIN-only, and a leaderless group counts toward nobody. In demo code an admin override is the simplest choice and needs no new copy.
3. **Definition of "uczestnik" (attendee).**
   - Options:
     - A: unique person parties with a counted RSVP (term: `_counted_attendance`; event: `withdrawn_at IS NULL`) at meetings that already took place, excluding organizers/author, deduplicated across terms and events
     - B: present-marked only (terms), with events by RSVP
     - C: A, plus a separate sum of `child_count` ("+ dzieci")
   - Recommendation: A. Presence is optional and events have no presence field, so B would mislead. Leave children out of the count (C is optional).
4. **Definition of "powracający" (returning attendees) and of the 30-day window.**
   - Options:
     - A: all-time = attendees with ≥ 2 distinct past meetings (terms + events). 30 days = attendees of a meeting in the last 30 days who also attended an earlier meeting of the owner (any time).
     - B: both counts = ≥ 2 meetings inside the period.
   - Recommendation: A. It matches what "returning" means.
   - Under either option, the window is by the meeting date (`occurs_on`/`starts_at`), and items use the hand-over time `inventory_transactions.occurred_at`.

### Important (Should Decide)
1. **Which meetings count.**
   - Options:
     - A: terms of groups the owner currently leads (live groups, non-deleted terms) plus events they authored
     - B: also include soft-deleted groups and terms, and groups led in the past
   - Default: A
   - Rationale: matches the "led groups" definition used for the cap. Past leadership is not tracked by a cheap index.
2. **Item stat split and POINTS.**
   - Options:
     - A: two numbers, oddane (GIFT) and wymienione (SWAP, counting both legs as items), excluding POINTS
     - B: one number "przekazane" that includes POINTS sales
   - Default: A
   - Rationale: follows the wording "oddane/wymienione" in clarification 3.
3. **What counts as an "active group led".**
   - Options:
     - A: `group_ids_for([person], organizer_only=True, include_deleted=False)`, i.e. live PUBLIC and PRIVATE groups
     - B: also soft-deleted groups
   - Default: A
   - Rationale: a deleted group frees a slot. `holds_active_leadership` ignores deletion and must not be reused for the count.
4. **Limit 0 and the admin ranges.**
   - Options:
     - A: keep 0 = feature disabled, with the existing "wyłączone" copy for featured and scenes plus new group copy. Ranges: groups 0–100, featured 0–20, scenes 0–100 (Polish 400s).
     - B: require a minimum of 1
   - Default: A
   - Rationale: keeps the existing code paths and tests.
5. **Show the plan and "N z M" usage to the user.**
   - Options:
     - A: new `GET /api/plans/me` (plan code and name, limits, usage for groups/featured/scenes), shown as a "Twój plan" section in the account view and reused by the scene library
     - B: server 409 messages only, plus the existing scene "N z max"
   - Default: A
   - Rationale: without it the group and featured limits cannot be discovered before the user hits them.
6. **Stats endpoint placement.**
   - Options:
     - A: `GET /api/organizations/mine/stats` (matrix row 49 READ/mcp:read, 404 without an Organization, `private, no-store`), queries via a groups/events/inventory ACL
     - B: owner-only fields on the public layout read
   - Default: A
   - Rationale: the layout read is cached for anonymous visitors and pinned by `FORBIDDEN_KEYS`/statement counts. Owner-only access is built in (the caller's own Organization).
7. **Migration 0122 downgrade.**
   - Options:
     - A: plain lossy downgrade restoring the two `app_settings` columns with defaults 3/20 and dropping `plans`
     - B: guarded
   - Default: A
   - Rationale: demo code, no data to preserve (clarification 2).

## Recommendations
- New `app/plans` (models, service `resolve_plan`/`plan_limits`, admin router, `infrastructure/organizations_acl.py` via Core refs). It is imported only by `main.py` and the consumers' `plans_acl.py`, with a boundary test entry.
- One limit lookup per capped write, after the existing person lock: lock → resolve plan → read limit → count → 409. The group cap uses the same lock (`lock_owner_party`, `FOR NO KEY UPDATE`).
- Refactor `create_circle`/`create_own_circle`/`create_additional_circle` into a single transaction (flush, not commit) with the cap check. Keep the idempotent `/mine` return before the cap.
- New Polish 409 copy with plural forms for groups, e.g. "Masz już {n} grup — to limit Twojego planu." Mention the plan name in all three messages.
- Stats: one grouped statement per stat family with a constant statement count. Pin it in a test.
- Update `architecture.md`/INDEX with the 0122 runbook (`pg_dump`, backend before web, lossy downgrade).

## Risk Assessment
- **Complexity Risk**: Medium-High. Five bounded contexts (settings, plans, groups, scenes, organizations/pages) plus stats SQL across groups, events and inventory.
- **Integration Risk**: Medium. Boundary and matrix guard tests, plus the frontend fixtures carrying `max_scenes`.
- **Regression Risk**: Medium-High. Group creation sits on the onboarding path, and the transaction refactor touches ~6 group-creation test files.
