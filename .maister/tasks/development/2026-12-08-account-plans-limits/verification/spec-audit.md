# Spec Audit: Account plans (Użytkownik / Organizacja Basic): limits and Organization statistics

## TL;DR
**Verdict: pass-with-concerns.** The spec can be built against the current codebase. Its decisions match the requirements and the Phase 1/2/5 clarifications, and every deviation is stated (the inline alert instead of a toast, the slug-based admin read, `max_scenes` kept). The module plan is free of cycles: verified on module-level imports.
Findings: **0 critical, 1 high, 3 medium, 7 low**.
- High: the group-cap transaction rolls back on the idempotent `/mine` branch, then returns an expired ORM object (async `MissingGreenlet`).
- Medium: the statement-count pins are miscounted; the concurrency test cannot use the savepoint-bound `set_plan_limits`; two frontend test files that render the changed views are missing from the update list.

## Key Decisions
- **No import cycle (verified).** I computed the transitive module-level imports of `app.organizations.service`. It reaches media, moderation, party and users, but never `app.groups`, `app.scenes`, `app.pages` or `app.settings`. The only path into groups is a function-level deferred import (`app/users/service.py:317`). So `groups/scenes/pages → plans_acl → app.plans → plans/infrastructure/organizations_acl → app.organizations` is acyclic at import time.
- **The matrix placement is correct.** No existing row matches `/api/plans/me`, `/api/admin/plans` or `/api/admin/organizations/{slug}/stats` before the catch-all:
  - row 69 is `^/api/points(/.*)?$`;
  - row 83 is `^/api/admin/settings(/meeting-avatar)?$`;
  - row 49 already covers `GET /api/organizations/mine/stats`.

  Rows 89–91 go right before the catch-all at `app/core/authorization_matrix.py:317`. That breaks only the tail assertion `patterns[row_69 + 5] == r"^.*$"` in `tests/test_authorization_matrix.py:357`, which the spec already lists.
- **The group-cap lock order is safe.** `FOR NO KEY UPDATE` on the person party, taken first, is the same mutex as featured (`repository.py:823-828`) and scenes. After the lock come reads, then inserts. Those inserts take only `FOR KEY SHARE` on the referenced rows: the person party through `group_roles`, and the location. No existing path takes these locks in the opposite order, and no deadlock cycle with the featured, scene or media paths was found.
- **Stats SQL matches the decided definitions.**
  - `returning_30 = recent AND meetings ≥ 2` is equivalent to the requirement's "met in the window and had an earlier meeting", because all meetings are in the past.
  - Swap legs both carry the context (`term_item_listings.py:1341`).
  - Ledger entries carry `reservation_id` per leg (`inventory/infrastructure/ledger.py:166,190`).
  - Terms have no soft delete, so "terms not deleted" needs no filter.
- **Severities.** HIGH = a certain runtime failure on a specified path. MEDIUM = a test or pin the implementer would write wrongly as specified. LOW = an ambiguity or a standards nicety.

## Open Questions / Risks
- **Deleted events.** Should a deleted past event drop out of the stats? `reservations.event_id` is `ON DELETE SET NULL`, so its hand-overs leave the item counts. Its attendances go with it as well, if they cascade. This mirrors the accepted "deleted groups drop out", but it is not stated for events.
- **Badge source.** On the owner stats panel, is the „Organizacja Basic” badge hard-coded (the owner is ORGANIZATION_BASIC by definition) or read from `useMyPlan`? The spec does not say.
- **Uncapped admin path.** The leaderless `POST /api/groups` (row 27, EDIT/`mcp:edit`) stays uncapped and is open to any logged-in user, not only admins. It is an accepted decision, but the spec calls it an "admin override", and the matrix does not restrict it to admins.

---

## Findings

### HIGH

**H1. Rolling back, then returning the existing group, fails in async SQLAlchemy**
- **Spec reference**: Technical Approach › Group cap › `create_own_circle` step 2: "`existing = get_own_circle(...)` … if present, rollback and return it (no cap)".
- **Evidence**:
  - `Session.rollback()` expires every loaded instance, whatever `expire_on_commit` is (`app/db.py:18` sets `expire_on_commit=False`, which affects only commit).
  - The router then reads the returned group: `_group_response` → `GroupResponse.model_validate(group)` and `group.default_location_id` (`app/groups/router/circles.py:66-77`, called at line 99).
  - On an `AsyncSession`, an expired attribute access triggers a lazy load, which raises `MissingGreenlet`.
  - The same happens in tests: `db_session` uses `join_transaction_mode="create_savepoint"` (`tests/conftest.py:132-140`), and a savepoint rollback also expires the instances.
