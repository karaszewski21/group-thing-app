# Reality re-check (cycle 1): group scenes

## TL;DR
- **Status: ⚠️ Issues Found. Nothing blocks the release.** W1 and I1 are resolved. The only open item is W2: nobody has run the feature live yet (the iframe in a browser, uploads, drag, a real backend). Phase 12 E2E is meant to cover that.
- **W1 is resolved.** `useSceneAutosave` now sends `saveState("idle")` when it mounts (`plugins/scenes/src/hooks/useSceneAutosave.ts`). The 409 → „Odśwież” path remounts the editor through `key={loads}`, so the host's held `"error"` clears. In `PluginHost`, `onSaveState` stores `"idle"`, so `PluginPageRoute`'s guard stops blocking. A new test, "reports idle again when a new editor mounts after a conflict", pins this behaviour, and the plugin suite passes 12/12.
- **I1 is resolved.** The runbook in `architecture.md`, step 5 "Deploy day, right after step 4", now tells the admin to create and publish a scene, set it as „Domyślna scena”, upload the meeting avatar and check a term page and a search tile.
- **New this cycle, checked live:** the nginx image and its routing. I built `src/frontend/nginx.Dockerfile` from the repo root, ran it and sent requests to it (the results are in a section further down). This closes part of W2.
- Tests (read from `test-suite-results.md`, not re-run): 0 regressions. Backend: 2185 passed, 2 baseline failures. Frontend: 49 baseline failures in 11 files. tsc 0. Plugin: 12/12.

## Key Decisions
- **I did not re-run the tests** (`skip_test_execution: true`), and relied on `verification/test-suite-results.md`. I ran only container-level checks, which no test suite covers: `nginx -t`, and a build and run of the image. I used a throwaway tag (`reality-check-scenes-nginx:tmp`), removed afterwards, so the compose tag `aj-frontend:latest` was not touched.
- **The SettingsPage seeded-token change is correct and intended.** The draft survives a new stored version while it is dirty. A save sends `seededAt`, so a foreign change becomes the server's 409, "Ustawienia zostały zmienione w międzyczasie. Odśwież stronę.", instead of a silent overwrite. The admin's own avatar write advances `seededAt` without touching the draft. Three tests cover this in `SettingsPage.test.tsx`: own upload, foreign change → 409, and the plain 409.
- **I4 is closed as a user decision.** The home "Spotkania" section keeps the 4:5 tiles, and `CHANGELOG.md` records it.

## Open Questions / Risks
- **W2 (still open, now smaller).** The nginx part is verified. Still unverified: the plugin iframe in a browser (the SDK from `/assets` through `web`), `uploadImage` end to end with storage, Stage drag on touch, `SceneView` showing real uploaded media, and the guard dialog in a real browser. This is the Phase 12 E2E scope.
- **I5 (info, new).** After the admin clicks Odśwież following a 409 on the settings page, the dirty draft still holds the old `seededAt`. Every further "Zapisz" returns 409 again until the page reloads. The server message does say "Odśwież stronę", so this works but takes an extra step. Optional fix: re-seed from `data` after a 409, or add a "Wczytaj ponownie" action.
- **I6 (info, edge case).** Suppose a non-409 save error stops the autosave queue, and the admin then moves from the editor to the template list inside the plugin. The queued change is dropped, because the host guard only blocks navigation that leaves `/admin/plugins/scenes`. When the editor mounts again, it now also clears the host's `"error"` state. This is acceptable: the change was already lost when the admin left the editor, and the error text was visible beforehand.
- I2 and I3 from the first check are unchanged and remain info level. I2: the `AppPage` baseline fixtures belong to the baseline-cleanup task. I3: saving the settings does not invalidate the scene-templates cache. Neither affects correctness.

---

## Status of previous findings

