# Codebase Analysis Report

**Date**: 2026-12-08
**Task**: Account plans (Użytkownik / Organizacja Basic) with plan-dependent limits, plus owner-only Organization statistics
**Description**: Plany kont Użytkownik (osoba) i Organizacja Basic (oba darmowe, bez płatności PLATFORM i prowizji). Zamienić globalne limity admina (`app_settings.max_featured_items`, `app_settings.max_user_scenes`) na limity zależne od planu konta; nowy limit aktywnych grup (osoba 3 / Organizacja 10; wyróżnione 3/5; sceny 3/10); model gotowy na przyszły Pro. Statystyki dla właściciela organizacji (uczestnicy spotkań/wydarzeń, rzeczy oddane/wymienione, powracający uczestnicy) na stronie organizacji.
**Analyzer**: codebase-analyzer skill (3 Explore agents: File Discovery, Code Analysis, Context Discovery)

---

## TL;DR
- No plan, tier or subscription concept exists. Two global admin caps exist: `app_settings.max_featured_items` and `max_user_scenes`. There is no cap on groups.
- Featured items, scenes and groups all belong to the **person** party. An Organization never owns them. So the plan must be resolved per person: a person who owns an active Organization gets "Organizacja Basic", everyone else gets "Użytkownik".
- The featured and scene caps already run under a person-party lock. Swapping their limit source is low-to-medium risk. The group cap is new work. It needs a person-party lock and a single transaction in `create_circle`, which commits twice today, and it has three or more entry points.
- Owner stats need a new authenticated endpoint. The public organization layout response is cached for anonymous visitors, so it cannot carry them. The stats must also respect the constant statement-count pins in `app/pages`.
- Next migration is `0122`. It drops the two `app_settings` columns and their CHECKs, or deprecates them. It touches the admin settings UI and about 15 test files.

## Key Decisions
- **Derive the plan, do not store it on `Party`.** Resolve it from Organization ownership (`organizations/service.py::get_own_organization`). The Party docs say "Identity Is Not Role", and `party_type=ORGANIZATION` also marks every Group, so it cannot tell plans apart.
- **Put the limits in one code-level plan table** (e.g. `PLAN_LIMITS = {USER: {groups:3, featured:3, scenes:3}, ORGANIZATION_BASIC: {groups:10, featured:5, scenes:10}}`) behind a single `resolve_plan(db, person_party_id)`. Adding Pro later is then one new row plus one new resolution rule. A future `party_plans` table can replace the derivation without touching callers.
- **Keep the existing caps' order of operations.** Lock the person party `FOR NO KEY UPDATE`, then resolve the plan and limit, then count, then return 409 with the Polish message. Only the source of `limit` changes.
- **Grandfather accounts that are already over a limit.** Keep their existing marks, scenes and groups and refuse only new creates. This matches today's "lowering a limit keeps existing" rule in `settings/service.py::update_settings`.
- **Serve owner stats from a new authenticated endpoint**, e.g. `GET /api/organizations/mine/stats` under matrix row 49 (READ/mcp:read) with an owner check in the service. Do not add them to the `/api/public/` layout read.
- **Do not let scenes import `app.settings` or a new plan module directly.** Follow the ACL pattern: `scenes/infrastructure/*_acl.py` and `groups/infrastructure/*_acl.py`. The boundary tests pin the allowed importers exactly.

## Open Questions / Risks
- **Admin control.** Do admins keep any control over limits? Option A is code constants, with the Featured and Scenes fields removed from `/admin/settings`. Option B is an admin-editable `plan_limits` table. The choice affects migration 0122, `AppSettingsResponse`/`UpdateRequest`, `SettingsPage.tsx` and the matrix row 83 tests.
- **Group cap scope.**
  - Should `restore_group` (admin) and `assign_leadership` (leadership transfer) be refused at the cap, or allowed to exceed it?
  - `POST /api/groups` creates a group with no leader, so it counts toward nobody. Should it stay uncapped?
  - `POST /api/groups/mine` returns the person's existing group when there is one. That idempotent return must skip the cap.
