# Code Review Report

**Date**: 2026-11-30
**Path**: uncommitted group-scenes changes (`src/backend/app/scenes/**`, settings, groups, pages, search, alembic 0115–0118, `src/frontend` scenes/search/term/plugin host/admin settings, `plugins/scenes/**`, `nginx.conf`, `nginx.Dockerfile`, `docker-compose.yml`)
**Scope**: all
**Status**: ⚠️ Issues Found

## TL;DR
- No critical issues. Admin routes are ADMIN-gated twice (matrix rows 83/84 and `require_any("ADMIN")`). Organizer checks come before scene assignment. Lock order is consistent: settings, then template; group/term row, then template `FOR SHARE`. I found no deadlock cycle.
- 1 warning: the admin Settings form now sends the *latest* `updated_at` with a draft that was seeded earlier. A concurrent admin's save can then be silently overwritten (lost update).
- 1 warning: three plugin editor components are long (`SceneEditor`, `Stage`, `TemplateEditor`, about 155–245 lines each).
- Uploads are sound: size cap, PIL format allowlist, fresh prefix, cleanup of orphaned new files, and the old prefix's delete staged in the outbox. postMessage still checks source and origin, `saveState` is validated, and the upload allowlist covers exactly the two scene paths.
- ruff and mypy are clean on the changed backend modules. `docker compose config --quiet` passes.

## Key Decisions
- The plugin runs same-origin with `allow-scripts allow-same-origin`, so the sandbox does not isolate it. This is an accepted risk in spec.md §40 and `architecture.md`, so it is reported as info only.
- Scene resolution ignores `is_published`: a template stays rendered after an unpublish. Assignment accepts "published or already current". Both follow the spec and are not flagged.
- `0115`/`0118` downgrades stage `storage.objects_delete` outbox rows in the same transaction. This follows the migrations standard.
- No scene template DELETE endpoint exists, so the RESTRICT FKs on unindexed columns are harmless for now (info).

## Open Questions / Risks
- If someone later adds an admin template DELETE, `groups.scene_template_id` and `terms.scene_template_id` will need indexes. Without them the RESTRICT check scans both tables.
- `PLUGIN_MANAGEMENT` users who are not ADMIN now see the "Sceny" menu entry, but every API call behind it returns 403.
- The backend test suites (testcontainers) were not run in this review. That is left to the test-suite-runner.

## Summary
- **Critical**: 0 issues
- **Warnings**: 2 issues
- **Info**: 10 issues

## Critical Issues
None.

## Warnings

### W1. Admin settings form can overwrite a concurrent admin's change (lost update)
- **Location**: `src/frontend/src/features/admin/SettingsPage.tsx:111-116`, `:131-136`
- **Description**: The draft is seeded at `seededAt`, and it survives refetches while `dirty`. But the submit sends `updated_at: settings.updated_at`, which is the token of the *latest* query result. Window-focus refetches and the avatar invalidations keep that token current. So when another admin saves `max_featured_items` or `default_scene_template_id` while this form is dirty, this save passes the compare-on-write and replaces their values. The old code avoided this with `key={data.updated_at}`, which remounted the form so the draft and token always matched.
- **Why it matters**: It defeats the 409 guard that the backend full-replace PUT depends on (`settings/service.py::update_settings`).
- **Recommendation**: Submit the token the draft was seeded from (`seededAt`). To keep own avatar writes from causing a false 409, advance `seededAt` from the avatar write's response, which carries the new `updated_at`, without touching the draft fields. Alternatively, stop the avatar upload from bumping the settings version.
- **Fixable**: true

### W2. Long editor components in the plugin
- **Location**: `plugins/scenes/src/components/SceneEditor.tsx:149` (about 245 lines), `plugins/scenes/src/components/Stage.tsx:121` (about 185 lines), `plugins/scenes/src/pages/TemplateEditPage.tsx:101` (`TemplateEditor`, about 155 lines)
- **Description**: Each is a single component well over the 50-line guideline. They mix keyboard handling, pointer drag, selection text and form fields.
- **Recommendation**: Move the keyboard and drag handlers into hooks (`useStageDrag`, `useEditorKeys`) and the side panel into its own component.
- **Fixable**: false

