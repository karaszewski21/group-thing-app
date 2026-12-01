# Pragmatic Review: Group scenes, phase 1

## TL;DR
- **Status: ✅ Appropriate. Some duplication is worth removing, but nothing blocks the change.** The complexity fits a production platform with this many enforced module boundaries, optimistic locks and an iframe plugin system.
- The new context, the 4–6 ACL files, 4 migrations, the autosave queue and the plugin `saveState` all have a concrete reason: the boundary tests, the lock-token chaining, or the migration standard. None of them is speculative.
- The main finding is the image-upload pipeline, copied almost line for line between `scenes/service.py` and `settings/service.py`. Because of it, `app.settings` depends on `app.scenes` only to build `w1600/w400` key strings.
- The rest is small: pass-through wrappers, a few dead exports and constants, a slower compose loop for nginx edits, and tile parts that live in a sibling component.
- Issues: 0 critical, 2 warning, 7 info.

## Key Decisions
- **Scale judged as Production.** The project has more than 110 migrations, a guarded-downgrade runbook culture, AST/boundary guard tests and a matrix-driven authz. By that yardstick the ACL-per-context pattern is the team's standard, not over-engineering, so I did not flag the number of ACL files.
- **The autosave queue was judged justified.** Each PUT needs the previous response's `updated_at`, so requests must run one at a time, and uploads change the token as well. A serial queue that merges pending PUTs is close to the minimum correct design. At 157 lines it has its own tests.
- **The single-statement SQL resolution (`effective_template_id`) was judged good simplification.** One COALESCE rule is used by groups, pages and search, and there is no Python copy of it.
- **The host's plugin `saveState` and its navigation guard were judged proportionate.** The extension is small and generic, and it prevents real data loss with autosave.

## Open Questions / Risks
- Should the shared upload pipeline move to `app.storage`? That would also remove the `settings → scenes` dependency. This needs an owner decision because it touches the module-boundary allowlists and their tests.
- Moving the compose `frontend` service to a built image slows nginx.conf iteration: every conf edit now needs a rebuild, which runs `npm ci` for the plugin. Decide whether the dev compose should keep the conf volume mount.
- The plugin tests (`plugins/scenes/src/test`) are not run by any root script, and the repo has no CI. They will drift silently unless someone runs `npm --prefix plugins/scenes test` by hand.

---

## 1. Complexity Assessment

| Area | Size | Fit for scale |
|---|---|---|
| `app/scenes` (models, schemas, domain, queries, service, router, 1 ACL) | ~830 LOC | Appropriate |
| New ACL files: groups/pages/search/settings `scenes_acl.py`, search `media_acl.py`, scenes `settings_acl.py` | 225 LOC across 6 files | Appropriate (boundary tests enforce this pattern; `pages/scenes_acl.py` is an 11-line re-export) |
| Migrations 0115–0118 | 4 files | Appropriate. The migration standard requires tables, columns and drops in separate revisions. |
| Plugin `plugins/scenes` (editor, stage, autosave, domain) | ~1,700 LOC + 529 CSS | Appropriate for a drag editor with uploads and autosave |
| Frontend `features/scenes` + search tiles | ~690 + ~230 LOC | Appropriate |
| Removed: 3 hard-coded layouts, `layoutPositions`, `CircleVisualMini`, `MeetingResultTile`, `ResultKindLabel` | about −650 LOC | Good net simplification |

**Overall: Medium complexity, proportionate.** The diff is +2,794 / −1,581 in tracked files, plus the new modules. It replaces hard-coded UI with data-driven templates and adds an admin editor, so the volume follows from the scope.

## 2. Key Issues Found

### Warning

**W1. The upload pipeline is duplicated in two modules**
- **Evidence:**
  - `src/backend/app/scenes/service.py:197-238` (`_set_media`) and `src/backend/app/settings/service.py:127-158` (`set_meeting_avatar`) are about 30 nearly identical lines. Each does a storage check, then `process_upload` in a thread, a fresh uuid prefix, two `storage.put`, a lock-and-swap, an outbox `OBJECTS_DELETE`, and a rollback with orphan cleanup.
  - The same holds for `clear_avatar` (`scenes/service.py:254-272`) and `clear_meeting_avatar` (`settings/service.py:161-174`).
  - `UPLOAD_DISABLED_MESSAGE` is defined twice.
- **Impact:** A fix to the orphan-cleanup or put-order logic has to be made in two places. The events banner already has a third copy of the pattern.
- **Suggestion:** Add one helper to `app/storage` (both modules may already import `app.storage`). The lock-and-swap callback stays with each caller.
  ```python
  # app/storage/renditions.py
  async def put_renditions(storage, prefix, data) -> list[str]: ...   # returns stored keys
  async def discard(storage, keys, log_label) -> None: ...            # best-effort cleanup
  ```
