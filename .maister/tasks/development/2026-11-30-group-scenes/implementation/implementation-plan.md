# Implementation Plan: Group scenes, phase 1

## TL;DR
- 14 task groups, 96 steps, about 82 new or updated focused tests plus up to 10 in review: 5 backend groups, 7 frontend and plugin groups, 1 hosting and docs group, and a final test review.
- The backend chain runs first: database and `layout_mode` removal (1) → `app/scenes` (2) → settings (3) and groups/terms (4) in parallel → pages and search (5).
- The frontend chain: scene foundations (6) → term page and group card (7) → pickers and forms (8). Search tiles (9) and the admin settings UI (10) branch off foundations. The plugin host (11) has no dependencies.
- The plugin app (12) needs 6 and 11. Hosting and docs (13) come after 12. Test review (14) comes last.
- Work stays uncommitted. There are no commit or push steps.

## Key Decisions
- **Group 1 drops `layout_mode` from the backend in the same group as migration 0117.** Once the ORM no longer maps the column, every backend reference must go in the same step, or `app.main` stops importing and no test can run. The scene fields are added later, in Groups 2–5.
- **Group 1 also takes the fresh baseline** (pytest failures, mypy, ruff, Vitest, tsc, eslint) before any production code changes. The figures in memory and in the spec disagree.
- **Group 2 writes both authorization-matrix rows (83 widened, 84 new) and the full `_SCENES_IMPORTERS` allowlist up front.** Groups 3–5 then add their ACL files without touching the matrix or the boundary test again.
- **Groups 3 and 4 both depend only on Group 2.** Tests of the admin default set `app_settings.default_scene_template_id` with plain SQL, so the groups work does not wait for the settings API. They share `app/main.py` and `test_module_boundaries.py` only through Group 2, which runs first.
- **The frontend API types are split by owner.**
  - `api/scenes.ts` belongs to Group 6.
  - `api/groups.ts`, `api/terms.ts` and `api/organizations.ts` belong to Group 7.
  - `api/search.ts` belongs to Group 9.
  - `api/settings.ts` belongs to Group 10.

  Group 8 edits `api/groups.ts` and `api/terms.ts` again for the request fields, so it runs after Group 7.
- **The plugin host (Group 11) is independent.** It touches only `plugins/host`, `plugins/slots`, the SDK, the admin route and the layout menu files.
- **No `TaskCreate` items were created.** The task tool is not available in this planner session. The orchestrator should create one item per group from the `Dependencies` fields.

## Open Questions / Risks
- **Between Groups 1 and 4 the backend responses lack both `layout_mode` and the scene fields.** The frontend still reads `layout_mode` until Group 7. Run only each group's own tests until Group 14.
- **Shared files force serialization.** `app/main.py` (Groups 2, 3), `api/groups.ts` and `api/terms.ts` (7, 8), `AppDataContext.tsx` (8 only), `test_search_api.py` (5 only) and `tests/test_module_boundaries.py` (2, 5). Each is declared in every group that touches it.
- **The search budget** (≤ 7 statements per mode, ≤ 8 in acceptance) and the organization-page budgets (SCHEDULE 13, GROUP_TERMS 5) are the riskiest numbers. Group 5 proves them with `count_queries` before it is marked done.
- **Group 13 touches Docker, compose and nginx.** The secrets rule applies: never print secret values. No `env`, `printenv`, `docker compose exec … env`, `docker inspect` Env section or unfiltered `cat .env`. Check variables by presence only.
- **The visual quality of scenes and tiles is checked only by eye.** The plugin has no starter templates, so a manual pass through `/admin/plugins/scenes` and `/search` is left to the verification phase.

## Overview
- **Total steps:** 96
- **Task groups:** 14
- **Expected tests:** about 82–92 (82 planned across Groups 1–13, plus up to 10 in the review). Many existing tests also change shape: exact key sets and `layout_mode` fixtures.

**Commands:**
- **Backend** (from `src/backend`): `uv run --no-sync python -m pytest <files>`, `uv run --no-sync python -m mypy app`, `uv run --no-sync python -m ruff check app tests`.
- **Frontend** (from `src/frontend`): `npx vitest run <files>`, `npm run typecheck`, `npx eslint <files>`.
- **Plugin** (from `plugins/scenes`): `npm test`, `npm run build`.

## Implementation Steps

### Task Group 1: Database Layer – scene schema, migrations 0115–0118, backend `layout_mode` removal
**Dependencies:** None
**Files to Modify:**
- **Migrations:** `src/backend/alembic/versions/0115_scene_templates.py`, `src/backend/alembic/versions/0116_group_term_scene_columns.py`, `src/backend/alembic/versions/0117_drop_group_layout_mode.py`, `src/backend/alembic/versions/0118_app_settings_scene_columns.py`
- **New `app/scenes` files:** `src/backend/app/scenes/__init__.py`, `src/backend/app/scenes/models.py`
- **Models:** `src/backend/app/groups/models.py`, `src/backend/app/settings/models.py`, `src/backend/alembic/env.py` (only if model imports are listed there)
- **Group and page code:** `src/backend/app/groups/schemas.py`, `src/backend/app/groups/application/circles.py`, `src/backend/app/groups/application/public_view.py`, `src/backend/app/groups/infrastructure/repository.py`, `src/backend/app/pages/schemas.py`, `src/backend/app/pages/application/organization_page.py`, `src/backend/app/pages/infrastructure/groups_acl.py`
- **Tests:**
  - new: `src/backend/tests/test_scene_migrations.py`
  - deleted: `src/backend/tests/test_group_layout_mode.py`
  - updated: `src/backend/tests/test_circles_router.py`, `test_group_access.py`, `test_public_term.py`, `test_organizer_page.py`, `test_group_description.py`, `test_term_pricing.py`, `test_text_moderation_org_group_term.py`, `test_group_privacy.py`, `test_groups.py`, `test_vinted_category_seed_migration.py`, and every other `src/backend/tests/test_*.py` that `rg layout_mode` finds

**Estimated Steps:** 8

- [x] 1.0 Complete the database layer and the backend `layout_mode` removal
  - [x] 1.1 Record the baseline, then write 4 migration tests in `tests/test_scene_migrations.py`
    - **Baseline first, before any production change.** Record the backend pytest failures, `mypy app`, `ruff check`, and the frontend `npx vitest run`, `npm run typecheck` and `npx eslint .` counts. Write them to `implementation/work-log.md`.
    - Test 1: downgrade to 0114, then upgrade head, round trip.
    - Test 2: the 0117 downgrade re-adds `layout_mode` as CIRCLE for an existing group (raw `INSERT INTO groups` before the downgrade).
    - Test 3: the 0115 downgrade stages `storage.objects_delete` outbox rows for the `background_media_key` and `avatar_media_key` renditions.
    - Test 4: the 0118 downgrade stages the meeting-avatar renditions.
    - Each test restores head in `finally` (`alembic upgrade head` + `engine.dispose()`). Reuse `_alembic` from `test_personal_pickup_migration.py`.
  - [x] 1.2 Create `app/scenes/models.py` with `SceneCategory` (StrEnum, declaration order BASIC, SPORT, PARTY, SCHOOL, PUBLIC, HOLIDAYS, TRIP) and `SceneTemplate(BaseEntity)` with exactly the R1.4 columns
    - No `key` column.
    - `_enum_column(…, 20)` for `category`.
    - JSONB `layout` and `background_fit`.
    - Server defaults for `dark`, `is_published` and `sort_order`.
  - [x] 1.3 Write `0115_scene_templates` (schema), `0116_group_term_scene_columns` (nullable columns + named RESTRICT FKs, no indexes), `0117_drop_group_layout_mode` and `0118_app_settings_scene_columns`, in the 0114 docstring style
    - Every revision starts with `SET LOCAL lock_timeout = '5s'`.
    - Downgrades run in reverse dependency order.
    - The outbox staging in 0115 and 0118 follows `0069_vinted_categories.py`: ≤ 1000 keys per row, both `w1600.webp` and `w400.webp` per prefix.
    - The 0117 downgrade re-adds `VARCHAR(10) NOT NULL DEFAULT 'CIRCLE'`.
  - [x] 1.4 Map the new columns
    - `Group.scene_template_id` and `Term.scene_template_id`: nullable UUID FKs (`fk_groups_scene_template_id_scene_templates`, `fk_terms_scene_template_id_scene_templates`, `ondelete="RESTRICT"`), plain id columns with no `relationship()`.
    - `AppSettings.default_scene_template_id` (`fk_app_settings_default_scene_template_id_scene_templates`) and `meeting_avatar_key` String(200).
    - Make sure `scene_templates` is imported wherever Alembic and metadata need it (FK target resolution).
  - [x] 1.5 Remove `GroupLayoutMode` and `Group.layout_mode` from `groups/models.py`, and every backend reference with them
    - `schemas.py`: `GroupResponse`, `CreateCircleRequest`, `UpdateGroupRequest`, `CreateOwnCircleRequest`, `PublicCircleResponse`.
    - `circles.py`: `create_circle`, `update_group`.
    - `public_view.py`: both `PublicCircleResponse` builds.
    - `repository.list_owner_public_groups`: the select at l.1208.
    - `pages/schemas.py`: remove `OrganizationGroupResponse.layout_mode`. Group 5 adds `scene_avatar`.
    - `pages/application/organization_page.py::_group_tile`.
    - `pages/infrastructure/groups_acl.py`: remove the `GroupLayoutMode` re-export.
  - [x] 1.6 Update the backend tests that use `layout_mode`
    - Delete `tests/test_group_layout_mode.py`.
    - Remove `layout_mode` from request bodies, direct `Group(...)` constructions and exact key sets. Find them with `rg -n layout_mode src/backend/tests`.
    - Keep raw `INSERT INTO groups … layout_mode` only in migration tests that run below 0117.
  - [x] 1.7 Run the backend checks
    - `uv run --no-sync python -m mypy app` and `ruff check app tests`: no new errors against the baseline.
  - [x] 1.8 Ensure the database layer tests pass
    - Run only `tests/test_scene_migrations.py` plus the test files edited in 1.6.
    - Do NOT run the entire suite.

