# Reality Check: user scene library (group scenes phase 3)

## TL;DR
**Status: ⚠️ Issues Found. Code-complete and internally consistent, but not yet proven end-to-end.**
- The backend, frontend and plugin contracts line up field for field and route for route. I re-ran the targeted suites and all pass:
  - backend: 293 tests;
  - frontend: 177 tests in 18 files;
  - plugin: 27 tests.
- Every step of the owner's journey has code behind it, from Konto → „Moje sceny” through blocking and delete-detach. I traced each step through the code (table below).
- Nothing has run in a browser yet. Two facts about the local environment affect Phase 12 E2E:
  1. **The local DB is already at the NEW 0119, not 0118** as the brief says. `alembic_version` = `0119`; `scene_templates.owner_party_id`/`blocked_at` and `app_settings.max_user_scenes` exist, and there are 0 user scenes.
  2. **The local `scenes` plugin manifest in the DB still has the phase-2 `scene.editor` path `/customize`.** Until it is re-registered with `/mine`, `/scenes/new` frames `/customize/new`, a route the plugin no longer has, and the editor is blank.
- No Critical code gaps. The remaining risk is runtime behaviour that unit tests cannot pin: Next's handling of `history.replaceState` from `/scenes/new` to `/scenes/<id>`, and the real iframe and postMessage round trip.

## Key Decisions
- **No code-level blocker, so the verdict is ⚠️, not ❌.**
  - The contract trace found no mismatch: field names, routes, the manifest base `/mine`, the upload allowlist, nginx and route mirroring all agree.
  - The test suites independently confirm the backend rules: limit race, delete-detach, blocked fall-through, assignability, admin list and block, and settings.
- **Not ✅ Ready.** The core "create at /scenes/new → adopt id → keep the iframe" flow depends on Next App Router behaviour that unit tests mock away. It must be seen working once in a real browser.
- **The full backend suite was not re-run, as instructed.** I accepted the work-log result for it (2257 pass / 2 baseline failures) and re-ran only the feature suites.

## Open Questions / Risks
1. **Plugin manifest re-registration (local and every environment).** The DB manifest currently says `scene.editor` → `/customize`. Phase 12 must first run `PUT /api/plugins/scenes/manifest` with `plugins/scenes/manifest.json` (path `/mine`). The architecture runbook already lists this step for deploys.
2. **The running containers are stale.** `web` and `frontend` (nginx) were built before this change, and there is no `backend` container. E2E should use the dev host (`next dev` :5173, plugin dev server :3005 per the manifest URL, a backend from the current code). The old backend image must not start: its compose start runs `alembic upgrade head` with the deleted phase-2 revisions and would fail on the unknown head.
3. **`replaceAddress` from `/scenes/new` to `/scenes/<id>` crosses segments** (`new/page.tsx` → `[id]/page.tsx`).
   - Next 14.1+ syncs a native `replaceState` into router state without fetching the new tree. The code relies on this: `initialId` is frozen in `useState`, and the frame path is fixed.
   - The admin `PluginPageRoute` precedent stays inside one segment, so this exact case is unverified.
   - Also to check: Back/Forward after the mirror, and a reload at `/scenes/<id>`, which should load the `[id]` page directly.
4. **Minor behaviour gaps (Low):**
   - `/scenes/not-a-uuid` gives the "error" view with retry (backend request validation → 400), not not-found.
   - At the limit, the picker's „＋ Utwórz własną scenę” still leads to `/scenes/new`. There the plugin shows the 409 limit message, and the host shows „Nowa scena” with a disabled delete. The result is honest but costs the user a round trip.
5. **Accepted risks, carried over from the spec:**
   - user-scene images are unmoderated; blocking is the only remedy;
   - `owner_party_id` has no ON DELETE rule, so account deletion must handle it later;
   - `datetime.utcnow()` deprecation warnings (project-wide pattern).

---

## 1. Existing verification state
| Source | State |
|---|---|
| `implementation/implementation-plan.md` | 144 `[x]`, 0 `[ ]` |
| `implementation/work-log.md` | Groups 1–17 complete. Full suites against the baseline: backend 2257 pass / 2 stale baseline failures, vitest 49 failures in the same 11 baseline files, tsc 0, eslint 39 (baseline), mypy 15, ruff 34/64, plugin 27/27 + tsc -b + vite build |
| `verification/spec-audit.md` (pre-implementation) | Pass-with-concerns: 1 High (picker guard), 5 Medium. All were addressed in code (see §4). |
| `implementation/visual-coverage.md` | All 7 screen/component IDs covered. One documented, owner-approved deviation: no „Odrzucić zmiany?” dialog on the picker link. |
| `verification/visual-fidelity.md` | Not yet produced (E2E pending) |