- **What counts as an "active group".** The likely definition is `group_ids_for(..., organizer_only=True, include_deleted=False)`, i.e. live PUBLIC and PRIVATE groups the person leads. `holds_active_leadership` and `list_active_leaderships_for_party` ignore soft deletion, so do not reuse them for the count.
- **Losing Organization ownership.** If a person stops owning their Organization, the plan drops to Użytkownik. Existing over-limit data stays (grandfathered).
- **Stats definitions are open:**
  - "Rzeczy oddane/wymienione" could mean FULFILLED GIFT/SWAP reservations at the Organization's terms and events (its impact), or items the owner gave away personally.
  - "Powracający uczestnicy" could mean parties with at least 2 counted attendances across the owner's terms and events.
  - Should the stats cover all time or a time window?
  - Organizers should be excluded the same way `_not_an_organizer` does in `attendance_points.py`.
- **ID mapping for item stats.** Reservations key by USER ids (`giver_user_id`, `reserved_by_user_id`), not party ids, so they map via `user_profiles.account_user_id`. Current ownership (`owner_inventory_id`) moves to the recipient after a hand-over, so "given" must come from reservations or the ledger.
- **Frontend mirror of the limits.** It must stay in sync with the backend values: `sceneUsage.ts::limitMessage` and the `max_scenes` display. `FeaturedToggle` only shows the server's 409.
- **Matrix ordering.** `test_authorization_matrix.py` pins rows 83 to 87. No admin row may be inserted between them.

---

## Summary

The three features that will be capped (featured items, user scenes, groups) are all keyed by the logged-in person's `party_id`. The Organization exists only as a display and URL identity, and its OWNER role points at the person. So a per-account plan can be derived cheaply from "does this person own an active Organization". The featured and scene caps already have the right locking and error shape, so only their limit source changes. The group cap and the owner stats are genuinely new and carry most of the risk: atomicity and the extra entry points for groups, and data definitions and query budgets for the stats.

---

## Files Identified

Paths are relative to `src/backend/app` (backend) and `src/frontend/src` (frontend).

### Primary Files

**backend `settings/models.py`** (49 lines)
- The singleton `app_settings` row: `max_featured_items` (CHECK 0–20, seeded 3, migration 0113) and `max_user_scenes` (default 20, CHECK 0–100, migration 0119).
- The source of both global limits being replaced.

**backend `settings/service.py`** (181 lines)
- `load_settings`, `_lock_settings`, `max_featured_items()` (L55), `MAX_FEATURED_ITEMS_LIMIT`/`MAX_USER_SCENES_LIMIT`, `_validate`, and `update_settings` (L103, `updated_at` 409).
- Its docstring holds the "keep existing on lowering" rule.

**backend `settings/schemas.py`** (39 lines), **`settings/router.py`** (64 lines)
- `AppSettingsResponse`/`AppSettingsUpdateRequest` (extra=forbid, StrictInt).
- `/api/admin/settings` GET/PUT on matrix row 83.

**backend `groups/application/term_item_listings.py`** (1640 lines; `set_item_featured` L356–393, `_featured_cap_message` L351)
- The featured cap. Order: visibility 404 → `lock_owner_party` → item 403 → preference 409 → limit 0 409 → count ≥ limit 409.

**backend `groups/infrastructure/settings_acl.py`** (13 lines)
- The only groups importer of `app.settings` (`max_featured_items`). It will become the plan-limit lookup, or be replaced by one.

**backend `groups/repository.py`** (`lock_owner_party` L823, `count_other_featured_preferences` L831, `count_owner_public_groups` L1222, `count_owner_public_terms` L1306, `count_owner_available_items_by_mode` L1367, `_counted_attendance` ~643–654)
- The featured lock and count, plus the existing organization-page stat queries.