**Acceptance Criteria:**
- The 4 migration tests pass, and head is restored after each one.
- `rg -n "layout_mode|GroupLayoutMode" src/backend/app` returns nothing. Only migration files and below-0117 migration tests mention it.
- The edited tests pass, and `app.main` imports cleanly.

---

### Task Group 2: Scenes API Layer – `app/scenes` bounded context, admin and public routes, uploads
**Dependencies:** 1
**Files to Modify:**
- **New `app/scenes` files:** `src/backend/app/scenes/domain/__init__.py`, `src/backend/app/scenes/domain/layout.py`, `src/backend/app/scenes/queries.py`, `src/backend/app/scenes/schemas.py`, `src/backend/app/scenes/service.py`, `src/backend/app/scenes/router.py`, `src/backend/app/scenes/infrastructure/__init__.py`, `src/backend/app/scenes/infrastructure/settings_acl.py`
- **Existing:** `src/backend/app/main.py`, `src/backend/app/core/authorization_matrix.py`
- **Tests:**
  - new: `src/backend/tests/test_scene_layout.py`, `src/backend/tests/test_scene_templates_api.py`, `src/backend/tests/test_scene_template_uploads.py`
  - updated: `src/backend/tests/test_authorization_matrix.py`, `src/backend/tests/test_module_boundaries.py`

**Estimated Steps:** 9

- [x] 2.0 Complete the scenes bounded context
  - [x] 2.1 Write 8 focused tests
    - `test_scene_layout.py` (pure, table-driven), 1 test: `total` 0/1/100/101, the `rest` bounds, a seat-count mismatch, out-of-range coordinates, the `seat_size` range, rounding to 0.1, and the fit range. Each case raises its exact Polish `ValueError` (R1.6).
    - `test_scene_templates_api.py`, 4 tests:
      - create a draft (201, exact `SceneTemplateAdminResponse` keys);
      - the list is a bare array in category-ordinal order (not alphabetical), with `is_default`;
      - an invalid layout answers 400 with the Polish top-level `message`; 404; a stale PUT is 409; unpublishing the default is 409; a non-admin gets 403;
      - the public list holds only published templates plus `default_template_id`.
    - `test_scene_template_uploads.py` (FakeStorage from `conftest`), 3 tests:
      - a background upload puts 2 renditions, stages an outbox delete of the old keys, returns a new `updated_at` and `background_fit: null`;
      - an uploaded avatar wins over the background, and DELETE avatar falls back to the background with its fit;
      - storage off → 409; oversize → 400.
  - [x] 2.2 Implement `domain/layout.py`, which imports only itself
    - The validators with the exact R1.6 Polish messages: layout, `BackgroundFit`, name, organizer role, `sort_order`, category.
    - Rounding of valid coordinates to 0.1.
    - `CATEGORY_ORDER` and the Polish `CATEGORY_LABELS`.
  - [x] 2.3 Implement `queries.py`
    - `effective_template_id(*cols)`: `COALESCE(cols…, (SELECT default_scene_template_id FROM app_settings))` through `infrastructure/settings_acl.py`'s Core `table("app_settings", column(...))`.
    - `category_ordinal()`: `array_position(ARRAY[...], category)` built from the enum.
    - `scene_columns(alias)`, `scene_response_from_row`, `scene_avatar(storage, avatar_key, background_key, fit)`: the R1.8 rule, `None` without storage.
    - `published_or_current(db, template_id, current_id)`: one statement with `FOR SHARE`.
    - `lock_published(db, id)`, for the settings ACL.
  - [x] 2.4 Implement `schemas.py`
    - `SceneAvatarResponse`, `SceneBackgroundResponse`, `SceneResponse`, `SceneTemplateListResponse`, `SceneTemplateAdminResponse`, `CreateSceneTemplateRequest`, `UpdateSceneTemplateRequest`.
    - `extra="forbid"`, `StrictBool`/`StrictInt`, structure-only typing. No `Field(ge=…)` and no `PydanticCustomError`.
  - [x] 2.5 Implement `service.py`
    - `list`, `get` (404 "Nie znaleziono szablonu sceny."), `create` (draft) and `update`.
      - **`update` order:** validate first, then `mapped_transaction_conflicts`, settings `FOR SHARE`, template `FOR NO KEY UPDATE`, the `updated_at` compare → `SceneTemplateChangedException`, the unpublish-default check → `DefaultSceneUnpublishException`, assign.
    - `set_background` and `set_avatar` follow `events.service.set_event_banner`, with storage and `process_upload` before the lock:
      - a fresh `scenes/{id}/{background|avatar}/{uuid4}` prefix;
      - the lock only for the key swap and the `OBJECTS_DELETE` outbox entry;
      - delete the new keys on failure;
      - the local constant "Dodawanie zdjęć jest chwilowo niedostępne" for 409.
    - `clear_avatar` is idempotent.
  - [x] 2.6 Implement `router.py`
    - `admin_router` under `/api/admin/scene-templates`: GET list, POST 201, GET by id, PUT, POST `/background`, POST `/avatar`, DELETE `/avatar`, each with `Depends(require_any("ADMIN"))`.
    - `public_router`: `GET /api/public/scene-templates`.
    - Register both in `app/main.py`.
  - [x] 2.7 Update `core/authorization_matrix.py`
    - Widen row 83 to `(_methods("GET","PUT","POST","DELETE"), r"^/api/admin/settings(/meeting-avatar)?$", ("ADMIN",))`.
    - Add row 84, `(None, r"^/api/admin/scene-templates(/.*)?$", ("ADMIN",))`, before the catch-all.
    - Update the row and length assertions in `test_authorization_matrix.py`.
  - [x] 2.8 Update `test_module_boundaries.py`
    - `_SCENES_IMPORTERS` = `main.py` plus `groups|search|pages|settings/infrastructure/scenes_acl.py`.
    - The scenes allowed packages: `app.core`, `app.db`, `app.storage`, `app.outbox`, `app.scenes`; `domain/` imports only itself.
    - The settings allowed packages, including `infrastructure/`.
  - [x] 2.9 Ensure the scenes tests pass
    - Run only the 3 new files plus `test_authorization_matrix.py` and `test_module_boundaries.py`.
    - Run mypy and ruff on `app/scenes`.

**Acceptance Criteria:**
- The 8 new tests pass, and the matrix and boundary tests pass.
- Every Polish message is the top-level `message` of its 400 or 409.
- No storage call happens while a row lock is held (verified by reading the code for the upload order).

---

### Task Group 3: Settings Layer – default scene and system meeting avatar
**Dependencies:** 2
**Files to Modify:**
- `src/backend/app/settings/schemas.py`, `src/backend/app/settings/service.py`, `src/backend/app/settings/router.py`
- `src/backend/app/settings/infrastructure/__init__.py`, `src/backend/app/settings/infrastructure/scenes_acl.py`
- `src/backend/app/main.py`
- `src/backend/tests/test_app_settings_api.py`

**Estimated Steps:** 6

