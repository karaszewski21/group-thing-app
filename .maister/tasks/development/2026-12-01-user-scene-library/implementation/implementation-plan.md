# Implementation Plan: Group scenes phase 3 — user scene library

## TL;DR
17 task groups and 127 steps. Group 1 is a manual dev-DB transition that needs the user's explicit OK. Then come backend removal, the new 0119 and models, the read side and system scope, the user CRUD API, images and delete, and finally assignability alongside the admin API and settings limit (these two run in parallel).
The frontend starts after Group 1: phase-2 removal (9), then API, hooks and routing (10). After that the library page (11), editor host (12), picker (13) and admin UI (14) branch out, along with the plugin, SDK context and nginx (15, which needs only 9).
Documentation (16) and the test review against the baselines (17) close the plan. Expected new tests: about 104, at most 8 per group, plus up to 10 in Group 17.

## Key Decisions
- **Group 1 is a gated manual step.** It runs `pg_dump`, then `alembic downgrade 0118` from the current code, which still has 0119/0120. Nothing deletes the old migration files until it has passed, and the executor must ask the user before running it.
- **Backend phase-2 removal (2) runs before any new backend work.** The budget suites run green on the reverted code first. That way any later budget failure is clearly caused by the library work.
- **The read side (4) ships before the write side.** `scene_columns` gains `is_user_scene` and `effective_template_id` the blocked fall-through, and the system scope comes in at the same time. Assignability (`assignable`) is left to Group 7, so `published_or_current` keeps its phase-1 signature until its callers change in the same group.
- **The user API is split** into CRUD and cap (5), then images and delete (6), to stay within 2–8 tests per group. The delete-vs-save race test lives in Group 7, because it needs the group save wrapped in `mapped_transaction_conflicts`.
- **Groups 7 and 8 do not share files.** Group 7 owns `scenes/queries.py` and `groups/*`. Group 8 owns `scenes/router.py`, `service.py`, `schemas.py`, `main.py` and `settings/*`, so the executor can run them concurrently.
- **The SDK context revert (`plugins/sdk.ts`, `plugin-sdk/*`) belongs to the plugin group (15).** The plugin compiles against it, so the plugin's `tsc -b` and `npm run build:sdk` can verify it in the same group. It comes after Group 9, which deletes `SceneEditorModal`, the only host user of `target`/`id`.
- **The reserved slug `scenes` is changed on both stacks in Group 10**, because `tests/test_organizations.py` checks parity against `reservedSlugs.ts`.
- **One route registry is shared.** `src/test/routeManifest.test.ts` and `src/test/panelPages.ts` are declared in Groups 10, 11, 12 and 14, so the executor runs those groups one after another on these files.

## Open Questions / Risks
- **Group 1 touches the user's local database.** It needs explicit confirmation. Credentials must come from inside the container shell (`$POSTGRES_USER`) and must never be echoed.
- **Baselines differ between the spec and the orchestrator.** The spec has ruff 64 and 32 vitest failures. The orchestrator brief has ruff 34, vitest 49 failures in 11 files, eslint 39, mypy 15, backend 2, tsc 0 and plugin all green. This plan uses the brief's numbers. Phase-2 test deletion (Group 9) can lower the vitest failure count, so Group 17 compares failures by file and name, not only by count.
- **Budget suites:** `test_search_scenes` (≤7 per mode), `test_organizer_page_queries` (`LAYOUT_BUDGETS`, `GROUP_TERMS_BUDGET` 5) and `test_term_scenes` run explicitly in Groups 2, 4 and 17.
- **Committed rows in tests:** the cap race, the delete race and the migration refusal commit rows outside `db_session`. They must clean up in `finally` (user scenes first, then their parties/groups/terms), restore head, then call `engine.dispose()`. A leftover row breaks `test_scene_migrations.py`.
- **Shared-file contention:** `routeManifest.test.ts`, `panelPages.ts` and `AppPage.test.tsx` run the frontend page groups one at a time. Expect less parallelism there than the dependency graph suggests.
- **The picker mockup's „Odrzucić zmiany?” dialog is deliberately not built** (owner decision, AC21.2). Visual verification must not flag it.

## Overview
Total Steps: 127
Task Groups: 17
Expected Tests: about 104 new or rewritten tests (2–8 per implementation group), plus up to 10 in Group 17 (about 104–114), plus the reverted phase-1 tests and the unchanged budget suites

Commands:
- Backend (from `src/backend`): `uv run --no-sync python -m pytest <files>`, `uv run --no-sync python -m mypy app`, `uv run --no-sync python -m ruff check .`
- Frontend (from `src/frontend`): `npx vitest run <files>`, `npm run typecheck`, `npm run build:sdk`, `npx eslint .`
- Plugin (from `plugins/scenes`): `npx vitest run`, `npx tsc -b`, `npx vite build`

Global rules for every group:
- No git commits (user memory: leave the work uncommitted).
- Never print secrets: no `env`/`printenv`, no `cat .env`, no unfiltered `docker inspect`/`docker compose exec … env`. Check configuration by presence only. Every group that runs Docker, touches a DB or touches configuration repeats this rule.
- To read phase-2 hunks, use `git show 514546b -- <path>` (phase 2) and `git show 8289c8b:<path>` (phase-1 content). When a file was changed only by phase 2 and nothing in it is kept, `git checkout 8289c8b -- <path>` is allowed. In every other case, revert hunk by hunk and keep the parts AC24.3/AC24.6 list as kept.

## Implementation Steps

### Task Group 1: Dev-DB Transition (manual, user confirmation required)
**Dependencies:** None
**Files to Modify:** None (operates on the local dev database and writes a git-ignored `*.dump` file at the repository root)
**Estimated Steps:** 7

