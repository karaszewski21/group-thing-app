## TL;DR
Verdict: **pass-with-concerns** (Mostly Compliant). The spec can be built against the current codebase. Most claims check out: matrix order, module boundaries, budgets, service reuse, `onRouteChange` plumbing, `replaceAddress`, slugs and the settings token flow.
Counts: Critical 0 · High 1 · Medium 5 · Low 11.
The one High: the picker link's "existing `useNavigationGuard`" does not exist. Group and term form drafts already survive navigation in `AppDataContext`.
The Mediums are concurrency and robustness gaps: a deadlock victim on the group/term save side gets a 500, the SET NULL path and the usage counts have no index, the delete flow can 404 its own page, the editor view can drop the iframe after `/scenes/new` → id, and committed test rows can break the guarded downgrade.

## Key Decisions
- **No Critical findings.** Every gap has a local fix, and nothing breaks a user decision or is released.
- **The missing form guard is High.** The spec's instruction cannot be followed as written, and the honest behaviour depends on a product choice (see Open Questions).
- **The deadlock-to-500 path is Medium, not Low.** The spec's risk section says it is mitigated, but the save side has no `mapped_transaction_conflicts`.
- **Mockups and user decisions are consistent with the spec.** No finding is raised against them. The copy, nav order, settings field and blocked card match the mockup text.

## Open Questions / Risks
- **Picker link guard (H1).** Group edit, term edit, add-term and first-term drafts live in `AppDataContext` and survive a trip to `/scenes/new`. Two options:
  - (a) no guard, because nothing is lost (the draft is still there on return);
  - (b) add a real guard to the four forms, in which case the copy „Przejście do kreatora sceny je odrzuci” must become true (clear the draft) or change.

  This needs an owner decision, because requirement I-5 says "behind the unsaved-changes guard".
- **The dev-DB transition stays manual.** An old-0119 DB is silently read as the new 0119 (L8).
- **Unmoderated user images** are accepted. Block is the only remedy (unchanged, from clarifications).

---

## High

### H1. AC21.2 relies on a form navigation guard that does not exist
- **Spec:** AC21.2, „The form's existing `useNavigationGuard` asks first when there are unsaved changes: „Odrzucić zmiany?” / „…Przejście do kreatora sceny je odrzuci.”". Assumption 14 adds "If the form's guard dialog has fixed copy, only the body text is passed."
- **Evidence:**
  - `useNavigationGuard` is used only in `features/admin/PluginPageRoute.tsx`, `features/editor/AppearanceEditor.tsx` and `features/scenes/SceneEditorModal.tsx`, the last of which is deleted in phase 3. Neither `GroupEditView.tsx`, `TermEditForm.tsx`, `AddTermView.tsx` nor `FirstTermStepperOrganizer.tsx` has a guard, an `UnsavedChangesDialog` or a dirty flag.
  - The drafts survive navigation:
    - `GroupEditView` keeps `editGroupForm`/`editingGroupId` in `AppDataContext` ("seeded once per id", phase-1 file header);
    - `TermEditView.tsx:17-54` keeps `termEdit` with the `leaving` ref;
    - the add-term and stepper drafts are `termDraft`/`firstTermDraft`, per the INDEX architecture summary.
  - Leaving for `/scenes/new` therefore discards nothing, and the mockup copy would be false.
- **Category:** Incorrect assumption about existing code, plus Ambiguous.
- **Fix:** Pick one of these and spell it out per form:
  - (a) Drop the guard and keep the plain `Link`. The draft is kept, and returning to the form restores it, which is consistent with "no automatic return". Update the mockup note.
  - (b) Add `useNavigationGuard(() => dirty)` with a defined dirty predicate (draft ≠ seed) to each of the four forms, render `UnsavedChangesDialog` with the mockup body, and clear the draft on „Odrzuć". Add tests for each form.

  Either way, AC21.2 and the `GroupFormScene`/`TermEditFormScene` test bullet ("the link is guarded") must match.

---

## Medium

### M1. A delete-versus-save deadlock gives the save side a 500, not a 409
- **Spec:** Open Questions, "Deadlock window … Postgres resolves it as `40P01`, which `mapped_transaction_conflicts` maps to 409. This is acceptable and needs no extra lock." Lock orders in the Technical Approach.
- **Evidence:**
  - The phase-1 `circles.update_group` locks the group row (`db.refresh(group, with_for_update={"key_share": True})`, then `check_assignable` `FOR SHARE`). `terms.update_term` does the same on the term row. Neither runs under `mapped_transaction_conflicts`: `git show 514546b^:…/circles.py` and `…/terms.py` contain no occurrence.
  - Delete (AC9.1) takes the template `FOR UPDATE`, then the FK `SET NULL` must lock that group/term row. This is a classic AB/BA cycle. Postgres picks either side as the victim, and when it picks the save, the `DBAPIError 40P01` propagates as a 500.
