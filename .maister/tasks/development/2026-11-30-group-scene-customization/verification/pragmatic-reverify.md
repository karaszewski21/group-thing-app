# Pragmatic Re-verification (cycle 2): Group scene customization

## TL;DR
- **Status: ✅ Appropriate.** All four previous warnings are resolved. Critical 0, warning 0, info 4 (2 of them new and small).
- `SceneCustomizeControls` replaced two ~115-line sections. Each caller is now a 25–60-line render function. The abstraction is proportionate: 10 props, of which 5 are optional and term-only. The render-prop is justified because the picker needs the controls' confirm callbacks.
- One small piece of new duplication. The rule for which template name a restore shows is decided twice: the host passes `restoreKeepsTemplate={term.scene_template_id !== null}`, and the plugin uses `restoreTemplateName(scene)` based on `own_template_id`. They agree today. `own_template_id` makes the host prop redundant.
- No new infrastructure, dependencies or import cycles.

## Key Decisions
- **I accepted the render-prop API.** A hook (`useSceneCustomize`) that returns the API plus a `dialogs` element would be equally valid. It would not be simpler: the caller would still have to place both pieces. The render function keeps the dialogs, the modal and the state in one place, and both callers read top to bottom.
- **I did not penalize the term-only props** (`inheritsUntilLoaded`, `inheritedCustomizeLabel`, `inheritedNote`, `restoreKeepsTemplate`). They are the real differences between the two callers, which the previous review said to pass in as props. Two callers with 5 and 8 props set is within reason. A third caller would be the point to reconsider.
- **The previous optional infos I1–I3 and I6 are unchanged.** That is acceptable: they were marked optional, and this cycle's fixes did not touch them.

## Open Questions / Risks
- **The host and the plugin compute the restore body's term template name from different sources:**
  - host: the `term` prop (`TermEditForm.tsx:93`);
  - plugin: `OrganizerSceneResponse.own_template_id` (`CustomizePage.tsx:82-85`).

  Both read `terms.scene_template_id`, so they agree unless the host's `term` prop is stale while the scene query is fresh, for example right after a template change saved elsewhere. Low risk; see N1.

---

## 1. Previous warnings: status

| ID | Previous finding | Status | Evidence |
|---|---|---|---|
| W1 | Restore body duplicated in host and plugin, wording drifted | **Resolved** | One `restoreBody` in `src/frontend/src/features/scenes/sceneCopy.ts:10-20`, which has no imports. The plugin imports it at `plugins/scenes/src/pages/CustomizePage.tsx:2` and uses it at `:268`. The host uses it at `SceneCustomizeControls.tsx:10,152`. The group no-template wording is fixed ("Grupa wróci do sceny bez szablonu"). The four branches are pinned by `src/frontend/src/test/sceneCopy.test.ts`. `plugins/scenes/vite.config.ts` comment updated. Small residual: see N1. |
| W2 | `GroupSceneSection` / `TermSceneSection` ~70 % the same | **Resolved** | `src/frontend/src/features/scenes/SceneCustomizeControls.tsx` (174 lines) owns the hooks, both confirms and the editor modal. `GroupEditView.tsx:25-55` is now 30 lines, and the term section in `TermEditForm.tsx:85-~140` keeps only its pick logic. The button class strings are now local (`SceneCustomizeControls.tsx:13-16`). `customScene.ts` is down to 4 exports, all logic (28 lines), from 12 exports. |
| W3 | Import cycle `useOrganizerScene` ↔ `invalidateSceneQueries` | **Resolved** | The leaf module `src/frontend/src/hooks/organizerSceneKey.ts` holds `ORGANIZER_SCENE_KEY`. `invalidateSceneQueries.ts:8-16` is a module-level constant, and the workaround comment is gone. `useOrganizerScene.ts:11-12` imports both without a cycle. |
| W4 | `matchMedia` store only for title and focus | **Resolved** | No `matchMedia` and no `WIDE_QUERY` in `SceneEditorModal.tsx`. The title switches with CSS (`:167-177`, with `ariaLabel` keeping the full name). `focusDone()` picks the visible button through `getClientRects()` (`:129-134`), which is the approach suggested last time. |

Previous infos:
- **I4** (`SceneEditor` props), **I5** (PENDING tag) and **I7** (`RestoreConfirm`) are unchanged, with no action needed.
- **I1** (lock/write helpers duplicated: `scene.py:173,204` vs `terms.py:355,363`), **I2** (`load_term_scenes` dual gate, `scenes_acl.py:104-114`; `own_scene_media_visible_to` alias parameter, `visibility.py:140`), **I3** (repeated `term_owns_scene` SQL) and **I6** (`fallbackError` on local confirms) are unchanged and still optional.

