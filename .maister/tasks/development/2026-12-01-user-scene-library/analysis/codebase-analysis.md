# Codebase Analysis Report

**Date**: 2026-12-01
**Task**: Group scenes, phase 3. Replace phase-2 per-group/term scene customization with a user scene library
**Description**: Add `/scenes` (sections „Moje sceny” + „Systemowe”), `/scenes/new` and `/scenes/<id>`, which host the scenes plugin editor as a full panel page. Any logged-in user can create private scenes of their own. Group/term pickers show both sections. A user's own scene can be reused, and editing it changes every group/term that uses it. Remove all phase-2 customization (commit 514546b; migrations 0119/0120 unreleased).
**Analyzer**: codebase-analyzer skill (3 Explore agents: File Discovery, Pattern Mining, Context Discovery)

---

## TL;DR
- Phase 2 (514546b) touches about 107 non-doc files across the backend, the frontend, the plugin, nginx and the docs. Its migrations 0119/0120 are unreleased, but local dev DBs are already at 0120. Every dev DB must run `alembic downgrade 0118` before the files are deleted. After that the number 0119 can be reused.
- The library fits the existing `scene_templates` table: add a nullable `owner_party_id` (NULL = system), following the locations pattern. The read path (`effective_template_id`) already ignores the owner and the published flag, so an assigned own scene renders with no extra read-side work.
- The real work is on the write and gating side. Assignability (`published_or_current`) must become owner-aware. Admin and public lists plus the settings default must stay system-only. The plugin needs a panel host with route mirroring and a new upload rule. The matrix needs user rows.
- Open decisions: image moderation and privacy for user uploads, deleting a scene that is in use (RESTRICT FKs), and the mcp scope.

## Key Decisions
- **Extend `scene_templates` with `owner_party_id` instead of adding a new table.** One resolution rule and one `scene_columns` select keep the search, organization page and term statement budgets unchanged.
- **Delete migrations 0119/0120 and write a fresh 0119 for the library column.** Both are unreleased and only their own test and the docs depend on them. Dev DBs downgrade to 0118 first.
- **Revert `update_group`/`update_term` to the phase-1 shape (refresh + `check_assignable`), with an owner-aware rule:** `(owner IS NULL AND is_published) OR owner_party_id = caller OR id = current`. The current-id exception stays so that a co-organizer can save a group that already uses someone else's private scene.
- **Add user routes `/api/scenes` (list mine / create / get / put / background / avatar / delete) beside the admin router.** The owner always comes from the principal via `get_profile_by_principal`, never from the body. A foreign scene returns 404, not 403. Reuse `service.py` create/update/_set_media with an owner filter in `_load`/`_lock`, without copying them.
- **Frontend split:** render the `/scenes` list natively in React (PlacesView pattern, `SceneAvatar` tiles in two sections). Frame only the editor at `/scenes/new` and `/scenes/[id]`. `new` creates the scene first, then calls `replaceAddress` to `/scenes/<id>`.
- **Plugin:** parameterise `TemplateEditPage` by an adapter/mode (admin vs own) and don't fork `CustomizePage`. Repurpose the `scene.editor` extension point (or add `scene.library`) for the panel host.
- **Keep the generic pieces from phase 2:** `lock_owner`, bounded storage timeouts, ModalSheet/trapFocus/UnsavedChangesDialog improvements, `usePluginMessageHandler` `onSaveState`, `SceneAutosaveAdapter` + the `useSceneAutosave` 409 rule, and FitControls.

## Open Questions / Risks
- **Image moderation:** admin template images are public and unmoderated, while phase-2 organizer images went through `media` with post-moderation. Options for user uploads:
  - (a) unmoderated keys on `scene_templates`, the simplest option, which exposes user images publicly with no review;
  - (b) a `media` target `scene_template_id`, which keeps moderation and needs a migration plus moderation-queue labels.

  This needs an owner decision.
