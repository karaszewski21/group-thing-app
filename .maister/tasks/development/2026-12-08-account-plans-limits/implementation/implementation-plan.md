# Implementation Plan: Account plans (Użytkownik / Organizacja Basic), per-plan limits and Organization statistics

## TL;DR
10 task groups, 76 steps. Backend runs as a serial chain: migration 0122 → `app/plans` + admin API + matrix → limit source switch (featured, scenes, app settings) → atomic group cap → `app/pages` reads + stats SQL (groups 1→5).
Frontend groups 6–9 need only the spec's API contract, because their tests mock `api/*`. They form their own chain (admin plans → `useMyPlan` + „Twój plan” → group-limit notice and stats panel) with no edge to the backend groups.
Group 10 reviews test gaps, runs the full suites against the known baselines and writes `architecture.md` (incl. the 0122 runbook) and `INDEX.md`.

## Key Decisions
- **The settings trim lands with the limit-source switch (group 3), not with the migration (group 1).** `settings/service.py::max_featured_items` is what `groups/infrastructure/settings_acl.py` calls. Removing it and the model columns in the same group as the ACL rewrite keeps every intermediate group importable and mypy-clean. Between groups 1 and 3, code paths that read `app_settings` fail at query time, which is why each group runs only its own tests.
- **All four matrix rows (89–92) land in group 2.** `core/authorization_matrix.py` and `test_authorization_matrix.py` change in one place. Group 4 only adds the route dependency `require_any("ADMIN")` on `POST /api/groups`.
- **`groups/infrastructure/plans_acl.py` is created in group 3 and reused by group 4.** Group 4 therefore depends on group 3, which also serialises their shared edits to `groups/infrastructure/repository.py`.
- **`count_own_scenes` (scenes service) is added in group 3.** It sits beside the other scene-limit edits in `scenes/service.py`. Group 5 only wires it through `pages/infrastructure/scenes_acl.py`.
- **`api/plans.ts` and `hooks/myPlanKey.ts` are created whole in group 6.** The admin page needs them first, and groups 7–9 import them, so no later group edits them.
- **The boundary test grows with the code.** Group 2 adds the `app.plans` rules with the full allowlist (subset check, like `_SCENES_IMPORTERS`). Group 3 sets `_SETTINGS_IMPORTERS = {"main.py"}` and renames the test once the groups settings ACL is gone.
- **Test volume is above the generic 16–34.** The feature spans 5 backend and 4 frontend surfaces, so each group keeps to 2–8 focused tests. Many of them are required updates to existing files (fixtures, mocks, re-pinned statement counts) and not new coverage.
- **Mockup deviations kept from the spec:**
  - The group 409 is shown in `GroupCreateView`'s existing inline `role="alert"`, not the mockup's toast.
  - The scene library keeps reading `max_scenes` from `GET /api/scenes`.

## Open Questions / Risks
- **Intermediate breakage window (groups 1–3).** Migration 0122 drops the `app_settings` columns before the settings model, featured and scene paths stop reading them. Full suites are meaningful only after group 3, and they run in group 10.
- **Onboarding regression (group 4).** About 55 backend test files call `/api/groups/mine*`. Any single-session test where one user creates more than 3 groups must call `set_plan_limits`. Race tests must use engine sessions at the seeded default.
- **Shared-file contention.** `AppPage.test.tsx` is edited by groups 8 and 9, and `test_module_boundaries.py` by groups 2, 3 and 5. Both files are declared in every group that touches them, so the executor serialises those groups.
- **Working tree.** `AccountView.tsx`, `AccountProfileSection.tsx` and their tests are uncommitted user work. Group 7 builds on them and must never revert them. The static perk „Do 10 grup” in `AccountProfileSection` stays as it is (out of scope; drift flagged in the spec).
- **Known baselines.** 49 vitest failures in 11 files and 2 stale backend tests already fail; mypy 15, ruff 34, eslint 39. Groups compare against these numbers, not against zero.
- **No commits.** The user forbids commits without asking, so no group contains a commit, push or PR step.

## Overview
Total Steps: 76
Task Groups: 10
Expected Tests: ~55–62 focused new or updated tests in groups 1–9, plus at most 10 gap tests in group 10

**Secrets rule (applies to every group that runs Docker, testcontainers, compose or touches configuration):** never print secret values. Do not run `env`, `printenv`, `cat .env` or `docker inspect` (Env), check presence only, and never write secrets into reports, task files or commits.

## Implementation Steps

### Task Group 1: Database Layer: `plans` table (migration 0122) and `Plan` model
**Dependencies:** None
**Files to Modify:** `src/backend/alembic/versions/0122_account_plans.py`, `src/backend/app/plans/__init__.py`, `src/backend/app/plans/models.py`, `src/backend/tests/test_plans_migration.py`, `src/backend/tests/test_featured_items_migration.py`, `src/backend/tests/test_user_scene_migration.py`, `src/backend/tests/test_scene_migrations.py`
**Estimated Steps:** 7

Secrets rule: testcontainers and Docker are used here, so never print secret values (presence checks only).

- [x] 1.0 Complete the database layer
  - [x] 1.1 Write 4 focused tests in `tests/test_plans_migration.py`
    - `downgrade 0121` restores `app_settings.max_featured_items` (3) and `max_user_scenes` (20) with both `ck_app_settings_*_range` CHECKs and drops `plans`.
    - `upgrade head` reseeds `USER` 3/3/3 and `ORGANIZATION_BASIC` 10/5/10.
    - An out-of-range value for each limit column violates its `ck_plans_*_range` CHECK (one parametrized test).
    - A duplicate `code` violates `uq_plans_code`.
    - Every test restores `alembic upgrade head` and calls `engine.dispose()` in `finally` (backend-testing standard).
  - [x] 1.2 Write the upgrade of `0122_account_plans.py` (revises 0121)
    - `SET LOCAL lock_timeout = '5s'`.
    - Create `plans` with the columns from the spec: `id` UUID `gen_random_uuid()` (`pk_plans`), `code` VARCHAR(30), three INTEGER limits, and `created_at`/`updated_at`.
    - Add `uq_plans_code` and the CHECKs `ck_plans_max_active_groups_range` (0–100), `ck_plans_max_featured_items_range` (0–20) and `ck_plans_max_user_scenes_range` (0–100).
    - Seed both rows with 0113's `_NOW_UTC` expression. The seed sits in the same revision on purpose, as in 0113, and the docstring says why.
    - Drop the two `app_settings` CHECKs, then both columns.
  - [x] 1.3 Write the plain, lossy downgrade in reverse order
    - `lock_timeout` first.
    - Re-add `max_featured_items` with `server_default '3'`, then drop the default (as in 0113), and its CHECK.
    - Re-add `max_user_scenes` with `server_default '20'` and its CHECK (as in 0119).
    - Drop `plans`.
  - [x] 1.4 Create `app/plans/models.py::Plan(BaseEntity)`
    - `PlanCode` StrEnum with `USER` and `ORGANIZATION_BASIC`, mapped through the module's own `_enum_column(PlanCode, 30)` copy (as in `groups/models.py:46`).
    - The `UniqueConstraint` and CHECKs named exactly as in the migration.
    - Business-key `__eq__`/`__hash__` on `code`.
    - Module constants `PLAN_NAMES` and `PLAN_ORDER`.
  - [x] 1.5 Add `app/plans/__init__.py` with the module docstring: leaf module, its allowed imports, and that the plan is derived, never stored.
  - [x] 1.6 Adjust the CHECK-at-head assertions in `test_featured_items_migration.py`, `test_user_scene_migration.py` and `test_scene_migrations.py`. The columns no longer exist at head, so assert them at their own revisions or drop the head-only assertion.
  - [x] 1.7 Ensure the database-layer tests pass
    - Run only `tests/test_plans_migration.py` and the three adjusted migration test files.
    - Do NOT run the entire suite: until group 3 lands, the settings, featured and scene paths still read the dropped columns.

