# Implementation Plan: Group scenes phase 2 (organizer scene customization)

## TL;DR
- 14 task groups, 89 steps: 7 backend groups (migrations → media + scenes rule → read paths, search → organizer API → PATCH rules), 5 frontend/plugin groups, then test review and documentation.
- The backend chain is 1 → {2, 3} → {4, 5} → 6 → 7. The frontend side starts without backend groups, because the spec fixes the API contract and the tests mock it: {8, 9} → {10, 12} → 11.
- Every group writes 2–8 focused tests first and runs only those. Group 13 runs the broader affected suites against the pre-existing failure baseline, and group 14 writes the docs and the 0119–0120 runbook.
- Every spec audit resolution (C1, H1–H3, M1–M6, L1–L9) is assigned to a step.

## Key Decisions
- **Split the read paths into groups 4 (groups API, public view, organization page) and 5 (search).** Search touches only `app/search`, so it does not wait for the groups ACL work.
- **The organizer API (6) depends on the read-path group (4).** Both edit `groups/infrastructure/scenes_acl.py`. 6 also needs the media helpers from 2.
- **The PATCH template/„Jak w grupie” rules are their own group (7) after the API.** They reuse `groups/infrastructure/media_acl.py` (`lock_owner`, `delete_scene_media`) from 6 and share `application/terms.py` with 4.
- **`MediaKind` gains the scene kinds in group 1** (`media/models.py`), so the ORM and the `ck_media_scene_target` CHECK change together. All behaviour changes in `app/media` are in group 2.
- **Frontend groups do not depend on backend groups.** The contract is fixed in spec R5/R10, and the Vitest tests mock `api/*`. End-to-end behaviour is checked in group 13 and in the workflow's verification phase.
- **Docs are a separate concern group (14)**, not mixed into test review. Neither group plans commits (the user commits manually).
- **More tests than the default 16–34 range.** 12 implementation groups × 2–8 tests give about 80 planned tests plus up to 10 gap tests. The spec's testing section requires this coverage (privacy, budgets, audit regressions).

## Open Questions / Risks
- **Shared files.** `groups/infrastructure/scenes_acl.py` (4, 6), `groups/application/terms.py` (4, 7) and `features/scenes/ScenePicker.tsx` (8, 11) are declared in both groups and serialized through dependencies.
- **Statement budgets** (search ≤ 7 per mode, `LAYOUT_BUDGETS`, `test_term_scenes.py` `count_queries`) must stay unchanged. Groups 4 and 5 pin them with customized rows present.
- **Docker is needed** for the backend testcontainers suites in groups 1–7 and 13.
- **The SDK bundle** `src/frontend/public/assets/plugin-sdk.js` must be rebuilt in group 9 (`npm run build:sdk`). Otherwise the plugin never sees `target`/`id`.
- **No `TaskCreate` tool was available** to the planner. Group-level tracking relies on the markdown checkboxes and the HTML companion's progress markers.

## Overview
Total Steps: 89 (plus 14 parent steps N.0)
Task Groups: 14 (12 implementation, 1 test review, 1 documentation)
Expected Tests: about 80 new focused tests (2–8 per group) + up to 10 gap tests. Existing tests are updated, never loosened (spec "Existing tests to update").

Commands:
- Backend, from `src/backend`: `uv run --no-sync python -m pytest <files>`, `uv run --no-sync python -m mypy app`, `uv run --no-sync python -m ruff check <files>`.
- Frontend, from `src/frontend`: `npx vitest run <files>`, `npm run typecheck`, `npm run build:sdk`.
- Plugin, from `plugins/scenes`: `npx vitest run <files>`, `npx tsc -b`.

Known pre-existing failures are not regressions: about 32 vitest, 2 stale backend tests, mypy baseline 15, ruff 64, and 2 failures in `extension-points.test.tsx`.

## Implementation Steps

### Task Group 1: Database Layer (migrations 0119, 0120 and models)
**Dependencies:** None
**Files to Modify:** src/backend/alembic/versions/0119_custom_scene_columns.py, src/backend/alembic/versions/0120_scene_media.py, src/backend/app/groups/models.py, src/backend/app/media/models.py, src/backend/tests/test_custom_scene_migrations.py, src/backend/tests/test_media_migration.py
**Estimated Steps:** 7

- [x] 1.0 Complete database layer
  - [x] 1.1 Write 6 focused tests in `tests/test_custom_scene_migrations.py`, reusing `_alembic`, `_read_schema` and `_staged_key_sets` from `tests/test_scene_migrations.py`:
    - 0119 round trip (downgrade 0118 → upgrade head) with the four columns on `groups` and `terms`, and the dim CHECK rejecting 61 and -1;
    - 0120 round trip with seeded scene rows: the downgrade stages both renditions as `storage.objects_delete` rows (≤ 1000 keys each) and deletes the rows;
    - `ck_media_scene_target` rejects a scene kind without a target, a scene kind with both targets, and a profile kind with a target;
    - the `NULLS NOT DISTINCT` pending key still rejects a second PENDING profile AVATAR of one party;
    - in `tests/test_media_migration.py`, move the unique-key assertions to the 5-column `uq_media_owner_party_id_kind_scene_target_content_sha256` and the target-aware `uq_media_one_pending_per_slot`. Keep `test_cronColumns_matchProductPhotos` unchanged;
    - each test restores head in `finally` (`alembic upgrade head` + `engine.dispose()`).
  - [x] 1.2 Verify that `0118` is the head (`uv run --no-sync python -m alembic heads`). Write `0119_custom_scene_columns.py` (R1):
    - `custom_layout` JSONB, `custom_background_fit` JSONB, `custom_background_dim` SmallInteger and `scene_updated_at` naive DateTime on both tables;
    - `ck_groups_custom_background_dim_range` / `ck_terms_custom_background_dim_range` (`IS NULL OR BETWEEN 0 AND 60`);
    - `SET LOCAL lock_timeout = '5s'`;
    - a lossy, unguarded downgrade that drops the CHECKs, then the columns.
  - [x] 1.3 Map the four columns on `Group` and `Term` in `groups/models.py` (nullable, no `relationship()`). Do not include them in `version_id_col` logic.
  - [x] 1.4 Write the `0120_scene_media.py` upgrade (R2.1–R2.5):
    - `kind` VARCHAR(10) → VARCHAR(20);
    - `scene_group_id` / `scene_term_id` with FKs `fk_media_scene_group_id_groups` / `fk_media_scene_term_id_terms` (RESTRICT);
    - partial indexes `ix_media_scene_group_id` / `ix_media_scene_term_id`;
    - `ck_media_scene_target` (`num_nonnulls`);
    - the rebuilt `NULLS NOT DISTINCT` unique key and pending index (migration-only);
    - `lock_timeout`, and the docstring „Schema only; lossy downgrade; stop the VPS B cron before downgrading”.
  - [x] 1.5 Write the 0120 downgrade (R2.6) in this order:
    1. stage outbox deletes for every scene-target row (both renditions, chunks of ≤ 1000 keys, `{"keys": [...]}` as `_stage_photo_files_delete`);
    2. delete those rows;
    3. recreate the old unique keys and drop the CHECK;
    4. drop the indexes, FKs and columns;
    5. narrow `kind` back to VARCHAR(10).
  - [x] 1.6 Update `media/models.py`:
    - `MediaKind` gains `SCENE_BACKGROUND` and `SCENE_AVATAR`;
    - `_enum_column(MediaKind, 20)`;
    - mapped `scene_group_id` / `scene_term_id` as plain FK-id columns;
    - `__table_args__` mirrors the 5-column unique key and the CHECK.
  - [x] 1.7 Ensure the database layer tests pass. Run only `tests/test_custom_scene_migrations.py` and `tests/test_media_migration.py`.

**Acceptance Criteria:**
- The 6 tests pass. 0119 and 0120 round-trip, and the 0120 downgrade stages every scene file for deletion.
- `alembic heads` shows a single head, 0120.
- `test_cronColumns_matchProductPhotos` is green and unchanged.

---