- [x] 3.0 Complete the settings additions
  - [x] 3.1 Write 6 focused tests in `test_app_settings_api.py`
    - A default that is not published gets 400 with the Polish top-level `message` "Domyślna scena musi być opublikowanym szablonem."
    - A stale `updated_at` combined with a since-unpublished template gets 409: the compare comes first.
    - `null` clears the default.
    - A meeting-avatar upload, then DELETE, each return `AppSettingsResponse` with a new `updated_at` (FakeStorage); the upload stages an outbox delete of the old keys.
    - The public `GET /api/public/settings/meeting-avatar` returns `{url, thumb_url}`, or the JSON `null` (also with storage off).
    - A non-admin gets 403 on the upload and the delete.
    - Update the existing exact key sets for `AppSettingsResponse`.
  - [x] 3.2 Add `settings/infrastructure/scenes_acl.py::lock_published(db, id)` (delegates to `app.scenes.queries`)
    - Extend the schemas: response `default_scene_template_id` + `meeting_avatar`; request `default_scene_template_id: uuid | None`, required.
  - [x] 3.3 Extend `update_settings`
    - The order: `_validate`, then settings `FOR UPDATE`, then the `updated_at` compare (409), then `lock_published` → `ValueError` 400.
  - [x] 3.4 Add `set_meeting_avatar` and `clear_meeting_avatar`
    - The same pipeline as Group 2's uploads, under `settings/meeting-avatar/{uuid4}`, with the settings row `FOR UPDATE` only for the swap.
    - Add `get_meeting_avatar(storage)`.
  - [x] 3.5 Router changes
    - `POST`/`DELETE /api/admin/settings/meeting-avatar`.
    - A new `public_router` with `GET /api/public/settings/meeting-avatar`, registered in `main.py`.
  - [x] 3.6 Ensure the settings tests pass
    - Run only `test_app_settings_api.py` and `test_module_boundaries.py`.

**Acceptance Criteria:**
- The 6 tests pass.
- The lock order is settings → template, with no deadlock against the template PUT, which takes settings `FOR SHARE` first.

---

### Task Group 4: Groups and Terms Layer – scene assignment, resolution, `viewer_party_id`
**Dependencies:** 2
**Files to Modify:**
- `src/backend/app/groups/infrastructure/scenes_acl.py` (new)
- `src/backend/app/groups/schemas.py`
- `src/backend/app/groups/application/circles.py`, `src/backend/app/groups/application/terms.py`, `src/backend/app/groups/application/public_view.py`
- `src/backend/app/groups/router/circles.py`, `src/backend/app/groups/router/terms.py`
- `src/backend/app/groups/infrastructure/repository.py`
- **Tests:**
  - new: `src/backend/tests/test_group_scenes.py`, `src/backend/tests/test_term_scenes.py`
  - updated: `src/backend/tests/test_group_access.py`, `test_public_term.py`, `test_circles_router.py`, `test_my_terms.py`, `test_term_location_capacity.py`, `test_group_location_defaults.py`

**Estimated Steps:** 8

- [x] 4.0 Complete the groups and terms integration
  - [x] 4.1 Write 8 focused tests
    - **`test_group_scenes.py`:**
      - PATCH with a published template (200, `scene` resolved);
      - an unpublished template that is not current → 400 "Wybierz opublikowaną scenę.";
      - the current unpublished template re-saved → 200;
      - `null` clears, and the scene falls back to the admin default (set by SQL);
      - a non-organizer gets 403;
      - exact `GroupResponse` keys.
    - **`test_term_scenes.py`:**
      - create without the field → `scene_template_id` NULL and the group's scene inherited;
      - an override, an unpublished override → 400, and `null` → inherit;
      - a group change reaches only the inheriting terms;
      - the public term carries `scene` + `scene_template_id`, and `/access` carries `viewer_party_id` (`None` when anonymous);
      - `count_queries` of `GET /api/groups/{id}/terms` does not depend on N.
  - [x] 4.2 Create `groups/infrastructure/scenes_acl.py`
    - `resolve_scene`, `group_scene`, `load_term_scenes`, `load_group_scenes`, `check_assignable`, and re-exports of `SceneResponse`/`SceneAvatarResponse`.
    - Each loader is one statement: terms JOIN groups LEFT JOIN `scene_templates` ON `resolve_scene`.
  - [x] 4.3 Request schemas
    - `UpdateGroupRequest.scene_template_id`, applied when in `model_fields_set`.
    - `CreateTermRequest` and `UpdateTermRequest` gain `scene_template_id: uuid | None`.
    - `create_term` never copies the group's scene.
  - [x] 4.4 Validation in `update_group`, `create_term` and `update_term`
    - Before any assignment: lock the group or term row, then `check_assignable` (template `FOR SHARE`), raising a service-level `ValueError`.
    - The authorization does not change.
  - [x] 4.5 Responses
    - `GroupResponse` gets `scene_template_id` + `scene`. The routes take `Storage`, and `GET /api/groups` makes one batched call.
    - `TermResponse` gets the same in `router/terms.py::_term_response` and in `_term_responses(…, with_scenes=True)`. `MyTermResponse` is unchanged.
    - `PublicTermResponse` gets the same in `public_view.py`, with ≤ 2 constant extra statements.
    - `GroupAccessDetails.viewer_party_id`.
  - [x] 4.6 `repository.list_owner_public_groups` selects `scene_columns()` through a LEFT JOIN on `group_scene(Group.scene_template_id)` in the same statement (consumed by Group 5).
  - [x] 4.7 Update the exact key sets and the N-independence tests listed above for the new fields.
  - [x] 4.8 Ensure the groups tests pass
    - Run only the 2 new files plus the updated ones.
    - Run mypy and ruff on `app/groups`.

**Acceptance Criteria:**
- The 8 tests pass.
- The resolution rule exists only in `scenes.queries.effective_template_id`. There is no Python re-implementation.
- The statement counts stay constant: +1 for groups and terms, ≤ +2 for the public view.

---

### Task Group 5: Pages and Search Layer – organization tile avatar, 4:5 search data
**Dependencies:** 2, 4
**Files to Modify:**
- **Pages:** `src/backend/app/pages/schemas.py`, `src/backend/app/pages/application/organization_page.py`, `src/backend/app/pages/infrastructure/scenes_acl.py` (new)
- **Search:** `src/backend/app/search/schemas.py`, `src/backend/app/search/application/search.py`, `src/backend/app/search/infrastructure/scenes_acl.py` (new), `src/backend/app/search/infrastructure/media_acl.py` (new), `src/backend/app/search/infrastructure/events_acl.py`
- **Tests:**
  - new: `src/backend/tests/test_search_scenes.py`
  - updated: `src/backend/tests/test_search_api.py`, `test_search_acceptance.py`, `test_search_location.py`, `test_organizer_page.py`, `test_organizer_page_queries.py`, `test_module_boundaries.py`

**Estimated Steps:** 7

- [x] 5.0 Complete the pages and search integration
  - [x] 5.1 Write 7 focused tests in `test_search_scenes.py`
    - The term avatar resolves for a term override, a group scene, the admin default, and none (`null`).
    - The group avatar.
    - The event `banner_thumb_url` comes only from an APPROVED banner.
    - The organization `logo_thumb_url`/`cover_thumb_url` come from the newest APPROVED media.
    - Parity: the search term avatar matches `TermResponse.scene.avatar` for the same term.
    - `count_queries` ≤ 7 per mode.
    - The organization page group tile carries `scene_avatar`, and the `test_organizer_page_queries.py` budgets stay SCHEDULE 13 and GROUP_TERMS 5.
  - [x] 5.2 Pages
    - `OrganizationGroupResponse.scene_avatar`.
    - `_group_tile` builds it through `pages/infrastructure/scenes_acl.py`, which re-exports `SceneAvatarResponse` and `scene_avatar`.
  - [x] 5.3 Search schemas
    - `TermMeta.scene_avatar`, `GroupMeta.scene_avatar`, `EventMeta.banner_thumb_url`, `OrganizationMeta.logo_thumb_url`/`cover_thumb_url`.
    - Update `META_KEYS` in `test_search_api.py`.
  - [x] 5.4 Union columns
    - Add the typed columns `scene_avatar_key`, `scene_background_key`, `scene_background_fit` (JSONB), `banner_key`, `logo_key` and `cover_key` to `_row`, typed NULL in every branch that does not use them.
    - Terms LEFT JOIN on `resolve_scene`, groups on `group_scene` (through `search/infrastructure/scenes_acl.py`).
    - Events LEFT JOIN the APPROVED `event_banners` (`events_acl`).
    - Organizations use two LATERALs over the newest APPROVED LOGO and COVER (`media_acl`).
  - [x] 5.5 Pass `storage` from `search()` into `search_meetings`/`_meeting_results` and build the URLs there (null without storage).
    - Add `media_acl.py` to the search allowlist in `test_module_boundaries.py` if the file enumerates the ACLs.
  - [x] 5.6 Re-run the budget tests with no new statements: `test_search_api.py` ≤ 7, `test_search_acceptance.py` ≤ 8, `test_search_location.py`.
  - [x] 5.7 Ensure the pages and search tests pass
    - Run only the files above.
    - Run mypy and ruff on `app/search` and `app/pages`.