**backend `scenes/service.py`** (673 lines; `limit_message` L109, `list_my_scenes` L399, `create_my_scene` L433–469)
- The scene cap under `party_acl.lock_party`. The count includes blocked scenes. `list_my_scenes` returns `max_scenes`.

**backend `scenes/infrastructure/settings_acl.py`** (42 lines), **`scenes/infrastructure/party_acl.py`**
- Raw Core `table("app_settings")` read (`read_max_user_scenes`), used so scenes never import `app.settings`, plus the person lock.

**backend `groups/application/circles.py`** (432 lines; `create_circle` L56, `soft_delete_group` L210, `restore_group` L241, `assign_leadership` L342, `list_active_leaderships_for_party` L412)
- Group creation creates an ORGANIZATION party and the Group, then **commits**. The caller then adds the ORGANIZATOR role and the Leadership and commits again. It is not atomic and takes no lock, so it must be refactored for the cap.

**backend `groups/router/circles.py`** (434 lines; `POST /api/groups` L81, `/mine` L89, `/mine/new` L102)
- The group creation entry points (matrix row 27).

**backend `groups/infrastructure/membership.py`** (105 lines; `group_ids_for` L54, `holds_active_leadership` L91)
- The natural "active led groups" count definition.

**backend `organizations/service.py`** (`get_own_organization` L93, `get_own_organizations_by_party_ids` L116, `get_owner_party_id` L138, `create_own_organization` L160)
- Plan resolution input: the person's earliest active OWNER membership. Organization and owner are 1:1.

**backend `pages/application/organization_page.py`** (268 lines; `_stats` L69, `get_organization_layout` L129)
- Current public stats: `group_count`, `item_count`, `meeting_count`.

**backend `pages/router/organization_page.py`** (L31), **`pages/schemas.py`** (226 lines; `OrganizationStatsResponse` L54)
- The public layout read with personalised cache headers.

**backend `alembic/versions/0121_multiple_swap_proposals.py`**
- The current head. The new migration is `0122`.

**frontend `features/admin/SettingsPage.tsx`** (399 lines; fields L108–110, L168–170, "Limit wyróżnionych rzeczy" L199, "Limit scen na użytkownika" L264), **`features/admin/settingsForm.ts`** (30), **`api/settings.ts`** (44), **`hooks/useAppSettings.ts`** (87)
- The admin limit fields to remove or repurpose.

**frontend `features/scenes/SceneLibraryView.tsx`** (252 lines; L48 "N z max"), **`features/scenes/sceneUsage.ts`**
- The scene limit display and the mirrored limit message.

**frontend `features/organization-public/OrganizationOwnerPage.tsx`** (100 lines)
- Already uses `useMyOrganization` and `useOrganizationLayout`. This is the natural host for an owner stats panel.

### Related Files

