# Work Log

## 2026-12-01T18:18:50Z - Implementation Started

**Total Steps**: 127
**Task Groups**: 1 Dev-DB transition, 2 Backend phase-2 removal, 3 Migration 0119 + models, 4 Read side + system scope, 5 User API, 6 Images + delete-detach, 7 Assignability, 8 Admin user-scenes + limit, 9 Frontend phase-2 removal, 10 Frontend API/hooks/routing, 11 /scenes page, 12 Editor host page, 13 Picker, 14 Admin page + settings field, 15 Plugin + SDK + nginx, 16 Docs + standards, 17 Test review
**Baseline**: backend 2 stale failures (test_owner_items_page nearest_privateCircle…, test_migration0053), mypy 15, ruff 34, vitest 49 in 11 files, tsc 0, eslint 39, plugin all green (pre-task HEAD 14bdc5a).
**User confirmations**: Group 1 (pg_dump + alembic downgrade 0118 of the local dev DB) confirmed at the Phase 7 gate.

## Standards Reading Log

### Loaded Per Group
(Entries added as groups execute)

### Group 1: Dev-DB Transition
**From Implementation Plan**: backend/migrations.md (downgrade, outbox staging)
**Discovered**: CLAUDE.md secrets rule

## 2026-12-01T18:20:53Z - Group 1 Complete (wave 1)
**Steps**: 1.1–1.7. Detection before: alembic 0120, groups.custom_layout present; pg_dump → pre-0119-library.dump (6.0 MB, git-ignored, pg_restore -l OK); alembic downgrade 0118 (0120→0119→0118); 6 staged storage.objects_delete rows PROCESSED by the running backend container, then `docker compose stop backend`; detection after: 0118, custom_layout absent.
**Notes**: do NOT start the backend container / npm run server until Group 2 removes old 0119/0120 (they run alembic upgrade head). Two stray listeners on :8080 (PIDs 10280, 7576) left alone. Compose DB service is `postgres`.

## 2026-12-01T18:20:53Z - Wave 1 resolved (G1)

### Group 9: Frontend Phase-2 Removal
**From Implementation Plan**: frontend/components.md, data-fetching.md, accessibility.md, testing/frontend-testing.md
**From INDEX.md**: global/minimal-implementation.md

## 2026-12-01T18:26:56Z - Group 9 Complete (wave 2)
**Steps**: 9.1–9.8 (tests written after restores, noted)
**Tests**: 407 pass / 13 fail (AppPage 12, TermPage 1 — baseline) over 14 files; typecheck 0; eslint 0 errors
**Files**: deleted SceneEditorModal, SceneCustomizeControls, CustomSceneSummary, customScene.ts, sceneCopy.ts, useOrganizerScene, organizerSceneKey + their tests + PhotoModerationCard.test; restored phase-1 api/media.ts, SceneView, ScenePicker (title kept „Scena spotkań”), GroupEditView, GroupFormFields, TermEditForm, termDraft, AppDataContext, SettingsPage, PhotoModerationCard, PhotosTab and test files; api/scenes.ts + fixtures gained is_user_scene; invalidateSceneQueries prefixes incl. ORGANIZATION_LAYOUT_KEY (no callers yet)
**Notes**: PluginMessageHandler.test.ts still uses path "/customize" (lines 99/109) → fix in Group 10/15; Group 10 adds MY_SCENES_KEY to invalidateSceneQueries.

### Group 2: Backend Phase-2 Removal
**From Implementation Plan**: backend/migrations.md, queries.md, security.md, testing/backend-testing.md
**From INDEX.md**: global/minimal-implementation.md

## 2026-12-01T18:28:17Z - Group 2 Complete (wave 2)
**Steps**: 2.1–2.10
**Tests**: 274 passed across scene/group/term/search/organizer-page/media/matrix/boundary/migration suites (budget numbers unchanged); sanity runs 106 + 32 passed; mypy 15; ruff `check .` 64 (= `check app tests` 34 baseline scope difference)
**Files**: deleted groups scene.py (application/router), groups/scenes media_acl.py, migrations 0119/0120, 7 phase-2 test files; restored phase-1 scenes/groups/media/moderation/users/organizations/search/pages/main/matrix files; kept lock_owner FOR NO KEY UPDATE (+ alias), botocore timeouts; lock_owner test moved to test_media_organization.py
**Notes**: matrix ends at row 84; check_assignable(db, template_id, current_id) phase-1; stale docstrings in test_storage_client.py / test_media_gates.py for Group 16/17.