## Informational

### I1. `_lock_settings` lacks `populate_existing`
- **Location**: `src/backend/app/settings/service.py` (`_lock_settings`, used by `clear_meeting_avatar` after `load_settings`)
- **Description**: `clear_meeting_avatar` loads the row and then re-selects it `FOR UPDATE`. The identity map keeps the already-loaded attributes, so `previous` may be stale. The `updated_at` version column turns that into a StaleDataError 409, so no data is lost. However, an "idempotent" DELETE can answer 409 under a race. `scenes/service.py::_lock` already uses `populate_existing=True`.
- **Suggestion**: Add `.execution_options(populate_existing=True)` to `_lock_settings`.
- **Fixable**: true

### I2. Upload holds an open transaction during image processing and storage PUTs
- **Location**: `src/backend/app/scenes/service.py:307-317` (`_set_media`: `_load` autobegins, then `process_upload` and two `storage.put` run before the locking block)
- **Description**: No row lock is held, but the pooled connection sits idle in transaction for the whole upload.
- **Suggestion**: End the read transaction after `_load` (for example `await db.rollback()`), or check existence without the session.
- **Fixable**: true

### I3. Same-origin plugin sandbox gives no isolation (accepted risk)
- **Location**: `src/frontend/src/plugins/slots/PluginFrame.tsx:43` (`SANDBOX`), `src/frontend/nginx.conf:94-107`
- **Description**: With the plugin on the host origin, any XSS in `plugins/scenes` is an XSS on the app, including the stored JWT. The risk is documented and accepted.
- **Suggestion**: Keep the plugin free of HTML sinks; no `innerHTML` or `dangerouslySetInnerHTML` was found. Consider a CSP for `/plugins/scenes/`.
- **Fixable**: false

### I4. SPA fallback answers missing hashed assets with `index.html` 200
- **Location**: `src/frontend/nginx.conf:96-100`
- **Description**: `try_files $uri /plugins/scenes/index.html` also serves a missing `/plugins/scenes/assets/*.js` as HTML with status 200. After a deploy, a stale client then gets a MIME error instead of a clean 404.
- **Suggestion**: Add `location /plugins/scenes/assets/ { root /usr/share/nginx; try_files $uri =404; }`.
- **Fixable**: true

### I5. Navigation guard prefix match is loose
- **Location**: `src/frontend/src/features/admin/PluginPageRoute.tsx:16-18`
- **Description**: `next.pathname.startsWith(basePath)` treats `/admin/plugins/scenes-x` as inside the plugin.
- **Suggestion**: Compare against `basePath` exactly or against `basePath + "/"`.
- **Fixable**: true

### I6. Plugin menu shown to non-admin plugin managers
- **Location**: `src/frontend/src/components/layout/Sidebar.tsx:70`, `MobileDrawer.tsx:105`
- **Description**: `(hasPluginManagement || isAdmin)` shows "Sceny" to users who get 403 on every `/api/admin/scene-templates` call.
- **Suggestion**: Accept as is, or filter ADMIN-only plugins.
- **Fixable**: false

### I7. Unindexed RESTRICT FK columns
- **Location**: `src/backend/alembic/versions/0116_group_term_scene_columns.py:120-132`
- **Description**: `groups.scene_template_id` and `terms.scene_template_id` have no index. This only matters once templates can be deleted.
- **Suggestion**: Add the indexes together with any future template-delete feature.
- **Fixable**: true

### I8. No DB-level CHECKs for `category`, `sort_order` or layout shape
- **Location**: `src/backend/alembic/versions/0115_scene_templates.py:51-72`
- **Description**: All validation lives in `scenes/domain/layout.py`. The `native_enum=False` column creates no CHECK. This is consistent with other enum columns.
- **Suggestion**: Optionally add `ck_scene_templates_category` and `ck_scene_templates_sort_order_range`.
- **Fixable**: true

