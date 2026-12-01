# Codebase Analysis Report

**Date**: 2026-11-30
**Task**: Group scenes, phase 1 (scene templates, admin plugin editor, group/term scene resolution, SceneView renderer, search avatars)
**Description**: Implement phase 1 of `analysis/input/feature-sceny-grupy.md`: `scene_templates` table (4:5, 160x200 layout JSON), admin editor as the `plugins/scenes` iframe plugin (menu.main, pluginFetch/uploadImage + new `saveState` message), `groups.scene_template_id` default + nullable `terms.scene_template_id` override resolved by `resolve_scene`, host `ScenePicker` in group and term forms, `SceneView` renderer replacing `GroupLayoutMode` CIRCLE/PITCH/TABLE layouts, `SceneAvatar` on the search term tile and group card, event search tile, migrations 0115-0117.
**Analyzer**: codebase-analyzer skill (4 Explore agents: File Discovery, Code Analysis, Context Discovery, Pattern Mining)

---

## TL;DR
The feature touches 4 layers at once: a new leaf backend context `app/scenes`, groups/terms/pages/search integration, the frontend renderer, forms and search tiles, and a new iframe plugin with a host protocol extension. Every piece has a clear template in the codebase (`app/settings` for admin CRUD, `set_event_banner` for uploads, 0069 for JSON seeds, `LayoutTab.tsx` for the picker, `plugins/events` for the plugin). The real risks are not backend logic. They are: (1) `saveState` would be handled twice by the global `PluginProvider` listener, (2) there is no production hosting for plugins, (3) removing `GroupLayoutMode` breaks about 30 tests with exact key sets and fixtures, and (4) the content work: porting 9 layouts and 17 SVG drawings from the mockup's 160x100 space to 160x200.

