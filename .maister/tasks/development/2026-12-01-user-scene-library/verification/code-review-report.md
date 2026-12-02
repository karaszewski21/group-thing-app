# Code Review Report

**Date**: 2026-12-01
**Path**: uncommitted working tree vs HEAD 14bdc5a (`feature/group-scenes`): `src/backend` (app/scenes, app/groups, app/settings, alembic 0119_user_scene_library, tests), `src/frontend` (scenes/admin/settings/routing/plugin host, nginx), `plugins/scenes`, `plugins/sdk.ts`
**Scope**: all (quality, security, performance, best practices), focused on the areas named in the request
**Status**: ⚠️ Issues Found (no critical issues)

## TL;DR
- The authorization model is sound. Rows 85–87 sit before row 69 in the required order with no `mcp:*` scopes. Every `/api/scenes/{id}` route takes its owner from the principal and answers the same 404 for a missing, system or foreign id. The delete loads the row with an owner filter **before** taking any lock, and admin, public and settings paths are system-only. Public shapes expose only `is_user_scene`, never the owner.
- The lock orders match the spec:
  - create: party `FOR NO KEY UPDATE`, then the count;
  - delete: groups, then terms (`ORDER BY id`, `FOR NO KEY UPDATE`), then the template `FOR UPDATE`;
  - saves: their own row, then the template `FOR SHARE`, inside `mapped_transaction_conflicts`.

  The blocked fall-through is a correlated alias subquery inside `effective_template_id` and adds no statements.
- The 47 new backend tests (`test_user_scene*`) and the 83 scene-related frontend tests pass locally.
- **0 critical, 3 warnings, 10 info.** The warnings:
  1. Migration 0119 cannot be re-run after a failure inside its `autocommit_block()`, although the docstring and the runbook say a rerun recovers.
  2. Group and term saves run the text classifier while holding the row and template locks.
  3. The upload and update paths keep a DB transaction and connection open across image processing, storage I/O and the classifier. Every logged-in user can now reach these paths.

## Key Decisions (verified in code)
- **Scope-parameterised service** (`SYSTEM` / `USER` / party id) in `app/scenes/service.py:119-124`. The admin routes pass `SYSTEM`, the user routes pass the caller's party, and the admin block passes `USER`. `SceneTemplateNotFound` picks the Polish message by scope.
- **Owner-aware assignability** in `app/scenes/queries.py:157-182`: `(system AND published) OR (own AND NOT blocked) OR id = current`, with the template locked `FOR SHARE`. A vanished id returns `False`, which becomes a 400.
- **Blocked fall-through** in `app/scenes/queries.py:44-64`: `correlate_except(assigned)` over a dedicated alias, so it never binds to the outer joined `SceneTemplate`. The admin default subquery stays last and unwrapped.
- **Storage I/O outside row locks** in `service._set_media` (`service.py:297-347`): put files, then lock only for the key swap and stage the old prefix in the outbox. New files are deleted on failure, including when a concurrent delete wins (`_lock` 404 → `except` → delete).
- **The delete stages one `OBJECTS_DELETE` row** for both prefixes, and the FKs `ON DELETE SET NULL` detach the groups and terms (`service.py:538-557`).
- **Plugin host**:
  - one `usePluginMessageHandler` per page (listener added once, latest options read through a ref);
  - the frame path is fixed from `initialId` and the `PanelSection` wrapper is the same element for `/scenes/new` and `/scenes/<id>`, so the iframe is not remounted when the page adopts the id;
  - the guard is skipped after a delete (`deletedRef`);
  - the upload allowlist is anchored: `^/api/scenes/{UUID}/(background|avatar)$` (`PluginMessageHandler.ts:69`).
- **Phase-2 removal**: the AC24.8 identifier grep is clean in `src/` and `plugins/scenes/src` (only stale `.pyc` files match, see I5).

