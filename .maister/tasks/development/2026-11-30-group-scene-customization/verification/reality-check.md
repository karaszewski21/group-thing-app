# Reality Check: Group scenes phase 2 (organizer scene customization)

## TL;DR
- **Status: ⚠️ Issues Found. The work is ready to deploy once it has been tried by hand once.** The backend, the host panel and the plugin are wired together correctly along the whole path. The organizer reaches the button in the edit form, the modal opens, and `{target, id}` passes through PluginFrame and the rebuilt SDK bundle to `/customize`. The plugin then calls `/api/{groups|terms}/{id}/scene…` and gets `OrganizerSceneResponse` back with 200.
- Targeted re-runs are green: backend 24/24 (organizer API, end-to-end, resolution, privacy), frontend 37/37 (modal, hook, term/group forms, SDK context, message handler, summary), plugin 28/28. `vite build` of the plugin succeeds.
- **Nobody has run the feature live yet.** The local DB is at `0118`, and the local `scenes` manifest has no `scene.editor`. No browser or e2e run exists. Every host ↔ iframe check uses a mocked SDK.
- There are no critical gaps, 2 warnings and 4 info items. The main warning: an upload 409 (a duplicate image, or storage turned off) goes down the "conflict" path. That path drops queued layout edits and shows „Odśwież”.

## Key Decisions
- The full suites were not re-run. The work-log "Implementation Complete" table, which matches the baseline, is taken as evidence. I re-ran only the scene-specific suites listed below.
- I did not upgrade the local dev DB or register the manifest, because both would change the user's environment. Doing this live check is the first item of the action plan.
- The owner-review items from the work log are not counted as defects: no pad under the organizer spot, template tiles under a customized term, the accent-coloured „W weryfikacji”, Esc inside the iframe, and the generic `{target}` route.

## Open Questions / Risks
- How the queue handles a 409 on an upload (W1): should a duplicate image or "storage off" be a plain error that the editor can retry, instead of a "conflict" that halts it?
- Admin takedown does not reach term copies, PRIVATE images are stored public-read, and there is no scan. These are accepted risks, recorded in architecture.md.
- The VPS B service name `moderation-cron` in the runbook was not checked against `../group-thing-ai`.

---

## 1. Claimed vs actual

