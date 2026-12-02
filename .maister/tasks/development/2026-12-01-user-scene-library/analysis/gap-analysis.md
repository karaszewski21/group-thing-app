# Gap Analysis: Sceny grupy, faza 3 — user scene library

## TL;DR
- Users have no scenes of their own today. Phase 2 (514546b, unreleased) customizes each group or term instead. The library replaces it with user-owned rows in `scene_templates` (`owner_party_id`, NULL = system). The read path (`effective_template_id`) needs no change.
- The gaps are on the write side: owner-aware assignability, a user `/api/scenes` CRUD/upload/delete-with-detach API, system-only filters on the admin, public and settings paths, a panel full-page plugin host, picker sections, navigation, and removing about 107 phase-2 files.
- Migrations: replace the unreleased 0119/0120 with a new `0119` (owner column, plus groups/terms FK → `ON DELETE SET NULL` if decision I-1 is accepted). Every dev DB must `alembic downgrade 0118` first.
- Risk: Medium-High, from the breadth of the change, not from production exposure. Effort: High. 2 critical and 8 important decisions are open.

## Key Decisions
- **The library lives in `scene_templates` with nullable `owner_party_id`, not in a new table.** One resolution rule and one `scene_columns` select keep the search (≤7 statements), organization-page and term statement budgets unchanged.
- **Phase-2 removal is total.** Remove every scene media kind/target, the custom columns, the row-85 API, `/customize`, `SceneEditorModal` and the viewer-aware owner columns (clarifications: no moderation, no PRIVATE image gate). Keep only the generic improvements listed under "Removal Plan → Keep".
- **Replace migrations rather than stack on them.** Delete 0119/0120 and write a fresh `0119` with `down_revision = "0118"`. Nothing released depends on them, and the 0120 downgrade already stages the scene files for deletion through the outbox.
- **The owner comes only from the principal.** A foreign scene answers 404 on every `/api/scenes/{id}` route, as for locations and wants.
- **Admin, public and settings paths stay system-only.** They filter on `owner_party_id IS NULL`. The settings default requires `owner IS NULL AND is_published`.
- **Characteristics.** No reproducible defect (this is a feature change). It modifies existing code, creates new entities (user-owned scenes, new routes and pages), involves data operations (full CRUD plus assign and detach), and is UI-heavy.

## Open Questions / Risks
- **Silent dev-DB mismatch:** a dev DB stamped at the *old* `0119` (custom columns applied, 0120 not) is read by Alembic as the *new* 0119 already applied. The owner column is then missing, with no error at upgrade time. Mitigation: before pulling, run the detection query (below) and the mandatory `downgrade 0118`.
- **No way to remove an abusive image:** unmoderated public uploads by any logged-in user were accepted by the owner. Without admin visibility (I-3) the only recourse is SQL.
- **Detach on delete changes other organizers' groups:** owner A deleting a scene used in a co-organized group changes how that group looks for co-organizer B (accepted in clarifications; the confirm shows the count).
- **Statement budgets:** `test_search_scenes`, `test_organizer_page_queries` (LAYOUT_BUDGETS) and `test_term_scenes` must pass after the revert. The revert removes joins, so the risk is low, but run these tests first.
- **Matrix-order tests:** the new rows go right after row 84, with nothing new after row 69 except the e-mail rows and the catch-all. Row 85 is freed and its number can be reused.
- **Plugin deploy:** the manifest is re-registered per environment (`PUT /api/plugins/scenes/manifest`). The SDK bundle must be rebuilt if the context shape changes. nginx `scene_uploads` is retargeted to `/api/scenes/*/(background|avatar)`.
- **Slug `scenes`:** run the collision query before reserving it on both stacks.

## Summary
- **Risk Level**: Medium-High. It is wide and cross-cutting, but nothing is released.
- **Estimated Effort**: High. About 107 files to remove or revert, plus about 15–20 new or changed files.
- **Detected Characteristics**: modifies_existing_code, creates_new_entities, involves_data_operations, ui_heavy

## Task Characteristics
- Has reproducible defect: no
- Modifies existing code: yes
- Creates new entities: yes (user-owned scene rows, `/api/scenes`, `/scenes` pages)
- Involves data operations: yes
- UI heavy: yes

## Gaps Identified

