# Spec audit: Group scenes, phase 1 (pre-implementation)

## TL;DR
Verdict: **pass-with-concerns** (⚠️ Mostly Compliant). The spec is complete, consistent with the user's decisions and implementable against the current codebase. The architecture claims all hold: the leaf `app/scenes` with no settings cycle, the lock order, one UNION ALL with LEFT JOINs and no new statements, the single global `PluginProvider` listener, and migrations 0115–0118.
Issues: **0 critical, 1 high, 6 medium, 15 low.**
The one high issue: the plugin's `.env.development` and `.env.production` files are git-ignored and docker-ignored. As written, the production plugin never loads the SDK.

## Key Decisions
- **No critical findings.** Nothing in the spec breaks core functionality or data. The high finding affects only the admin plugin in production, and it has a one-line fix.
- **The organization-tile deviation is rated medium, not low.** The design INDEX makes the Phase 4 mockups binding. The Phase 5 gate accepted only three deviations (`key`, `updated_at` token, required `default_scene_template_id`). Dropping the mockup's locality and counts lines is a fourth deviation, and the user has not approved it.
- **Problems that implementation would surface as compile errors are rated low**, for example the inaccurate deletion list and `api/organizations.ts`. Problems that would ship a silent runtime bug are rated medium.

## Open Questions / Risks
- **Organization tile** (R10.2, Key Decisions): the binding mockup shows "Warszawa, Ursynów" and "4 grupy · 12 terminów". Should we keep these lines, at extra statement cost, or does the user accept dropping them?
- **Assigned unpublished templates:** resolution ignores `is_published`, so an assigned template that was later unpublished keeps rendering on term pages and tiles. That seems intended (I-11), but the spec never says so.
- **"Viewer first" means the caller's own party** (`viewer_party_id`), not "my family". If a spouse signed up under their own party, the viewer is not seated first.

---

## Verified claims (no finding)
| Claim | Evidence |
|---|---|
| Latest migration is 0114 → 0115–0118 free | `src/backend/alembic/versions/0114_featured_items.py` is last |
| `0114` style `SET LOCAL lock_timeout = '5s'` | `0114_featured_items.py:40,53` |
| `layout_mode` VARCHAR(10) NOT NULL default CIRCLE (0117 downgrade) | `0035_group_layout_mode.py:36-42` |
| 0069 outbox staging pattern | `0069_vinted_categories.py:56,93` |
| Row 83 exists and sits before the catch-all; `/api/public/` GET PUBLIC row | `app/core/authorization_matrix.py:288`, `:60`, `:301` |
| `_SETTINGS_IMPORTERS`, MODULES boundary tests (pages/search infra exempt) | `tests/test_module_boundaries.py:24,73-94,261-279` |
| No scenes↔settings import cycle; Core `table()` approach is viable | `app/settings/*` imports only core/db/settings today |
| Search: one `union_all`, `_row` typed columns, `_meeting_results`, storage available in `search()` | `app/search/application/search.py:447-488,723-746,763-831,897-924` |
| `event_banners` 1:1 (LEFT JOIN cannot duplicate rows) | `app/events/models.py:105` `uq_event_banners_event_id` |
| Media slot = newest APPROVED per `owner_party_id`/kind | `app/media/models.py:38-50` |
| `set_event_banner` pipeline and lines | `app/events/service.py:429-490`, `router.py:133-146` |
| `MAX_UPLOAD_BYTES` 15 MB, Polish `ValueError` → 400 | `app/storage/images.py:15,46`, `app/core/errors.py:161,192` |
| `OBJECTS_DELETE` location | `app/storage/outbox_listener.py:16` |
| Budgets: search ≤7 / acceptance ≤8, SCHEDULE 13, GROUP_TERMS 5 | `tests/test_search_api.py:108,217`, `test_search_acceptance.py:336`, `test_organizer_page_queries.py:30,35` |
| Single global listener; no other consumer of `usePluginMessageHandler` | `plugins/host/PluginHost.tsx:46-50`; grep shows no feature usage |
| `PluginFrame` loses a base path today (`new URL(path, url)`) | `plugins/slots/PluginFrame.tsx:57` |
| Upload rule table (5 MB banner only) | `plugins/host/PluginMessageHandler.ts:30-36` |
| `PluginMenuItems` at Sidebar l.44–64, gated `hasPluginManagement \|\| isAdmin` | `components/layout/Sidebar.tsx:44-64,92` |
| `myGroups` = `getGroup(id)` per led group (raw + resolved scene reachable) | `features/panel/AppDataContext.tsx:299-306` |
| `MyTermResponse` built from `TermResponse.model_dump` (extra keys ignored) | `app/groups/application/terms.py:204-209` |
| `GroupTermsHero` reuses `GroupCard` | `features/group-terms/blocks/GroupTermsHero.tsx:3,11` |
| `plugins` slug already reserved; frontend set ⊆ backend set (parity test) | `app/organizations/slugs.py:59`, `test/reservedSlugs.test.ts:30-34` |
| User decisions applied: no `key`, `updated_at` token, required `default_scene_template_id`, 409 on unpublishing default, no seed, no counts, nginx hosting, separate public avatar read, I-2/I-3/I-11/I-12 | spec Key Decisions, R1–R14 |