- **Fixable:** yes, about 1–2 h. Saves about 40 LOC.

**W2. `app.settings` depends on `app.scenes` only for rendition key strings**
- **Evidence:**
  - `src/backend/app/settings/infrastructure/scenes_acl.py:21-29` wraps `queries.rendition_keys` and `queries.renditions`.
  - `settings/service.py:62,122,136` use these wrappers for the meeting avatar, which has nothing to do with scenes.
  - The only real scenes dependency of settings is `lock_published`.
- **Impact:** The coupling between contexts is wider than the domain needs, so a future change to scene media naming would ripple into settings.
- **Suggestion:** Do this together with W1. Put the `w1600.webp`/`w400.webp` key and URL helpers in `app.storage`; today `events/models.py`, `media/models.py`, `product/models.py`, `search/search.py:106` and `scenes/queries.py:25` each hard-code them. `settings/scenes_acl.py` then shrinks to `lock_published`.
- **Fixable:** yes, about 30 min with W1.

### Info

**I1. Pass-through wrapper chain**
- **Evidence:**
  - `settings_acl.lock_published` calls `queries.lock_published`, which calls `published_or_current(db, id, None)` (`scenes/queries.py:141-144`).
  - The groups ACL and the search ACL each define the same `resolve_scene`/`group_scene` one-liners. `groups/scenes_acl.py` adds an `_expression` unwrapper on top.
- **Suggestion:** Drop `queries.lock_published` and call `published_or_current(db, id, None)` from the settings ACL. The duplicate ACL one-liners are an accepted cost of the boundary pattern, so leave them.
- **Fixable:** yes, 5 min.

**I2. Dead or speculative code**
- **Evidence:**
  - `scenes/domain/layout.py:13-21` `CATEGORY_LABELS` is used only by `tests/test_scene_layout.py:100`; labels are rendered from `sceneLayout.ts`.
  - The `category` parameter of `queries.category_ordinal(category=None)` (`queries.py:47`) is never passed.
  - The docstring of `queries.scene_columns(template)` promises `aliased(...)` support, but the function is only ever called with `SceneTemplate`.
  - Frontend `sceneLayout.ts` exports items that are used only inside the file:
    - `POINT_X_RANGE`, `POINT_Y_RANGE`, `SEAT_GRID`, `OVERLAP_FACTOR`, `nextSlot`
    - `SeatableFamily`, `SeatedFamilies`, `ImageBox`, `PercentBox`
- **Suggestion:** Delete `CATEGORY_LABELS` and its test assertion, drop the unused parameter, and un-export the internal constants and types. `minimal-implementation.md` says "no speculative abstractions".
- **Fixable:** yes, 15 min.

**I3. Category list kept in two backend places plus a drift test**
- **Evidence:** `domain/layout.py:12` `CATEGORY_ORDER` mirrors `SceneCategory` (`models.py:25`) because `domain/` may not import models. The service then does `SceneCategory(rules.validate_category(...))`.
- **Suggestion:** This is acceptable as is. Simpler: catch the `ValueError` from `SceneCategory(value)` in the service and re-raise `CATEGORY_MESSAGE`, then delete `CATEGORY_ORDER` and its drift test.
- **Fixable:** yes, optional.

**I4. Compose DX regression for nginx edits**
- **Evidence:** `docker-compose.yml` replaced the `nginx.conf` volume mount with `build: src/frontend/nginx.Dockerfile`. The compose comment says to "rebuild after a conf change too". Each rebuild runs `npm ci` and the Vite build of the plugin.
- **Suggestion:** Keep the image for deploys, but add back `- ./src/frontend/nginx.conf:/etc/nginx/conf.d/default.conf:ro` so conf edits need only a restart.
- **Fixable:** yes, 1 line.

**I5. Shared tile parts live in a sibling component**
- **Evidence:**
  - `GroupSearchTile.tsx` and `EventSearchTile.tsx` import `TileLink`, `SceneTileBody`, `DateChip`, `MinePill`, `TILE_TITLE_CLASS` and other parts from `TermSearchTile.tsx`.
  - `OrganizationSearchTile.tsx` likely does the same; not checked.
- **Suggestion:** Move them to `features/search/tileParts.tsx`, so that `TermSearchTile.tsx` holds only the term tile.
- **Fixable:** yes, 15 min, purely organisational.

**I6. The `THUMB_RENDITION` constant is copied into search**
- **Evidence:** `search/application/search.py:106`.
- **Note:** This follows the codebase's existing pattern. W2's storage helper would remove it.