- **backend `party/models.py`** (54): `party_type` PERSON|ORGANIZATION, `active`. Shows why the plan cannot live on Party.
- **backend `organizations/models.py`** (169): Organization, OrganizationRole(OWNER), OrganizationMembership (`valid_to IS NULL`).
- **backend `organizations/router.py`** (L68 `GET /api/organizations/mine`): sibling location for an owner stats route (matrix row 49).
- **backend `pages/application/owner_pages.py`** (`resolve_organization_owner` L75, `party_owner_summary` L226): Organization-first display rules.
- **backend `pages/infrastructure/groups_acl.py`** (61) → **`groups/service.py`** (277, facade): the pattern for new stat queries reached from `app/pages`.
- **backend `groups/infrastructure/events_acl.py`** (`count_upcoming_authored_events` L181): event-side counts.
- **backend `groups/router/term_item_listings.py`** (L67–75): featured route, matrix row 60.
- **backend `groups/router/leaderships.py`** (59): `assign_leadership` route.
- **backend `scenes/router.py`** (L145–220), **`scenes/models.py`** (L50–90, `owner_party_id`).
- **backend `settings/infrastructure/scenes_acl.py`**: `app.settings` → scenes dependency (default template).
- **backend `groups/models.py`** (Term L270, TermAttendance L409), **`groups/application/attendance_points.py`** (`_not_an_organizer` L83/L239, presence L142), **`groups/application/exchange_summary.py`** (292), **`groups/application/attendance.py`** (69): stat sources and aggregation examples.
- **backend `events/models.py`** (Event.author_party_id L52, EventAttendance L137).
- **backend `inventory/models.py`** (Reservation L264, InventoryTransaction L337), **`inventory/application/reservation_transitions.py`** (`_fulfill` L158–187).
- **backend `media` `lock_owner`**: the shared `FOR NO KEY UPDATE` person lock used by scenes.
- **backend `core/authorization_matrix.py`**: rows 27, 49/50, 59/60, 83–87.
- **frontend** `features/items/FeaturedToggle.tsx` (49), `ItemSettingsSheet.tsx`, `features/panel/AppDataContext.tsx` (L415 "+ Dodaj grupę"), `api/groups.ts` (L147), `hooks/useMyScenes.ts`, `api/scenes.ts`, `api/organizations.ts` (178, `OrganizationStats` L78), `hooks/useOrganizationLayout.ts`, `features/organization-public/PublicOrganizationPage.tsx`, `blocks/StatsBlock.tsx` (83), `ItemStatsBlock.tsx`, `layouts/registry.ts`, `types.ts` (RenderMode), `layoutData.ts`, `app/admin/(shell)/settings/page.tsx`.

---

## Current Functionality

### Key Components/Functions

- **`set_item_featured`**: The featured cap. It runs inside `mapped_transaction_conflicts`. Re-featuring an already featured item skips the cap, and unfeaturing is always allowed. PRIVATE listings count toward the cap.
- **`create_my_scene`**: Validation and moderation run outside the transaction. Then: `lock_party` → `read_max_user_scenes` → count, including blocked scenes → 409 `limit_message`.
  - Limit 0 gives "Dodawanie własnych scen jest wyłączone."
  - Otherwise "Masz już {count} {scenę/sceny/scen} — to limit. Usuń nieużywaną scenę, żeby dodać nową."
- **`create_circle` / `create_own_circle` / `create_additional_circle`**: Group creation with no cap. `create_own_circle` is idempotent (onboarding).
- **`get_own_organization`**: Returns the Organization the person owns, or None. This is the plan discriminator.
- **`_stats`** (organization page): Public aggregate counts only. Nothing about past participation or impact.

### Data Flow

1. A capped write arrives as the logged-in principal.
2. `caller.party_id` is the person.
3. The person party is locked `FOR NO KEY UPDATE`.
4. The global limit is read from `app_settings`.
5. Owned rows are counted.
6. The write either goes ahead or returns 409 with a Polish message.

Target flow: step 4 becomes `resolve_plan(person_party_id)` → `PLAN_LIMITS[plan][feature]`, reached through an ACL in each consuming module.

Stats flow (new): owner → `GET /api/organizations/mine/stats` → owner check → aggregate queries over terms of the groups the owner leads, events the owner authored, the attendance tables and reservations → response with `private, no-store`.

---

## Dependencies

### Imports (What This Depends On)

- `app.settings` (featured limit via `groups/infrastructure/settings_acl.py`; scene limit via a raw Core table in `scenes/infrastructure/settings_acl.py`)
- `app.organizations.service` (Organization ownership, which will drive plan resolution)
- `app.media.lock_owner` / `groups.repository.lock_owner_party` (person lock)
- `groups/infrastructure/membership.py` (led-group definition)
- `app.db.mapped_transaction_conflicts` (409 on deadlock or serialization failure)

### Consumers (What Depends On This)