- **Privacy:** phase 2 hid the images of a PRIVATE group's own scene from non-members. The template row's images (and the template id and name in the embedded `SceneResponse`) become visible to anyone who can see the group card. `organizer_role` text renders publicly and has no `check_text` TextField yet.
- **Deleting a scene in use:** the groups/terms/app_settings FKs are RESTRICT, and no template DELETE exists today. Choose between a 409 "w użyciu" (block) and SET NULL detach (a schema change). A delete must stage both image prefixes through the outbox. No account-deletion flow exists, but `owner_party_id` needs an ON DELETE rule decision.
- **Dev DB state:** anyone who skips the `downgrade 0118` step ends up with a broken `alembic_version` once the 0119/0120 files are replaced.
- **Matrix scope:** login-only READ/EDIT (like wants) or also `mcp:read`/`mcp:edit` (like locations). Row placement is constrained by the matrix-order tests: right after row 84, and nothing new after row 69 except the email rows and the catch-all.
- **Panel layout:** the PhoneFrame/PanelSection padded overflow container does not fit a full-height iframe. It needs an exception like the chat thread.
- **`usePluginMessageHandler` drops `onRouteChange`.** It must forward it, or the in-plugin navigation from new to id won't update the URL. `PluginFrame` sets `src` only once.
- **Manifest re-registration** is needed per environment (`PUT /api/plugins/scenes/manifest`) and the SDK bundle must be rebuilt if the context shape changes. nginx `scene_uploads` needs a rate limit and a body size for the library uploads. The 120 s timeout from phase 2 is not needed.
- **Slug collision:** before reserving `scenes` on both stacks, check that no Organization already uses that slug.

---

## Summary

Phase 2 added per-group/term custom scenes (custom columns on groups/terms, scene media rows with group/term targets, an organizer API on matrix row 85, a modal editor, and own-avatar chains in search and pages). None of it is released, so it can be removed. The library can be built mostly by reuse: the `scene_templates` model and admin service, the plugin's template list/edit pages and autosave adapter, the locations-style owner routes, and the `ScenePicker` category sections. The main risks are cross-cutting: assignability, visibility of user images, deletion semantics, and the strict statement and matrix-order tests.

---

## Files Identified

### Primary Files (backend)

**src/backend/app/scenes/models.py** (60 lines)
- The `SceneTemplate` model. Add `owner_party_id` (FK parties, nullable, indexed). If the delete strategy needs it, also add soft-delete.

**src/backend/app/scenes/service.py** (272 lines)
- Admin create/update/_set_media/clear_avatar, with the `updated_at` token, `mapped_transaction_conflicts` and the outbox for old keys. Add an owner filter to `_load`/`_lock`; system-only paths must refuse user templates.

**src/backend/app/scenes/queries.py** (261 lines)
- `effective_template_id`, `scene_columns`, `published_or_current` and `scene_response_from_row`. Remove the phase-2 `owner_scene_columns`/`term_owns_scene`/`_owner`/`_visible` (69–105) and the owner rule (195–242). Make `published_or_current` owner-aware.

**src/backend/app/scenes/router.py** (104 lines) / **schemas.py** (112 lines)
- Admin and public routes. Add a user router (or a section) for `/api/scenes`. Settle `SceneResponse`: the phase-2 nullable id/name/category, `background_dim` and `customized` go away or get repurposed.

**src/backend/app/groups/application/scene.py** (407 lines), **router/scene.py** (112 lines), **infrastructure/media_acl.py** (32 lines)
- REMOVE. The token/lock/Core-update pattern in `application/scene.py` is a useful model for the library service.

**src/backend/app/groups/infrastructure/scenes_acl.py**, **visibility.py** (140–147), **application/circles.py** (256–338), **application/terms.py** (98, 288–407), **router/circles.py**, **router/terms.py**, **public_view.py** (287–295), **repository.py** (1178–1218), **models.py** (137–140, 186–196, 312–315, 345–355), **schemas.py** (1178–1215)
- Strip the phase-2 additions (`viewer_party_id` threading, owner columns, `_lock_template_change`/`_reset_to_group_scene`, custom CHECKs and columns). Pass the caller to `check_assignable`.