| # | Previous finding | Now | Evidence |
|---|---|---|---|
| W1 | Host stays "error" after 409 + Odśwież | ✅ Resolved | The mount effect calls `getSDK().thisPlugin.saveState("idle")`. `TemplateEditPage` remounts `TemplateEditor` with `key={loads}`. `PluginHost` stores the state as sent, and the guard compares it with `!== "idle"`. A unit test covers the sequence conflict → unmount → remount → `"idle"`. |
| W2 | No live run | ⚠️ Partly covered | The nginx image and routes are verified live (see below). The browser-level flow is left to Phase 12. |
| I1 | No deploy-day default-scene step | ✅ Resolved | The runbook has step 5 plus a post-deploy grep of the logs for orphaned files. |
| I2 | AppPage baseline tests assert `scene_template_id` | Unchanged (info) | baseline debt |
| I3 | Settings save doesn't invalidate scene templates | Unchanged (info) | `useAppSettings.update` invalidates only `APP_SETTINGS_KEY`, and `staleTime` 0 limits the effect |
| I4 | Home grid moved to 4:5 | ✅ Accepted by the user | CHANGELOG line „sekcja „Spotkania” na stronie Start też pokazuje spotkania jako kafelki 4:5” |

## Live check of the nginx image (this cycle)

- `nginx -t` on `src/frontend/nginx.conf` (with `backend` and `web` mapped as hosts) printed **syntax is ok, test is successful**.
- `docker build -f src/frontend/nginx.Dockerfile .` **succeeded**: `npm ci` and `npm run build` for the plugin, with `plugins/sdk.ts` and `sceneLayout.ts` copied in. The plugin's only imports from outside its folder are these two files, and `sceneLayout.ts` imports nothing.
- Requests against the running image:

| Request | Result |
|---|---|
| `/plugins/scenes` | `301`, `Location: /plugins/scenes/` (relative, `absolute_redirect off`) |
| `/plugins/scenes/` | `200`, `Cache-Control: no-cache`, plugin `index.html` (loads `/assets/plugin-sdk.js`, `/assets/plugin-ui.css`) |
| `/plugins/scenes/templates/abc` (deep link) | `200`, `no-cache`, `index.html` |
| `/plugins/scenes/index.html` | `200`, `no-cache` |
| `/plugins/scenes/assets/nope.js` | `404` (not `index.html`) |
| `/plugins/scenes/assets/index-<hash>.js` | `200`, `application/javascript`, `public, max-age=31536000, immutable` |

- Compose: the `frontend` service builds from the repo root with the image name `aj-frontend:latest`. Step 3 of the runbook (tag `pre-scenes`, `build backend web frontend`, `up -d --no-build`) matches this setup.

## Other changes this cycle, re-checked end to end
- **SettingsPage (`src/frontend/src/features/admin/SettingsPage.tsx`).** There is no `key={updated_at}` remount any more. The form re-seeds when it is not dirty and the stored version changes. A save sends `{max_featured_items, default_scene_template_id, updated_at: seededAt}`. The meeting avatar box validates the file client side (JPG/PNG/WebP, 15 MB, mirroring the backend), and `writeAvatar` invalidates the settings and `meeting-avatar` queries. The flow is consistent with the backend: `updated_at` is compared before the published-only check.
- **Host guard (`PluginPageRoute.tsx`).** This file did not change in this cycle. It blocks leaving `/admin/plugins/<id>`, including when the whole document unloads, while the state is not `"idle"`, and resets the state when the route unmounts.
- **CHANGELOG.** It has four lines: scenes replace the layouts and existing groups have no scene until one is set; the search tiles; the home 4:5 tiles; the admin plugin with the settings.

## Functional completeness
About 97 %. All requirement areas are implemented and wired. The previous defects are fixed, and the nginx and hosting part is now proven at container level. What remains is browser-level runtime evidence (W2), which Phase 12 covers.

## Pragmatic action plan
1. **(High, Phase 12)** Live E2E on the built stack:
   - register the manifest with the URL ending in `/plugins/scenes/`;
   - create a scene, upload a background and an avatar, drag a seat, publish it and set it as the default;
   - then check the term page, a search tile, the group edit picker and the deep link `/admin/plugins/scenes/templates/<id>`;
   - force a 409 in two tabs → Odśwież → leave the page with no dialog.

   Done when all of these work in a real browser.
2. **(Low, optional)** I5: re-seed the settings draft after a 409, or show a reload action.
3. **(Low, separate task)** I2: fix the baseline fixtures. I3: optionally invalidate the scene-templates cache after a settings save.

## Completion verdict
⚠️ **Gaps, none blocking.** W1 and I1 are fixed and verified. No regressions. The only gap left is the browser-level live run (W2), which Phase 12 covers.