**Acceptance Criteria:**
- The 7 tests pass, and every budget assertion is unchanged.
- The cache headers do not change.

---

### Task Group 6: Frontend Scene Foundations – `sceneLayout.ts`, `SceneView`, `SceneAvatar`, scene hooks
**Dependencies:** 2
**Files to Modify:**
- **Scenes feature:** `src/frontend/src/features/scenes/sceneLayout.ts`, `src/frontend/src/features/scenes/SceneView.tsx`, `src/frontend/src/features/scenes/SceneAvatar.tsx`
- **API and hooks:** `src/frontend/src/api/scenes.ts`, `src/frontend/src/hooks/useSceneTemplates.ts`, `src/frontend/src/hooks/useMeetingAvatar.ts`
- **Visualization:** `src/frontend/src/features/terms/components/visualization/FamilySlot.tsx`, `GhostSeat.tsx`, `OrganizerAvatar.tsx`, `visualizationTypes.ts`
- **Tests:** `src/frontend/src/test/sceneLayout.test.ts`, `SceneView.test.tsx`, `SceneAvatar.test.tsx`, `ssrSafety.test.tsx`

**Visual References:**
- mockup: analysis/design-context/mockups/sceny-grupy.html
  element: component:scene-view
  locator: the stage (`.stage` CSS l.39–44, markup l.123–124, renderStage l.460–530); `imageBox` l.491 and `addSlot` l.448 for the geometry port from 160×100 to 160×200
  acceptance:
    - a 4:5 container;
    - the layer order background → ghost seats → family slots → rest "+N" → organizer;
    - neutral `#EEE8DC` without a background;
    - light outlines on ghost seats when `dark`;
    - diameter = 2·seat_size/160 of the width;
    - "+N" is a `<button aria-label="Pokaż N kolejnych osób">`.
- mockup: analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html
  element: screen:search-grid
  locator: the `.scene-a` / `.sys` / `.brand` tiles (l.248–265), as the three avatar fallback states
  acceptance: `SceneAvatar` renders, in order, the template avatar, then the system meeting avatar, then the `bg-primary` fill with a white initial; `alt=""`.

**Estimated Steps:** 7

- [x] 6.0 Complete the frontend scene foundations
  - [x] 6.1 Write 8 focused tests
    - **`sceneLayout.test.ts`** (`it.each` tables):
      - `seatFamilies` priority (viewer, then markers, then order) for n ≤ S and n > S;
      - `setTotal` up and down, `setRest`, `addSlot` (the farthest grid point), `overlaps`;
      - `imageBox`;
      - `seatCountLabel` for 1, 2, 5, 12, 22 and 25.
    - **`SceneView.test.tsx`:**
      - ghost seats, plus "+N" calling `onShowAll`;
      - the neutral background and the organizer `title`;
      - viewer first.
    - **`SceneAvatar.test.tsx`:**
      - avatar → system avatar → brand initial;
      - centred cover before `onLoad`.
    - **`ssrSafety.test.tsx`:** a `SceneView` + `SceneAvatar` `renderToString` case.
  - [x] 6.2 Write `sceneLayout.ts` with no imports
    - Types and constants (R7).
    - `seatFamilies`, `imageBox` + the percentage helper, `addSlot`, `setTotal`, `setRest`, `removeSeat`, `moveBy` (clamp + 0.1 rounding), `overlaps`, `defaultLayout`, `seatCountLabel`.
    - Port the math from the mockup's `addSlot`, `imageBox` and `setPos`.
  - [x] 6.3 `api/scenes.ts` types
    - `SceneLayout` re-exported, `SceneResponse`, `SceneAvatarResponse`, `SceneTemplateListResponse`.
    - `getSceneTemplates()` and `getMeetingAvatar()`.
  - [x] 6.4 Hooks
    - `hooks/useSceneTemplates.ts`.
    - `hooks/useMeetingAvatar.ts`: `staleTime` 5 min, a stable empty fallback, query-key prefix constants (the documented exception).
  - [x] 6.5 `SceneAvatar.tsx`
    - A plain `<img>`, never `SafeImage`.
    - Centred `object-fit: cover` until `onLoad`, then the `imageBox` percentages.
    - The fallback chain, plus size-class props.
  - [x] 6.6 `SceneView.tsx`
    - The 4:5 stage in the layer order.
    - Percentage positions.
    - Adapt `FamilySlot`, `GhostSeat` and `OrganizerAvatar` to fill a positioned wrapper, keeping the markers, the selection and the scroll to the attendee entry.
    - Add `isViewer?` to `VisualizationFamily`.
  - [x] 6.7 Ensure the foundation tests pass
    - Run only the 4 test files.
    - Run `npm run typecheck` and eslint on the new files.

**Acceptance Criteria:**
- The 8 tests pass.
- Nothing reads a browser global during render. The server render and the first client render produce the same markup.
- `sceneLayout.ts` has zero imports, so the plugin can import it by relative path.
- Each `Visual References` acceptance criterion above holds.

---

### Task Group 7: Frontend Term Page and Group Card – `layout_mode` removal, `SceneView` host, organizer hint
**Dependencies:** 4, 5, 6
**Files to Modify:**
- **API types:** `src/frontend/src/api/groups.ts`, `src/frontend/src/api/terms.ts`, `src/frontend/src/api/organizations.ts`
- **Visualization:** `src/frontend/src/features/terms/components/visualization/GroupVisualization.tsx`; deleted `CircleLayout.tsx`, `PitchLayout.tsx`, `TableLayout.tsx`
- **Term page:** `src/frontend/src/features/terms/blocks/TermVisualization.tsx`, `src/frontend/src/features/terms/termViewState.ts`, `src/frontend/src/features/terms/termViewModel.ts`
- **Deleted utilities:** `src/frontend/src/utils/layoutPositions.ts`, `src/frontend/src/test/layoutPositions.test.ts`
- **Organization page:** `src/frontend/src/features/organization-public/blocks/GroupCard.tsx`; deleted `CircleVisualMini.tsx`
- **Groups views:** `src/frontend/src/features/groups/GroupDetailsPage.tsx`, `src/frontend/src/features/groups/GroupsView.tsx`, `src/frontend/src/components/shared/appIcons.tsx`
- **Tests:** `src/frontend/src/test/GroupVisualization.test.tsx`, `termViewState.test.ts`, `termViewModel.test.ts`, `themeDefects.test.tsx`, `themeTokenUsage.test.tsx`, `organizerGroupsItemsBlocks.test.tsx`, `organizationLayoutFixtures.ts`, `TermPage*.test.tsx`, `publicMetadata`/`pageMetadata` tests, and every `src/frontend/src/test/**` fixture with `layout_mode`

**Visual References:**
- mockup: analysis/design-context/mockups/strona-terminu-bez-sceny-i-ze-scen.html
  element: screen:term-page-no-scene
  locator:
    - variant A, "Brak jakiejkolwiek sceny" (l.226–231): the organizer hint card;
    - variant B, "Ze sceną" (l.232–241): the "Kto przychodzi" card with the stage, above "Uczestnicy (N)".
  acceptance:
    - With no scene, participants see no scene section.
    - An organizer sees the card "🎭 Dodaj scenę grupy" with the text "Scena pokaże uczestników jak przy ognisku albo na boisku. Widzisz to tylko Ty jako organizator." and a link "Wybierz scenę" to `/groups/{groupId}/edit`.
    - With a scene: a `<section aria-labelledby>` with a visible `<h3>` "Kto przychodzi" containing `SceneView`, the "Nikt się jeszcze nie zapisał" pill and `ExchangeLegend`. "+N" scrolls to the attendee list and focuses it.
- mockup: analysis/design-context/mockups/sceny-grupy.html
  element: component:scene-view
  locator: the stage (l.123–124) with the sample families in `#listTitle` "Zapisani" (l.143)
  acceptance: the viewer's own sign-up is always seated; families with markers come next; ghost seats fill empty places.

**Estimated Steps:** 7

