# Pragmatic Review: Group scenes, phase 2 (organizer scene customization)

## TL;DR
- **Status: ✅ Appropriate, with small cleanups.** The complexity is mostly what the spec requires (copy-on-write, PRIVATE gating, lock order, the `scene_updated_at` token). The implementation stays close to that. I found no infrastructure overkill and no speculative layers.
- Critical 0, warning 4, info 7.
- The main issues are duplication and drift between the host and the plugin: the restore wording exists twice and has already drifted apart, and `GroupSceneSection` / `TermSceneSection` are nearly identical. There is also one import cycle that a comment works around.
- The generic autosave adapter, the `/api/{target}/...` routes and `groups/application/scene.py` are in proportion to the problem. Keep them.

## Key Decisions
- **The injected autosave adapter is the right amount of abstraction.** Two real consumers (admin template, organizer scene) share a 177-line queue: serialized ops, debounce, conflict halt, token chaining. Copying the queue would cost more than the 5-method adapter does. It is not speculative, so I did not flag it.
- **The generic `/api/{target}/{target_id}/scene` router stays.** Seven routes × two targets would be 14 near-identical handlers. The `Literal["groups","terms"]` path parameter keeps OpenAPI precise and the code at 112 lines.
- **`groups/application/scene.py` (406 lines) is in proportion.** `_lock` → `_copy_on_write` → `_copying_write` exists because the spec requires the copied files to be deleted on any failure (R5.13). The helpers are small and each is used 2–3 times.
- **I did not penalize the spec-mandated complexity:** the term-owner rule as correlated SQL, the PRIVATE image gate, the target-aware media slots, the 0119/0120 split, the C1 `ScenePick` draft and the focus sentinels (M1).

## Open Questions / Risks
- **The restore confirm text differs between the host and the plugin, and both variants are odd for a group without any template.** The host says `wrócą do szablonu „własna scena”`, the plugin says `wrócą do domyślnej sceny`, and in that case no template or default exists. See W1. A product owner should pick one sentence.
- **`owner_scene_columns` repeats `term_owns_scene` (including its EXISTS) inside every CASE.** That is roughly 6 EXISTS and 6 newest-key subqueries per term row. The statement count is unchanged, so the budgets pass, but the per-row cost grows on search pages. See I3. Today's page sizes make this harmless; measure it before raising search page sizes.

---

## 1. Complexity Assessment

| Dimension | Observation | Verdict |
|---|---|---|
| Project scale | Small-team production product, ~120 migrations, strict module boundaries already in place | Production / "balanced" |
| New infrastructure | None: no new services, queues or caches; media outbox and existing locks reused | Appropriate |
| Backend layering | router → application → infrastructure ACLs, same as the rest of `app/groups` | Consistent with the codebase |
| Abstractions added | `SceneTarget`, `SceneRef`, `SceneCaller`, `OwnerSceneState`, `GroupSceneCopy`, `SceneAutosaveAdapter<V,R,C>` | Each has ≥ 2 users or is a narrow ACL DTO |
| Size | ~2.9k insertions in modified files plus ~25 new files, about half of them tests | Proportionate to 7 routes, 2 migrations, plugin page and 2 form sections |

**Overall complexity: Medium, appropriate to the spec.**

## 2. Key Issues Found

### Critical
None.

### Warning

**W1. The restore body is duplicated across host and plugin, and the copies have drifted.**
- Evidence: `src/frontend/src/features/scenes/customScene.ts:39-47` (`restoreBody(target, templateName)`) and `plugins/scenes/src/pages/CustomizePage.tsx:79-88` (`restoreBody(scene)`).
- The spec says (L6 / R13.4) that the body is "reused by the plugin". The plugin re-implements it instead. The group no-template branch already differs ("szablonu „własna scena”" vs "domyślnej sceny").
- Simplification: the plugin already imports from `src/frontend/src/features/scenes/sceneLayout.ts` in 9 places. Import `restoreBody` (and the title/confirm labels) from `customScene.ts` the same way, and delete the plugin copy. `customScene.ts` has only type imports apart from constants, so it bundles cleanly. Fix the no-template wording once.
- Effort: 15 min. About −10 LOC, one source of truth.

**W2. `GroupSceneSection` and `TermSceneSection` are ~70 % the same.**
- Evidence: `src/frontend/src/features/groups/GroupEditView.tsx:47-160` and `src/frontend/src/features/terms/TermEditForm.tsx:103-219`. Both do the following:
  - call `useOrganizerScene` + `usePlugins` + `useSceneTemplates`;
  - compute `canCustomize`, `customized` and `templateName`;
  - render the „Dostosuj” button, the restore button, the template-change `ConfirmDeleteDialog`, the restore `ConfirmDeleteDialog` and `SceneEditorModal`.