### Task Group 2: Media Layer (scene targets, uploads, helpers, moderation labels)
**Dependencies:** 1
**Files to Modify:** src/backend/app/media/service.py, src/backend/app/media/__init__.py, src/backend/app/media/schemas.py, src/backend/app/users/router.py, src/backend/app/organizations/router.py, src/backend/app/moderation/service.py, src/backend/tests/test_scene_media.py, src/backend/tests/test_media_gates.py, src/backend/tests/test_media_moderation.py
**Estimated Steps:** 8

- [x] 2.0 Complete media layer scene support
  - [x] 2.1 Write 8 focused tests in `tests/test_scene_media.py`, plus one case each in `test_media_gates.py` and `test_media_moderation.py`:
    - a group and its term each hold a SCENE_BACKGROUND without colliding. A scene upload is APPROVED with public files while `moderation_image_enabled` is on;
    - a replace retires the previous row of the same target and stages its files;
    - a takedown (`after_media_decide`) retires only rows of the same target, and `sweep_superseded_media` is partitioned per target;
    - `copy_media` and `load_owner_media` ignore the scene kinds;
    - a duplicate sha → 409 per target, and the same image on another target is accepted;
    - `upload_media` with a scene kind and no target, or a profile kind with a target → 400 „Nieobsługiwany rodzaj zdjęcia.”. The storage mock records no put (audit H3);
    - `POST /api/people/me/media?kind=SCENE_BACKGROUND` and `POST /api/organizations/{id}/media?kind=SCENE_AVATAR` → 400 before the file is read (audit H3);
    - `copy_scene_media` returns the new keys and creates fresh APPROVED public rows. `load_scene_media` returns the newest row per kind in any status in one statement, and `{}` without storage.
    - `test_media_gates.py`: `app.media` does not import `app.groups` (audit L3);
    - `test_media_moderation.py`: the photo list labels a group row „Scene: <group name>” and a term row „Scene: <group name> · term <YYYY-MM-DD>” (audit M5/L7).
  - [x] 2.2 Add the constants and the value type (R3.1, R3.2):
    - `_KIND_ORDER` entries;
    - the `_DUPLICATE_MESSAGES` entries „To zdjęcie jest już dodane jako tło sceny.” and „To zdjęcie jest już dodane jako awatar sceny.”;
    - `PROFILE_MEDIA_KINDS = {LOGO, AVATAR, COVER, GALLERY}`;
    - a frozen `SceneTarget` with exactly one of `group_id`/`term_id`;
    - `load_owner_media` filters `kind NOT IN` the scene kinds.

    The scene kinds stay out of `_SLOT_KINDS`.
  - [x] 2.3 Make the slot helpers target-aware (R3.3–R3.5):
    - `_slot_filter`, `_reject_duplicate`, `_prepare_slot` and `retire_older_slot_rows` take an optional `target` (equality on the target, `IS NULL` on both columns without one);
    - `after_media_decide` and `_delete_media` pass the row's target (from the row, or from the DELETE's `RETURNING`);
    - the `sweep_superseded_media` correlation adds `IS NOT DISTINCT FROM` on both target columns and covers the scene kinds.
  - [x] 2.4 Extend `upload_media` (R3.6):
    - keyword-only `target` and `on_locked`;
    - the kind/target guard is the first statement, before `db.rollback()`, processing and puts;
    - scene kinds are inserted APPROVED with public files regardless of the moderation setting;
    - `on_locked` runs after the owner lock and before `_prepare_slot`;
    - the `except` path deletes the keys returned by `on_locked` together with the upload's own keys (`logger.exception` on a failed deletion).
  - [x] 2.5 Add the helpers for the groups ACL (R3.7):
    - `lock_owner` (the public name of `_lock_owner`; keep the internal callers);
    - `delete_scene_media(db, target, kinds)`, which stages files through the outbox;
    - `copy_scene_media(db, storage, from_target, to_target, owner_party_id, uploaded_by_user_id) -> list[str]`. It follows the `copy_media` get/put pattern, cleans up its own failure, and returns `[]` without storage;
    - `load_scene_media(db, storage, target)`, one statement returning `{kind: OwnerMediaResponse}`.

    Export them and `SceneTarget`/`PROFILE_MEDIA_KINDS` from `app/media/__init__.py`.
  - [x] 2.6 Guard the profile routes (R3.9). `users/router.py::upload_my_media` and `organizations/router.py::upload_organization_media` check `kind in PROFILE_MEDIA_KINDS` before reading the file, and raise `ValueError("Nieobsługiwany rodzaj zdjęcia.")`. The OpenAPI type stays `MediaKind`.
  - [x] 2.7 Update `moderation/service.py::_media_branch` (R8.1):
    - outer-join `Group` on `Group.party_id == Media.owner_party_id`, and `Term` on `Term.id == Media.scene_term_id`;
    - build the label „Scene: <group name>” / „Scene: <group name> · term <occurs_on date>”;
    - the name is `coalesce(Organization.name, UserProfile.display_name, label, '')`.

    `decide()` and `delete_upload` stay unchanged.
  - [x] 2.8 Ensure the media layer tests pass. Run only `tests/test_scene_media.py`, `tests/test_media_gates.py` and `tests/test_media_moderation.py`.

**Acceptance Criteria:**
- The 8 new tests (plus the gate and label cases) pass.
- The existing profile and organization media behaviour is unchanged: run the existing `test_media_*`, `test_organization_founding_media.py` and `test_media_sweep.py` files as a smoke check.
- `app.media` imports neither `app.groups` nor `app.moderation.service`.

---

### Task Group 3: Scenes Module (owner rule, dim, response)
**Dependencies:** 1
**Files to Modify:** src/backend/app/scenes/domain/layout.py, src/backend/app/scenes/infrastructure/media_acl.py, src/backend/app/scenes/queries.py, src/backend/app/scenes/schemas.py, src/backend/app/scenes/service.py, src/backend/tests/test_scene_layout.py, src/backend/tests/test_scene_owner_rule.py, src/backend/tests/test_scene_templates_api.py
**Estimated Steps:** 7

- [x] 3.0 Complete the scenes owner rule
  - [x] 3.1 Write 6 focused tests in `tests/test_scene_owner_rule.py`, `test_scene_layout.py` and `test_scene_templates_api.py`:
    - `validate_dim` accepts 0 and 60, and rejects 61, -1 and non-int with „Przyciemnienie musi być od 0 do 60%.”;
    - `scene_response_from_row` from row mappings:
      - a custom layout overrides the template;
      - an own background brings its fit and `COALESCE(dim, 30)`;
      - without an own background, dim = 0 and the template fit apply;
    - the avatar chain: own avatar → own background (own fit) → template avatar → template background;
    - a template-less custom scene → `id/name/category = None`, `dark=false`; neither template nor layout → `None`;
    - `customized` is true for a custom layout or a shown own image, false otherwise;
    - template-only builders (`_scene()`/`scene_response()`): `background_dim == 0`, `customized is False`. The exact key sets in `test_scene_templates_api.py` gain `background_dim` and `customized` (audit M6).
  - [x] 3.2 Add `validate_dim(value)` and `DEFAULT_DIM = 30` in `domain/layout.py` (R4.1). Reuse `validate_layout`/`validate_fit` unchanged.
  - [x] 3.3 Create `scenes/infrastructure/media_acl.py` (R4.2), an ad-hoc Core `table("media", column(...))` reference following `settings_acl.py`:
    - `newest_approved_scene_key(kind, *, group_id=None, term_id=None)`, a correlated scalar subquery shaped like `search/infrastructure/media_acl.py::_newest_approved_key`;
    - `has_scene_media(term_id)`, a correlated EXISTS.
  - [x] 3.4 Add `owner_scene_columns(group, term, own_media_visible)` in `queries.py` (R4.3):
    - it is next to `effective_template_id`, which stays unchanged;
    - the term-owner predicate (`scene_template_id IS NOT NULL OR custom_layout IS NOT NULL OR has_scene_media`);
    - a `CASE` per column;
    - the media keys wrapped in `CASE WHEN own_media_visible`;
    - the dim is `COALESCE(dim, 30)` only with an own background key, 0 otherwise;
    - the labels `scene_custom_layout`, `scene_own_background_key`, `scene_own_background_fit`, `scene_own_background_dim` and `scene_own_avatar_key`.
  - [x] 3.5 Update `schemas.py` (R4.5):
    - `SceneResponse.id/name/category` become nullable;
    - new `background_dim: int` and `customized: bool` with no defaults;
    - `SceneTemplateAdminResponse` re-declares `id/name/category` as required.
  - [x] 3.6 Update the response builders (R4.4):
    - `scene_response_from_row` reads the template columns plus the owner columns, following the rules tested in 3.1;
    - `_scene()` / `scene_response()` in `queries.py`/`service.py` set `background_dim=0` and `customized=False` explicitly.
  - [x] 3.7 Ensure the scenes module tests pass. Run only the 3.1 tests and `tests/test_module_boundaries.py`. The import allowlist and `_SCENES_IMPORTERS` are unchanged.

