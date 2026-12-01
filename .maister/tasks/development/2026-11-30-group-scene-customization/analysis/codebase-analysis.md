# Codebase Analysis Report

**Date**: 2026-11-30
**Task**: Group scenes phase 2: organizer customizes a group's or term's scene
**Description**: Group scenes phase 2 (docs/feature-sceny-grupy.md section 10; open questions in section 12). The active organizer of a group customizes the group's or a term's scene. Columns `custom_layout` / `custom_background_fit` / `custom_background_dim` on groups and terms (migration 0119+). The organizer can add their own moderated scene background (crop + dim) and their own scene avatar, both stored as media. Organizer API: GET/PUT `/api/{groups|terms}/{id}/scene`, POST/DELETE `.../scene/background|avatar`, DELETE `.../scene/custom`. Resolution rules: the scene owner is the term or the group; an APPROVED custom asset wins, otherwise the template's; PRIVATE visibility applies; search stays at 7 statements or fewer. Frontend: a "Dostosuj" button and a ModalSheet holding the plugin iframe at a new extension point `scene.editor` (`/customize`), one plugin message listener per page in the panel, SceneView dim and seat pads, a "Dostosowano" badge, and a confirm on template change. `plugins/scenes` gets an organizer mode. Phase 1 is implemented but uncommitted.
**Analyzer**: codebase-analyzer skill (4 Explore agents: File Discovery, Code Analysis, Context Discovery, Pattern Mining)

---

## TL;DR
- Phase 1 already gives us most of the building blocks: template-agnostic `SceneEditor`/`Stage`, `validate_layout`/`validate_fit`, `scene_avatar()`, autosave with a 409 token, upload allowlist and outbox deletes. Phase 2 extends them. It doesn't replace them.
- `app/media` is the right home for the custom background and avatar, because it brings moderation, the VPS B cron, `/admin/photos` and the ACL flip. Today, though, everything in it is keyed by `(owner_party_id, kind)`, `kind` is `String(10)`, and the unique indexes would collide between a group and its terms. So `media` needs a **target column** and a widened `kind`.
- The groups and terms `updated_at` column can't serve as the editor's 409 token, because it is a `version_id_col` and other writes bump it. Use a dedicated `scene_updated_at` instead.
- Visibility leak: GET group/term only requires READ, so custom media of a PRIVATE group must be hidden from non-members. Search and the organization page are already safe.
- The panel has no plugin message listener. The `scene.editor` modal needs its own listener, built by extending `usePluginMessageHandler` with `onSaveState`. `ModalSheet` also needs a large size variant.

## Key Decisions
- **Extend `media`, don't add a new table.** Moderation, cron, the admin queue, the `set_public` flip and audit all come for free, and the external `group-thing-ai` repo needs no grant change. A separate table would duplicate the cron Subject and grants in that repo.
- **Add a target column to `media`** (e.g. `scene_group_id` / `scene_term_id`, or a single `scene_owner_type` + `scene_owner_id`). Uniqueness then becomes per (owner_party, kind, target), using NULLS NOT DISTINCT or COALESCE. The group's `party_id` stays the `owner_party_id`, and terms use their group's party, so the lock on the group party serializes the group and its terms.
- **Widen `media.kind` to `String(20)`** rather than inventing ≤10-character names. There is no CHECK on `kind`, and the cron does not read `kind`.
- **Add a dedicated `scene_updated_at`** on groups and terms as the optimistic token for the scene editor, independent of `version_id_col`.
- **Separate `/scene` endpoints** instead of reusing PATCH group/term. `UpdateGroupRequest.name` is required, and the PATCH rows are single-segment in the matrix anyway.
- **Organizer mode in the plugin is a separate `/customize` page.** It is built from `SceneEditor`/`Stage`/`AvatarSection` plus a new "Tło" section, and `useSceneAutosave` is generalized with an injected adapter. The admin page stays untouched.
- **One plugin listener per page** in the panel: extend `usePluginMessageHandler` (`onSaveState`, `onDone`) and use it only inside the modal. Admin and panel are separate layouts, so they never coexist with `PluginProvider`.
- **Resolve the scene owner in SQL.** Add a "custom" helper next to `effective_template_id` in `scenes/queries.py`, plus a correlated scalar subquery `_newest_approved_key` for custom media, following the `search/infrastructure/media_acl.py` pattern. This needs no extra statements.