## 2. New findings

### Critical
None.

### Warning
None.

### Info

**N1. `restoreKeepsTemplate` is redundant now that the response carries `own_template_id`.**
- Evidence:
  - `TermEditForm.tsx:93` passes `restoreKeepsTemplate={term.scene_template_id !== null}`, and `SceneCustomizeControls.tsx:56-57,75,152` consumes it.
  - The plugin decides the same thing from `scene.own_template_id` (`plugins/scenes/src/pages/CustomizePage.tsx:82-85`).
- Impact: one rule with two inputs. This is a smaller version of W1's drift risk, and the prop can be stale relative to the scene query.
- Simplification: move the rule next to `restoreBody`. For example, `sceneCopy.ts` could export `restoreTemplateName(target, ownTemplateId, templateName)`, which uses only primitives so the file stays import-free. Call it from both places with the scene response. Then drop the prop.
- Before: `restoreBody(target, restoreKeepsTemplate ? templateName : null)`
- After: `restoreBody(target, restoreTemplateName(target, scene?.own_template_id ?? null, templateName))`
- Effort: 15 min. Removes 1 prop and one copy of the rule.

**N2. `editorTitle=""` for a term (`TermEditForm.tsx:88`).**
- The prop is required, but the term caller passes an empty string because `SceneEditorModal` ignores the title for terms (`SceneEditorModal.tsx:167`).
- Cosmetic. Making `editorTitle` optional (`editorTitle?: string`) would state this honestly. No behavioural impact.

**N3. `inheritsUntilLoaded={term.scene_template_id === null}` (`TermEditForm.tsx:89`) approximates `inherits` before the scene loads.**
- It only affects the label on the first render (`SceneCustomizeControls.tsx:86,99`) and is corrected once `useOrganizerScene` resolves.
- Acceptable. It is noted only because it is a fourth term-only prop that exists for one frame of correctness. If the flicker is not a real concern, rendering `customizeLabel` until load would drop it.

**N4. `SceneChangeConfirm.fallbackError` (`SceneCustomizeControls.tsx:23,127`; `TermEditForm.tsx:107`) carries previous I6 forward into the new interface.**
- `apply` is synchronous and cannot fail, so the error strings are never shown.
- Harmless. If `ConfirmDeleteDialog.fallbackError` (`ConfirmDeleteDialog.tsx:10`) were optional, both strings and the field could go.

## 3. Is `SceneCustomizeControls` proportionate?
- **Props: 10, including `children`.** The group caller sets 5. The term caller sets 8. Every optional prop has exactly one caller that needs it, and each corresponds to a spec difference: copy-on-write note, „Dostosuj dla tego terminu”, the term restore outcome, the group hint. None of them is speculative.
- **The render-prop API exposes 5 members** (`customScene`, `actions`, `replacesOwnLayout`, `confirmTemplate`, `confirmChange`). All 5 are used: group uses 4, term uses 5. The two confirm entry points are justified. `confirmTemplate` builds the shared template-change copy (including `templateNameFor`), and `confirmChange` is the term's one-off „Jak w grupie”.
- **Net size:** 174 lines of shared component, while the two sections shrank to ~30 and ~55 lines. That is roughly the −80 LOC predicted, and copy changes now happen in one place.
- **Verdict: proportionate.** The only prop I would remove is `restoreKeepsTemplate` (N1), and making `editorTitle` optional (N2) is cosmetic.

## 4. Did new complexity creep in?
- `sceneCopy.ts` (20 lines) and `organizerSceneKey.ts` (3 lines) are tiny leaf modules that exist to break coupling. They are appropriate.
- `own_template_id` on the backend is one extra column in an existing select (`scenes_acl.py:225,242,256`) and one schema field (`schemas.py:1215`). It costs nothing and replaces client-side inference.
- No new dependencies, services or configuration. No dead exports were found among the new frontend modules (`RESTORE_LABEL`, the old class constants and `WIDE_QUERY` are all gone).

## 5. Summary statistics

| Metric | Cycle 1 | Now |
|---|---|---|
| Restore-body implementations | 2 (drifted) | 1 (+ 2 inputs for the term name, N1) |
| Scene section components | 2 near-duplicates | 1 shared + 2 thin callers |
| Exports in `customScene.ts` | 12 | 4 |
| Import cycles in the scene feature | 1 | 0 |
| JS breakpoint duplicates of CSS | 1 | 0 |
| Warnings | 4 | 0 |

## 6. Conclusion
The fixes do what was asked without adding layers. Nothing blocks merge. Optional follow-up: N1, a 15-minute change that brings the restore-name rule into `sceneCopy.ts`, finishes the single source of truth that W1 started. N2–N4 are cosmetic.