## Key Decisions
- New leaf bounded context `app/scenes` (models, schemas, service, router), imported only through `groups/infrastructure/scenes_acl.py` and `search/infrastructure/scenes_acl.py` — groups `schemas.py` (1157 lines) and `repository.py` (1448) are already large; the boundary test gets a `_SCENES_IMPORTERS` allowlist like `_SETTINGS_IMPORTERS`.
- Usage counts in the admin list (N groups, M terms) must not make `app/scenes` import groups — either serve the admin list from the groups side via the ACL, or count in scenes through a lightweight `sa.table("groups")` reference documented as an exception. This needs a decision.
- `saveState` goes into the existing global handler as a `MessageHandlerOptions.onSaveState` option on `PluginProvider` (forwarded via a ref or context to `PluginPageRoute`), not as a second `usePluginMessageHandler` — a second listener would run `pluginFetch`/`uploadImage` twice and cause self-inflicted 409s.
- Scene resolution done in one batch: a repository helper `select(Term.id, coalesce(Term.scene_template_id, Group.scene_template_id)).join(Group)` plus one `IN` lookup of templates, and a pure `resolve_scene` in `groups/domain`. That adds 2 constant statements, proven with `count_queries`.
- `create_term` must NOT copy the group's scene (unlike price/payment defaults): NULL = inherit.
- Viewer identity on the term page comes from a new `GroupAccessDetails.viewer_party_id` (already loaded inside `get_group_access`), so no extra request is needed.
- The new `/api/public/scene-templates` is covered by the blanket public GET row. Only one new matrix row is needed: `^/api/admin/scene-templates(/.*)?$` ADMIN (#84), placed before the catch-all.
- Static scene art under `src/frontend/public/scenes/` → add `scenes` to backend `RESERVED_SLUGS` (`app/organizations/slugs.py`), not to frontend `routing/reservedSlugs.ts`.

## Open Questions / Risks
- **Plugin production hosting**: nginx and docker-compose serve no plugin. Every plugin `index.html` hardcodes `http://localhost:5173/assets/plugin-sdk.js`, and root `dev:all` starts no plugin. The editor works only in dev until hosting, the SDK origin and the manifest URL are decided.
- **Spec arithmetic**: §6.3 says `viewBox 0 0 160 176` but adds 50 top and bottom (y' = y + 50) → 160x200. Assume 200 and confirm.
- **Migration split**: the standard says a nullable FK column goes in a separate revision from the new table. The spec bundles `scene_templates` + the group/term columns in 0115. Confirm, or split.
- **Upload limit mismatch**: SDK docs and the event banner rule say 5 MB, the spec says 15 MB (backend `MAX_UPLOAD_BYTES` 15 MB, nginx 16m). Scene rules should use 15 MB and the SDK doc should be fixed. The SDK upload timeout is 60 s.
- **Group create picker**: `CreateCircleRequest`/`CreateOwnCircleRequest` have no scene field. Either extend them or apply the code default (ring, looked up by key after 0117).
- **Admin nav**: `MobileDrawer.tsx` has no `PluginMenuItems`, so "Sceny" is missing in the mobile admin. A PLUGIN_MANAGEMENT-only user sees the menu item but gets a 403.
- **NOT NULL `groups.scene_template_id`** breaks direct `Group(...)` constructions in 5 test files and raw `INSERT INTO groups` in migration tests, unless there is a code or server default. The 0117 downgrade must restore `layout_mode` for the tests that insert it after a downgrade.
- **Seed/table downgrade with uploaded media** must stage `storage.objects_delete` outbox entries (≤1000 keys) before deleting rows.
- **Content effort is large**: the mockup's `LAYOUTS` partly compute slots in JS (ring pick order, TREE/MOUND generators). They must be evaluated to literal numbers. All 17 `draw` functions must be exported as standalone SVGs with extended backgrounds, `<defs>` id prefixes, and a `rest_point` chosen per template.
- **Mockup vs spec semantics**: in the mockup "+N" takes the last seat. The spec uses a separate `rest_point`. The mockup's `MAX_SLOTS` is 40, the spec's cap is 100.
- **Organization slug collision**: check whether an existing organization already has the slug `scenes` before reserving it.
- **Test baseline**: take a fresh baseline first (known pre-existing failures: backend `test_owner_items_page` 1, frontend routeManifest ×2 + ParticipantItemsPreview; mypy 19, ruff 64, eslint 39).

---

## Summary

The codebase already has a clean pattern for each part of the feature. The admin single-entity CRUD with optimistic lock (`app/settings`), the media upload with renditions and an outbox delete (`events.set_event_banner`), JSON seeds from `alembic/data` (0069), the roving-radiogroup picker (`features/editor/LayoutTab.tsx`), and the `menu.main` plugin (`plugins/warehouse`, `plugins/events`). The cross-cutting work is replacing `GroupLayoutMode` (7 backend files, ~10 frontend files, ~30 tests) and adding scene columns to the search `UNION ALL` without breaking the ≤7 statement budget. The plugin side needs a protocol extension (`saveState`), the first Vitest setup in a plugin, and the only pointer-drag code in the repo.

---

## Files Identified

### Primary Files

**src/backend/app/groups/models.py** (567 lines)
- `GroupLayoutMode` (81–91), `Group.layout_mode` (159–163), `_enum_column` (46), `Group` (131), `Term` with CHECKs (270).
- Add `scene_template_id` to Group (NOT NULL) and Term (nullable). Remove `layout_mode`.

**src/backend/app/groups/schemas.py** (1157 lines)
- `GroupResponse` (48, layout_mode 55), `CreateCircleRequest` 168, `UpdateGroupRequest` 175 (layout_mode 185), `CreateOwnCircleRequest` 203, `TermResponse` 278, `MyTermResponse` 313, `CreateTermRequest` 333, `UpdateTermRequest` 356, `PublicTermResponse` 468, `PublicCircleResponse` 502 (layout_mode 518), `GroupAccessDetails` 523 (add `viewer_party_id`).

**src/backend/app/groups/application/circles.py** (412 lines)
- `create_circle` 54 (only production `Group(...)` at l.58), `create_own_circle` 77, `create_additional_circle` 110, `update_group` 255–300 (validates everything before assignment; layout_mode applied at l.294).

**src/backend/app/groups/application/terms.py** (459 lines)
- `create_term` 56 copies group defaults by `model_fields_set` (price 77–84). Scenes must not be copied. `update_term` 249, batched `_term_responses` 133.

**src/backend/app/groups/application/public_view.py** (471 lines)
- Builds `PublicCircleResponse` in two places (l.253 reduced for PRIVATE, l.340 full). `get_group_access` ~362–381 already has `profile.party_id`.

**src/backend/app/search/application/search.py** (928 lines)
- `_row()` 447–488 defines the `UNION ALL` columns (each new column needed in all branches, typed NULL elsewhere), `_terms_branch` 543–592, `_events_branch` 595–634, `_groups_branch` 637–695, `_meeting_results` 763–831 builds Term/Event/GroupMeta. `search_meetings` gets no `storage` today; pass it through from `search()`.

**src/backend/app/search/schemas.py** (98 lines)
- `TermMeta` 43, `EventMeta` 57, `GroupMeta` 67. Add the scene avatar and the event banner.

**src/backend/app/core/authorization_matrix.py** (322 lines)
- Public GET row l.60. Settings row 83 at l.286–288 is the template. The catch-all is last (~301). Add row 84.

**src/frontend/src/plugins/PluginMessageHandler.ts** (299 lines)
- `MessageHandlerOptions` 17–21, `UPLOAD_IMAGE_RULES` 30–36 (event banner 5 MB only), `handleUploadImage` 86–117 (POST only), fire-and-forget branches ~236–250 (`done` l.243). Add `saveState` and the scene upload rules `^/api/admin/scene-templates/<uuid>/(background|avatar)$`.

**src/frontend/src/plugins/PluginHost.tsx**
- `PluginProvider` installs the global `createMessageHandler(iframeRegistry)` with no options. This is where `onSaveState` must be threaded through.

**src/frontend/src/features/terms/components/visualization/** (GroupVisualization.tsx 56, CircleLayout/PitchLayout/TableLayout, FamilySlot, GhostSeat, OrganizerAvatar, visualizationTypes.ts)
- Delete the three layouts. Keep FamilySlot/GhostSeat/OrganizerAvatar. Add `isViewer` to `VisualizationFamily`. `GroupVisualization` becomes a `SceneView` host (empty pill + `ExchangeLegend` stay).

**src/frontend/src/features/groups/GroupFormFields.tsx** (154 lines)
- `LAYOUT_OPTIONS` l.5, `layoutMode` 39, `showLayoutMode` 52, select 104–110 → replace with `ScenePicker`.

**src/frontend/src/context/AppDataContext.tsx** (863 lines)
- `layoutMode` default l.113, `startEditGroup` 671, `saveEditGroup` sends `layout_mode` 697, `selectTermGroup` 426, `handleAddTerm`→`createTerm` 441–460.

### Related Files

Backend:
- **app/groups/router/circles.py** (416): POST /api/groups 75, /mine 83, /mine/new 96, PATCH 325, GET 347, public 139, /access 153.
- **app/groups/router/terms.py** (167): POST /api/terms 53, GET 105, PATCH 111, group terms 80, /mine/terms 69.
- **app/groups/infrastructure/repository.py** (1448): `list_owner_public_groups` ~1170–1215 selects layout_mode at l.1208. The new batched resolver goes here.
- **app/pages/schemas.py** (`OrganizationGroupResponse.layout_mode` l.75), **app/pages/application/organization_page.py** (`_group_tile` 104–116), **app/pages/infrastructure/groups_acl.py** (re-exports `GroupLayoutMode` l.12/39).
- **app/search/infrastructure/groups_acl.py** (90): re-exports and LATERAL builders only. The join itself is in search.py.
- **app/settings/{router,service,schemas}.py** (router 32): template for the admin router, the optimistic lock and Polish errors.
- **app/events/service.py** (`set_event_banner` 429–490), **app/events/router.py** (133–146 multipart), **app/events/models.py** (`EventBanner` 100–125): template for the upload.
- **app/storage/images.py** (`process_upload`, `MAX_UPLOAD_BYTES` 15 MB), **app/storage/service.py** (`get_storage` may be None, `public_url`), **app/storage/outbox_listener.py** (OBJECTS_DELETE).
- **app/organizations/slugs.py**: `RESERVED_SLUGS` (add `scenes`).
- **app/main.py**: imports 29–70, `include_router` 370–392 (settings router ~391).
- **app/core/errors.py** 130–137 / 161: how Polish 400s are mapped.
- Migrations: **0114_featured_items** (head; 0115–0117 free), **0035_group_layout_mode** (String(10), default CIRCLE), **0069_vinted_categories** + `alembic/data/vinted_categories_pl.README.md` (seed template), 0113 (explicit id/created_at/updated_at on insert), 0106 (copy-and-roundtrip).

Frontend:
- **features/terms/blocks/TermVisualization.tsx** (27), **features/terms/termViewModel.ts** (`buildVisualizationFamilies` 54–65), **features/terms/TermPage.tsx** (`activePartyId` l.83 = selected family, not the viewer), **hooks/useTermAccess.ts**.
- **utils/layoutPositions.ts** (138): delete, together with its test.
- **features/organization-public/blocks/CircleVisualMini.tsx** (103) → mini SceneView/SceneAvatar; **GroupCard.tsx** (103: `LAYOUT_LABEL` 14, CircleVisualMini 79) used by `GroupsGridBlock.tsx` and `group-terms/blocks/GroupTermsHero.tsx`.
- **features/groups/GroupDetailsPage.tsx** l.170, **GroupsView.tsx** 73–77 + `components/shared/appIcons.tsx` `LayoutModeIcon` l.163.
- **GroupEditView.tsx** (79), **GroupCreateView.tsx** (41).
- Term write sites: **TermEditForm.tsx** (379, updateTerm l.124), **TermEditView.tsx** (67), **AddTermView.tsx** (206), **FirstTermStepperOrganizer.tsx** (180, createTerm l.89; `useFirstTermStepper.ts`, hosted in `panel/AppModals.tsx`), **termDraft.ts**.
- API: **api/terms.ts** (Create ~42–56, Update 120–130), **api/groups.ts** (`GroupLayoutMode` 11, responses 27/34/217/256/265, `UpdateGroupRequest` 67, `GroupAccessDetails` 297), **api/organizations.ts** l.92, **api/search.ts** (meta 58/63/69). New **api/scenes.ts** + **hooks/useSceneTemplates.ts** (model: `useAppSettings`/`api/settings`).
- Search UI: **features/search/MeetingResultTile.tsx** (44, `RESULT_ROW_CLASS`), **SearchResultCard.tsx** (104, `DirectoryRow` for groups), **SearchView.tsx** (296, `ResultList` 247–259), **ResultKindLabel.tsx**. Name collisions: `TermCard` (features/terms/components) and `EventCard` (features/meetings/TermCards.tsx) already exist → use `TermSearchTile`/`EventSearchTile`.
- Picker template: **features/editor/LayoutTab.tsx** + `components/shared/rovingIndex.ts`. **components/shared/ModalSheet**, **routing/navigationGuard.ts** (`useNavigationGuard` l.131; example `AppearanceEditor.tsx` l.74) + `UnsavedChangesDialog`.
- **utils/url.ts** `isValidImageUrl` (http(s) only) / `SafeImage`: rejects relative `/scenes/*.svg`, so the scene components must not route static paths through it.
- Admin shell: **app/admin/(shell)/layout.tsx**, **app/admin/(shell)/plugins/[pluginId]/[[...path]]/page.tsx**, **plugins/PluginPageRoute.tsx** (40), **plugins/PluginFrame.tsx** (79, sandbox incl. allow-same-origin), **plugins/usePluginMessageHandler.ts** (22, used only in tests), **plugins/extensionPoints.ts**, **plugins/sdk.ts** (113: `uploadImage` 52, `done` 75), **components/layout/Sidebar.tsx** (`PluginMenuItems` 44–64; nav 90–91), **MobileDrawer.tsx** (99/102).
- SDK runtime: `plugin-sdk/messaging.ts`, `plugin-sdk/this-plugin.ts` (`done` 63–64), `plugin-sdk/types.ts`, `plugin-sdk/host-app.ts` (timeout l.6); built by `build:sdk` (`vite.sdk.config.ts`) → `public/assets/plugin-sdk.js`.
- To create: `src/frontend/public/scenes/`, `src/frontend/src/features/scenes/`, `plugins/scenes/` (copy `plugins/events` structure + `plugins/warehouse/manifest.json` menu.main; port 3005 strictPort).

Docs/config: root `package.json` (`install:all` lists plugins; `dev:all` runs only web/server/matcher), `plugins/CLAUDE.md` (452; l.403/421 stale), `CHANGELOG.md` (`## Unreleased`, Polish bullets), `.maister/docs/project/architecture.md` (runbook examples :1003/:1076, feature section like :572, l.696 plugins not in compose), `docs/mockups/sceny-grupy.html`.

---

## Current Functionality

- **Group layout**: `groups.layout_mode` (CIRCLE/PITCH/TABLE, String(10), since 0035) is set on create/PATCH and exposed in `GroupResponse`, `PublicCircleResponse` (reduced for PRIVATE groups too) and the organization page group tile. The frontend `GroupVisualization` switches between three hard-coded React layouts using the coordinates from `utils/layoutPositions.ts`, and `CircleVisualMini` draws a small preview on the group card.
- **Terms** have no visual setting. `create_term` copies the group's price/payment defaults by value.
- **Search** runs a single `UNION ALL` over terms/groups/events/organizations with a shared `_row` column list. Meta objects carry no image for terms or groups, and events have no banner in search.
- **Plugins**: admin plugin pages render a `PluginFrame` for `menu.main`. One global listener in `PluginProvider` handles `getToken`, `pluginFetch` (`/api/` only, Bearer, no credentials), `uploadImage` (allowlisted rules, POST, multipart field `file`), the fire-and-forget `filterChange`/`done`, and the rest of the API messages. No page-level options are wired, and `add.event` is effectively dead because `/add/event` is native.
- **Viewer identity**: the term page knows the selected family (`activePartyId`) but not the viewer's own party id.

### Key Components/Functions

- **create_circle / update_group**: the group write paths where the default scene and validation go.
- **create_term / update_term / _term_responses**: the term write and read paths. Responses are batched, which suits the scene resolver.
- **_row / _terms_branch / _groups_branch / _events_branch / _meeting_results**: the search union and the meta builders.
- **set_event_banner**: lock → `to_thread(process_upload)` → two public `storage.put` (w1600/w400) → outbox `OBJECTS_DELETE` for old keys → on failure, rollback and delete the new keys.
- **app/settings update_settings**: `mapped_transaction_conflicts` + `with_for_update` + `_naive_utc` compare of `updated_at` → a 409 `BusinessConflictException` subclass with a Polish message.
- **createMessageHandler(iframeRegistry, options)**: the plugin message router. Checks the request-id prefix `aj.plugin.`, the source window and the origin against the manifest URL origin.
- **Mockup helpers** (`docs/mockups/sceny-grupy.html`): `LAYOUTS` (l.256, 9 geometries), `ARTS` (l.291, 17 scenes), `addSlot` (l.448, maximin grid), `imageBox` (l.491), drag (646–669), `setPos` clamp, keyboard handling. All use the 160x100 space and must be ported to 160x200.

### Data Flow

Admin (plugin iframe) → SDK `pluginFetch`/`uploadImage` → host handler → `/api/admin/scene-templates*` → `scene_templates` row + storage media. Organizer group/term form → `ScenePicker` (reads `/api/public/scene-templates`) → `scene_template_id` in the PATCH/POST body. Read path: groups/terms responses → batched `coalesce(term, group)` → template lookup → embedded scene (layout JSON + background URL) → `SceneView` renders seats from the attendee families, with `viewer_party_id` from `/access` marking "you". Search: union columns (background static/media key/fit, avatar media key, event banner) → meta → `SceneAvatar`/event tile.

---

## Dependencies

### Imports (What This Depends On)

- `app.core` (auth principals, errors, clock), `app.db` (`mapped_transaction_conflicts`, session): service and locking.
- `app.storage` (`process_upload`, `get_storage`, `public_url`) + outbox (`OBJECTS_DELETE`): background and avatar media.
- Alembic + `alembic/data` JSON fixture: 18 seeded templates (including the BASIC ring without art).
- Frontend: TanStack Query hooks, routing facade, `ModalSheet`, `rovingIndex`, `useNavigationGuard`, the plugin SDK.

### Consumers (What Depends On This)

- **groups (circles, terms, public_view, repository)**: default/override, validation, responses.
- **pages (organization_page, groups_acl, schemas)**: group tile shape (`layout_mode` → scene avatar).
- **search (search.py, schemas, groups/events ACLs)**: union columns + meta.
- **frontend term page, group details, group card/grid, GroupTermsHero, GroupsView, group/term forms (5 sites), search tiles, admin shell/plugin host**.

**Consumer Count**: ~25 production files (backend ~12, frontend ~15) + ~30 test files
**Impact Scope**: High: `GroupLayoutMode` removal is cross-cutting and shapes public responses verified with exact key sets.

---

## Test Coverage

### Test Files

Backend (update/rewrite):
- **test_group_layout_mode.py**: delete or rewrite as a scene test.
- **test_circles_router.py** (172–206 PATCH layout_mode), **test_group_access.py** (:47/228/325 sends layout_mode; :357–387 exact key sets), **test_public_term.py** (174–186, 187, 264, 508), **test_organizer_page.py** (189–204, 371–386, 194/381 exact dicts), **test_group_description.py** (202–204), **test_term_pricing.py** (322/341/360), **test_my_terms.py** (`_MY_TERM_KEYS` :16), **test_text_moderation_org_group_term.py** (175), **test_exchange_summary.py**.
- Privacy guards: **test_group_privacy.py** :212, **test_groups.py** :687.
- Direct `Group(...)`: **test_groups.py** :575, **test_my_attendances.py** :219, **test_term_item_listings_model.py** :27, **test_wants_visibility_parity.py** :60.
- Raw `INSERT INTO groups`: **test_needed_item_name_migration.py** :89, **test_vinted_category_seed_migration.py** :210 (with layout_mode after a downgrade), plus test_locations/messaging/paid_terms/points migration tests.
- Query budgets: **test_search_api.py** 82–108, 198–217 (≤7) + `META_KEYS` 22–30; **test_search_acceptance.py** 320–336 (≤8, 1 vs 5 equal); **test_search_location.py** 109–111; **test_organizer_page_queries.py** 30–36 (`LAYOUT_BUDGETS` SCHEDULE 13, `GROUP_TERMS_BUDGET` 5); N-independence in **test_group_location_defaults.py** 196–214 and **test_term_location_capacity.py** 298–316, 410–428.
- Patterns to reuse: **test_featured_items_migration.py** (+ `_alembic` from test_personal_pickup_migration.py), **test_vinted_category_seed_migration.py**, **test_organization_page_layout_migration.py** (data mapping), **test_app_settings_api.py**, **test_event_banners.py** (FakeStorage, conftest:259), **test_authorization_matrix.py** 198–217 + length ~385, **test_module_boundaries.py** 23–104 / `_SETTINGS_IMPORTERS` :213.

Frontend:
- **GroupVisualization.test.tsx** (15 hits), **layoutPositions.test.ts** (delete), **themeDefects/themeTokenUsage** (file lists name the deleted layouts), **AppPage.test.tsx** (1205–1281 prefill + PATCH body), **organizerGroupsItemsBlocks.test.tsx**, **GroupFormDescription.test.tsx**, **TermEditForm**, **FirstTermStepperOrganizer**, **AddTermViewAttendancePoints**, **TermPage/TermPagePayment/ssrSafety/publicMetadata/pageMetadata/termViewModel/termViewState**, **organizationLayoutFixtures.ts**, plus ~10 others with a single `layout_mode` fixture field.
- Search: **SearchView.test.tsx** (299–304, 391, 415, 427), **useSearch.test.tsx**, **searchViewState.test.ts** :15.
- Plugin host: **test/plugins.test.tsx** (314–460, 561, 569), **plugin-sdk.test.ts** (112–147), **extension-points.test.tsx** :201, **routeManifest.test.ts** 77–81, **Sidebar.test.tsx**.

### Coverage Assessment

- **Test count**: around 30 backend and 30 frontend test files are affected.
- **Gaps**: no plugin has Vitest (`plugins/scenes` will be the first; `getSDK()` at module scope means `window.PluginSDK` must be stubbed first). There is no pointer-drag code or test anywhere. There is no reusable autosave/debounce hook. Scene SVG content can only be checked visually.

---

## Coding Patterns

### Naming Conventions

- **Components**: PascalCase files in `src/features/<domain>/` (`SceneView.tsx`, `ScenePicker.tsx`, `SceneAvatar.tsx`, `TermSearchTile.tsx`).
- **Functions**: snake_case in Python (`resolve_scene`, `get_templates_by_ids`); camelCase hooks `useSceneTemplates`, `useSceneAutosave`.
- **Files**: backend `app/<bc>/{models,schemas,service,router}.py`, `infrastructure/<other>_acl.py`; migrations `0115_<name>.py` with a "Schema only"/"Data only" docstring; tests `tests/test_<feature>.py`, `test_<op>_<scenario>_<expected>`.
- **DB names**: `pk_`, `fk_<table>_<col>_<ref>`, `ix_`, `uq_scene_templates_key`, `ck_scene_templates_background_source` (`num_nonnulls(...) <= 1`).

### Architecture Patterns

- **Style**: Backend layered BC (router → service/application → repository/infrastructure), no `relationship()` in groups, cross-BC via ACL, string-backed enums, `BaseEntity` with `updated_at` as `version_id_col`. Pydantic `extra=forbid`, Strict, `updated_at` token, user-facing validation in the service (Pydantic `Field` constraints yield English "Validation failed") or `PydanticCustomError`.
- **State Management**: TanStack Query hooks over `src/api/*.ts`, form drafts in `AppDataContext`, discriminated view states for multi-screen pages.
- **Plugin**: Vite + React 19 + react-router-dom 7, `domain.ts` wrappers over `sdk.hostApp.fetch` with status checks, styles mirroring host tokens.

---

## Complexity Assessment

| Factor | Value | Level |
|--------|-------|-------|
| File Size | many touched files of 400–1450 lines (schemas 1157, repository 1448, search 928, AppDataContext 863) | High |
| Dependencies | core, db, storage, outbox, alembic seed, SDK, query hooks | Medium |
| Consumers | ~25 production files + ~60 test files | High |
| Test Coverage | good for groups/search (exact keys, budgets), none for plugins and drag | Medium |

### Overall: Complex

About 7–8 implementation groups: (1) `app/scenes` BC + admin API + uploads, (2) migrations 0115–0117 + 18 seeds + SVG art (content-heavy), (3) groups/terms/pages integration and `layout_mode` removal, (4) search union columns + storage + event banner, (5) the `SceneView` renderer + `viewer_party_id`, (6) `ScenePicker` in the group form + 3 term write sites, (7) search tiles + grid, (8) the plugin editor (drag, autosave, Vitest) + host `saveState`/upload rules/navigation guard.

---

## Key Findings

### Strengths
- A ready template exists for every backend concern (settings CRUD/locking, event banner upload, 0069 seed, migration round-trip tests).
- Groups term responses are already batched, so scene resolution adds a constant 2 statements.
- No OpenAPI-generated TS types, MCP schemas or matcher reads depend on `layout_mode`, so the removal stays inside backend + frontend.
- The public read needs no new authorization row.

### Concerns
- Double handling of plugin messages if `saveState` is added via a second listener.
- No production hosting for plugins. The SDK origin is hardcoded to localhost.
- Large, exact-shape test churn from removing `layout_mode`.
- Search budget (≤7/≤8) and organization page budgets (SCHEDULE 13, GROUP_TERMS 5) must hold.
- `SafeImage`/`isValidImageUrl` reject relative static scene URLs.
- Setting `groups.scene_template_id` bumps `updated_at` (version_id_col), which can affect concurrent optimistic-lock users of the group row.

### Opportunities
- Remove ~400 lines of hand-written layout code (`CircleLayout`/`PitchLayout`/`TableLayout`/`layoutPositions`) in favour of data-driven layouts.
- Keep a dependency-free `sceneLayout.ts` (positions, `imageBox`, `addSlot`, clamps) shared by the host and the plugin (needs Vite `server.fs.allow` for a relative import).
- Fix stale plugin docs (`plugins/CLAUDE.md`, the 5 MB SDK note) and add plugins to the mobile admin drawer.

---

## Impact Assessment

- **Primary changes**: new `app/scenes/*`, `alembic/versions/0115–0117`, `alembic/data/scene_templates*.json` + README, groups models/schemas/circles/terms/public_view/repository, search.py/schemas, authorization matrix, main.py, organizations/slugs.py; frontend `features/scenes/*`, `public/scenes/*.svg`, visualization folder, GroupFormFields/AppDataContext/term forms, search tiles, PluginMessageHandler/PluginHost/PluginPageRoute/sdk types; new `plugins/scenes/`.
- **Related changes**: pages BC (tile shape), GroupCard/CircleVisualMini/GroupsView/GroupDetailsPage/appIcons, Sidebar/MobileDrawer, api/*.ts, root package.json, CHANGELOG, architecture.md (feature section + 0115–0117 runbook).
- **Test updates**: ~30 backend and ~30 frontend files; new migration round-trip/seed tests, scene API/upload tests, resolve_scene unit tests, query-count proofs, matrix row test, boundary test, SceneView/ScenePicker/search tile tests, host saveState tests, plugin Vitest.

### Risk Level: Medium-High

Backend logic is low risk and follows patterns. Risk comes from the breadth of the `layout_mode` removal across public response shapes, from the search/page query budgets, from the plugin protocol change in a global listener, from the missing production plugin hosting, and from the content-heavy SVG/layout port, whose quality only shows visually.

---

## Recommendations

**Creating new capability while modifying existing code:**

1. **Backend first, in this order**: 0115 (schema: table + columns, `lock_timeout`; or split per the standard), 0116 (data seed of 18 templates from a JSON fixture with `validate_fixture`, explicit id/timestamps, map CIRCLE/PITCH/TABLE → ring/two_sides/long_table), 0117 (set NOT NULL, drop `layout_mode`; the downgrade restores it with the mapping). Each gets a downgrade-then-upgrade-head test with `finally` restore.
2. **`app/scenes` as a leaf BC** modelled on `app/settings` (optimistic lock via `updated_at` in the body, Polish `ValueError`s in the service) and `set_event_banner` (uploads, renditions, outbox deletes). The `SceneAvatar`/background URL builder takes `storage | None` and bypasses storage for static `/scenes/*.svg`.
3. **Groups integration**: `scenes_acl.py`; `create_circle` sets the ring template by key; `update_group` validates `scene_template_id` (reject explicit null); `UpdateTermRequest` accepts null (= inherit); `create_term` does not copy; batched resolver + pure `resolve_scene`; `viewer_party_id` on `GroupAccessDetails`. Prove the constant query count.
4. **Search**: add typed-NULL columns to every `_row` branch, pass `storage` into `search_meetings`, build the avatar/banner in `_meeting_results`, and re-run the budget tests.
5. **Frontend**: `features/scenes/` (`sceneLayout.ts` pure + table-tested, `SceneView`, `SceneAvatar` without `SafeImage`, `ScenePicker` from `LayoutTab` with radiogroup + roving index in a `ModalSheet`), then replace visualization layouts and `CircleVisualMini`, wire the picker into `GroupFormFields` and the three term write sites, and add `TermSearchTile`/`EventSearchTile`.
6. **Plugin host**: add `onSaveState` to `MessageHandlerOptions`, thread it from `PluginProvider` to `PluginPageRoute` through a ref or context, validate the state (`idle|saving|error`), drive `useNavigationGuard` + `UnsavedChangesDialog`, add the scene upload rules at 15 MB (PUT if the API uses PUT; today only POST is supported), add `saveState` to the SDK and rebuild `build:sdk`.
7. **plugins/scenes**: copy the events structure (port 3005, warehouse-style manifest with `menu.main`), add Vitest devDeps and stub `window.PluginSDK`, and use a debounced `useSceneAutosave` that sends `saveState`. Pointer-drag uses `setPointerCapture` + rAF, as in the mockup. Add it to `install:all` (and optionally `dev:all`).
8. **Content**: write a one-off script (deleted after use, per minimal-implementation) that evaluates the mockup `LAYOUTS` to literal JSON in 160x200 (y + 50) and exports the 17 `draw` outputs as SVGs with extended backgrounds and prefixed `<defs>` ids.
9. **Docs**: CHANGELOG bullet, architecture feature section + runbook for 0115–0117 (`pg_dump` first, no image-only rollback past 0117, a lossy downgrade for uploaded media with outbox staging), `scenes` reserved slug.

---

## Next Steps

Invoke the gap-analyzer with this report and the spec. Before specification, resolve the open questions: the 160x200 viewBox, whether 0115 is split, the usage-count placement, the group-create picker (extend the create requests or use the default only), the plugin production hosting / SDK origin, and the 15 MB upload limit. Take a fresh test/lint baseline before implementation.