## Open Questions / Risks
- **Owner rule (section 12):** when a term has its own `scene_template_id` but no customization, does it use the group's customization or the clean template? And is the customization lost when the template changes? This needs a decision on the "template-change confirm" and on whether the term is copy-on-write.
- **Status copy:** the spec says "Czeka na akceptację", but the app uses "W weryfikacji" (`PhotosTab.tsx`). Pick one.
- **Dim vs. moderation:** should a dim value or crop on a PENDING background be saved and applied only after APPROVED, or applied right away to the template background?
- **`ON DELETE` for the new media FK to groups/terms:** groups are only soft-deleted and terms have no delete route. The recommendation is RESTRICT (the repo precedent for scene FKs), because CASCADE would orphan files with no outbox entry.
- **External repo (`../group-thing-ai`):** the cron reads PENDING rows without filtering by `kind`, so new kinds will be moderated automatically. Its `REQUIRED_PRIVILEGES` self-check covers only the granted columns. Widening `kind` and adding target columns should not trigger it, but verify `test_cronColumns_matchProductPhotos`.
- **Moderation queue:** the owner name for a group party is blank, because the name comes from `coalesce(Organization.name, UserProfile.display_name)`. It needs an outer join to groups/terms in `_media_branch`.
- **Concurrent `version_id_col`:** if a scene PUT flushes the Group/Term ORM object, it will bump `updated_at` and can cause a `StaleDataError` in concurrent edits. Write the scene columns with a Core `update()`, or accept that and map the error to 409.
- **Statement budgets:** search ≤7 (`test_search_scenes.py`, `test_search_api.py`), `LAYOUT_BUDGETS` on the organization page, and `count_queries` for terms (1 vs 3). Custom media must be folded into the existing SELECTs.
- **Downgrade:** it must stage `storage.objects_delete` for scene media and delete those rows before narrowing `kind`. Stop the cron first (`architecture.md:723`).

---

## Summary

The phase 1 code (`app/scenes`, the groups/terms `scene_template_id` columns, `effective_template_id`, the `plugins/scenes` editor and the `scene_avatar` rendering) is complete and modular. The core of phase 2 is three things: carrying the organizer's customization on the group/term row, putting their own media through the existing `media` moderation pipeline, and picking the scene owner in the same SQL that feeds search, the organization page and the group/term API. The biggest risks are the `media` uniqueness keys, `version_id_col` as a token, the PRIVATE leak in GET group/term, and the missing message listener in the panel.

---

## Files Identified

### Primary Files (backend)

**src/backend/app/scenes/queries.py** (144 lines)
- `effective_template_id` (:42-45), `_SCENE_FIELDS`, `scene_columns`, `scene_avatar` (:74-90), `scene_response_from_row` (returns None without a template), `rendition_keys`, `published_or_current`.
- Central place for the new rule "custom APPROVED → else template". Also needs a no-template branch (custom_layout without a template).

**src/backend/app/scenes/service.py** (272 lines)
- `update_template` (lock + `updated_at` compare → `SceneTemplateChangedException` 409), `_set_media` (process_upload in a thread, outbox delete of the previous renditions), `clear_avatar`.
- Pattern for the organizer service (lock order, 409, outbox).

**src/backend/app/scenes/domain/layout.py** (112 lines)
- `validate_layout`, `validate_fit`, with Polish ValueError → 400. There is no dim validator yet: add `validate_dim` (0..60).

**src/backend/app/scenes/schemas.py** (102 lines), **models.py** (60), **router.py** (104)
- `SceneLayout`/`BackgroundFit` (extra=forbid), `SceneResponse`, `SceneAvatarResponse`. Add a dim field and a `customized` flag, plus organizer request/response models.