### Missing Features
- **Scene ownership.** `SceneTemplate` (`app/scenes/models.py`) has no owner column, so every row is a system template.
- **User scene API.** Only `/api/admin/scene-templates(/.*)?` exists (matrix row 84, ADMIN) and the public `/api/public/scene-templates`. There is no `/api/scenes` route and no matrix row for one.
- **Scene DELETE.** No template can be deleted today (phase 1: "no DELETE"). The groups/terms FKs are `ondelete="RESTRICT"` (0116:53), and so is the app_settings FK (0118:62).
- **Usage count.** No read returns "how many groups/terms use this scene", which the delete confirm needs.
- **`/scenes` pages.** The native list, `/scenes/new` and `/scenes/[id]` do not exist. `scenes` is not in `PROTECTED_PREFIXES`, the reserved slugs or the PANEL route manifest.
- **Panel full-page plugin host.** Today plugins are framed in the admin `PluginPageRoute` (with route mirroring through `PluginHost.onRouteChange`) or in the phase-2 modal. `usePluginMessageHandler` does not forward `onRouteChange`, and `PluginFrame` sets `src` only once.
- **The plugin's own-scene mode.** The plugin routes are `/`, `/templates/:id` and `/customize` (`plugins/scenes/src/main.tsx:31–33`). Nothing edits a scene under `/api/scenes/{id}`.
- **Upload allowlist.** `PluginMessageHandler.UPLOAD_IMAGE_RULES` allows the admin and phase-2 group/term paths, not `^/api/scenes/{uuid}/(background|avatar)$`.
- **Navigation entry.** Neither `AccountView` nor `ACCOUNT_SUBVIEWS` has „Moje sceny”.

