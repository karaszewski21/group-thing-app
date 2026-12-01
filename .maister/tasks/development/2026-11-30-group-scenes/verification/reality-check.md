# Reality check: group scenes, phase 1

## TL;DR
- **Status: ⚠️ Issues Found.** The feature is wired end to end and works on the data paths I traced. The admin builds scenes in the plugin, picks a default scene and a meeting avatar, and the organizer picks a scene for the group and the term. Scene resolution goes term → group → default → none. The feature covers the term page with the organizer hint, the 4:5 search tiles, the nginx-hosted plugin and migrations 0115–0118.
- The targeted tests I ran pass: 147 backend tests, 11 plugin tests and `tsc -b`. On the frontend, 406 tests pass; the only failures are the known baseline failures in `AppPage` and the `TermPage` place card.
- Nothing blocks the release. The one real defect: after a 409 conflict and "Odśwież", the host keeps the plugin marked "error", so the "Zapis zmian…" dialog appears when nothing is pending.
- Biggest remaining risk: nothing was checked in a running app. No stack was up: only postgres was running, nothing answered on :5174, :8080 or :5173. So the plugin iframe on the same origin, drag on touch and the nginx image with a real backend are verified only by code and unit tests.

## Key Decisions
- **Verdict is ⚠️ and not ❌.** Every requirement in requirements.md, scope-clarifications.md and clarifications.md is implemented and connected from the API to the UI. The defects I found are recoverable UX issues, not data or security problems.
- **Spec-audit findings re-checked in code.** All of them are resolved:
  - H1: the plugin `index.html` loads the SDK from a literal `/assets/...` path, and the Vite dev server proxies `/assets`.
  - M2: validation raises `ValueError` in the service, so the Polish text is the top-level `message`.
  - M3: there is a separate `AppSettingsUpdateRequest`, and the form no longer remounts when `updated_at` changes.
  - M4: the navigation guard accepts `pathname === null`.
  - M5: uploads return `SceneTemplateAdminResponse`, and the autosave queue takes the next token from it.
  - M6: `viewerPartyId` is in the `content` view.
  - L12: removing the last seat is blocked.
- **Approved deviations, not counted as gaps:**
  - The organization tile has no locality or counts lines (user-approved, audit M1).
  - The `scenes` slug is not reserved (spec R4.6 dropped it).
  - The home "Spotkania" section now uses the 4:5 grid, a side effect that is listed in the work log.

## Open Questions / Risks
- **No runtime verification.** Before release, someone should open `/admin/plugins/scenes` once in a browser, against the built nginx image. Check that the SDK loads, uploads work through the host, autosave works, the guard dialog appears, and dragging works on touch.
- **Visible regression right after deploy (by design).** Every existing group loses its visualization until the admin creates a scene and sets it as the default. The runbook has no step that says "create one scene and set it as the default right after deploy", so the gap lasts as long as ops takes.
- **Same-origin sandbox.** The plugin iframe has `allow-same-origin` on the host's origin. This is an accepted risk, documented in architecture.md.

---

## Reality vs claims