**src/backend/app/media/models.py** (98 lines)
- `MediaKind` LOGO/AVATAR/COVER/GALLERY. `kind` is `_enum_column(MediaKind, 10)` (:65). `uq_media_owner_party_id_kind_content_sha256` is in `__table_args__` (:56). `uq_media_one_pending_per_slot` exists only in the migration.

**src/backend/app/media/service.py** (552 lines)
- `_SLOT_KINDS` (:46), `_DUPLICATE_MESSAGES` (:48, KeyError on a new kind at :244), `_KIND_ORDER`, `upload_media` (:305-358), `_lock_owner` (Party FOR UPDATE), `_prepare_slot` (:247-285), `retire_older_slot_rows`, `sweep_superseded_media` (:188-222), `owner_media_response`, `_stage_files_delete`, `copy_media` (must exclude scene kinds), `load_owner_media`, `lock_media_parent`, `after_media_decide`.
- All helpers must become target-aware.

**src/backend/app/moderation/service.py** (353 lines)
- `_media_branch` (:104-119) lists all kinds, but the owner name is blank for a group. `decide()` (:301-342) is generic through `lock_media_parent`/`after_media_decide`.

**src/backend/app/groups/models.py**
- Group (:118-180: `party_id`, `visibility`, `deleted_at`, `scene_template_id` ~172) and Term (:262-324: `circle_group_id`, `scene_template_id` ~316). New columns `custom_layout` (JSONB), `custom_background_fit` (JSONB), `custom_background_dim` (SmallInteger, CHECK 0..60), `scene_updated_at`.

**src/backend/app/groups/infrastructure/scenes_acl.py** (110 lines)
- `resolve_scene`, `group_scene`, `join_scene`, `load_term_scenes`/`load_group_scenes` (one batched statement each), `check_assignable`. These must return the custom fields and custom media keys in the same statement.

**src/backend/app/groups/application/circles.py**, **terms.py**, **public_view.py**; **router/circles.py**, **router/terms.py**; **schemas.py**
- `update_group` (:255-315) / `update_term` (:275-327) give the organizer gate and lock pattern. `_require_active_organizer` (:415). `_group_response` (:66-78), `_term_responses with_scenes` (:145-175). `public_view` builds the term scene at :288-316, and its PRIVATE reduced branch is at :241-256. GET group/terms/term (circles.py:363-370, terms.py:88,116) require only READ, so this is where custom media gets its viewer-aware gate.

**src/backend/app/search/application/search.py** (993 lines)
- `_row` scene columns (:468-470, :497-499), `_scene_keys` (:506-512), `_terms_branch` (:570-620), `_groups_branch` (:680-725), `_scene_avatar` (:807-812), statement list (:898-993), STATEMENT_TIMEOUT 3s.

**src/backend/app/core/authorization_matrix.py** (330 lines)
- Rows 83/84 (~285-296). Groups rows 26/27 cover GET/POST only. PUT/DELETE on `/scene...` would fall to the AUTHENTICATED catch-all, so new rows are needed.