---

## Critical Issues
None.

## Important Gaps

### H1. The plugin's SDK URL is in `.env.*` files that git and Docker both ignore (High)
- **Spec:** R13.3. `index.html` loads the SDK from `%VITE_PLUGIN_SDK_URL%`. `.env.development` sets `http://localhost:5173/...` and `.env.production` sets `/assets/plugin-sdk.js`. R13.9 loads `plugin-ui.css` "the same way as the SDK".
- **Evidence:**
  - `.gitignore:9-11` ignores `.env` and `.env.*` (except `.env.example`), so neither file can be committed.
  - `.dockerignore:15` ignores `**/.env*`, so the nginx image build (R14.1, context = repo root) would not see them either.
  - Without the variable, Vite leaves the literal `%VITE_PLUGIN_SDK_URL%` in `index.html`.
- **Impact:** the plugin is blank in production, which breaks Success Criterion 11.
- **Fix:** put `/assets/plugin-sdk.js` and `/assets/plugin-ui.css` literally in `plugins/scenes/index.html`, and in dev add `server.proxy: { "/assets": "http://localhost:5173" }` to `vite.config.ts`. Alternatives: set `ENV VITE_PLUGIN_SDK_URL=/assets/plugin-sdk.js` in the `nginx.Dockerfile` build stage and define the dev default in `vite.config.ts` through `loadEnv` with a fallback. Do not use committed `.env.*` files.

### M1. The organization search tile departs from the binding mockup without user approval (Medium)
- **Spec:** Key Decisions ("organization search tile shows only…"), R10.2, and the Visual Design row `component:organization-tile`.
- **Evidence:**
  - `analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html` shows "Warszawa, Ursynów" and "4 grupy · 12 terminów" on each organization tile.
  - `design-context/INDEX.md` says the Phase 4 mockups are binding over the spec.
  - The Phase 5 gate approved only the `key`, `updated_at` and settings-PUT deviations.
- **Fix:** get explicit user confirmation, or recover the data inside the existing organizations branch (correlated subqueries in the same statement, +0 statements) and keep the lines.

### M2. The Polish validation message ends up in `fieldErrors`, not in `message` (Medium)
- **Spec:**
  - R1.6 says PydanticCustomError makes "the API answer 400 with the Polish message".
  - R13.5 says plugin "errors carry the server `message`".
- **Evidence:**
  - `app/core/errors.py:130-137`: `RequestValidationError` → `message: "Validation failed"`, and the Polish text sits under `fieldErrors["layout.total"]` (etc.).
  - `src/frontend/src/api/problem.ts:46-51` renders that as "Validation failed: layout.total: …".
- **Fix:** either have the plugin `domain.ts` surface the first `fieldErrors` value, or validate in `service.py` with `ValueError`. The second option is what `app/settings/service.py::_validate` does; `value_error_handler` returns the plain message. Then correct the R1.6 wording.

### M3. The settings form remounts on every `updated_at` change, and the request type equals the response type (Medium)
- **Spec:** R11.3 says "The form keeps its local draft and saves with the `updated_at` from the latest query data, so an upload does not cause a self-inflicted 409". R2.2 adds `meeting_avatar` to the response, and the request keeps `extra="forbid"`.
- **Evidence:**
  - `features/admin/SettingsPage.tsx:36-37` renders `<SettingsEditor key={data.updated_at} …>`. A meeting-avatar upload bumps `updated_at` (spec Risks), so the editor remounts and the unsaved draft is lost.
  - `hooks/useAppSettings.ts:16` types `update` as `(request: AppSettingsResponse)`, and `api/settings.ts:16` does the same. Once the response gains `meeting_avatar`, a request typed as the response either fails `tsc` or sends `meeting_avatar`, which `extra="forbid"` rejects with 400.