- [x] 7.0 Complete the term page and the group card
  - [x] 7.1 Write 6 focused tests and update the existing ones
    - `GroupVisualization.test.tsx`: `SceneView` from `term.scene`, the empty pill.
    - A `TermVisualization` organizer hint, with no section for a participant without a scene.
    - The "Kto przychodzi" heading + `onShowAll` focusing the attendee list.
    - The `termViewState` `it.each` table with a `viewerPartyId` column, including an anonymous `null` row.
    - `termViewModel.buildVisualizationFamilies(group, viewerPartyId)` flags only the viewer's own sign-up.
    - `GroupCard` renders a 4:5 `SceneAvatar` from `scene_avatar`.
  - [x] 7.2 API types
    - Remove `GroupLayoutMode` and `layout_mode` from `api/groups.ts`, `api/terms.ts` and `api/organizations.ts`.
    - Add `scene_template_id` + `scene: SceneResponse | null` to the group and term responses, `viewer_party_id` to `GroupAccessDetails`, and `scene_avatar` to `OrganizationGroup`.
  - [x] 7.3 Delete the old layouts
    - `CircleLayout.tsx`, `PitchLayout.tsx`, `TableLayout.tsx`, `utils/layoutPositions.ts` and its test, `getStableSlotOrder`, `GHOST_SEATS`, and the `LayoutProps` type.
    - `GroupVisualization` hosts `SceneView`.
  - [x] 7.4 `termViewState.ts` and `termViewModel.ts`
    - Add `viewerPartyId` to the `content` view, from `access.viewer_party_id`.
    - `buildVisualizationFamilies(group, viewerPartyId)`.
    - `TermVisualization` reads `view.isOrganizer` and `view.viewerPartyId` and renders the section, the hint or nothing.
  - [x] 7.5 Organization and groups UI
    - `GroupCard.tsx`: drop `LAYOUT_LABEL`, delete `CircleVisualMini.tsx`, add the 4:5 `SceneAvatar` with the group initial. `GroupTermsHero` inherits it.
    - `GroupDetailsPage`: drop the "Układ" row and `LAYOUT_LABEL`.
    - `GroupsView`: drop `LAYOUT_LABEL` and the layout-icon link.
    - Delete `LayoutModeIcon` from `appIcons.tsx`.
  - [x] 7.6 Fixtures and lists
    - Update the typed fixtures. There must be no `as` casts.
    - Update the `themeDefects`/`themeTokenUsage` file lists.
    - `rg -n "layout_mode|LayoutMode|CircleVisualMini|layoutPositions" src/frontend/src` must return nothing.
  - [x] 7.7 Ensure the term-page tests pass
    - Run only the tests listed in Files to Modify.
    - Run `npm run typecheck`, which must be no worse than the baseline.

**Acceptance Criteria:**
- The 6 new or updated tests pass, plus the updated fixtures' suites.
- Every `Visual References` acceptance criterion above holds.
- No frontend reference to `layout_mode` remains.

---

### Task Group 8: Frontend Scene Picker and Forms – group and term pickers on every write site
**Dependencies:** 6, 7
**Files to Modify:**
- **Picker:** `src/frontend/src/features/scenes/ScenePicker.tsx`
- **Group form:** `src/frontend/src/features/groups/GroupFormFields.tsx`, `src/frontend/src/features/groups/GroupEditView.tsx`
- **App data:** `src/frontend/src/context/AppDataContext.tsx`
- **Term forms:** `src/frontend/src/features/terms/TermEditForm.tsx`, `src/frontend/src/features/terms/AddTermView.tsx`, `src/frontend/src/features/terms/termDraft.ts`, `src/frontend/src/features/terms/FirstTermStepperOrganizer.tsx`, `src/frontend/src/features/terms/useFirstTermStepper.ts` (paths as found by `rg -l "createTerm|updateTerm" src/frontend/src/features`)
- **API types:** `src/frontend/src/api/groups.ts`, `src/frontend/src/api/terms.ts`
- **Tests:** `src/frontend/src/test/ScenePicker.test.tsx` (new), `AppPage.test.tsx`, `GroupFormDescription.test.tsx`, `TermEditForm.test.tsx`, `FirstTermStepperOrganizer.test.tsx`, `AddTermViewAttendancePoints.test.tsx`

**Visual References:**
- mockup: analysis/design-context/mockups/picker-sceny-formularz-grupy.html
  element: component:scene-picker-group
  locator:
    - the "Wygląd grupy" radiogroup (l.236–247);
    - the variant "admin nie ustawił domyślnej sceny, a grupa ma wycofany szablon" (l.248+).
  acceptance:
    - `role="radiogroup"` with `aria-labelledby` on the visible `<h3>` "Wygląd grupy", and the intro "Scena pokazuje się na stronie terminu i na kaflach w wyszukiwarce.".
    - The first option is "Domyślna scena ({name})" with the subtitle "Ustawiona przez administratora. Zmieni się, gdy admin wybierze inną.", or "Bez sceny" with "Na stronie terminu nie będzie sceny; kafle pokażą awatar systemowy.".
    - Category headings, and 4:5 tiles with the name and `seatCountLabel`.
    - The unpublished current tile is checked, grayscale, with the badge "niedostępny – wycofany przez admina". Once another option is picked, it gets `aria-disabled`.
    - No live preview.
- mockup: analysis/design-context/mockups/picker-sceny-formularz-terminu.html
  element: component:scene-picker-term
  locator:
    - the "Wygląd spotkania" radiogroup (l.236–245) with the info line (l.242);
    - "Warianty pierwszej opcji" (l.246–248).
  acceptance:
    - The intro "Domyślnie termin wygląda jak grupa. Możesz wybrać inną scenę tylko dla tego spotkania."
    - The first option shows the three variants with their subtitles: "Jak w grupie ({name})", "Jak w grupie (Domyślna scena: {name})" and "Jak w grupie (brak sceny)".
    - The line "Ten termin ma inną scenę niż grupa." appears while the value is not null.
- mockup: analysis/design-context/mockups/sceny-grupy.html
  element: component:scene-gallery
  locator: the category-grouped cards (`pp.innerHTML=CATS.map…` l.574; `.cards` l.161)
  acceptance: the categories appear in the enum order with the Polish labels (Podstawowe … Wyjazdy i plener), and tiles are 4:5.

**Estimated Steps:** 7

- [x] 8.0 Complete the scene picker and the form wiring
  - [x] 8.1 Write 7 focused tests in `ScenePicker.test.tsx`, then update the form tests
    - The group's first option, with and without a default.
    - Selecting writes the id.
    - The arrows move and select, with a roving tabindex.
    - The term's "Jak w grupie" option comes first and is checked for null; going back to null works; the info line shows.
    - The unpublished current tile: checked, then `aria-disabled` after another choice.
    - The loading skeleton, and the error "Nie udało się wczytać scen." with "Spróbuj ponownie".
    - The `AppPage` group edit PATCH body carries `scene_template_id`.
    - The `TermEditForm` PATCH carries it only when it changed.
  - [x] 8.2 `ScenePicker.tsx`
    - A `variant: "group" | "term"`, based on the `LayoutTab.tsx` pattern and `rovingIndex.nextIndex`.
    - It uses `useSceneTemplates` and `SceneAvatar`.
    - The unpublished current tile comes from the row's resolved `scene`.
  - [x] 8.3 `GroupFormFields`
    - Replace `LAYOUT_OPTIONS` and the select with the group picker, shown only when editing.
    - `AppDataContext`: replace `layoutMode` with `sceneTemplateId`, seeded from `group.scene_template_id`; `saveEditGroup` always sends it.
  - [x] 8.4 Term pickers
    - `TermEditForm` adds the picker and sends `scene_template_id` only when it changed.
    - `AddTermView` (through `AppDataContext` + `termDraft.ts`) and `FirstTermStepperOrganizer` always send it (`null` = inherit).
    - The first-option label comes from the group's raw and resolved scene in `myGroups`.
  - [x] 8.5 `api/groups.ts` and `api/terms.ts`: add `scene_template_id` to `UpdateGroupRequest`, `CreateTermRequest` and `UpdateTermRequest`.
  - [x] 8.6 Accessibility check
    - Every option is `role="radio"` with `aria-checked`. Arrows move and select; Space and Enter select.
    - The heading is a visible `<h3>`.
  - [x] 8.7 Ensure the picker and form tests pass
    - Run only the files listed.
    - Run `npm run typecheck`.

**Acceptance Criteria:**
- The 7 tests pass, and the updated form tests pass.
- Every `Visual References` acceptance criterion above holds.

---

### Task Group 9: Frontend Search Tiles – 4:5 grid for meetings mode
**Dependencies:** 5, 6
**Files to Modify:**
- **Search feature:** `src/frontend/src/api/search.ts`, `src/frontend/src/features/search/TermSearchTile.tsx`, `EventSearchTile.tsx`, `GroupSearchTile.tsx`, `OrganizationSearchTile.tsx` (all new), `SearchView.tsx`, `SearchResultCard.tsx`
- **Deleted:** `src/frontend/src/features/search/MeetingResultTile.tsx`
- **Styles:** `src/frontend/src/app/globals.css`
- **Tests:** `src/frontend/src/test/searchTiles.test.tsx` (new), `SearchView.test.tsx`, `useSearch.test.tsx`, `searchViewState.test.ts`