**Acceptance Criteria:**
- The 4 new tests and the 3 adjusted migration files pass.
- `alembic downgrade 0121` followed by `upgrade head` round-trips cleanly.
- Every constraint carries an explicit `pk_`, `uq_` or `ck_` name, and the downgrade runs in reverse dependency order.

### Task Group 2: Plans Module and Admin Plans API (incl. authorization matrix rows 89–92)
**Dependencies:** 1
**Files to Modify:** `src/backend/app/plans/service.py`, `src/backend/app/plans/schemas.py`, `src/backend/app/plans/router.py`, `src/backend/app/plans/infrastructure/__init__.py`, `src/backend/app/plans/infrastructure/organizations_acl.py`, `src/backend/app/main.py`, `src/backend/app/core/authorization_matrix.py`, `src/backend/tests/conftest.py`, `src/backend/tests/test_admin_plans_api.py`, `src/backend/tests/test_authorization_matrix.py`, `src/backend/tests/test_module_boundaries.py`
**Estimated Steps:** 9

Secrets rule: `main.py` wiring and the test containers touch configuration, so never print secret values.

- [x] 2.0 Complete the plans module and admin API
  - [x] 2.1 Write 8 focused tests
    - `test_admin_plans_api.py` (6 tests):
      - GET returns the exact key set, ordered USER then ORGANIZATION_BASIC;
      - a non-admin gets 403;
      - PUT round-trips both rows;
      - a stale `updated_at` gets 409 „Ustawienia zostały zmienione w międzyczasie. Odśwież stronę.”;
      - an out-of-range value gets 400 naming the label and the plan (e.g. „Wyróżnione rzeczy w planie Organizacja Basic musi być liczbą całkowitą od 0 do 20.”);
      - a missing plan, a duplicate plan or `"3"` (non-StrictInt) gets 400 (one parametrized test).
    - `test_authorization_matrix.py` (2 tests, updating the existing ones):
      - rows 89–91 sit after row 81, before the catch-all, and resolve as specified; the email tail test asserts rows 89–91 and then the catch-all;
      - row 92 precedes row 27 and resolves `POST /api/groups` to ADMIN, while `POST /api/groups/mine`, `/mine/new` and `/join-code/redeem` still resolve to EDIT/`mcp:edit`. Update any existing `POST /api/groups` → EDIT parametrized case.
  - [x] 2.2 Create `app/plans/infrastructure/organizations_acl.py`, a thin wrapper over `organizations.service.get_own_organization`. This is the only `app.organizations` import in `app.plans`.
  - [x] 2.3 Create `app/plans/schemas.py` with `PlanResponse`, `PlansResponse`, `PlanUpdate` and `PlansUpdateRequest`. Both request models use `extra="forbid"`, and the limits are `StrictInt`.
  - [x] 2.4 Create `app/plans/service.py` with the read helpers
    - `plan_code_for(db, person_party_id)`: 1 statement without an Organization, 2 for an owner.
    - `limits_for(db, person_party_id) -> PlanLimits`: a frozen dataclass `code, name, groups, featured, scenes`. It costs 2 statements for USER and 3 for an owner and takes no locks.
    - `load_plans(db)`, ordered by `PLAN_ORDER`.
    - `plans_response(plans)`, built in the service, never `model_validate` in the router.
  - [x] 2.5 Implement `update_plans(db, body)` and `PlansChangedException(BusinessConflictException)`
    - Validate before the transaction:
      - each `PlanCode` exactly once, else 400 „Podaj limity każdego planu dokładnie raz.”;
      - each range, else 400 with the label and plan copy.
    - Inside `mapped_transaction_conflicts`:
      1. `SELECT … FROM plans ORDER BY code FOR UPDATE`;
      2. compare every `updated_at`; any mismatch rolls back with 409;
      3. assign, commit once, refresh.
    - Docstring: lowering a limit keeps existing data.
  - [x] 2.6 Create `app/plans/router.py` (`/api/admin/plans`, GET and PUT, `Depends(require_any("ADMIN"))`) and mount it in `app/main.py`.
  - [x] 2.7 Add the authorization matrix rows in `core/authorization_matrix.py`
    - Rows 89 (`GET, PUT ^/api/admin/plans$` ADMIN), 90 (`GET ^/api/plans/me$` READ, no `mcp:*`) and 91 (`GET ^/api/admin/organizations/[^/]+/stats$` ADMIN) go after row 81 and before the catch-all.
    - Row 92 (`POST ^/api/groups$` ADMIN) goes right after the `POST …/restore` ADMIN row, with a comment naming the leaderless create.
    - Row 83's comment drops "featured-items limit".
  - [x] 2.8 Add test support
    - `tests/conftest.py` gets `set_plan_limits(db_session, plan, *, groups=None, featured=None, scenes=None)`: an UPDATE plus a commit on `db_session`, documented as single-session only.
    - `test_module_boundaries.py` gets the `app.plans` rules:
      - the importer allowlist `{main.py, groups|scenes|pages/infrastructure/plans_acl.py}` as a subset check;
      - code outside `infrastructure/` imports only `app.core`, `app.db` and `app.plans`; `plans/infrastructure` may also import `app.organizations`;
      - `app.plans` never imports `app.groups`, `app.scenes`, `app.pages` or `app.settings`.
  - [x] 2.9 Ensure the plans-module tests pass
    - Run only `test_admin_plans_api.py`, `test_authorization_matrix.py` and `test_module_boundaries.py -k plans`.