- **Fix:**
  - Drop the `key` remount and seed the draft once. Track "dirty" and re-seed only when the form is not dirty.
  - Pass `updated_at` from the latest query data at submit time.
  - Add a separate `AppSettingsUpdateRequest` TS type `{max_featured_items, default_scene_template_id, updated_at}`.

### M4. The navigation-guard predicate dereferences a null `pathname` (Medium)
- **Spec:** R12.3: `useNavigationGuard((next) => saveStateOf(id) !== "idle" && !next.pathname.startsWith(basePath))`.
- **Evidence:** `routing/navigationGuard.ts:5-8` documents that `pathname` is `null` when the document itself is left (reload or closed tab). The predicate as written throws `TypeError` exactly in the reload/close case that Success Criterion 1 ("Leaving during a save … triggers the guard") must cover.
- **Fix:** use `(next) => saveStateOf(id) !== "idle" && (next.pathname === null || !next.pathname.startsWith(basePath))`. Import the hook from the `routing/navigation` facade, as in `features/editor/AppearanceEditor.tsx:5,74`.

### M5. The upload endpoints' response shape is not specified, but the autosave queue depends on it (Medium)
- **Spec:**
  - R1.9 table: `POST …/background` and `POST …/avatar` say only what they replace. Only `DELETE …/avatar` "returns 200 with the admin response".
  - R13.8: "Each response's `updated_at` becomes the next token", and uploads are serialized in the same queue.
- **Evidence:** an upload bumps `scene_templates.updated_at` (the BaseEntity `version_id_col`, `app/core/base_model.py:61-67`) and resets `background_fit`. Without the new row in the response, the next autosaved PUT carries a stale token, gets a 409 and shows "Odśwież".
- **Fix:** state that both upload POSTs return 200 `SceneTemplateAdminResponse` with the new `updated_at`, `background_fit: null` (background) and `avatar_uploaded`. Also state the shape of `GET /api/admin/scene-templates` (bare array or wrapper) and that `POST` returns 201 `SceneTemplateAdminResponse` (see L10).

### M6. The term view state does not expose `access`, so the spec's `access.*` references do not match the code (Medium)
- **Spec:** R8.3 uses `access.is_organizer` for the hint, and `termViewModel.buildVisualizationFamilies` sets `isViewer` from `access.viewer_party_id`.
- **Evidence:**
  - `features/terms/termViewState.ts:21-33,47-57`: the `content` view flattens `access` into `isOrganizer`/`isMember`/…, and the raw `access` is not kept.
  - `TermVisualization.tsx:10-14` reads `view.group` only.
  - `buildVisualizationFamilies(group)` takes only the group (`termViewModel.ts:56`).
- **Fix:**
  - Add `viewerPartyId: string | null` to the `content` view in `resolveTermView`, and extend its `it.each` table tests (standard `frontend/components.md`).
  - Change `buildVisualizationFamilies(group, viewerPartyId)`.
  - Have `TermVisualization` read `view.isOrganizer`.