## Open Questions / Risks
1. **Not re-runnable 0119 upgrade (W1).** If the `CREATE INDEX CONCURRENTLY` step fails, the backend container refuses to start on every retry until someone recovers by hand. The runbook should say how.
2. **Next App Router and `replaceAddress` (I6).** After the page adopts the id, the router tree still holds the `scenes/new` segment while the address reads `/scenes/<id>`. Any later `router.refresh()` or server re-render of that page would swap in `[id]/page.tsx`, remount the iframe and drop an in-flight autosave. The work log leaves this to the E2E step, so it is still unverified.
3. **DB connection held during uploads (W3).** The nginx limit is 6 uploads per minute per IP, and each upload keeps a pool connection across up to ~190 s of worst-case storage retries. With several users uploading at once the pool can run out.
4. **Accepted risks, unchanged:**
   - unmoderated public uploads, remedied only by the admin block;
   - deleting a scene detaches it in co-organized groups;
   - `owner_party_id` has no ON DELETE action, so account deletion must handle it.

## Summary
- **Critical**: 0 issues
- **Warnings**: 3 issues
- **Info**: 10 issues

## Critical Issues
None.

## Warnings

### W1. Migration 0119 cannot be re-run after a failure in its concurrent-index step
- **Location**: `src/backend/alembic/versions/0119_user_scene_library.py:99-128` (also the docstring at 19-21 and `architecture.md:1129`, „so a rerun recovers”)
- **Description**:
  - The transactional DDL (owner column, FK, index, `blocked_at`, CHECK, recreated FKs, `max_user_scenes`) runs first.
  - `autocommit_block()` then **commits** it, and the indexes are built `CONCURRENTLY` outside the transaction.
  - Alembic writes `alembic_version` only after `upgrade()` returns (`transaction_per_migration=True`).
  - If the concurrent build fails (cancelled, deadlock with other DDL, or the container stopped mid-build), the schema is already 0119-shaped while the version stays `0118`.
  - The next `alembic upgrade head`, which the backend runs on every start, fails at `add_column owner_party_id` („already exists”), and the backend never starts. `DROP INDEX CONCURRENTLY IF EXISTS` covers only the INVALID index, not the committed columns.
  - The 0053/0077 pattern the spec cites is safe only because those revisions contain **nothing but** the concurrent build.
- **Why it matters**: the deploy step expects a failure to be cured by a plain retry ("retry `docker compose up -d --no-build backend` off-peak"). Here a retry fails until someone repairs the database by hand.
- **Recommendation** (any one):
  - (a) Move the two partial indexes into their own revision (e.g. `0120_scene_template_id_indexes`, schema-only, `autocommit_block()` only), as 0053/0077 do.
  - (b) Make the pre-block DDL idempotent: `ADD COLUMN IF NOT EXISTS`, and skip constraints that already exist via `pg_constraint`.
  - (c) At minimum, correct the docstring and the runbook and document the manual recovery: build the indexes by hand, then `alembic stamp 0119`.
- **Fixable**: false (a migration-design choice).

### W2. Group and term saves run the text classifier while holding the row and template locks
- **Location**:
  - `src/backend/app/groups/application/circles.py` (`update_group`, ≈ lines 279-301): `db.refresh(group, with_for_update=key_share)` → `check_assignable` (template `FOR SHARE`) → `check_text(GROUP_NAME)` → `_check_description` → `get_owned_location`;
  - `src/backend/app/groups/application/terms.py` (`update_term`, ≈ lines 291-317): term `FOR NO KEY UPDATE` → template `FOR SHARE` → `check_text(TERM_DESCRIPTION)` → `_allowed_level` → `get_owned_location`.
- **Description**:
  - `check_text` runs model inference in a thread with `INFERENCE_TIMEOUT_SECONDS = 5.0`, and it now runs inside the `mapped_transaction_conflicts` block after the row and template locks are taken.
  - For up to ~5 s per text field, the saved group or term row is held `FOR NO KEY UPDATE` and the template `FOR SHARE`.
  - A concurrent own-scene delete (`lock_referencing_groups/terms`, then the template `FOR UPDATE`) and any other writer of that row wait behind the inference.
  - The phase-1 code had the same order, but the new delete path (AC9.1) now contends on exactly these locks.