## 2026-12-01T18:28:17Z - Wave 2 resolved (G2, G9)

### Group 3: Migration 0119 and Models
**From Implementation Plan**: backend/migrations.md, models.md, testing/backend-testing.md
**From INDEX.md**: global/minimal-implementation.md

## 2026-12-01T18:33:59Z - Group 3 Complete (wave 3)
**Steps**: 3.1–3.7
**Tests**: 63 passed (test_user_scene_migration new, scene/media migrations, app settings, group scenes, templates API, module boundaries); mypy 15; ruff clean
**Files**: alembic 0119_user_scene_library.py (new), scenes/models.py (owner_party_id, blocked_at, ck_scene_templates_blocked_user_scene, ix_scene_templates_owner_party_id), groups/models.py (FKs SET NULL, partial ix_groups/terms_scene_template_id), settings/models.py (max_user_scenes 0–100 default 20, ck_app_settings_max_user_scenes_range), tests/test_user_scene_migration.py (new); outside list: tests/test_scene_migrations.py head-schema assertion
**Notes**: downgrade guard runs before the autocommit index drops and again under LOCK TABLE (refusal keeps indexes valid); concurrent index build drops INVALID leftovers first; alembic check unavailable (no target_metadata, W12) → compare_metadata clean except pre-existing ix_terms_circle_group_id.

### Group 10: Frontend Scene API, Hooks and Routing Plumbing
**From Implementation Plan**: frontend/data-fetching.md, components.md, testing/frontend-testing.md, backend-testing.md
**From INDEX.md**: backend/api.md (Page<T> reuse)

## 2026-12-01T18:34:23Z - Group 10 Complete (wave 3, PARTIAL → accepted as transitional)
**Steps**: 10.1–10.9
**Tests**: 72/73 frontend (reservedSlugs route-tree parity fails until Group 11 adds app/(public)/(panel)/scenes/page.tsx); backend test_organizations 49 pass; eslint clean
**Typecheck**: 2 errors from required max_user_scenes in SettingsPage.tsx/SettingsPage.test.tsx (Group 14 files) — re-check after Group 14
**Files**: api/scenes.ts, api/settings.ts, hooks myScenesKey/useMyScenes/useMyScene/useAdminUserScenes, invalidateSceneQueries (+MY_SCENES_KEY), sceneUsage.ts, routing/paths.ts (View scenes, SCENE_NEW_PATH, scenePath, PROTECTED_PREFIXES), reservedSlugs.ts + backend organizations/slugs.py, appHelpers ACCOUNT_SUBVIEWS, AccountView „Moje sceny”, usePluginMessageHandler onRouteChange, PluginMessageHandler upload rule ^/api/scenes/{uuid}/(background|avatar)$, tests
**Notes**: routeManifest PANEL (/scenes, /scenes/new, /scenes/[id]) and ADMIN (/admin/user-scenes) entries left to Groups 11/12/14.

### Group 15: Plugin Own-Scene Mode, SDK Context and nginx
**From Implementation Plan**: plugins/CLAUDE.md, frontend/components.md, accessibility.md, testing/frontend-testing.md
**From INDEX.md**: global/minimal-implementation.md, commenting.md, backend/security.md (nginx 429)