**Acceptance Criteria:**
- The 8 tests pass.
- `GET`/`PUT /api/admin/plans` behave as in spec Requirement 7.
- Matrix evaluation is first-match-wins, with row 92 placed before row 27.
- `app.plans` imports only what the boundary rules allow.

### Task Group 3: Plan Limit Source: Featured Items, Scenes, App Settings
**Dependencies:** 2
**Files to Modify:**
- Groups:
  - `src/backend/app/groups/infrastructure/settings_acl.py` (delete)
  - `src/backend/app/groups/infrastructure/plans_acl.py`
  - `src/backend/app/groups/application/term_item_listings.py`
  - `src/backend/app/groups/infrastructure/repository.py`
- Scenes:
  - `src/backend/app/scenes/infrastructure/settings_acl.py`
  - `src/backend/app/scenes/infrastructure/plans_acl.py`
  - `src/backend/app/scenes/service.py`
- Settings: `src/backend/app/settings/models.py`, `src/backend/app/settings/schemas.py`, `src/backend/app/settings/service.py`, `src/backend/app/settings/router.py`
- Tests: `src/backend/tests/test_item_featured.py`, `src/backend/tests/test_user_scenes_api.py`, `src/backend/tests/test_app_settings_api.py`, `src/backend/tests/test_admin_plans_api.py`, `src/backend/tests/test_module_boundaries.py`, `src/backend/tests/test_group_scenes.py`, `src/backend/tests/test_scene_templates_api.py`
**Estimated Steps:** 8

- [x] 3.0 Complete the limit-source switch
  - [x] 3.1 Write or update 6 focused tests
    - `test_item_featured.py`:
      - the single-session cap tests use `set_plan_limits`;
      - new: an Organization owner gets the Basic featured limit (5);
      - the absolute statement count is re-pinned. Reads are added only on the feature-new branch; unfeature, re-feature and the error paths keep their counts.
    - `test_user_scenes_api.py`:
      - the single-session cap uses `set_plan_limits`;
      - new: an owner gets 10;
      - `GET /api/scenes` `max_scenes` follows the plan;
      - the race test reads `SELECT max_user_scenes FROM plans WHERE code = 'USER'`;
      - statement counts are re-pinned (+2 for USER, +3 for an owner).
    - `test_app_settings_api.py`: the key set drops both limits, and the moved limit tests are deleted.
    - `test_admin_plans_api.py`: new: a lowered featured limit keeps the existing marks and refuses a new one.
  - [x] 3.2 Delete `groups/infrastructure/settings_acl.py` and create `groups/infrastructure/plans_acl.py`, which re-exports `limits_for` and `PlanLimits`.
  - [x] 3.3 Update `set_item_featured` in `term_item_listings.py`
    - Call `plans_acl.limits_for(db, profile.party_id).featured` exactly where the settings limit is read today: only on the feature-new branch, still under the owner lock.
    - Update the docstring lock order: owner Party → plan reads (no locks) → item → preference.
    - Order, messages, "0 = off" and PRIVATE counting stay unchanged.
  - [x] 3.4 Add `repository.count_featured_preferences(db, party_id)`. It uses the predicate of `count_other_featured_preferences` without the item exclusion, for group 5's usage read.
  - [x] 3.5 Switch the scenes limit source
    - `scenes/infrastructure/settings_acl.py` drops the `max_user_scenes` column ref and `read_max_user_scenes`.
    - New `scenes/infrastructure/plans_acl.py::max_user_scenes(db, party_id)`.
    - `create_my_scene` does lock → plan limit → count, and its docstring says "plan limit".
    - `list_my_scenes` takes `max_scenes` from the plan.
    - Add `count_own_scenes(db, party_id)`: own `scene_templates`, blocked ones included.
    - `scenes` still never imports `app.settings`.
  - [x] 3.6 Trim `app/settings`
    - Remove both columns and CHECKs from the model, schemas and service (incl. `max_featured_items(db)`), and touch the router only if it references them.
    - Update the docstrings: the limits moved to `app.plans`.
    - Adjust `test_group_scenes.py` and `test_scene_templates_api.py` only where they touch the removed keys.
  - [x] 3.7 Update the boundary test
    - `_SETTINGS_IMPORTERS = {"main.py"}`.
    - Rename the test to `test_settingsModule_importingModule_exactlyMain`.
    - Update the module docstring (lines 1–14) for the `app.plans` rules.
  - [x] 3.8 Ensure the limit-source tests pass
    - Run only the 7 test files listed in Files to Modify.
    - Also run `uv run --no-sync python -m mypy app/settings app/scenes app/groups/application/term_item_listings.py` and compare against the baseline.

**Acceptance Criteria:**
- The updated and new tests pass.
- Featured and scene caps read the caller's plan; their messages are unchanged.
- `app_settings` has no limit keys in the model, schema, API or tests.
- `_SETTINGS_IMPORTERS` is exactly `{"main.py"}`.

### Task Group 4: Group Cap and ADMIN-only Leaderless Create
**Dependencies:** 3
**Files to Modify:**
- Code:
  - `src/backend/app/groups/application/circles.py`
  - `src/backend/app/groups/infrastructure/repository.py`
  - `src/backend/app/groups/infrastructure/plans_acl.py`
  - `src/backend/app/groups/router/circles.py`
  - `src/backend/app/groups/service.py`
- Tests:
  - `src/backend/tests/test_group_cap.py`
  - `src/backend/tests/test_circles_router.py`
  - `src/backend/tests/test_groups_moderation.py`
  - `src/backend/tests/test_group_description.py`
  - `src/backend/tests/test_*.py` (existing tests where one user creates more than 3 groups; found by grep)
**Estimated Steps:** 8