- **Fix (no redesign):** In `delete`, lock the referencing rows first, in the same order the saves use: `SELECT id FROM groups WHERE scene_template_id=:id ORDER BY id FOR NO KEY UPDATE`, then the same for terms, then the template `FOR UPDATE`, then `DELETE`. Keep the delete inside `mapped_transaction_conflicts`. Alternatively, wrap the scene branch of `update_group`/`update_term`/`create_term` in `mapped_transaction_conflicts`. Pin it with a two-session test, or correct the risk note.

### M2. No index behind `ON DELETE SET NULL` or the usage counts
- **Spec:** AC1.4/AC2.1 (FKs become `SET NULL`), AC5.3 and AC15.2 (correlated `count` subqueries per scene row).
- **Evidence:**
  - `alembic/versions/0116_group_term_scene_columns.py` docstring: "No indexes: nothing filters by template."
  - `groups/models.py` declares `Term.__table_args__` (lines 284-316) with no `scene_template_id` index.
  - With the new FK action, every scene delete makes Postgres seq-scan `terms` and `groups`. Each `GET /api/scenes` row (up to 100) and each admin page row runs two counts that scan `terms`. The statement count stays constant, but the cost is O(scenes × terms).
- **Fix:** Add partial indexes `ix_groups_scene_template_id` and `ix_terms_scene_template_id` (`WHERE scene_template_id IS NOT NULL`) to the new 0119, dropped first in its downgrade, with explicit names per `migrations.md`.

### M3. The delete flow refetches the deleted scene and can render not-found under the open dialog
- **Spec:** AC19.6: "Confirm → `DELETE`, `invalidateSceneQueries`, then navigate with `replace` to `/scenes`". AC20.2: `invalidateSceneQueries` includes the `MY_SCENES_KEY` prefix. AC19.8: a 404 renders `notFound`.
- **Evidence:**
  - `features/scenes/invalidateSceneQueries.ts` awaits `invalidateQueries` per prefix, which refetches active queries.
  - The page's own `useMyScene(id)` (`[MY_SCENES_KEY, id]`) is active, so it refetches, gets a 404, and the view switches to `notFound` (`notFound()` throws) before the `replace` navigation runs.
- **Fix:** After a successful DELETE, first `queryClient.removeQueries({queryKey:[MY_SCENES_KEY, id]})`, or `cancelQueries` and set the deleted state. Then navigate. Then invalidate the rest. Alternatively, navigate first and invalidate after. Add a test step to `SceneEditorPage.test`: "delete → `/scenes`, never not-found".

### M4. The editor view state does not say the iframe stays mounted across the `/scenes/new` → id mirror
- **Spec:** AC19.3 ("the host … uses that id. The frame keeps its first `src`"), Technical Approach (`resolveSceneEditorView` → `loading | notFound | blocked | noEditor | editor`), AC19.1 (name from `useMyScene(id)`).
- **Evidence:** Once the id is adopted, `useMyScene(id)` becomes enabled and is pending. A straightforward resolver maps "id && pending" to `loading`, which unmounts `PluginFrame`.
  - A remount uses a fresh `initializedRef` (`plugins/slots/PluginFrame.tsx`), so the iframe reloads.
  - If the remount still derives its path from the `/scenes/new` route, it loads `/mine/new` again and POSTs a second draft.
- **Fix:** State in AC19.3 and in the `resolveSceneEditorView` table that an id adopted from the plugin keeps `editor` while `useMyScene` is pending or refetching. Only a loaded `blocked` or a 404 may leave `editor`. The frame `path` stays the initial `/mine/new` value. Add `it.each` rows for "new + adopted id + pending → editor" and "refetching → editor".

### M5. Committed user scenes in tests will make other downgrade tests refuse
- **Spec:**
  - AC6.4 / `test_user_scenes_api.py` "concurrent-create cap" uses two sessions, so the rows are committed;
  - `test_user_scene_migration.py` "guarded downgrade refusal with a user scene (restore head plus `engine.dispose()` in `finally`)";
  - AC2.2 refuses the downgrade while any user scene exists.
- **Evidence:** `tests/test_scene_migrations.py:83-201` downgrades to 0114/0116/0117 on the shared session database. A user scene left committed by either new test makes those downgrades raise from the new 0119 guard. Whether this fails depends on test order.
- **Fix:** Require both tests to delete their committed `scene_templates` rows (and any parties/groups they committed) in `finally`, before restoring head. Note this in the Testing Approach.