## 2026-12-01T18:36:43Z - Group 15 Complete (wave 3)
**Steps**: 15.1–15.10
**Tests**: plugin vitest 27/27, tsc -b 0, vite build OK; build:sdk OK; nginx -t OK; frontend typecheck 2 errors = Group 10/14 transitional (SettingsPage max_user_scenes)
**Files**: OwnSceneNewPage (new), TemplateEditPage mode admin|own, domain.ts (OwnScene, ownSceneAutosave, createOwnScene), main.tsx /mine/new + /mine/:id, Stage reverted to phase 1, SceneEditor/AvatarSection/BackgroundSection simplified, styles.css, vite.config.ts, manifest scene.editor path /mine; deleted CustomizePage + tests + ownerScene; SDK target/id reverted (plugins/sdk.ts, plugin-sdk types/context) + pluginSdkContext.test deleted; nginx scene_uploads → ^/api/scenes/[^/]+/(background|avatar)$ burst 6, no 120 s; nginx.Dockerfile copies only sceneLayout.ts
**Outside list**: plugins/scenes/src/test/useSceneAutosave.test.ts (own adapter test), TemplateListPage.tsx (MESSAGES rename)
**Notes for Group 12**: frame <point>/new and <point>/<id>; /mine/new posts once, saveState saving→idle, 409 cap → idle with alert (host must not show „Zapisano”); no done(). Group 16: plugins/CLAUDE.md rewrite.

## 2026-12-01T18:36:43Z - Wave 3 resolved (G3, G10, G15)

### Group 11: Scene Library Page /scenes
**From Implementation Plan**: frontend/components.md, data-fetching.md, accessibility.md, responsive.md, testing/frontend-testing.md
**From INDEX.md**: frontend/css.md

## 2026-12-01T18:41:45Z - Group 11 Complete (wave 4)
**Steps**: 11.1–11.6
**Tests**: 24 passed (SceneLibraryView 8 new, routeManifest, panelPages, reservedSlugs now green); ssrSafety pass; eslint clean; typecheck only the 2 known SettingsPage errors
**Files**: features/scenes/SceneLibraryView.tsx (new), app/(public)/(panel)/scenes/{page,loading,error,not-found}.tsx (new), test SceneLibraryView (new), routeManifest.test.ts PANEL /scenes, panelPages.ts
**Notes**: AppPage Konto menu test needs "/scenes" in expected links — forwarded to Group 13 (owns AppPage.test.tsx this wave); warn box uses accent tokens (no warn token).

### Group 4: Scene Read Side and System Scope
**From Implementation Plan**: backend/queries.md, api.md, models.md, testing/backend-testing.md
**Discovered**: compile-with-linting SAWarning test pattern (test_points_valuation.py)

## 2026-12-01T18:43:29Z - Group 4 Complete (wave 4)
**Steps**: 4.1–4.7
**Tests**: 38 + 72 passed (rendering new, templates API, uploads, group scenes, settings, budget suites search/org page/term scenes, module boundaries, migrations); budgets unchanged; mypy 15; ruff clean
**Files**: scenes/queries.py (_unblocked alias subquery in effective_template_id, scene_is_user_scene column, system-only lock_published), scenes/schemas.py (is_user_scene), scenes/service.py (SYSTEM scope, scoped _load/_lock/_set_media, scoped 404, system-only lists), tests (rendering new, templates API, group scenes key count 11, settings user-scene-as-default 400)
**Notes**: router.py unchanged; published_or_current now only used by check_assignable (Group 7); _user_scene test helper in test_scene_templates_api.py for Group 8.

### Group 13: Scene Picker with Moje sceny and Systemowe
**From Implementation Plan**: frontend/accessibility.md, components.md, data-fetching.md, testing/frontend-testing.md
**From INDEX.md**: global/minimal-implementation.md, commenting.md

## 2026-12-01T18:47:29Z - Group 13 Complete (wave 4)
**Steps**: 13.1–13.7
**Tests**: 74 passed (ScenePicker, GroupFormScene, TermEditFormScene, GroupFormDescription, TermEditForm, AddTermViewAttendancePoints, FirstTermStepperOrganizer, PaymentForms); AppPage 108 pass / 12 fail (= baseline count; Konto links test fixed with /scenes); eslint 0 errors; typecheck only 2 known SettingsPage errors
**Files**: ScenePicker.tsx (two radiogroups, Moje sceny, link outside, blocked/foreign/unavailable), AppDataContext.tsx (first-term stepper closes keeping draft on /scenes/new trip and reopens on return), tests rewritten/updated (getMyScenes mocks)
**Notes**: radiogroup names now „{title} Moje sceny” / „{title} Systemowe”; foreign tag uses accent tokens (no warn token); candidate standard: panel modal holding a draft closes (keeping draft) when a link inside leaves the page.

