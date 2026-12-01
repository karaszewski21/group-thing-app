# Code Review Report: Re-verification Cycle 3

**Date**: 2026-12-01
**Path**: fixes for W4, W1, I9, I10, I11 and I12 (see scope)
**Scope**: all (focused)
**Status**: Clean. Only info items remain.

## TL;DR
- W4 is fixed. Closing the editor resets the form's pick: the group goes back to its saved id, the term to `SAVED_SCENE_PICK`. This happens on every close. C1 and the confirms still hold. The ref always holds the latest callback, so there is no stale closure.
- I9, I10, I11 and I12 are fixed. W1 is fixed for the case it named (one hung storage call, about 95 s, now fits under 120 s). A request with two slow storage phases can still pass 120 s (info).
- The nginx regex locations do not overlap each other or the other routes. They proxy exactly like `/api/`.
- No regressions found. The targeted tests pass: 4 files, 35 tests (GroupFormScene, TermEditFormScene, ModalSheet, sceneCopy).

## Key Decisions
- The editor's writes never change a group's `scene_template_id` (`update_scene`/`upload_image` only write layout, fit, dim and images, `app/groups/application/scene.py:282-360`). So `onChange(group.scene_template_id)` resets to the right id even if the callback comes from the render before `load` finished. For a term, copy-on-write pins `scene_template_id` (`scene.py:229-236`). The term form's `SAVED_SCENE_PICK` sends no scene field (`TermEditForm.tsx:207-209`), so the server value cannot be overwritten either way.
- I reviewed the code and ran only the targeted tests listed above, not the full suites.

## Status of Earlier Findings

| ID | Status | Evidence |
|----|--------|----------|
| W4 | **Resolved** | `SceneCustomizeControls.tsx:91-94,175-178`: the ref is refreshed after every commit, and `onClose` (called in `finally` after `invalidateSceneQueries`, `SceneEditorModal.tsx:75-83`) calls it. Group: `GroupEditView.tsx:34`. Term: `TermEditForm.tsx:94`. The reset is unconditional, so the group goes back to its saved id even when the editor changed nothing. A pick made after closing still goes through `confirmTemplate`/`confirmChange` (`GroupEditView.tsx:42-46`, `TermEditForm.tsx:98-120`). Tests: `GroupFormScene.test.tsx:208` and `TermEditFormScene.test.tsx:236-270` (both term variants). C1 test `TermEditFormScene.test.tsx:174` still passes. |
| W1 | **Resolved for the stated case; residual noted (info)** | `nginx.conf:80-97`: 120 s read/send timeouts on the scene upload/delete and GET/PUT routes. One hung call is about 95 s, which now fits. See I-A for the two-phase worst case. |
| I9 | **Resolved** | `media/service.py:713`: `.order_by(Media.id)` before `with_for_update(read=True)`. In PostgreSQL, LockRows runs above Sort, so rows are locked in id order. The rows chosen do not change: the WHERE clause is the same, and `_newest_approved` picks by `max(created_at, id)`, a total order that does not depend on row order (`service.py:108-114`). |
| I10 | **Resolved** | `ModalSheet.tsx:41,77-78,96`: the `useId()` heading id is used for `aria-labelledby` only when `ariaLabel` is undefined. `useId` gives the same id on the server and the client, and `ModalSheet` reads no browser globals during render (the opener lookup is guarded with `typeof document`). `SceneEditorModal` passes `ariaLabel={fullTitle}`, so the term editor's empty `title=""` still gets a name. Tests: `ModalSheet.test.tsx:155,168`. |
| I11 | **Resolved** | `nginx.conf:81`: `burst=6 nodelay` on the 6 r/min zone. An active editor session can make six uploads in a row before being limited. |
| I12 | **Resolved** | Both sides now use the same import-free `restoreTemplateName(target, own_template_id, templateName)` (`sceneCopy.ts:10-17`). Host: `SceneCustomizeControls.tsx:158`. Plugin: `plugins/scenes/src/pages/CustomizePage.tsx:2,261`. `restoreKeepsTemplate` has no remaining references. Test: `sceneCopy.test.ts:31-41`. |