**Acceptance Criteria:**
- The 6 tests pass. The boundary test is green, and `app.scenes` never imports `app.media`.
- The admin template responses keep required `id/name/category`, plus `background_dim: 0` and `customized: false`.

---

### Task Group 4: Groups Read Paths, PRIVATE Gating and Organization Page
**Dependencies:** 3
**Files to Modify:** src/backend/app/groups/infrastructure/visibility.py, src/backend/app/groups/infrastructure/scenes_acl.py, src/backend/app/groups/infrastructure/repository.py, src/backend/app/groups/router/circles.py, src/backend/app/groups/router/terms.py, src/backend/app/groups/application/terms.py, src/backend/app/groups/application/public_view.py, src/backend/app/pages/application/organization_page.py, src/backend/app/pages/infrastructure/scenes_acl.py, src/backend/tests/test_scene_privacy.py, src/backend/tests/test_term_scenes.py, src/backend/tests/test_group_scenes.py, src/backend/tests/test_public_term.py, src/backend/tests/test_organizer_page.py, src/backend/tests/test_organizer_page_queries.py
**Estimated Steps:** 6

- [x] 4.0 Complete the read paths with the owner rule and gating
  - [x] 4.1 Write 7 focused tests (`tests/test_scene_privacy.py` plus updates). Seed the customizations through SQL (`custom_*` columns and APPROVED `media` rows with a scene target) and `await db_session.commit()`. The API comes in group 6.
    - PRIVATE group, member: own background and avatar URLs in `GET /api/groups/{id}`, `GET /api/groups`, `GET /api/groups/{id}/terms`, `GET /api/terms/{id}` and the public term view;
    - PRIVATE group, non-member and anonymous: template images, the same custom layout and `customized` reflecting only the layout, on exactly the authenticated reads named in R7.3 (audit L8);
    - PUBLIC group, anonymous visitor of the public term view: own images shown;
    - an inheriting term shows the customized group; a term with only its own template owns its scene;
    - organization page: a PUBLIC group tile carries the own avatar or own background chain; `LAYOUT_BUDGETS` is unchanged with customized groups (`test_organizer_page_queries.py`);
    - `test_term_scenes.py` `count_queries` is unchanged with customized terms. `SCENE_KEYS` and the exact key sets in `test_term_scenes.py`, `test_group_scenes.py`, `test_public_term.py` and `test_organizer_page.py` gain `background_dim` and `customized` (update, never loosen).
  - [x] 4.2 Add `own_scene_media_visible_to(viewer, group)` in `visibility.py` (R7.1), reusing `_groups_visible(group, viewer, VisibilityScope.ALL)`: PUBLIC, or `group.id IN group_ids_for(viewer)`; `None` → PUBLIC only.
  - [x] 4.3 Extend `groups/infrastructure/scenes_acl.py` (R7.2):
    - `load_term_scenes` / `load_group_scenes` take a required keyword `viewer_party_id`, select `owner_scene_columns(...)` with the predicate, and stay one statement each;
    - `scene_from_row` builds the extended response;
    - expose the owner columns for the repository's group tiles.
  - [x] 4.4 Pass the viewer at every caller (R7.3):
    - `router/circles.py::_group_response` (create, create mine, create additional, PATCH, GET by id via `_caller_party_id`, `None` for a profile-less client) and `list_groups`;
    - `router/terms.py::_term_response`;
    - `application/terms.py::list_group_terms_page` / `_term_responses(with_scenes=True)`;
    - `application/public_view.py` (the gate equals `include_private_content` for PRIVATE groups, true for PUBLIC).
  - [x] 4.5 Update the organization page (R7.4). `repository.py::list_owner_public_groups`, `pages/infrastructure/scenes_acl.py` and `organization_page.py::_group_tile` use `owner_scene_columns(group, None, true)` and the own-then-template `scene_avatar` chain, with no extra statement.
  - [x] 4.6 Ensure the read path tests pass. Run only the 4.1 files.

**Acceptance Criteria:**
- The 7 tests pass. No PRIVATE own image reaches a non-member, and the layout is never gated.
- The statement counts are unchanged (`count_queries` pins, `LAYOUT_BUDGETS`).

---

### Task Group 5: Search Tiles (owner avatar chain)
**Dependencies:** 3
**Files to Modify:** src/backend/app/search/application/search.py, src/backend/app/search/infrastructure/scenes_acl.py, src/backend/tests/test_search_scenes.py, src/backend/tests/test_search_api.py
**Estimated Steps:** 4

- [x] 5.0 Complete the search owner chain
  - [x] 5.1 Write 4 focused tests in `tests/test_search_scenes.py`:
    - a term tile uses the term's own APPROVED avatar, then the group's when the term inherits;
    - a group tile uses the own background in its crop when there is no own avatar;
    - a REJECTED own image falls back to the template avatar or background;
    - with customized rows present, `test_search_scenes.py`/`test_search_api.py` stay ≤ 7 statements per mode, and the existing exact key sets are updated where they include scene fields.
  - [x] 5.2 In `search/infrastructure/scenes_acl.py`, expose thin wrappers over `queries.owner_scene_columns` for the term branch (term + group columns) and the group branch (group only), with `own_media_visible = true`.
  - [x] 5.3 In `search/application/search.py` (R7.5):
    - `_row` gains `scene_own_avatar_key`, `scene_own_background_key` and `scene_own_background_fit`;
    - `_terms_branch` / `_groups_branch` feed the columns;
    - `_scene_avatar` applies `scenes_acl.scene_avatar` twice (own, then template).

    It stays one `UNION ALL`, and the cache headers are unchanged.
  - [x] 5.4 Ensure the search tests pass. Run only `tests/test_search_scenes.py` and `tests/test_search_api.py`.

**Acceptance Criteria:**
- The 4 tests pass. Search stays ≤ 7 statements per mode (AC 23), and the tile avatar chain matches R7.6.

---

### Task Group 6: Organizer Scene API and Authorization Row 85
**Dependencies:** 2, 4
**Files to Modify:** src/backend/app/groups/router/scene.py, src/backend/app/groups/application/scene.py, src/backend/app/groups/infrastructure/media_acl.py, src/backend/app/groups/infrastructure/scenes_acl.py, src/backend/app/groups/schemas.py, src/backend/app/main.py, src/backend/app/core/authorization_matrix.py, src/backend/tests/test_organizer_scene_api.py, src/backend/tests/test_authorization_matrix.py
**Estimated Steps:** 9