- [x] 4.0 Complete the group cap
  - [x] 4.1 Write 8 focused tests
    - `test_group_cap.py` (7 tests):
      1. `/mine/new` at the USER cap gets 409 „Masz już 3 z 3 grup — to limit planu Użytkownik.”, and no new ORGANIZATION party or group is left behind.
      2. An Organization owner creates a 4th group.
      3. A limit of 0 gets 409 „Zakładanie grup jest wyłączone w planie Użytkownik.”, also on `/mine`'s creating branch.
      4. Deleting a group frees a slot.
      5. A repeat `/mine` at the cap returns the existing group with `id`, `name` and `organizer_slug` equal to the existing group's (the commit path, audit H1).
      6. `POST /api/groups` as ADMIN is uncapped, and admin restore is uncapped.
      7. Race test on `AsyncSession(engine)`, following `test_user_scenes_api.py:276-310`:
         - seed 2 led groups at the seeded USER default;
         - race two `/mine/new` creates: exactly one 201 and one 409;
         - delete every committed row leaves-first in `finally`.
    - `test_circles_router.py` (1 test): `POST /api/groups` as an EDIT user gets 403.
  - [x] 4.2 Add `repository.count_active_led_groups(db, party_id)`: `select count()` over `group_ids_for(party_id, organizer_only=True).subquery()`. Membership stays defined once, so `test_membership_definition_guard.py` must stay green. Export it via `groups/service.py`.
  - [x] 4.3 Refactor `circles.py`
    - Private `_add_circle(db, name, description)` flushes an ORGANIZATION party and the group, with no text check and no commit.
    - Public `create_circle` keeps text checks → `_add_circle` → commit → refresh.
    - Add `_require_group_slot(db, party_id)` and `group_limit_message(count, max, name)`. The copy uses „grupy” when `m == 1` and „grup” otherwise, plus the limit-0 text.
  - [x] 4.4 Rewrite `create_own_circle`
    1. Text checks run before any lock.
    2. Inside `mapped_transaction_conflicts`: `lock_owner_party`, then re-check `get_own_circle`.
    3. If a group exists: `await db.commit()` and return it. Never roll back (H1).
    4. Otherwise: `_require_group_slot` → `_add_circle` → ORGANIZATOR role → `Leadership` → one commit.
  - [x] 4.5 Rewrite `create_additional_circle`
    1. Payment, location and text checks run before the lock.
    2. Inside the transaction: lock → `_require_group_slot` → `_add_circle` → defaults → role → leadership → one commit → refresh.
    - Document the lock order: person Party `FOR NO KEY UPDATE` → reads → inserts.
  - [x] 4.6 In `router/circles.py`, the `POST /api/groups` dependency becomes `require_any("ADMIN")` (replacing `EditPrincipal`).
  - [x] 4.7 Update the callers in existing tests
    - `test_groups_moderation.py::test_listGroupsForModeration_circleWithNoLeadership_organizerFieldsAreNone` uses admin headers (`_grant_admin_and_relogin`).
    - `test_group_description.py` sends admin headers for `"/api/groups"`.
    - Grep `tests/` for POST `"/api/groups"` callers and for single-session tests creating more than 3 groups per user. Raise the limit in those with `set_plan_limits`.
  - [x] 4.8 Ensure the group-cap tests pass
    - Run `test_group_cap.py`, `test_circles_router.py`, `test_groups_moderation.py`, `test_group_description.py`, `test_membership_definition_guard.py` and every test file edited in 4.7.

**Acceptance Criteria:**
- The 8 tests pass.
- A refused create leaves no partial rows, and concurrent creates never exceed the cap.
- A repeat `/mine` returns a full body (no `MissingGreenlet`).
- `POST /api/groups` answers 403 to non-admins and 201 to ADMIN, uncapped.

### Task Group 5: Account and Organization Stats Reads (stats SQL + `app/pages`)
**Dependencies:** 4
**Files to Modify:**
- Groups and events:
  - `src/backend/app/groups/application/organizer_stats.py`
  - `src/backend/app/groups/service.py`
  - `src/backend/app/groups/infrastructure/events_acl.py`
  - `src/backend/app/groups/infrastructure/inventory_bridge.py`
- Inventory: `src/backend/app/inventory/application/hand_over_stats.py`, `src/backend/app/inventory/service.py`
- Pages:
  - `src/backend/app/pages/infrastructure/plans_acl.py`
  - `src/backend/app/pages/infrastructure/groups_acl.py`
  - `src/backend/app/pages/infrastructure/scenes_acl.py`
  - `src/backend/app/pages/infrastructure/users_acl.py`
  - `src/backend/app/pages/infrastructure/organizations_acl.py`
  - `src/backend/app/pages/application/account_reads.py`
  - `src/backend/app/pages/router/account.py`
  - `src/backend/app/pages/router/__init__.py`
  - `src/backend/app/pages/schemas.py`
- Tests: `src/backend/tests/test_my_plan_api.py`, `src/backend/tests/test_organization_stats.py`, `src/backend/tests/test_module_boundaries.py`
**Estimated Steps:** 9

- [x] 5.0 Complete the account and stats reads
  - [x] 5.1 Write 8 focused tests
    - `test_my_plan_api.py` (3 tests):
      - a person gets USER with `upgrade`; after `POST /api/organizations/mine` the caller gets ORGANIZATION_BASIC 10/5/10 with `upgrade: null`;
      - usage excludes deleted groups and includes PRIVATE featured items and blocked scenes; anonymous gets 401; the response is `Cache-Control: private, no-store`;
      - statement counts are equal for 1 vs 4 groups and pinned at USER 6 / ORGANIZATION_BASIC 7.
    - `test_organization_stats.py` (5 tests):
      1. 404 without an Organization; the exact key set; `private, no-store`.
      2. Attendees: deduplicated across terms and events; the owner, withdrawn rows, future meetings, other leaders' groups and deleted groups are excluded; a row withdrawn after close is counted; `child_count` is ignored.
      3. Returning, all-time and 30-day rules.
      4. Items: GIFT vs SWAP split (a swap counts 2); POINTS and non-FULFILLED are excluded; the 30-day window uses `occurred_at`.
      5. Admin route: 200, 403 for a non-admin, 404 for an unknown slug. Statement counts are constant for 1 vs 3 meetings and pinned at owner 5 / admin 4.
  - [x] 5.2 Add `events_acl.past_authored_event_attendances_select(owner, now)` with authored past events and active attendances, built with `join_from`.
  - [x] 5.3 Add `count_fulfilled_hand_overs(db, *, term_ids, event_ids, since)` in `app/inventory` (exported by `inventory/service.py`) and wrap it in `inventory_bridge`
    - Selects FULFILLED GIFT/SWAP reservations of those terms or events.
    - Returns `gift_all`, `swap_all` and the two `FILTER (WHERE EXISTS …)` counts over `inventory_entries` → `inventory_transactions.occurred_at >= since`.
  - [x] 5.4 Write `groups/application/organizer_stats.py::organizer_stats(db, owner_party_id) -> OrganizerStats`
    - The 30-day window uses `clock.local_now()` (Warsaw) for meeting dates and naive UTC for `occurred_at`.
    - Statement 1 is the `UNION ALL` attendee aggregate, with `has_past_meetings` as scalar subqueries; it uses the counted-attendance rule tied to `terms.attendance_closed_at` and `party_id <> owner`.
    - Statement 2 is the item counts.
    - Export it via `groups/service.py`.
  - [x] 5.5 Add the pages ACLs
    - `plans_acl.py` re-exports `limits_for`, `load_plans`, `PlanCode` and `PLAN_NAMES`.
    - `groups_acl.py` adds `count_active_led_groups`, `count_featured_preferences` and `organizer_stats`.
    - `scenes_acl.py` adds `count_own_scenes`.
    - `users_acl.py` adds `find_party_id_by_principal`; `None` → 404 `EntityNotFoundException("UserProfile", …)`.
    - `organizations_acl.py` adds `get_own_organization`, `get_organization_by_slug` and `get_owner_party_id` as needed.
  - [x] 5.6 Write the schemas and the composing reads
    - Schemas in `pages/schemas.py`: `PlanQuotaResponse`, `PlanUpgradeResponse`, `MyPlanResponse`, `StatPairResponse`, `OrganizationOwnerStatsResponse`.
    - `pages/application/account_reads.py`: `my_plan`, `my_organization_stats`, `organization_stats_for_admin`. The last returns an all-zero payload with `has_past_meetings: false` when the Organization has no owner.
  - [x] 5.7 Write `pages/router/account.py`
    - Routes:
      - `GET /api/plans/me` (READ);
      - `GET /api/organizations/mine/stats` (row 49);
      - `GET /api/admin/organizations/{slug}/stats` (ADMIN).
    - Each sets `set_personalised_cache_headers` after the service call.
    - Include it from `pages/router/__init__.py` (docstring updated) and check that the `main.py` mount covers it.
  - [x] 5.8 Check that the `pages` boundary rules in `test_module_boundaries.py` still pass with the new ACL files: new code imports only through ACLs, and `pages/infrastructure/plans_acl.py` is in the plans allowlist. Also run `test_domain_clock_guard.py`.
  - [x] 5.9 Ensure the reads tests pass
    - Run only `test_my_plan_api.py`, `test_organization_stats.py`, `test_module_boundaries.py`, `test_domain_clock_guard.py` and `test_membership_definition_guard.py`.

