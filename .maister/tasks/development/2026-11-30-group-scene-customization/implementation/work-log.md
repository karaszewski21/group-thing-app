# Work Log

## 2026-12-01T09:21:37Z - Implementation Started

**Total Steps**: 89 (+14 parent N.0 steps)
**Task Groups**: 1 Database, 2 Media, 3 Scenes module, 4 Groups reads/PRIVATE/org page, 5 Search tiles, 6 Organizer scene API, 7 PATCH template/reset, 8 Frontend types/renderer, 9 Plugin SDK/host primitives, 10 Scene editor modal, 11 Edit form scene sections, 12 Plugin /customize, 13 Test review, 14 Docs/runbook
**Baseline**: phase-1 full-suite results (verification/test-suite-results.md of 2026-11-30-group-scenes, same code as commit 9ac81b3): backend 2185 pass / 2 fail (test_owner_items_page nearest_privateCircle…, test_migration0053 round-trip), mypy 15, ruff 34, vitest 49 fail in 11 files, tsc 0, eslint 39 (10/29), plugin 12/12.
**Waves (computed)**: W1 G1+G8; W2 G2+G3+G9 (G9 held back: its ModalSheet.test.tsx matches G8's src/frontend/src/test/**/*.test.tsx glob); W3 G4+G5+G10+G12; W4 G6+G11; W5 G7; W6 G13+G14.

## Standards Reading Log

### Loaded Per Group
(Entries added as groups execute)

### Group 8: Frontend Scene Types, Renderer and Admin Labels
**From Implementation Plan**: frontend/components.md, css.md, responsive.md, testing/frontend-testing.md
**From INDEX.md**: frontend/accessibility.md (dim/pads aria-hidden)
**Discovered During Execution**: none

## 2026-12-01T09:27:42Z - Group 8 Complete (wave 1)

**Steps**: 8.1 through 8.6 completed
**Tests**: 15 passed (SceneView, ScenePicker, PhotoModerationCard); typecheck 0; eslint clean on changed files; fixture regression run 286 pass / 1 fail (TermPage place card, pre-existing baseline)
**Files Modified**: api/scenes.ts, api/media.ts, features/scenes/SceneView.tsx, features/scenes/ScenePicker.tsx, features/admin/moderation/PhotoModerationCard.tsx, test/PhotoModerationCard.test.tsx (new), test/SceneView.test.tsx, test/ScenePicker.test.tsx, test/fixtures/scenes.ts, typed fixture fields in GroupVisualization/SettingsPage/ssrSafety/TermPage/themeTokenUsage tests
**Outside Files to Modify (typecheck)**: features/editor/PhotosTab.tsx (SlotKind excludes scene kinds), features/admin/SettingsPage.tsx (option value template.id ?? "") — no behaviour change
**Notes**: pads drawn under seats only, not under the organizer spot (mockup shows one there; spec says "every seat") — open for owner review; getOrganizerScene/restoreOrganizerScene/SceneTarget available for groups 10/11.
**HTML sync**: group 8 markers flipped (class is "group done card", so the exact-match verify grep reads 0; checked by hand).

### Group 1: Database Layer
**From Implementation Plan**: backend/migrations.md, backend/models.md, testing/backend-testing.md, backend/time.md
**From INDEX.md**: none additional
**Discovered During Execution**: none

## 2026-12-01T09:29:10Z - Group 1 Complete (wave 1)

**Steps**: 1.1 through 1.7 completed
**Tests**: 14 passed (test_custom_scene_migrations.py, test_media_migration.py); +test_scene_migrations 18 pass; media suites 42 pass; ruff clean; mypy 15 (baseline)
**Files Modified**: alembic/versions/0119_custom_scene_columns.py (new), 0120_scene_media.py (new), app/groups/models.py, app/media/models.py, tests/test_custom_scene_migrations.py (new), tests/test_media_migration.py (stricter key assertions)
**Notes**: single head 0120; duplicate sha surfaces as IntegrityError on uq_media_owner_party_id_kind_scene_target_content_sha256; 0120 downgrade stages one outbox entry per scene row (0115 precedent); runbook text left to group 14.

## 2026-12-01T09:29:10Z - Wave 1 resolved (G1, G8)

### Group 9: Plugin SDK Context and Panel Plugin Host Primitives
**From Implementation Plan**: frontend/accessibility.md, components.md, responsive.md, backend/plugin-auth.md, testing/frontend-testing.md
**From INDEX.md**: global/minimal-implementation.md, global/commenting.md
**Discovered During Execution**: none

## 2026-12-01T09:33:51Z - Group 9 Complete (wave 2)

**Steps**: 9.1 through 9.6 completed
**Tests**: 83 pass / 2 fail (extension-points baseline) across new pluginSdkContext, PluginMessageHandler, ModalSheet + plugins/plugin-sdk suites; ModalSheet consumers 270 pass / 1 fail (PendingActionsHost GIFT post-term-end — fails with HEAD ModalSheet too, pre-existing); typecheck 0; build:sdk OK
**Files Modified**: plugins/extensionPoints.ts (SCENE_EDITOR), plugins/slots/PluginFrame.tsx, plugin-sdk/types.ts, plugin-sdk/context.ts, plugins/sdk.ts, plugins/host/PluginMessageHandler.ts (scene upload rule), plugins/host/usePluginMessageHandler.ts (onSaveState), components/shared/ModalSheet.tsx (size/subtitle/headerActions), public/assets/plugin-sdk.js (rebuilt, git-ignored), tests pluginSdkContext/PluginMessageHandler (new), ModalSheet.test.tsx
**Notes**: focus sentinels around the iframe belong to SceneEditorModal (group 10); SDK bundle must be rebuilt in web/nginx images (R14.3).

### Group 3: Scenes Module
**From Implementation Plan**: backend/queries.md, backend/api.md, backend/models.md, testing/backend-testing.md
**From INDEX.md**: global/validation.md, global/error-handling.md
**Discovered During Execution**: tests/test_module_boundaries.py import rules for app.scenes

## 2026-12-01T09:37:01Z - Group 3 Complete (wave 2)

**Steps**: 3.1 through 3.7 completed
**Tests**: 55 passed (test_scene_owner_rule new, test_scene_layout, test_scene_templates_api, test_module_boundaries); ruff clean; mypy 15 (baseline)
**Files Modified**: app/scenes/domain/layout.py (validate_dim, DEFAULT_DIM), app/scenes/infrastructure/media_acl.py (new), app/scenes/queries.py (owner_scene_columns, owner rule in scene_response_from_row), app/scenes/schemas.py, tests/test_scene_owner_rule.py (new), tests/test_scene_layout.py, tests/test_scene_templates_api.py
**Expected interim breakage**: group/term/search reads 500 (KeyError scene_custom_layout) until groups 4 and 5 select owner_scene_columns (20 failures in consumer suites).
**Issue found**: JSONB columns custom_layout/custom_background_fit store Python None as JSON null (not SQL NULL) — fix assigned to group 4: JSONB(none_as_null=True) on Group/Term in app/groups/models.py + regression test (cleared layout → term inherits again).

### Group 2: Media Layer
**From Implementation Plan**: backend/models.md, queries.md, api.md, security.md, migrations.md, global/error-handling.md, validation.md, testing/backend-testing.md
**From INDEX.md**: global/minimal-implementation.md
**Discovered During Execution**: global/commenting.md

## 2026-12-01T09:41:47Z - Group 2 Complete (wave 2)

**Steps**: 2.1 through 2.8 completed
**Tests**: 68 passed (test_scene_media new + media suites, founding media, my_profile); migration/moderation suites green; ruff clean; mypy 15 (baseline)
**Files Modified**: app/media/service.py (SceneTarget, target-aware slots/sweep, upload_media target/on_locked, lock_owner, delete_scene_media, copy_scene_media, load_scene_media), app/media/__init__.py, app/users/router.py and app/organizations/router.py (PROFILE_MEDIA_KINDS 400), app/moderation/service.py (scene labels), tests/test_scene_media.py (new), test_media_gates.py, test_media_moderation.py
**Outside Files to Modify**: tests/test_media_organization.py — two stub signatures gained target param (no assertion change)
**Notes**: moderation label join via scene_term_id/coalesce(scene_group_id, term.circle_group_id) instead of party_id (groups.party_id not unique); interim failures in test_groups_moderation (5) and test_party_profile (3) are group 3's expected KeyError until group 4 lands.

## 2026-12-01T09:41:47Z - Wave 2 resolved (G2, G3, G9)

### Group 5: Search Tiles
**From Implementation Plan**: backend/queries.md, api.md, testing/backend-testing.md
**From INDEX.md**: module boundaries (tests/test_module_boundaries.py)
**Discovered During Execution**: none

## 2026-12-01T09:47:55Z - Group 5 Complete (wave 3)

**Steps**: 5.1 through 5.4 completed
**Tests**: 32 passed (test_search_scenes, test_search_api); module boundaries 20 pass; statements per mode items 4/4, events 5/5 at 1 and 5 orgs with customized rows; ruff clean; mypy 15
**Files Modified**: app/search/infrastructure/scenes_acl.py (term_owner_columns, group_owner_columns), app/search/application/search.py (own-then-template avatar chain), tests/test_search_scenes.py
**Notes**: group 13 should re-run test_search_scenes with group 4's final files.

### Group 10: Scene Editor Modal, Organizer Scene Hook and Invalidation
**From Implementation Plan**: frontend/data-fetching.md, accessibility.md, components.md, testing/frontend-testing.md
**From INDEX.md**: accessibility rule for picker sheets inside forms (createPortal + propagation-stopping span)
**Discovered During Execution**: none

## 2026-12-01T09:48:36Z - Group 10 Complete (wave 3)

**Steps**: 10.1 through 10.7 completed
**Tests**: 11 passed (SceneEditorModal 8, useOrganizerScene 3); UnsavedChangesDialog 2 pass; typecheck 0; eslint clean
**Files Modified**: hooks/useOrganizerScene.ts (new), features/scenes/invalidateSceneQueries.ts (new), features/scenes/SceneEditorModal.tsx (new), features/editor/UnsavedChangesDialog.tsx (discardLabel), hooks/useGroupDetails.ts (export GROUP_KEY), hooks/useTermAttendees.ts, tests SceneEditorModal/useOrganizerScene (new)
**Notes**: fixed a circular-import bug (prefix list built at module load held undefined; now built per call) — candidate standard; „Dostosuj” visibility via resolveExtensionPoints(usePlugins().data, SCENE_EDITOR) in the forms (group 11).

### Group 12: Scenes Plugin /customize Page
**From Implementation Plan**: plugins/CLAUDE.md, frontend/accessibility.md, components.md, responsive.md, global/validation.md, backend/plugin-auth.md
**From INDEX.md**: testing/frontend-testing.md, global/minimal-implementation.md, commenting.md
**Discovered During Execution**: none

## 2026-12-01T09:52:11Z - Group 12 Complete (wave 3)

**Steps**: 12.1 through 12.8 completed
**Tests**: plugin vitest 28 passed (4 files); tsc -b 0
**Files Modified**: manifest.json (scene.editor, priority 50), src/main.tsx (/customize), src/domain.ts (owner types, calls, adapters), hooks/useSceneAutosave.ts (generic adapter, clear(slot), onSaved), pages/TemplateEditPage.tsx, pages/CustomizePage.tsx (new), components/FitControls.tsx (new), BackgroundSection.tsx (new), SceneEditor.tsx, Stage.tsx (dim + pads), AvatarSection.tsx (status tag), tests CustomizePage/BackgroundSection (new), SceneEditor/useSceneAutosave tests
**Outside Files to Modify**: src/styles.css, src/test/ownerScene.ts (plugin-only)
**Notes**: organizer upload/DELETE expect HTTP 200 — group 6 must answer 200 (or adjust domain.ts::ownerSceneRequest); 409 banner shows the server message; manifest must be re-registered per environment.

### Group 4: Groups Read Paths, PRIVATE Gating and Organization Page
**From Implementation Plan**: backend/queries.md, models.md, security.md, api.md, testing/backend-testing.md
**From INDEX.md**: none additional
**Discovered During Execution**: tests/test_membership_definition_guard.py (shared membership definition)

## 2026-12-01T10:04:12Z - Group 4 Complete (wave 3)

**Steps**: 4.1 through 4.6 completed, plus main-agent extra step (JSONB none_as_null on Group/Term custom_layout and custom_background_fit, regression test)
**Tests**: 52 passed (test_scene_privacy new, term/group scenes, public term, organizer page + queries); 74 passed incl. groups_moderation and party_profile (green again); broad -k run 860 pass / 1 fail (test_migration0053, baseline); mypy 15; no new ruff findings
**Files Modified**: app/groups/models.py, infrastructure/visibility.py (own_scene_media_visible_to), infrastructure/scenes_acl.py (viewer-aware loaders, owner_scene_columns wrapper), infrastructure/repository.py, router/circles.py, router/terms.py, application/terms.py, application/public_view.py, pages/application/organization_page.py, pages/infrastructure/scenes_acl.py (docstring), tests test_scene_privacy (new), test_group_scenes, test_term_scenes, test_organizer_page_queries
**Notes**: candidate standard — every row passed to scene_response_from_row selects both scene_columns and owner_scene_columns.

## 2026-12-01T10:04:12Z - Wave 3 resolved (G4, G5, G10, G12)

### Group 6: Organizer Scene API and Authorization Row 85
**From Implementation Plan**: backend/security.md, api.md, models.md, queries.md, time.md, global/error-handling.md, validation.md, testing/backend-testing.md
**From INDEX.md**: none additional
**Discovered During Execution**: tests/test_module_boundaries.py, tests/test_domain_clock_guard.py, tests/test_media_gates.py

## 2026-12-01T10:14:23Z - Group 6 Complete (wave 4)

**Steps**: 6.1 through 6.9 completed
**Tests**: 207 passed (organizer API 7/7, matrix 146/146, boundaries, clock guard, media gates, scene privacy/group/term/media/templates, membership guard); mypy 15; ruff clean on touched files
**Files Modified**: core/authorization_matrix.py (row 85), groups/infrastructure/media_acl.py (new), groups/infrastructure/scenes_acl.py, groups/schemas.py, groups/application/scene.py (new), groups/router/scene.py (new), main.py, tests test_organizer_scene_api (new), test_authorization_matrix
**Notes**: all 7 routes answer 200 with OrganizerSceneResponse (matches plugin/frontend types); routes declared generically as /api/{target}/{target_id}/scene… (Literal groups|terms) — unmatched prefix gives 400 not 404, OpenAPI shows {target}; term_owns_scene predicate duplicated from scenes/queries._owner (cleanup candidate for group 13); SceneChangedException lives in application/scene.py.

### Group 11: Group and Term Edit Form Scene Sections
**From Implementation Plan**: frontend/components.md, accessibility.md, data-fetching.md, testing/frontend-testing.md
**From INDEX.md**: global/minimal-implementation.md
**Discovered During Execution**: none

## 2026-12-01T10:18:24Z - Group 11 Complete (wave 4)

**Steps**: 11.1 through 11.7 completed
**Tests**: 21 passed (CustomSceneSummary, GroupFormScene, TermEditFormScene incl. C1 regression, ScenePicker); typecheck 0; affected suites green (GroupFormDescription 9, TermEditForm 25, AddTermViewAttendancePoints 2, PaymentForms 6, FirstTermStepperOrganizer 15, SceneEditorModal 8, useOrganizerScene 3, ssrSafety 26); AppPage 7 failures = pre-existing
**Files Modified**: features/scenes/CustomSceneSummary.tsx (new), features/scenes/ScenePicker.tsx, features/groups/GroupFormFields.tsx, GroupEditView.tsx, features/terms/TermEditForm.tsx, termDraft.ts, features/panel/AppDataContext.tsx, tests CustomSceneSummary/GroupFormScene/TermEditFormScene (new), ScenePicker.test
**Outside Files to Modify**: features/scenes/customScene.ts (new shared rules/copy), test/fixtures/scenes.ts (makeOrganizerScene, makeOwnerMedia), test/GroupFormDescription.test.tsx (title „Scena spotkań”, mocks)
**Notes**: deviations — template tiles still shown under a customized term (keeps template change possible); „W weryfikacji” tag uses accent colours (no warn token in globals.css); group 13 may add explicit API mocks in TermEditForm/AppPage tests.

## 2026-12-01T10:18:24Z - Wave 4 resolved (G6, G11)

### Group 7: PATCH Template Change and „Jak w grupie” Reset
**From Implementation Plan**: backend/models.md, queries.md, security.md, time.md, migrations.md, global/error-handling.md, testing/backend-testing.md
**From INDEX.md**: global/minimal-implementation.md, commenting.md
**Discovered During Execution**: none

## 2026-12-01T10:29:09Z - Group 7 Complete (wave 5)

**Steps**: 7.1 through 7.5 completed
**Tests**: 7 passed (test_scene_resolution new); scene + term PATCH suites 86 pass; group/term suites 360 pass; mypy 15; ruff clean on changed lines (3 old E501 in circles.py untouched)
**Files Modified**: groups/application/circles.py (update_group lock-then-test, _lock_template_change), groups/application/terms.py (update_term: _lock_term_scene, _write_scene, _lock_template_change, _reset_to_group_scene), tests/test_scene_resolution.py (new)
**Notes**: validations run before the party lock; template id compared again under the lock; sending the current template id no longer locks or calls check_assignable (same result).

## 2026-12-01T10:29:09Z - Wave 5 resolved (G7)

### Group 14: Documentation & Runbook
**From Implementation Plan**: .maister/docs/INDEX.md conventions, architecture.md runbook style
**From INDEX.md**: CLAUDE.md secrets rule
**Discovered During Execution**: none

## 2026-12-01T10:33:43Z - Group 14 Complete (wave 6)

**Steps**: 14.1 through 14.5 completed
**Checks**: runbook + informational count in architecture.md (1), INDEX.md mentions scene.editor and migrations 0119–0120, plugins/CLAUDE.md has {target, id}; no secret values in the five files
**Files Modified**: docs/feature-sceny-grupy.md (phase 2 implemented, §10–12 rewritten, AC 16–24), .maister/docs/project/architecture.md (phase-2 subsection, accepted risks, 0119–0120 runbook), .maister/docs/INDEX.md, CHANGELOG.md (5 entries), plugins/CLAUDE.md (scene.editor section, context, uploads, rebuild/re-register)
**Notes**: runbook uses VPS B service name moderation-cron from existing docs (not verified in ../group-thing-ai); image tag pre-scene-custom chosen by analogy with pre-scenes.

### Group 13: Test Review & Gap Analysis
**From Implementation Plan**: testing/backend-testing.md, testing/frontend-testing.md
**From INDEX.md**: none additional
**Discovered During Execution**: none

## 2026-12-01T11:00:28Z - Group 13 Complete (wave 6)

**Steps**: 13.1 through 13.4 completed
**Gap tests**: 5 — tests/test_scene_end_to_end.py (new: AC 17 HTTP flow with takedown fallback; M5 term copy survives group takedown; PRIVATE gate on organizer PATCH/POST responses; PRIVATE non-member search never carries own image keys) and TermEditFormScene AC 24 term form
**Follow-ups**: term_owns_scene unified in app/scenes/queries.py (scenes_acl delegates); explicit getOrganizerScene/restore/plugins mocks in AppPage and TermEditForm tests; search scenes re-run with group 4 suites; backend/frontend/plugin OrganizerSceneResponse contract verified identical, all routes 200
**Outside Files to Modify**: app/scenes/queries.py, groups/infrastructure/scenes_acl.py (behaviour-neutral refactor)

## 2026-12-01T11:00:28Z - Wave 6 resolved (G13, G14)

## 2026-12-01T11:00:28Z - Implementation Complete

**Total Steps**: 89 (+14 parent) completed
**Test Suite**: passed against baseline — no new failures
| Runner | Total | Pass | Fail | Baseline |
|---|---|---|---|---|
| Backend pytest (full, 25:12) | 2251 | 2249 | 2 | 2 (same names) |
| mypy app | | | 15 | 15 |
| ruff check app tests | | | 34 | 34 |
| Frontend vitest (full) | 2462 | 2413 | 49 in 11 files | 49 / 11 (same per-file counts) |
| tsc | | | 0 | 0 |
| eslint | | | 39 (10/29) | 39 |
| Plugin vitest | 28 | 28 | 0 | — |
| Plugin tsc -b | | | 0 | 0 |
**Open owner-review items**: organizer spot gets no seat pad (mockup shows one); template tiles still shown under a customized term; „W weryfikacji” tag uses accent colours (no warn token); Esc inside the iframe does not close the modal (accepted); generic /api/{target}/… scene routes give 400 for unknown prefixes and show {target} in OpenAPI.
**Candidate standards**: (1) every row passed to scene_response_from_row selects scene_columns and owner_scene_columns; (2) a helper imported by a hook must not read that hook's exported constants at module load; (3) a second editor of the same row uses its own conflict token column written via Core update, not version_id_col.

## 2026-12-01T12:14:28Z - Verification fixes (Phase 11, cycle 1 → 2)

**Fixes applied** (user chose all 1–11, then 12):
1. copy_scene_media source rows FOR SHARE + populate_existing — app/media/service.py; tests test_scene_media.py (rejected-before-copy, concurrent rejection)
2. lock_owner FOR NO KEY UPDATE — app/media/service.py; test_scene_media.py FK-insert test; test_scene_resolution.py lock-string assertions
3. botocore connect 5 s / read 30 s / total_max_attempts 3 — app/storage/service.py; tests/test_storage_client.py (new)
4. Plugin autosave: only PUT 409 is a conflict; upload/DELETE 409 normal error keeps queued PUTs — plugins/scenes/src/hooks/useSceneAutosave.ts + 2 tests
5. Shared dependency-free src/frontend/src/features/scenes/sceneCopy.ts (owner wording „Grupa wróci do sceny bez szablonu.”), imported by host and plugin, copied in nginx.Dockerfile; sceneCopy.test.ts, CustomizePage tests
6. ORGANIZER_SCENE_KEY in hooks/organizerSceneKey.ts (import cycle removed)
7. Runbook grep -E widened (architecture.md step 5(c)), 5(d) 429 check
8. nginx scene_uploads limit_req 6 r/min burst 3 (src/frontend/nginx.conf, nginx -t OK)
9. features/scenes/SceneCustomizeControls.tsx shared by GroupEditView/TermEditForm (C1 unchanged)
10. SceneEditorModal without matchMedia (CSS title spans, focus visible Gotowe); ModalSheet title: ReactNode
11. architecture.md: PRIVATE images protected only by URL; rollback keeps pinned scene_template_id; RESTRICT FK hard-delete note (runbook step 7)
12. OrganizerSceneResponse.own_template_id (backend, api/scenes.ts, plugin domain.ts); plugin term restore text matches host
Docs: plugins/CLAUDE.md shared-code + autosave 409 rule; architecture.md sceneCopy.ts note and accepted risk (5) lock-hold bound.
**Re-verification test run**: backend 2255 / 2253 pass / 2 baseline fail; mypy 15; ruff 34; vitest 2468 / 2419 / 49 baseline in 11 files; tsc 0; eslint 39; plugin 33/33; tsc -b 0.

## 2026-12-01T12:54:21Z - Post-verification fixes (cycle 3 and E2E)

- Cycle 3: W4 onEditorClosed resets the unsaved scene pick on every editor close (SceneCustomizeControls, GroupEditView, TermEditForm) + 3 regression tests; W1 nginx proxy_read/send_timeout 120s on scene upload and …/scene locations; I9 order_by(Media.id) before FOR SHARE; I10 ModalSheet aria-labelledby via useId; I11 scene_uploads burst 6; I12 shared restoreTemplateName in sceneCopy.ts. Focused review: 0 warnings, 35/35 targeted tests.
- E2E (GO with caveats, 12/12): M1 trapFocus skips CSS-hidden controls; C1 wide ModalSheet locks page scroll; C3 plugin outline buttons; C4 crop/dim hidden for a rejected own background. Frontend 95 pass / 1 known failure, plugin 34/34, typecheck/tsc/vite build clean. Not re-checked in a real browser.
- Owner decisions: keep admin extras (Edycja/Podgląd, Miejsca ręcznie, tile preview) in the organizer editor.
