# Work Log

## 2026-11-30T14:19:30Z - Implementation Started

**Total Steps**: 96
**Task Groups**: 1 Database & layout_mode removal; 2 Scenes API; 3 Settings; 4 Groups & terms; 5 Pages & search; 6 Frontend foundations; 7 Term page & group card; 8 Pickers & forms; 9 Search tiles; 10 Admin settings UI; 11 Plugin host; 12 Scenes plugin app; 13 Hosting & docs; 14 Test review
**Execution**: parallel waves (TaskCreate unavailable — state + plan checkboxes are the tracker). No commits (user rule).

## Standards Reading Log

### Loaded Per Group
(Per-group standards are recorded in each "Group N Complete" entry below.)

## 2026-11-30T14:28:03Z - Group 11 Complete (wave 1)

**Steps**: 11.1 through 11.7 completed
**Standards Applied**:
- From plan: frontend/components.md, accessibility.md, data-fetching.md, testing/frontend-testing.md, global/minimal-implementation.md, backend/plugin-auth.md
- From INDEX.md: global/commenting.md
- Discovered: none
**Tests**: 56 passed (plugins, plugin-sdk, MobileDrawer, Sidebar); typecheck clean; build:sdk OK
**Files Modified**: PluginMessageHandler.ts, PluginHost.tsx, PluginFrame.tsx, PluginPageRoute.tsx, plugin-sdk/this-plugin.ts, plugin-sdk/types.ts, plugins/sdk.ts, components/layout/PluginMenuItems.tsx (new), Sidebar.tsx, MobileDrawer.tsx, tests (plugins, plugin-sdk, Sidebar, MobileDrawer new)
**Notes**: Visual item open — resolveIcon("drama") falls back to Plug because lucide icons are forwardRef objects; one-line fix in components/shared/Icons.tsx deferred to Group 12 (manifest icon owner). UnsavedChangesDialog body text is appearance-editor specific; optional body prop deferred to Group 12.

## Baseline (Group 1)

Taken 2026-11-30 before any production change. The frontend ran first, from 15:20 local time. Git status showed no edits by Group 11 in `src/frontend` when it finished. The backend ran from 15:20 to 15:44.

**Backend** (from `src/backend`, `uv run --no-sync python -m …`):
- `pytest -q -p no:cacheprovider` (full suite): **2 failed, 2122 passed** in 23:40.
  - `tests/test_owner_items_page.py::test_getOwnerItems_nearest_privateCircleTermExcludedPublicTermWithPath`
  - `tests/test_terms_circle_occurs_on_index_migration.py::test_migration0053_downgradeUpgrade_roundTrip`
- `mypy app`: **15 errors in 8 files** (345 source files checked).
- `ruff check app tests`: **34 errors** (9 fixable).

**Frontend** (from `src/frontend`):
- `npx vitest run`: **49 failed, 2315 passed** (2364 tests). **11 failed files, 203 passed** (214 files).
  - Failed files: `AppPage.test.tsx` (12 tests), `EventPage.test.tsx` (7), `MyItemsViewCategory.test.tsx` (20), `extension-points.test.tsx` (2: ProductListPage plugin filters; Sidebar plugin menu items), and one test each in `foundation.test.tsx` (AppShell), `ItemDetailPage.test.tsx`, `OrganizerItemRoute.test.tsx`, `ParticipantItemsPreview.test.tsx`, `PendingActionsHost.test.tsx`, `TermPage.test.tsx` (place card).
  - Also `PublicLayout.test.tsx` (2 tests).
- `npm run typecheck`: **0 errors**.
- `npx eslint .`: **39 problems (10 errors, 29 warnings)**.

## 2026-11-30T14:49:50Z - Group 1 Complete (wave 1)

**Steps**: 1.1 through 1.8 completed
**Standards Applied**:
- From plan: backend/models.md, migrations.md, queries.md, testing/backend-testing.md, global/minimal-implementation.md, commenting.md, error-handling.md
- From INDEX.md: backend-testing guarded-downgrade note (restore head in finally)
- Discovered: none
**Tests**: test_scene_migrations 4 passed; 15 edited/affected files 174+2 passed after fix; mypy 15 (= baseline), ruff 34 (= baseline)
**Files Modified**: alembic 0115–0118 (new), app/scenes/{__init__,models}.py (new), groups models/schemas/circles/public_view/repository, settings/models.py, pages schemas/organization_page/groups_acl, app/main.py (one registration import — outside declared files, needed for FK resolution), tests updated; tests/test_group_layout_mode.py deleted
**Notes**: Baseline recorded above. Group 2 owns app/main.py and keeps/replaces the scenes model import.