**Acceptance Criteria:**
- The 8 tests pass.
- Payloads match the spec bodies exactly.
- Statement counts are constant in rows (6/7, 5, 4).
- All three reads are `private, no-store`.
- No non-owner or non-admin can obtain another Organization's numbers.

### Task Group 6: Frontend Admin Plans Page and Settings Trim
**Dependencies:** None
**Files to Modify:**
- API, hooks and route:
  - `src/frontend/src/api/plans.ts`
  - `src/frontend/src/api/settings.ts`
  - `src/frontend/src/hooks/myPlanKey.ts`
  - `src/frontend/src/hooks/useAdminPlans.ts`
  - `src/frontend/src/app/admin/(shell)/plans/page.tsx`
- Admin feature:
  - `src/frontend/src/features/admin/PlansPage.tsx`
  - `src/frontend/src/features/admin/plansForm.ts`
  - `src/frontend/src/features/admin/settingsForm.ts` (delete)
  - `src/frontend/src/features/admin/SettingsPage.tsx`
- Layout: `src/frontend/src/components/layout/Sidebar.tsx`, `src/frontend/src/components/layout/MobileDrawer.tsx`
- Tests:
  - `src/frontend/src/test/PlansPage.test.tsx`
  - `src/frontend/src/test/SettingsPage.test.tsx`
  - `src/frontend/src/test/Sidebar.test.tsx`
  - `src/frontend/src/test/MobileDrawer.test.tsx`
  - `src/frontend/src/test/settingsForm.test.ts` (delete if present)

**Visual References:**
- mockup: analysis/design-context/mockups/admin-plans-page.html
  - element: screen:admin-plans
  - locator: lines 228–243. Nav row at 229, H1 and intro at 230–231, the table at 233–239, the 409 alert at 240, „Zapisz” with its hint at 241, footer note at 243.
  - acceptance:
    - H1 „Plany kont” and the intro verbatim;
    - a table with columns Limit | Użytkownik | Organizacja Basic;
    - row labels in this order: „Aktywne grupy”, „Wyróżnione rzeczy”, „Własne sceny”, each with a muted range line 0–100 / 0–20 / 0–100;
    - six `type="text" inputMode="numeric" pattern="[0-9]*"` inputs;
    - an invalid field shows inline „Najwyżej {max}.” with `role="alert"`, `aria-invalid` and `aria-describedby`;
    - the 409 alert shows the server text verbatim;
    - „Zapisz” is `aria-disabled="true"` with the hint „Popraw błędy, aby zapisać.” while any field is invalid, and natively `disabled` only while saving;
    - the footer note is verbatim;
    - the nav entry „Plans” sits between „Points” and „Settings” in both Sidebar and MobileDrawer, ADMIN only.
**Estimated Steps:** 8

- [x] 6.0 Complete the admin plans UI
  - [x] 6.1 Write 7 focused tests
    - `PlansPage.test.tsx` (4 tests):
      - 6 inputs are rendered with the row labels and ranges;
      - entering 25 for featured shows „Najwyżej 20.” with `aria-invalid`, and Save is `aria-disabled` with the hint;
      - the exact PUT body carries both rows with their `updated_at`;
      - a 409 message is shown verbatim.
    - `SettingsPage.test.tsx` (1 test): the limit fields are gone and the PUT body has no limit keys.
    - `Sidebar.test.tsx` and `MobileDrawer.test.tsx` (1 test each): „Plans” is shown for ADMIN only, between Points and Settings.
    - Use typed fixtures with no casts, mock `../api/plans` with a factory, render with `createQueryWrapper()`, and import from `vitest` explicitly.
  - [x] 6.2 Create `api/plans.ts`
    - Types: `PlanCode`, `PlanQuota`, `PlanUpgrade`, `MyPlanResponse`, `AdminPlan`, `AdminPlansResponse`, `AdminPlanUpdate`, `AdminPlansUpdateRequest`, with exactly the server keys.
    - Functions: `getMyPlan()`, `getAdminPlans()`, `updateAdminPlans(request)`.
  - [x] 6.3 Create the hooks
    - `hooks/myPlanKey.ts` with `MY_PLAN_KEY = "my-plan"`, a leaf module.
    - `hooks/useAdminPlans.ts`:
      - key `["admin-plans"]`, app-shaped return;
      - `update` awaits invalidation of the `admin-plans` and `my-plan` prefixes;
      - errors pass through `extractProblemMessage` verbatim.
  - [x] 6.4 Create `features/admin/plansForm.ts`
    - `parsePlanLimit(raw, max)` returns a value or „Wpisz liczbę całkowitą.” / „Najwyżej {max}.”.
    - `PLAN_LIMIT_MAX = {groups: 100, featured: 20, scenes: 100}`.
    - A comment notes the documented departure from `validation.md`, citing the `settingsForm.ts`/`pointsConfigForm.ts` precedent.
  - [x] 6.5 Create `features/admin/PlansPage.tsx`, modelled on `SettingsPage` with the raw strings in state, and the thin route `app/admin/(shell)/plans/page.tsx`.
  - [x] 6.6 Add the „Plans” entry (ADMIN only) between Points and Settings in Sidebar and MobileDrawer. Import `ClipboardList as PlansIcon` from `lucide-react` next to the existing icon imports.
  - [x] 6.7 Trim the settings UI
    - `SettingsPage.tsx` loses „Limit wyróżnionych rzeczy” and „Limit scen na użytkownika” with their state.
    - Delete `settingsForm.ts` and any test for it.
    - `api/settings.ts` types lose both keys.
  - [x] 6.8 Ensure the admin-UI tests pass
    - `npx vitest run` on the 4 test files, plus `npm run typecheck`.
    - `npx eslint` on the changed files; no findings over the baseline.

