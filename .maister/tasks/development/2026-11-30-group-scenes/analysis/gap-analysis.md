# Gap Analysis: Group scenes, phase 1

## TL;DR
Nothing about scenes exists yet. There is no `scene_templates` table, no `app/scenes` module, no `plugins/scenes`, no `saveState` message, no `SceneView`/`SceneAvatar`/`ScenePicker`, and no image on search term/group results. The hard-coded `GroupLayoutMode` (CIRCLE/PITCH/TABLE) with its three React layouts is what gets replaced. The clarifications make the scene optional: `scene_template_id` is nullable on both groups and terms, nothing is mapped, and there is a system default avatar in settings. That creates a third display state, "no scene", which the spec never designed for, and it adds a settings upload the spec does not have. Most open decisions come from those two changes, from nginx serving the plugin (today nginx is a stock image with a mounted conf and serves no static files), and from where usage counts are computed.

## Key Decisions
- Characteristics: modifies existing code + creates new entities + data operations + UI heavy. There is no reproducible defect — the task is a feature, and nothing is reported as broken.
- Change type is **modificative**: removing `layout_mode` changes public response shapes and removes today's visualization for every existing group. Compatibility is **moderate**. `.maister/docs/standards/backend/migrations.md` says there is no production deployment yet, but exact-key-set tests pin every shape.
- Settled by the clarifications and NOT re-asked here: nginx same-origin plugin hosting, no picker on group create, nullable-forever `groups.scene_template_id`, no CIRCLE/PITCH/TABLE mapping, no scene section on the term page without a scene, the default avatar uploaded in `/admin/settings`, 160×200, and the plugin menu in `MobileDrawer`.
- Scene resolution becomes three-valued: term template → group template → `null`. `resolve_scene` and the search `COALESCE` join must use LEFT JOINs (the spec's inner `JOIN` would drop terms and groups without a scene from search results).

## Open Questions / Risks
- **Visible regression at deploy**: every existing group loses its visualization until an organizer picks a scene. That needs a CHANGELOG entry. There is no organizer notice (none was requested).
- **The plugin cannot be reached in production without three infra pieces**: (a) a way to put `plugins/scenes/dist` where nginx can read it (`nginx:1.27-alpine` with only a conf bind-mount today), (b) an SDK `<script>` URL that is not the hard-coded `http://localhost:5173/...`, and (c) manifest registration in each database (today a manual `curl PUT`). Without all three, the admin has no way to create or edit templates (an orphaned CREATE/UPDATE at layer 3).
- **The search budget** (≤7 statements per mode; acceptance ≤8) has to absorb the scene LEFT JOINs, the event banner join and the system default avatar read.
- **A content-heavy SVG/layout port** (17 drawings and 9 geometries, 160×100 → 160×200) whose quality can only be checked visually.
- **`isValidImageUrl`/`SafeImage` reject relative `/scenes/*.svg`.** The scene components must bypass them.

## Summary
- **Risk Level**: Medium-High
- **Estimated Effort**: High
- **Detected Characteristics**: modifies_existing_code, creates_new_entities, involves_data_operations, ui_heavy

## Task Characteristics
- Has reproducible defect: no
- Modifies existing code: yes (`GroupLayoutMode` removal across groups/pages/search plus about 10 frontend files, group/term forms, search tiles, the plugin host protocol, admin nav, settings)
- Creates new entities: yes (`scene_templates`, `app/scenes`, `plugins/scenes`, `features/scenes/*`, default avatar setting)
- Involves data operations: yes (template CRUD minus DELETE, group/term assignment, media upload and delete, default avatar upload)
- UI heavy: yes (renderer, picker, search tiles, group card, admin editor plugin, settings field)

## Gaps Identified

### Missing Features
- **`scene_templates` + `app/scenes` BC**: missing. The closest patterns are `app/settings` (admin CRUD, `updated_at` compare → 409) and `events.set_event_banner` (upload → w1600/w400 → outbox delete). Migration head is `0114_featured_items`, so 0115+ is free.
- **Admin API `/api/admin/scene-templates*`**: missing. It needs matrix row 84 (ADMIN) before the catch-all. `/api/public/scene-templates` is covered by the public GET row.
- **`plugins/scenes`** (editor, drag, autosave, Vitest): missing. No plugin has tests, there is no pointer-drag code anywhere, and there is no autosave or debounce hook.
- **Host `saveState` message + `onSaveState` option**: missing. `PluginProvider` installs one global handler with no options.
- **Scene upload rules in `UPLOAD_IMAGE_RULES`**: missing. Only the event banner exists today, at 5 MB. The scene rules need 15 MB and POST (DELETE avatar goes through `pluginFetch`).
- **Plugin production hosting**: missing in `docker-compose.yml`, `src/frontend/nginx.conf` (no `location /plugins/`), and the plugin `index.html` SDK URLs (all `http://localhost:5173/assets/plugin-sdk.js`).
- **`features/scenes/` (`sceneLayout.ts`, `SceneView`, `SceneAvatar`, `ScenePicker`), `api/scenes.ts`, `hooks/useSceneTemplates.ts`, `public/scenes/*.svg`**: missing.
- **Search term/event tiles (4:5)**: missing. Today `MeetingResultTile` is a row with a calendar card. The names `TermCard` and `EventCard` are already taken, so use `TermSearchTile`/`EventSearchTile`.
- **`EventMeta.banner_thumb_url`, `TermMeta.scene_avatar`, `GroupMeta.scene_avatar`**: missing.
- **System default meeting avatar (clarification 4)**: missing. `app_settings` has only `max_featured_items`, and its PUT is a full-replace JSON body. Uploads need new routes, which need the row-83 regex (`^/api/admin/settings$`) widened or a new row. There is also no public read path for the avatar.
- **`GroupAccessDetails.viewer_party_id`**: missing. `TermPage.activePartyId` is the selected family, not the viewer.
- **`scenes` in backend `RESERVED_SLUGS`**: missing.

### Incomplete Features
- **Admin nav**: `Sidebar.PluginMenuItems` shows `menu.main` plugins, but `MobileDrawer.tsx` does not (clarification 6). A user with only `PLUGIN_MANAGEMENT` sees "Sceny" but gets 403 from `/api/admin/scene-templates`.
- **`PluginPageRoute`**: has no navigation guard hook-up.
- **Term write sites** (`TermEditForm`, `AddTermView`, `FirstTermStepperOrganizer`/`useFirstTermStepper`, `termDraft.ts`, `AppDataContext.handleAddTerm`): none carries any visual field. All of them need `scene_template_id` (omitted / null / id).

### Behavioral Changes Needed
- **Group visualization**: from a `layout_mode` switch over 3 React layouts to a data-driven `SceneView`, or to **no section** when the scene is null.
- **`GroupCard`**: from `CircleVisualMini` + `LAYOUT_LABEL` to a `SceneAvatar` thumbnail (system default or brand fallback without a scene).
- **Search events mode**: from a single-column list of rows to a 2/3/4-column grid of 4:5 tiles for terms and events. Group and organization results stay `DirectoryRow` in the same `<ul>` (see decision I-6).
- **Panel `GroupsView`/`GroupDetailsPage`**: `LayoutModeIcon` and the layout label lose their data source.
- **`create_term`**: must not copy the group scene (unlike price/payment).

## User Journey Impact Assessment

| Dimension | Current | After | Assessment |
|-----------|---------|-------|------------|
| Reachability (organizer, group scene) | `layout_mode` select in `GroupFormFields` (create + edit) | picker only in the **edit** form ("Wygląd grupy"). Not offered on create | ⚠️ one extra step. A new group starts with the "poorer" page and has no prompt to pick a scene |
| Reachability (organizer, term override) | n/a | "Wygląd spotkania" in 3 term write sites | ✅ |
| Reachability (admin editor) | n/a | Sidebar + MobileDrawer "Sceny" → `/admin/plugins/scenes/` | ⚠️ depends on hosting and manifest registration (decisions C-1, I-7) |
| Reachability (default avatar) | n/a | `/admin/settings` field | ✅ |
| Discoverability (scene picker) | 6/10 (select inside the form) | 6/10 edit-only. Rises to 8 if an empty-state hint is added (I-3) | 0 |
| Discoverability (search term tile) | 7/10 | 9/10 (image tile) | +2 |
| Flow integration | layout is always shown | term page without a scene loses its visual block, legend and family-selection scroll. The participant list remains | ⚠️ intended by the user ("biedna wersja"), but a regression for all existing groups at deploy |

Personas: **admin** (plugin editor and settings avatar), **organizer** (pickers), **member/guest/anonymous** (renderer, tiles; PRIVATE group reduced view must still carry `scene`), **PLUGIN_MANAGEMENT-only** (sees the menu, gets 403: acceptable, but decision I-8).

## Data Lifecycle Analysis

### Entity: SceneTemplate

| Operation | Backend | UI | Access | Status |
|-----------|---------|-----|--------|--------|
| CREATE | missing (`POST /api/admin/scene-templates`) + seed 0116/0117 | missing (plugin list, "Nowy szablon") | missing: no prod hosting and no manifest registration; no MobileDrawer | ❌ (planned; blocked on C-1/I-7 in prod) |
| READ (admin) | missing (`GET` list with counts, `GET {id}`) | missing (plugin) | as above | ❌ planned |
| READ (public) | missing (`GET /api/public/scene-templates`, embedded `scene` in group/term/public/pages, search meta) | missing (`ScenePicker`, `SceneView`, `SceneAvatar`, tiles) | forms, term page, search, org page | ❌ planned |
| UPDATE | missing (`PUT {id}` + background/avatar upload, DELETE avatar) | missing (plugin autosave) | as CREATE | ❌ planned |
| DELETE | intentionally none (unpublish only, FK RESTRICT) | none | n/a | ✅ by design |

### Entity: group/term scene assignment

| Operation | Backend | UI | Access | Status |
|-----------|---------|-----|--------|--------|
| SET (group) | missing (`UpdateGroupRequest.scene_template_id`) | missing (picker in `GroupFormFields`, edit only) | group edit view | ❌ planned |
| CLEAR (group → none) | undefined: the spec says reject explicit null, but the column is now nullable forever | undefined | undefined | ⚠️ decision I-2 |
| SET / INHERIT (term) | missing (create + update requests; omitted / null / id) | missing (3 write sites) | term forms | ❌ planned |
| READ | missing (`resolve_scene`, batched) | missing | term page, public, cards, search | ❌ planned |

### Entity: system default meeting avatar
| Operation | Backend | UI | Access | Status |
|---|---|---|---|---|
| CREATE/UPDATE (upload) | missing | missing (`SettingsPage`) | `/admin/settings` | ❌ planned |
| READ | missing: no public path to the value | missing (tiles) | search, org page, group terms hero | ❌ decision C-3 |
| DELETE (back to brand fallback) | not specified | not specified | — | ⚠️ decision C-3 |

**Completeness (planned scope)**: 100% once decisions C-1, C-3, I-2 and I-7 are resolved. With the spec as written, the prod editor path and the avatar READ/DELETE are unresolved (~75%).
**Orphaned operations**: templates CREATE/UPDATE would be orphaned in production if the plugin is not served or registered. The default avatar would be written but never read if there is no read path.
**Missing touchpoints** for scenes: panel `GroupsView`/`GroupDetailsPage` (layout icon), `GroupTermsHero` (via `GroupCard`), the organization page group tile (pages BC), `PublicKragGrupyPage`, OG/metadata images (not in the spec; see I-9).

## Issues Requiring Decisions

### Critical (Must Decide Before Proceeding)

1. **C-1 How nginx gets the plugin files and the SDK URL in production**. Today `nginx:1.27-alpine` only bind-mounts a conf. Plugins hard-code `http://localhost:5173/assets/plugin-sdk.js`.
   - Options: (A) a custom nginx image (multi-stage: `npm ci && vite build` of `plugins/scenes` with `base: "/plugins/scenes/"` → `/usr/share/nginx/plugins/scenes`) plus a relative `/assets/plugin-sdk.js` (Vite env-switched: absolute :5173 in dev, relative in build); (B) build the plugin into the `web` Next image's `public/plugins/scenes/` and let nginx just proxy to `web` (no nginx change; SPA deep links need a rewrite in Next); (C) a host bind-mount of a locally built `dist` (manual build step in the runbook).
   - Recommendation: **A**. Self-contained, deep-link fallback via `try_files ... /plugins/scenes/index.html`, no coupling to the Next build, reproducible.
2. **C-2 Search: how a scene-less term/group renders, and the JOIN type**. The spec's inner `JOIN scene_templates ON COALESCE(...)` drops rows with no scene, which after clarification 3 means **all** existing groups and terms.
   - Options: (A) LEFT JOIN, `scene_avatar: null` in meta, frontend shows the system default or brand fallback; (B) LEFT JOIN and the backend substitutes the system default avatar into `scene_avatar` (meta never says "no scene").
   - Recommendation: **A** for the join, with the default-avatar delivery decided in C-3. Required for correctness; an inner join would be a defect.
3. **C-3 System default avatar: storage, read path and removal** (clarification 4 adds it; the spec has no design).
   - Options: (A) nullable `app_settings.default_meeting_avatar_key` (new revision), `POST`/`DELETE /api/admin/settings/meeting-avatar` (multipart, w1600/w400, outbox delete of the old keys; matrix row 83 regex widened to `^/api/admin/settings(/meeting-avatar)?$`), and the **backend** fills `default_avatar` from that column into each tile response (search via a scalar subquery inside the existing statement so the budget holds; pages and group-terms likewise); (B) same storage, but a public `GET /api/public/settings/meeting-avatar` (or a field on an existing public bootstrap read) fetched once by a `useDefaultMeetingAvatar` hook with a long `staleTime`, and tiles fall back client-side; (C) store it as a `media` row (needs `party_id`; does not fit).
   - Recommendation: **B**. One small cached read, no change to every tile query or query budget, and `scene_avatar` stays a truthful "this scene's avatar or null". It includes DELETE, so the admin can go back to the brand fallback.

### Important (Should Decide)

1. **I-1 Migration split** (the standard says new columns go in a separate revision from a new table).
   - Options: (A) `0115_scene_templates` (table) → `0116_group_term_scene_columns` (nullable FKs) → `0117_seed_scene_templates` (data, no mapping) → `0118_drop_group_layout_mode` (+ `0119_app_settings_meeting_avatar` per C-3); phase 2 then starts at 0120; (B) the spec's three revisions with the columns bundled into 0115.
   - Default: **A**. Rationale: it follows `migrations.md`, and it is cheap since 0115+ is free.
2. **I-2 Can an organizer clear the group scene** (go back to "none")? The spec rejected explicit null under NOT NULL; the column is now nullable forever.
   - Options: (A) yes, the picker has a "Bez sceny" option and PATCH accepts `null`; (B) no, once picked a group always has a scene (null → 400).
   - Default: **A**. Rationale: it keeps the lifecycle symmetric. Picking the wrong scene must be undoable, and null is now a legitimate, rendered state.
3. **I-3 The term page and term form when the group has no scene**.
   - Options: (A) the term-form picker's first option reads "Jak w grupie (brak sceny)", and the organizer sees a hint on their own term page ("Wybierz scenę grupy" link to group edit) while others see nothing; (B) no hint, purely the clarified "poorer" page.
   - Default: **A**, only the organizer-only hint. Rationale: with no picker on create, this is the only discoverability path and keeps discoverability at about 8/10 instead of 5. It does not change what members see.
4. **I-4 Seed scope given no mapping: keep the neutral "Krąg" (`ring`, no background)**?
   - Options: (A) seed 18 incl. `ring` (organizers who liked CIRCLE can pick it; its tile uses the system default or brand fallback); (B) seed only the 17 illustrated scenes.
   - Default: **A**. Rationale: it is the closest replacement for today's CIRCLE groups and costs one JSON entry.
5. **I-5 Where admin usage counts ("N grup i M terminów") are computed** without `app/scenes` importing groups.
   - Options: (A) in `app/scenes` via lightweight `sa.table("groups", sa.column("scene_template_id"), sa.column("deleted_at"))` Core references (the same exception as points → wants/inventory), with `test_module_boundaries.py` unchanged; (B) a groups-side ACL function that scenes calls (would invert the leaf dependency); (C) drop counts from phase 1.
   - Default: **A**. Rationale: there is a precedent in the points module, it is one GROUP BY statement, and scenes stays a leaf.
6. **I-6 Search events-mode grid with mixed kinds**: term and event 4:5 tiles share the `<ul>` with group and organization `DirectoryRow`s.
   - Options: (A) one grid where group and org rows span the full width (`col-span-full`); (B) group cards also become 4:5 avatar tiles, organizations span the full width; (C) split into two lists (meetings grid, then directory list).
   - Default: **A**. Rationale: the smallest change. `GroupMeta.scene_avatar` replaces the `FamilyIcon` in the row's icon slot (the spec's "avatar next to the name").