| Claim | Reality | Evidence |
|---|---|---|
| 7 organizer routes, all 200 with `OrganizerSceneResponse` | True | `app/groups/router/scene.py`. `/custom` is declared before `/{slot}`, so „Przywróć szablon” is not swallowed by the slot route. `tests/test_organizer_scene_api.py` passes |
| Plugin expects 200 on every call | True | `plugins/scenes/src/domain.ts::ownerSceneRequest` checks `ok = 200`, and the backend answers 200 everywhere |
| SDK context `{target, id}` reaches `/customize` | True | `PluginFrame.tsx` spreads `contextData` into the `RENDER{…}` string (window.name + hash). `plugin-sdk/context.ts:27-28` keeps the two fields. **The rebuilt bundle** `public/assets/plugin-sdk.js` (Dec 1 12:13) contains `i.target===\`group\`||i.target===\`term\`` |
| `scene.editor` registered by the plugin | True in code, **not in any environment** | `plugins/scenes/manifest.json` declares `{type: scene.editor, path: /customize, priority: 50}`, and `main.tsx` routes `/customize`. The local DB row `plugins.scenes` has no `scene.editor` |
| Modal reachable from the panel forms | True | `GroupEditView.tsx::GroupSceneSection` and `TermEditForm.tsx::TermSceneSection` render „🎨 Dostosuj …” when `resolveExtensionPoints(usePlugins().data, SCENE_EDITOR)` is non-empty, then mount `SceneEditorModal`. Both edit pages are gated on `myGroups` (the groups the caller leads). `GET /api/plugins` is READ (row 13), which every account has |
| Organizer uploads go through the host allowlist | True | `PluginMessageHandler.ts:69` `^/api/(groups|terms)/<uuid>/scene/(background|avatar)$`, 15 MB, JPEG/PNG/WebP |
| saveState drives the modal status and close guard | True | `usePluginMessageHandler` forwards `onSaveState`. The modal is the panel's only `message` listener (PluginHost is mounted only under `admin/(shell)`), so no request gets two responses |
| Copy-on-write, token 409, cleanup of copied files | True | `application/scene.py::_copy_on_write`, `_copying_write` (rollback + `_delete_copies`), `update_scene` token check under the lock. `test_scene_end_to_end.py` passes |
| C1: plain „Zapisz” never resets | True | `TermEditForm.tsx:281-282` sends `scene_template_id` only for an explicit `template` or `group` pick. The group form sends the field, but an equal value is a no-op without a lock (R6.1). `TermEditFormScene` C1 test passes |
| „Jak w grupie” = full reset, template change replaces only the layout | True | `application/terms.py::_reset_to_group_scene`, `_lock_template_change`, `circles.py::_lock_template_change`. `test_scene_resolution.py` (7) passes |
| PRIVATE images member-only | True | `visibility.py::own_scene_media_visible_to`, used by the loaders that take a viewer. `test_scene_privacy.py` passes |
| Deployable | Mostly | The nginx Dockerfile copies `plugins/sdk.ts` and `sceneLayout.ts`, the only cross-imports (checked). Web `prebuild` rebuilds the SDK. The runbook in architecture.md (lines 1127-1136) covers dump, building 3 images, migrations, manifest re-registration and a lossy downgrade |

## 2. Gaps

### Critical
None.

### Warning
**W1: an upload 409 halts the editor as a "conflict" and drops queued edits.**
- Claim: the 409 banner is for "someone else changed the scene".
- Reality: `useSceneAutosave.ts:110-112` treats **every** ApiError 409 as a conflict. It runs `queue.current = []`, shows the server message with the „Odśwież” button, and halts all further saves. The backend also returns 409 for a duplicate image („To zdjęcie jest już dodane jako tło sceny.”) and for missing storage („Dodawanie zdjęć jest chwilowo niedostępne”).
- Example: the organizer drags a seat (a PUT is queued), then picks an image identical to the one just copied from the group. The upload gets a 409, the queued PUT is discarded, and the host shows „Nie zapisano”. Gotowe then asks „Zamknij mimo to”.
- It also happens after a 60 s `uploadImage` client timeout: the retry duplicates the stored file and turns into a conflict.
- Impact: a lost seat change and a confusing „Odśwież” for what is really a file problem. No data is corrupted.

**W2: the feature has never run end to end.**
- Claim: AC 16–24 pass.
- Reality: only unit and integration tests exist. The frontend and plugin tests mock `window.PluginSDK` and the API modules. There is no `visual-fidelity.md` and no browser run. The local DB is at revision `0118`, and the `scenes` manifest is registered without `scene.editor`, so the button is hidden locally today.
- Impact: none of the following has been observed working for real:
  - the iframe actually loading `/customize` in the wide sheet;
  - the iframe's full height;
  - the focus sentinels;
  - a real multipart upload through the host;
  - the token round-trip of a naive-UTC `scene_updated_at` serialized and parsed back.

  Each has a test, but none has been run in a real browser.