---

## Low

### L1. The removal inventory misses phase-2 leftovers
Evidence from `git show --stat 514546b` against R24:
- `src/backend/app/media/__init__.py`: phase 2 added re-exports of `SCENE_MEDIA_KINDS`, `SceneTarget`, `copy_scene_media`, `delete_scene_media`, `load_scene_media` and `UNSUPPORTED_KIND_MESSAGE`. It is not listed. Keep only `lock_owner` (and `PROFILE_MEDIA_KINDS`/`UNSUPPORTED_KIND_MESSAGE` if the users/organizations hunks stay).
- `plugins/scenes/src/components/AvatarSection.tsx`: `ModerationTag`, the `status` prop and the „Odrzucone"/„W weryfikacji" copy. AC22.7 names only Stage/SceneEditor/BackgroundSection.
- `plugins/scenes/src/styles.css` (+180 lines): the dim, moderation and media-status rules. Keep `section-tabs`/`tab-hidden`.
- `plugins/scenes/vite.config.ts`: the comment mentions `sceneCopy.ts`.
- `app/storage/service.py`: the comment "(the scene copy-on-write)" is stale once that path goes. Keep the timeouts and reword the comment.
- `plugins/scenes/src/domain.ts`: `OwnerSceneTemplate` and `MESSAGES.sceneLoadFailed` are not in AC22.4's removal list.

**Fix:** Add these to AC24.2, AC24.7 and AC22.7. Extend the AC24.8 grep with `SCENE_MEDIA_KINDS`, `SceneTarget`, `copy_scene_media`, `ModerationTag` and `ownerScene`.

### L2. AC21.6 names files that phase 2 never touched
`AddTermView.tsx` and `FirstTermStepperOrganizer.tsx` contain no `GroupSceneSection`, `TermSceneSection` or `ScenePick`. A grep finds them only in `GroupEditView.tsx`, `TermEditForm.tsx` and `termDraft.ts`. **Fix:** drop the two names, or say "verify only".

### L3. Contradiction over `is_published` on the wire
Assumption 15 says user scenes have no `is_published` on the wire. AC14.1 keeps `is_published` in `SceneResponse`, and AC5.2 says `MySceneResponse` = `SceneResponse` + extras. **Fix:** state that `is_published` is present and always `false` for user scenes, or remove it from `MySceneResponse`. The picker's unpublished badge must check `is_user_scene` first (AC21.4 already implies this).

### L4. Wrong module named for `lock_published`
AC11.3 names "`settings_acl.lock_published`", but the function is `app/settings/infrastructure/scenes_acl.py::lock_published` (it calls `queries.lock_published`). `app/scenes/infrastructure/settings_acl.py` has no such function. **Fix:** correct the name.

### L5. Frontend route registries incomplete
`src/test/routeManifest.test.ts` also has an `ADMIN` list (line 63, with `"/admin/settings"` at line 76) and a `View[]` path-helper list (lines 122-147). AC23.4 mentions only the PANEL list. **Fix:** add `/admin/user-scenes` to ADMIN and `"scenes"` to the `View` list test.

### L6. The assignability message changes, but `test_group_scenes` is called "unchanged"
`tests/test_group_scenes.py:48` asserts `UNPUBLISHED_MESSAGE = "Wybierz opublikowaną scenę."`. AC12.2 changes it to „Wybierz scenę systemową albo jedną ze swoich scen." **Fix:** list the message update in "Backend, changed".