### Incomplete Features
- **`published_or_current`** (`scenes/queries.py:245`) checks only `is_published OR id = current`. It must become `(owner IS NULL AND is_published) OR owner_party_id = caller OR id = current`, and `check_assignable` must receive the caller's party id from `circles.update_group:331`, `terms.create_term` and `terms.update_term`.
- **`list_published_templates`, the admin `list_templates`/`get`/`update`/`set_*`, and `lock_published`** (used by the settings default) have no owner filter. User rows would leak into them, or be accepted by them.
- **`ScenePicker`** shows only the system category sections. It needs a „Moje sceny” block, an authenticated `useMyScenes` and a foreign-current entry (a co-organizer's private scene that is already assigned).
- **`SceneTemplate.name` / `organizer_role`** are admin-only today, so no text moderation was needed. Once users write them, `organizer_role` renders publicly.

### Behavioral Changes Needed
- **The group and term edit forms:** from „custom scene” editing (SceneCustomizeControls, CustomSceneSummary, the modal) to picking from the library only.
- **`SceneResponse`:** from the phase-2 shape (nullable id/name/category, `background_dim`, `customized`) back to the phase-1 shape. Decide whether to add `owned_by_me`/`is_own`; see I-6.
- **The `scene.editor` extension point:** from the phase-2 modal at `/customize` to the panel library editor (C-2).

## Removal Plan (phase 2, commit 514546b)

**Remove entirely**
- Backend:
  - `groups/application/scene.py`, `groups/router/scene.py`, `groups/infrastructure/media_acl.py` and `scenes/infrastructure/media_acl.py`;
  - in `scenes/queries.py`: `owner_scene_columns`/`term_owns_scene`/`_owner`/`_visible` and the owner rule;
  - the media scene kinds/targets (`media/models.py`, `media/service.py` scene paths) and the scene moderation labels in `moderation/service.py`;
  - matrix row 85;
  - the phase-2 columns, CHECKs and tokens in groups/terms `models.py`/`schemas.py`, and the `viewer_party_id` threading in `visibility.py`/`public_view.py`/`repository.py`/`circles.py`/`terms.py`;
  - the own-avatar chains in `search/search.py` and `pages/organization_page.py`;
  - migrations 0119/0120.
- Frontend:
  - `SceneEditorModal`, `SceneCustomizeControls`, `CustomSceneSummary`, `customScene.ts`, `useOrganizerScene.ts`, `organizerSceneKey.ts`;
  - `GroupSceneSection`/`TermSceneSection`/`ScenePick` in the edit and add forms;
  - the media.ts scene kinds and the organizer calls in `api/scenes.ts`;
  - the `SettingsPage:232` change.
- Plugin: the `/customize` route and `CustomizePage`.
- nginx: the 120 s timeouts on the group/term scene routes.
- Tests: `test_custom_scene_migrations`, `test_scene_media`, `test_scene_privacy`, `test_scene_resolution`, `test_scene_end_to_end`, `test_organizer_scene_api` and `test_scene_owner_rule`. Before deleting them:
  - move the `lock_owner` pinning test (`test_scene_media:476`) to another file;
  - re-home the `customize_group`/`seed_scene_media` imports in `test_organizer_page_queries`/`test_term_scenes`.

**Revert hunks**
- Backend tests: `test_authorization_matrix` (row 85), `test_media_*`, `test_search_scenes`, `test_term_scenes`, `test_organizer_page_queries`, the `SCENE_KEYS` sets and `test_scene_layout` (`validate_dim`).
- Key-set tests carrying `scene`: `test_public_term`, `test_group_access`, `test_term_pricing`, `test_circles_router`, `test_group_description` and `test_organizer_page`.

**Keep (generic improvements; see decision I-7)**
- `media/service.lock_owner`;
- bounded storage client timeouts;
- the ModalSheet/trapFocus/UnsavedChangesDialog improvements;
- `usePluginMessageHandler` `onSaveState`;
- `SceneAutosaveAdapter` + the `useSceneAutosave` 409 rule;
- `FitControls`;
- `invalidateSceneQueries`, repurposed as the prefix list to invalidate after an own-scene edit or delete;
- the `scene.editor` type plumbing (C-2);
- the nginx `scene_uploads` zone, retargeted.

Decide separately:
- the `sceneCopy.ts` copy step in `nginx.Dockerfile` (keep only if the plugin still imports it);
- `SceneView` dim/pads (drop dim if `background_dim` goes).

**Standards from 14bdc5a**
- `models.md` §"second-editor token" uses the removed `Group.scene_updated_at` as its example. Re-exemplify it, or drop it if no second editor remains. The library has a single editor on `scene_templates.updated_at`, so that example goes.
- `queries.md` §"Scene Rows Select Both Column Sets": REWRITE. `owner_scene_columns` is gone, so it reverts to "every row selects `scene_columns(...)`".
- `data-fetching.md` leaf-module example (`organizerSceneKey.ts`): give it a new example, or point it at the module that will hold the own-scenes key.
- `error-handling.md` "scene routes: 120 s": update it to the actual library upload routes, or drop it if the bounded timeouts are enough.
- `components.md` "Code shared with plugins/scenes": names `sceneCopy.ts`. Update it if that file is removed.
- `queries.md` party `FOR NO KEY UPDATE`: still valid.

## User Journey Impact Assessment

| Dimension | Current (phase 2) | After | Assessment |
|-----------|-------------------|-------|------------|
| Reachability | Scene editor reachable only from the group/term edit form (modal) | `/scenes` from the Account menu, plus the picker link (I-5); `/scenes/new` and `/scenes/<id>` from the list | ✅ if the picker link is added; ⚠️ if only the Account menu |
| Discoverability | 7/10 (inline in the edit form) | 5/10 Account menu only; 8/10 with the picker's „Moje sceny” block + „Utwórz własną scenę” link | +1 with I-5, −2 without |
| Flow Integration | Edit in place, scoped to one group | Create once, reuse; but creating while editing a group means leaving the form | ⚠️ the round trip from form → creator → back needs a return path (I-5) |
| Multi-Persona | Organizer only | Any logged-in user creates; organizers assign; co-organizers see a foreign current scene read-only; members/guests see it rendered | ✅ with the foreign-current picker entry (I-2) |

**Personas**
- **Organizer, creating:** Account → „Moje sceny” → „Nowa scena” → plugin creator. `new` POSTs a scene first, then the host `replaceAddress`es to `/scenes/<id>`, and autosave runs. Return to the group edit form and pick the scene under „Moje sceny”.
- **Organizer, editing:** `/scenes/<id>`. Every group or term using the scene changes. The host invalidates the scene-bearing query prefixes (groups, terms, search, organization, my-scenes).
- **Organizer, deleting:** the delete is done in the native list (or the editor header). The confirm uses `ConfirmDeleteDialog` with `tone` and the count („Używana w N grupach i M terminach”); then the delete detaches the scene.
- **Co-organizer** of a group that uses A's scene: the picker shows it as the current entry („Scena współorganizatora”), selectable to keep but not editable. They cannot pick it for other groups. If A deletes it, the group falls back.
- **Member/guest:** no change. The scene renders through the existing path. A user scene's images are public like an admin template's (accepted).
- **Admin:** unchanged system list. Whether admins see user scenes is decision I-3.

## Data Lifecycle Analysis

### Entity: User scene (`scene_templates` row with `owner_party_id`)

| Operation | Backend | UI | Access | Status |
|-----------|---------|-----|--------|--------|
| CREATE | MISSING. Only admin `create_template` (`scenes/router.py:45`) exists; it can be reused with the owner | MISSING. The plugin `TemplateEditPage` exists for admins only | MISSING. No `/scenes/new` route or menu entry | ❌ |
| READ (own list/detail) | MISSING. The admin list/get is not owner-scoped | MISSING. No `SceneLibraryView`; ScenePicker has no own section | MISSING. No `/scenes` | ❌ |
| READ (rendered on a group/term) | EXISTS. `effective_template_id` ignores the owner | EXISTS. `SceneView`/`SceneAvatar` | EXISTS | ✅ |
| UPDATE (fields, layout, images) | MISSING for users; admin `update_template`/`set_background`/`set_avatar`/`clear_avatar` are reusable with an owner filter | Plugin editor (admin mode only) | MISSING. No `/scenes/<id>` host; no upload allowlist rule | ❌ |
| DELETE | MISSING. No DELETE exists for any template; RESTRICT FKs | MISSING | MISSING | ❌ |
| ASSIGN (group/term) | PARTIAL. `check_assignable` exists but is not owner-aware | PARTIAL. The picker has no „Moje sceny” | EXISTS. Edit/add forms | ⚠️ |
| DETACH (on delete) | MISSING. FK RESTRICT | — | — | ❌ |

**Completeness**: about 20% for the library entity (only rendering exists). Every operation is planned within scope, so there is no orphan by design once the spec covers them. The decisions below exist to keep the spec from shipping CREATE without a list, or delete without a count.
**Orphaned Operations (current)**: none in production; phase 2 is being removed whole.
**Orphan risk to guard in the spec**:
- CREATE without READ: `/scenes/new` without the list or picker section.
- UPDATE without discoverability: no link from the picker.

**Missing touchpoints**:
- the Account menu entry;
- the picker „Moje sceny” block and create link;
- the delete confirm count;
- the admin view of user scenes (I-3).

### Images and outbox
- Upload: the plugin calls `uploadImage`; the host allowlist checks `^/api/scenes/{uuid}/(background|avatar)$` (15 MB) before the request. The upload reuses `service._set_media`: storage `scenes/{id}/{slot}/{uuid}` w1600/w400, with the old prefix staged as an `OBJECTS_DELETE` outbox row in the same transaction.
- Delete: stage both `background_media_key` and `avatar_media_key` prefixes (the `rendition_keys` lists) in the outbox, in the same transaction as the row delete. This follows the migrations standard on storage-backed rows.
- Downgrade of the new 0119: see the migration strategy.

## Migration Strategy (recommendation)

1. **Dev DB first, before pulling the removal commit.** Run `docker compose run --rm --no-deps backend alembic downgrade 0118`, or `uv run alembic downgrade 0118` locally. The 0120 downgrade stages the scene media files for deletion and deletes the scene media rows; the 0119 downgrade drops the custom columns. Run the backend once afterwards with the outbox processing, so the staged deletes run.
2. **Detection query**, to put in the task notes. Run it before switching branches:
   ```sql
   SELECT version_num FROM alembic_version;
   SELECT count(*) FROM information_schema.columns
    WHERE table_name IN ('groups','terms') AND column_name LIKE 'custom_%';
   ```
   A non-zero count means the DB is at the old 0119/0120. Downgrade with the old code still checked out. If the files are already gone, check out 514546b temporarily to downgrade, or restore a dump.
3. **Delete** `0119_custom_scene_columns.py` and `0120_scene_media.py`. **Add** `0119_user_scene_library.py` (`revision="0119"`, `down_revision="0118"`):
   - `scene_templates.owner_party_id UUID NULL`, with `fk_scene_templates_owner_party_id_parties` (no ON DELETE action, like locations; account deletion does not exist yet, so note it as a future obligation like `wants.seeker_party_id`) and `ix_scene_templates_owner_party_id`;
   - if I-1 = SET NULL, recreate `fk_groups_scene_template_id_scene_templates` and `fk_terms_scene_template_id_scene_templates` with `ON DELETE SET NULL` (`SET LOCAL lock_timeout = '5s'`; `NOT VALID` + `VALIDATE CONSTRAINT` is optional at this table size). The `app_settings` FK stays RESTRICT, because the default is always a system template, and system templates have no DELETE.
   - **Downgrade (guarded):** refuse while `SELECT count(*) FROM scene_templates WHERE owner_party_id IS NOT NULL` > 0, naming the recovery path (restore the pre-0119 dump, or delete the user scenes through the API first). Then restore the RESTRICT FKs and drop the index, the FK and the column. An unguarded downgrade would silently turn user scenes into unpublished system templates that are still assigned, which is worse than refusing.
   - Add a downgrade-then-upgrade-head test, plus a refusal test that restores head in `finally` (per the backend testing standard).
4. **Runbook (`architecture.md`):** `pg_dump` first; no image-only rollback past 0119; the guard count above; backend + web + nginx + plugin deployed together; re-register the manifest; run the `scenes` slug-collision query; keep the `downgrade 0118` dev note until 0119 is released.
5. **Why not stack 0121 on top of 0120:** it would ship two dead schema revisions and an undo migration for features never released. Reusing 0119 is safe because nothing released references it; the only cost is the dev-DB step above.

## Issues Requiring Decisions

### Critical (Must Decide Before Proceeding)
1. **C-1 Co-organizer access to another organizer's scene in a shared group.** A assigns their private scene to group G, which B co-organizes.
   - Options:
     - (A) B sees it as the current scene in the picker, can keep or replace it, cannot edit it or reuse it elsewhere, and sees its name only.
     - (B) Once assigned to a group, the scene becomes usable and editable by all of that group's organizers.
     - (C) Block assigning an own scene to a group with other organizers.
   - Recommendation: (A). It matches "own scenes private (others see them only where used)" and the current-id exception in `check_assignable` already supports it. (B) breaks the ownership model and editing; (C) blocks a normal use case.
2. **C-2 Plugin extension point for the panel editor.**
   - Options:
     - (A) Repurpose `scene.editor` (added in phase 2 and unreleased; already in `ExtensionPointType`, the PluginFrame map and the manifest), with the path changed from `/customize` to the library editor routes (`/mine/new`, `/mine/:id`).
     - (B) Add a new point `scene.library` and delete `scene.editor`.
     - (C) Reuse `menu.main` with a non-admin path.
   - Recommendation: (A). It needs the fewest new names and keeps the existing test and type plumbing. (C) would put the plugin into the admin menu (`menu.main` „Sceny”) for everyone.
   - Either way, the host must forward `onRouteChange`, and the manifest needs re-registration per environment.

### Important (Should Decide)
1. **I-1 How the detach on delete is implemented.**
   - Options:
     - (A) The new 0119 changes the groups/terms FKs to `ON DELETE SET NULL`; the service locks the template (`FOR UPDATE`), stages the files and deletes the row.
     - (B) Keep RESTRICT; the service runs `UPDATE groups/terms SET scene_template_id = NULL WHERE …` under the template lock, then deletes.
   - Default: (A).
   - Rationale: it is atomic in the database, and a concurrent assign that loses the race fails on the FK and is mapped to 409/400. (B) duplicates FK semantics in code and must cover soft-deleted groups too. Neither bumps `groups.updated_at`; a stale edit form that resubmits the deleted id gets the "scene unavailable" 400, which is acceptable.
2. **I-2 mcp scopes on `/api/scenes`.**
   - Options:
     - (A) Login only: `GET` READ, `POST/PUT/DELETE` EDIT (like wants, points and e-mail preferences).
     - (B) Also `mcp:read`/`mcp:edit` (like locations).
   - Default: (A).
   - Rationale: the editor is an interactive plugin using the login token, and no MCP use case exists. The rows go right after row 84 (row number 85 reused), ordered before the catch-all and outside the "nothing after 69" constraint.
3. **I-3 Admin visibility of user scenes.**
   - Options:
     - (A) None. The admin list stays system-only; abuse is handled by SQL plus a runbook note.
     - (B) A read-only admin list of user scenes with a takedown (delete and detach) action.
     - (C) Admins can edit user scenes in the plugin.
   - Default: (A) for this task, recording (B) as a follow-up.
   - Rationale: no moderation was chosen and the scope is already large. Flag that unmoderated public images by any user have no in-app takedown until (B) exists.
4. **I-4 Text moderation of `name` and `organizer_role`.**
   - Options:
     - (A) Add `TextField.SCENE_NAME` + `SCENE_ORGANIZER_ROLE` and run `check_text` (+ `ensure_no_contact_info`) on user create/update, before the lock.
     - (B) No text check (as for admin).
   - Default: (A).
   - Rationale: `organizer_role` renders publicly on every group and term using the scene, and the name is shown to co-organizers. Text checks already exist for group, event and want names. This is separate from the image "no moderation" decision, so confirm it with the owner.
5. **I-5 Return path from the picker to the creator.**
   - Options:
     - (A) The picker shows „Moje sceny” plus a „Utwórz własną scenę” link to `/scenes/new` guarded by `useNavigationGuard`, with no return; the user comes back manually.
     - (B) The LocationPicker pattern: drafts in `AppDataContext` and `/scenes/new?return=…` that returns with `replace` and preselects the new scene.
     - (C) No link; the Account menu only.
   - Default: (A).
   - Rationale: it raises discoverability to about 8/10 at little cost. (B) needs drafts for group edit, term edit, add term and the first-term stepper (only some exist), which is significant extra scope. (C) leaves discoverability at 5/10.
6. **I-6 Per-user scene limit.**
   - Options: (A) cap 20 own scenes, 409 Polish message, as the wants 30-cap; (B) no cap.
   - Default: (A).
   - Rationale: these are unmoderated public uploads with up to 2 image slots each, and the nginx rate limit alone does not bound storage. The exact number is the owner's call.
7. **I-7 What to keep from the phase-2 generic improvements.**
   - Options:
     - (A) Keep the "Keep" list above: `lock_owner` (still used by profile media), bounded storage timeouts, the ModalSheet/trapFocus/UnsavedChangesDialog fixes, `onSaveState`, `SceneAutosaveAdapter` + the 409 rule, FitControls, the `invalidateSceneQueries` idea, `scene.editor` plumbing (per C-2) and the `scene_uploads` zone; drop `background_dim`/`SceneView` dim and the 120 s timeouts.
     - (B) A full revert to 14bdc5a-minus-phase-2, re-adding what is needed later.
   - Default: (A).
   - Rationale: these pieces fix real bugs or are needed by the library editor. A full revert means redoing them.
8. **I-8 Replace 0119/0120 vs a new revision on top.**
   - Options: (A) delete both and write a new `0119` (the dev-DB downgrade is mandatory); (B) keep them and add `0121` that drops the phase-2 schema and adds the owner column.
   - Default: (A).
   - Rationale: both are unreleased, and (B) ships dead revisions plus an undo migration. Add the detection query to the task notes so that no dev DB silently ends up on the old 0119.

## Recommendations
- **Order of work:**
  1. Run the dev-DB downgrade and record it.
  2. Remove phase 2 and get back to a green baseline (move the `lock_owner` test first).
  3. Write the new 0119 and its tests.
  4. Backend gates: one owner-aware predicate in `scenes/queries.py`, system-only filters on the admin, public and settings paths, caller threading in `check_assignable`.
  5. The `/api/scenes` router and matrix rows.
  6. Frontend picker and list.
  7. The panel plugin host and plugin mode.
  8. Docs, runbook, standards and CHANGELOG.
- **Tests to add:**
  - own, foreign and current-foreign assignability;
  - foreign-scene 404 on get/put/upload/delete;
  - user rows absent from the admin and public lists;
  - the settings default rejecting a user template;
  - delete detaching a term (falls back to the group scene) and a group (falls back to the admin default), plus the outbox rows;
  - the usage count;
  - the cap 409;
  - the migration down/up and guarded refusal;
  - the matrix order;
  - the frontend upload allowlist, the picker sections and the host route mirroring, with the reserved-slug and PROTECTED_PREFIXES parity tests.
- **Statement budgets:** run `test_search_scenes`, `test_organizer_page_queries` and `test_term_scenes` immediately after the revert.

## Risk Assessment
- **Complexity Risk:** High. The removal spans about 107 files across 4 stacks, together with a new owner dimension and a new host.
- **Integration Risk:** Medium. There are plugin SDK/manifest/nginx deploy steps and a panel full-height layout exception; `onRouteChange` forwarding is missing today.
- **Regression Risk:** Medium. It comes from the statement-budget and key-set tests on group/term/search/organization reads, and from user rows leaking into system lists if a filter is missed. Production risk is low because nothing in phase 2 is released.