**Visual References:**
- mockup: analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html
  element: screen:search-grid
  locator: `<div class="grid">` (l.247–270)
  acceptance:
    - One `<ul>` grid: 2 columns, 3 from 720 px, 4 from 1100 px, gap 12 px.
    - Each tile is one `Link` with `aspect-ratio: 4/5`, a `title`, and an sr-only full date (plus the group or organizer name).
    - The products mode is unchanged.
- mockup: analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html
  element: component:term-tile
  locator: the `.tile.scene-a`, `.sys` and `.brand` term tiles (l.248–251, 258–265)
  acceptance:
    - A full-tile `SceneAvatar` under a gradient from transparent at 35 % to `rgba(10,20,15,.88)`.
    - A white date chip at the top left ("SOB 30 LIS") and an orange "+N pkt" at the top right when `attendance_points > 0`.
    - The label "Spotkanie", a 2-line title, "godzina · miejsce" on 1 line, and "W Twoich grupach" when `in_my_groups`.
- mockup: analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html
  element: component:event-tile
  locator: `.tile.ev` (l.252–253)
  acceptance:
    - A 4:3 `banner_thumb_url` top (centred cover), or a brand fill with a calendar icon; the date chip on top.
    - A white strip with the label "Wydarzenie" in the primary colour, a 2-line title and "godzina · miejsce".
    - The organizer only in the sr-only line and the `title`.
- mockup: analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html
  element: component:group-tile
  locator: `.tile.scene-b` and the `.brand` group tile (l.254–255, 266–267)
  acceptance: a full-tile scene avatar with the gradient; the label "Grupa", the title and the organizer; "Najbliżej: {dd} {D MMM}, {HH:mm}" when `next_starts_at` is set; "W Twoich grupach".
- mockup: analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html
  element: component:organization-tile
  locator: `.tile.org` (l.256–257, 268–269)
  acceptance:
    - A white tile: the top 42 % is the cover or a `primary-soft → accent` gradient, and a 60 px logo or initials overlaps its lower edge.
    - The label "Organizacja" in the primary colour, then the name.
    - Locality and counts lines intentionally omitted (user-approved deviation M1).

**Estimated Steps:** 6

- [x] 9.0 Complete the search tiles
  - [x] 9.1 Write 6 focused tests in `searchTiles.test.tsx`, then update `SearchView.test.tsx`
    - The term tile with an avatar, with a system avatar, and with the brand initial; the "+N pkt" chip.
    - The event tile with and without a banner.
    - The group tile with "Najbliżej" and "W Twoich grupach".
    - The organization tile with a cover and logo, and the gradient and initials fallback.
    - Each tile is exactly one link and has the sr-only date line.
    - `SearchView` meetings mode renders one grid `<ul>`.
  - [x] 9.2 `api/search.ts`: add `scene_avatar` (term, group), `banner_thumb_url` (event) and `logo_thumb_url`/`cover_thumb_url` (organization), with typed fixtures.
  - [x] 9.3 Build the four tiles with Tailwind tokens
    - The date chip via `utils/dayjs.ts`.
    - Contrast ≥ 4.5:1 on the gradient.
  - [x] 9.4 `SearchView` and `SearchResultCard`
    - The meetings mode renders the grid.
    - Remove `MeetingResultTile.tsx` and the group and organization `DirectoryRow` branches. Delete `DirectoryRow` if nothing else uses it.
  - [x] 9.5 `globals.css`: the `@media (prefers-reduced-transparency: reduce)` solid dark band for the gradient. This is the only custom CSS.
  - [x] 9.6 Ensure the search tile tests pass
    - Run only the 4 test files.
    - Run `npm run typecheck`.

**Acceptance Criteria:**
- The 6 tests pass.
- Every `Visual References` acceptance criterion above holds.

---

### Task Group 10: Frontend Admin Settings UI – default scene select and meeting avatar
**Dependencies:** 3, 6
**Files to Modify:**
- `src/frontend/src/features/admin/SettingsPage.tsx`
- `src/frontend/src/api/settings.ts`, `src/frontend/src/hooks/useAppSettings.ts`
- `src/frontend/src/test/SettingsPage.test.tsx`

**Visual References:**
- mockup: analysis/design-context/mockups/admin-ustawienia-domy-lna-scena-i-awatar.html
  element: screen:admin-settings-scenes
  locator: the "Domyślna scena" box (l.229–231) and the "Domyślny awatar spotkania" box (l.232+), below "Wyróżnione rzeczy" (l.228)
  acceptance:
    - **"Domyślna scena":** a labelled select with "Brak" plus the published templates. The help line "Pokazuje się w grupach i terminach, które nie mają własnej sceny. Tylko opublikowane szablony." and the note about "Brak". Saved by the existing "Zapisz" together with `max_featured_items`.
    - **"Domyślny awatar spotkania":** the help line "Kafel terminu lub grupy bez sceny (i bez domyślnej sceny z obrazem). Format 4:5, JPG/PNG/WebP do 15 MB." and a 4:5 preview (the uploaded image, or the brand fill with "A").
    - "Wgraj nowy" checks the type and the 15 MB size, else the inline error "Plik musi być obrazem JPG, PNG lub WebP do 15 MB.".
    - "Usuń (wróć do koloru marki)" deletes at once, without a dialog.

**Estimated Steps:** 5

- [x] 10.0 Complete the admin settings UI
  - [x] 10.1 Write 5 focused tests in `SettingsPage.test.tsx`
    - The select lists "Brak" plus the published templates and saves `default_scene_template_id`.
    - An avatar upload keeps the unsaved draft.
    - The PUT body has no `meeting_avatar` and carries the latest `updated_at`.
    - A client-side type or size rejection shows the inline error.
    - Delete calls the API at once.
  - [x] 10.2 `api/settings.ts`
    - Add the new response fields.
    - Add `AppSettingsUpdateRequest = {max_featured_items, default_scene_template_id, updated_at}`.
    - Add `uploadMeetingAvatar` and `deleteMeetingAvatar`.
  - [x] 10.3 `useAppSettings`
    - `update` takes `AppSettingsUpdateRequest`.
    - Add the upload and delete mutations, which await the invalidation of the settings and meeting-avatar prefixes.
  - [x] 10.4 `SettingsPage`
    - Drop the `key={data.updated_at}` remount.
    - The editor seeds once, tracks whether it is dirty, re-seeds only when not dirty, and submits the latest `updated_at`.
    - Add the two Chakra boxes per the mockup.
  - [x] 10.5 Ensure the settings UI tests pass
    - Run only `SettingsPage.test.tsx`.
    - Run `npm run typecheck`.

**Acceptance Criteria:**
- The 5 tests pass.
- Every `Visual References` acceptance criterion above holds.

---

### Task Group 11: Frontend Plugin Host – `saveState`, scene upload rules, navigation guard, base path, mobile plugin menu
**Dependencies:** None
**Files to Modify:**
- **Plugin host:** `src/frontend/src/plugins/host/PluginMessageHandler.ts`, `src/frontend/src/plugins/host/PluginHost.tsx`, `src/frontend/src/plugins/slots/PluginFrame.tsx`, `src/frontend/src/features/admin/PluginPageRoute.tsx`
- **SDK:** `src/frontend/src/plugin-sdk/this-plugin.ts`, `src/frontend/src/plugin-sdk/types.ts`, `plugins/sdk.ts`
- **Layout:** `src/frontend/src/components/layout/PluginMenuItems.tsx` (new), `src/frontend/src/components/layout/Sidebar.tsx`, `src/frontend/src/components/layout/MobileDrawer.tsx`
- **Tests:** `src/frontend/src/test/plugins.test.tsx`, `plugin-sdk.test.ts`, `Sidebar.test.tsx`, `MobileDrawer.test.tsx` (new, if it does not exist)

**Visual References:**
- mockup: analysis/design-context/mockups/admin-plugin-sceny-lista-menu-mobilne.html
  element: screen:admin-plugin-scenes-list
  locator: the phone frame with the mobile drawer (`.drawer` CSS l.237–240, markup l.252–253: the "Pluginy" group with "🎭 Sceny")
  acceptance:
    - The mobile drawer shows a "Pluginy" section with the `menu.main` plugin items (the lucide `Drama` icon via `resolveIcon`) under the same condition as the Plugins entry (`hasPluginManagement || isAdmin`).
    - A click closes the drawer.

**Estimated Steps:** 7