### L7. Inaccurate key-set test list
- The listed `test_public_term`, `test_group_access`, `test_term_pricing`, `test_circles_router`, `test_group_description` and `test_organizer_page` assert no scene sub-keys. Phase 2 did not change them.
- The suites that do assert scene key sets are `test_group_scenes` (`SCENE_KEYS`) and `test_scene_templates_api` (`SCENE_KEYS`, plus `ADMIN_KEYS`, which also gains `is_user_scene` through `_admin_response`'s `model_dump`).

**Fix:** correct the list so the planner does not chase phantom edits.

### L8. The dev-DB mismatch has no automated guard
R3 is manual only. The project has a precedent: the lifespan refuses an old 0099 via `to_regclass`, per the INDEX wants summary. **Fix (optional):** a lifespan check that `scene_templates.owner_party_id` exists. Otherwise keep R3 and make it the first planner step, as the spec already does.

### L9. Picker link inside a radiogroup
AC21.5 puts a link "after the „Moje sceny" options" between radio sections, while the phase-1 picker uses one roving-tabindex `radiogroup`. **Fix:** state the DOM structure, with the link outside any `role="radiogroup"` container (for example two radiogroups or a list wrapper), so the accessibility tree stays valid.

### L10. Blocked check on an idempotent avatar clear
`service.clear_avatar` takes the lock only when `avatar_media_key` is not null. AC8.2/Assumption 8 call DELETE on a blocked scene a 409, but AC8.3 calls it idempotent. **Fix:** say which one wins. The suggestion: check blocked before the idempotent shortcut, using the owner-scoped load.

### L11. Wording and recovery details
- AC12.2 says `create_term` calls `check_assignable` "after the row lock", but there is no row yet. Only the template `FOR SHARE` applies.
- The AC2.2 recovery ("delete the user scenes through `DELETE /api/scenes/{id}`") cannot be done by an operator, because only the owner can call it. Give the SQL recovery instead (stage the `OBJECTS_DELETE` outbox keys, then `DELETE FROM scene_templates WHERE owner_party_id IS NOT NULL`), or the dump restore.
- AC20.2's `invalidateSceneQueries` list omits `ORGANIZATION_LAYOUT_KEY` (`hooks/useOrganizationLayout.ts:7`), whose tiles show the scene avatar.

---

## Verified (no finding)
- **Migrations:** the chain head is 0118, plus the unreleased `0119_custom_scene_columns.py`/`0120_scene_media.py`. The FK names `fk_groups_/fk_terms_scene_template_id_scene_templates` (0116) and the RESTRICT `app_settings` FK (0118) match. The model FKs in `groups/models.py:177-184` and `:336-342` must change to `SET NULL` with the migration, which AC1.4 implies.
- **Matrix:** row 84 sits right after row 83, and row 69 comes after it (`authorization_matrix.py:298-306`). Placing rows 85–87 between them satisfies `test_matrix_emailRows_orderedAfterRows73And69` and the row-83/84 adjacency test. The phase-2 row 85 sits at lines 118-126 and is removed.
- **Module boundaries:** the new `infrastructure/*_acl.py` files fit `_SCENES_IMPORTERS` and the "outside infrastructure" allowlist (`tests/test_module_boundaries.py:246-299`). No ACL imports `app.settings` or `app.groups`.
- **Reusable helpers exist as named:**
  - backend: `service._set_media`/`clear_avatar`/`_lock` (the uploads lock only for the swap, and a concurrent delete makes `_lock` raise so new files are cleaned); `media.service.lock_owner` (`FOR NO KEY UPDATE`); `wants/infrastructure/users_acl.get_caller_profile`; `points/infrastructure/users_acl.display_names`; `core/pagination.Page`/`PageParams`; `ensure_no_contact_info(*texts)`; `TextField`/`check_text(field, new, current)`;
  - frontend: `settingsForm.parseMaxFeaturedItems`; `sceneLayout.defaultLayout`/`seatCountLabel`/`SCENE_CATEGORY_LABELS`; `pluralPl`; `AdminTable`, `Pagination`, `EmptyState`, `ConfirmDeleteDialog`, `ConfirmDialog`, `PhotoModerationPage`; the Sidebar „Settings" item.
- **Plugin host:**
  - `MessageHandlerOptions.onRouteChange` exists (`PluginMessageHandler.ts:38`), but `usePluginMessageHandler.ts` forwards only `onFilterChange`/`onDone`/`onSaveState`, so AC19.3's change is needed.
  - `replaceAddress` = `history.replaceState`, already used by `PluginPageRoute`.
  - The panel layout does not key children by pathname, so the mirror does not remount the page.
  - `PluginProvider` is mounted only in `app/admin/(shell)/layout.tsx`, so the panel page owns the only listener.
  - The host `pluginFetch` allows any `/api/` URL.
- **Budgets:** `LAYOUT_BUDGETS` {6, 14, 13, 14} and `GROUP_TERMS_BUDGET` 5 match the phase-1 test. Every scene read goes through `effective_template_id` (groups `scenes_acl`, search `scenes_acl`, the repository). Wrapping the candidates in correlated scalar subqueries adds no statements, and the compile test pins the correlation.
- **Concurrency covered by the spec:**
  - the create cap: the party lock serializes, and READ COMMITTED re-counts after the wait;
  - block vs assign: `FOR SHARE` conflicts with `FOR NO KEY UPDATE`;
  - the owner PUT after a block: the ORM bump plus the blocked check before the token.
- **Copy:** the mockup copy matches the spec strings for the list, the editor, the picker, the admin list and the settings field.