7. **I-7 Manifest registration in production**.
   - Options: (A) a runbook step (`PUT /api/plugins/scenes/manifest` with the environment's absolute `url`, since the origin check needs an absolute origin); (B) a data migration that inserts the plugin row with a URL from configuration.
   - Default: **A**. Rationale: the spec §12 already calls it a runbook step. The URL is per environment and does not belong in a migration.
8. **I-8 The "Sceny" menu for a `PLUGIN_MANAGEMENT`-only user** (sees it, gets 403).
   - Options: (A) accept it (the backend is the guard); (B) add an optional `requiredPermission` to the manifest's `menu.main` item and filter in `PluginMenuItems`.
   - Default: **A**. Rationale: minimal implementation, with no protocol change. It is the same today for any admin-API plugin.
9. **I-9 Event search tile (banner 4:3 + `EventMeta.banner_thumb_url`) and other extra surfaces in phase 1**.
   - Options: (A) keep the event tile in scope as the spec says (one extra JOIN on `event_banners`, APPROVED only); (B) defer events and keep the row tile for events (mismatched grid).
   - Default: **A**. Rationale: the 4:5 grid needs equal rows. OG images, the panel `GroupsView` icon (drop it) and `GroupDetailsPage` (show `SceneAvatar` or nothing) stay as listed in the spec and are not expanded.
10. **I-10 The avatar chain for a template with no background and no uploaded avatar** (e.g. `ring`).
    - Options: (A) template avatar → template background → system default → brand fallback (frontend `SceneAvatar` resolves the last two); (B) such a template shows the brand fallback even when a system default exists.
    - Default: **A**. Rationale: it gives one rule for every tile and matches clarification 4's intent of no empty tiles.
11. **I-11 An admin unpublishes a template a group or term uses**. The spec says it keeps showing it.
    - Options: (A) the picker lists published templates plus the currently assigned one (from the embedded `scene`, marked "Niedostępny dla nowych grup"); re-saving the form with it unchanged is allowed; (B) the picker hides it, and a save with it omitted keeps it.
    - Default: **A**. Rationale: a radiogroup with no checked option is confusing and inaccessible, and the backend rule "published or the current one" already supports it.
12. **I-12 The `0118` (drop `layout_mode`) downgrade value**.
    - Options: (A) restore `layout_mode` NOT NULL default CIRCLE for every group (football → PITCH, round_table → TABLE when assigned); (B) all CIRCLE.
    - Default: **A**. Rationale: it is cheap and keeps the round-trip test meaningful.

## Recommendations
- Order: migrations + `app/scenes` + admin API → groups/terms/pages integration and `layout_mode` removal → search columns (LEFT JOIN) → `features/scenes` renderer/avatar/picker → search tiles → settings avatar → plugin host (`onSaveState` via the existing global listener, upload rules 15 MB, MobileDrawer) → `plugins/scenes` → content (SVG + layouts via a throwaway script) → nginx/compose/runbook/CHANGELOG/architecture.
- Take a fresh test/lint baseline before starting. About 30 backend and 30 frontend tests change with `layout_mode`.
- Prove constant statements with `count_queries` for group/term responses, the organization page budgets (SCHEDULE 13, GROUP_TERMS 5) and search (≤7).
- Check for an existing organization slug `scenes` before reserving it.
- Fix the stale SDK doc limit (5 MB → 15 MB) in `plugins/CLAUDE.md`.

## Risk Assessment
- **Complexity Risk**: High. There are 4 layers plus a plugin, the first plugin tests, and the first drag code.
- **Integration Risk**: Medium-High. The global plugin listener, nginx/compose changes, the search union columns and the query budgets are all affected.
- **Regression Risk**: Medium-High. Public response shapes change under exact-key tests, and every existing group loses its visualization at deploy (intended, but visible).