- [x] 11.0 Complete the plugin host changes
  - [x] 11.1 Write 7 focused tests
    - **`plugins.test.tsx`:**
      - the scene upload rules accept POST of JPEG/PNG/WebP ≤ 15 MB to `/api/admin/scene-templates/<uuid>/(background|avatar)` and reject other paths, types and sizes;
      - `saveState` "saving" blocks navigation away from the plugin page in `PluginPageRoute` (the dialog appears), and also a document leave with `pathname: null`;
      - `saveState` "idle" allows navigation, and an invalid value is ignored;
      - `PluginFrame` keeps a manifest base path (`https://host/plugins/scenes/` + `/templates/x`).
    - **`plugin-sdk.test.ts`:** `thisPlugin.saveState` posts the message.
    - **`MobileDrawer`:** the plugin items render for an admin and close the drawer.
  - [x] 11.2 `PluginMessageHandler`
    - `onSaveState` option.
    - A fire-and-forget `saveState` branch that ignores values outside `idle|saving|error`.
    - The two `UPLOAD_IMAGE_RULES` (15 MB, POST).
  - [x] 11.3 `PluginHost`
    - The single existing `createMessageHandler(iframeRegistry, { onSaveState })` keeps a per-plugin map.
    - The context exposes `saveStateOf` and `resetSaveState`.
    - No second listener.
  - [x] 11.4 `PluginPageRoute`
    - `useNavigationGuard` from the `routing/navigation` facade with the R12.3 predicate, plus `UnsavedChangesDialog`.
    - `resetSaveState` on unmount.
    - `PluginFrame` resolves `path` against the manifest URL with a trailing `/`.
  - [x] 11.5 SDK
    - `saveState` in `plugins/sdk.ts` (types) and in `plugin-sdk/this-plugin.ts` + `types.ts` (runtime).
    - The `uploadImage` doc becomes "15 MB for scene uploads; 5 MB for the event banner".
    - `npm run build:sdk` succeeds.
  - [x] 11.6 Extract `PluginMenuItems` from `Sidebar.tsx` into `components/layout/PluginMenuItems.tsx`, and render it in `MobileDrawer.tsx` in a "Pluginy" section.
  - [x] 11.7 Ensure the plugin host tests pass
    - Run only the 4 test files.
    - Run `npm run typecheck`.

**Acceptance Criteria:**
- The 7 tests pass.
- `pluginFetch`/`uploadImage` are still handled exactly once (one global listener).
- Every `Visual References` acceptance criterion above holds.

---

### Task Group 12: Scenes Plugin App – `plugins/scenes` list, drag editor, autosave, undo
**Dependencies:** 2, 6, 11
**Files to Modify:**
- **Project files:** `plugins/scenes/package.json`, `plugins/scenes/package-lock.json`, `plugins/scenes/tsconfig.json`, `plugins/scenes/vite.config.ts`, `plugins/scenes/index.html`, `plugins/scenes/manifest.json`
- **App shell:** `plugins/scenes/src/main.tsx`, `plugins/scenes/src/domain.ts`, `plugins/scenes/src/styles.css`, `plugins/scenes/src/test/setup.ts`
- **Pages:** `plugins/scenes/src/pages/TemplateListPage.tsx`, `plugins/scenes/src/pages/TemplateEditPage.tsx`
- **Components and hooks:** `plugins/scenes/src/components/SceneEditor.tsx`, `plugins/scenes/src/components/Stage.tsx`, `plugins/scenes/src/components/AvatarSection.tsx`, `plugins/scenes/src/hooks/useSceneAutosave.ts`
- **Tests:** `plugins/scenes/src/test/SceneEditor.test.tsx`, `plugins/scenes/src/test/useSceneAutosave.test.ts`

**Visual References:**
- mockup: analysis/design-context/mockups/admin-plugin-sceny-lista-menu-mobilne.html
  element: screen:admin-plugin-scenes-list
  locator: the desktop admin frame (l.244–251: the "Sceny" header, "＋ Nowy szablon", the category sections)
  acceptance:
    - The title "Sceny" and "＋ Nowy szablon", which POSTs `defaultLayout()` as "Nowy szablon"/BASIC and opens the editor.
    - The hint "Kliknij szablon, żeby go edytować. Domyślną scenę wybiera się w Settings.".
    - Category sections with 4:5 thumbnails, the name, `seatCountLabel`, the badge "Opublikowany" or "Szkic", and the marker "Domyślna" when `is_default`.
    - No usage counts.
- mockup: analysis/design-context/mockups/sceny-grupy.html
  element: screen:scene-editor
  locator:
    - the step panels "1 Układ miejsc" (l.160), "2 Obraz" (l.164), "3 Dopasowanie" (l.173) and "4 Miejsca ręcznie" (l.182);
    - the drag code (l.645–669).
  acceptance:
    - The fields "Liczba osób" (1–100) and "Reszta", and the slider "Rozmiar awatarów" (2.0–8.0).
    - The slider "Miejsca ↔ reszta" with `total` constant and a lower bound of one seat.
    - The `aria-live` summary "{S} miejsc na scenie + reszta {rest} = {total} osób".
    - The fit sliders "Powiększenie"/"Poziomo"/"Pionowo" and dragging the background.
    - The overlap warning "Nachodzą na siebie: 3 i 7".
    - The edit/preview toggle with "Zapisanych w podglądzie".
    - Pointer drag with `setPointerCapture` and `touch-action: none`.
    - Keyboard handles (★, numbered seats, "+"): arrows move 1, or 5 with Shift; Delete removes a seat but never the organizer, the rest point or the last seat.
    - "Cofnij" / Ctrl+Z for 20 steps.
- mockup: analysis/design-context/mockups/sceny-grupy.html
  element: component:scene-view
  locator: the stage (l.123–124, renderStage)
  acceptance: the lightweight `Stage.tsx` built from `sceneLayout.ts` shows the background with fit, the handles in seat order, and a light outline when `dark`. It does not import `SceneView`.
- mockup: analysis/design-context/mockups/sceny-grupy.html
  element: component:scene-gallery
  locator: the category cards (l.574, `.cards` l.161)
  acceptance: the list page groups templates by the category enum order with the Polish labels and 4:5 thumbnails.

**Estimated Steps:** 9

- [x] 12.0 Complete the scenes plugin
  - [x] 12.1 Write 8 focused tests (Vitest + jsdom, `fireEvent`, `window.PluginSDK` stubbed in `setup.ts`)
    - **`SceneEditor.test.tsx`:**
      - the fields and the "Miejsca ↔ reszta" slider stay in sync;
      - Delete removes the selected seat, but with one seat left Delete does nothing and the slider stops at one seat;
      - the arrows move a handle (Shift = 5);
      - the organizer and the rest point cannot be deleted;
      - undo restores the previous layout;
      - the avatar section: the default comes from the background, "Wgraj inny awatar" uploads, and "Użyj tła sceny" sends DELETE.
    - **`useSceneAutosave.test.ts`** (fake timers, mocked `hostApp.fetch`):
      - one save per drag end, a 600 ms debounce, and the latest PUT wins;
      - "Ponów" after an error; a 409 shows the server message with "Odśwież";
      - `saveState` is sent on every status change.
  - [x] 12.2 Project setup copied from `plugins/events`
    - `"name": "scenes-plugin"`; the scripts `dev`, `build` and `test`.
    - The devDependencies pinned to `src/frontend`'s versions (vitest ^3.2.4, @testing-library/react ^16.3.2, @testing-library/jest-dom ^6.9.1, jsdom). No user-event.
    - `vite.config.ts`: port 3005 with `strictPort`; `base` "/plugins/scenes/" in a build and "/" in dev; `server.fs.allow` the repo root; proxy `/assets` → `http://localhost:5173`; Vitest jsdom + the setup file.
    - `npm install` creates the lock file.
  - [x] 12.3 `index.html` and `manifest.json`
    - `index.html` has the literal `<script src="/assets/plugin-sdk.js">` (classic) and `<link rel="stylesheet" href="/assets/plugin-ui.css">`. No `.env.*` files.
    - `manifest.json`: "Sceny", `url` `http://localhost:3005`, `menu.main`, icon "drama", path "/", priority 50.
  - [x] 12.4 `main.tsx` and `domain.ts`
    - `main.tsx`: `BrowserRouter` with `basename` from `import.meta.env.BASE_URL`, and the routes `/` and `/templates/:id`.
    - `domain.ts`: typed wrappers over `sdk.hostApp.fetch`/`uploadImage` with status checks. Errors carry the server's top-level `message`.
  - [x] 12.5 `TemplateListPage` per the mockup, importing `sceneLayout.ts` by relative path.
  - [x] 12.6 `Stage.tsx` and `SceneEditor.tsx`
    - Pointer drag with clamping, keyboard handles, the add and remove controls, the sliders, the overlap warning, the preview toggle with sample families, and undo (20 steps).
  - [x] 12.7 `TemplateEditPage`
    - The metadata fields. The "Opublikowany" switch is disabled when `is_default`, with the hint "To domyślna scena. Najpierw wybierz inną w ustawieniach.".
    - "Ciemne tło" and "Wgraj tło".
    - `AvatarSection` with its previews.
  - [x] 12.8 `useSceneAutosave.ts`
    - The R13.8 timings.
    - A serialized queue in which the latest PUT wins and uploads and the DELETE share the queue.
    - The `updated_at` token is chained from each response.
    - The status line in `aria-live`, and `sdk.thisPlugin.saveState` on every status change.
  - [x] 12.9 Ensure the plugin tests pass and the plugin builds
    - Run `npm test` and `npm run build` in `plugins/scenes`.
    - `dist/index.html` references `/plugins/scenes/assets/…`.