## 2026-11-30T14:57:14Z - Group 2 Complete (wave 2)

**Steps**: 2.1 through 2.9 completed
**Standards Applied**:
- From plan: backend/models.md, security.md, api.md, queries.md, global/error-handling.md, validation.md, minimal-implementation.md, testing/backend-testing.md
- Discovered: events set_event_banner upload/outbox pattern (lock after PUTs, L9); settings _validate/_naive_utc pattern
**Tests**: 186 passed (scene_layout, scene_templates_api, scene_template_uploads, authorization_matrix, module_boundaries); mypy 15, ruff 34 (baseline)
**Files Modified**: app/scenes/{domain/*,queries,schemas,service,router,infrastructure/*}.py (new), app/main.py, core/authorization_matrix.py, tests (3 new, 2 modified)
**Notes**: Tests written first but not run red before implementation (honest caveat). Helpers for later groups: queries.scene_columns, scene_response_from_row(row._mapping, storage), effective_template_id, rendition_keys.

## 2026-11-30T15:03:09Z - Group 3 Complete (wave 3)

**Steps**: 3.1 through 3.6 completed
**Standards Applied**:
- From plan: backend/security.md, models.md, api.md, global/error-handling.md, validation.md, minimal-implementation.md, testing/backend-testing.md
- From INDEX.md: backend/time.md, migrations.md (outbox keys payload)
**Tests**: 179 passed (app_settings_api, module_boundaries, authorization_matrix) + 24 regression passed; settings files clean in mypy/ruff
**Files Modified**: settings/{schemas,service,router}.py, settings/infrastructure/{__init__,scenes_acl}.py (new), app/main.py, tests/test_app_settings_api.py
**Notes**: Frontend Group 10 must PUT exactly {max_featured_items, default_scene_template_id, updated_at}. Global mypy 23 / ruff 66 observed mid-wave from Group 4's in-progress files — re-check after wave 3. Standards idea: build storage-dependent responses in the service, not via from_attributes.

## 2026-11-30T15:05:12Z - Group 6 Complete (wave 3)

**Steps**: 6.1 through 6.7 completed
**Standards Applied**:
- From plan: frontend/components.md, data-fetching.md, accessibility.md, css.md, responsive.md, testing/frontend-testing.md, global/minimal-implementation.md
- From INDEX.md: theme-token guard tests (themeDefects/themeTokenUsage)
- Discovered: plain <img> with no-img-element disable (LayoutTab/EventBanner pattern)
**Tests**: 294 passed (sceneLayout 23, SceneView 4, SceneAvatar 3, ssrSafety 26, GroupVisualization 12, theme guards); typecheck + eslint clean
**Files Modified**: features/scenes/{sceneLayout.ts,SceneView.tsx,SceneAvatar.tsx}, api/scenes.ts, hooks/{useSceneTemplates,useMeetingAvatar}.ts (new); visualization FamilySlot/GhostSeat/OrganizerAvatar (opt-in fill), visualizationTypes (isViewer); tests
**Notes**: Organizer shown as existing OrganizerAvatar, not the mockup star (deviation, per plan). Category Polish labels not yet defined on the frontend — add a shared import-free constant in sceneLayout.ts (Groups 8/12). Group 7 may drop non-fill branches after removing old layouts. Group 13: record useMeetingAvatar staleTime exception in data-fetching.md.

## 2026-11-30T15:18:22Z - Group 4 Complete (wave 3)

**Steps**: 4.1 through 4.8 completed
**Standards Applied**:
- From plan: backend/models.md, queries.md, security.md, global/error-handling.md, validation.md, minimal-implementation.md, testing/backend-testing.md
- From INDEX.md: backend/time.md (clock in tests)
- Discovered: queries.md join_from rule (scene_* columns made FROM ambiguous)
**Tests**: 107 passed in group files; wider 381 run — only pre-existing test_owner_items_page failure; organizer page budgets pass; mypy 15 (baseline); ruff no new findings in touched files
**Files Modified**: groups/infrastructure/scenes_acl.py (new), groups/schemas.py, application/{circles,terms,public_view}.py, router/{circles,terms}.py, infrastructure/repository.py, tests (2 new + group_access, public_term, circles_router, term_location_capacity, group_location_defaults, term_pricing — the last outside declared list, required by exact key sets)
**Notes**: Response contract: GroupResponse/TermResponse/PublicTermResponse gain scene_template_id + scene (resolved); GroupAccessDetails.viewer_party_id; MyTermResponse unchanged; PublicCircleResponse no scene. Frontend should send scene_template_id only when the picker changed it.

## 2026-11-30T15:22:49Z - Group 10 Complete (wave 4)

**Steps**: 10.1 through 10.5 completed
**Standards Applied**:
- From plan: frontend/components.md, data-fetching.md, accessibility.md, css.md, global/validation.md, testing/frontend-testing.md
- Discovered: none
**Tests**: SettingsPage 10 passed (6 red first); typecheck + eslint clean; ssrSafety 26 passed
**Files Modified**: api/settings.ts, hooks/useAppSettings.ts, features/admin/SettingsPage.tsx, test/SettingsPage.test.tsx
**Notes**: M3 fixed (no remount, dirty-tracked draft survives avatar upload, AppSettingsUpdateRequest). Layout deviations from mockup: single Zapisz at the end of the form; no separate "Podgląd po usunięciu" row; heading "Ustawienia".

## 2026-11-30T15:29:54Z - Group 5 Complete (wave 4)

**Steps**: 5.1 through 5.7 completed
**Standards Applied**:
- From plan: backend/queries.md, models.md, security.md, testing/backend-testing.md, global/minimal-implementation.md
- From INDEX.md: module boundary rules
**Tests**: 90 passed; statements — search items 4, meetings 5 (≤7), org page SCHEDULE 13, CLASSIC 14, LINKS 6, EXCHANGE 14, GROUP_TERMS 5 (= budgets); mypy 15; ruff clean on touched files (global ruff now app 30 / repo 64 — baseline 34 to be reconciled in Group 14)
**Files Modified**: search/infrastructure/{scenes_acl,media_acl}.py (new), events_acl.py, search/schemas.py, search/application/search.py, pages/infrastructure/scenes_acl.py (new), pages/schemas.py, pages/application/organization_page.py, pages/router/organization_page.py (outside declared list — Storage dep for group-terms), tests (1 new, 3 updated)
**Notes**: Search meta: term/group scene_avatar, event banner_thumb_url, organization logo_thumb_url/cover_thumb_url. OrganizationGroupResponse.scene_avatar on SCHEDULE tiles and group-terms.

## 2026-11-30T15:30:19Z - Group 12 Complete (wave 4)

**Steps**: 12.1 through 12.9 completed + executor extras a) resolveIcon forwardRef fix, b) UnsavedChangesDialog body prop + plugin copy, c) SCENE_CATEGORY_LABELS in sceneLayout.ts
**Standards Applied**:
- From plan: frontend/accessibility.md, components.md, testing/frontend-testing.md, global/minimal-implementation.md, plugins/CLAUDE.md, backend/plugin-auth.md
- From INDEX.md: global/validation.md, error-handling.md
**Tests**: plugin 11 passed; plugin build OK (base /plugins/scenes/, literal /assets SDK); frontend 82 passed (resolveIcon, UnsavedChangesDialog, sceneLayout, plugins, ModalSheet, ProfileAppearancePage); typecheck clean; eslint 1 pre-existing (Icons.tsx react-refresh)
**Files Modified**: plugins/scenes/** (new), Icons.tsx, UnsavedChangesDialog.tsx, PluginPageRoute.tsx, sceneLayout.ts, tests
**Notes**: No SceneEditor mode prop (single mode). Mockup panels Przyciemnienie/Wyśrodkuj/AI prompt omitted (phase 2). Copy typo to fix in Group 14: "Nie udało se zapisać" → "Nie udało się zapisać". Visual eye-check of /admin/plugins/scenes left to verification.

## 2026-11-30T15:35:30Z - Group 13 Complete (wave 5)

**Steps**: 13.1 through 13.6 completed
**Standards Applied**:
- From plan: global/conventions.md, minimal-implementation.md, backend/migrations.md (runbook), CLAUDE.md Secrets rule (compose config --quiet only)
- From INDEX.md: backend/security.md (accepted same-origin sandbox risk documented)
**Tests**: docker compose config --quiet OK; nginx image build OK (after adding COPY plugins/sdk.ts); nginx -t OK; /plugins/scenes/, deep link and index.html → 200 no-cache; hashed assets cached
**Files Modified**: src/frontend/nginx.Dockerfile (new), nginx.conf, docker-compose.yml (frontend builds the image), root package.json (install:all), plugins/CLAUDE.md, CHANGELOG.md, .maister/docs/project/architecture.md (feature section + 0115–0118 runbook), .maister/docs/INDEX.md
**Notes**: Spec deviation — image also copies plugins/sdk.ts (needed by tsc). nginx.conf changes now require rebuilding frontend. Pending standards proposal: useMeetingAvatar staleTime exception (via /maister:standards-update). Root .dockerignore header comment slightly stale (optional).

## 2026-11-30T15:37:33Z - Group 9 Complete (wave 5)

**Steps**: 9.1 through 9.6 completed
**Standards Applied**:
- From plan: frontend/components.md, accessibility.md, css.md, responsive.md, data-fetching.md, testing/frontend-testing.md
- From INDEX.md: global/minimal-implementation.md
- Discovered: do not route static paths through SafeImage
**Tests**: 66 passed (searchTiles new, SearchView, useSearch, searchViewState); +LandingPage, ssrSafety → 101 passed; eslint clean; typecheck errors only from Group 7 in-flight fixtures
**Files Modified**: api/search.ts, features/search/{Term,Event,Group,Organization}SearchTile.tsx (new), SearchResultCard.tsx, SearchView.tsx, MeetingResultTile.tsx (deleted), app/globals.css, tests (searchTiles new, SearchView, searchViewState, LandingPage — outside declared list, one fixture field)
**Notes**: Extra bottom scrim on term/group tiles for ≥4.5:1 text contrast (slight deviation). Follow-ups for Group 14: SearchSkeleton.tsx meetings skeleton still old rows → 4:5 grid skeletons; ResultKindLabel.tsx now dead code → delete.

## 2026-11-30T16:56:51Z - Group 7 Complete (wave 5)

**Steps**: 7.1 through 7.7 completed
**Standards Applied**:
- From plan: frontend/components.md, accessibility.md, data-fetching.md, testing/frontend-testing.md
- From INDEX.md: global/minimal-implementation.md, commenting.md
- Discovered: theme-token guard file lists must drop deleted files
**Tests**: affected 21 files pass (except baseline TermPage place card); typecheck 0; eslint 0 errors; full vitest 49 failed / 2353 passed in 11 files = identical to baseline (no new failures)
**Files Modified**: api/{groups,terms,organizations}.ts, visualization (GroupVisualization hosts SceneView; fill-only slots), SceneView.tsx, term page (TermVisualization, termViewState, termViewModel), GroupCard, GroupDetailsPage, GroupsView, appIcons; deleted Circle/Pitch/TableLayout, layoutPositions(+test), CircleVisualMini; outside list: termSectionTypes.ts, TermAttendees.tsx, ParticipantList.tsx (focus target id); minimal layout removal in Group 8 files GroupFormFields.tsx, GroupEditView.tsx, features/panel/AppDataContext.tsx; many fixtures
**Notes**: rg layout_mode in src/frontend/src → none. GroupCard avatar centred ≤220px inside tone panel (not full-bleed). Group 8: picker goes where "Szablon wizualizacji" select was; request types still lack scene_template_id.

## 2026-11-30T17:10:28Z - Group 8 Complete (wave 6)

**Steps**: 8.1 through 8.7 completed
**Standards Applied**:
- From plan: frontend/components.md, accessibility.md, data-fetching.md, global/validation.md, testing/frontend-testing.md
- From INDEX.md: rovingIndex/LayoutTab radio-tile pattern
- Discovered: AppPage-style plain-function mocks for api/scenes
**Tests**: ScenePicker 6 passed; affected set 212 passed / 12 failed (AppPage baseline only); typecheck 0; eslint 0 errors; full vitest 49 failed = baseline set
**Files Modified**: features/scenes/ScenePicker.tsx (new), test/fixtures/scenes.ts (new), GroupFormFields, GroupEditView, panel/AppDataContext, panel/AppModals, termDraft, TermEditForm, TermEditView, AddTermView, FirstTermStepperOrganizer, api/groups.ts, api/terms.ts, tests
**Notes**: Group edit always sends scene_template_id; TermEditForm only when changed; add-term and stepper always send (null = inherit). Unpublished current tile checked + "niedostępny", not re-pickable. 🎄 decoration omitted. AppPage edit-group tests stale for baseline reasons (separate task).

## 2026-11-30T17:36:28Z - Group 14 Complete (wave 7)

**Steps**: 14.1 through 14.4 completed (+ follow-ups a–e)
**Standards Applied**: testing/backend-testing.md, testing/frontend-testing.md, global/minimal-implementation.md
**Tests added**: 3 (admin default across six surfaces + cleared; unpublished-after-assignment tiles; search tile skeletons)
**Follow-ups**: a) typo already correct; b) SearchSkeleton 4:5 meeting skeletons, MEETING_GRID_CLASS moved, HomeFeed + LandingPage.test updated (outside list — home "Spotkania" now uses the 4:5 grid); c) ResultKindLabel.tsx deleted; d) ruff app+tests 34, mypy 15, typecheck 0, eslint 39 — all = baseline; e) see below
**Files Modified**: tests/test_search_scenes.py, tests/test_group_description.py (feature-caused key-set update), SearchSkeleton.tsx, SearchView.tsx, HomeFeed.tsx, searchTiles.test.tsx, LandingPage.test.tsx; deleted ResultKindLabel.tsx

## 2026-11-30T17:36:28Z - Implementation Complete

**Total Steps**: 96 completed
**Test Suite**: passed vs baseline — backend 2182 passed, failures only the 2 pre-existing (1 feature-caused failure fixed: test_group_description key set); frontend 49 failed / 2363 passed = identical baseline set (11 files); plugin 11 passed
**Lint/types**: mypy 15, ruff 34, tsc 0, eslint 39 — equal to baseline
**Open items for verification**: visual eye-check of /admin/plugins/scenes (drag on touch, pan feel, small handles), home "Spotkania" now a 4:5 grid, pending standards proposals (useMeetingAvatar staleTime exception; build storage-dependent responses in service; export-only-components; query-backed picker mocks).

## 2026-11-30T19:19:27Z - Verification fixes (Phase 11, cycle 1)

**Fixes applied** (user chose #1–#6):
- #1 features/admin/SettingsPage.tsx saves with the seeded token; own avatar upload/delete responses advance it (SettingsPage.test.tsx: new foreign-change 409 test, renamed upload test) — 11 passed
- #2 plugins/scenes/src/hooks/useSceneAutosave.ts posts saveState("idle") on mount (new remount-after-conflict test) — plugin 12 passed
- #3 architecture.md runbook: deploy-day step to create/publish/set default scene + meeting avatar; orphan-file log grep
- #4 nginx.conf: /plugins/scenes 301 (absolute_redirect off); /plugins/scenes/assets/ try_files =404 + immutable cache
- #5 docker-compose.yml frontend image aj-frontend:latest; runbook build-once with pre-scenes tags
- #6 runbook: verified pg_dump hard gate; optional layout_mode CSV export + restore
- CHANGELOG: home "Spotkania" 4:5 tiles (user kept the home grid)
**Full suites after fixes**: backend 2185 passed + 2 baseline failures; frontend 49 baseline failures / 2364 passed; plugin 12/12; mypy 15, ruff 34, tsc 0, eslint 39 (= baseline)
**Deferred by user**: upload helper refactor (#8–9), long plugin components (#10); #7 standards entry awaits approval; #11 accepted risk; #12 live run → Phase 12