- **Category**: Unimplementable as written.
- **Impact**: Every repeat call to `POST /api/groups/mine` by a caller who already leads a group returns 500. That is the onboarding path.
- **Fix**: On the idempotent branch, end the transaction with `await db.commit()`. Nothing was written, the lock is released, and `expire_on_commit=False` keeps the state. Alternatively, `await db.refresh(existing)` after the rollback. Pin it with the planned test "`/mine` returns the existing group at the cap", asserting the response body.

### MEDIUM

**M1. The statement-count pins are miscounted**
- **Spec reference**: "Statements … **7**" (`/api/plans/me`), "**5**" (owner stats), `limits_for` "3 statements total", and "+3 plan reads" for the featured and scene counts. Success Criteria repeats 5/4/7.
- **Evidence**:
  - `users/service.py:96-107` `get_profile_by_principal` runs **2** statements (User, then UserProfile), not 1.
  - `organizations/service.py:93-112` `get_own_organization` runs **1** statement for a person without an Organization, and 2 for an owner.
  - Real counts:
    - `/api/plans/me` for USER: 2 + 1 + 1 + 3 = 7 (right only by coincidence). For ORGANIZATION_BASIC: 2 + 2 + 1 + 3 = **8**.
    - Owner stats: 2 + 2 + 1 + 1 = **6**.
    - Admin stats: 4 (correct).
    - `limits_for`: USER 2, owner 3.
- **Category**: Incorrect assumption about existing code.
- **Fix**: Either use `users.service.find_party_id_by_principal` (1 statement, `users/service.py:110`) through `pages/infrastructure/users_acl.py`, or restate the pins per plan. Keep the tests' main assertion as "equal for 1 vs N rows". If absolute numbers stay, pin USER and owner separately.

**M2. The concurrency test cannot change limits through `set_plan_limits(db_session, …)`**
- **Spec reference**: Testing › new conftest helper `set_plan_limits(db_session, …)` "(UPDATE plus commit)"; `test_group_cap.py` "two concurrent creates at cap−1 → exactly one 201".
- **Evidence**:
  - `db_session` commits only a savepoint inside an outer transaction that is rolled back at teardown (`tests/conftest.py:132-147`).
  - The racing sessions open their own connections, as in the existing pattern at `tests/test_user_scenes_api.py:276-310` (`AsyncSession(engine)`). They never see that UPDATE.
  - The scene race test also reads `SELECT max_user_scenes FROM app_settings` (line 287), which 0122 drops.
- **Category**: Unimplementable as written (test).
- **Fix**:
  - The race tests rely on the seeded default (USER = 3: seed 2 groups through an engine session, race for the 3rd) and clean up the rows they commit.
  - Rewrite the scene race test to read `SELECT max_user_scenes FROM plans WHERE code = 'USER'`.
  - State that `set_plan_limits` is for single-session tests only.

**M3. Frontend tests that render the changed views are missing from the update list**
- **Spec reference**: Testing › Frontend › Updated lists `AccountView.test.tsx` and `PublicOrganizationPage.test.tsx`.
- **Evidence**:
  - `src/test/AppPage.test.tsx` renders `/groups` (lines 1270, 1683), so `GroupsView` will call `useMyPlan`. It mocks every `api/*` module with factories (lines 52-212), but not `api/plans`.
  - `src/test/AccountPointsView.test.tsx` renders `<AccountView` (and `AccountPlanSection`), and mocks only `api/points`.
  - Unmocked, both make real client calls in jsdom. Per `standards/testing/frontend-testing.md`, every test that renders a query-backed component mocks its api module.
- **Category**: Missing requirement (test plan).
- **Fix**: Add `vi.mock("../api/plans", …)` to `AppPage.test.tsx` and `AccountPointsView.test.tsx`. Add `getMyOrganizationStats`/`getAdminOrganizationStats` to the `api/organizations` mock factory in every test that renders the organization page (`PublicOrganizationPage.test.tsx`; check `AppPage.test.tsx` line 182).

### LOW

**L1. The featured path reads the plan earlier than needed.** The spec says to call `plans_acl.limits_for` "right after `lock_owner_party`". Today the limit is read only on the feature-new branch (`term_item_listings.py:379-388`). Reading it earlier adds 2–3 statements to the unfeature, re-feature and error paths for no reason.
- **Fix**: read it where `settings_acl.max_featured_items` is read now.