**Acceptance Criteria:**
- The 8 tests pass, and the build succeeds with the `/plugins/scenes/` base.
- Every `Visual References` acceptance criterion above holds.
- The plugin bundle has no Tailwind or Chakra dependency.

---

### Task Group 13: Hosting and Documentation Layer – nginx image, compose, docs, CHANGELOG, runbook
**Dependencies:** 12
**Files to Modify:**
- **Hosting:** `src/frontend/nginx.Dockerfile` (new), `src/frontend/nginx.conf`, `docker-compose.yml`, `package.json` (root)
- **Docs:** `plugins/CLAUDE.md`, `CHANGELOG.md`, `.maister/docs/project/architecture.md`, `.maister/docs/INDEX.md`

**Estimated Steps:** 6

**Secrets rule:** never print secret values. No `env`, `printenv`, `docker compose exec <svc> env`, `docker inspect` (Env section) or unfiltered `cat .env`. Test configuration by presence only, for example `sh -c '[ -n "$VAR" ] && echo set || echo missing'`. Never write secret values into files, reports or the work log.

- [x] 13.0 Complete hosting and documentation
  - [x] 13.1 Write 2 checks: a container build check and a config check
    - Check 1: `docker build -f src/frontend/nginx.Dockerfile .` succeeds.
    - Check 2: `docker compose config --quiet` passes. Pipe it to `--quiet` only: the full `docker compose config` output prints resolved env values, so it must not be shown.
    - If Docker is unavailable, record that in the work log and leave the checks for the verification phase.
  - [x] 13.2 `nginx.Dockerfile` and `nginx.conf`
    - **Stage 1:** `node:22-alpine`. `npm ci` in `plugins/scenes`, copy the plugin sources and `src/frontend/src/features/scenes/sceneLayout.ts` to the same relative paths, then `npm run build`.
    - **Stage 2:** `nginx:1.27-alpine`, with the conf in place and `dist` copied to `/usr/share/nginx/plugins/scenes`.
    - `nginx.conf`: `location /plugins/scenes/ { root /usr/share/nginx; try_files $uri /plugins/scenes/index.html; }` and `location = /plugins/scenes/index.html { root /usr/share/nginx; add_header Cache-Control "no-cache"; }`, both before `location /`.
  - [x] 13.3 Compose and root `package.json`
    - `docker-compose.yml`: the `nginx` service switches from `image:` + the conf bind-mount to `build: {context: ., dockerfile: src/frontend/nginx.Dockerfile}`.
    - Root `package.json`: add `npm --prefix plugins/scenes install` to `install:all`.
  - [x] 13.4 `plugins/CLAUDE.md`
    - Document the `saveState` message, the upload limits, the base path and the literal same-origin SDK/CSS pattern with the dev `/assets` proxy, why `.env.*` files cannot carry it, and the Vitest setup.
    - Fix the stale lines 403 and 421.
    - Add the Polish `CHANGELOG.md` `## Unreleased` bullets (R14.4).
  - [x] 13.5 `architecture.md` and `INDEX.md`
    - `architecture.md`: the feature section (BC boundaries, the resolution rule, plugin hosting, the same-origin sandbox risk) and the 0115–0118 runbook (R14.5 steps 1–6).
    - Update `INDEX.md` to match.
    - Note for the orchestrator to propose the `useMeetingAvatar` `staleTime` exception through `/maister:standards-update` (R14.6). Do not edit the standards file without approval.
  - [x] 13.6 Ensure the hosting checks pass
    - Run the 2 checks from 13.1.
    - Proofread the runbook against R14.5.

**Acceptance Criteria:**
- The nginx image builds.
- Compose validates without printing any value.
- The docs cover every R14 item.
- No secret value appears in any output or file.

---

### Task Group 14: Test Review and Gap Analysis
**Dependencies:** 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13
**Files to Modify:** `src/backend/tests/test_scene*.py`, `src/backend/tests/test_group_scenes.py`, `src/backend/tests/test_term_scenes.py`, `src/backend/tests/test_search_scenes.py`, `src/frontend/src/test/*Scene*.test.tsx`, `src/frontend/src/test/searchTiles.test.tsx`, `plugins/scenes/src/test/*.test.ts*`

**Estimated Steps:** 4

- [x] 14.0 Review the tests and fill the critical gaps
  - [x] 14.1 Review the tests from Groups 1–13 (about 82 new or updated).
  - [x] 14.2 Analyse the gaps for this feature only. Likely candidates:
    - the template PUT and the settings PUT running concurrently (lock order);
    - `effective_template_id` parity between the organization page and the search group tile;
    - an end-to-end term page render from a `PublicTermResponse` fixture with a scene;
    - the `GroupTermsHero` avatar.
  - [x] 14.3 Write at most 10 additional strategic tests.
  - [x] 14.4 Run the feature-specific tests only
    - Every backend and frontend file named in Groups 1–13, plus `plugins/scenes` `npm test`.
    - Compare mypy, ruff, tsc and eslint with the Group 1 baseline. They must be no worse.

**Acceptance Criteria:**
- All the feature tests pass.
- No more than 10 additional tests are added.
- The lint and type counts are no worse than the baseline.

## Execution Order

1. Group 1: Database layer and backend `layout_mode` removal (8 steps).
2. Group 2: Scenes API layer (9 steps, depends on 1).
3. Group 3: Settings layer (6 steps, depends on 2).
4. Group 4: Groups and terms layer (8 steps, depends on 2).
5. Group 5: Pages and search layer (7 steps, depends on 2, 4).
6. Group 6: Frontend scene foundations (7 steps, depends on 2).
7. Group 7: Frontend term page and group card (7 steps, depends on 4, 5, 6).
8. Group 8: Frontend scene picker and forms (7 steps, depends on 6, 7).
9. Group 9: Frontend search tiles (6 steps, depends on 5, 6).
10. Group 10: Frontend admin settings UI (5 steps, depends on 3, 6).
11. Group 11: Frontend plugin host (7 steps, no dependencies).
12. Group 12: Scenes plugin app (9 steps, depends on 2, 6, 11).
13. Group 13: Hosting and documentation (6 steps, depends on 12).
14. Group 14: Test review and gap analysis (4 steps, depends on all).

## Standards Compliance

Follow the standards from `.maister/docs/standards/`:
- **`global/`** applies everywhere: error handling, validation, minimal implementation, conventions, commenting, coding style.
- **`backend/`:**
  - `models.md`: `BaseEntity`, string enums, plain FK ids, ACLs.
  - `migrations.md`: split schema revisions, named constraints, `lock_timeout`, outbox staging, round-trip tests, the runbook.
  - `security.md`: matrix rows, `require_any`.
  - `queries.md`: LEFT JOINs, `count_queries`.
  - `time.md`: naive-UTC `updated_at` compare.
- **`frontend/`:**
  - `components.md`: features and routing facade, SSR safety.
  - `accessibility.md`: radiogroup, handles, `aria-live`, guard dialog.
  - `data-fetching.md`: hooks over `api/`, awaited invalidation, the `useMeetingAvatar` exception.
  - `css.md` and `responsive.md`: tokens, mobile-first grid.
- **`testing/`:**
  - `backend-testing.md`: real PostgreSQL, exact key sets, 2–8 tests.
  - `frontend-testing.md`: explicit Vitest imports, typed fixtures, `renderWithRoute`.

## Notes

- **Test-driven:** each group starts with 2–8 tests.
- **Run incrementally:** run only the new and updated tests after each group.
- **Mark progress:** check off the steps as they are completed.
- **Reuse first:** reuse `app/settings`, `set_event_banner`, `LayoutTab`/`rovingIndex`, `plugins/events` and `useNavigationGuard` before writing new code.
- **No commits:** leave all work uncommitted (user preference).
- **Secrets:** never print secret values. Group 13 repeats the rule.