**src/backend/app/media/models.py**, **media/service.py**
- Remove the scene kinds and targets (45–46, 70–81, 90, 107–116; service 54, 80–105, 218–366, 386–457, 666–770). KEEP `lock_owner` (285–295). Keep `PROFILE_MEDIA_KINDS` only while the kinds stay; it is used in `users/router.py:117` and `organizations/router.py:128`.

**src/backend/alembic/versions/0119_custom_scene_columns.py**, **0120_scene_media.py**
- Delete them after a dev DB downgrade, and write a new 0119 for the owner column.

**src/backend/app/core/authorization_matrix.py**
- Remove row 85 (118–126). Add the `/api/scenes` rows right after row 84.

**src/backend/app/search/** (`search.py` 471–505, 512–522, 613, 726, 819–830; `infrastructure/scenes_acl.py`), **app/pages/organization_page.py** (115–121), **app/moderation/service.py** (~105–133)
- Collapse the own-avatar chains back to `scene_avatar(storage, avatar_key, background_key, fit)`. Remove the scene moderation labels unless they are repurposed for moderated user uploads.

**src/backend/app/organizations/slugs.py**
- Reserve `scenes` (parity test with the frontend).

### Primary Files (frontend / plugin)

**src/frontend/src/features/scenes/ScenePicker.tsx** (371 lines)
- Remove the custom option, editing, summary and actions. Add a „Moje sceny” block. Use `savedUnpublished` for a co-organizer's foreign private scene that is currently assigned.

**src/frontend/src/features/scenes/SceneEditorModal.tsx** (240), **SceneCustomizeControls.tsx** (183), **CustomSceneSummary.tsx** (79), `customScene.ts`, `sceneCopy.ts`, `useOrganizerScene.ts`, `organizerSceneKey.ts`, `invalidateSceneQueries.ts`
- REMOVE. `invalidateSceneQueries` is worth repurposing as the list of prefixes to invalidate after an own-scene edit. `SceneEditorModal` is a model for the host plumbing.

**src/frontend/src/features/scenes/SceneView.tsx** (132), **SceneAvatar.tsx** (93)
- KEEP. Decide what to do with the `SceneView` dim/pads.

**New:** `features/scenes/SceneLibraryView.tsx` (list), `features/scenes/SceneLibraryPluginPage.tsx` (editor host), `app/(public)/(panel)/scenes/{page,new/page,[id]/page}.tsx`, `hooks/useMyScenes.ts`, `api/scenes.ts` user calls.

**plugins/scenes/src/** (`main.tsx`, `domain.ts`, `TemplateListPage`, `TemplateEditPage`, `CustomizePage` (274), `SceneEditor`, `Stage`, `AvatarSection`, `BackgroundSection`, `FitControls`, `useSceneAutosave`, manifest)
- Remove the `/customize` route and the organizer calls. Parameterise the edit page by adapter. Add user library routes.

### Related Files

- **src/frontend/src/features/groups/GroupEditView.tsx**, **features/terms/TermEditForm.tsx**, **termDraft**, **AppDataContext**, **AddTermView**, **FirstTermStepperOrganizer**: remove `GroupSceneSection`/`TermSceneSection`/`ScenePick`, keeping only the picker.
- **src/frontend/src/features/admin/SettingsPage.tsx:232**: revert. The default picker must stay system-only.
- **src/frontend/src/plugins/PluginMessageHandler.ts** (52–73 `UPLOAD_IMAGE_RULES`), **extensionPoints.ts**, **PluginFrame**, **usePluginMessageHandler**: replace the group/term upload rule with `^/api/scenes/{uuid}/(background|avatar)$` (15 MB) and forward `onRouteChange`.
- **src/frontend/src/routing/paths.ts** (143–162 `PROTECTED_PREFIXES`), **reservedSlugs.ts**, **routeManifest** (PANEL), **panelPages.ts**, **features/account/AccountView.tsx** (46–50), **utils/appHelpers.ts:13** (`ACCOUNT_SUBVIEWS`): navigation and route plumbing.
- **src/frontend/src/api/media.ts**, **api/scenes.ts**: drop the scene kinds and organizer calls.
- **src/frontend/nginx.conf**, **nginx.Dockerfile**: `scene_uploads` zone and locations, and the `sceneCopy` copy step.
- **.maister/docs/project/architecture.md** (142, 586, 593, 595, 599–615, 1129–1140), **INDEX.md:23**, **CHANGELOG.md** (9–12), **plugins/CLAUDE.md**, **docs/feature-sceny-grupy.md** §10–12: replace phase-2 text with the library.
- **Standards from 14bdc5a**: keep and re-exemplify (party locks, bounded storage I/O, second-editor token, shared-with-plugin code, leaf query keys). Rewrite "Scene rows select both column sets".

---

## Current Functionality

Phase 1 (0115–0118): admin `scene_templates` are edited in the iframe plugin and served to the public via `GET /api/public/scene-templates`. Groups, terms and `app_settings` reference a template through RESTRICT FKs. One SQL rule, `effective_template_id` (term → group → admin default → none, ignoring `is_published`), drives rendering in groups, the organization page and search.

Phase 2 (0119–0120, 514546b) layered per-group/term customization on top of that:
- custom layout/fit/dim columns on groups/terms;
- `media` rows targeted at a group or term;
- copy-on-write of template images;
- the organizer API (row 85);
- a modal plugin editor (`/customize`);
- viewer-aware own-image visibility threaded through every read path.

### Key Components/Functions
- **effective_template_id / scene_columns** (`scenes/queries.py`): the single read-side resolution, kept as is.
- **published_or_current** (`scenes/queries.py`), called through **scenes_acl.check_assignable** from `circles.update_group`, `terms.create_term` and `terms.update_term`: the assignability gate. Today it does not know the caller.
- **service.create/update/_set_media** (`scenes/service.py`): validate before lock, settings `FOR SHARE` then template `FOR NO KEY UPDATE`, `updated_at` token → 409 „Ktoś inny zmienił tę scenę. Odśwież stronę.”, storage put `scenes/{id}/{slot}/{uuid}` w1600/w400, and old keys sent to the outbox (`OBJECTS_DELETE`).
- **TemplateListPage / TemplateEditPage / SceneAutosaveAdapter / useSceneAutosave** (plugin): the list and editor to parameterise.
- **ScenePicker** (frontend): category sections over `useSceneTemplates` (key `["scene-templates"]`, public endpoint).

### Data Flow
- **Editing:** plugin iframe → `hostApp` request/`uploadImage` (host allowlist) → `/api/...` → `service` (validation → lock → token check → update) → storage plus the outbox.
- **Rendering:** group/term/search/page queries join `scene_templates` via `effective_template_id`, then `scene_response_from_row`/`scene_avatar`, then `SceneView`/`SceneAvatar`.
- **Effect of the library:** an own scene flows through the same read path once assigned. Editing it changes every group/term that uses it, with no copying.

---

## Dependencies

### Imports (What This Depends On)
- `app.core` (principals, `get_profile_by_principal`, matrix), `app.db` (`mapped_transaction_conflicts`), `app.storage` (`ObjectStorage`, bounded timeouts), `app.outbox` (`OBJECTS_DELETE`), and parties (the FK target for the owner).
- Module boundary: `app.scenes` outside `infrastructure/` may import only core/db/storage/outbox/scenes. `_SCENES_IMPORTERS` caps the importers (`tests/test_module_boundaries.py:246–300`).

### Consumers (What Depends On This)
- **groups `scenes_acl`**: GET group, groups list, group terms, GET term, public term view, and the assignability checks.
- **groups `repository.py`**: organization page tiles.
- **search `scenes_acl` + `search.py`**: search tiles.
- **pages `organization_page.py`**: the organization layout.
- **settings**: the default scene and meeting avatar.
- **frontend**: ScenePicker (GroupEditView, AddTermView, FirstTermStepperOrganizer, TermEditForm), SettingsPage, SceneAvatar/SceneView in search tiles and on the group, term and organization pages.

**Consumer Count**: about 12 backend and frontend sites
**Impact Scope**: High. The scene columns are on every group, term, search and organization read, under strict statement budgets.

---

## Test Coverage

### Test Files
- **REMOVE**:
  - `test_custom_scene_migrations`
  - `test_scene_media` (move the `lock_owner` pinning test at :476 elsewhere first)
  - `test_scene_privacy` (its `customize_group`/`seed_scene_media` helpers are imported by `test_organizer_page_queries` and `test_term_scenes`, so fix those imports first)
  - `test_scene_resolution`
  - `test_scene_end_to_end`
  - `test_organizer_scene_api`
  - `test_scene_owner_rule`
- **REVERT hunks**:
  - `test_authorization_matrix` (row 85, ~665–706)
  - `test_media_moderation`
  - `test_media_migration` (114–145)
  - `test_media_organization`
  - `test_search_scenes`
  - `test_term_scenes`
  - `test_organizer_page_queries`
  - `SCENE_KEYS` in `test_group_scenes`/`test_scene_templates_api`
  - `test_scene_layout` (`validate_dim`)
- **CONSTRAINING**:
  - `test_search_scenes` / `test_search_api`: ≤7 statements, a constant count, key sets.
  - `test_organizer_page_queries`: `LAYOUT_BUDGETS` {LINKS 6, CLASSIC 14, SCHEDULE 13, EXCHANGE 14}, `GROUP_TERMS_BUDGET` 5.
  - `test_term_scenes`: query count.
  - `test_group_scenes`: published/unpublished/default/403 rules. Add own, foreign and current-foreign cases.
  - `test_scene_templates_api`: must stay system-only.
  - `test_scene_template_uploads`: the model for user upload tests.
  - `test_app_settings_api`: the default must be published. Add a case that rejects a user template.
  - `test_scene_migrations`, `test_module_boundaries`.
  - Key-set tests containing `scene_template_id`/`scene`: `test_public_term`, `test_group_access`, `test_term_pricing`, `test_circles_router`, `test_group_description`, `test_organizer_page`.
- **KEEP**: `test_storage_client`, `test_media_gates`.
- **Frontend**: ScenePicker (first option, roving tabindex, unpublished current), SceneAvatar, sceneLayout, searchTiles, SearchView, SettingsPage, `plugins.test.tsx` (upload allowlist), MobileDrawer `menu.main`, reservedSlugs, routeManifest PANEL list, `panelPages.ts`, `proxy.test.ts`.
- **Plugin**: `SceneEditor.test` (34–107), `useSceneAutosave` (60–226).

### Coverage Assessment
- **Test count**: dozens of scene-related backend and frontend tests. Coverage of the existing behaviour is good.
- **Gaps**:
  - owner-aware assignability;
  - foreign-scene 404;
  - leakage of user templates into the admin and public lists;
  - the settings default rejecting user templates;
  - delete-in-use;
  - the user upload allowlist rule;
  - the panel plugin host (route mirroring, single listener);
  - a migration test for the new 0119 (downgrade, then upgrade head).

---

## Coding Patterns

### Naming Conventions
- **Components**: PascalCase `*View.tsx` / `*Page.tsx` in `features/scenes/`, with thin route files in `src/app/(public)/(panel)/`.
- **Functions**: snake_case services (`create_template`, `check_assignable`) and camelCase hooks (`useMyScenes`).
- **Files**: backend `infrastructure/<other>_acl.py`; migrations `NNNN_<snake>.py`; tests `tests/test_<feature>.py`.

### Architecture Patterns
- **Style**: backend service/queries layers with Core updates, the `updated_at` optimistic token, validate before lock, and the outbox for storage deletes. Frontend: functional React, the routing facade only, `resolve…View()` state for multi-screen pages.
- **State Management**: TanStack Query hooks in `src/hooks/`. Mutations await invalidation of the resource prefixes (scene-bearing group/term/search/organization keys after an own-scene edit).

---

## Complexity Assessment

| Factor | Value | Level |
|--------|-------|-------|
| File Size | ~107 non-doc files to remove/revert, plus ~10–15 new | High |
| Dependencies | core/db/storage/outbox/parties, plugin SDK | Medium |
| Consumers | ~12 read/write sites | High |
| Test Coverage | Good on existing paths; library paths untested | Medium |

### Overall: Complex

A large removal across all layers, plus a new owner dimension on a widely read table, a new panel plugin host and new matrix rows, all under strict statement-count and order tests.

---

## Key Findings

### Strengths
- The single resolution rule (`effective_template_id`) means the read side needs almost no change for own scenes.
- The mature admin service and plugin editor (autosave, token 409, outbox cleanup) can be reused through an owner filter and an adapter.
- Everything from phase 2 is unreleased (CHANGELOG Unreleased), so removal has no production impact.

### Concerns
- Dev DBs are already at 0120.
- User images will bypass moderation unless a decision says otherwise.
- RESTRICT FKs block the deletion of assigned scenes.
- A private scene's images and name are exposed through PRIVATE group cards.
- The admin lists and the settings default could leak or accept user templates if the `owner IS NULL` filters are missed.

### Opportunities
- Phase-2 infrastructure (ModalSheet, trapFocus, the autosave adapter, bounded storage, `lock_owner`) carries over.
- Reverting the phase-2 owner-column chains in search and pages simplifies the read path.

---

## Impact Assessment

- **Primary changes**: `scenes/models.py`, `service.py`, `queries.py`, `router.py`, `schemas.py`; a new 0119 migration; `authorization_matrix.py`; groups `scenes_acl`, `circles.py`, `terms.py`; `ScenePicker.tsx`; new `/scenes` pages and host; plugin edit/list pages and `main.tsx`; `PluginMessageHandler` upload rules.
- **Related changes**: removal of every phase-2 file listed above; search/pages/moderation/media reverts; `routing/paths.ts`, reserved slugs on both stacks, AccountView menu, nginx, docs, CHANGELOG, plugin manifest re-registration.
- **Test updates**: delete 7 backend test files, revert about 10, and add owner/visibility/delete/upload/matrix/migration tests plus frontend picker, host and routing tests.

### Risk Level: Medium-High

Driven by the breadth of the removal, the dev-DB migration state, the statement budget tests, and the unresolved moderation, privacy and delete semantics. All of the work is pre-release, which lowers the production risk.

---

## Recommendations

1. **Order the work**:
   1. Downgrade every dev DB to 0118 (document this in the task).
   2. Remove phase 2 completely and get the suite back to the 14bdc5a-minus-phase-2 baseline. Move the `lock_owner` test first.
   3. Add the new 0119 (`owner_party_id`, FK parties, index, plus the chosen ON DELETE rule) with a downgrade/upgrade test.
   4. Backend owner routes and gates.
   5. Frontend picker and library pages.
   6. Plugin adapter.
   7. Docs and runbook.
2. **Gates**: one owner-aware predicate in `scenes/queries.py`, used by `check_assignable`. Admin list/get/put and public list use `owner IS NULL`. The settings default requires `owner IS NULL AND is_published`. User `_load`/`_lock` use `owner_party_id = caller`, returning 404 otherwise.
3. **Uploads**: reuse `_set_media` with the user path. Add the host allowlist rule and its test, and an nginx rate limit plus body size. Resolve moderation before the spec. The decision drives whether `media` gains a `scene_template_id` target.
4. **Delete**: recommended: block with 409 when the scene is referenced by any group, term or settings row. This keeps RESTRICT and adds no schema change. Stage both prefixes through the outbox on success.
5. **Picker**: an authenticated `useMyScenes` hook. „Moje sceny” first, then the „Systemowe” category sections. A current foreign private scene is shown through the `savedUnpublished` path.
6. **Panel host**: one `SceneLibraryPluginPage` with the guard, `resetSaveState`, `routeOf` → `replaceAddress`, and a single message listener. Add `onRouteChange` forwarding to `usePluginMessageHandler`. Make a full-height layout exception.
7. **Budgets**: run `test_search_scenes`, `test_organizer_page_queries` and `test_term_scenes` early, so that no added join breaks the statement counts.

---

## Next Steps

Invoke the gap-analyzer with this report. Raise the open decisions with the user (in Polish, per memory) before the specification:
- moderation of user scene images;
- privacy of images in PRIVATE groups;
- delete semantics (block vs detach);
- mcp scope;
- whether the list page is native or framed.