**I7. Plugin tests are outside any runner**
- **Evidence:** `plugins/scenes/src/test/*.test.ts(x)` (2 files, about 300 LOC). The root `package.json` has no test script for plugins, and the repo has no CI.
- **Suggestion:** Add a root `test:plugins` script, or mention `npm --prefix plugins/scenes test` in the verification checklist.

### Checked and found proportionate (no action)
- **Autosave queue** (`plugins/scenes/src/hooks/useSceneAutosave.ts`): the serial queue is needed because each response's `updated_at` is the next token. PUTs merge into one, a 409 halts the queue, and the unmount effect flushes pending work.
- **Plugin host `saveState`** (`PluginMessageHandler.ts`, `PluginHost.tsx`, `PluginPageRoute.tsx`): about 60 LOC, generic and validated. It reuses `useNavigationGuard` and `UnsavedChangesDialog`.
- **Fallback chains:**
  - Scene resolution: term → group → default → none, done in SQL.
  - `SceneAvatar`: scene avatar → system avatar → brand initial, a 3-way render.
  - Both are linear, single-sourced and match the spec.
- **`useMeetingAvatar` 5-minute `staleTime` and `enabled` flag:** documented, and they prevent N identical reads per page.
- **Search:** two extra LEFT JOINs and two correlated subqueries inside the existing UNION. There are no extra statements; the budget is proven by `count_queries`.
- **`PluginFrame.pluginSrc`:** a 4-line fix that is needed for a base-path URL.

## 3. Developer Experience
- **Positive:**
  - Polish validation messages are top-level 400s, so the plugin shows them directly.
  - The dev flow is documented in `plugins/CLAUDE.md` (port 3005, `/assets` proxy, registration).
  - `install:all` includes the plugin.
- **Friction:**
  - I4: nginx needs a rebuild after a conf edit.
  - I7: the plugin tests are not wired into any runner.
  - The plugin needs three production runbook steps (image build, absolute-URL manifest registration, fresh `web` image), already listed in the spec risks.
  - The plugin's relative import of `src/frontend/.../sceneLayout.ts` needs `fs.allow` plus a COPY in the Dockerfile. This is acceptable for one shared dependency-free file, but it should not grow into more cross-tree imports.

## 4. Requirements Alignment
- The implementation follows the spec's minimal choices: no `key` column, no seed, no group mapping, no DELETE endpoint, no `scene` on `PublicCircleResponse`, and no extra org-tile data in search.
- No requirement inflation was found. The only spec-requested element without a consumer is `CATEGORY_LABELS` (I2); the spec asks for "the category labels" in `domain/layout.py`, but nothing reads them on the backend.

## 5. Context Consistency
- Rendition naming is defined in six places in the backend (W2/I6). This is a pre-existing inconsistency that this change extends.
- The upload code is copied between two modules (W1).
- The ACL pattern, the use of `mapped_transaction_conflicts`, the `_naive_utc` token compare and the Polish `ValueError` 400s are all consistent with `app/settings` and `app/events`.
- The old layout code was removed cleanly. No leftover references to `layout_mode`, `layoutPositions` or `CircleVisualMini` were found in the files I read.

## 6. Recommended Simplifications (top 3)
1. **One storage helper for upload and cleanup (W1 + W2 + I6).**
   - **Before:** two 30-line copies plus a settings → scenes ACL used for key strings.
   - **After:** `app.storage.renditions.put_renditions(...)`, `rendition_keys(prefix)` and `public_urls(storage, prefix)`; `settings/scenes_acl.py` holds only `lock_published`.
   - **Impact:** about −50 LOC and one fewer cross-context dependency. Effort about 2 h, including a run of the boundary tests.
2. **Remove dead exports and parameters (I1 + I2).** Delete `CATEGORY_LABELS`, `queries.lock_published` and the unused `category_ordinal` parameter, and un-export 9 `sceneLayout.ts` internals. Impact about −20 LOC; effort 20 min.
3. **Restore the dev volume mount for `nginx.conf` (I4).** One line in `docker-compose.yml` brings back the restart-only workflow for conf edits.

## 7. Summary Statistics

| Metric | Current | After simplifications |
|---|---|---|
| Upload-pipeline copies (scenes + settings) | 2 | 1 helper |
| `settings → scenes` ACL functions | 3 | 1 |
| Hard-coded rendition names in backend | 6 sites | 1 + existing models |
| Dead/unused exports and constants found | ~12 | 0 |
| Critical / Warning / Info | 0 / 2 / 7 | 0 / 0 / ~2 |

## 8. Conclusion
The implementation is proportionate to the project's scale and conventions. The more complex parts (the autosave queue, the plugin `saveState`, the ACL layering and the 4 migrations) each serve a concrete constraint. Before merge, consider W1/W2, about 2 h, and the 20-minute dead-code cleanup. No critical over-engineering was found.
