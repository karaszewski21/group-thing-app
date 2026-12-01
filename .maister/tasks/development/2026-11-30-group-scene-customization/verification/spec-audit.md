# Spec audit: group scenes phase 2 (pre-implementation)

## TL;DR
Verdict: **fail (fixable)**. The spec is well grounded: nearly every file, function, matrix row, migration number and component it names exists and behaves as it assumes. Four gaps would still break the feature or lose data if built exactly as written.
Counts: **critical 1 · high 3 · medium 6 · low 9**.
Top issue: after the editor's copy-on-write, the term edit form's draft still holds `sceneTemplateId: null`. The next „Zapisz” sends `scene_template_id: null`, which triggers the R6.3 full reset and deletes the term's customization and images.

## Key Decisions
- The copy-on-write/draft interaction is rated **critical**. It is a silent data loss on an ordinary path (customize a term, close the modal, edit the date, save), and it breaks AC 19.
- The missing SDK context-parser change and the wrong invalidation keys are rated **high**. Each one, built as written, stops a core acceptance criterion (the plugin cannot know its target; AC 22's "term page without reload").
- Settled decisions were not re-opened: endpoints in `app/groups`, the media target columns, the `scene_updated_at` token, the modal listener, `/customize`, and „Gotowe” in the host. The findings only point out where the spec text fails to carry these decisions through.

## Open Questions / Risks
- Should a DELETE of a background or avatar on an **inheriting** term do the copy-on-write and then remove the image (see M3)? Today the spec makes it a no-op, but the editor shows a working „Usuń tło” button for the inherited image.
- A takedown does not reach the copies that copy-on-write made. The moderation label cannot tell a group's row from a term's (M6). This needs an owner decision or an accepted-risk entry.
- PRIVATE own images are stored as **public-read** objects. Gating applies only to API responses (L5). This is acceptable but not recorded.

---

## Critical

### C1. Term edit draft is not re-seeded after copy-on-write or restore, so the next „Zapisz” fully resets the term
- **Spec:** R5.10 (copy-on-write pins `terms.scene_template_id`), R6.3 (`scene_template_id: null` on an owning term is a full reset that deletes images), R11.3, R11.5 („the draft records the reset”), R12.5 (on close: invalidate and `load({silent:true})`).
- **Evidence:**
  - `src/frontend/src/features/terms/TermEditForm.tsx:120`: `if (draft.sceneTemplateId !== term.scene_template_id) patch.scene_template_id = draft.sceneTemplateId;`
  - `src/frontend/src/features/panel/AppDataContext.tsx:188-190`: `termEdit` is "seeded once per term" and kept across reloads.
  - `src/frontend/src/features/terms/termDraft.ts:40`: the draft is seeded from `term.scene_template_id`.
  - `TermEditForm` gets a fresh `term` prop after `load({silent:true})` (doc comment at lines 23-27), but the draft does not change.
- **Gap:**
  1. An inheriting term starts with draft `null`.
  2. The organizer opens „Dostosuj dla tego terminu”. The first autosave pins the template (for example „Boisko”).
  3. The modal closes. The `term` prop now has `scene_template_id = Boisko`, while the draft still has `null`.
  4. Any later „Zapisz” sends `scene_template_id: null`.
  5. Per R6.3, that wipes the layout, fit/dim and own images.

  The same happens after a term-level „Przywróć szablon” (the term keeps its pinned template) whenever the draft was seeded before the pin. R11.3 also never says what template id the customized option „Ten termin ✓ Dostosowano” stands for in the draft.
- **Fix:** Specify that the term draft's scene field follows the saved value unless the organizer explicitly picked a different option. Either:
  - re-seed `draft.sceneTemplateId` from the refreshed term when the modal closes and after `restore()`, keeping any explicit user pick or reset flag; or
  - have the „Ten termin ✓ Dostosowano” option map to the term's current saved id, and send `scene_template_id: null` only when the explicit „Jak w grupie” reset flag is set.

  Add a Vitest case: customize via the modal (mocked copy-on-write response pins an id), close, change the description, save, and assert `scene_template_id` is absent from the PATCH.

## High

### H1. The plugin SDK context parser drops `target`/`id`, so `/customize` cannot learn its target
- **Spec:** R12.2 changes only `plugin-sdk/types.ts` and `plugins/sdk.ts`. R13.2 says „They read `target` and `id` from `getContext()`”.
- **Evidence:** `src/frontend/src/plugin-sdk/context.ts:11-24` builds the returned `PluginContext` from an explicit field list (`pluginId`, `pluginName`, `hostOrigin`, `productId`). Any other key in the JSON is discarded. `PluginFrame.tsx:24-32` does pass `contextData` through, but the plugin never sees it.
- **Fix:**
  - Add `plugin-sdk/context.ts` to R12.2 (parse and type-check `target ∈ {group, term}` and `id`).
  - Note that the SDK bundle (`public/assets/plugin-sdk.js`, `build:sdk`) is rebuilt and shipped with web and nginx.
  - Add an SDK unit test for the parser.

### H2. The invalidation list after close and restore names keys that do not exist and misses the term page's key
- **Spec:** R11.1 and R12.5 say: invalidate „`organizer-scene`, term, group-terms and search”. AC 22 says the term page and tiles update without a reload.
- **Evidence:**
  - The term page scene comes from `group.term?.scene`, i.e. the access query: `src/frontend/src/features/terms/blocks/TermVisualization.tsx:48`, key `GROUP_ACCESS_KEY = "groupAccess"` (`hooks/useTermAccess.ts:7`).
  - The group-terms keys are `"groupTerms"` (`hooks/useNearestGroupTerm.ts:4`) and `"organizationGroupTerms"` (`hooks/useOrganizationGroupTerms.ts:6`).
  - The group key is `"group"` (`hooks/useGroupDetails.ts:11`, not exported).
  - The term key is `"term"`, and search is `"search"`.
- **Fix:** List the exact prefixes: `organizer-scene`, `term`, `groupAccess`, `groupTerms`, `organizationGroupTerms`, `group`, `search`, plus `load({silent:true})`. Export the constants that are needed, and pin the list in the `SceneEditorModal` test.

### H3. Adding the scene kinds to `MediaKind` opens them on the profile and organization upload routes
- **Spec:** R3.1 (enum gains the kinds) and R3.6 („A scene kind requires a target”), with no error contract and no route change.
- **Evidence:** both upload routes take the enum straight from the query string:
  - `src/backend/app/users/router.py:107-119` `upload_my_media(kind: MediaKind, …)`
  - `src/backend/app/organizations/router.py:116-135` `upload_organization_media(kind: MediaKind, …)`

  `?kind=SCENE_BACKGROUND` would reach `upload_media` without a target. Depending on where the check sits, it either:
  - processes and puts both files before failing; or
  - inserts and hits `ck_media_scene_target` → `IntegrityError` → 500.
- **Fix:**
  - Restrict those routes to the profile kinds (a separate `ProfileMediaKind` enum, or an explicit allowlist that returns a Polish 400).
  - Make `upload_media` reject a scene kind without a target, and a profile kind with one, with a 400 **before** `db.rollback()`/processing.
  - Add one test per route.

## Medium

### M1. Esc and the focus trap do not work while focus is inside the plugin iframe
- **Spec:** R12.5 („Gotowe, ✕, Esc and the overlay all call one guarded close”) and standards/frontend/accessibility.md (the `aria-modal` sheet traps Tab).
- **Evidence:** `components/shared/ModalSheet.tsx:47-55` handles Esc and Tab in the dialog's `onKeyDown`. Key events inside a cross-document iframe do not bubble to the host, so Esc does nothing while the organizer works in the editor. Tab leaves the iframe to whatever follows it in the host document, which may be outside the sheet.
- **Fix:** Say explicitly which of these apply:
  - Esc works only from host chrome (an accepted limitation); or
  - the plugin forwards Esc through an SDK message (which needs an SDK change and so contradicts "no SDK payload change"); and
  - focus sentinels before and after the iframe keep Tab inside the sheet.

  Adjust AC 22 accordingly.

### M2. Copy-on-write files are orphaned when the surrounding transaction fails
- **Spec:** R3.7 (`copy_scene_media` „cleans up on failure”, its own failure only), R5.8/R5.10 (copy-on-write inside `on_locked`, then the slot preparation and commit).
- **Evidence:** `src/backend/app/media/service.py:351-357`. The `except` in `upload_media` deletes only the new upload's `keys`. A copy made in `on_locked` and then rolled back loses its files, for example when:
  - `_prepare_slot` raises the duplicate 409 because the upload equals the just-copied group image;
  - the commit hits `40001`/`40P01` under `mapped_transaction_conflicts`;
  - the PUT path's Core update or commit fails.

  The copied objects stay in storage with a public ACL.
- **Fix:** Have `copy_scene_media` return the copied keys, and make every scene write delete them on rollback (or stage them for deletion in a separate transaction). Alternatively, run the duplicate check before the copy. Add a test: a duplicate upload on an inheriting term leaves no new objects.

### M3. DELETE background/avatar on an inheriting term is a no-op, but the editor offers it
- **Spec:**
  - R5.9 „A DELETE on an inheriting term makes no copy and changes nothing.”
  - R5.4 says an inheriting term's GET returns the group's APPROVED images.
  - R13.5/R13.6 show „Usuń tło” and „Użyj tła sceny” whenever an image is present.
  - AC 18: „„Użyj tła sceny” returns to the background.”
- **Gap:** On „Dostosuj dla tego terminu” with a group that has its own avatar, „Użyj tła sceny” does nothing (it returns 200 with the same state). The organizer cannot remove the inherited image for this term only. This also departs from the „first change copies the group's scene” wording (R11.3 info box).
- **Fix:** Pick one:
  - DELETE on an inheriting term does the copy-on-write, then deletes that kind (only `DELETE …/custom` stays a no-op); or
  - the plugin hides the image actions while `inherits` is true.

  State which, and test it.

### M4. The template-change rule in PATCH decides `custom_layout IS NOT NULL` before taking the lock
- **Spec:** R6.1/R6.2: „when `scene_template_id` … differs … **and `custom_layout IS NOT NULL`**: take the group party lock before refreshing the group row; set `custom_layout = NULL`”.
- **Evidence:** `src/backend/app/groups/application/circles.py:278-283` (and `terms.py:289-293`) loads the row without a lock. A concurrent scene PUT (party → row) can set `custom_layout` after that read. The PATCH then skips the clearing and keeps a custom layout over the new template.
- **Fix:** Whenever the template id differs, take `lock_owner` first, refresh the row `FOR NO KEY UPDATE`, and only then test and clear `custom_layout`. A no-op template takes no party lock.

### M5. A takedown does not reach the copies, and admins cannot tell a group's row from a term's
- **Spec:** R5.10 (copies are fresh rows), R8.1 (label `'Scena: ' || Group.name` for both targets), AC 17/18 (after a rejection „everyone sees the template background again”).
- **Gap:**
  - Rejecting a group background leaves every copy-on-write term copy (same `content_sha256`) APPROVED and public.
  - Each copy is listed separately with the identical label „Scena: <group>”.
  - Dedup is per target, so a rejected image can be re-uploaded on another term at once.

  AC 17's „everyone sees the template background again” only holds for the rejected row's own target.
- **Fix:** Either (a) record it as an accepted risk in Open Questions and `architecture.md`, and make the label say the target („Scena: <group> · termin <date>”); or (b) have the takedown reject the same-sha scene rows of the same owner party. Adjust AC 17 accordingly.

### M6. Shape changes break existing tests and runtime paths the spec does not list
- **Evidence:**
  - `SceneResponse` gains the required fields `background_dim` and `customized` (R4.5). However, `app/scenes/queries.py:93-115` `_scene()`/`scene_response()` also builds the public template list and the admin responses. The spec gives defaults only for `scene_response_from_row`, so `GET /api/public/scene-templates` and the admin API would raise a validation error unless `_scene` sets `0`/`False` (or the fields get defaults).
  - The exact key-set tests (`tests/test_term_scenes.py:122` `SCENE_KEYS`, and the scene template API tests) must be updated („update, never loosen”).
  - `tests/test_media_migration.py:114-130` asserts the old unique key `uq_media_owner_party_id_kind_content_sha256` with 3 columns and `uq_media_one_pending_per_slot` on `["owner_party_id","kind"]`. 0120 replaces both.
- **Fix:** In R4.4/R4.5, state that `_scene()` (template-only) sets `background_dim=0, customized=False`. In the testing section, list the existing tests to update: `test_media_migration.py`, `SCENE_KEYS`, the template API key sets and the frontend fixtures.

## Low

- **L1.** `features/editor/UnsavedChangesDialog.tsx:70` hard-codes the discard label „Odrzuć”. The spec (R12.5) and mockup `screen:scene-editor-mobile` need „Zamknij mimo to”. **Fix:** add a `discardLabel` prop (default „Odrzuć”).
- **L2.** Spec Open Questions say admins browse `/admin/photos` („all” or by kind). `features/admin/PhotoModerationPage.tsx:10-16` filters by status only, and `moderation/router.py:40-47` has no kind parameter. **Fix:** correct the wording (scene uploads appear under All/Approved), or add a kind filter in scope.
- **L3.** R3.8 says media „must not import `app.moderation`”. `app/media/service.py:30` already imports `app.moderation.status`. `tests/test_media_gates.py:17` forbids only `app.moderation.service`, and nothing tests `app.groups`. **Fix:** reword to „not `app.moderation.service` or `app.groups`”.
- **L4.** The manifest entry `{type:"scene.editor",label,path}` (R13.1) has no `priority`. `api/plugins.ts:9` types it as required, and `plugins/resolveExtensionPoints.ts:33` sorts by it. **Fix:** add `"priority": 50`.
- **L5.** PRIVATE own images are stored public-read (`upload_media` puts with `public=True` for APPROVED; `copy_scene_media` too). Only API responses are gated. **Fix:** record it as an accepted risk (the URLs are unguessable `media/{party}/{uuid}`) in Open Questions and `architecture.md`.
- **L6.** Copy mismatches:
  - The group section title in R11.2 is „Scena spotkań”, but `ScenePicker` `COPY.group.title` is „Wygląd grupy” (`features/scenes/ScenePicker.tsx:40-49`). The spec does not say whether the create form changes too.
  - R10.3 calls „Jak w grupie (…)” the „group first option”, but it is the **term** variant's first option (`ScenePicker.tsx:72-86`).
  - The R13.4 restore confirm reuses the group-oriented R11.5 body („Grupa i terminy bez własnej sceny…”) on a term.

  **Fix:** give the per-variant and edit-only copy, and a term restore body.
- **L7.** `PhotoModerationCard.tsx:15-20` labels are English („Logo”, „Avatar”), so the Polish „Tło sceny”/„Awatar sceny” are inconsistent. **Fix:** use „Scene background”/„Scene avatar”, or note the mixed language.
- **L8.** Mockup `screen:term-page-tiles-private` shows a PRIVATE non-member term page with the template images. The public term view never returns a term to a PRIVATE non-member (`groups/application/public_view.py:241-256` returns the reduced response, `term=None`). That state appears only through the authenticated `GET /api/terms/{id}` and `GET /api/groups*` reads. **Fix:** note in R7 which endpoints the privacy tests cover for that state.
- **L9.** Unspecified edge contracts:
  - the scene routes for a principal without a profile (OAuth/mcp client): 403 or 404;
  - `load_scene_media` and the copy-on-write when `get_storage()` is `None` (`copy_media` silently skips, `service.py:507-508`);
  - whether `on_locked` re-checks the group's `deleted_at` and the organizer status, since `upload_media` rolls back the check transaction first (`service.py:320`).

  **Fix:** one line each.

## Verified (no finding)
- 0118 is the head (`alembic/versions/0118_app_settings_scene_columns.py:29`, `revision="0118"`). `media.kind` is `String(10)` with no CHECK (`0082_media.py:47`), so widening it is metadata-only.
- `groups.party_id` is a fresh ORGANIZATION party per group (`circles.py:56-58`), so using it as the media owner and joining it in moderation is sound.
- `_lock_owner` is `Party FOR UPDATE` (`media/service.py:225-228`).
- The matrix today sends PUT/DELETE `/api/{groups|terms}/{id}/scene…` to the catch-all (`authorization_matrix.py`, rows 26/27/32/33 GET/POST only). Placing row 85 before row 26 works, and the row 84 test (`test_authorization_matrix.py:239-244`) is unaffected.
- `_groups_visible`/`group_ids_for` match the spec's predicate (`visibility.py:112-119`, `membership.py:54-88`). `is_in_circle` uses the same rule (`repository.py:907-922`).
- Search rows of PRIVATE groups reach members only (`search.py:618,725`).
- The organization page lists PUBLIC groups only (`repository.py:1157-1161`). `LAYOUT_BUDGETS`/`GROUP_TERMS_BUDGET` exist (`test_organizer_page_queries.py:31-37`), and the term `count_queries` pin is at `test_term_scenes.py:128-149`.
- The PATCH paths use ORM refresh with `key_share` and `check_assignable` after the row (`circles.py:281-283`, `terms.py:291-293`). Core scene writes do not touch `version_id_col`.
- `usePluginMessageHandler` is mounted nowhere in the app, and `PluginHost.tsx` has its own listener, so the modal will be the only listener on the panel. `onSaveState` exists in `MessageHandlerOptions` but is not forwarded (`usePluginMessageHandler.ts:15-18`), as the spec says. `routeChange` is ignored without `onRouteChange`.
- The SDK save states are `idle|saving|error` (`plugins/sdk.ts:32`), and `useSceneAutosave` maps `saved→idle`, so the guard condition „≠ idle” is correct.
- nginx `/api/` allows 16 MB (`src/frontend/nginx.conf:78-82`). The backend does not validate manifest extension point types (`app/plugin/schemas.py:40-51`).
- Every named frontend and plugin file exists: `ModalSheet`, `ConfirmDeleteDialog`, `UnsavedChangesDialog`, `PluginFrame`, `PluginMessageHandler`, `resolveExtensionPoints`, `usePlugins`, `AppDataContext.load({silent})`, `GroupFormFields`/`GroupEditView`, `TermEditForm`, `AddTermView`, `FirstTermStepperOrganizer`, `api/scenes.ts`, `api/media.ts`, `test/fixtures/scenes.ts`, and the plugin's `SceneEditor`/`Stage`/`AvatarSection`/`useSceneAutosave`/`domain.ts` (`MESSAGES`, `UPLOAD_MAX_BYTES`).
- The spec matches the user decisions in `requirements.md`, `scope-clarifications.md` and `clarifications.md`: post-moderation APPROVED at upload, „Jak w grupie” as a full reset, a template change clears only the layout, PRIVATE images member-only, no notification, no AI scan.
- The mockups agree with the spec's copy, except L1 and L6.