- `customScene.ts:49-52` exports Tailwind class strings and six label constants (`RESTORE_LABEL`, `RESTORE_TITLE`, …). That only makes sense because two components re-assemble the same UI.
- Simplification: extract one `SceneCustomizeControls({ target, id, title, onTemplateChangeConfirmed… })`, or a `useSceneSection(target, id)` hook plus a `<SceneDialogs>` component. It would own the restore confirm, the template-change confirm and the editor modal. The only real differences are the term's „Jak w grupie” confirm and its copy-on-write note, which can be passed in as children or props. The class and label constants then become local.
- Effort: 1–2 h including test touch-ups. About −80 LOC, and 8 exports leave `customScene.ts`.

**W3. Import cycle `useOrganizerScene` ↔ `invalidateSceneQueries`, worked around with a comment.**
- Evidence: `src/frontend/src/features/scenes/invalidateSceneQueries.ts:18-20` ("Built per call: `useOrganizerScene` imports this module, so its key is not yet defined…"). `src/frontend/src/hooks/useOrganizerScene.ts:11,14`.
- The comment explains a workaround for a structural issue.
- Simplification: move `ORGANIZER_SCENE_KEY` to `src/api/scenes.ts`, or define it in `invalidateSceneQueries.ts` and re-export it from the hook. The prefix list can then be a module-level constant, and the comment goes away.
- Effort: 10 min.

**W4. `matchMedia` external store in `SceneEditorModal` only to choose a title string and which „Gotowe” to focus.**
- Evidence: `src/frontend/src/features/scenes/SceneEditorModal.tsx:29-41, 77, 122-124, 158`.
- The layout switch itself is already pure CSS (`min-[520px]:hidden` / `hidden min-[520px]:inline-flex`). JS duplicates the breakpoint (`WIDE_QUERY`), needs an SSR snapshot, and has a `typeof window.matchMedia` guard for jsdom.
- Simplification:
  - Title: render both variants in the `title` slot with CSS (`<span className="min-[520px]:hidden">Scena grupy</span><span className="hidden min-[520px]:inline">…</span>`). This requires `ModalSheet.title` to accept `ReactNode`, or keep `ariaLabel` as today.
  - Focus: `focusDone()` focuses whichever Done button is rendered visible, e.g. `[headerDoneRef, bottomDoneRef].find(r => r.current?.offsetParent)`.
- Removes about 15 LOC and one breakpoint duplicate. Effort: 30 min. (Low risk, but optional. The current code is correct.)

### Info

**I1. `scene.py` and `terms.py` each have a private Core-update helper and a party-then-row lock.**
- `src/backend/app/groups/application/scene.py:172-211` (`_lock`, `_write`) and `src/backend/app/groups/application/terms.py:355-371` (`_lock_term_scene`, `_write_scene`).
- They differ only in the re-check, and the lock order is documented twice.
- Optional: have `terms.py` call a shared `scene.lock_target`/`scene.write_columns`, or move both into `scenes_acl`/a tiny `scene_writes.py`. Keep the lock order in one place, because a lock-order mistake is the expensive kind.

**I2. Two ways to pass the PRIVATE gate into `load_term_scenes`.**
- `src/backend/app/groups/infrastructure/scenes_acl.py:98-115` takes both `viewer_party_id` and an override `own_media_visible: bool | None`. Only `public_view.py:294` uses the override.
- Also, `visibility.py:140` `own_scene_media_visible_to(viewer, group: type[Group] = Group)` has an alias parameter that no caller passes. Drop it (YAGNI).
- Fine as is. Consider making the gate a single required argument, `own_media_visible: ColumnElement[bool] | bool`, built by the caller.

**I3. `owner_scene_columns` re-embeds `term_owns_scene()` in every CASE.**
- `src/backend/app/scenes/queries.py:69-123`: `_owner()` calls `term_owns_scene(term)` for layout, fit, dim, both keys and avatar, and `background_key` is used twice (label and dim CASE).
- Readability is fine. It is simply repeated SQL. If search gets slower, compute `owns` once (a `LATERAL` or a subquery column) and reference it. No change needed now.

**I4. `SceneEditor` grew 7 optional props for the owner variant.**
- `plugins/scenes/src/components/SceneEditor.tsx:104-142`: `fallbackBackground`, `dim`, `showFit`, `variant`, `panelStart`, `layoutClassName`, `children`.
- `variant` drives only the heading text and a hint suffix. `showFit` is just `variant === "template"`.
- Acceptable for two callers. If a third appears, split the panel sections out instead of adding more flags. Folding `showFit` into `variant` removes one prop now.

**I5. Dead UI branch for PENDING scene media.**
- `SceneMediaStatusTag` (`src/frontend/src/features/scenes/CustomSceneSummary.tsx:9-17`) and the plugin's `ModerationTag` (`plugins/scenes/src/components/AvatarSection.tsx:24-27`) render „W weryfikacji”. Post-moderation never produces it.
- The spec keeps it on purpose (mockup). This is noted so nobody adds tests or logic around it.