## 2026-12-01T18:47:29Z - Wave 4 resolved (G4, G11, G13)

### Group 12: Scene Editor Host Page
**From Implementation Plan**: frontend/components.md, accessibility.md, data-fetching.md, testing/frontend-testing.md, plugins/CLAUDE.md
**From INDEX.md**: global/minimal-implementation.md, commenting.md

## 2026-12-01T18:54:35Z - Group 12 Complete (wave 5)
**Steps**: 12.1–12.8
**Tests**: 38 passed (view state 17, SceneEditorPage 9, routeManifest 10, panelPages 2); AppPage 111 pass / 12 baseline fail (new layout rows 3/3); ssrSafety 26; eslint clean; typecheck only the 2 known SettingsPage errors
**Files**: features/scenes/SceneEditorPage.tsx + sceneEditorViewState.ts (new), app/(public)/(panel)/scenes/new and [id] page.tsx (new), AppPage.tsx full-height exception, tests
**Notes**: extra view kind "error" for a failing direct load; guard discard label „Wyjdź mimo to”; iframe never remounts on id adoption (tested); live check for Next replaceState not remounting the segment → E2E.

### Group 5: User Scene API — List, Create, Read, Update
**From Implementation Plan**: backend/security.md, api.md, queries.md, global/error-handling.md, validation.md, testing/backend-testing.md
**From INDEX.md**: backend/models.md
**Discovered**: tests/test_module_boundaries.py ACL import rules

## 2026-12-01T18:58:06Z - Group 5 Complete (wave 5)
**Steps**: 5.1–5.9
**Tests**: 246 passed (user scenes API new 15 cases incl. two-session limit race with finally cleanup, matrix rows 85–87, text guard, boundaries, templates API, migrations, uploads, rendering, settings); mypy 15; ruff clean
**Files**: scenes router (user_router /api/scenes), service (list/get/create/update_my_scene, limit_message, SceneBlockedException), schemas (SceneUsage, MySceneResponse, MySceneListResponse, UpdateSceneRequest), infrastructure users_acl/moderation_acl/party_acl/groups_acl (new) + settings_acl.read_max_user_scenes, moderation/text_guard.py (SCENE_NAME, SCENE_ORGANIZER_ROLE), authorization_matrix rows 85–87, main.py, tests
**Notes**: response shape matches frontend api/scenes.ts and plugin OwnScene; blocked check on PUT explicit (delete must accept blocked); Group 6 adds blocked check in _set_media/clear_avatar for party scope and delete + referencing-row locks; Group 8 adds owner-name lookup to users_acl.

## 2026-12-01T18:58:06Z - Wave 5 resolved (G5, G12)

### Group 14: Admin User-Scenes Page and Settings Limit Field
**From Implementation Plan**: global/validation.md, frontend/components.md, accessibility.md, data-fetching.md, testing/frontend-testing.md

## 2026-12-01T19:02:53Z - Group 14 Complete (wave 6)
**Steps**: 14.1–14.7
**Tests**: 40 passed (UserScenesPage new 5, SettingsPage, Sidebar, MobileDrawer, routeManifest); typecheck 0 (transitional errors resolved); eslint clean
**Files**: features/admin/UserScenesPage.tsx (new), app/admin/(shell)/user-scenes/page.tsx (new), Sidebar/MobileDrawer „User scenes”, settingsForm.ts parseMaxUserScenes, SettingsPage.tsx (limit field, avatar block inside form, default-scene help text), tests
**Notes**: Actions column header „Actions” (AdminTable keys); Group 8 must match counts {all, active, blocked}, owner_name, usage, created_at.

### Group 6: User Scene Images and Delete with Detach
**From Implementation Plan**: backend/api.md, queries.md, global/error-handling.md, migrations.md, testing/backend-testing.md
**From INDEX.md**: module boundaries