**L2. The PlansPage parser departs from `global/validation.md`.** The standard asks for "one shared parser returning `null`/number/`undefined` (`parseCapacity`)". `parsePlanLimit` returns a value or an error string, following the existing `settingsForm.ts`/`pointsConfigForm.ts` precedent.
- **Fix**: accept it, and note the precedent in the spec so review does not flag it.

**L3. The Plan model misses some standard items.** `backend/models.md` expects business-key `__eq__`/`__hash__` (here `code`) and a per-module `_enum_column` copy (each module has its own, e.g. `groups/models.py:46`). Neither is mentioned.
- **Fix**: add both to the model bullet.

**L4. Group-limit hint placement and nav icon are unspecified.**
- Only one of the header button or the empty-state CTA renders (`GroupsView.tsx`, `hasGroups`), but the spec does not say where `#group-limit-hint` sits in the empty state.
- The „Plans” nav entry has no icon named. Sidebar and MobileDrawer pass an `icon` prop to every entry (`Sidebar.tsx:63-70`).
- **Fix**: name the icon and the hint position.

**L5. Plurals with `pluralPl` can come out wrong.** `utils/plural.ts::pluralPl(n, one, few, many)` is built for nominative forms. The copy needs genitive forms („z 3 grup”, „do 2 wyróżnień”), so call it as `(grupy, grup, grup)`, never `(grupa, grupy, grup)`.
- **Fix**: state the exact argument triples, or keep the backend's `m == 1` rule.

**L6. Settings boundary test name and docstring.** After the change, `test_settingsModule_importingModule_exactlyMainAndGroupsAcl` (`tests/test_module_boundaries.py:268`) asserts `{"main.py"}`.
- **Fix**: rename the test and update the module docstring (lines 1-14) to mention `app.plans`.

**L7. The same-revision seed needs a stated reason.** `backend/migrations.md` prefers the seed in a separate revision. The 0113 precedent (seeded in the same revision, because `load_settings` uses `scalar_one()`) applies here too, since `limits_for` needs both rows.
- **Fix**: add that one-line justification to the migration section.

---

## Verified claims (no finding)
- Latest migration is `0121_multiple_swap_proposals.py`. `_NOW_UTC` is in `0113_app_settings.py:36`. 0119 adds `max_user_scenes` with `server_default 20` and `ck_app_settings_max_user_scenes_range` (`0119_user_scene_library.py:54,110-112`).
- The code references the spec cites exist at or near the stated lines:
  - `lock_owner_party` L823, `count_other_featured_preferences` L831, `_counted_attendance` L643;
  - `set_item_featured` L356, `create_my_scene` L433;
  - `get_own_organization` L93, `get_owner_party_id` L138;
  - `reservation_transitions.py:236` `occurred_at=now`.
- **Removed limits.** `app.settings` is imported only by `main.py` and `groups/infrastructure/settings_acl.py`, so `_SETTINGS_IMPORTERS = {"main.py"}` holds after deletion. `max_featured_items`/`max_user_scenes` appear only in the files the spec lists:
  - backend: settings, groups ACL, scenes ACL/service, 0113/0119;
  - backend tests: `test_app_settings_api`, `test_featured_items_migration`, `test_item_featured`, `test_user_scenes_api`, `test_user_scene_migration`;
  - frontend: `api/settings.ts`, `SettingsPage.tsx`, `SettingsPage.test.tsx`.

  `settingsForm.ts` is imported only by `SettingsPage.tsx`.
- **Existing pages ACLs.** `pages/infrastructure/organizations_acl.py` already exports `get_organization_by_slug`, `get_own_organization` and `get_owner_party_id`. `pages/infrastructure/scenes_acl.py` is already in `_SCENES_IMPORTERS`.
- **Group create entry points.** `create_own_circle`/`create_additional_circle` are called only from `groups/router/circles.py:98,114`. The frontend creates groups only through `/groups/mine/new` (`api/groups.ts:148`, `AppDataContext.tsx:399-432`), with the inline `role="alert"` in `GroupCreateView.tsx:25-27`.
- **Routing.** `create_party` and `get_or_create_active_group_role` only flush, so a single commit is feasible. No route conflict exists for `/api/organizations/mine/stats` (the organizations router has only `GET /api/organizations/mine`).
- **Frontend anchors.** `useAuth().permissions` exists (`AuthContext.tsx:27`). `OrganizationPageView` renders `PageFrame` → `LayoutRenderer` (lines 40-42), so `beforePage` fits. The nav order Points → Plans → Settings matches the mockup.
- **Guards.** The membership guard is unaffected, since `group_ids_for` is reused. The clock guard forbids only `datetime.now(`/`date.today(`, so `datetime.utcnow()` for the ledger window is allowed.