| Claim (work-log / spec) | Reality | Evidence |
|---|---|---|
| Admin CRUD API, uploads, 409 on stale token, 409 on unpublishing the default | ✅ Works | `app/scenes/service.py`: settings row locked `FOR SHARE`, then the template `FOR NO KEY UPDATE`, then the `updated_at` compare, then the default guard. Uploads put files before taking the lock and stage the old keys for outbox deletion. `test_scene_templates_api.py` and `test_scene_template_uploads.py` pass. |
| Polish 400 messages reach the plugin | ✅ | `domain/layout.py` raises `ValueError`. Plugin `domain.ts::request` reads `body.message`, and the autosave shows "Nie udało się zapisać: <reason>". |
| Settings: default scene (published only) + meeting avatar + public read | ✅ | `settings/service.py` compares `updated_at` before the published check (L8). The public route is mounted in `main.py`. Matrix row 83 is widened to POST/DELETE `/meeting-avatar`, and row 84 covers the scene admin API. `useAppSettings` invalidates `meeting-avatar` after writes. |
| Group PATCH / term create+update `scene_template_id`, published-or-current rule | ✅ | `groups/infrastructure/scenes_acl.py::check_assignable` runs under the row lock. `model_fields_set` semantics are respected: omitted = unchanged, `null` = inherit/default. |
| Resolution term → group → default → none, batched | ✅ | `scenes/queries.py::effective_template_id` builds `COALESCE(term, group, (SELECT default FROM app_settings))`. `load_term_scenes` and `load_group_scenes` each run one statement. The search branches use LEFT JOINs inside the single UNION. Budgets hold (`test_search_api`, `test_organizer_page_queries` pass). |
| Term page: SceneView with viewer first, organizer-only hint when there is no scene | ✅ | `TermVisualization.tsx`: when `scene === null`, it renders `AddSceneHint` only if `view.isOrganizer`, linking to `/groups/:id/edit` (the route exists). `buildVisualizationFamilies(group, viewerPartyId)`. |
| Tile fallback: avatar → background → system avatar → brand colour | ✅ | Server side, `queries.scene_avatar` uses the avatar, then the background with its fit. Client side, `SceneAvatar.tsx` falls back to `useMeetingAvatar(avatar === null)`, then to the initial on the brand colour. |
| Pickers: group "Domyślna scena (…)"/"Bez sceny", term "Jak w grupie (…)", unpublished current shown as "niedostępny" | ✅ | `ScenePicker.tsx`. The group edit, add-term, stepper and term-edit forms are all wired, and the `group` source comes from `myGroups` (getGroup includes `scene` and `scene_template_id`). `GroupFormDescription.test` checks that `updateGroup` sends `scene_template_id`. |
| Search 4:5 tiles for term/event/group/org | ✅ | Four `*SearchTile.tsx` files. The meta includes `scene_avatar`, `banner_thumb_url` and `logo_thumb_url`/`cover_thumb_url`. `test_search_scenes.py` and `searchTiles.test.tsx` pass. |
| Plugin: list, editor, autosave, `saveState` through the single listener | ✅, with one defect (W1) | `PluginProvider` gets an `onSaveState` option, with no second listener. `PluginPageRoute` uses `useNavigationGuard` and `UnsavedChangesDialog`. The upload allowlist accepts 15 MB scene uploads. |
| Hosting: custom nginx image, deep-link fallback, `no-cache` index | ✅ (by config) | `nginx.Dockerfile` copies `plugins/sdk.ts` and `sceneLayout.ts`. In `nginx.conf`, `try_files` falls back to `index.html`, and `= /plugins/scenes/index.html` gets `no-cache`. `PluginFrame::pluginSrc` keeps the `/plugins/scenes/` prefix. Not exercised live. |
| Migrations 0115–0118, `lock_timeout`, round trip, runbook, CHANGELOG | ✅ | `test_scene_migrations.py` passes (4). The runbook (architecture.md §"Deploy / rollback for group scenes") and the CHANGELOG entry exist. |
| "Full vitest = baseline" | ✅ for my targeted subset | 19 files: 406 passed. The 13–14 failures were all baseline: 12 in `AppPage` and the `TermPage` place card. The first run reported 14 failures and the verbose re-run listed 13, so one of them is flaky. |

## Issues