- **Recommendation**: run the text checks, the price/link check and the owned-location check before taking the locks, using the unlocked row values, as the code before 8289c8b did. Keep only `check_assignable` and the field writes under the lock. Then the lock lasts only from the row lock to the commit.
- **Fixable**: true (a reordering; tests already cover these paths).

### W3. Uploads and owner PUTs keep a DB transaction and connection open across slow I/O
- **Location**:
  - `src/backend/app/scenes/service.py:311-321` (`_set_media`: `_load` → `asyncio.to_thread(images.process_upload)` → two `storage.put` → `_lock`);
  - `service.py:486-490` (`update_my_scene`: `_load` → `check_scene_texts` → `_lock`);
  - `router.py:196-198` / `210-212` (`get_caller_profile` → `file.read` → service).
- **Description**:
  - The unlocked `_load` (and the router's `get_caller_profile`) autobegins a transaction on the request session.
  - That transaction stays idle-in-transaction through image processing of up to 15 MB, two storage PUTs (botocore: 5 s connect, 30 s read, 3 attempts, so ~95 s worst case each) and the classifier call.
  - It holds a pool connection and `ACCESS SHARE` locks on `scene_templates`/`user_profiles`/`parties`, which block any `ACCESS EXCLUSIVE` DDL. Future migrations under `lock_timeout = '5s'` would then fail during an upload.
  - The pattern existed on the admin-only path in phase 1. It is now reachable by every logged-in user (nginx: 6 per minute per IP, burst 6).
- **Recommendation**: end the read transaction (`await db.rollback()`) after the unlocked pre-checks and before `process_upload`, the storage PUTs or the classifier. `_lock` re-reads under the lock anyway. Consider the same in the router after `get_caller_profile`, before `file.read`.
- **Fixable**: true.

## Informational

### I1. Unused `remove` mutation in `useMyScenes`
- **Location**: `src/frontend/src/hooks/useMyScenes.ts:29-38`
- **Description**: nothing calls `remove`. `SceneEditorPage` calls `deleteMyScene` directly, as AC19.6 requires, and the list page has no delete. AC20.2 names the mutation, so this is a spec-level leftover.
- **Suggestion**: drop it (minimal-implementation.md) or note it as intentional.

### I2. A failed draft creation leaves the host guard in "save failed"
- **Location**: `plugins/scenes/src/pages/OwnSceneNewPage.tsx:32`
- **Description**: on a non-409 create failure the plugin reports `saveState("error")`. The host then blocks leaving with „Zapis zmian w kreatorze jeszcze trwa albo się nie udał…”, although nothing is unsaved. The 409 branch reports `idle`.
- **Suggestion**: report `idle` here as well, since there is no draft to lose. If the guard is deliberate, document it.

### I3. The FK recreate validates the whole `groups`/`terms` tables under a write-blocking lock
- **Location**: `0119_user_scene_library.py:86-96, 111`
- **Description**: `create_foreign_key` validates every row while holding `SHARE ROW EXCLUSIVE` on `groups`/`terms` and `scene_templates`, which blocks writes for the duration of the scan. The tables are small today, so this is acceptable.
- **Suggestion**: `NOT VALID` plus `VALIDATE CONSTRAINT` if the tables grow.

### I4. The downgrade raises its lock level on `scene_templates`
- **Location**: `0119_user_scene_library.py:139-149`
- **Description**: `LOCK TABLE scene_templates IN SHARE MODE` is followed by `drop_column`, which needs `ACCESS EXCLUSIVE`. This lock upgrade can hit the 5 s `lock_timeout` if anything else is reading. The runbook stops the backend and the matcher first, so it is acceptable.

### I5. Stale `.pyc` files of deleted phase-2 modules
- **Location**:
  - `src/backend/app/groups/infrastructure/__pycache__/media_acl.cpython-314.pyc`
  - `src/backend/app/scenes/infrastructure/__pycache__/media_acl.cpython-314.pyc`
  - `src/backend/tests/__pycache__/test_{custom_scene_migrations,organizer_scene_api,scene_end_to_end,scene_media,scene_owner_rule,scene_privacy,scene_resolution}*.pyc`
  - also `tests/__pycache__/test_tmp_jsonnull_probe*.pyc`
- **Description**: the work log says these were removed. Python does not import orphaned `__pycache__` files, but they show up in the AC24.8 grep.
- **Suggestion**: delete them locally. They are git-ignored, so the repository is unaffected.

### I6. Adopting the id via `replaceAddress` relies on Next not re-rendering the segment
- **Location**: `src/frontend/src/features/scenes/SceneEditorPage.tsx:88-94`; `routing/navigation.tsx:229` (`history.replaceState(null, …)`)
- **Description**: the address changes to `/scenes/<id>` while the App Router tree keeps the `scenes/new` page. This holds until something triggers `router.refresh()` or a server round trip for the current URL. Then `[id]/page.tsx` mounts, `initialId` becomes the id, the frame path becomes `/mine/<id>` and the iframe reloads.
- **Suggestion**: cover this in the planned E2E check, and keep `router.refresh()` callers away from this page.

### I7. The PUT on a blocked scene runs the classifier before answering 409
- **Location**: `src/backend/app/scenes/service.py:486-494`
- **Description**: `check_scene_texts` runs before the blocked check under the lock, so a blocked scene's PUT spends one inference before its 409. The cost is trivial.
- **Suggestion**: `_ensure_not_blocked(stored)` right after the unlocked `_load`, keeping the check under the lock as well.

### I8. `datetime.utcnow()` deprecation warnings
- **Location**: `src/backend/app/scenes/service.py:653`
- **Description**: this follows `standards/backend/time.md`, which mandates naive UTC via `utcnow()`. It is intentional and noted only because Python 3.14 warns about it in the test run.

### I9. The upload rate limit also counts `DELETE …/avatar`
- **Location**: `src/frontend/nginx.conf:77-83`
- **Description**: intentional (spec Assumption 16). The location keeps nginx's default `proxy_read_timeout` of 60 s. Worst-case storage I/O is two PUTs of ~95 s each, so nginx could answer 504 while the backend still commits. No lock is held, so a retry only re-uploads under a new prefix and the old one is staged for deletion.
- **Suggestion**: consider `proxy_read_timeout 120s` here, or accept the rare 504.

### I10. Per-row cost of the blocked fall-through
- **Location**: `src/backend/app/scenes/queries.py:44-64`
- **Description**: each assigned candidate adds a correlated primary-key lookup per row in the search, organization-page and term statements. The statement counts are unchanged (pinned by tests), and the per-row cost is two index probes.
- **Suggestion**: none needed now.

## Metrics
- Max function length (changed backend code): `update_group` ≈ 50 lines; `update_term` ≈ 45; the longest in `scenes/service.py` is `list_user_scenes` ≈ 37.
- Max nesting depth: 3 levels.
- Potential vulnerabilities: 0. Checked: authorization, owner scoping, the upload allowlist, owner privacy on public reads, and text moderation on user texts.
- N+1 query risks: 0.
  - Usage counts are correlated subqueries.
  - Admin owner names come from one batched lookup.
  - The admin list is 3 statements and the own list a constant number.
- Tests run in this review:
  - backend `tests/test_user_scene*.py`: 47 passed;
  - frontend scene suites (SceneEditorPage, sceneEditorViewState, SceneLibraryView, UserScenesPage, ScenePicker, useMyScenes, usePluginMessageHandler, PluginMessageHandler, sceneUsage): 83 passed.
- ruff on the changed backend modules: only pre-existing E501/I001 hits in lines this change did not touch.

## Prioritized Recommendations
1. **W1**: make 0119 recoverable. Split the concurrent indexes into their own revision, or make the DDL idempotent, and fix the docstring and the runbook claim.
2. **W3**: end the read transaction before image processing, storage PUTs and the classifier in `_set_media` and `update_my_scene`. This frees the pool connection and the DDL-blocking locks.
3. **W2**: move `check_text`, `_check_description` and the location check in `update_group`/`update_term` ahead of the row and template locks.
4. **I6**: verify in E2E that the adopted `/scenes/<id>` page is not re-rendered as `[id]` while editing.
5. **I1, I2, I5, I7**: small cleanups (unused `remove`, `idle` on a create failure, stale `.pyc` files, the blocked check before the classifier).