**Acceptance Criteria:**
- The 7 tests pass.
- `/admin/plans` matches every `acceptance` item of screen:admin-plans.
- `api/plans.ts` carries exactly the server keys.
- Typecheck is clean, and eslint has no findings over the baseline.

### Task Group 7: Frontend Account „Twój plan” Section
**Dependencies:** 6
**Files to Modify:**
- Hooks: `src/frontend/src/hooks/useMyPlan.ts`, `src/frontend/src/hooks/useCreateMyOrganization.ts`
- Account feature:
  - `src/frontend/src/features/account/planUsage.ts`
  - `src/frontend/src/features/account/AccountPlanSection.tsx`
  - `src/frontend/src/features/account/AccountView.tsx`
- Tests:
  - `src/frontend/src/test/planUsage.test.ts`
  - `src/frontend/src/test/AccountPlanSection.test.tsx`
  - `src/frontend/src/test/AccountView.test.tsx`
  - `src/frontend/src/test/AccountPointsView.test.tsx`

**Visual References:**
- mockup: analysis/design-context/mockups/account-twoj-plan.html
  - element: screen:account-my-plan
  - locator: lines 231–241. Section label at 231, card heading with the „Darmowy” badge at 233, the three usage rows at 234–238, upgrade sentence at 239, „Załóż organizację” ghost link at 240.
  - acceptance:
    - a „Twój plan” `SECTION_LABEL` section with `aria-labelledby`, placed after `AccountProfileSection` and before the account `ListCard`;
    - an H3 with the plan name and a „Darmowy” badge;
    - rows in this order: „Grupy”, „Wyróżnione rzeczy”, „Własne sceny”, each „{usage} z {limit}” with an `aria-hidden` bar;
    - at or over the limit, a text badge „limit” and a full orange bar;
    - limit 0 shows the muted „wyłączone” and no bar;
    - USER only: „Załóż organizację, aby mieć do {g} grup, {f} wyróżnień i {s} scen.” (genitives by the `m == 1` rule, 0 parts skipped) plus a ghost link „Załóż organizację” → `/organization`;
    - the section is hidden while loading or on error, and the page never breaks.
**Estimated Steps:** 7

- [x] 7.0 Complete the „Twój plan” section
  - [x] 7.1 Write 6 focused tests
    - `planUsage.test.ts` (2 `it.each` tables):
      - `planRow`: under, at and over the limit, and limit 0;
      - `upgradeSentence`: genitives incl. exactly 1 („1 grupy”, „1 wyróżnienia”, „1 sceny”), zero parts skipped, all-zero → null.
    - `AccountPlanSection.test.tsx` (3 tests):
      - USER with the CTA link → `/organization`, the at-limit badge text and „wyłączone”;
      - ORGANIZATION_BASIC without the CTA;
      - hidden while loading and on error.
    - `AccountView.test.tsx` and `AccountPointsView.test.tsx`: add a `vi.mock("../api/plans", …)` factory with `getMyPlan` resolved. Keep every existing uncommitted test edit.
  - [x] 7.2 Create `hooks/useMyPlan.ts`
    - Key `[MY_PLAN_KEY, token]`, `enabled: token !== null`.
    - App-shaped return with a stable module-level empty fallback.
  - [x] 7.3 Create `features/account/planUsage.ts`, pure, with `planRow(label, usage, limit) → {text, atLimit, disabled, percent}` and `upgradeSentence(limits)`. Genitives follow the backend's `m == 1` rule; do not use `pluralPl`.
  - [x] 7.4 Create `features/account/AccountPlanSection.tsx`, styled with the `AccountProfileSection` card classes, `SECTION_LABEL` and `Link` from the routing facade.
  - [x] 7.5 Render `<AccountPlanSection />` in `AccountView.tsx` after `<AccountProfileSection />`. Build on the uncommitted working-tree version and never revert it.
  - [x] 7.6 After founding an Organization, `useCreateMyOrganization` awaits invalidation of `[MY_PLAN_KEY]`.
  - [x] 7.7 Ensure the account-plan tests pass
    - `npx vitest run` on the 4 test files plus `npm run typecheck`.
    - Pre-existing failures in `AccountView`/`AccountPointsView` are compared against the baseline, not demanded to be zero.

**Acceptance Criteria:**
- The 6 tests pass.
- Konto renders „Twój plan” matching every `acceptance` item of screen:account-my-plan.
- Founding an Organization refreshes the plan.

### Task Group 8: Frontend Group-Limit Notice on „Moje grupy”
**Dependencies:** 7
**Files to Modify:**
- Code:
  - `src/frontend/src/features/groups/groupLimit.ts`
  - `src/frontend/src/features/groups/GroupsView.tsx`
  - `src/frontend/src/features/panel/AppDataContext.tsx`
- Tests:
  - `src/frontend/src/test/groupLimit.test.ts`
  - `src/frontend/src/test/GroupsViewLimit.test.tsx`
  - `src/frontend/src/test/AppPage.test.tsx`

**Visual References:**
- mockup: analysis/design-context/mockups/group-limit-notice.html
  - element: component:group-limit-notice
  - locator: lines 229–234. Title at 229, group list at 230, the disabled „＋ Dodaj grupę” button with the hint at 231–232. The toast at 233–234 is intentionally replaced (see the deviation below).
  - acceptance:
    - at the limit, the header „+ Dodaj grupę” (with groups) or the empty-state „+ Załóż grupę” is a `<button type="button" aria-disabled="true" aria-describedby="group-limit-hint">`, disabled-styled, with a guarded no-op click;
    - the hint `id="group-limit-hint"` reads, by plan:
      - USER: „Masz już {n} z {m} grup — to limit planu Użytkownik. Usuń grupę albo [załóż organizację].”, the bracketed part a link to `/organization`;
      - ORGANIZATION_BASIC: „… Usuń grupę, aby dodać nową.”;
      - limit 0: „Zakładanie grup jest wyłączone w planie {name}.”;
    - with groups, the hint is a full-width paragraph under the title row, above the grid; in the empty state it sits directly under the disabled button;
    - under the limit, while loading and on error, the normal Links render;
    - deviation from the mockup: a 409 still raised shows verbatim in `GroupCreateView`'s existing inline `role="alert"`, not as a toast.