> **REQUIRES EXPLICIT USER CONFIRMATION BEFORE EXECUTION.** This group changes the user's local dev database. The executor must stop, explain the steps in plain Polish (user memory), and get a yes before 1.2. Never print secrets: run `psql`/`pg_dump` with the credentials expanded inside the container shell (for example `docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "…"'`). Do not run `env`, `printenv`, `cat .env` or `docker inspect`. If the database service has a different name in `docker-compose.yml`, read the service name only, never its environment.

- [x] 1.0 Bring the local dev DB from the old 0120 down to 0118 while the old migration files still exist
  - [x] 1.1 Write 2 verification checks (SQL, kept in the work log, not as files)
    - Check A: `SELECT version_num FROM alembic_version;`, where the expected result after this group is `0118`
    - Check B: `SELECT count(*) FROM information_schema.columns WHERE table_name = 'groups' AND column_name = 'custom_layout';`, where the expected result after this group is `0`
  - [x] 1.2 Ask the user for confirmation, then run checks A and B as the detection query (AC3.1)
    - Version `0118` and count 0: the DB is already clean, so skip to 1.7
    - Version `0119`/`0120`, or a count > 0: the DB carries the old phase-2 schema, so continue
  - [x] 1.3 Take a local dump (AC3.2): `docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > pre-0119-library.dump` at the repository root (`*.dump` is git-ignored). Check that the file size is > 0. Do not print its contents.
  - [x] 1.4 Confirm that `src/backend/alembic/versions/0119_custom_scene_columns.py` and `0120_scene_media.py` are still present. If they are already gone, restore them temporarily with `git show 514546b:<path> > <path>` (AC3.2 recovery).
  - [x] 1.5 Downgrade with the current code: from `src/backend`, `uv run --no-sync alembic downgrade 0118`, or `docker compose run --rm --no-deps backend alembic downgrade 0118`
  - [x] 1.6 Start the backend once (`uv run …` dev server or `docker compose up -d backend`) until the outbox job has processed the `OBJECTS_DELETE` rows staged by the 0120 downgrade, then stop it again. Verify by presence/count only: `SELECT count(*) FROM outbox_entries WHERE status <> 'PROCESSED'` (or the module's equivalent status column).
  - [x] 1.7 Re-run checks A and B. Both must pass: `0118` and `0`.

**Acceptance Criteria:**
- The user confirmed before 1.2
- `alembic_version` = `0118`, no `custom_layout` column, and a non-empty `pre-0119-library.dump` exists
- No secret value appeared in any tool output

---

### Task Group 2: Backend Phase-2 Removal
**Dependencies:** 1
**Files to Modify:** `src/backend/app/groups/application/scene.py` (delete), `src/backend/app/groups/router/scene.py` (delete), `src/backend/app/groups/infrastructure/media_acl.py` (delete), `src/backend/app/scenes/infrastructure/media_acl.py` (delete), `src/backend/alembic/versions/0119_custom_scene_columns.py` (delete), `src/backend/alembic/versions/0120_scene_media.py` (delete), `src/backend/app/scenes/queries.py`, `src/backend/app/scenes/schemas.py`, `src/backend/app/scenes/domain/layout.py`, `src/backend/app/groups/models.py`, `src/backend/app/groups/schemas.py`, `src/backend/app/groups/infrastructure/visibility.py`, `src/backend/app/groups/application/public_view.py`, `src/backend/app/groups/infrastructure/repository.py`, `src/backend/app/groups/application/circles.py`, `src/backend/app/groups/application/terms.py`, `src/backend/app/groups/router/circles.py`, `src/backend/app/groups/router/terms.py`, `src/backend/app/groups/infrastructure/scenes_acl.py`, `src/backend/app/media/models.py`, `src/backend/app/media/service.py`, `src/backend/app/media/__init__.py`, `src/backend/app/storage/service.py`, `src/backend/app/moderation/service.py`, `src/backend/app/users/router.py`, `src/backend/app/organizations/router.py`, `src/backend/app/search/application/search.py`, `src/backend/app/search/infrastructure/scenes_acl.py`, `src/backend/app/pages/application/organization_page.py`, `src/backend/app/pages/infrastructure/scenes_acl.py`, `src/backend/app/main.py`, `src/backend/app/core/authorization_matrix.py`, `src/backend/tests/test_custom_scene_migrations.py` (delete), `src/backend/tests/test_scene_media.py` (delete), `src/backend/tests/test_scene_privacy.py` (delete), `src/backend/tests/test_scene_resolution.py` (delete), `src/backend/tests/test_scene_end_to_end.py` (delete), `src/backend/tests/test_organizer_scene_api.py` (delete), `src/backend/tests/test_scene_owner_rule.py` (delete), `src/backend/tests/test_media_organization.py`, `src/backend/tests/test_authorization_matrix.py`, `src/backend/tests/test_media_moderation.py`, `src/backend/tests/test_media_migration.py`, `src/backend/tests/test_search_scenes.py`, `src/backend/tests/test_term_scenes.py`, `src/backend/tests/test_organizer_page_queries.py`, `src/backend/tests/test_group_scenes.py`, `src/backend/tests/test_scene_templates_api.py`, `src/backend/tests/test_scene_layout.py`
**Estimated Steps:** 10

> Uses the test database (testcontainers, Docker). Never print secrets.

- [x] 2.0 Remove every phase-2 backend artifact and return to a green phase-1 baseline (AC24.1–AC24.3)
  - [x] 2.1 Write or move 3 focused tests first
    - Move `test_lockOwner_heldLock_partyReferencingInsertDoesNotWait_secondLockDoes` from `test_scene_media.py` into `test_media_organization.py` unchanged
    - Add to `test_group_scenes.py`: `test_sceneRoute_afterRemoval_notFound`. `PUT /api/groups/{id}/scene` and `PUT /api/terms/{id}/scene` return 404/405.
    - Add to `test_group_scenes.py`: `test_groupScene_keySet_phaseOneShape`. The embedded scene has exactly the phase-1 keys, with no `background_dim` and no `customized`.
  - [x] 2.2 Revert test hunks to phase-1:
    - in `test_search_scenes`, `test_term_scenes` and `test_organizer_page_queries`, drop the `customize_group`/`seed_scene_media` cases and imports while keeping every budget assertion;
    - remove the row-85 tests from `test_authorization_matrix`;
    - revert the scene kinds in `test_media_moderation`;
    - remove the 0119/0120 hops (around lines 114–145) from `test_media_migration`;
    - revert the scene-target cases in `test_media_organization` (keep the moved test);
    - drop `validate_dim` from `test_scene_layout`;
    - in `test_group_scenes`/`test_scene_templates_api`, remove `background_dim`/`customized` from `SCENE_KEYS`.
  - [x] 2.3 Delete the files: `groups/application/scene.py`, `groups/router/scene.py`, `groups/infrastructure/media_acl.py`, `scenes/infrastructure/media_acl.py`, migrations `0119_custom_scene_columns.py`/`0120_scene_media.py`, and the seven test files (AC24.1). Then grep `src/backend` for `"0120"`/`"0119"` revision references and confirm there are none.
  - [x] 2.4 Revert `scenes/queries.py`:
    - remove `owner_scene_columns`, `term_owns_scene`, `_owner`, `_visible` and the owner chain in `scene_response_from_row` (back to `None` when `scene_id` is NULL);
    - in `scenes/schemas.py`, return `SceneResponse` to phase-1 (non-null `id`/`name`/`category`, no `background_dim`/`customized`);
    - remove `validate_dim`, `DIM_RANGE`, `DEFAULT_DIM` and `DIM_MESSAGE` from `scenes/domain/layout.py`.
  - [x] 2.5 Revert the groups bounded context:
    - in `models.py`, remove the `custom_*` columns, `scene_updated_at` and their CHECKs;
    - revert `schemas.py`;
    - remove `own_scene_media_visible_to` from `visibility.py`;
    - revert `public_view.py` and `repository.py` (owner columns, viewer threading);
    - remove `_lock_template_change` from `circles.py`, and `_reset_to_group_scene` and the media locks from `terms.py`;
    - remove the `viewer_party_id` threading from `router/circles.py`/`router/terms.py`;
    - in `infrastructure/scenes_acl.py`, keep the phase-1 `check_assignable(db, template_id, current_id)` (the owner-aware form comes in Group 7).
  - [x] 2.6 Revert media:
    - remove the scene kinds, targets and paths from `media/models.py` and `media/service.py`, and **keep `lock_owner`**;
    - in `media/__init__.py`, drop `SCENE_MEDIA_KINDS`, `SceneTarget`, `copy_scene_media`, `delete_scene_media` and `load_scene_media`, and keep `lock_owner` (plus `PROFILE_MEDIA_KINDS`/`UNSUPPORTED_KIND_MESSAGE` only if `users/router.py`/`organizations/router.py` still import them after their revert).
    - In `storage/service.py`, keep the bounded timeouts and reword the comment to „(uploads that swap keys under a row lock)”.
    - Remove the scene labels from `moderation/service.py`.
    - Return `PROFILE_MEDIA_KINDS` usage in `users/router.py`/`organizations/router.py` to phase-1.
  - [x] 2.7 Revert the read paths:
    - collapse the own-avatar chains in `search/application/search.py` and `search/infrastructure/scenes_acl.py` back to `scene_avatar(storage, avatar_key, background_key, fit)`;
    - do the same in `pages/application/organization_page.py` and `pages/infrastructure/scenes_acl.py`.
  - [x] 2.8 Remove the scene router include from `main.py` and the organizer row 85 from `core/authorization_matrix.py`
  - [x] 2.9 Grep `src/backend` for the AC24.8 backend identifiers (`custom_layout`, `scene_updated_at`, `owner_scene_columns`, `background_dim`, `SCENE_BACKGROUND`, `SCENE_MEDIA_KINDS`, `SceneTarget`, `copy_scene_media`, `organizer-scene`). Expect zero hits.
  - [x] 2.10 Ensure the backend removal tests pass:
    - run the 3 tests from 2.1 and the reverted files;
    - run the budget suites `tests/test_search_scenes.py tests/test_search_api.py tests/test_organizer_page_queries.py tests/test_term_scenes.py`;
    - run `tests/test_module_boundaries.py tests/test_scene_migrations.py tests/test_authorization_matrix.py tests/test_media_organization.py`;
    - run `mypy app` and `ruff check .` (no new errors vs baseline 15/34). Do NOT run the whole suite.

**Acceptance Criteria:**
- The 3 tests from 2.1 pass, and the reverted test files pass
- The budget suites pass with unchanged numbers (search ≤7/mode, `LAYOUT_BUDGETS` {LINKS 6, CLASSIC 14, SCHEDULE 13, EXCHANGE 14}, `GROUP_TERMS_BUDGET` 5, term counts)
- `lock_owner`, the storage timeouts, `test_storage_client.py`, `test_media_gates.py`, `.gitignore *.dump` and the root `package.json` `server` script are kept (AC24.3)
- No phase-2 backend identifier remains (AC24.8, backend part)

---

### Task Group 3: Migration 0119 and Models
**Dependencies:** 2
**Files to Modify:** `src/backend/alembic/versions/0119_user_scene_library.py` (new), `src/backend/app/scenes/models.py`, `src/backend/app/groups/models.py`, `src/backend/app/settings/models.py`, `src/backend/tests/test_user_scene_migration.py` (new)
**Estimated Steps:** 7

> Uses the test database (testcontainers, Docker). Never print secrets.

- [x] 3.0 Add ownership, blocking, the detach FKs, the partial indexes and the per-user limit (R1, R2)
  - [x] 3.1 Write 5 tests in `tests/test_user_scene_migration.py`
    - `test_downgradeThenUpgrade_head_restoresSchemaAndConcurrentIndexes`: `ix_groups_scene_template_id`/`ix_terms_scene_template_id` exist afterwards, and so do `owner_party_id`, `blocked_at` and `max_user_scenes`
    - `test_downgrade_withUserScene_refusesNamingRecovery`: commit one user scene, then `downgrade 0118` raises with the dump/SQL recovery text. In `finally`: delete that scene and its party, `alembic upgrade head`, `engine.dispose()` (M5).
    - `test_deleteTemplate_referencedByGroupAndTerm_nullsReferences` (FK `SET NULL`)
    - `test_blockedCheck_systemTemplate_rejected` (`ck_scene_templates_blocked_user_scene`)
    - `test_maxUserScenesCheck_outOfRange_rejected` (`ck_app_settings_max_user_scenes_range`, 101 and −1)
  - [x] 3.2 Update `SceneTemplate` (`scenes/models.py`):
    - `owner_party_id` (nullable UUID, FK `fk_scene_templates_owner_party_id_parties` → `parties.id`, no ON DELETE, as a plain FK id column, with no `relationship()`);
    - index `ix_scene_templates_owner_party_id`;
    - `blocked_at` (nullable naive-UTC `DateTime`);
    - CHECK `ck_scene_templates_blocked_user_scene`.
  - [x] 3.3 Update `Group` and `Term` (`groups/models.py`):
    - `scene_template_id` FKs `ondelete="SET NULL"`, with the same constraint names;
    - partial indexes `ix_groups_scene_template_id`/`ix_terms_scene_template_id` with `postgresql_where=scene_template_id IS NOT NULL` (AC1.6).
  - [x] 3.4 `AppSettings` (`settings/models.py`): `max_user_scenes` `Integer NOT NULL server_default 20` with CHECK `ck_app_settings_max_user_scenes_range` (`BETWEEN 0 AND 100`). The default FK stays RESTRICT.
  - [x] 3.5 Write the upgrade of `alembic/versions/0119_user_scene_library.py` (`revision="0119"`, `down_revision="0118"`):
    - `SET LOCAL lock_timeout = '5s'`;
    - the owner column, FK and index, plus `blocked_at` and its CHECK;
    - drop and recreate `fk_groups_scene_template_id_scene_templates` and `fk_terms_scene_template_id_scene_templates` with `ondelete="SET NULL"`;
    - `max_user_scenes` and its CHECK;
    - then, inside `op.get_context().autocommit_block()`, `CREATE INDEX CONCURRENTLY IF NOT EXISTS` for both partial indexes (0053/0077 pattern).
  - [x] 3.6 Write the downgrade:
    - first `DROP INDEX CONCURRENTLY IF EXISTS` for both indexes, in an autocommit block;
    - then the guard `SELECT count(*) FROM scene_templates WHERE owner_party_id IS NOT NULL` > 0 → raise naming the AC2.2 recovery (restore the pre-0119 dump; or, in one SQL transaction, stage `outbox_entries` `storage.objects_delete` rows `{"keys": [...]}` with ≤1000 keys each, as `0069_vinted_categories.py::_stage_photo_files_delete`, then `DELETE FROM scene_templates WHERE owner_party_id IS NOT NULL`);
    - otherwise reverse in dependency order: the `max_user_scenes` CHECK and column → the FKs recreated RESTRICT → the blocked CHECK and column → the index, FK and owner column.
  - [x] 3.7 Ensure the migration tests pass:
    - run `tests/test_user_scene_migration.py tests/test_scene_migrations.py tests/test_media_migration.py` (0114/0116/0117 downgrades still pass with no user scene left over);
    - also run `tests/test_module_boundaries.py`.

**Acceptance Criteria:**
- The 5 tests pass, and `test_scene_migrations.py` stays green
- The model metadata matches the migration (no autogenerate drift; check by generating a scratch revision and deleting it)
- The downgrade refuses while user scenes exist, with the named recovery

---

### Task Group 4: Scene Read Side and System Scope
**Dependencies:** 3
**Files to Modify:** `src/backend/app/scenes/queries.py`, `src/backend/app/scenes/schemas.py`, `src/backend/app/scenes/service.py`, `src/backend/app/scenes/router.py`, `src/backend/tests/test_user_scene_rendering.py` (new), `src/backend/tests/test_scene_templates_api.py`, `src/backend/tests/test_group_scenes.py`, `src/backend/tests/test_app_settings_api.py`
**Estimated Steps:** 7

> Uses the test database (testcontainers, Docker). Never print secrets.

- [x] 4.0 Make the read side owner- and block-aware, and make the admin, public and settings paths system-only (R11, R13, R14)
  - [x] 4.1 Write 7 tests
    - `test_user_scene_rendering.py`:
      - `test_effectiveTemplateId_compiled_aliasNotAutoCorrelated`: compile the select with `linting` under `simplefilter("error", SAWarning)` and assert the inner `FROM scene_templates AS …` alias (AC13.2);
      - `test_blockedTermScene_termGet_showsGroupScene`;
      - `test_blockedGroupScene_groupGetSearchAndOrganizationPage_showDefault` (set `blocked_at` by SQL on a seeded user scene, check group GET, a search tile and the organization page);
      - `test_userSceneAssigned_embeddedScene_isUserSceneTrueNoOwnerFields`.
    - `test_scene_templates_api.py`:
      - `test_adminAndPublicLists_userScene_absent`;
      - `test_adminGetPutUpload_userSceneId_notFound` („Nie znaleziono szablonu sceny.”);
      - update `SCENE_KEYS`/`ADMIN_KEYS` with `is_user_scene`.
    - `test_app_settings_api.py`: `test_putSettings_userSceneAsDefault_badRequest` („Domyślna scena musi być opublikowanym szablonem.”).
    - `test_group_scenes.py`: `SCENE_KEYS` gains `is_user_scene`.
  - [x] 4.2 In `scene_columns(...)`, add `scene_is_user_scene` (`owner_party_id IS NOT NULL`). Add `is_user_scene: bool` to `SceneResponse`, filled by `scene_response`/`scene_response_from_row` (AC14.1). Expose no owner id or name.
  - [x] 4.3 Change `effective_template_id(*candidates)` to wrap each assigned candidate as `(SELECT st.id FROM scene_templates st WHERE st.id = <candidate> AND st.blocked_at IS NULL)` over a dedicated `aliased(SceneTemplate)` with explicit correlation. The admin-default subquery stays last and unwrapped (AC13.1).
  - [x] 4.4 Add a scope to `service._load`/`_lock`: `SYSTEM` (`owner_party_id IS NULL`) or a party id (`owner_party_id = :party`). A mismatch raises 404 with the scope's message. Admin `list_templates`, `get_template`, `update_template`, `set_background`, `set_avatar` and `clear_avatar` pass `SYSTEM` (AC11.1).
  - [x] 4.5 Make the public list (`GET /api/public/scene-templates`) and `queries.lock_published` filter `owner_party_id IS NULL AND is_published` (AC11.2, AC11.3; `settings/infrastructure/scenes_acl.py` needs no change).
  - [x] 4.6 Check that the search, pages and groups ACLs pick up `scene_is_user_scene` through `scene_columns` with no added statement (edit only if a select lists columns by hand)
  - [x] 4.7 Ensure the read-side tests pass:
    - run the 7 tests plus `tests/test_scene_templates_api.py tests/test_scene_template_uploads.py tests/test_group_scenes.py tests/test_app_settings_api.py`;
    - run the budget suites `tests/test_search_scenes.py tests/test_search_api.py tests/test_organizer_page_queries.py tests/test_term_scenes.py` (numbers unchanged, AC13.3).

**Acceptance Criteria:**
- The 7 tests pass and the budget numbers are unchanged
- A blocked scene falls through term → group → default on every read path
- Admin, public and settings paths never list or accept a user scene

---

### Task Group 5: User Scene API — List, Create, Read, Update
**Dependencies:** 4
**Files to Modify:** `src/backend/app/scenes/router.py`, `src/backend/app/scenes/service.py`, `src/backend/app/scenes/schemas.py`, `src/backend/app/scenes/infrastructure/users_acl.py` (new), `src/backend/app/scenes/infrastructure/moderation_acl.py` (new), `src/backend/app/scenes/infrastructure/party_acl.py` (new), `src/backend/app/scenes/infrastructure/groups_acl.py` (new), `src/backend/app/scenes/infrastructure/settings_acl.py`, `src/backend/app/moderation/text_guard.py`, `src/backend/app/core/authorization_matrix.py`, `src/backend/app/main.py`, `src/backend/tests/test_user_scenes_api.py` (new), `src/backend/tests/test_authorization_matrix.py`, `src/backend/tests/test_text_guard.py`
**Estimated Steps:** 9

> Uses the test database (testcontainers, Docker). Never print secrets.

- [x] 5.0 Build the login-only `/api/scenes` CRUD with the per-user cap and the text check (R4–R7, R10)
  - [x] 5.1 Write 8 tests in `tests/test_user_scenes_api.py` and `tests/test_authorization_matrix.py`
    - `test_createScene_loggedIn_201OwnedUnpublishedNoMedia`
    - `test_listScenes_mineOnlyWithUsageAndMax_constantQueryCount` (`count_queries` with 1 and 3 scenes, plus groups and terms using them; a soft-deleted group is not counted)
    - `test_getPutDelete_foreignOrSystemId_404` („Nie znaleziono sceny.”)
    - `test_putScene_staleToken_409` and `test_putScene_withIsPublishedOrSortOrder_400`
    - `test_createScene_textCheckRejects_400` (monkeypatched `check_text`; the role is checked only when set)
    - `test_createScene_atLimit_409PluralMessage_andLimitZeroText`
    - `test_createScene_concurrentAtLimitMinusOne_oneSucceedsOne409`: two sessions, committed rows deleted in `finally` (scenes, then party), head restored, `engine.dispose()` (M5, AC6.4)
    - matrix: `test_matrix_rows85to87_orderAfterRow84` and `test_apiScenes_mcpToken_403_guest_401_login_reaches` (AC4.1–AC4.2)
  - [x] 5.2 Matrix rows in `core/authorization_matrix.py`, right after row 84 and before row 69:
    - 85 `(None, r"^/api/admin/user-scenes(/.*)?$", ("ADMIN",))`;
    - 86 `GET /api/scenes(/.*)?` `("READ",)`;
    - 87 `POST|PUT|DELETE /api/scenes(/.*)?` `("EDIT",)`, with no `mcp:*`.
  - [x] 5.3 Add `TextField.SCENE_NAME` and `TextField.SCENE_ORGANIZER_ROLE` to `moderation/text_guard.py` with the AC10.1 Polish messages. Update `test_text_guard.py` if it enumerates fields.
  - [x] 5.4 Add the new ACLs under `scenes/infrastructure/`:
    - `users_acl.get_caller_profile(db, principal)`, modelled on `wants/infrastructure/users_acl.py`;
    - `moderation_acl.check_scene_texts(name, role, current)`, wrapping `check_text` and `ensure_no_contact_info`;
    - `party_acl.lock_party(db, party_id)` (`select(Party.id)…with_for_update(key_share=True)`, i.e. `FOR NO KEY UPDATE`);
    - `groups_acl` with Core table refs to `groups`/`terms` and a `usage_columns(template_id)` builder for correlated `groups`/`terms` counts (live groups only; terms of live groups, past included);
    - extend `settings_acl.py` with a `max_user_scenes` scalar read.
    None of them imports `app.groups` or `app.settings` modules (`test_scenesAcls_importingOwnSchemasOrSettings_none` stays green).
  - [x] 5.5 Add to `scenes/schemas.py`:
    - `CreateSceneTemplateRequest {name, category, layout}`;
    - `UpdateSceneRequest {name, category, organizer_role, layout, background_fit, dark: StrictBool, updated_at}` with `extra="forbid"`;
    - `SceneUsage {groups, terms}`;
    - `MySceneResponse` (the `SceneResponse` fields plus `blocked`, `avatar_uploaded`, `usage`, `created_at`, `updated_at`);
    - `MySceneListResponse {scenes, max_scenes}`.
  - [x] 5.6 Add the service functions with the caller scope:
    - `list_my_scenes`: one select with the usage subqueries, ordered by `lower(name)`, then `created_at`;
    - `create_my_scene`: validate → text check → inside `mapped_transaction_conflicts`, party lock → limit → count (blocked included) → 409 with the limit-0 or plural message using `pluralPl`-equivalent Polish forms → insert with `is_published=false`, `sort_order=0`;
    - `get_my_scene`;
    - `update_my_scene`: text check with the stored values as `current` before the lock; under `FOR NO KEY UPDATE`, the blocked 409 comes before the token 409.
    Response builder `_my_response` builds storage URLs in the service layer (api.md).
  - [x] 5.7 Add `user_router` routes in `scenes/router.py`: `GET/POST /api/scenes` and `GET/PUT /api/scenes/{id}`, each with `Depends(require_any(...))` matching rows 86/87. The owner always comes from the principal. Include the router in `main.py`.
  - [x] 5.8 Run mypy and ruff on `app/scenes`, `app/moderation` and `app/core`
  - [x] 5.9 Ensure the user API tests pass: run `tests/test_user_scenes_api.py tests/test_authorization_matrix.py tests/test_text_guard.py tests/test_module_boundaries.py`

**Acceptance Criteria:**
- The 8 tests pass, and the matrix order tests pass with rows 85–87
- An mcp-only token gets 403 and a guest gets 401 on `/api/scenes`
- The concurrent create never exceeds the limit
- The list read uses a constant number of statements

---

### Task Group 6: User Scene Images and Delete with Detach
**Dependencies:** 5
**Files to Modify:** `src/backend/app/scenes/router.py`, `src/backend/app/scenes/service.py`, `src/backend/app/scenes/infrastructure/groups_acl.py`, `src/backend/tests/test_user_scene_uploads.py` (new), `src/backend/tests/test_user_scene_delete.py` (new)
**Estimated Steps:** 6

> Uses the test database (testcontainers, Docker). Never print secrets.

- [x] 6.0 Add the owner-scoped image routes and delete with database detach (R8, R9)
  - [x] 6.1 Write 8 tests
    - `test_user_scene_uploads.py` (modelled on `test_scene_template_uploads.py`):
      - `test_uploadBackground_owner_swapsKeysStagesOldPrefixResetsFit`;
      - `test_uploadAvatar_owner_200`;
      - `test_clearAvatar_activeScene_idempotent`;
      - `test_uploadOrClear_blockedScene_409WithAndWithoutAvatar` (AC8.3);
      - `test_upload_foreignScene_404`.
    - `test_user_scene_delete.py`:
      - `test_deleteScene_usedByTermAndGroup_termFallsBackToGroup_groupToDefault`;
      - `test_deleteScene_withBothImages_oneOutboxRowBothPrefixes`;
      - `test_deleteScene_blocked_204`.
  - [x] 6.2 Add to `groups_acl` the Core-ref lock statements `lock_referencing_groups(db, template_id)` and `lock_referencing_terms(db, template_id)` (`SELECT id … WHERE scene_template_id = :id ORDER BY id FOR NO KEY UPDATE`)
  - [x] 6.3 Service image functions reuse `_set_media`/`clear_avatar` with the caller scope:
    - storage put with no lock held, then a lock for the key swap only, then the old prefix to the `OBJECTS_DELETE` outbox, and new files deleted on failure;
    - a blocked scene is a 409, checked before the idempotent avatar shortcut;
    - storage off → 409 „Dodawanie zdjęć jest chwilowo niedostępne”.
  - [x] 6.4 Service `delete_my_scene`:
    - an owner-filtered load (404);
    - inside `mapped_transaction_conflicts`, in this order: referencing groups → referencing terms → template `FOR UPDATE` owner-filtered (gone → 404) → one `OBJECTS_DELETE` row with the `rendition_keys` of each non-null prefix → `DELETE` (the FKs null the references) (AC9.1).
  - [x] 6.5 Routes: `POST /api/scenes/{id}/background`, `POST /api/scenes/{id}/avatar` (multipart `file`, the 15 MB limit as today), `DELETE /api/scenes/{id}/avatar` and `DELETE /api/scenes/{id}` → 204, each with `require_any` per row 87
  - [x] 6.6 Ensure the image and delete tests pass: run `tests/test_user_scene_uploads.py tests/test_user_scene_delete.py tests/test_user_scenes_api.py tests/test_scene_template_uploads.py`

**Acceptance Criteria:**
- The 8 tests pass
- The delete takes locks in the fixed order, and the references are detached by the FK with the documented fallback
- Blocked scenes are read-only for media and still deletable

---

### Task Group 7: Owner-Aware Assignability
**Dependencies:** 6
**Files to Modify:** `src/backend/app/scenes/queries.py`, `src/backend/app/groups/infrastructure/scenes_acl.py`, `src/backend/app/groups/application/circles.py`, `src/backend/app/groups/application/terms.py`, `src/backend/app/groups/router/circles.py`, `src/backend/app/groups/router/terms.py`, `src/backend/tests/test_user_scene_assignability.py` (new), `src/backend/tests/test_group_scenes.py`, `src/backend/tests/test_user_scene_delete.py`
**Estimated Steps:** 7

> Uses the test database (testcontainers, Docker). Never print secrets.

- [x] 7.0 Let owners assign their own scenes, let co-organizers keep a current foreign scene, and map deadlocks to 409 (R12)
  - [x] 7.1 Write 7 tests
    - `test_user_scene_assignability.py`:
      - `test_ownScene_assignOnGroupUpdateTermCreateTermUpdate_ok`;
      - `test_foreignScene_assign_400` („Wybierz scenę systemową albo jedną ze swoich scen.”);
      - `test_coOrganizer_currentForeignScene_keepAndReplaceOk_reuseElsewhere400`;
      - `test_blockedOwnScene_newAssign400_keepCurrentOk`;
      - `test_unpublishedSystem_ruleUnchanged`.
    - `test_group_scenes.py`: `UNPUBLISHED_MESSAGE` updated, and `test_groupScene_ownScene_assignedAndRendered`.
    - `test_user_scene_delete.py`: `test_deleteVsGroupSave_twoSessions_noServerError` (the delete holds the referencing-row locks while a concurrent `update_group` assigns or keeps the scene; the outcome is 204 plus 400/409/200, never 500; committed rows are deleted in `finally`, then head is restored and `engine.dispose()` is called, M5).
  - [x] 7.2 In `scenes/queries.py`, replace `published_or_current` with `assignable(db, template_id, caller_party_id, current_id)`: `FOR SHARE`, passing when `(owner IS NULL AND is_published) OR (owner_party_id = caller AND blocked_at IS NULL) OR id = current_id` (AC12.1)
  - [x] 7.3 Change `groups/infrastructure/scenes_acl.check_assignable(db, template_id, caller_party_id, current_id)` to raise the new 400 message
  - [x] 7.4 Thread the caller's party id into the services:
    - `circles.update_group` and `terms.update_term` call `check_assignable` after their own row lock, with the row's current id;
    - `terms.create_term` calls it with current `None` (template `FOR SHARE` only);
    - the routers pass the principal's party id.
  - [x] 7.5 Wrap the write transactions of `update_group`, `update_term` and `create_term` in `app/db.py::mapped_transaction_conflicts` (AC12.5). Keep the lock order: own row, then template.
  - [x] 7.6 Run mypy on `app/groups` and `app/scenes`
  - [x] 7.7 Ensure the assignability tests pass:
    - run `tests/test_user_scene_assignability.py tests/test_group_scenes.py tests/test_user_scene_delete.py`;
    - run `tests/test_term_scenes.py tests/test_circles_router.py tests/test_module_boundaries.py` (unchanged).

**Acceptance Criteria:**
- The 7 tests pass
- The delete-vs-save race never produces a 500
- A co-organizer can keep or replace a current foreign scene but cannot reuse it

---

### Task Group 8: Admin User-Scenes API and Settings Limit
**Dependencies:** 6
**Files to Modify:** `src/backend/app/scenes/router.py`, `src/backend/app/scenes/service.py`, `src/backend/app/scenes/schemas.py`, `src/backend/app/scenes/infrastructure/users_acl.py`, `src/backend/app/main.py`, `src/backend/app/settings/schemas.py`, `src/backend/app/settings/service.py`, `src/backend/tests/test_user_scene_blocking.py` (new), `src/backend/tests/test_app_settings_api.py`
**Estimated Steps:** 7

> Uses the test database (testcontainers, Docker). Never print secrets.

- [x] 8.0 Give admins a user-scenes list with block/unblock and a configurable per-user limit (R15, R17)
  - [x] 8.1 Write 8 tests
    - `test_user_scene_blocking.py`:
      - `test_adminList_filtersCountsUsageOwnerName_constantQueryCount`;
      - `test_adminList_pagedNewestFirst`;
      - `test_block_unblock_idempotent_setsAndClearsBlockedAt`;
      - `test_block_systemOrMissingId_404`;
      - `test_block_ownerEditorPut_thenBlocked409` (the `updated_at` bump);
      - `test_adminUserScenes_nonAdmin_403`.
    - `test_app_settings_api.py`:
      - `test_settings_maxUserScenes_readPut_rangeErrors400_staleToken409`;
      - `test_lowerLimit_existingKept_createRefused409`.
  - [x] 8.2 Add `users_acl.display_names(db, party_ids)`, one batched lookup modelled on `points/infrastructure/users_acl.py`
  - [x] 8.3 Schemas and service:
    - `AdminUserSceneResponse` and `AdminUserScenePage {items, total, page, size, counts: {all, active, blocked}}`;
    - `list_user_scenes(blocked, page)`: `created_at DESC`, `app/core/pagination.py`, usage subqueries reused from `groups_acl`, constant statements;
    - `set_user_scene_blocked(id, blocked)`: `FOR NO KEY UPDATE`, ORM update so `updated_at` bumps, idempotent, system/missing → 404.
  - [x] 8.4 Add `admin_user_router`: `GET /api/admin/user-scenes?blocked=&page=&size=` and `PUT /api/admin/user-scenes/{id}/blocked` with `{blocked: StrictBool}`, under `require_any("ADMIN")` per row 85. Include it in `main.py`.
  - [x] 8.5 Settings:
    - `AppSettingsResponse.max_user_scenes`;
    - `AppSettingsUpdateRequest.max_user_scenes: StrictInt` (required);
    - `settings/service.py` validates 0–100 with the Polish 400s („Limit scen na użytkownika musi być liczbą całkowitą ≥ 0.” / „… ≤ 100.”) through the existing `updated_at` compare.
  - [x] 8.6 Run mypy and ruff on `app/scenes` and `app/settings`
  - [x] 8.7 Ensure the admin and settings tests pass: run `tests/test_user_scene_blocking.py tests/test_app_settings_api.py tests/test_authorization_matrix.py tests/test_module_boundaries.py tests/test_user_scenes_api.py`

**Acceptance Criteria:**
- The 8 tests pass
- The admin list read is a constant number of statements
- Block and unblock are idempotent, and the owner's PUT then gets the blocked 409
- The limit is validated 0–100 and lowering it keeps existing scenes

---

### Task Group 9: Frontend Phase-2 Removal
**Dependencies:** 1
**Files to Modify:** `src/frontend/src/features/scenes/SceneEditorModal.tsx` (delete), `src/frontend/src/features/scenes/SceneCustomizeControls.tsx` (delete), `src/frontend/src/features/scenes/CustomSceneSummary.tsx` (delete), `src/frontend/src/features/scenes/customScene.ts` (delete), `src/frontend/src/features/scenes/sceneCopy.ts` (delete), `src/frontend/src/hooks/useOrganizerScene.ts` (delete), `src/frontend/src/hooks/organizerSceneKey.ts` (delete), `src/frontend/src/test/CustomSceneSummary.test.tsx` (delete), `src/frontend/src/test/SceneEditorModal.test.tsx` (delete), `src/frontend/src/test/sceneCopy.test.ts` (delete), `src/frontend/src/test/useOrganizerScene.test.tsx` (delete), `src/frontend/src/api/media.ts`, `src/frontend/src/api/scenes.ts`, `src/frontend/src/features/scenes/SceneView.tsx`, `src/frontend/src/features/scenes/ScenePicker.tsx`, `src/frontend/src/features/scenes/invalidateSceneQueries.ts`, `src/frontend/src/features/groups/GroupEditView.tsx`, `src/frontend/src/features/groups/GroupFormFields.tsx`, `src/frontend/src/features/terms/TermEditForm.tsx`, `src/frontend/src/features/terms/termDraft.ts`, `src/frontend/src/features/panel/AppDataContext.tsx`, `src/frontend/src/features/admin/SettingsPage.tsx`, `src/frontend/src/features/admin/moderation/PhotoModerationCard.tsx`, `src/frontend/src/features/editor/PhotosTab.tsx`, `src/frontend/src/test/AppPage.test.tsx`, `src/frontend/src/test/GroupFormDescription.test.tsx`, `src/frontend/src/test/GroupVisualization.test.tsx`, `src/frontend/src/test/PhotoModerationCard.test.tsx`, `src/frontend/src/test/SceneView.test.tsx`, `src/frontend/src/test/ScenePicker.test.tsx`, `src/frontend/src/test/SettingsPage.test.tsx`, `src/frontend/src/test/TermEditForm.test.tsx`, `src/frontend/src/test/TermPage.test.tsx`, `src/frontend/src/test/fixtures/scenes.ts`, `src/frontend/src/test/ssrSafety.test.tsx`, `src/frontend/src/test/themeTokenUsage.test.tsx`, `src/frontend/src/test/GroupFormScene.test.tsx`, `src/frontend/src/test/TermEditFormScene.test.tsx`
**Estimated Steps:** 8

- [x] 9.0 Remove every phase-2 frontend artifact while keeping the generic improvements (AC24.4–AC24.6)
  - [x] 9.1 Write 3 focused tests
    - `ScenePicker.test.tsx`: `renders only first option and template sections, no customize controls`
    - `SceneView.test.tsx`: `renders without dim overlay or seat pads`
    - `SettingsPage.test.tsx`: `default scene picker lists only the public templates`
  - [x] 9.2 Delete the AC24.4 files and their tests (`SceneEditorModal`, `SceneCustomizeControls`, `CustomSceneSummary`, `customScene.ts`, `sceneCopy.ts`, `useOrganizerScene`, `organizerSceneKey`, and the four tests). `pluginSdkContext.test.ts` is deleted in Group 15 with the SDK revert.
  - [x] 9.3 Revert the API and types:
    - remove the scene kinds from `api/media.ts`;
    - remove the organizer calls and `SceneTarget` from `api/scenes.ts`, and return `SceneResponse` to phase-1 plus `is_user_scene: boolean` (R14);
    - update `test/fixtures/scenes.ts` with fully typed factories (no casts).
  - [x] 9.4 Revert components:
    - remove the dim and pads from `SceneView.tsx`;
    - remove the custom option, summary and actions from `ScenePicker.tsx`;
    - remove `GroupSceneSection`/`TermSceneSection`/`ScenePick` from `GroupEditView`, `GroupFormFields`, `TermEditForm`, `termDraft` and `AppDataContext`, so the callers render only `ScenePicker`;
    - revert `SettingsPage.tsx:232` (the default picker uses the public list);
    - remove the scene labels from `PhotoModerationCard.tsx`/`PhotosTab.tsx`.
  - [x] 9.5 Reduce `invalidateSceneQueries.ts` to the scene-bearing prefixes that still exist. Remove its `organizerSceneKey` import. It is repurposed in Group 10.
  - [x] 9.6 Revert the test hunks: `AppPage`, `GroupFormDescription`, `GroupVisualization`, `PhotoModerationCard`, `SceneView`, `ScenePicker`, `SettingsPage`, `TermEditForm`, `TermPage`, `ssrSafety`, `themeTokenUsage`. Reduce `GroupFormScene.test`/`TermEditFormScene.test` to the phase-1 picker cases (they are rewritten in Group 13).
  - [x] 9.7 Keep the `ModalSheet` `size` variant, the `trapFocus` and `UnsavedChangesDialog` fixes, `usePluginMessageHandler` `onSaveState`, the exported `GROUP_KEY` and `PluginMessageHandler.test` (AC24.6). Grep `src/frontend/src` for `SCENE_BACKGROUND`, `background_dim`, `ownerScene`, `organizer-scene` and `sceneCopy`, and expect zero hits.
  - [x] 9.8 Ensure the frontend removal tests pass:
    - run `npx vitest run` on the 3 tests from 9.1 plus every file changed in 9.6;
    - run `npm run typecheck` (0 errors, apart from plugin-SDK `target` uses, which are cleared in Group 15; record any remaining).

**Acceptance Criteria:**
- The 3 tests pass and the reverted test files pass
- The kept improvements are intact
- No phase-2 frontend identifiers remain, except the SDK context fields handled in Group 15

---

### Task Group 10: Frontend Scene API, Hooks and Routing Plumbing
**Dependencies:** 9
**Files to Modify:** `src/frontend/src/api/scenes.ts`, `src/frontend/src/api/settings.ts`, `src/frontend/src/hooks/myScenesKey.ts` (new), `src/frontend/src/hooks/useMyScenes.ts` (new), `src/frontend/src/hooks/useMyScene.ts` (new), `src/frontend/src/hooks/useAdminUserScenes.ts` (new), `src/frontend/src/features/scenes/invalidateSceneQueries.ts`, `src/frontend/src/features/scenes/sceneUsage.ts` (new), `src/frontend/src/routing/paths.ts`, `src/frontend/src/routing/reservedSlugs.ts`, `src/frontend/src/utils/appHelpers.ts`, `src/frontend/src/features/account/AccountView.tsx`, `src/frontend/src/plugins/host/usePluginMessageHandler.ts`, `src/frontend/src/plugins/host/PluginMessageHandler.ts`, `src/backend/app/organizations/slugs.py`, `src/backend/tests/test_organizations.py`, `src/frontend/src/test/sceneUsage.test.ts` (new), `src/frontend/src/test/useMyScenes.test.tsx` (new), `src/frontend/src/test/usePluginMessageHandler.test.tsx` (new), `src/frontend/src/test/PluginMessageHandler.test.ts`, `src/frontend/src/test/reservedSlugs.test.ts`, `src/frontend/src/test/proxy.test.ts`, `src/frontend/src/test/AccountView.test.tsx` (new), `src/frontend/src/test/routeManifest.test.ts`
**Estimated Steps:** 9

> Group 10 runs the backend test `test_organizations.py` (testcontainers, Docker). Never print secrets.

- [x] 10.0 Add the data layer, the shared usage strings and the route plumbing for the library (R20, R23, AC23.5)
  - [x] 10.1 Write 8 tests
    - `sceneUsage.test.ts`: `it.each` over the usage tag („Używana: 2 grupy, 1 termin”, a zero part omitted, „Nieużywana”) and the delete-confirm bodies (both kinds, one kind, unused), with 1/2/5 plural forms
    - `useMyScenes.test.tsx`: the list query key `["my-scenes"]`; `remove` awaits invalidation of the `my-scenes` prefix
    - `usePluginMessageHandler.test.tsx`: `forwards onRouteChange next to onSaveState`
    - `PluginMessageHandler.test.ts`: `/api/scenes/{uuid}/(background|avatar)` accepted at 15 MB JPEG/PNG/WebP; group/term scene paths rejected
    - `reservedSlugs.test.ts` and `test_organizations.py` parity: `scenes` is reserved on both stacks
    - `proxy.test.ts`: `/scenes`, `/scenes/new` and `/scenes/<id>` are protected
    - `AccountView.test.tsx`: the row „Moje sceny” after „Moje terminy” links to `/scenes`, with no meta
    - `routeManifest.test.ts`: the `View[]` path-helper list gains `"scenes"`
  - [x] 10.2 `api/scenes.ts` (AC20.1):
    - add the types `MySceneResponse`, `MySceneListResponse`, `SceneUsage`, `AdminUserSceneResponse` and `AdminUserScenePage`;
    - add the calls `getMyScenes`, `getMyScene`, `deleteMyScene`, `getAdminUserScenes(blocked, page)` and `setUserSceneBlocked(id, blocked)`.
    In `api/settings.ts`, add `max_user_scenes` to the settings types.
  - [x] 10.3 Hooks (AC20.2):
    - `hooks/myScenesKey.ts` is a leaf module (`MY_SCENES_KEY = "my-scenes"`);
    - `useMyScenes` returns the list plus a `remove` mutation that awaits invalidation, in the app-shaped return with a stable empty fallback;
    - `useMyScene(id)` reads `[MY_SCENES_KEY, id]`, enabled only with an id;
    - `useAdminUserScenes(blocked, page)` has a `setBlocked` mutation that invalidates its own prefix.
  - [x] 10.4 Repurpose `invalidateSceneQueries` to cover the prefixes `MY_SCENES_KEY`, `TERM_KEY`, `GROUP_ACCESS_KEY`, `GROUP_TERMS_KEY`, `ORGANIZATION_GROUP_TERMS_KEY`, `ORGANIZATION_LAYOUT_KEY`, `GROUP_KEY` and `SEARCH_KEY`, plus a silent panel `load`
  - [x] 10.5 Add `features/scenes/sceneUsage.ts` (a `.ts` module, not `.tsx`): `sceneUsageLabel(usage)`, `deleteConfirmBody(name, usage)` and the limit message (`limitMessage(count, max)` for the plural and limit-0 texts), all using `utils/plural.ts::pluralPl`
  - [x] 10.6 Routing:
    - in `routing/paths.ts`, add `"scenes"` to `View`, add `scenePath(id)` and `SCENE_NEW_PATH`, and add `"/scenes"` to `PROTECTED_PREFIXES`;
    - add `"scenes"` to `ACCOUNT_SUBVIEWS` in `utils/appHelpers.ts`;
    - add the `AccountView` row „Moje sceny” → `viewPath("scenes")` after „Moje terminy”;
    - reserve the slug `scenes` in `routing/reservedSlugs.ts` and `app/organizations/slugs.py`.
  - [x] 10.7 Plugin host:
    - `usePluginMessageHandler` forwards `onRouteChange`;
    - in `PluginMessageHandler.UPLOAD_IMAGE_RULES`, the group/term rule is replaced with `^/api/scenes/{UUID}/(background|avatar)$` (15 MB, JPEG/PNG/WebP), and the admin and events rules stay unchanged.
  - [x] 10.8 Run `npm run typecheck`
  - [x] 10.9 Ensure the plumbing tests pass:
    - run `npx vitest run src/test/sceneUsage.test.ts src/test/useMyScenes.test.tsx src/test/usePluginMessageHandler.test.tsx src/test/PluginMessageHandler.test.ts src/test/reservedSlugs.test.ts src/test/proxy.test.ts src/test/AccountView.test.tsx src/test/routeManifest.test.ts`;
    - run backend `tests/test_organizations.py`.

**Acceptance Criteria:**
- The 8 tests pass
- The slug parity holds on both stacks
- The upload allowlist accepts only own-scene paths for scene uploads

---

### Task Group 11: Scene Library Page `/scenes`
**Dependencies:** 10
**Files to Modify:** `src/frontend/src/features/scenes/SceneLibraryView.tsx` (new), `src/frontend/src/app/(public)/(panel)/scenes/page.tsx` (new), `src/frontend/src/app/(public)/(panel)/scenes/loading.tsx` (new), `src/frontend/src/app/(public)/(panel)/scenes/error.tsx` (new), `src/frontend/src/app/(public)/(panel)/scenes/not-found.tsx` (new), `src/frontend/src/test/SceneLibraryView.test.tsx` (new), `src/frontend/src/test/routeManifest.test.ts`, `src/frontend/src/test/panelPages.ts`
**Visual References:**
- mockup: analysis/design-context/mockups/moje-sceny-lista-scenes.html
  element: screen:scenes-library
  locator: phone panel main view (header „‹ Konto”/„Sceny”/intro, „Moje sceny” h2 with „3 z 20”, tile grid, „Systemowe” with category sub-headings) plus the empty-state and limit-reached panels
  acceptance: header order back link → h1 „Sceny” → intro „Twoje sceny możesz wybrać w każdej swojej grupie i terminie.”; „Moje sceny” h2 with counter „{n} z {max}”; first tile „＋ Nowa scena” linking to `/scenes/new`; tiles 4:5, 2-up on a phone with a 16 px gutter, showing `SceneAvatar`, a bold name, the seat meta („ + reszta {rest}” when rest > 0) and the usage tag; „Systemowe” h2 plus the line „Sceny przygotowane przez administratora. Możesz je wybrać w grupie.” and category sub-headings in `SCENE_CATEGORY_LABELS` order; the empty state shows the info box and the primary „＋ Nowa scena”; the limit state shows a warn box and an `aria-disabled` „＋ Nowa scena”
- mockup: analysis/design-context/mockups/moje-sceny-lista-scenes.html
  element: component:scene-usage-tag
  locator: `.tag.used` on own tiles
  acceptance: the text comes from `sceneUsage.ts` („Używana: {g} {grupa|grupy|grup}, {t} {termin|terminy|terminów}”, a zero part omitted, „Nieużywana” in the grey variant)
- mockup: analysis/design-context/mockups/moje-sceny-lista-scenes.html
  element: component:scene-blocked-tag
  locator: `.tile.blocked` and `.tag.block`
  acceptance: a blocked tile is greyed and shows the tag „Zablokowana przez administratora” in place of the usage tag, and it still links to `/scenes/<id>`
**Estimated Steps:** 6

- [x] 11.0 Build the native `/scenes` list (R18, AC23.4)
  - [x] 11.1 Write 7 tests in `SceneLibraryView.test.tsx` (`renderWithRoute`, `createQueryWrapper`, `../api/scenes` mocked, typed fixtures)
    - `renders header, Moje sceny counter and Systemowe sections`
    - `own tile shows usage tag with plurals and links to /scenes/<id>`
    - `blocked tile is greyed with Zablokowana przez administratora`
    - `empty state shows info box and primary Nowa scena`
    - `limit state shows warning and aria-disabled Nowa scena with aria-describedby and guarded click`
    - `limit 0 shows the disabled-creation message`
    - `Systemowe groups published templates by category in label order` and `load error shows the problem message`
  - [x] 11.2 Build `SceneLibraryView.tsx`, modelled on `PlacesView`:
    - the header with `Link` „‹ Konto” to `/account`;
    - the own section from `useMyScenes`, using `sceneUsage.ts` for the tags and limit text;
    - the system section from `useSceneTemplates`;
    - Tailwind with the existing tokens.
    No helpers are exported from the `.tsx` file.
  - [x] 11.3 Loading and error use the existing panel patterns, and the error shows the `extractProblemMessage` text (AC18.7)
  - [x] 11.4 Add thin route files `scenes/page.tsx`, `loading.tsx`, `error.tsx` and `not-found.tsx` following `places/`
  - [x] 11.5 Add `/scenes` to `routeManifest.test.ts` PANEL and to `panelPages.ts`
  - [x] 11.6 Ensure the library tests pass: run `npx vitest run src/test/SceneLibraryView.test.tsx src/test/routeManifest.test.ts src/test/panelPages.test.ts`

**Acceptance Criteria:**
- The 7 tests pass
- The page matches each `acceptance` criterion of `screen:scenes-library`, `component:scene-usage-tag` and `component:scene-blocked-tag`

---

### Task Group 12: Scene Editor Host Page `/scenes/new` and `/scenes/[id]`
**Dependencies:** 10
**Files to Modify:** `src/frontend/src/features/scenes/SceneEditorPage.tsx` (new), `src/frontend/src/features/scenes/sceneEditorViewState.ts` (new), `src/frontend/src/app/(public)/(panel)/scenes/new/page.tsx` (new), `src/frontend/src/app/(public)/(panel)/scenes/[id]/page.tsx` (new), `src/frontend/src/features/panel/AppPage.tsx`, `src/frontend/src/test/SceneEditorPage.test.tsx` (new), `src/frontend/src/test/sceneEditorViewState.test.ts` (new), `src/frontend/src/test/AppPage.test.tsx`, `src/frontend/src/test/routeManifest.test.ts`, `src/frontend/src/test/panelPages.ts`
**Visual References:**
- mockup: analysis/design-context/mockups/kreator-sceny-scenes-new-i-scenes-id.html
  element: screen:scene-editor-page
  locator: the host top bar (`.topbar`, with „‹ Sceny”, the name, the save dot/status and „Usuń scenę” `.danger`), the full-height iframe area below it, and the delete-confirm dialog with usage counts. The plugin side groups and phone tabs are covered by Group 15.
  acceptance: top-bar order „‹ Sceny” → bold name („Nowa scena” until an id exists) → `role="status"` showing „Zapisywanie…”, „Nie zapisano” or „Zapisano” → small danger „Usuń scenę” (`aria-disabled` with no id or while saving); the iframe fills the remaining height with no panel padding; the confirm is titled „Usunąć scenę?” with the buttons „Anuluj”/„Usuń scenę” and the usage body from `sceneUsage.ts`
- mockup: analysis/design-context/mockups/moje-sceny-lista-scenes.html
  element: component:scene-blocked-tag
  locator: `.tag.block`, reused on the blocked card
  acceptance: a scene blocked at load shows the card with the tag „Zablokowana przez administratora” and the AC19.7 text, no iframe, and the top-bar delete stays enabled
**Estimated Steps:** 8

- [x] 12.0 Host the plugin editor as a full panel page with route adoption, a guard and delete (R19)
  - [x] 12.1 Write 8 tests
    - `sceneEditorViewState.test.ts`, `it.each`:
      - new + no id → editor;
      - new + adopted id + pending → editor;
      - adopted id + refetching → editor;
      - adopted id + transient error → editor;
      - adopted id + loaded blocked → blocked;
      - direct id + pending → loading;
      - direct id + 404 → notFound;
      - deleted → never notFound;
      - no `scene.editor` point → noEditor.
    - `SceneEditorPage.test.tsx`:
      - `frames /mine/<id> for a direct id and /mine/new for /scenes/new`;
      - `reported /mine/<uuid> mirrors via replaceAddress, iframe node is the same and path stays /mine/new`;
      - `registers exactly one message listener`;
      - `navigation guard blocks while saving or failed and shows UnsavedChangesDialog copy`;
      - `delete confirm shows counts, DELETE → removeQueries → replace /scenes, not-found never renders, deleted id never refetched`;
      - `blocked scene renders card and no iframe`;
      - `404 renders not-found`.
    - `AppPage.test.tsx`: `/scenes/new` and `/scenes/:id` render unpadded and full height, while `/scenes` stays padded.
  - [x] 12.2 Build `sceneEditorViewState.ts`, a pure `resolveSceneEditorView()` → `loading | notFound | blocked | noEditor | editor`, sticky `editor` for an adopted id (AC19.3a)
  - [x] 12.3 Build `SceneEditorPage.tsx` (one component for both routes):
    - the first `scene.editor` point is resolved via `usePlugins`/`resolveExtensionPoints`;
    - the frame path is computed once from the initial route and held in a ref;
    - `PluginFrame` uses `contextType=SCENE_EDITOR` and the title „Kreator sceny”;
    - there is exactly one `usePluginMessageHandler`, with `onSaveState` and `onRouteChange` → `replaceAddress(scenePath(uuid))`.
    Use `SceneEditorModal` from 514546b (`git show`) only as a model.
  - [x] 12.4 Save status and guard:
    - „Zapisano” appears after the first saving → idle transition;
    - `useNavigationGuard(() => saveState !== "idle")` with `UnsavedChangesDialog` and the AC19.4 copy, plus a document-leave guard;
    - invalidate `my-scenes` on every saving → idle;
    - call `invalidateSceneQueries` on unmount unless the scene was deleted.
  - [x] 12.5 Delete („Usuń scenę”):
    - refetch `useMyScene(id)`, then open `ConfirmDeleteDialog` (`tone` danger) with `sceneUsage.deleteConfirmBody`, keeping any error inline;
    - on confirm: `deleteMyScene` → mark deleted (disables the query) → `removeQueries({queryKey: [MY_SCENES_KEY, id], exact: true})` → navigate with `replace` to `/scenes` → `invalidateSceneQueries` (not awaited) (AC19.6).
  - [x] 12.6 Other views:
    - blocked → card (AC19.7);
    - 404 → `notFound` from the routing facade;
    - no point → „Kreator scen jest chwilowo niedostępny.”
  - [x] 12.7 Wiring:
    - add the thin route files `scenes/new/page.tsx` and `scenes/[id]/page.tsx`;
    - add the `PanelSection` full-height exception for `/scenes/new` and `/scenes/:id` in `AppPage.tsx`;
    - add both routes to `routeManifest.test.ts` PANEL and to `panelPages.ts`.
  - [x] 12.8 Ensure the editor host tests pass: run `npx vitest run src/test/sceneEditorViewState.test.ts src/test/SceneEditorPage.test.tsx src/test/AppPage.test.tsx src/test/routeManifest.test.ts src/test/panelPages.test.ts`

**Acceptance Criteria:**
- The 8 tests pass
- The iframe is never remounted after `/scenes/new`, so there is a single draft
- The page matches each `acceptance` criterion of `screen:scene-editor-page` (host part) and `component:scene-blocked-tag`

---

### Task Group 13: Scene Picker with „Moje sceny” and „Systemowe”
**Dependencies:** 10
**Files to Modify:** `src/frontend/src/features/scenes/ScenePicker.tsx`, `src/frontend/src/features/panel/AppDataContext.tsx`, `src/frontend/src/features/groups/GroupEditView.tsx`, `src/frontend/src/features/terms/TermEditForm.tsx`, `src/frontend/src/test/ScenePicker.test.tsx`, `src/frontend/src/test/GroupFormScene.test.tsx`, `src/frontend/src/test/TermEditFormScene.test.tsx`, `src/frontend/src/test/AddTermViewAttendancePoints.test.tsx`, `src/frontend/src/test/FirstTermStepperOrganizer.test.tsx`, `src/frontend/src/test/GroupFormDescription.test.tsx`, `src/frontend/src/test/PaymentForms.test.tsx`, `src/frontend/src/test/TermEditForm.test.tsx`, `src/frontend/src/test/AppPage.test.tsx`
**Visual References:**
- mockup: analysis/design-context/mockups/wyb-r-sceny-w-grupie-i-terminie-moje-systemowe.html
  element: screen:scene-picker-sections
  locator: the group „Scena spotkań” picker and the term „Wygląd spotkania” picker (first option, „Moje sceny” heading and tiles, „＋ Utwórz własną scenę” link, „Systemowe · {kategoria}” headings), plus the co-organizer foreign-scene tile with its tag and note. The „Odrzucić zmiany?” dialog is intentionally NOT built (owner decision).
  acceptance: order is first option (unchanged copy) → „Moje sceny” (own non-blocked scenes) → link „＋ Utwórz własną scenę” to `/scenes/new` → „Systemowe · {kategoria}” sections; the foreign current scene is shown selected at the top of „Moje sceny” with the tag „Scena innego organizatora” and the note „Możesz ją zostawić albo wybrać inną. Nie możesz jej edytować ani użyć w innych grupach.”; titles „Scena spotkań”/„Wygląd spotkania” are unchanged
- mockup: analysis/design-context/mockups/moje-sceny-lista-scenes.html
  element: component:scene-blocked-tag
  locator: `.tile.blocked` and `.tag.block` styling, reused in the picker
  acceptance: an own blocked current value shows greyed with „Zablokowana przez administratora” and is selectable only while it is the value; blocked own scenes are hidden otherwise
**Estimated Steps:** 7

- [x] 13.0 Show own and system scenes in the group and term pickers, with the create link and persistent drafts (R21)
  - [x] 13.1 Write 8 tests
    - `ScenePicker.test.tsx`:
      - `section order: first option, Moje sceny, link, Systemowe · category`;
      - `two radiogroups share one value with exactly one aria-checked and the link outside both (closest('[role=radiogroup]') is null), roving tab stops per group`;
      - `link points to /scenes/new and opens no dialog`;
      - `foreign current user scene shows selected with tag and note`;
      - `own blocked current scene greyed and selectable only as value; blocked own scenes hidden otherwise`;
      - `unpublished badge only for non-user scenes; resolved-differs case reads Scena niedostępna`.
    - `GroupFormScene.test.tsx`: `picking a Moje sceny tile sends its id`; `following the link keeps the editGroupForm draft after remount`
    - `TermEditFormScene.test.tsx`: `picking an own scene sends its id; termEdit draft survives the link round trip`
  - [x] 13.2 Restructure `ScenePicker.tsx` into two `role="radiogroup"` containers:
    - (1) the first option plus „Moje sceny” from `useMyScenes`;
    - (2) „Systemowe” with non-interactive category sub-headings.
    The `Link` sits between them. Each group is labelled by the title plus its heading (`aria-labelledby`), with its own roving tabindex, and exactly one option is checked.
  - [x] 13.3 Current-value cases (AC21.3–AC21.4):
    - own blocked → greyed with the tag;
    - foreign (`saved.scene.id === saved.scene_template_id && is_user_scene`) → a synthetic selected option built from `saved.scene`, with the tag and note;
    - resolved differs → „Scena niedostępna” with no avatar;
    - a non-user unpublished scene keeps the phase-1 badge.
  - [x] 13.4 Draft survival (AC21.2a): check that `editGroupForm`/`editingGroupId`, `termEdit`, `termDraft` and `firstTermDraft` in `AppDataContext` survive following the link (no `leaving` cleanup on navigation). Change `AppDataContext`, `GroupEditView` or `TermEditForm` only where a draft is dropped on unmount today. `AddTermView`/`FirstTermStepperOrganizer` are verify-only.
  - [x] 13.5 Add `getMyScenes` to the `../api/scenes` mocks in every test that renders the picker (`AddTermViewAttendancePoints`, `FirstTermStepperOrganizer`, `GroupFormDescription`, `PaymentForms`, `TermEditForm`, `AppPage`), as plain functions that survive `vi.resetAllMocks()`
  - [x] 13.6 Run `npm run typecheck`
  - [x] 13.7 Ensure the picker tests pass: run `npx vitest run src/test/ScenePicker.test.tsx src/test/GroupFormScene.test.tsx src/test/TermEditFormScene.test.tsx` plus the six mock-updated files

**Acceptance Criteria:**
- The 8 tests pass
- The picker matches each `acceptance` criterion of `screen:scene-picker-sections` and `component:scene-blocked-tag`
- Drafts survive the link round trip

---

### Task Group 14: Admin User-Scenes Page and Settings Limit Field
**Dependencies:** 10
**Files to Modify:** `src/frontend/src/features/admin/UserScenesPage.tsx` (new), `src/frontend/src/app/admin/(shell)/user-scenes/page.tsx` (new), `src/frontend/src/components/layout/Sidebar.tsx`, `src/frontend/src/components/layout/MobileDrawer.tsx`, `src/frontend/src/features/admin/SettingsPage.tsx`, `src/frontend/src/features/admin/settingsForm.ts`, `src/frontend/src/test/UserScenesPage.test.tsx` (new), `src/frontend/src/test/SettingsPage.test.tsx`, `src/frontend/src/test/Sidebar.test.tsx`, `src/frontend/src/test/MobileDrawer.test.tsx`, `src/frontend/src/test/routeManifest.test.ts`
**Visual References:**
- mockup: analysis/design-context/mockups/admin-sceny-u-ytkownik-w-z-blokowaniem.html
  element: screen:admin-user-scenes
  locator: the admin shell nav (Dashboard…Settings, then User scenes), the page heading and description, the filter buttons, the table, and the block confirm dialog
  acceptance: nav entry „User scenes” after „Settings” (admin only); heading „User scenes” plus the description line; filters „All (n)”/„Active (n)”/„Blocked (n)” with `aria-pressed`; `AdminTable` columns thumbnail, Scene (name plus „Rola: {role}”), Owner, Used in („2 groups, 1 term”/„—”), Created `YYYY-MM-DD`, Status badge Active/Blocked, and actions; „Block” opens the Chakra `ConfirmDialog` „Block this scene?” with the AC16.2 bodies and Cancel/Block buttons; „Unblock” applies at once; `Pagination`
- mockup: analysis/design-context/mockups/admin-ustawienie-limitu-scen.html
  element: screen:admin-settings-scene-limit
  locator: the `/admin/settings` form after the Meeting avatar block
  acceptance: the field „Limit scen na użytkownika” is styled like Max featured items and placed after the meeting-avatar block; `type="text" inputMode="numeric" pattern="[0-9]*"`; the AC17.2 help text; an inline `role="alert"` error with `aria-invalid`/`aria-describedby`; Save disabled while invalid; the default-scene help says only system scenes can be the default
**Estimated Steps:** 7

- [x] 14.0 Build the admin user-scenes list and the per-user limit field (R16, R17)
  - [x] 14.1 Write 8 tests
    - `UserScenesPage.test.tsx`:
      - `renders heading, description and filters with counts (aria-pressed)`;
      - `table row shows name, role, owner, usage, date and status`;
      - `Block opens confirm with usage body, confirm calls setUserSceneBlocked(true)`;
      - `zero-usage confirm body`;
      - `Unblock applies at once`.
    - `SettingsPage.test.tsx`: `limit field parses, shows inline error and disables submit when invalid`; `submits max_user_scenes`
    - `Sidebar.test.tsx`/`MobileDrawer.test.tsx`: `User scenes nav entry after Settings for admins`
  - [x] 14.2 Build `UserScenesPage.tsx` (English, Chakra), modelled on `PhotoModerationPage`, using `useAdminUserScenes`, `AdminTable`, `SceneAvatar`, `Pagination` and `EmptyState`. The „Used in” text is English, built inline in the component, not exported.
  - [x] 14.3 Add the route file `app/admin/(shell)/user-scenes/page.tsx` and add `/admin/user-scenes` to the `routeManifest.test.ts` ADMIN list
  - [x] 14.4 Add the nav entry „User scenes” after „Settings” in `Sidebar.tsx` and `MobileDrawer.tsx`
  - [x] 14.5 Settings form:
    - `parseMaxUserScenes` in `settingsForm.ts` (null/number/undefined, mirroring `parseMaxFeaturedItems`);
    - the field after the meeting-avatar block with the help text;
    - the default-scene help text updated (AC17.4).
  - [x] 14.6 Run `npm run typecheck` and `npx eslint` on the changed files
  - [x] 14.7 Ensure the admin UI tests pass: run `npx vitest run src/test/UserScenesPage.test.tsx src/test/SettingsPage.test.tsx src/test/Sidebar.test.tsx src/test/MobileDrawer.test.tsx src/test/routeManifest.test.ts`

**Acceptance Criteria:**
- The 8 tests pass
- The pages match each `acceptance` criterion of `screen:admin-user-scenes` and `screen:admin-settings-scene-limit`

---

### Task Group 15: Scenes Plugin Own-Scene Mode, SDK Context and nginx
**Dependencies:** 9
**Files to Modify:** `plugins/scenes/src/pages/CustomizePage.tsx` (delete), `plugins/scenes/src/test/CustomizePage.test.tsx` (delete), `plugins/scenes/src/test/ownerScene.ts` (delete), `plugins/scenes/src/pages/OwnSceneNewPage.tsx` (new), `plugins/scenes/src/pages/TemplateEditPage.tsx`, `plugins/scenes/src/main.tsx`, `plugins/scenes/src/domain.ts`, `plugins/scenes/src/components/Stage.tsx`, `plugins/scenes/src/components/SceneEditor.tsx`, `plugins/scenes/src/components/BackgroundSection.tsx`, `plugins/scenes/src/components/AvatarSection.tsx`, `plugins/scenes/src/styles.css`, `plugins/scenes/vite.config.ts`, `plugins/scenes/manifest.json`, `plugins/scenes/src/test/OwnSceneNewPage.test.tsx` (new), `plugins/scenes/src/test/TemplateEditPageOwnMode.test.tsx` (new), `plugins/scenes/src/test/BackgroundSection.test.tsx`, `plugins/scenes/src/test/SceneEditor.test.tsx`, `plugins/sdk.ts`, `src/frontend/src/plugin-sdk/types.ts`, `src/frontend/src/plugin-sdk/context.ts`, `src/frontend/src/test/pluginSdkContext.test.ts` (delete), `src/frontend/nginx.conf`, `src/frontend/nginx.Dockerfile`
**Visual References:**
- mockup: analysis/design-context/mockups/kreator-sceny-scenes-new-i-scenes-id.html
  element: screen:scene-editor-page
  locator: the iframe content (the desktop stage on the left, the side groups „Dane sceny”, „Układ”, „Tło” and „Awatar sceny”) and the phone tabs „Układ/Tło/Awatar/Dane”
  acceptance: own mode shows no back link or `h1`; the „Dane sceny” group holds Nazwa, Kategoria, Rola organizatora and the hint „Nazwa i rola są sprawdzane jak inne teksty w aplikacji.”; „Układ” holds `SceneEditor`; „Tło” holds „Zmień tło”/„Wgraj tło”, „Powiększenie”, the hint „JPG, PNG lub WebP, do 15 MB.” and the „Ciemne tło” switch; „Awatar sceny” holds „Wgraj awatar”/„Użyj tła sceny”; „Kolejność” and „Opublikowany” are hidden; on a phone the tabs read Układ, Tło, Awatar, Dane; the status message appears only on error or conflict
**Estimated Steps:** 10

> Group 15 changes deploy configuration (nginx). Never print secrets.

- [x] 15.0 Add `/mine/new` and `/mine/:id`, remove `/customize`, revert the SDK context and retarget nginx (R22, AC23.6, AC23.7, AC24.7)
  - [x] 15.1 Write 8 tests
    - `OwnSceneNewPage.test.tsx`:
      - `POSTs /api/scenes exactly once under StrictMode`;
      - `navigates replace to /mine/<id>`;
      - `409 shows server message in role=alert without retry and reports idle`;
      - `other error shows Nie udało się utworzyć sceny. with Spróbuj ponownie`.
    - `TemplateEditPageOwnMode.test.tsx`:
      - `own mode hides Kolejność/Opublikowany and back link, shows the four groups`;
      - `phone width shows Układ/Tło/Awatar/Dane tabs`;
      - `blocked scene shows the blocked message and no editor`.
    - `BackgroundSection.test.tsx`: updated without status or dim; `SceneEditor.test.tsx`: updated without dim.
  - [x] 15.2 Delete `CustomizePage.tsx`, `test/CustomizePage.test.tsx` and `test/ownerScene.ts`. Remove `/customize` from `main.tsx` and add `/mine/new` and `/mine/:id`.
  - [x] 15.3 `domain.ts` (AC22.4):
    - add `OwnScene`, `getOwnScene`, `createOwnScene` and `ownSceneAutosave(id)` (PUT `/api/scenes/{id}`, upload `/api/scenes/{id}/{slot}`, clear DELETE `/api/scenes/{id}/avatar`, `tokenOf` = `updated_at`, and `afterMedia` resets the fit after a background change);
    - remove the organizer types and functions plus `OwnerSceneTemplate` and `MESSAGES.sceneLoadFailed`;
    - add `MESSAGES.createFailed` („Nie udało się utworzyć sceny.”).
  - [x] 15.4 `OwnSceneNewPage.tsx`:
    - `saveState("saving")`;
    - a ref-guarded POST with `{name: "Nowa scena", category: "BASIC", layout: defaultLayout()}`;
    - `navigate('/mine/<id>', {replace: true})`;
    - a 409 shows an alert and reports idle;
    - other errors offer a retry.
  - [x] 15.5 Parameterise `TemplateEditPage` by a mode object (loader, adapter, visible fields):
    - own mode has the grouped sections, the phone `section-tabs`/`tab-hidden` pattern moved from `CustomizePage`, and the status only on error or conflict;
    - a blocked load shows the message and no editor;
    - admin mode stays unchanged;
    - `useSceneAutosave` stays unchanged.
  - [x] 15.6 Remove the dim, the seat pads and the moderation status from `Stage.tsx`, `SceneEditor.tsx` and `BackgroundSection.tsx`, and remove `ModerationTag`/`status` and the „Odrzucone”/„W weryfikacji” copy from `AvatarSection.tsx`. In `styles.css`, remove the dim, moderation and media-status rules and keep `section-tabs`/`tab-hidden`. Remove the `sceneCopy.ts` mention from the `vite.config.ts` comment. Keep `FitControls`.
  - [x] 15.7 Set `manifest.json` `scene.editor` to `{"type": "scene.editor", "label": "Scena", "path": "/mine", "priority": 50}`, with `menu.main` unchanged
  - [x] 15.8 SDK context (AC23.7):
    - remove `target`/`id` from `plugins/sdk.ts`, `src/frontend/src/plugin-sdk/types.ts` and `plugin-sdk/context.ts`;
    - delete `src/frontend/src/test/pluginSdkContext.test.ts`;
    - keep `scene.editor` in `ExtensionPointType` and in the `PluginFrame` prefix map.
  - [x] 15.9 nginx (AC23.6):
    - retarget `scene_uploads` (6 r/min, burst 6) to `location ~ ^/api/scenes/[^/]+/(background|avatar)$` with the rate limit, the 429 envelope and `client_max_body_size 16m`, and no extra timeouts;
    - remove the two `/api/(groups|terms)/…/scene` locations and their 120 s timeouts;
    - make `nginx.Dockerfile` copy only `sceneLayout.ts`.
    Verify the syntax by inspection, or with `docker run --rm -v … nginx -t` without printing any environment.
  - [x] 15.10 Ensure the plugin tests pass:
    - in `plugins/scenes`, run `npx vitest run src/test/OwnSceneNewPage.test.tsx src/test/TemplateEditPageOwnMode.test.tsx src/test/BackgroundSection.test.tsx src/test/SceneEditor.test.tsx src/test/useSceneAutosave.test.ts`, then `npx tsc -b` and `npx vite build`;
    - in `src/frontend`, run `npm run build:sdk` and `npm run typecheck`.

**Acceptance Criteria:**
- The 8 tests pass, and the plugin `tsc -b` and `vite build` succeed
- `build:sdk` succeeds
- Own mode matches each `acceptance` criterion of `screen:scene-editor-page` (plugin part)
- No `/customize`, `ownerScene`, `ModerationTag` or SDK `target` remains

---

### Task Group 16: Documentation and Standards
**Dependencies:** 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15
**Files to Modify:** `.maister/docs/project/architecture.md`, `.maister/docs/INDEX.md`, `CHANGELOG.md`, `plugins/CLAUDE.md`, `docs/feature-sceny-grupy.md`, `.maister/docs/standards/backend/models.md`, `.maister/docs/standards/backend/queries.md`, `.maister/docs/standards/frontend/components.md`, `.maister/docs/standards/frontend/data-fetching.md`, `.maister/docs/standards/global/error-handling.md`
**Estimated Steps:** 7

- [x] 16.0 Replace the phase-2 documentation with the library and add the 0119 runbook (R3.3, R25)
  - [x] 16.1 Write 2 verification checks (grep, recorded in the work log)
    - Check A: no `custom_layout`, `background_dim`, `organizer-scene`, `/customize`, `0120` or „Dostosuj” scene text remains in `architecture.md`, `INDEX.md`, `CHANGELOG.md`, `plugins/CLAUDE.md` or `docs/feature-sceny-grupy.md`
    - Check B: `architecture.md` contains the 0119 runbook headings (dump, slug query, deploy together, manifest PUT, no image-only rollback, guard count, refused downgrade with recovery)
  - [x] 16.2 `architecture.md`:
    - replace the phase-2 text (around lines 142, 586, 593, 595, 599–615 and 1129–1140) with the library: the owner column, blocking, rows 85–87, the user API, the detach FKs and partial indexes, `max_user_scenes`, the panel host `/scenes`, and the extra ACLs (`users_acl`, `moderation_acl`, `party_acl`, `groups_acl` Core refs);
    - add the 0119 runbook (AC3.3) and the dev-DB detection and transition notes (AC3.1–AC3.2).
  - [x] 16.3 Rewrite the scenes part of the `INDEX.md` architecture summary. In `CHANGELOG.md` Unreleased, replace the phase-2 entries with the library entry.
  - [x] 16.4 In `plugins/CLAUDE.md`, describe `scene.editor` as the own-scene editor at `/mine`, with no context fields. In `docs/feature-sceny-grupy.md`, rewrite §10–12.
  - [x] 16.5 Standards (AC25.3):
    - in `models.md`, drop "Second Editor of a Row";
    - in `queries.md`, rewrite "Scene Rows Select Both Column Sets" and add the scene-create cap lock to the party-lock examples;
    - in `components.md`, the shared-code list keeps only `sceneLayout.ts`;
    - in `data-fetching.md`, the leaf-module example becomes `hooks/myScenesKey.ts`;
    - in `error-handling.md`, drop "scene routes: 120 s";
    - update the matching `INDEX.md` summaries.
  - [x] 16.6 Check that the runbook numbers (`0118`, `0119`, rows 85–87) and the Polish strings match the spec
  - [x] 16.7 Run checks A and B. Both must pass.

**Acceptance Criteria:**
- Both checks pass
- The docs describe only the library, and the runbook covers every AC3.3 item

---

### Task Group 17: Test Review & Gap Analysis
**Dependencies:** 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16
**Files to Modify:** `src/backend/tests/test_user_scene_*.py`, `src/backend/tests/test_user_scenes_api.py`, `src/frontend/src/test/Scene*.test.tsx`, `src/frontend/src/test/sceneEditorViewState.test.ts`, `src/frontend/src/test/UserScenesPage.test.tsx`, `plugins/scenes/src/test/*.test.tsx`

> Runs the full backend suite (testcontainers, Docker). Never print secrets.

- [x] 17.0 Review the feature tests, close critical gaps and compare the full suites with the baselines
  - [x] 17.1 Review the tests from Groups 2–15 (about 95–100) against the spec's Testing Approach list, and mark any listed case that is missing
  - [x] 17.2 Analyse gaps for this feature only. Likely candidates:
    - the picker → `/scenes/new` → back round trip as a single flow;
    - an own scene renders on the public term page;
    - the unpublished-system current-id path after the revert;
    - the AC24.8 grep as a test, if cheap.
  - [x] 17.3 Write up to 10 additional strategic tests
  - [x] 17.4 Run the feature tests, then the full suites against the baselines:
    - backend `uv run --no-sync python -m pytest` (baseline: 2 known failures), `mypy app` (15) and `ruff check .` (34);
    - frontend `npx vitest run` (baseline: 49 failures in 11 files; compare by file and name, since deleted phase-2 tests may lower the count), `npm run typecheck` (0) and `npx eslint .` (39);
    - plugin `npx vitest run`, `npx tsc -b` and `npx vite build` (all green).
    Report any new failure with its file.
  - [x] 17.5 Run the AC24.8 grep over `src/` and `plugins/scenes/src` for every listed identifier (docs and `.maister/tasks` exempt). Expect zero hits.

**Acceptance Criteria:**
- All feature tests pass, and at most 10 tests are added
- No new failures vs the baselines, with the budget suites unchanged
- The AC24.8 grep is clean

## Execution Order

1. Group 1: Dev-DB Transition (7 steps, manual, user confirmation)
2. Group 2: Backend Phase-2 Removal (10 steps, depends on 1)
3. Group 3: Migration 0119 and Models (7 steps, depends on 2)
4. Group 4: Scene Read Side and System Scope (7 steps, depends on 3)
5. Group 5: User Scene API — CRUD (9 steps, depends on 4)
6. Group 6: User Scene Images and Delete (6 steps, depends on 5)
7. Group 7: Owner-Aware Assignability (7 steps, depends on 6)
8. Group 8: Admin User-Scenes API and Settings Limit (7 steps, depends on 6)
9. Group 9: Frontend Phase-2 Removal (8 steps, depends on 1)
10. Group 10: Frontend API, Hooks and Routing (9 steps, depends on 9)
11. Group 11: Scene Library Page (6 steps, depends on 10)
12. Group 12: Scene Editor Host Page (8 steps, depends on 10)
13. Group 13: Scene Picker Sections (7 steps, depends on 10)
14. Group 14: Admin User-Scenes Page and Settings Field (7 steps, depends on 10)
15. Group 15: Plugin Own-Scene Mode, SDK Context and nginx (10 steps, depends on 9)
16. Group 16: Documentation and Standards (7 steps, depends on 2–15)
17. Group 17: Test Review & Gap Analysis (5 steps, depends on all)

## Standards Compliance

Follow the standards in `.maister/docs/standards/`:
- `global/`:
  - error-handling (`mapped_transaction_conflicts`, bounded storage I/O);
  - validation (Polish 400s, the integer-input pattern);
  - minimal-implementation (no `blocked_by`, reason or startup check);
  - conventions, coding-style and commenting.
- `backend/`:
  - migrations (explicit names, `SET LOCAL lock_timeout`, concurrent indexes in `autocommit_block`, guarded downgrade with recovery, downgrade-then-upgrade test);
  - models (plain FK ids across modules, naive UTC, `updated_at` token);
  - queries (party `FOR NO KEY UPDATE`, correlated subqueries, `count_queries`, compile-with-linting test);
  - security (matrix rows plus `require_any`, owner from the principal, 404 before 403);
  - api (storage URLs built in the service layer).
- `frontend/`:
  - components (thin route files, `resolve…View()` in `*ViewState.ts`, the routing facade only, no helpers from `.tsx`);
  - data-fetching (hooks in `src/hooks`, leaf key module, awaited prefix invalidation);
  - accessibility (`ConfirmDeleteDialog`, `aria-disabled` + `aria-describedby`, `useNavigationGuard`, radiogroups);
  - css and responsive.
- `testing/`:
  - backend-testing (flat files, camelCase names, `finally` cleanup and head restore);
  - frontend-testing (`renderWithRoute`, `createQueryWrapper`, typed fixtures, explicit vitest imports).

## Notes

- Test-driven: each group starts with its 2–8 tests (Groups 1 and 16 use verification checks).
- Run incrementally: only the group's tests plus the named budget/guard suites, never the entire suite before Group 17.
- Mark progress: check off the steps as they are completed.
- Reuse first: `_set_media`/`clear_avatar`, `effective_template_id`, `scene_columns`, `PlacesView`, `PhotoModerationPage`, `TemplateEditPage`, `SceneAutosaveAdapter` and `pluralPl`.
- No git commits, and never print secrets.
- Task-system items could not be created: `TaskCreate`/`TaskUpdate` are not available in this planner session. The markdown checkboxes and the HTML progress markers are the tracking source.