## 2. Tests re-run here
| Suite | Command scope | Result |
|---|---|---|
| Backend | `test_user_scene*.py`, `test_scene*.py`, `test_group_scenes.py`, `test_term_scenes.py`, `test_search_scenes.py`, `test_app_settings_api.py`, `test_authorization_matrix.py`, `test_module_boundaries.py` | **293 passed** (88 s) |
| Frontend | SceneEditorPage, SceneLibraryView, UserScenesPage, sceneEditorViewState, sceneUsage, useMyScenes, usePluginMessageHandler, PluginMessageHandler, ScenePicker, GroupFormScene, TermEditFormScene, SettingsPage, AccountView, routeManifest, reservedSlugs, proxy, ssrSafety, SceneView | **177 passed / 18 files** |
| Plugin | `plugins/scenes` vitest | **27 passed / 5 files** |

## 3. Owner journey vs code (claim → reality)
| Step | Evidence | Reality |
|---|---|---|
| Konto → „Moje sceny” | `AccountView.tsx:51` → `viewPath("scenes")`; reserved slug `scenes` on both stacks; `/scenes` in `PROTECTED_PREFIXES` | ✅ wired |
| `/scenes` with „Moje sceny” + „Systemowe” | `SceneLibraryView.tsx`: `useMyScenes` (counter `n z max`, limit notice, disabled „＋ Nowa scena” at the limit, greyed blocked tiles) + `useSceneTemplates` | ✅ wired |
| Create at `/scenes/new` (full page) | Host: `SceneEditorPage` frames `<point.path>/new` → `/mine/new`. Plugin: `OwnSceneNewPage` POSTs `/api/scenes` once (StrictMode ref guard), then `navigate('/mine/<id>', replace)`. `RouteReporter` reports it; host `onRouteChange` → `reportedSceneId("/mine", path)` → `replaceAddress('/scenes/<id>')` + `setAdoptedId`. The view state keeps `editor` for an adopted id, and the frame path is frozen. | ✅ in unit tests; **runtime unproven** (Risk 3) |
| Edit at `/scenes/<id>` | Plugin `/mine/:id` → `TemplateEditPage mode="own"` → `ownSceneAutosave` (PUT without `is_published`/`sort_order`, uploads, avatar DELETE). Backend `UpdateSceneRequest` has `extra="forbid"` and the same field set. | ✅ contract matches |
| Uploads | Plugin `hostApp.uploadImage('/api/scenes/<id>/(background\|avatar)')`; host allowlist `^/api/scenes/${UUID}/(background\|avatar)$`; nginx `scene_uploads` 6 r/m burst 6, 16 MB; storage I/O before the lock in `_set_media` | ✅ |
| Save-state guard | Plugin `saveState` saving/idle/error; host `useNavigationGuard(saveState !== "idle")` with „Wyjdź mimo to”. A 409 limit reports idle. | ✅ |
| Pick in group/term picker | `ScenePicker` used by `GroupFormFields` (edit), `TermEditForm`, `AddTermView`, `FirstTermStepperOrganizer`. It has two radiogroups and the link outside both. Backend `queries.assignable` = `(system ∧ published) ∨ (own ∧ ¬blocked) ∨ current`, run under the row lock inside `mapped_transaction_conflicts`. | ✅ |
| Rendered on group/term/search/organization tiles | `effective_template_id` uses unblocked correlated subqueries → admin default; `scene_columns` adds `scene_is_user_scene`. Budget tests pass (search, org layout, term). | ✅ backend-tested; visual check pending |
| Admin lists user scenes, blocks/unblocks | `/api/admin/user-scenes` (row 85, ADMIN), counts `{all, active, blocked}`, `owner_name`, `usage`. The frontend `AdminUserScenePage` type matches exactly. Sidebar/MobileDrawer „User scenes”. | ✅ |
| Admin per-user limit | `app_settings.max_user_scenes` 0–100 default 20, `StrictInt` PUT, `SettingsPage` text-numeric field. Create re-counts under the party `FOR NO KEY UPDATE` lock (two-session race test). | ✅ |
| Delete a used scene → detach | `delete_my_scene`: lock referencing groups → terms → template `FOR UPDATE` → outbox file delete → `DELETE`; FK `ON DELETE SET NULL` (0119). Host: `removeQueries` before `navigate('/scenes', replace)`, so the deleted scene never flashes not-found. The confirm text includes usage counts. | ✅ |