- **`groups/application/term_item_listings.py`**: featured cap
- **`scenes/service.py`**: scene cap and the `max_scenes` list field
- **`groups/application/circles.py` + `groups/router/circles.py`**: new group cap
- **`settings/service.py`/`schemas.py`/`router.py`**: admin settings that lose the fields
- **frontend `SettingsPage`, `SceneLibraryView`, `sceneUsage.ts`, `useMyScenes`, `FeaturedToggle`, `AppDataContext`**
- **`pages/application/organization_page.py` + `OrganizationOwnerPage.tsx`**: stats

**Consumer Count**: about 12 backend and 10 frontend files
**Impact Scope**: Medium-High. Several bounded contexts are involved (settings, groups, scenes, organizations, pages), all guarded by module-boundary tests and the authorization-matrix order.

---

## Test Coverage

### Test Files

- **`test_app_settings_api.py`**: key set, 403, range 400, round trip, stale 409, `maxUserScenes`, `lowerLimit_existingKept_createRefused409`
- **`test_item_featured.py`**: cap plurals, limit zero, lowered limit keeps marks, concurrent at cap, lock tests (sets the limit via AppSettings, so it needs rework)
- **`test_user_scenes_api.py`**: list query count constant with `max_scenes`, create at limit 409, limit zero, plurals, concurrent
- **`test_group_scenes.py`, `test_scene_templates_api.py`**: `UPDATE app_settings` in setup
- **`test_featured_items_migration.py`, `test_user_scene_migration.py` (`maxUserScenesCheck`), `test_scene_migrations.py`**: migration CHECK tests affected by 0122
- **`test_groups.py`** (`/mine` idempotent ~451), **`test_group_description.py`** (`CREATE_PATHS` lists all three routes), `test_group_location_defaults.py`, `test_group_join_code.py`, `test_group_access.py`, `test_circles_router.py`: group creation
- **`test_organizer_page.py`** (stats key set `{"group_count","item_count","meeting_count"}`, `FORBIDDEN_KEYS`), **`test_organizer_page_queries.py`** (constant statement counts)
- **`test_module_boundaries.py`** (`_SETTINGS_IMPORTERS` exact set; scenes must never import settings; pages/search/wants rules), **`test_authorization_matrix.py`** (row order)
- Frontend: `SettingsPage.test.tsx`, `FeaturedToggle.test.tsx`, `AppDataContextItemFeatured.test.tsx`, `ItemHeaderFeatured.test.tsx`, `SceneLibraryView.test.tsx`, `sceneUsage.test.ts`, `useMyScenes.test.tsx`, `UserScenesPage.test.tsx`, `organizerBlocks.test.tsx`, `LayoutRenderer.test.tsx`, `organizationLayoutFixtures.ts`, `PublicOrganizationPage.test.tsx`, `organizationPageViewState.test.ts`

### Coverage Assessment

- **Test count**: good coverage of the existing caps (concurrency, plurals, limit 0, lowering). Group creation is well covered functionally, but there is no cap test.
- **Gaps**:
  - No tests for plan resolution (person vs Organization owner).
  - No group-cap tests: concurrency, `/mine` idempotency at the cap, restore and transfer.
  - No owner-stats tests: owner-only 403/404, organizer exclusion, returning-attendee definition, constant statement count.
- **Limit 0**: the "limit 0 / disabled" tests may become obsolete if the plan limits are code constants.

---

## Coding Patterns

### Naming Conventions

- **Modules**: `app/<bc>/{models,schemas,service,router,repository}.py`, `application/`, `infrastructure/<other>_acl.py`
- **Functions**: snake_case verbs (`create_my_scene`, `set_item_featured`, `count_other_featured_preferences`)
- **Tests**: `tests/test_<feature>.py`, `test_<operation>_<scenario>_<expected>`
- **Frontend**: `features/<domain>/PascalCase.tsx`, hooks `useX.ts`, api `api/<resource>.ts`

### Architecture Patterns