**Estimated Steps:** 6

- [x] 8.0 Complete the group-limit notice
  - [x] 8.1 Write 5 focused tests
    - `groupLimit.test.ts` (1 `it.each`): copy parity with the backend strings („z 1 grupy”, „z 3 grup”, „z 22 grup”, limit 0, ORGANIZATION_BASIC tail).
    - `GroupsViewLimit.test.tsx` (3 tests):
      - aria-disabled + describedby hint in the header position with the `/organization` link (USER);
      - the empty-state position;
      - the normal link renders under the limit and while loading.
    - `AppPage.test.tsx`: add a `vi.mock("../api/plans", …)` factory with a USER plan under the limit in `beforeEach`.
  - [x] 8.2 Create `features/groups/groupLimit.ts` with `groupLimitMessage(count, max, planName)` plus the limit-0 and tail variants, mirroring the backend copy.
  - [x] 8.3 Update `GroupsView.tsx`
    - Read `useMyPlan()`; at `usage.groups >= limits.groups`, render the aria-disabled button and the hint in the spec positions, following the `DisabledNewScene` pattern from `SceneLibraryView`.
    - Await invalidation of `[MY_PLAN_KEY]` after a group delete.
  - [x] 8.4 In `AppDataContext.handleAddGroup`, await invalidation of `[MY_PLAN_KEY]` after success.
  - [x] 8.5 Confirm that `GroupCreateView`'s existing alert shows the server's 409 `extractProblemMessage` text verbatim. Make no code change unless it does not.
  - [x] 8.6 Ensure the group-limit tests pass
    - `npx vitest run` on the 3 test files plus `npm run typecheck`.

**Acceptance Criteria:**
- The 5 tests pass.
- „Moje grupy” matches every `acceptance` item of component:group-limit-notice, incl. the documented 409 deviation.
- The plan usage refreshes after a group is added or deleted.

### Task Group 9: Frontend Organization Stats Panel (owner + admin)
**Dependencies:** 7
**Files to Modify:**
- API and hooks: `src/frontend/src/api/organizations.ts`, `src/frontend/src/hooks/useOrganizationStats.ts`
- Organization page:
  - `src/frontend/src/features/organization-public/OrganizationStatsPanel.tsx`
  - `src/frontend/src/features/organization-public/OrganizationPageView.tsx`
  - `src/frontend/src/features/organization-public/OrganizationOwnerPage.tsx`
  - `src/frontend/src/features/organization-public/PublicOrganizationPage.tsx`
- Tests:
  - `src/frontend/src/test/OrganizationStatsPanel.test.tsx`
  - `src/frontend/src/test/PublicOrganizationPage.test.tsx`
  - `src/frontend/src/test/AppPage.test.tsx`
  - every other `src/frontend/src/test/*.test.tsx` that mocks `../api/organizations` with a factory: `AddTermViewAttendancePoints`, `AppDataContextItemFeatured`, `AppDataContextItemMode`, `AppDataContextNeededItems`, `GroupFormDescription`, `GroupTermsPage`, `OrganizationFoundPage`, `OrganizationGroupsPage`, `OwnerItemsPage`, `OwnerMeetingsPage`, `PartyProfilePage`, `PaymentForms`, `useOrganizationHooks`, `useOrganizationLayout`, `usePublicOrganization`

**Visual References:**
- mockup: analysis/design-context/mockups/org-owner-stats.html
  - element: screen:org-owner-stats
  - locator: lines 229–245. Owner line with the plan badge at 230, „Statystyki” label at 231, stats card with the lock line, table and footnote at 232–243, empty state at 244–245. Line 246–247 is the existing page (out of scope).
  - acceptance:
    - the owner variant renders before the page blocks, inside the theme;
    - it shows „Twoja strona organizacji · {plan name}”, the badge read from `useMyPlan().data.name` and omitted while loading or on error (the line still renders);
    - the „Statystyki” label;
    - „🔒 Widoczne tylko dla Ciebie”;
    - a real `<table>` with an empty corner header, right-aligned „Od początku” and „Ostatnie 30 dni”, and rows „Uczestnicy”, „Powracający”, „Rzeczy oddane”, „Rzeczy wymienione”;
    - the footnote verbatim;
    - empty state (`has_past_meetings` false): „Statystyki pojawią się po Twoim pierwszym spotkaniu.” + button-styled link „Dodaj spotkanie” → `viewPath("add/term")`;
    - admin variant: no badge line, the lock line „🔒 Widoczne dla właściciela i administratorów”, and the empty state without the CTA;
    - on error, a muted „Nie udało się wczytać statystyk.” and the page never breaks.
**Estimated Steps:** 8

- [x] 9.0 Complete the stats panel
  - [x] 9.1 Write 6 focused tests
    - `OrganizationStatsPanel.test.tsx` (3 tests):
      - table headers, row labels and the footnote;
      - the empty state links to `/add/term`;
      - admin variant text, no badge and no CTA.
    - `PublicOrganizationPage.test.tsx` (3 tests):
      - an admin viewer sees the panel;
      - a plain visitor does not;
      - the owner sees the plan-name badge from `getMyPlan`.
      - Extend its `api/organizations` factory with `getMyOrganizationStats` and `getAdminOrganizationStats`, and add a `vi.mock("../api/plans", …)` factory.
  - [x] 9.2 Add `StatPair`, `OrganizationOwnerStats`, `getMyOrganizationStats()` and `getAdminOrganizationStats(slug)` to `api/organizations.ts`.
  - [x] 9.3 Create `hooks/useOrganizationStats.ts`
    - `useMyOrganizationStats(enabled)` with key `["organization-stats", "mine", token]`.
    - `useAdminOrganizationStats(slug, enabled)` with key `["organization-stats", "admin", slug, token]`.
    - Both have app-shaped returns.
  - [x] 9.4 Create `features/organization-public/OrganizationStatsPanel.tsx` with `{audience: "owner" | "admin", stats, loading, error, planName?}`. It renders the table, empty state, variants and error line.
  - [x] 9.5 `OrganizationPageView` gains an optional `beforePage?: ReactNode`, rendered inside `PageFrame` before `LayoutRenderer`.
  - [x] 9.6 Wire the panel into both pages
    - `OrganizationOwnerPage` passes the owner panel, fed by `useMyOrganizationStats` and `useMyPlan`.
    - The visitor branch of `PublicOrganizationPage` passes the admin panel only when `useAuth().permissions.includes("ADMIN")`, fed by `useAdminOrganizationStats(slug, isAdmin)`.
    - Anonymous visitors and SSR render as today; no server read changes.
  - [x] 9.7 Add `getMyOrganizationStats` and `getAdminOrganizationStats` to every other `vi.mock("../api/organizations", …)` factory, incl. `AppPage.test.tsx` line ~182 (verify with `grep -l 'vi.mock("../api/organizations"' src/test`).
  - [x] 9.8 Ensure the stats-panel tests pass
    - `npx vitest run` on `OrganizationStatsPanel.test.tsx`, `PublicOrganizationPage.test.tsx`, `AppPage.test.tsx` and the factory-updated files, plus `npm run typecheck`.