## nginx Location Check
- The regex locations are anchored and do not overlap. `^/api/(groups|terms)/[^/]+/scene/(background|avatar)$` and `^/api/(groups|terms)/[^/]+/scene$` cannot both match one URI. Neither matches the auth regex, `/api/email/unsubscribe/`, `= /api/public/search` or `= /api/categories`. Regex locations take priority over the plain prefix `/api/`, and no other route under `/api/{groups,terms}/{id}/` ends in `/scene` or `/scene/(background|avatar)` (the router has only `_SCENE_PATH`, `/{slot}` and `/custom`, `app/groups/router/scene.py`). `DELETE …/scene/custom` falls through to `/api/`, which is correct because it never copies.
- Proxying matches `/api/`: `proxy_pass http://backend:8080;` with no URI passes the original path and query unchanged. The `proxy_set_header` lines are inherited from the server block (neither location sets its own). `client_max_body_size 16m` is the same. `token_safe` access logging is inherited.

## Critical Issues
None.

## Warnings
None.

## Informational

### I-A. W1 residual: a request with two slow storage phases can exceed 120 s
- **Location**: `src/frontend/nginx.conf:85-86,94-95`, `src/backend/app/groups/application/scene.py:325-360`, `app/media/service.py:680-750`
- **Description**: An upload stores the new image and its renditions before the lock. Then, for a term's first write, it copies the group's images under the lock. If both phases hit a slow store, the bound is about 95 s each, so about 190 s in total. Copy failure also runs `_delete_copies`/the inner cleanup delete, which can wait up to the same bound. In the failure path the backend rolls back, so a 504 there matches the real outcome. In the slow-but-successful path, nginx can answer 504 while the backend commits, which is the original W1 symptom, now only in a rare two-phase case.
- **Fixable**: false (trade-off)
- **Suggestion**: Accept and note it in the runbook ("a 504 on a scene upload may still have saved; reload the editor"). Or skip copying the slot being uploaded (cycle-1 I1/I2), which shortens the copy phase.

### I-B. A pick dropped on editor close is not announced
- **Location**: `src/frontend/src/features/scenes/SceneCustomizeControls.tsx:175-178`
- **Description**: An organizer who picked a template, opened „Dostosuj” and closed it sees the picker quietly go back to the saved scene. This is the intended fix for W4, and the tile state shows the result, but the form gives no text or live-region hint.
- **Fixable**: true
- **Suggestion**: Optional. Show a short note in the scene section (e.g. „Wybór szablonu cofnięty — scena została dostosowana”). Only if the UX review asks for it.

### I-C. The group reset uses the callback from the last committed render
- **Location**: `src/frontend/src/features/groups/GroupEditView.tsx:34,120`
- **Description**: The ref holds the latest committed callback. If `load({silent})` changed `myGroups` but React has not committed yet when `onClose` runs, `group.scene_template_id` is the earlier value. The editor never changes a group's template, so this matters only if another organizer changed the template at the same time. The form was seeded with the old id anyway, and a save sends the form value regardless.
- **Fixable**: false (no action needed)
- **Suggestion**: None. Listed only to record the reasoning.

## Metrics
- Max function length (changed code): `SceneCustomizeControls` about 115 lines, mostly JSX (unchanged in shape from cycle 2)
- Max nesting depth: 4
- Potential vulnerabilities: 0
- N+1 query risks: 0
- Targeted tests: 35/35 passed (4 files)

## Prioritized Recommendations
1. (Optional) Add the I-A note to the scene runbook. Consider the cycle-1 I1/I2 change (skip copying the uploaded slot).
2. (Optional) I-B: a short reset note in the scene section.