## Minor Discrepancies (Low)
| # | Spec location | Evidence | Fix |
|---|---|---|---|
| L1 | R4.6 and runbook step 2: reserve the slug `scenes` | The reason was static art in `public/scenes/` (`analysis/codebase-analysis.md:21`), and that art is cancelled (I-4). The plugin lives at `/plugins/scenes/`, and `plugins` is already reserved (`app/organizations/slugs.py:59`). | Drop the reservation and its collision query (minimal implementation), or give a new reason. |
| L2 | R8.4 deletion list | `LayoutModeIcon` is used only in `GroupsView.tsx:6,77`. `GroupDetailsPage.tsx:12,170` has its own `LAYOUT_LABEL` and an "Układ" row. `GroupsView.tsx:15` has its own `LAYOUT_LABEL`. `api/organizations.ts:2,92` still uses `layout_mode`. `tests/test_group_layout_mode.py` exists. | List these explicitly: delete the "Układ" row, both local `LAYOUT_LABEL`s and `test_group_layout_mode.py`, and change `api/organizations.ts` to `scene_avatar`. |
| L3 | R13.1: user-event is "pinned to the versions `src/frontend` already uses" | `src/frontend/package-lock.json` has no `@testing-library/user-event`. | Pin an explicit version, or use `fireEvent` and drop user-event. |
| L4 | R12.6: add `theater` → `Drama` to `resolveIcon` | `components/shared/Icons.tsx:40-54` already maps kebab names to lucide icons, so `"drama"` resolves with no code change. `"theater"` would resolve to lucide `Theater`, not `Drama`. | Use `icon: "drama"` in the manifest and drop the map entry, or keep the entry knowingly. |
| L5 | Reuse table: `routing/navigationGuard.ts::useNavigationGuard` | The standard requires the `routing/navigation` facade. | Reference the facade import. |
| L6 | R1.9 and R1.10: "category enum order" | `category` is VARCHAR (`_enum_column`), so `ORDER BY category` sorts alphabetically. | Spell out a `CASE` ordinal (or `array_position`) in SQL. |
| L7 | R1.9 PUT step 3: template `FOR UPDATE` | Template rows are FK targets of `groups`, `terms` and `app_settings`. The INDEX lesson (featured items) prefers `FOR NO KEY UPDATE` for referenced rows. No cycle exists today. | Use `FOR NO KEY UPDATE` for the template PUT and uploads. |
| L8 | R2.3 order: 400 published check, then 409 `updated_at` | `app/settings/service.py:66-70` compares first. A stale form whose chosen template was meanwhile unpublished gets 400 instead of "refresh". | Compare `updated_at` before the published check. |
| L9 | R1.9 and R2.4: lock the row, then process and put the image | Inherited from `set_event_banner` (`events/service.py:441-470`). It holds the template (or settings) lock through `process_upload` and two storage PUTs, which blocks organizers' group/term saves (template `FOR SHARE`) or template PUTs (settings `FOR SHARE`) for seconds. | Run `process_upload` before taking the lock. Optional. |
| L10 | R1.9: response shapes of `GET` list and `POST` create | Not stated (array vs `{templates}`; 201 body). | Specify them (see M5). |
| L11 | R3.5 `PublicCircleResponse.scene` and R1.11 `load_scenes_by_ids` | No frontend consumer of the group-level public `scene` is defined: the term page uses `term.scene`. `load_scenes_by_ids` is not used by any ACL listed in R3/R4. | Drop both, or name their consumers (minimal implementation). |
| L12 | R13.7: Delete/Backspace and the slider removing a seat | With one seat left, removing it makes `seats` empty and `rest = total`, which R1.6 rejects. Autosave then loops on "Nie udało się zapisać". | Disable seat removal when `seats.length === 1` (and at the slider's lower bound). |
| L13 | R8.2 `SceneAvatar` positioned by `imageBox` | `imageBox(naturalWidth, naturalHeight, fit)` needs the image loaded first. The spec does not describe the onLoad measurement or the pre-load state (layout shift, SSR-safe). | Specify: until load, CSS `object-fit: cover` centred; after `onLoad`, apply `imageBox`. |
| L14 | R7 `seatCountLabel` examples | Only 1/2/5 are given. The full Polish rule (2–4 except 12–14 → "miejsca"; else "miejsc") is needed. The mockup's "22 miejsc" is wrong. | State the rule and test 12, 22 and 25. |
| L15 | Misc | "The slugs test" is `tests/test_organizations.py:118-131`. Baselines: the spec says mypy 19, memory says 15 (2026-11-26), so take a fresh one (the spec already says so). nginx `/plugins/scenes/` has no `Cache-Control: no-cache` for `index.html`. The "Kto przychodzi" heading and the section `aria-label` from mockup B are not in R8.3. | Clarify in the plan. |

## Clarification Needed
1. **Organization tile:** keep "locality" and "N grup · M terminów" from the binding mockup, or accept dropping them (M1)?
2. **Assigned unpublished templates:** confirm they keep rendering everywhere until the organizer changes them.
3. **`viewer_party_id`:** should "my family first" also seat a family member's party first, or only the caller's own party?

## Extra Features (not in requirements)
- The `scenes` reserved slug (L1).
- `PublicCircleResponse.scene` and `load_scenes_by_ids` with no consumer (L11).
- The `theater` icon-map entry (L4).

## Recommendations
1. Fix H1 before planning the nginx and plugin task group: literal `/assets/...` URLs plus a Vite dev proxy.
2. Amend R11.3 (M3), R12.3 (M4), R1.9 (M5, L10), R8.3 and `termViewState` (M6), and R1.6 or `domain.ts` (M2) in the spec. These are one-line clarifications.
3. Ask the user about M1. The other open questions can default to the spec's current reading.
4. Fold the low items into the implementation plan's task notes.