- [x] 6.0 Complete the organizer scene API
  - [x] 6.1 Write 8 focused tests in `tests/test_organizer_scene_api.py` (+ `test_authorization_matrix.py`):
    - GET/PUT for a group and a term with exact `OrganizerSceneResponse` key sets. A PUT bumps `scene_updated_at` but not `updated_at`, so a following PATCH with the old form state succeeds;
    - an invalid layout, fit or dim → Polish 400 before any lock; a stale token → 409 „Ktoś inny zmienił tę scenę. Odśwież stronę.”;
    - a participant, another group's organizer and an ADMIN non-organizer → 403. An unknown id, a soft-deleted group, or a term of a soft-deleted group → 404 before 403. A profile-less principal → 404 (audit L9);
    - DELETE background / avatar / custom stage outbox rows, the background DELETE resets the fit, and the restore keeps a term's pinned template;
    - on an inheriting term:
      - DELETE avatar copies the group's scene and removes only the term's avatar copy, while the group keeps its avatar (audit M3);
      - DELETE custom is a no-op with an unchanged token;
    - a duplicate upload on an inheriting term (equal to the group's image) → 409, and the storage mock records put + delete of the copied keys (audit M2);
    - an organizer who loses the leadership between the upload's check and the lock → 403 from `on_locked` (audit L9);
    - matrix: PUT/DELETE on `/api/{groups|terms}/{id}/scene(/background|/avatar|/custom)` resolve to row 85, while GET stays on rows 26/32 and POST on 27/33. The order tests stay green.
  - [x] 6.2 Add row 85 in `authorization_matrix.py` (R9): `PUT`/`DELETE`, `^/api/(groups|terms)/[^/]+/scene(/(background|avatar|custom))?$`, `("EDIT", "mcp:edit")`. Place it next to rows 70/71, before row 26, with a comment that the organizer check lives in the service.
  - [x] 6.3 Add to `groups/schemas.py` (R5.3, R5.4):
    - `UpdateOwnerSceneRequest` (`extra="forbid"`, `layout: SceneLayout`, `background_fit: BackgroundFit | None`, `background_dim: StrictInt`, `scene_updated_at: datetime | None`);
    - `OrganizerSceneResponse`;
    - `SceneChangedException` → 409.

    The scenes schemas are re-exported through the ACL, never `..schemas` inside ACLs.
  - [x] 6.4 Create `groups/infrastructure/media_acl.py`, the only `app.groups` module importing `app.media`. It wraps `lock_owner`, `upload_media`, `delete_scene_media`, `copy_scene_media`, `load_scene_media`, `SceneTarget` and `MediaKind` scene kinds.
  - [x] 6.5 Extend `groups/infrastructure/scenes_acl.py` with the copy-on-write and organizer read helpers:
    - the group's effective template id;
    - the group's resolved layout, fit and dim;
    - the effective template as a template-only `SceneResponse`;
    - the term-owns predicate for one term.
  - [x] 6.6 In `groups/application/scene.py`, write the GET, PUT and copy-on-write:
    - check order: 404 (Polish / `EntityNotFoundException`, profile via `get_profile_by_principal`) → 403 (`is_active_group_organizer`, no ADMIN bypass) → 400 validators → locks → 409;
    - lock order: group party (`lock_owner`) → target row `FOR NO KEY UPDATE` → group row `FOR SHARE` when copying;
    - copy-on-write per R5.10: pin `effective_template_id`, copy the resolved layout, fit and dim, and the group's APPROVED images via `copy_scene_media`;
    - the PUT compares the token with `IS NOT DISTINCT FROM`, then a Core `update()` of the three columns and `scene_updated_at = datetime.utcnow()`;
    - everything runs inside `mapped_transaction_conflicts`, with no ORM attribute flush (R5.12); responses come from a fresh select / `populate_existing`.
  - [x] 6.7 In `groups/application/scene.py`, write the POST and DELETE routes:
    - POST background/avatar: `upload_media(kind, target, on_locked)`. `on_locked` locks the row, re-checks deletion and the organizer under the lock, does the copy-on-write, resets the fit for a background, bumps the token, and returns the copied keys. Without storage: the existing 409;
    - DELETE background/avatar: R5.9, including the copy-on-write first on an inheriting term;
    - DELETE custom: R5.11, a no-op on an inheriting term;
    - copied-key cleanup after any failure (R5.13): the duplicate 409, `40001`/`40P01`, a failing update or commit; `logger.exception` when the deletion fails.
  - [x] 6.8 Create `groups/router/scene.py` with the seven routes for `{groups|terms}` (multipart `file` for POST). Mount it in `app/main.py` with the other groups routers. No `model_validate(orm)` in the router.
  - [x] 6.9 Ensure the organizer API tests pass. Run only `tests/test_organizer_scene_api.py` and `tests/test_authorization_matrix.py`.

**Acceptance Criteria:**
- The 8 tests pass. AC 20 (403/404) and the 409 token behaviour are pinned.
- No scene route changes `updated_at` on groups or terms.
- Copied files never stay in storage after a failed write.

---

### Task Group 7: PATCH Group/Term Template Change and „Jak w grupie” Reset
**Dependencies:** 6
**Files to Modify:** src/backend/app/groups/application/circles.py, src/backend/app/groups/application/terms.py, src/backend/tests/test_scene_resolution.py
**Estimated Steps:** 5

- [x] 7.0 Complete the template-change rules
  - [x] 7.1 Write 7 focused tests in `tests/test_scene_resolution.py`:
    - a term's first PUT pins the effective template and copies the layout, fit, dim and images. The copies have new storage keys, and the group is unchanged;
    - an admin edit of the template's layout leaves a customized owner's layout unchanged;
    - PATCH group with a different `scene_template_id` clears only `custom_layout` (images, fit and dim stay). An equal value is a no-op that takes no party lock;
    - PATCH term with a different non-null id: the same rule;
    - PATCH term with `scene_template_id: null` on a customized term is a full reset: template, columns and token NULL, own images deleted with outbox rows. On an inheriting term it is unaffected;
    - race (audit M4): a scene PUT commits between the PATCH's unlocked read and its lock, and the result still ends with `custom_layout = NULL`;
    - `check_assignable` still locks the template `FOR SHARE` after the row.
  - [x] 7.2 In `application/circles.py::update_group` (R6.1), when `scene_template_id` is in `model_fields_set` and differs:
    1. `media_acl.lock_owner(group party)`;
    2. refresh the group row `FOR NO KEY UPDATE`;
    3. only then test `custom_layout IS NOT NULL` and clear it with `scene_updated_at = utcnow` (Core update).
  - [x] 7.3 In `application/terms.py::update_term` (R6.2), a differing non-null id follows the same lock-then-test rule.
  - [x] 7.4 In `application/terms.py::update_term` (R6.3), an explicit `null` while the term owns its scene (tested after the locks) does the full reset:
    - NULL template, custom columns and token;
    - `media_acl.delete_scene_media(term, both kinds)`.
  - [x] 7.5 Ensure the PATCH rule tests pass. Run only `tests/test_scene_resolution.py`.

**Acceptance Criteria:**
- The 7 tests pass. AC 19 and AC 21 hold on the server.
- Phase-1 AC 13 („Jak w grupie” returns to the group's scene) still holds.

---

### Task Group 8: Frontend Scene Types, Renderer and Admin Labels
**Dependencies:** None
**Files to Modify:** src/frontend/src/api/scenes.ts, src/frontend/src/api/media.ts, src/frontend/src/test/fixtures/scenes.ts, src/frontend/src/features/scenes/SceneView.tsx, src/frontend/src/features/scenes/ScenePicker.tsx, src/frontend/src/features/admin/moderation/PhotoModerationCard.tsx, src/frontend/src/test/SceneView.test.tsx, src/frontend/src/test/ScenePicker.test.tsx, src/frontend/src/test/PhotoModerationCard.test.tsx, src/frontend/src/test/**/*.test.tsx (typed `SceneResponse` fixtures only)
**Visual References:**
- mockup: analysis/design-context/mockups/strona-terminu-i-kafle-scena-dostosowana-grupa-private.html
  element: screen:term-page-tiles-private
  locator: member term page lines 287–290, PRIVATE non-member term page lines 291–295, search tiles lines 296–302
  acceptance: the member view shows the own background with a dim layer `rgba(10,20,15,dim/100)` and light seat pads (diameter seat_size × 1.32, white 32 %) under every seat, ghost or filled. The non-member view shows the template background with the own seat positions and no pads when dim = 0. Layer order: background → dim → pads → ghost seats → families → rest point → organizer. Tiles render the server-chosen `scene_avatar` unchanged (own avatar, own background in crop, phase-1 chain, brand fallback).
**Estimated Steps:** 6

- [x] 8.0 Complete the frontend scene types and renderer
  - [x] 8.1 Write 5 focused tests:
    - `SceneView` renders the dim layer and the pads only when `background_dim > 0`, in the layer order of R10.2;
    - `SceneView` with dim 0 renders exactly as in phase 1;
    - `ScenePicker` term variant: the first option reads „Jak w grupie (własna scena)” for a null name and appends „, dostosowano” when the group scene has `customized`;
    - `ScenePicker` group variant: „Domyślna scena (własna scena)” for a null name;
    - `PhotoModerationCard` shows „Scene background” / „Scene avatar” for the scene kinds.
  - [x] 8.2 Update `api/scenes.ts` (R10.1):
    - nullable `id/name/category`;
    - `background_dim: number` and `customized: boolean`;
    - `OrganizerSceneResponse`, `getOrganizerScene(target, id)` and `restoreOrganizerScene(target, id)` (DELETE `/scene/custom`).

    Update `src/test/fixtures/scenes.ts` and every typed `SceneResponse` fixture, with no `as` casts.
  - [x] 8.3 `SceneView.tsx`: add the dim layer and the seat pads (R10.2).
  - [x] 8.4 `ScenePicker.tsx`: fall back to „własna scena” for a null name, and add the „, dostosowano” suffix in the term variant (R10.3). The group copy changes come in group 11.
  - [x] 8.5 `api/media.ts` `MediaKind` gains the scene kinds, and `PhotoModerationCard.tsx` `MEDIA_KIND_LABELS` gains „Scene background” / „Scene avatar” (R8.3).
  - [x] 8.6 Ensure the tests pass. Run only the 8.1 test files and `npm run typecheck`, comparing the result with the baseline.

**Acceptance Criteria:**
- The 5 tests pass. Typecheck adds no new errors.
- The `screen:term-page-tiles-private` acceptance above holds for `SceneView`.

---

### Task Group 9: Plugin SDK Context and Panel Plugin Host Primitives
**Dependencies:** None
**Files to Modify:** src/frontend/src/plugins/extensionPoints.ts, src/frontend/src/plugins/slots/PluginFrame.tsx, src/frontend/src/plugin-sdk/types.ts, src/frontend/src/plugin-sdk/context.ts, plugins/sdk.ts, src/frontend/src/plugins/host/PluginMessageHandler.ts, src/frontend/src/plugins/host/usePluginMessageHandler.ts, src/frontend/src/components/shared/ModalSheet.tsx, src/frontend/public/assets/plugin-sdk.js, src/frontend/src/test/pluginSdkContext.test.ts, src/frontend/src/test/PluginMessageHandler.test.ts, src/frontend/src/test/ModalSheet.test.tsx
**Visual References:**
- mockup: analysis/design-context/mockups/okno-edytora-sceny-komputer-scene-editor.html
  element: screen:scene-editor-desktop
  locator: sheet chrome, lines 286–288 (header with title, subtitle, save status, Gotowe, ✕)
  acceptance: `ModalSheet size="wide"` is a large centered dialog (about max-w-[1100px], h-[90vh]) whose body hosts a full-height iframe. The header shows the title, an optional `subtitle` line, then `headerActions` before ✕.
- mockup: analysis/design-context/mockups/okno-edytora-sceny-telefon-i-zamkni-cie-w-trakcie-zapisu.html
  element: screen:scene-editor-mobile
  locator: sheet header line 287, bottom button line 292
  acceptance: on a phone, `wide` is full height (`h-dvh`, no rounded top). The header keeps the title, the save status and ✕, and the body leaves room for a full-width bottom action.
**Estimated Steps:** 6

- [x] 9.0 Complete the SDK context and host primitives
  - [x] 9.1 Write 6 focused tests:
    - `parseContextString` keeps `target` ("group"/"term") and a string `id`, drops an invalid `target` or a non-string `id`, and leaves a context without them unchanged (audit H1);
    - `UPLOAD_IMAGE_RULES` accepts `/api/groups/<uuid>/scene/background` and `/api/terms/<uuid>/scene/avatar`, and rejects other paths (e.g. `/scene/custom`, a non-uuid id);
    - `usePluginMessageHandler` forwards `onSaveState`;
    - `PluginFrame` with `SCENE_EDITOR` uses the `RENDER` context prefix and passes `{target, id}`;
    - `ModalSheet size="wide"` renders the wide classes, the `subtitle` and the `headerActions` before ✕;
    - `ModalSheet` default size is unchanged.
  - [x] 9.2 `extensionPoints.ts` gains `SCENE_EDITOR = "scene.editor"` in the union. `PluginFrame.tsx` gets `CONTEXT_TYPE_PREFIX[SCENE_EDITOR] = "RENDER"` and passes the context data through (R12.1).
  - [x] 9.3 Update the SDK (R12.2):
    - `plugin-sdk/types.ts` and `plugins/sdk.ts` add optional `target?: "group" | "term"` and `id?: string` to `PluginContext`;
    - `plugin-sdk/context.ts::parseContextString` copies and validates them;
    - rebuild the bundle with `npm run build:sdk`, so `public/assets/plugin-sdk.js` is updated.
  - [x] 9.4 `PluginMessageHandler.ts` adds the scene upload rule (15 MB, JPEG/PNG/WebP), and `usePluginMessageHandler.ts` forwards `onSaveState` (R12.3).
  - [x] 9.5 `ModalSheet.tsx` gains `size?: "default" | "wide"`, `headerActions?: ReactNode` and `subtitle?` (R12.4). Keep the focus trap, Esc, focus return and `useRegisterOpenSheet` unchanged.
  - [x] 9.6 Ensure the tests pass. Run only the 9.1 test files and `npm run typecheck`. The `extension-points.test.tsx` pre-existing 2 failures do not count.

**Acceptance Criteria:**
- The 6 tests pass, and the rebuilt bundle contains the `target`/`id` parsing.
- The existing ModalSheet consumers are unchanged.

---

### Task Group 10: Scene Editor Modal, Organizer Scene Hook and Invalidation
**Dependencies:** 8, 9
**Files to Modify:** src/frontend/src/hooks/useOrganizerScene.ts, src/frontend/src/features/scenes/invalidateSceneQueries.ts, src/frontend/src/features/scenes/SceneEditorModal.tsx, src/frontend/src/features/editor/UnsavedChangesDialog.tsx, src/frontend/src/hooks/useGroupDetails.ts, src/frontend/src/hooks/useTermAttendees.ts, src/frontend/src/test/SceneEditorModal.test.tsx, src/frontend/src/test/useOrganizerScene.test.tsx
**Visual References:**
- mockup: analysis/design-context/mockups/okno-edytora-sceny-komputer-scene-editor.html
  element: screen:scene-editor-desktop
  locator: sheet header lines 286–288; plugin body lines 289–310 (the iframe area)
  acceptance:
    - the title is „Scena grupy „<name>”” (group) or „Scena terminu” (term), with the subtitle „Szablon: <name> · zmiany zapisują się same” or „Bez szablonu · zmiany zapisują się same”;
    - the header shows the save status („Zapisywanie…” / „Zapisano” / „Nie zapisano”) and a primary „Gotowe” before ✕;
    - the iframe fills the body and has `title="Kreator sceny"`.
- mockup: analysis/design-context/mockups/okno-edytora-sceny-telefon-i-zamkni-cie-w-trakcie-zapisu.html
  element: screen:scene-editor-mobile
  locator: header line 287, bottom „Gotowe” line 292, close dialog lines 298–304
  acceptance:
    - the phone title is „Scena grupy” / „Scena terminu”, with the save status next to ✕;
    - „Gotowe” is a full-width bottom button;
    - closing while saving or after a failed save shows „Odrzucić zmiany?” with the body „Zapis zmian w kreatorze jeszcze trwa albo się nie udał. Zamknięcie może je utracić.” and the buttons „Wróć do edycji” / „Zamknij mimo to”.
**Estimated Steps:** 7

- [x] 10.0 Complete the scene editor modal
  - [x] 10.1 Write 7 focused tests. Mock `../api/scenes` and `../api/plugins` per the frontend-testing standard, and use `createQueryWrapper()`:
    - the modal mounts `PluginFrame` with `contextType="scene.editor"`, the `/customize` path and `{target, id}`;
    - with saveState `saving` or `error`, Gotowe, ✕ and the overlay open the guard dialog. „Zamknij mimo to” closes and „Wróć do edycji” stays. With `idle`, Gotowe closes at once;
    - every close awaits `invalidateQueries` for exactly `organizer-scene`, `term`, `groupAccess`, `groupTerms`, `organizationGroupTerms`, `group` and `search`, then `load({ silent: true })` (audit H2; pin the list);
    - a `routeChange` message changes neither the location nor `getTestRouter().calls`;
    - Tab from the trailing sentinel focuses ✕, and Shift+Tab from the leading sentinel focuses Gotowe (audit M1);
    - `UnsavedChangesDialog` `discardLabel` defaults to „Odrzuć” and renders „Zamknij mimo to” when passed (audit L1);
    - `useOrganizerScene` is disabled unless enabled, uses the key `["organizer-scene", target, id]`, and `restore()` awaits `invalidateSceneQueries`.
  - [x] 10.2 Set up the invalidation (R11.7):
    - export `GROUP_KEY` from `useGroupDetails.ts`, and replace the literal `"group"` in `useTermAttendees.ts` with the import;
    - create `features/scenes/invalidateSceneQueries.ts` (a `*.ts` module) taking the query client and `load`.
  - [x] 10.3 Create `hooks/useOrganizerScene.ts` (R11.1): `ORGANIZER_SCENE_KEY`, the enabled flag, the app-shaped `{data, loading, error, refetch}` and `restore()`.
  - [x] 10.4 Add the `discardLabel` prop to `UnsavedChangesDialog.tsx`, with the default unchanged.
  - [x] 10.5 Build the frame of `SceneEditorModal.tsx` (R12.5):
    - `ModalSheet size="wide"` with the title, subtitle and header actions (save status, Gotowe);
    - a bottom Gotowe on a phone;
    - `PluginFrame` from the resolved extension point;
    - a single `usePluginMessageHandler({ onSaveState })` mounted only while open; `routeChange` is ignored.
  - [x] 10.6 Add the guarded close, focus sentinels, page-leave guard and close invalidation to `SceneEditorModal.tsx`:
    - one guarded close for Gotowe, ✕, the overlay and Esc from host chrome;
    - two visually hidden `tabIndex=0` sentinels around the iframe;
    - `useNavigationGuard` while saveState ≠ `idle`;
    - every close awaits `invalidateSceneQueries()`.
  - [x] 10.7 Ensure the tests pass. Run only `SceneEditorModal.test.tsx` and `useOrganizerScene.test.tsx`, plus `npm run typecheck`.

**Acceptance Criteria:**
- The 7 tests pass, and AC 22 (guard, Tab containment, the seven prefixes) is pinned.
- The modal matches the desktop and mobile acceptance criteria above.

---

### Task Group 11: Group and Term Edit Form Scene Sections
**Dependencies:** 10
**Files to Modify:** src/frontend/src/features/scenes/ScenePicker.tsx, src/frontend/src/features/scenes/CustomSceneSummary.tsx, src/frontend/src/features/groups/GroupFormFields.tsx, src/frontend/src/features/groups/GroupEditView.tsx, src/frontend/src/features/terms/TermEditForm.tsx, src/frontend/src/features/terms/termDraft.ts, src/frontend/src/features/panel/AppDataContext.tsx, src/frontend/src/test/CustomSceneSummary.test.tsx, src/frontend/src/test/GroupFormScene.test.tsx, src/frontend/src/test/TermEditFormScene.test.tsx, src/frontend/src/test/ScenePicker.test.tsx
**Visual References:**
- mockup: analysis/design-context/mockups/edycja-grupy-sekcja-sceny-z-dostosuj.html
  element: screen:group-edit-scene
  locator: state A lines 287–301 (tiles + „Dostosuj”), state B lines 303–318 (summary, actions, „Zmień szablon” tiles), confirms lines 319–330
  acceptance:
    - the section title is „Scena spotkań”, with the intro „Wybierz scenę albo dostosuj ją do swojej grupy.” on edit and the phase-1 intro on create;
    - state A: the template tiles, then „🎨 Dostosuj scenę” with the hint „Ustaw miejsca, własne tło i awatar.”;
    - state B: the summary replaces the selected tile, then „🎨 Dostosuj scenę”, „↺ Przywróć szablon” (danger), then „Zmień szablon” with the tiles;
    - the template-change confirm reads „Zmienić szablon?” with the buttons „Anuluj” / „Zmień szablon”, and Anuluj reverts the pick;
    - the restore confirm reads „Przywrócić szablon?” with the group body of R11.5 and saves at once;
    - nothing to customize appears on create.
- mockup: analysis/design-context/mockups/edycja-terminu-jak-w-grupie-szablon-dostosowano.html
  element: screen:term-edit-scene
  locator: state A lines 287–298 (inheriting), state B lines 299–305 (customized term), reset confirm lines 306–315
  acceptance:
    - the intro is „Domyślnie termin wygląda jak grupa.”, and the first option is „Jak w grupie (<name>[, dostosowano])” with the subtitle „Zmiany sceny grupy zmienią też ten termin.” (inheriting) or „Wraca do sceny grupy.” (customized);
    - the label „Inny szablon tylko dla tego terminu” sits above the tiles;
    - inheriting: „🎨 Dostosuj dla tego terminu” plus the copy-on-write info box text of R11.3;
    - customized: the selected option „Ten termin ✓ Dostosowano” with the summary („Szablon: <name>”, bullets, status tag), then „🎨 Dostosuj scenę” and „↺ Przywróć szablon”;
    - the „Jak w grupie” confirm reads „Wrócić do sceny grupy?” with the buttons „Anuluj” / „Jak w grupie”;
    - none of this appears in `AddTermView` or `FirstTermStepperOrganizer`.
- mockup: analysis/design-context/mockups/edycja-grupy-sekcja-sceny-z-dostosuj.html
  element: component:custom-scene-summary
  locator: state B summary box, lines 303–309
  acceptance: a 4:5 `SceneAvatar` thumbnail, „<template name> ✓ Dostosowano”, and the bullets „Własny układ: S miejsc + reszta R” (only when the layout is customized), „Własne tło (przyciemnienie D%)” and „Awatar: tło sceny” or „Własny awatar”.
- mockup: analysis/design-context/mockups/okno-edytora-sceny-komputer-scene-editor.html
  element: component:moderation-status-tag
  locator: Awatar sceny thumb row, lines 306–307 (the tag styles shared with the term mockup's B state, lines 299–305)
  acceptance: in the summary, each own image carries „Odrzucone” (danger tone) for REJECTED or „W weryfikacji” (warn tone) for PENDING/NEEDS_REVIEW, and no tag for APPROVED.
**Estimated Steps:** 7

- [x] 11.0 Complete the edit form scene sections
  - [x] 11.1 Write 8 focused tests. Mock `../api/scenes`, `../api/plugins` and the term/group APIs in every test that renders a picker (`createQueryWrapper()`):
    - `CustomSceneSummary` shows the bullets for each combination, and the „Odrzucone” / „W weryfikacji” tags, with no tag for APPROVED;
    - `ScenePicker` group copy: „Scena spotkań”, with the edit intro vs the create intro;
    - group edit: tiles vs summary. „Dostosuj” appears only for the active organizer on edit while a `scene.editor` plugin is enabled, and is hidden without one (AC 24);
    - group edit: the template-change confirm on a customized layout; Anuluj reverts the pick and confirm keeps it for „Zapisz”;
    - group edit: the restore confirm calls `restoreOrganizerScene` at once and awaits the invalidation; the group or term body follows R11.5;
    - term edit: „Dostosuj” only on edit; the „Jak w grupie” confirm on a customized term sends `scene_template_id: null` on „Zapisz”;
    - **C1 regression:**
      1. start from an inheriting term (`scene_template_id: null`) and open the modal;
      2. mock the refreshed term with a pinned id after the copy-on-write, then close;
      3. change the description and press „Zapisz”;
      4. assert that the PATCH body has no `scene_template_id` key;
      5. repeat after `restore()`;
    - term edit: an explicit tile pick sends that id, and a successful save resets `scenePick` to `"saved"`.
  - [x] 11.2 Create `features/scenes/CustomSceneSummary.tsx` (R11.4), with the moderation status tag as a small component in the same module (components only exported).
  - [x] 11.3 `ScenePicker.tsx` (R11.2, R11.3):
    - the group copy;
    - the term variant: intro, first option with subtitles, the label above the tiles, the customized „Ten termin ✓ Dostosowano” option;
    - a radiogroup with keyboard behaviour unchanged.
  - [x] 11.4 Group edit in `GroupFormFields.tsx` / `GroupEditView.tsx` (R11.2, R11.5, R11.8):
    - `useOrganizerScene` for the active organizer;
    - the plugin gate via `usePlugins` + `resolveExtensionPoints`;
    - summary vs tiles;
    - `ConfirmDeleteDialog` for the template change and the restore;
    - the `SceneEditorModal` mount.
  - [x] 11.5 Term draft (R11.6). `termDraft.ts` and the `AppDataContext` `termEdit` type get `scenePick: {kind:"saved"} | {kind:"template", id} | {kind:"group"}` with the default `saved`. The draft holds no copy of the saved id.
  - [x] 11.6 Term edit in `TermEditForm.tsx` (R11.3, R11.5, R11.6):
    - the picker shows the refreshed saved value while `saved`;
    - the „Jak w grupie” confirm on a customized term;
    - the restore and the modal;
    - the PATCH includes `scene_template_id` only for `template`/`group`;
    - `scenePick` resets to `saved` after a save, a modal close or a `restore()`, unless an explicit unsaved pick exists.
  - [x] 11.7 Ensure the tests pass. Run only the 11.1 test files and `npm run typecheck`.

**Acceptance Criteria:**
- The 8 tests pass, and the C1 regression is pinned (AC 22, last sentence).
- Each Visual Reference acceptance above is self-checked against its mockup.

---

### Task Group 12: Scenes Plugin `/customize` Page
**Dependencies:** 9
**Files to Modify:** plugins/scenes/manifest.json, plugins/scenes/src/main.tsx, plugins/scenes/src/domain.ts, plugins/scenes/src/hooks/useSceneAutosave.ts, plugins/scenes/src/pages/CustomizePage.tsx, plugins/scenes/src/pages/TemplateEditPage.tsx, plugins/scenes/src/components/BackgroundSection.tsx, plugins/scenes/src/components/FitControls.tsx, plugins/scenes/src/components/SceneEditor.tsx, plugins/scenes/src/components/AvatarSection.tsx, plugins/scenes/src/components/Stage.tsx, plugins/scenes/src/test/CustomizePage.test.tsx, plugins/scenes/src/test/BackgroundSection.test.tsx, plugins/scenes/src/test/useSceneAutosave.test.ts, plugins/scenes/src/test/SceneEditor.test.tsx
**Visual References:**
- mockup: analysis/design-context/mockups/okno-edytora-sceny-komputer-scene-editor.html
  element: screen:scene-editor-desktop
  locator: iframe body lines 289–310: stage (left), Układ lines 293–297, Tło lines 298–305, Awatar sceny lines 306–310, „↺ Przywróć szablon” below
  acceptance:
    - two columns: on the left the `Stage` with dim and pads and the line „Zaznaczono miejsce N. Przeciągnij albo użyj strzałek. Ctrl+Z cofa.”; on the right Układ, Tło and Awatar sceny, then „↺ Przywróć szablon”, with no template name, category, publish or order fields;
    - Tło offers „Wgraj tło”, or a thumbnail with the name („Własne tło” or this session's file name), the status line, „Zmień zdjęcie” and „Usuń tło” (danger);
    - the Tło crop controls, only with an own background: „Kadrowanie” with a „Poziomo | Pionowo” toggle, „Powiększenie”, and „Przyciemnienie” 0–60 % with the hint „0–60%. Przy przyciemnieniu miejsca dostają jasną podkładkę.”;
    - Awatar sceny offers „Wgraj awatar” and „Użyj tła sceny”.
- mockup: analysis/design-context/mockups/okno-edytora-sceny-telefon-i-zamkni-cie-w-trakcie-zapisu.html
  element: screen:scene-editor-mobile
  locator: tabs line 289, error banners lines 305–310
  acceptance: below about 640 px, the stage is followed by the tabs „Układ” / „Tło” / „Awatar”. The banners read „Nie udało się zapisać. Ponów” and „Ktoś inny zmienił tę scenę. Odśwież” (409). The upload errors read „Plik jest za duży (maks. 15 MB).” and „Nieobsługiwany plik — dodaj zdjęcie JPG, PNG lub WebP.”.
- mockup: analysis/design-context/mockups/okno-edytora-sceny-komputer-scene-editor.html
  element: component:moderation-status-tag
  locator: Awatar sceny thumb row lines 306–307
  acceptance: the Tło and Awatar sections show „Odrzucone” (danger) for REJECTED and „W weryfikacji” (warn) for PENDING. The REJECTED texts are „Admin odrzucił ten obraz. Scena pokazuje tło szablonu. Wgraj inne.” (background) and „Admin odrzucił ten obraz. Kafelki pokazują tło sceny. Wgraj inny.” (avatar). For APPROVED, the background shows „Widoczne od razu. Admin może je odrzucić.”.
**Estimated Steps:** 8

- [x] 12.0 Complete the plugin `/customize` page
  - [x] 12.1 Write 8 focused tests:
    - `/customize` loads `getOwnerScene` for a group context and for a term context (`target`/`id` from `getContext()`);
    - `BackgroundSection` states: none, APPROVED, REJECTED and PENDING. Crop and dim are shown only with an own background;
    - the `AvatarSection` status tag and REJECTED text;
    - the injected adapter autosave PUTs `/api/{t}/{id}/scene` with the token from the previous response, and a 409 sets the conflict;
    - an upload while the layout is null flushes a PUT of `defaultLayout()` first through the queue;
    - with `inherits: true`, „Użyj tła sceny” calls DELETE `…/scene/avatar` and reloads to `inherits: false`, and „Przywróć szablon” is hidden;
    - the restore confirm shows the term body for a term target (with and without a template) and runs `restoreOwnerScene`;
    - the existing `SceneEditor.test.tsx` / `useSceneAutosave.test.ts` admin cases still pass, with `TemplateEditPage` over the admin adapter.
  - [x] 12.2 `manifest.json` adds `{ "type": "scene.editor", "label": "Scena", "path": "/customize", "priority": 50 }` (audit L4). `src/main.tsx` adds the route `/customize`, and `RouteReporter` is unchanged.
  - [x] 12.3 `domain.ts` gains the `OrganizerScene` types and `getOwnerScene`, `putOwnerScene`, `uploadOwnerSceneImage(slot)`, `clearOwnerSceneImage(slot)` and `restoreOwnerScene`, through `pluginFetch`/`uploadImage` reading `getContext()`.
  - [x] 12.4 `useSceneAutosave.ts` takes an injected adapter `{save, upload, clear}`, keeping the queue, the 600 ms debounce, latest-wins, the token, 409 → conflict and saveState. `TemplateEditPage` passes the admin adapter, with behaviour unchanged.
  - [x] 12.5 Extract `FitControls` from `SceneEditor` (the `showFit` prop defaults to true). `Stage` gains `dim` (the overlay and the pads, the R10.2 rule), and `AvatarSection` gains an optional `status`.
  - [x] 12.6 Create `components/BackgroundSection.tsx` (R13.5): upload, replace and delete; the session file name or „Własne tło”; status texts and tags; `FitControls` with the Poziomo/Pionowo toggle; the dim slider 0–60.
  - [x] 12.7 Create `pages/CustomizePage.tsx` (R13.4, R13.8):
    - the desktop two-column layout, and the phone tabs below about 640 px;
    - the template-less start;
    - the restore with the inline confirm and the R11.5 target text, hidden while `inherits`;
    - the inherited images with their normal buttons and a reload after a server copy-on-write;
    - the error banners and `MESSAGES`.
  - [x] 12.8 Ensure the plugin tests pass. Run only the 12.1 test files from `plugins/scenes` (`npx vitest run …`), plus `npx tsc -b`.

**Acceptance Criteria:**
- The 8 tests pass, and the admin template editor behaves exactly as before.
- The desktop, mobile and status-tag acceptance criteria above are self-checked.

---

### Task Group 13: Test Review & Gap Analysis
**Dependencies:** 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12
**Files to Modify:** src/backend/tests/test_*scene*.py, src/backend/tests/test_organizer_scene_api.py, src/frontend/src/test/**/*.test.tsx, plugins/scenes/src/test/**/*.test.tsx
**Estimated Steps:** 4

- [x] 13.0 Review and fill critical gaps
  - [x] 13.1 Review the tests from groups 1–12 (about 80). Map each acceptance criterion 16–24 and each audit resolution (C1, H1–H3, M1–M6, L1–L9) to at least one test.
  - [x] 13.2 Find the gaps for this feature only, for example:
    - an end-to-end group flow over HTTP (PUT → upload → GET term view → takedown → template fallback);
    - a term copy that survives a group takedown (accepted risk M5, behaviour pinned);
    - PRIVATE gating on the PATCH/POST group responses.
  - [x] 13.3 Write up to 10 additional strategic tests for the gaps found.
  - [x] 13.4 Run the feature tests and the affected existing suites, and compare them with the baseline taken before group 1:
    - backend `tests/test_*scene*.py`, `test_media_*.py`, `test_search_*.py`, `test_organizer_page*.py`, `test_public_term.py`, `test_authorization_matrix.py`, `test_module_boundaries.py`, `test_media_gates.py`;
    - `mypy app` (baseline 15) and `ruff` on the touched files;
    - frontend `npm run typecheck` and vitest on the touched areas;
    - plugin `npx tsc -b` and `npx vitest run`.

    Docker is needed. Never print secrets: no `env`/`printenv`/`cat .env`, presence checks only.

**Acceptance Criteria:**
- All feature tests pass (about 80 planned + ≤ 10 new), with no more than 10 tests added here.
- No new failures beyond the known baseline (about 32 vitest, 2 backend, mypy 15, ruff 64, `extension-points.test.tsx` 2).

---

### Task Group 14: Documentation & Runbook
**Dependencies:** 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12
**Files to Modify:** docs/feature-sceny-grupy.md, .maister/docs/project/architecture.md, .maister/docs/INDEX.md, CHANGELOG.md, plugins/CLAUDE.md
**Estimated Steps:** 5

- [x] 14.0 Complete the documentation
  - [x] 14.1 Write 3 verifiable documentation checks, with grep targets, that must hold:
    - `architecture.md` contains the 0119–0120 runbook with the informational count `SELECT count(*) FROM media WHERE scene_group_id IS NOT NULL OR scene_term_id IS NOT NULL`;
    - `INDEX.md` mentions `scene.editor` and migrations 0119–0120;
    - `plugins/CLAUDE.md` documents the context `{target, id}`.
  - [x] 14.2 Update `docs/feature-sceny-grupy.md` (R14.1):
    - §10.2: post-moderation and the media FKs;
    - §10.3: status wording, Gotowe in the host, copy-on-write of images, „Jak w grupie” as a full reset;
    - §11: AC 16–20 replaced by AC 16–24;
    - §12: the open questions closed with the decisions.
  - [x] 14.3 Update `architecture.md` (R14.2, R14.3):
    - the owner rule (`owner_scene_columns`) and the PRIVATE gating;
    - the organizer scene API and row 85;
    - the scene media targets;
    - the accepted risks: no scan, a takedown not reaching term copies, PRIVATE images stored public-read, Esc not seen inside the iframe;
    - the 0119–0120 runbook: `pg_dump`; build backend, web (rebuilt SDK bundle) and nginx, deployed together with the backend first; migrations on start; manifest re-registration with an absolute URL and the trailing slash; the VPS B cron self-check and the `/admin/photos` check; no image-only rollback; stop the cron, then a lossy `downgrade 0118`.
  - [x] 14.4 Update the remaining docs:
    - the `INDEX.md` Architecture summary line;
    - a `CHANGELOG.md` entry covering the user-visible changes and the post-moderation behaviour;
    - `plugins/CLAUDE.md`: the `scene.editor` extension point, the `{target, id}` context, the modal host, `routeChange` ignored there, and the scene upload allowlist.
  - [x] 14.5 Run the 14.1 checks (grep). Write no secret values or environment dumps into any document; name environment variables only.

**Acceptance Criteria:**
- The 3 documentation checks pass.
- The docs describe only what was built.

## Execution Order

1. Group 1: Database Layer (7 steps)
2. Group 2: Media Layer (8 steps, depends on 1)
3. Group 3: Scenes Module (7 steps, depends on 1)
4. Group 4: Groups Read Paths, PRIVATE Gating and Organization Page (6 steps, depends on 3)
5. Group 5: Search Tiles (4 steps, depends on 3)
6. Group 6: Organizer Scene API and Authorization Row 85 (9 steps, depends on 2, 4)
7. Group 7: PATCH Template Change and „Jak w grupie” Reset (5 steps, depends on 6)
8. Group 8: Frontend Scene Types, Renderer and Admin Labels (6 steps, no dependencies)
9. Group 9: Plugin SDK Context and Panel Plugin Host Primitives (6 steps, no dependencies)
10. Group 10: Scene Editor Modal, Organizer Scene Hook and Invalidation (7 steps, depends on 8, 9)
11. Group 11: Group and Term Edit Form Scene Sections (7 steps, depends on 10)
12. Group 12: Scenes Plugin `/customize` Page (8 steps, depends on 9)
13. Group 13: Test Review & Gap Analysis (4 steps, depends on 1–12)
14. Group 14: Documentation & Runbook (5 steps, depends on 1–12)

## Standards Compliance

Follow the standards from `.maister/docs/standards/`:
- **global/:**
  - error-handling (`mapped_transaction_conflicts`, Polish messages, typed 409);
  - validation;
  - minimal-implementation (no `done` payload change, no notification, no scan);
  - commenting;
  - coding-style.
- **backend/:**
  - migrations.md: separate schema revisions, explicit names, `lock_timeout`, an outbox-staging lossy downgrade, a round-trip pytest;
  - models.md: plain FK-id columns, `_enum_column`, no `relationship()` in groups, `version_id_col` awareness;
  - security.md: matrix row 85 with first-match order and tests, 404 before 403;
  - api.md: storage-derived URLs built in the service/queries layer, `null` without storage;
  - queries.md: correlated subqueries inside the existing statements, `count_queries` pins;
  - time.md: `scene_updated_at` as naive UTC via `datetime.utcnow()`.
- **frontend/:**
  - components.md: feature code in `features/scenes`, modules exporting only components, the routing facade, server-safe rendering;
  - accessibility.md: ModalSheet focus trap, `ConfirmDeleteDialog`, `useRegisterOpenSheet`, `useNavigationGuard`;
  - data-fetching.md: the hook in `src/hooks/`, prefix keys, awaited invalidation, the app-shaped return;
  - css.md and responsive.md: mobile-first, the `wide` sheet at phone width.
- **testing/:**
  - backend-testing.md: testcontainers, exact key sets, `freeze_local_now`/`clock.local_now()`, downgrade tests restoring head;
  - frontend-testing.md: explicit vitest imports, typed fixtures, `createQueryWrapper()`, `renderWithRoute`, API mocks surviving `vi.resetAllMocks()`.

## Notes

- **Test-driven:** each group starts with 2–8 tests.
- **Run incrementally:** after each group, run only its new tests (plus the existing files it updates).
- **Mark progress:** check off the steps as they are completed. The HTML companion carries `data-group`/`data-step` markers.
- **Reuse first:** `effective_template_id`, `scene_avatar`, the `copy_media` get/put pattern, `_newest_approved_key`, `settings_acl.py`, `update_template`'s token pattern, `is_active_group_organizer`, `_groups_visible`, `ConfirmDeleteDialog`, `UnsavedChangesDialog`, `PluginFrame` and `useSceneAutosave`.
- **No commits:** the user commits manually, so leave the work uncommitted.
- **Secrets:** never print secret values. No `env`, `printenv`, unfiltered `docker inspect` or `cat .env`; presence checks only. This applies to every group that runs Docker or touches configuration (1–7, 13, 14).
- **Baseline:** take a fresh baseline of the backend, frontend and plugin suites before group 1, so that pre-existing failures are not attributed to this work.