**Acceptance Criteria:**
- The 6 tests pass, and no factory-updated file regresses past its baseline.
- The owner and admin panels match every `acceptance` item of screen:org-owner-stats.
- Anonymous and SSR rendering are unchanged.

### Task Group 10: Test Review, Gap Analysis and Architecture Documentation
**Dependencies:** 1, 2, 3, 4, 5, 6, 7, 8, 9
**Files to Modify:** `src/backend/tests/test_*.py` (gap tests appended to this feature's files only), `src/frontend/src/test/*.test.ts(x)` (gap tests appended to this feature's files only), `.maister/docs/project/architecture.md`, `.maister/docs/INDEX.md`
**Estimated Steps:** 6

Secrets rule: the runbook and the suite runs touch infrastructure and containers, so never print secret values. Variable checks are presence-only, and no secret goes into the docs.

- [x] 10.0 Review, fill critical gaps and document
  - [x] 10.1 Review the ~55–62 tests from groups 1–9 against spec Requirements 1–12 and the Success Criteria.
  - [x] 10.2 Analyse the gaps for this feature only. Likely candidates:
    - the `/mine` creating-branch 409 under limit 0;
    - an admin plans save refreshing `useMyPlan`;
    - the stats 30-day boundary on the Warsaw date;
    - `upgradeSentence` with mixed zero limits.
  - [x] 10.3 Write at most 10 additional strategic tests in the existing feature test files.
  - [x] 10.4 Run the full suites and compare them against the baselines (49 vitest failures in 11 files, 2 stale backend tests, mypy 15, ruff 34, eslint 39); only new failures are regressions.
    - Backend: `uv run --no-sync python -m pytest`, `… mypy` and `… ruff check`, from `src/backend`.
    - Frontend: `npx vitest run`, `npm run typecheck` and `npx eslint .`, from `src/frontend`.
  - [x] 10.5 Update `architecture.md`
    - A new paragraph „Account plans and Organization statistics”:
      - the `plans` table, the resolution rule, consumers and boundaries;
      - the group-cap lock order;
      - the three reads, the stats definitions and matrix rows 89–92 (leaderless create ADMIN-only);
      - the accepted risk that deleted groups and deleted past events drop out of the stats;
      - the `app_settings` text without limits.
    - The 0122 runbook:
      1. `pg_dump` first.
      2. Deploy the backend, then web right after it.
      3. No image-only rollback past 0122.
      4. Rollback: stop the backend, run `docker compose run --rm --no-deps backend alembic downgrade 0121` from the new image, then deploy the old images.
      5. The downgrade is unguarded and lossy.
      6. Verify with the `SELECT … FROM plans` query.
  - [x] 10.6 Update `INDEX.md`
    - The Architecture summary gains the plans/stats sentence and the 0122 runbook.
    - The App settings text drops `max_featured_items`/`max_user_scenes`.
    - Mention matrix rows 89–92.

**Acceptance Criteria:**
- All feature tests pass.
- No more than 10 gap tests are added.
- The full suites show no new failures over the baselines.
- `architecture.md` carries the plans/stats paragraph and the 0122 runbook, and `INDEX.md` matches it.

## Execution Order

1. Group 1: Database Layer (7 steps)
2. Group 2: Plans Module and Admin Plans API (9 steps, depends on 1)
3. Group 3: Plan Limit Source (8 steps, depends on 2)
4. Group 4: Group Cap and ADMIN-only Leaderless Create (8 steps, depends on 3)
5. Group 5: Account and Organization Stats Reads (9 steps, depends on 4)
6. Group 6: Frontend Admin Plans Page and Settings Trim (8 steps, no dependencies)
7. Group 7: Frontend „Twój plan” Section (7 steps, depends on 6)
8. Group 8: Frontend Group-Limit Notice (6 steps, depends on 7)
9. Group 9: Frontend Organization Stats Panel (8 steps, depends on 7)
10. Group 10: Test Review, Gap Analysis and Architecture Documentation (6 steps, depends on 1–9)

## Standards Compliance

Follow the standards in `.maister/docs/standards/`:
- `global/`: error-handling (typed 409s, `mapped_transaction_conflicts`), validation (numeric text inputs, inline alerts), minimal-implementation (no Pro row, no stored plan, no new indexes), commenting and coding-style.
- `backend/`:
  - models (`BaseEntity`, string-backed enum, business key, ACL-only cross-context access);
  - migrations (reverse-order downgrade, `lock_timeout`, named constraints, round-trip test, runbook);
  - queries (`FOR NO KEY UPDATE` on parties, `join_from`, constant statement counts, membership defined once);
  - security (`require_any`, matrix order, `private, no-store`);
  - api (responses built in the service layer);
  - time (`clock.local_now()` in the guarded paths).
- `frontend/`:
  - components (thin route, `features/`, pure `*.ts` helpers, routing facade);
  - accessibility (`aria-disabled` + `aria-describedby` + guard, real `<table>`, text badges);
  - data-fetching (hooks over `api/*`, token-in-key, leaf key module, awaited invalidation, verbatim problem messages).
- `testing/`: backend-testing (real PostgreSQL, `count_queries`, exact key sets, downgrade tests restoring head) and frontend-testing (explicit `vitest` imports, factory mocks, typed fixtures, `createQueryWrapper()`).

## Notes

- **Test-driven**: each group starts with its 2–8 tests.
- **Run incrementally**: only the group's own tests after each group; group 10 runs the full suites.
- **Mark progress**: check off the steps as they complete.
- **Reuse first**: `set_item_featured` / `create_my_scene` cap shape, `lock_owner_party`, `group_ids_for`, `settings/service.py::update_settings`, `SettingsPage` and `DisabledNewScene`.
- **Commands**:
  - Backend: `uv run --no-sync python -m pytest|mypy|ruff` from `src/backend` (Docker required).
  - Frontend: `npm run typecheck`, `npx vitest run <files>` and `npx eslint` from `src/frontend`.
- **No git commit steps**, per the user's standing rule. Never revert the uncommitted `AccountView.tsx`, `AccountProfileSection.tsx`, `EditableText.tsx` or their tests.