- **Style**: Functional service layer over SQLAlchemy 2.0 async. Typed `BusinessConflictException` → 409 with Polish copy. Optimistic `updated_at` 409s.
- **Concurrency**: party rows are always locked `FOR NO KEY UPDATE`. Writes are wrapped in `mapped_transaction_conflicts`.
- **Boundaries**: ACL modules plus AST and import guard tests. `app/pages` is read-only, with constant statement budgets.
- **Frontend state**: TanStack Query hooks in `src/hooks/`. The server's 409 message is shown verbatim.

---

## Complexity Assessment

| Factor | Value | Level |
|--------|-------|-------|
| File Size | ~22 primary files; `term_item_listings.py` 1640, `repository.py` large | High |
| Dependencies | settings, organizations, groups, scenes, pages, media, inventory, events | High |
| Consumers | ~22 backend + frontend files | High |
| Test Coverage | Strong for existing caps, none for the new capabilities | Medium |

### Overall: Complex

Each piece is moderate on its own. The overall complexity comes from four parts touching five bounded contexts at once:
- changing the limit source for two existing caps
- a new group cap that needs a transaction refactor
- removing the settings fields with migration 0122
- an owner stats endpoint plus UI

All of this sits under strict boundary and matrix guard tests.

---

## Key Findings

### Strengths
- The existing caps already use the right pattern: person lock, count, 409 with a Polish message, and safe concurrency. Only the limit lookup changes.
- Ownership is consistently keyed by the person party, so plan resolution is a single lookup.
- `group_ids_for` gives a ready definition of "active led groups".
- The ACL pattern and the `groups/service.py` facade give clear ways into `app/pages` for the stats queries.

### Concerns
- `create_circle` commits on its own and takes no lock, so a group cap built on top of it would race. It must be refactored into one transaction with the person lock.
- There are several group entry points (`/mine`, `/mine/new`, `POST /api/groups`, `restore_group`, `assign_leadership`), and each needs an explicit cap decision.
- Reservations use user ids rather than party ids, and current ownership moves after hand-over, which complicates the "given/exchanged" stats.
- The pages statement-count pins and `FORBIDDEN_KEYS` constrain where the stats can go.
- The scenes module may not import `app.settings`, so a plan module placed inside settings would break the boundary.

### Opportunities
- Introduce a small `plans` capability (e.g. `app/plans/` or inside `organizations`) exposing `resolve_plan` and `plan_limits`, consumed by ACLs. It is Pro-ready by design.
- Expose the account's plan and limits to the frontend (e.g. on the account or "mine" responses) so the scene library and group creation can show "N z max" without hard-coding the numbers.
- Reuse `_counted_attendance` and the `_not_an_organizer` semantics for participant stats.

---

## Impact Assessment

- **Primary changes**:
  - **Plan resolver and limits (new)**: a new module.
  - **Featured cap**: `groups/infrastructure/settings_acl.py` → plan ACL; `term_item_listings.py::set_item_featured`.
  - **Scene cap**: `scenes/infrastructure/settings_acl.py` → plan ACL; `scenes/service.py` (`create_my_scene`, `list_my_scenes`).
  - **Group cap**: `groups/application/circles.py` (atomic create with lock and cap); `groups/router/circles.py`.
  - **Settings removal**: `settings/{models,schemas,service,router}.py`.
  - **Migration**: `alembic/versions/0122_*`.
  - **Owner stats (new)**: endpoint and ACL queries.
  - **Frontend**: `SettingsPage.tsx`, `settingsForm.ts`, `api/settings.ts`, `SceneLibraryView.tsx`, `sceneUsage.ts`, `OrganizationOwnerPage.tsx`, plus a new stats hook, API function and block.
- **Related changes**: `test_module_boundaries.py` importer sets, the authorization matrix (only if a new route falls outside row 49), `architecture.md` and INDEX (runbook for 0122), `AppDataContext` "+ Dodaj grupę" error display.
- **Test updates**:
  - Rewrite the limit setup in `test_item_featured.py`, `test_user_scenes_api.py`, `test_group_scenes.py`, `test_scene_templates_api.py`, the settings API tests and the migration CHECK tests.
  - Add new tests for plan resolution, the group cap and owner stats.
  - Update the frontend settings, scene and organization fixtures.