## 4. Spec-audit findings: resolved in code?
| Finding | Status |
|---|---|
| H1 picker guard | Resolved as option (a) by owner decision: no guard, drafts persist (`ScenePicker` doc comment; visual-coverage deviation) |
| M1 delete vs save deadlock | `update_group`/`create_term`/`update_term` wrapped in `mapped_transaction_conflicts`; delete locks referencing rows first; two-session test → 204 + 400, never 500 |
| M2 indexes | Partial `ix_groups_scene_template_id`/`ix_terms_scene_template_id` built concurrently in 0119 |
| M3 delete refetch → not-found | `removeQueries` + `deleted` short-circuit in `resolveSceneEditorView` |
| M4 iframe remount | `adopted` keeps `editor`; tested ("iframe never remounts on id adoption") |
| M5 committed rows break downgrade tests | Cleanup in `finally` (work log Groups 3/5); full suite green against baseline |

## 5. Gaps
| # | Severity | Gap | Evidence | Impact |
|---|---|---|---|---|
| G1 | High (env, not code) | The local plugin manifest has `scene.editor` → `/customize` | `plugins.manifest` row for `scenes` in the local DB | `/scenes/new` and `/scenes/<id>` load a non-existent plugin route until re-registered. E2E fails for the wrong reason. |
| G2 | Medium (unverified) | Cross-segment `replaceState` mirror never run in Next | Unit tests mock `next/navigation` | If Next remounts or fetches the `[id]` tree, the iframe could reload. The ref guard does not survive a remount, so a second draft is possible. |
| G3 | Medium (env) | Stale `web`/`frontend` images; no current backend container | `docker compose ps` | E2E against containers would test old code |
| G4 | Low | Non-UUID id gives the error view, not not-found | `sceneEditorViewState.ts`: error only when not 404 | Cosmetic |
| G5 | Low | Picker link at the limit leads to a page that only says "limit reached" | `ScenePicker` link is unconditional | Minor UX round trip |

## 6. Pragmatic action plan (Phase 12)
| # | Action | Success criteria | Priority | Effort |
|---|---|---|---|---|
| 1 | Re-register the local `scenes` manifest (`PUT /api/plugins/scenes/manifest` with the repo `manifest.json`, path `/mine`) | DB manifest shows `"path": "/mine"` for `scene.editor` | Critical | 5 min |
| 2 | Run the dev host: current backend code on :8080 (DB already at the new 0119; do not start the old backend image), `next dev` :5173, plugin dev server :3005 | `/api/scenes` answers 200 for a logged-in user | Critical | 10 min |
| 3 | E2E create flow: Konto → „Moje sceny” → „＋ Nowa scena” → the URL becomes `/scenes/<id>`, the iframe does not reload, exactly one row exists (`SELECT count(*) FROM scene_templates WHERE owner_party_id IS NOT NULL`), then Back/Forward and a reload at `/scenes/<id>` | One draft; editor stays; reload opens the same scene | Critical | 20 min |
| 4 | Edit: rename, upload background/avatar, see „Zapisano”; leave during save → „Wyjdź mimo to” | Saved values are visible in `/scenes` | High | 15 min |
| 5 | Pick the own scene in group edit and in a term; check the term page, a search tile and the organization page | The own scene's avatar and stage render | High | 20 min |
| 6 | Admin: `/admin/user-scenes`, block, then check the fall-through on the tiles; owner sees the greyed tile, the blocked card and a picker option offered only while it is the current value; unblock restores | Matches the AC behaviour | High | 15 min |
| 7 | Admin limit: set 1 → library disabled with the notice; `/scenes/new` shows the limit message; set 0 → disabled copy | Correct 409 copy, no second row | Medium | 10 min |
| 8 | Delete a scene used by a group and a term → confirm shows the counts → `/scenes`; group/term fall back to group or default | Detached, no not-found flash | High | 10 min |

## 7. Completion verdict
**⚠️ Gaps (code complete, runtime unverified).** The implementation is real rather than stubbed: every requirement maps to working, tested code, and the cross-stack contracts agree. It becomes ✅ once Phase 12 passes steps 1–8. The decisive check is step 3, the `/scenes/new` → `/scenes/<id>` mirror without a second draft.