| # | Severity | Location | Issue | Fixable | Suggestion |
|---|---|---|---|---|---|
| W1 | warning | `plugins/scenes/src/hooks/useSceneAutosave.ts` (`report` sends only on change, initial status is `idle` and is never sent); `pages/TemplateEditPage.tsx` (reload remounts `TemplateEditor`) | After a 409 conflict, the host's save state is `"error"`. Clicking "Odśwież" remounts the editor with a fresh hook that never reports `"idle"`. Leaving the plugin page then shows "Zapis zmian w kreatorze jeszcze trwa albo się nie udał" although nothing is pending. The user can click past it, but it erodes trust in the guard. | yes, small | Send `getSDK().thisPlugin.saveState("idle")` once when the hook mounts. Alternatively, report `"idle"` before reloading. |
| W2 | warning | whole feature | No runtime or browser verification, because no stack was running. The unverified paths are: the iframe on the same origin with the SDK from `/assets` through nginx, the `uploadImage` flow end to end with storage, Stage drag on touch and pan, and `SceneView` rendering real uploaded media. The work log also leaves the "visual eye-check of /admin/plugins/scenes" open. | yes | Before release, build the `frontend` image, `docker compose up`, register the manifest, then create, publish and set as default one scene. Confirm that the term page, a search tile and the group edit picker show it. |
| I1 | info | `architecture.md` runbook, steps 3–5 | Groups have no visualization until the admin sets a default scene. The runbook does not tell ops to do this right after deploy. | yes | Add step 5b: create one scene in the plugin, publish it, set it in `/admin/settings`, and upload the meeting avatar. |
| I2 | info | `src/frontend/src/test/AppPage.test.tsx` | The integrated group-edit and add-term tests assert `scene_template_id: null`, but they are among the 12 baseline failures, so they guard nothing. `GroupFormDescription.test.tsx` and `AddTermViewAttendancePoints.test.tsx` (passing) do cover the payloads. | yes (separate task) | Fix the stale `AppPage` fixtures in the baseline-cleanup task. |
| I3 | info | `features/admin/SettingsPage.tsx` / `hooks/useAppSettings.ts` | Saving a new default does not invalidate `scene-templates` or the group and term queries. The default `staleTime` is 0, so they refetch on the next mount. Visible staleness only within one open view. | yes | Optional: also invalidate `[SCENE_TEMPLATES_KEY]` after `update`. |
| I4 | info | `src/frontend/src/features/home/HomeFeed.tsx` | The home "Spotkania" section moved to the 4:5 grid. This was not requested; it is a consequence of sharing `MEETING_GRID_CLASS`. | n/a | Confirm with the user that this is acceptable. |

No critical issues.

## Integration points checked
- **Host ↔ plugin messages.** `saveState` is validated against `idle|saving|error` and sent fire-and-forget to `onSaveState`. `pluginFetch` is limited to `/api/`. `uploadImage` rules match `/api/admin/scene-templates/<uuid>/(background|avatar)` with a 15 MB limit and JPEG/PNG/WebP only. The origin check uses the manifest URL, which is the same origin in production.
- **Lock order.** Settings first, then the template, in both the template PUT and the settings PUT. The group or term row is locked before `check_assignable` takes `FOR SHARE` on the template. This is consistent, and I see no deadlock cycle.
- **Module boundaries.** `app/scenes` reads the default through its own Core table ref, so there is no import cycle with settings. Groups, settings, search and pages reach scenes only through `infrastructure/scenes_acl.py`. `test_module_boundaries.py` passes.
- **Storage off.** Every response builder returns `None` images when `storage is None`. Uploads answer 409 with "Dodawanie zdjęć jest chwilowo niedostępne".

## Functional completeness
About 95 %. All 14 requirement areas are implemented. The missing part is evidence that it runs in a real browser and container (W2), not code.

## Pragmatic action plan
1. **(High, ~15 min)** Fix W1: send `saveState("idle")` when the autosave hook mounts. Done when, in a test, conflict → Odśwież → leaving the page shows no dialog.
2. **(High, ~45 min)** Run the live smoke test from W2 on the built images. Done when the scene shows in the plugin list, on the term page, on a search tile and in the group edit picker, and a deep link `/admin/plugins/scenes/templates/<id>` loads the editor.
3. **(Medium, ~10 min)** Add runbook step I1 so groups get a default scene on deploy day.
4. **(Low)** Do I3 and confirm I4 with the user.

## Tests run in this check
- Backend, from `src/backend` with `uv run --no-sync python -m pytest`: `test_scene_layout`, `test_scene_migrations`, `test_scene_template_uploads`, `test_scene_templates_api`, `test_group_scenes`, `test_term_scenes`, `test_search_scenes`, `test_app_settings_api`, `test_search_api`, `test_organizer_page_queries`, `test_module_boundaries`, `test_public_term`, `test_group_access`. Result: **147 passed**.
- Frontend: 19 feature and regression files. Result: **406 passed**. The failures are only the baseline `AppPage` (12) and the `TermPage` place card. Separately, `GroupFormDescription` and `AddTermViewAttendancePoints`: 11 passed.
- Plugin: `npm test` gave 11 passed, and `tsc -b` exited 0.

## Completion verdict
⚠️ **Gaps.** Functionally complete and consistent with the user's decisions. Fix W1, and run one live smoke test of the plugin and term page on the built images before release.