### I9. Public scene and meeting-avatar reads carry no cache headers
- **Location**: `src/backend/app/scenes/router.py:102-104`, `src/backend/app/settings/router.py` (`get_meeting_avatar`)
- **Description**: These are small anonymous reads requested by many tiles and pickers. The frontend's 5-minute `staleTime` covers `useMeetingAvatar` only.
- **Suggestion**: Optionally add `PUBLIC_CACHE_CONTROL`, as the organization page routes do.
- **Fixable**: true

### I10. Build stage runs `npm ci` with lifecycle scripts on unpinned base images
- **Location**: `src/frontend/nginx.Dockerfile:9-19`
- **Description**: `node:22-alpine` and `nginx:1.27-alpine` are tag-pinned only, and `npm ci` runs install scripts. This matches the repo's existing Dockerfiles.
- **Suggestion**: Optionally pin digests.
- **Fixable**: false

## Verified (no finding)
- **Authorization**: Row 83 now covers `/api/admin/settings` and `/meeting-avatar` (GET/PUT/POST/DELETE). Row 84 covers `/api/admin/scene-templates(/.*)?` for all methods. No earlier row shadows either one; the only earlier match is `/api/public/` GET. Every admin route also depends on `require_any("ADMIN")`. Group and term PATCH run `_require_active_organizer` before the scene lock and check. `create_term` checks organizer first, then `check_assignable`.
- **Locking**: Template PUT takes settings `FOR SHARE`, then template `FOR NO KEY UPDATE`. Settings PUT takes settings `FOR UPDATE`, then template `FOR SHARE`. Group and term PATCH take the row `FOR NO KEY UPDATE`, then template `FOR SHARE`. Uploads lock the template only. I found no cycle. FK inserts (`FOR KEY SHARE`) are compatible with `FOR NO KEY UPDATE`.
- **Uploads**: `read(MAX_UPLOAD_BYTES + 1)` and `process_upload` enforce 15 MB, about 50 Mpx and JPEG/PNG/WEBP. Files go under a fresh uuid prefix. New files are deleted on failure, and the old prefix is staged in the outbox in the same transaction as the key swap. nginx `client_max_body_size 16m` and the host allowlist limit of 15 MB match.
- **postMessage**: `findBySource` plus an `event.origin` match against the registered plugin URL. `saveState` accepts only `idle`/`saving`/`error`. `uploadImage` rejects `..`, requires an allowlisted path (UUID-anchored) and checks Blob size and MIME. `pluginSrc` strips leading slashes, so a `//host` path can no longer resolve protocol-relative.
- **SQL**: The search `_row` adds 6 typed columns to every UNION branch, so the branches keep column parity. The scene, banner and media joins are LEFT and 1:1 (`uq_event_banners_event_id`; the media subqueries use `LIMIT 1`, served by the `(owner_party_id, kind, …)` unique index). The default-scene scalar subquery is uncorrelated, so it runs once. No new statements per row: the pages and organization tiles reuse the repository row, the term list adds 1 batched statement and the public circle view adds 1.
- **XSS and injection**: No HTML sinks. Scene names and roles render as text. Image URLs are server-built from storage keys. All SQL is bound.
- **SSR**: `useMeetingAvatar` is pending on both server and client, so the first renders match. `FittedImage` renders as a CSS cover until it measures the image. `document` is touched only in click handlers.
- **Migrations**: Each sets `SET LOCAL lock_timeout`, uses explicit `pk_`/`fk_` names, and has reverse-order downgrades.

## Metrics
- Max function length: about 245 lines (`SceneEditor`, React component); backend max about 50 (`_set_media`)
- Max nesting depth: 4 levels
- Potential vulnerabilities: 0 new (1 accepted same-origin risk)
- N+1 query risks: 0

## Prioritized Recommendations
1. W1: submit the seeded token in `SettingsPage`, and advance it from the avatar write responses.
2. I1: add `populate_existing=True` to `_lock_settings`.
3. I4: add a 404 location for `/plugins/scenes/assets/`.
4. I2: end the read transaction before upload I/O in `_set_media`.
5. W2: split the long plugin editor components when next touched.