## 2026-12-01T19:06:35Z - Group 6 Complete (wave 6)
**Steps**: 6.1–6.6
**Tests**: 62 + 181 passed (uploads 5 new, delete 3 new, user API, templates uploads/API, migrations, boundaries, group scenes, rendering, settings, matrix); mypy 15; ruff clean
**Files**: scenes/infrastructure/groups_acl.py (lock_referencing_groups/terms), scenes/service.py (set_my_background/avatar, clear_my_avatar with blocked-before-shortcut, delete_my_scene lock order groups→terms→template FOR UPDATE→outbox→delete; shared _set_media/_clear_avatar by scope), scenes/router.py (4 routes), tests (new)
**Notes for Group 7**: delete-vs-save race test belongs to Group 7: wrap update_group/update_term/create_term in mapped_transaction_conflicts; save locks own row before template FOR SHARE; check_assignable must treat a vanished template as 400; cleanup committed rows in finally.

## 2026-12-01T19:06:35Z - Wave 6 resolved (G6, G14)

### Group 8: Admin User-Scenes API and Settings Limit
**From Implementation Plan**: backend/api.md, security.md, queries.md, global/validation.md, error-handling.md, testing/backend-testing.md
**From INDEX.md**: module boundaries, backend/time.md

## 2026-12-01T19:12:09Z - Group 8 Complete (wave 7)
**Steps**: 8.1–8.7 (tests written but not run red first — noted)
**Tests**: 29 + 207 passed; mypy 15; ruff clean
**Files**: scenes users_acl.display_names, schemas (AdminUserSceneResponse, UserSceneCounts, AdminUserScenePage, SetSceneBlockedRequest), service (USER scope, list_user_scenes 3 statements, set_user_scene_blocked idempotent), router admin_user_router, main.py, settings schemas/service (max_user_scenes StrictInt 0–100), tests
**Notes**: response shape matches frontend exactly; blocked fall-through covered by test_user_scene_rendering.py (confirm in Group 17).

### Group 7: Owner-Aware Assignability
**From Implementation Plan**: global/error-handling.md, backend/queries.md, testing/backend-testing.md
**From INDEX.md**: backend/security.md, module boundaries

## 2026-12-01T19:13:34Z - Group 7 Complete (wave 7)
**Steps**: 7.1–7.7 (tests written alongside, not run red first — noted)
**Tests**: 16 + 118 passed (assignability new 5, group scenes, delete incl. two-session delete-vs-save race → 204 + 400, never 500; term/circle/public/budget/boundary/membership suites); mypy 15; ruff clean on touched files
**Files**: scenes/queries.py (assignable replaces published_or_current), groups/infrastructure/scenes_acl.py (check_assignable with caller, NOT_ASSIGNABLE_MESSAGE „Wybierz scenę systemową albo jedną ze swoich scen.”), groups/application/circles.py + terms.py (mapped_transaction_conflicts around update_group/create_term/update_term), tests
**Notes**: stale comment app/groups/schemas.py:193 („must be published (or already the current one)”) → fix in Group 17.

## 2026-12-01T19:13:34Z - Wave 7 resolved (G7, G8)

### Group 16: Documentation and Standards
## 2026-12-01T19:21:23Z - Group 16 Complete (wave 8)
**Steps**: 16.1–16.7
**Checks**: Check A (phase-2 identifiers in docs) — one intentional hit: architecture.md:1140 dev-DB detection query on custom_layout (required by AC3.1; exempt); old-standards identifiers grep clean. Check B (0119 runbook items) all present.
**Files**: architecture.md (library subsection + 0119 runbook, phase-2 removed), INDEX.md, CHANGELOG.md, plugins/CLAUDE.md (scene.editor full-page /mine), docs/feature-sceny-grupy.md (§10–12 phase 3), standards models.md (second-editor section dropped per AC25.3), queries.md, components.md, data-fetching.md, error-handling.md
**Notes**: left for Group 17: stale docstrings in test_storage_client.py/test_media_gates.py, comment app/groups/schemas.py:193.

## 2026-12-01T19:21:23Z - Wave 8 resolved (G16)