### Info
- **I1.** Production depends on three manual steps: rebuild `web` (SDK bundle), rebuild `frontend` (nginx plugin build) and re-register the manifest in each environment. If the manifest step is skipped, „Dostosuj” silently disappears (AC 24 behaviour). The modal also shows „Kreator sceny jest teraz niedostępny” if the plugin is disabled while the modal is open. This is documented in the runbook and is a deploy-checklist item, not a code gap.
- **I2.** `GET /api/{t}/{id}/scene` is called for every edit-form render (`useOrganizerScene(..., true)`), even with no `scene.editor` plugin. This is harmless: one extra read for organizers only.
- **I3.** The generic `/api/{target}/{target_id}/scene` route answers 400 for an unknown prefix, and OpenAPI shows `{target}`. No other route collides with it (checked: the only other `scene` paths are `/api/admin/scene-templates…` and `/api/public/scene-templates`).
- **I4.** A DELETE background/avatar on an inheriting term makes it own its scene even when the group had nothing to copy. This is as specified (R5.9). The term then stops following later group changes, which some organizers may not expect.

## 3. Integration points

| Integration point | Status |
|---|---|
| Backend ↔ frontend contract (`OrganizerSceneResponse`, `background_dim`, `customized`, nullable template id/name) | Consistent. Group 13 checked it field by field, and the hook and summary tests pass |
| Backend ↔ plugin (`domain.ts` type guard `isOrganizerScene`, PUT body `{layout, background_fit, background_dim, scene_updated_at}` = `UpdateOwnerSceneRequest`) | Consistent |
| Auth: matrix row 85 (PUT/DELETE EDIT), rows 26/32 GET, rows 27/33 POST; profile → 404 → 403 | Consistent, `test_authorization_matrix` passes |
| Invalidation after close or restore (7 prefixes + `load({silent})`) | Implemented, and the list is pinned in a test |
| DB: 0119/0120 single head, migration round-trip tests | Passing per the work log. Not applied locally |

## 4. Functional completeness
About 95 %. Every AC 16–24 path exists in code with tests. The missing 5 % is W2: the feature has not been seen working live. W1 is a robustness gap in an error path.

## 5. Action plan

| # | Task | Done when | Priority | Effort |
|---|---|---|---|---|
| 1 | Run it live: `alembic upgrade head` locally, `PUT /api/plugins/scenes/manifest` with the updated manifest, `npm --prefix plugins/scenes run dev` + host dev. As the organizer, open group edit → „Dostosuj scenę”, drag a seat, upload a background, set the dim, close with Gotowe; then term edit → „Dostosuj dla tego terminu” (copy-on-write), „Przywróć szablon”, then a plain „Zapisz” | The term page and search tile show the custom layout, background and dim. The term is copied once. Zapisz keeps the customization. A second tab gets the 409 banner | High | 1–2 h |
| 2 | In `useSceneAutosave`, separate the upload or DELETE 409 from the token conflict: treat a 409 on a media op as a normal error (drop that op, keep the queued PUT, show the server message), and keep "conflict" for PUT 409s only | A plugin test shows that a duplicate upload 409 leaves a queued layout PUT sent and no „Odśwież” banner | Medium | 1 h |
| 3 | Put steps 3–5 of the 0119–0120 runbook (rebuild web + frontend, re-register the manifest, check `/admin/photos`) on the release checklist | The release checklist names them | Medium | 10 min |
| 4 | Optional: an e2e-test-verifier pass against the mockups in `analysis/design-context/` | `visual-fidelity.md` exists | Low | 1 h |

## 6. Verdict
**⚠️ Gaps, but no blocker.** The code wires all three parts (backend, host panel, plugin) together correctly, and the targeted suites pass. Do a single manual run (action 1) before shipping, and fix W1 if possible.

### Evidence from this run
- `uv run --no-sync python -m pytest tests/test_organizer_scene_api.py tests/test_scene_end_to_end.py tests/test_scene_resolution.py tests/test_scene_privacy.py`: 24 passed
- `npx vitest run` SceneEditorModal, useOrganizerScene, TermEditFormScene, GroupFormScene, pluginSdkContext, PluginMessageHandler, CustomSceneSummary: 37 passed
- `plugins/scenes`: `npx vitest run` 28 passed; `npx vite build` OK
- Local DB: `alembic_version = 0118`; `plugins` row `scenes` has no `scene.editor`