**I6. `ConfirmDeleteDialog` used for purely local picks.**
- The template-change and „Jak w grupie” confirms (`GroupEditView.tsx`, `TermEditForm.tsx`) pass `async` `onConfirm` callbacks plus `fallbackError` strings for an operation that cannot fail (it only sets draft state).
- Harmless, but the unused error strings are noise. Drop `fallbackError` if the prop is optional.

**I7. The plugin's hand-rolled `RestoreConfirm`.**
- `plugins/scenes/src/pages/CustomizePage.tsx:90-121` is a small alertdialog with focus and Esc handling. It is justified because the plugin cannot use host components, and it is small. No action.

## 3. Developer Experience
- Good: the backend modules carry docstrings that state the lock order and the 404 → 403 → 400 → 409 order, so a reader can check correctness quickly. The organizer router is easy to scan.
- Friction:
  - The host/plugin split forces the same domain types to be written twice (`plugins/scenes/src/domain.ts` `OrganizerScene`/`OwnerMedia` vs `src/frontend/src/api/scenes.ts`). This is an existing pattern (the plugin already re-declares `SceneTemplate`), so it is not new debt. Still, W1 shows the drift risk is real. Importing types from `src/frontend` (as `sceneLayout.ts` already is) would remove it.
  - W3's cycle comment is a trap for the next person who reorders imports.
- No intrusive automation and no setup changes beyond the documented deploy steps.

## 4. Requirements Alignment
- The implementation follows the spec closely: R5 routes, the R6 template-change locking, the R11.6 `ScenePick`, the R11.7 invalidation list and the R12.5 focus sentinels are all present.
- No features beyond the spec. The one extra is the `needsLayout` ref in `CustomizePage.tsx:137,177-180`. It sends the default layout before the first upload of a template-less scene. It is a necessary consequence of template-less scenes, not inflation.
- One deviation: L6/R13.4 says the restore body is "reused by the plugin", but it was re-implemented (W1).

## 5. Context Consistency
- Same logic in two places: the restore body (W1), the scene section UI (W2), and the lock/write helpers (I1).
- Different draft models: the group form keeps `sceneTemplateId` in its draft while the term form uses `ScenePick`. This is justified, because only terms pin a template by copy-on-write. A one-line comment in `GroupEditView` would stop someone from "unifying" it wrongly.
- Unused code: `own_scene_media_visible_to(group=...)` has an alias parameter nobody passes (I2). I found no unused private functions in the new backend modules. Every helper in `scene.py` has 2 or more callers.

## 6. Recommended Simplifications (top 3)

1. **One restore body (W1).**
   - Before: `customScene.ts::restoreBody` and `CustomizePage.tsx::restoreBody` with different wording.
   - After: `CustomizePage.tsx` does `import { restoreBody, RESTORE_TITLE, RESTORE_CONFIRM } from "../../../../src/frontend/src/features/scenes/customScene.ts"` and calls `restoreBody(scene.target, scene.template?.name ?? null)`.
   - Impact: −10 LOC, removes a visible copy mismatch.
2. **Shared scene controls for the group and term forms (W2).**
   - Before: two ~115-line section components plus 8 exported constants and class strings.
   - After: one `SceneCustomizeControls` (restore + template-change confirms, editor modal, buttons) used by both. Term-only bits go in via props or children.
   - Impact: about −80 LOC, and future copy changes happen in one place.
3. **Break the query-key import cycle (W3).**
   - Before: `ORGANIZER_SCENE_KEY` lives in the hook, and `invalidateSceneQueries` builds its list per call to dodge the cycle.
   - After: the key lives in `api/scenes.ts` (or in `invalidateSceneQueries.ts`), and the prefix list is a module constant.
   - Impact: removes the cycle and its explanatory comment.

## 7. Summary Statistics

| Metric | Current | After top 3 + W4 |
|---|---|---|
| Duplicate restore-body implementations | 2 | 1 |
| Near-duplicate scene section components | 2 | 1 shared + 2 thin callers |
| Exported UI constants in `customScene.ts` | 12 | ~5 |
| Import cycles in the scene feature | 1 | 0 |
| JS breakpoint duplicates of CSS | 1 | 0 |
| Estimated LOC removed | – | ~100–120 |
| Dependencies removed | – | 0 (none were added) |

## 8. Conclusion
The feature is proportionate. The spec-driven pieces (copy-on-write, token, gating, lock order) are implemented without extra layers, and the generic pieces (autosave adapter, `{target}` router) pay for themselves.

Recommended before merge:
- W1, which fixes a user-visible inconsistency (15 min).
- W3 (10 min).

Recommended soon after:
- W2 (1–2 h).
- W4 is optional.

The info items need no action unless the related code is touched again.