### Risk Level: Medium-High

The risk factors are:
- a destructive schema change to `app_settings`, which needs a downgrade path and a runbook
- a transaction refactor in group creation, which is on the onboarding path
- cross-context boundary guards
- concurrency-sensitive caps
- undefined stat semantics that could produce misleading numbers

Mitigations: grandfather existing data, keep the lock order already used by the current caps, and pin the stats definitions in the spec.

---

## Recommendations

**Modifying existing code (caps):**
1. Add a single plan resolver: `resolve_plan(db, person_party_id) -> Plan` (USER | ORGANIZATION_BASIC, enum ready for PRO). It returns ORGANIZATION_BASIC when `get_own_organization` is not None. Pair it with a constant `PLAN_LIMITS`. Reach it from `groups` and `scenes` only through `infrastructure/plans_acl.py`, and update the boundary tests' importer sets.
2. Featured and scenes: replace the settings read with `plan_limit(feature)`, called after the existing person lock. Keep the existing messages. Decide whether the "limit 0" branches go away.
3. Groups:
   - Refactor `create_circle` so the party, group, role and leadership are written in one transaction, under `lock_owner_party` (`FOR NO KEY UPDATE`) and wrapped in `mapped_transaction_conflicts`.
   - Count with `group_ids_for([person], organizer_only=True, include_deleted=False)`.
   - Cap `/mine/new` and the non-idempotent branch of `/mine`.
   - Decide and test `restore_group` (suggest: allow for admin) and `assign_leadership` (suggest: refuse at the new leader's cap, 409).
   - New Polish 409 copy with plural forms, e.g. "Masz już {n} grup — to limit Twojego planu."
4. Settings: migration 0122 drops `max_featured_items` and `max_user_scenes` with their CHECKs. Its downgrade restores them with the seeded defaults (3/20). Remove them from the schemas, service, admin UI and tests. Document this in a runbook (`pg_dump` first, backend before web).

**New capability (owner stats):**
5. Add `GET /api/organizations/mine/stats` (matrix row 49; 404 when the person owns no Organization), with `private, no-store`. Do the aggregation in grouped queries over:
   - TermAttendance of terms in groups the person leads
   - EventAttendance of events the person authored (`author_party_id`)
   - CONFIRMED/FULFILLED GIFT/SWAP reservations with `term_id`/`event_id` in those sets

   Count unique participants and returning participants (≥2 counted attendances), excluding organizers. Pin a constant statement count. If the queries live in `app/pages`, follow its ACL rules. Otherwise place them in `organizations`/`groups` through the `groups/service.py` facade.
6. Frontend: add a stats panel in `OrganizationOwnerPage.tsx` (owner mode only) via a new `useMyOrganizationStats` hook and an `api/organizations.ts` function, using typed fixtures. Show the plan's limits where they matter: SceneLibraryView "N z max", the group creation error, and optionally the account view.

**Testing strategy:**
- Backend:
  - plan resolution: person vs owner, and owner after the Organization is gone
  - each cap at the limit for both plans
  - concurrency at the cap for groups
  - `/mine` idempotency at the cap
  - grandfathered over-limit data kept
  - stats: key set, owner-only access, organizer exclusion, returning-attendee count, constant query count
  - migration 0122 downgrade then upgrade
- Frontend: settings form without the limit fields, scene library limit per plan, stats panel rendering.

---

## Next Steps

Invoke the gap-analyzer next. Before specification, settle these with the user:
1. Code constants or admin-editable plan limits.
2. Cap behaviour for `restore_group`, `assign_leadership` and `POST /api/groups`.
3. Exact definitions and time window for the stats ("oddane/wymienione", "powracający").
4. Whether grandfathering over-limit accounts is acceptable.