### Group 17: Test Review & Gap Analysis
## 2026-12-01T19:49:48Z - Group 17 Complete (wave 9)
**Gap tests**: test_user_scene_rendering::test_blockedTermScene_searchTermTile_showsGroupSceneAvatar; test_user_scene_blocking::test_adminUnblock_restoresRenderingAndOwnerEditing; ssrSafety rows for /scenes, /scenes/new, /scenes/:id
**Follow-ups**: stale docstrings (test_storage_client, test_media_gates) and app/groups/schemas.py:193 comment reworded; blocked fall-through coverage confirmed; groups 7/8 assertions reasoned to fail without the code; AppPage 12 failures = HEAD names; AC24.8 grep clean in src/ and plugins/scenes/src (docs exempt: runbook detection query)

## 2026-12-01T19:49:48Z - Wave 9 resolved (G17)

## 2026-12-01T19:49:48Z - Implementation Complete
**Total Steps**: 127 completed
**Test Suite**: passed against baseline — no new failures
| Runner | Result | Baseline |
|---|---|---|
| Backend pytest (27 min) | 2257 pass / 2 fail | same 2 stale names |
| mypy app | 15 | 15 |
| ruff check app tests / . | 34 / 64 | 34 / 64 |
| Frontend vitest | 2524 tests, 49 fail in 11 files | same files and counts |
| tsc | 0 | 0 |
| eslint | 39 (10/29) | 39 |
| Plugin vitest / tsc -b / vite build | 27/27 / 0 / built | green |
**Local env**: dev DB at 0118 (pre-0119-library.dump kept); backend container stopped (its image still holds old phase-2 migrations — rebuild before starting); stale phase-2 .pyc caches removed.
**Candidate standards**: panel modal holding a draft closes keeping the draft when a link inside leaves the page; second-circle fixtures use /api/groups/mine/new; scope-parameterised service helpers (SYSTEM vs owner) for shared admin/user paths.

## 2026-12-01T20:48:03Z - Verification cycle 1 fixes + pause
**Fixes**: CR-W1 (indexes moved to new 0120_user_scene_indexes, 0119 transactional), CR-W2 (checks before row lock), CR-W3/I7 (rollback before slow I/O, blocked before classifier), runbook 0119–0120 (step 0, off-peak, INVALID check, recovery SQL), CO-W1 dayjs, OwnSceneNewPage idle, comments, stale .pyc; re-review N1 (409 on concurrent scene-path save) + N3 (0120 INVALID-index test).
**Tests**: targeted 352 + 73 + 52 pass; mypy 15; frontend 42, plugin 27/27, tsc 0.
**Pending on resume**: full backend suite after fixes (was ~48% when paused — rerun), rewrite verification/implementation-verification.md with Fix & Re-Verification History, Phase 12 E2E (start backend from current code → DB 0119→0120; re-register scenes manifest scene.editor /mine; dev host :8080/:5173/:3005; never the old backend image), Phase 13 user docs, Phase 14 finalization (commit only on ask).

## 2026-12-02T09:49:54Z - Phase 12 E2E + follow-up fixes
**E2E**: GO, 14/14 scenarios (2 with cosmetic issues); single draft on /scenes/new with a stable iframe confirmed; visual fidelity 5 ✓ / 2 ⚠ / 0 ✗. Full suites before E2E (2026-12-02): backend 2264 pass / 2 baseline stale, vitest 49 baseline in 11 files.
**Fixes (user: fix D1–D3)**: D1 — the create tile/button in "Moje sceny" gets aria-label „Utwórz nową scenę” (distinct from draft name „Nowa scena”), tests updated; D2 — plugin AvatarSection hint now „Bez tła i awatara kafelki pokazują awatar systemowy.” (SceneAvatar falls back to the admin meeting avatar, then the initial).
**D3 not changed**: ScenePicker derives both the click guard and aria-disabled from the same isDisabled; ScenePicker.test.tsx:221-227 asserts aria-disabled="true" on the blocked option after the selection changes — E2E observation not reproducible from code.
**Deferred**: D4 (iframe scroll after create at narrow width), D5 (pre-existing /admin/settings styling).
**Tests**: SceneLibraryView + ScenePicker 20/20, plugin 27/27, tsc 0, eslint clean on touched files, plugin tsc -b 0.