**src/backend/alembic/versions/** (latest `0118_app_settings_scene_columns.py`)
- New `0119_*`: group/term columns. New `0120_*` (or the same revision, but standards say separate): media target + widened kind + new unique indexes.

### Primary Files (frontend)

**src/frontend/src/features/scenes/SceneView.tsx** (97 lines): add a dim layer `rgba(10,20,15,dim/100)` and seat pads (seat_size×1.32, white 32%).
**src/frontend/src/features/scenes/ScenePicker.tsx** (257 lines): "Dostosowano" badge and the template-change confirm (or in the parent).
**src/frontend/src/features/scenes/SceneAvatar.tsx** (93 lines): avatar chain (null → `useMeetingAvatar` → initial). `FittedImage` is exported.
**src/frontend/src/plugins/host/PluginMessageHandler.ts** (329 lines): `UPLOAD_IMAGE_RULES` (:39-59). Add `^/api/(groups|terms)/<uuid>/scene/(background|avatar)$` at 15 MB.
**src/frontend/src/plugins/host/usePluginMessageHandler.ts** (22 lines): used only in tests. Extend it with `onSaveState` and use it in the modal.
**src/frontend/src/plugins/host/PluginHost.tsx** (128 lines): `PluginProvider` lives only in `admin/(shell)/layout.tsx`.
**src/frontend/src/plugins/extensionPoints.ts**, **slots/PluginFrame.tsx**: `SCENE_EDITOR = "scene.editor"`. `CONTEXT_TYPE_PREFIX` must have an entry. contextData `{target, id}`.
**src/frontend/src/components/shared/ModalSheet.tsx** (87 lines): max-w-[430px] max-h-[88vh] is too small for an iframe. Needs a size variant, and close (✕/Esc/overlay) must go through the saveState guard.
**src/frontend/src/features/groups/GroupEditView.tsx**, **GroupFormFields.tsx** (~100), **features/terms/TermEditForm.tsx** (:259), **TermEditView.tsx**: place for the "Dostosuj" button (edit only, not on create forms: `AddTermView.tsx:142`, `FirstTermStepperOrganizer.tsx:170`).
**src/frontend/src/api/media.ts** (:5 MediaKind), **features/admin/moderation/PhotoModerationCard.tsx** (:15 `MEDIA_KIND_LABELS` Record → TS forces new kinds).

### Primary Files (plugin)

**plugins/scenes/manifest.json**: only `menu.main`. Add `scene.editor` with path `/customize`.
**plugins/scenes/src/main.tsx** (25 lines): add the `/customize` route.
**plugins/scenes/src/SceneEditor.tsx** (393 lines), **Stage.tsx**: template-agnostic. Stage needs a `dim` prop.
**plugins/scenes/src/useSceneAutosave.ts**: hard-wired to `domain.ts` updateTemplate/uploadMedia/clearAvatar. Generalize it with an adapter `{put, upload, clear}`.
**plugins/scenes/src/domain.ts** (170 lines): add functions for `/api/{groups|terms}/{id}/scene`.
**plugins/scenes/src/TemplateEditPage.tsx**, **AvatarSection**: reuse them, adding a moderation status.

### Related Files

- **src/backend/app/media/schemas.py**: `OwnerMediaResponse` (id, kind, status, url, thumb_url). Reuse it for the scene background/avatar status.
- **src/backend/app/search/infrastructure/media_acl.py**: `_newest_approved_key` correlated subquery. This is the pattern for custom media in search.
- **src/backend/app/search/infrastructure/scenes_acl.py**, **groups_acl.py** (:66-95 LATERAL examples), **events_acl.py**.
- **src/backend/app/pages/application/organization_page.py** (:105-121 `_group_tile`), **groups/infrastructure/repository.py** (`list_owner_public_groups` :1169-1224, `_owner_public_groups` PUBLIC only), **pages/infrastructure/scenes_acl.py**, **pages/schemas.py:78**.
- **src/backend/app/groups/infrastructure/membership.py** (`holds_active_leadership`, `group_ids_for`), **visibility.py** (:112-137).
- **src/backend/app/storage/images.py** (MAX_UPLOAD_BYTES 15 MB, `process_upload`), **storage/service.py**, **outbox_listener.py** (`storage.objects_delete`).
- **src/backend/app/settings/service.py**: meeting-avatar upload/outbox pattern.
- **src/backend/app/core/base_model.py**: `updated_at` = `version_id_col`.
- **src/backend/app/events/service.py:429**: banner, unmoderated. Don't copy it.
- **src/frontend/src/features/editor/PhotosTab.tsx**, **components/shared/PhotoGalleryField.tsx**, **hooks/mediaModeration.ts** (`isAwaitingModeration`, `PENDING_MEDIA_POLL_MS`), **hooks/useMediaActions.ts**: UI status and polling.
- **src/frontend/src/features/admin/PluginPageRoute.tsx** (:16-20 navigation guard + `resetSaveState`), **routing/navigationGuard.ts**.
- **src/frontend/src/contexts/AppDataContext.tsx** (`load({silent:true})` :284-289, `saveEditGroup` :701): invalidation after save.
- Scene render sites: **features/terms/blocks/TermVisualization.tsx**, **components/visualization/GroupVisualization.tsx**, **features/search/TermSearchTile.tsx**, **GroupSearchTile.tsx**, **features/organization-public/blocks/GroupCard.tsx**.
- **src/frontend/src/plugin-sdk/types.ts**, **this-plugin.ts**, **plugins/sdk.ts:78**: widen `done(payload)` to `{saved:true}`, and give `PluginContext` the fields `target`, `id`.
- Infra/docs: **src/frontend/nginx.conf** (~94-117; `/api/` client_max_body_size 16m is fine), **plugins/CLAUDE.md** (~290, ~432-440), **docs/feature-sceny-grupy.md** (sections 10 and 12), **.maister/docs/project/architecture.md** (:71-139 cron, :723), **CHANGELOG.md**, **../group-thing-ai** (`scripts/moderation_db_role.sql`, `app/photo_store.py`).

---

## Current Functionality

### Key Components/Functions

- **effective_template_id** (`scenes/queries.py`): COALESCE(term, group, app_settings.default), ignoring `is_published`. The single SQL rule for groups, the organization page and search.
- **scene_avatar(storage, avatar_key, background_key, fit)**: uploaded avatar → fit=None; otherwise background+fit; otherwise None (the client falls back to the system avatar, then the initial).
- **scene_response_from_row**: None when `scene_id` is NULL. Phase 2 needs a scene without a template (custom only).
- **load_term_scenes / load_group_scenes**: one batched statement each (`test_term_scenes.py` count_queries).
- **update_template**: validate → `mapped_transaction_conflicts` → lock app_settings → template FOR NO KEY UPDATE → compare `updated_at` → 409.
- **media.upload_media**: rollback → process in a thread → put (public only when moderation is off) → lock Party → `_prepare_slot` (retire / dedup / delete pending) → flush → `retire_older_slot_rows`. On failure, delete the new files.
- **sweep_superseded_media**: started in `main.py:48`, `_SLOT_KINDS` only.
- **Moderation decide()**: generic over `lock_media_parent`, `_set_photo_files_public`, `after_media_decide`.
- **SceneEditor (plugin)**: Edycja/Podgląd, undo 20, sections Układ/Dopasowanie/Miejsca. Value `{layout, fit}`.
- **useSceneAutosave**: one queue, PUT coalescing, 600 ms debounce, token = `updated_at` from the response, 409 → conflict, saveState saved/idle/error.

### Data Flow

1. Admin: plugin `/templates/:id` → PUT `/api/admin/scene-templates/{id}` → `scene_templates`. Uploads go straight to public files (no moderation).
2. Organizer (phase 1): the panel `ScenePicker` → PATCH group/term `scene_template_id` (`check_assignable`).
3. Reading: groups/terms API (`load_*_scenes`), public term (`public_view`), organization page (`list_owner_public_groups` + `scene_columns`), search (`_terms_branch`/`_groups_branch` + `_scene_keys`) → `SceneResponse`/`scene_avatar` → frontend `SceneView`/`SceneAvatar`.
4. Phase 2 (target): plugin `/customize` in an iframe inside the panel's ModalSheet → PUT `/api/{groups|terms}/{id}/scene` (token `scene_updated_at`) + POST background/avatar → `media` (PENDING) → VPS B cron → APPROVED → `set_public` → the read SQL picks custom media over the template's.

---

## Dependencies

### Imports (What This Depends On)

- `app.core` (authorization matrix, exceptions, base_model), `app.db` (`mapped_transaction_conflicts`), `app.storage` (process_upload, ObjectStorage), `app.outbox` (OBJECTS_DELETE).
- `app.media` (new dependency for groups through an ACL, since `app.groups` does not import `app.media` today).
- Module boundaries (`tests/test_module_boundaries.py`): `app.scenes` outside `infrastructure/` may import only core/db/storage/outbox/scenes. `_SCENES_IMPORTERS` = main + 4× `scenes_acl.py`. `app.scenes` must not import `app.settings`. No boundary test exists for `app.media`.

### Consumers (What Depends On This)

- **groups/infrastructure/scenes_acl.py** → router/circles.py, router/terms.py, application/terms.py, public_view.py
- **pages/infrastructure/scenes_acl.py** → organization_page.py, repository.list_owner_public_groups
- **search/infrastructure/scenes_acl.py** → search.py (terms and groups branches)
- **settings/infrastructure/scenes_acl.py** → settings service
- **moderation/service.py** → media (decide, queue)
- **organizations / users** → media.copy_media, upload_media
- Frontend: 5 render sites + ScenePicker + 2 edit forms + admin moderation card + plugin host

**Consumer Count**: ~15 files
**Impact Scope**: High. Changes in media and scene resolution reach search, the organization page, the group/term API, moderation and the external cron.

---

## Test Coverage

### Test Files

- **Backend scenes:** test_scene_layout.py, test_scene_templates_api.py, test_scene_template_uploads.py, test_group_scenes.py (organizer 403), test_term_scenes.py (count_queries), test_search_scenes.py (≤7 statements), test_scene_migrations.py (round trip + outbox staging; helpers `_alembic`, `_read_schema`, `_staged_key_sets`).
- **Backend media:** test_media_migration.py (`test_cronColumns_matchProductPhotos`), test_media_moderation.py, test_media_queries.py, test_media_sweep.py, test_media_organization.py (upload/delete API pattern), test_organization_founding_media.py (copy_media), test_media_gates.py (media must not import moderation).
- **Backend other:** test_authorization_matrix.py (`row 84 follows 83`, `patterns[-1] == "^.*$"`), test_search_api.py (≤7 guest), test_organizer_page_queries.py (LAYOUT_BUDGETS), test_public_term.py, test_group_access.py.
- **Frontend:** ScenePicker, SceneView, SceneAvatar, sceneLayout, FirstTermStepperOrganizer, TermEditForm tests, fixtures/scenes.ts, plugins.test.tsx (uploadImage allowlist table ~607-613, done :468), pluginsApi.test.ts, extension-points.test.tsx, ModalSheet.test.tsx, ssrSafety.test.tsx.
- **Plugin:** SceneEditor.test.tsx, useSceneAutosave.test.ts, setup.ts (mock getContext `menu.main`).

### Coverage Assessment

- **Test count**: phase 1 is well covered (around 20 relevant files).
- **Gaps**: no tests for target-scoped media slots, scene customization in search/organization page, PRIVATE gating of the custom scene, the panel message listener, or `/customize` in the plugin. Pre-existing failures: 32 vitest, 2 backend (per memory). Don't count them as regressions.

---

## Coding Patterns

### Naming Conventions

- **Backend:** modules `application/`, `infrastructure/*_acl.py`, `domain/`. Exceptions `*ChangedException`, Polish messages. Constraints `pk_`/`fk_<table>_<col>_<ref>`/`ck_`/`uq_`/`ix_`.
- **Frontend:** features in `src/features/<domain>/`, hooks `use*` in `src/hooks/`, query keys `*_KEY` (`TERM_KEY "term"`, `GROUP_TERMS_KEY`, `SEARCH_KEY`, `SCENE_TEMPLATES_KEY`).
- **Tests:** `test_<operation>_<scenario>_<expected>` camelCase, flat `tests/test_<feature>.py`.

### Architecture Patterns

- **Style:** functional services + SQLAlchemy 2.0 async, cross-module access through ACLs, read rules in SQL (COALESCE / correlated subqueries / LATERAL), no DISTINCT ON.
- **Concurrency:** `mapped_transaction_conflicts`, FOR NO KEY UPDATE (`key_share=True`), compare token → 409. Media: Party FOR UPDATE, status-predicated Core deletes (the cron flips statuses concurrently).
- **Files:** process in a thread, fresh prefix per upload, outbox delete of the previous files, delete new files on failure.
- **Migrations:** `SET LOCAL lock_timeout='5s'`, "Schema only"/"Lossy downgrade" docstring, outbox staging on downgrade, downgrade-then-upgrade pytest.
- **Frontend state:** TanStack Query + `AppDataContext.load({silent:true})`, ModalSheet/ConfirmDeleteDialog, `useNavigationGuard`, `useRegisterOpenSheet`.

---

## Complexity Assessment

| Factor | Value | Level |
|--------|-------|-------|
| File Size | ~40 files touched, incl. search.py 993 and media/service.py 552 | High |
| Dependencies | scenes, media, groups, search, pages, moderation, storage, outbox, matrix | High |
| Consumers | ~15 files + external cron | High |
| Test Coverage | good for phase 1, missing for new paths | Medium |

### Overall: Complex

Four subsystems (backend scenes+media+groups+read paths, the moderation pipeline incl. the external repo, the frontend panel + plugin host, and the scenes plugin), two migrations, statement-budget constraints, and privacy gating.

---

## Key Findings

### Strengths
- `SceneEditor`/`Stage` are already template-agnostic, so organizer mode is composition, not a rewrite.
- The scene resolution rule is a single SQL helper, so all read paths change in one place.
- The media pipeline already provides moderation, polling, admin queue, ACL flip and sweep. The cron does not filter by `kind`.
- Mature patterns for 409, outbox, upload allowlist, statement budgets and migration tests.

### Concerns
- `media.kind String(10)` and keys per `(owner_party_id, kind)`: collisions between a group and its terms, and a KeyError in `_DUPLICATE_MESSAGES`.
- `updated_at` as `version_id_col` makes it unusable as the editor token.
- GET group/term with READ only creates a PRIVATE leak for custom media.
- No message listener in the panel. ModalSheet is too small for the iframe.
- `copy_media` (Organization founding) would copy the new kinds unless they are excluded.
- The moderation queue shows a blank owner for a group party.

### Opportunities
- A generalized `useSceneAutosave` (adapter) simplifies both the admin and the organizer page.
- `usePluginMessageHandler` + `onSaveState` gives a listener that can be reused at other panel extension points (e.g. the dormant ADD_EVENT).
- `validate_dim` + CHECK `BETWEEN 0 AND 60` in the domain: one source of rules.

---

## Impact Assessment

- **Primary changes:** `scenes/{queries,service,router,schemas,domain/layout}.py`, `media/{models,service}.py`, `groups/{models,schemas}.py`, `groups/application/{circles,terms,public_view}.py`, `groups/router/{circles,terms}.py`, `groups/infrastructure/scenes_acl.py` (+ a new media ACL), `search/application/search.py` + `search/infrastructure/{scenes,media}_acl.py`, `pages/application/organization_page.py` + `repository.list_owner_public_groups`, `moderation/service.py`, `core/authorization_matrix.py`, migrations 0119(+0120).
- **Related changes:** `SceneView`, `ScenePicker`, `GroupEditView`/`TermEditView`, `ModalSheet`, plugin host (extensionPoints, PluginFrame, PluginMessageHandler, usePluginMessageHandler, SDK types), `api/media.ts`, `PhotoModerationCard`, `api/groups.ts`/`api/terms.ts`/`api/scenes.ts`, plugin `manifest.json`/`main.tsx`/`domain.ts`/`useSceneAutosave.ts`/`Stage.tsx` + new `CustomizePage`.
- **Test updates:** new migration tests (round trip, outbox staging of scene media), organizer API (403/404/409/PRIVATE), media slots per target and sweep, search/organization-page budgets with custom scenes, matrix rows (update the row 84 test), frontend SceneView dim, badge/confirm, modal listener, upload allowlist, plugin `/customize` and the adapter autosave.
- **Docs/runbook:** architecture.md (runbook 0119+: `pg_dump`, stop cron before downgrade, re-register the manifest `PUT /api/plugins/scenes/manifest`, backend+web+nginx together), plugins/CLAUDE.md, CHANGELOG.md, INDEX.md.

### Risk Level: Medium-High

Shared tables (`media`) with an external consumer (cron), privacy (PRIVATE groups), statement budgets on hot paths (search), concurrency (`version_id_col`, Party locks) and lossy downgrades. Mitigation: existing patterns and good phase 1 coverage.

---

## Recommendations

**Implementation strategy (modifying existing code):**

1. **Migrations.** 0119: groups/terms `custom_layout` JSONB NULL, `custom_background_fit` JSONB NULL, `custom_background_dim` SmallInteger NULL + `ck_*_custom_background_dim_range` (0..60), `scene_updated_at` timestamp NULL. 0120: `media.kind` → String(20), target columns (FK RESTRICT to groups/terms + a CHECK that at most one is set, and only for scene kinds), rebuild `uq_media_one_pending_per_slot` and `uq_media_owner_party_id_kind_content_sha256` with the target (NULLS NOT DISTINCT, PG18). The downgrade stages outbox deletes for scene media, deletes the rows, then narrows. Add a guard/runbook.
2. **Media.** Add `MediaKind.SCENE_BACKGROUND`/`SCENE_AVATAR`, `_DUPLICATE_MESSAGES`, `_KIND_ORDER`. Pass the target to `_slot_filter`/`_prepare_slot`/`retire_older_slot_rows`/`sweep_superseded_media` (partition per target). Exclude scene kinds from `copy_media` and `load_owner_media`. Add an outer join to groups/terms in `_media_branch` for the queue title, plus frontend labels.
3. **Scenes service (organizer).** GET/PUT `/scene`: validate (layout/fit/dim) → `mapped_transaction_conflicts` → organizer gate (`holds_active_leadership`) → lock (term → group → template FOR SHARE) → compare `scene_updated_at` → Core `update()` (avoids a `version_id_col` bump) → 409 "Ktoś inny zmienił tę scenę. Odśwież stronę." POST background/avatar → `media.upload_media` with the target, through a new ACL. DELETE `.../custom` resets the columns and retires media (outbox).
4. **Resolution.** Extend `effective_template_id` with a sibling helper that picks the scene owner (term if it has a customization or its own template, otherwise the group) and the custom keys via a correlated subquery, newest APPROVED, following `_newest_approved_key`. `scene_avatar` order: custom avatar → custom background → template avatar → template background. The same columns feed groups, the organization page and search, with no new statements (pinned by the existing budget tests).
5. **Privacy.** In `_group_response`/`_term_responses` include custom media only for members/organizers of PRIVATE groups. Otherwise use the template. Search and the organization page are already safe.
6. **Matrix.** New row after 84: `(GET,PUT,POST,DELETE) ^/api/(groups|terms)/[^/]+/scene(/background|/avatar|/custom)?$` → EDIT (+ mcp:edit, as the team decides). Update `test_matrix_sceneTemplatesRow84_followsRow83BeforeCatchAll` and the neighbour tests.
7. **Frontend.** `SCENE_EDITOR` extension point, `PluginFrame` context `{target,id}`, allowlist entry, `ModalSheet size="wide"` (or a dedicated sheet) with a close guard on `saveState`, `usePluginMessageHandler` + `onSaveState`. After `done({saved:true})`, run `load({silent:true})` and invalidate `TERM_KEY`/`GROUP_TERMS_KEY`/`SEARCH_KEY`. `SceneView` dim + pads, "Dostosowano" badge, confirm on template change (`ConfirmDeleteDialog tone="primary"`).
8. **Plugin.** `/customize` → `CustomizePage` (getContext `{target,id}`), "Tło" section (upload/crop/dim/moderation status), avatar with status, `useSceneAutosave` with an adapter, `Stage` dim. Update the manifest and re-register it.

**Backward compatibility:** all columns nullable. When there is no customization, the read result is the same as in phase 1. The admin plugin page is unchanged.

**Testing requirements:** 2–8 tests per group, in line with the standards. Key cases: organizer 403 for non-organizers, a 409 conflict, PRIVATE gating, a PENDING asset not showing, APPROVED replacing the template, the statement count unchanged, a target-scoped slot (group and term don't collide), sweep per target, migration round trip with outbox.

---

## Next Steps

Hand the report to gap-analyzer. Then close the open questions from section 12 with the user (scene owner and template change, status copy, dim before moderation, FK ON DELETE). Then the specification, with the migration runbook and a cron compatibility check in `../group-thing-ai`.
