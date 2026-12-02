# Code Review: Re-verification of the Cycle-1 Fixes

**Date**: 2026-12-01
**Path**: the uncommitted fixes for CR-W1, CR-W2, CR-W3 + I7, the 0119–0120 runbook, I2 and the frontend/plugin follow-ups
**Scope**: a focused re-verification (quality, concurrency, migrations)
**Status**: ⚠️ Issues Found (no critical issues, no warnings, 3 new info items)

## TL;DR

- **All three cycle-1 warnings are fixed.**
  - **W1**: 0119 is now fully transactional. The two indexes moved to a new revision, 0120, which can be re-run safely and drops an INVALID leftover before rebuilding.
  - **W2**: the classifier and the place checks now run before any row or template lock.
  - **W3 / I7**: the read transaction ends (rollback) before image processing, the storage calls and the classifier. A blocked scene is refused before the classifier runs.
- **I2 and the frontend items are fixed**: OwnSceneNewPage reports `idle` on any failure, UserScenesPage uses dayjs, and `fetching` is gone from useMyScene with no callers left.
- **Alembic has a single head** (`0120 (head)`).
- **The runbook's recovery SQL matches the code.** It uses the same columns and values as `0069::_STAGE_PHOTO_FILES_DELETE` and the same rendition keys as the service (`w1600.webp`/`w400.webp`).
- **Tests**: 52 targeted tests pass. The frontend `tsc --noEmit` shows no errors in the scene files.
- **New finding N1 (info)**: moving the lock later in the scene path of `update_group`/`update_term` opened a lost-update window.
  - The `db.refresh(..., with_for_update=...)` call reloads `updated_at`, so the optimistic version check no longer catches a write that committed during the classifier call.
  - The same save without a scene change still answers 409.
- **New finding N2 (info)**: the reused revision ids 0119/0120 can collide with the old phase-2 revisions. This is documented (runbook step 0 and step 10), but nothing checks for it at startup.

## Key Decisions

- **W2 counts as resolved**: the slow checks now run before the locks. N1 is a side effect of the reordering, not a return of W2.
- **N1 is info, not a warning**:
  - Only the active organizer can edit the form, and it is a full-replace form.
  - The written values had each been stored and checked before.
  - The window is limited to the classifier call (≤ ~5 s per text field).
  - The scene path is still correct: `check_assignable` reads `current_id`, and `update_term` reads the frozen-level `attendance_closed_at`, both from the locked row after the refresh.
- **The id collision is accepted as documented**: production never ran the phase-2 revisions (runbook step 0 guards the shared environments).

## Open Questions / Risks

- **N1: should the scene path keep a concurrent save's 409?** It used to (via `version_id_col`), and the non-scene path still does. Two ways to keep it:
  - lock only the column, `select(Group.scene_template_id).where(id).with_for_update(key_share=True)`, instead of refreshing the whole entity;
  - or compare the pre-lock `updated_at` with the refreshed one.
- **The INVALID-index branch of 0120 (`_is_invalid` → `DROP INDEX CONCURRENTLY`) has no test.** It can be simulated in a test: build the index, then `UPDATE pg_index SET indisvalid = false` as superuser.
- **A dev DB at the old phase-2 "0120"** looks fully migrated to the new code. `alembic upgrade head` does nothing, and the first scene read fails on `owner_party_id`. Step 10 documents the recovery. An optional lifespan guard could check that the column exists (like the wants `to_regclass` check).

## Summary
- **Critical**: 0 issues
- **Warnings**: 0 issues
- **Info**: 3 issues (N1–N3)

## Resolution of Cycle-1 Findings

| Finding | Status | Evidence |
|---|---|---|
| CR-W1: 0119 cannot be re-run | Resolved | See below |
| CR-W2: classifier under row/template locks | Resolved | See below |
| CR-W3: transaction kept open across slow I/O | Resolved | See below |
| I7: classifier before the 409 on a blocked scene | Resolved | `_ensure_not_blocked(stored)` runs right after `_load`, before `check_scene_texts`. It is still re-checked under the lock (`service.py:490-499`). |
| Runbook (step 0, off-peak, INVALID check, recovery SQL) | Resolved | See below |
| I2: OwnSceneNewPage left in "error" | Resolved | `saveState("idle")` on every rejection, before the 409/other branch. |
| UserScenesPage date | Resolved | `dayjs` from `utils/dayjs`, `format("YYYY-MM-DD")` (line 159). |
| useMyScene `fetching` | Resolved | Removed. A grep finds no `fetching` consumer, and tsc is clean for scene files. |

### CR-W1: 0119 cannot be re-run (resolved)

- **0119** (`0119_user_scene_library.py`) has no `autocommit_block`, so it is fully transactional.
- **0120** (`0120_user_scene_indexes.py`) has `down_revision` `"0119"` and is the single head.
- **0120 upgrade**: inside `autocommit_block()` it drops an INVALID index and then runs `CREATE INDEX CONCURRENTLY IF NOT EXISTS`. The index definition matches `groups/models.py` (partial, `WHERE scene_template_id IS NOT NULL`).
- **0120 downgrade**: `DROP INDEX CONCURRENTLY IF EXISTS`, in reverse order.
- **The downgrade guard still works now that 0120 goes down first.**
  - With `transaction_per_migration=True` (env.py:33/45), 0120's downgrade commits version `0119`.
  - 0119 then takes `SHARE` and refuses before anything is dropped.
  - The database is left at `0119` without the indexes. Runbook step 8 documents this, and `test_downgrade_withUserScene_refusesNamingRecovery` asserts it.
- **New tests**: `test_downgrade0120ThenUpgrade_head_dropsAndRebuildsIndexes` and `test_upgrade0120_existingValidIndex_keepsIt`.

### CR-W2: classifier under row/template locks (resolved)

- `update_group` (circles.py:280-321) and `update_term` (terms.py:292-338) now run `check_text` / `_check_description` / `get_owned_location` first. After those, the scene path takes `db.refresh(..., with_for_update={"key_share": True})` and then `check_assignable` (template `FOR SHARE`).
- **404/403 order is unchanged**: `get_group` / `get_term` (404), then `_require_active_organizer` (403), then the 400s.
- **The payment merge and the frozen-level check** read the row after the refresh when the scene path takes the lock.
- See N1 for the side effect.

### CR-W3: transaction kept open across slow I/O (resolved)

- **`_set_media` (service.py:311-350)**: `_load` → `_ensure_not_blocked` → `db.rollback()`. Then `process_upload`, both `storage.put` calls, and only then `_lock` with `populate_existing`.
  - Nothing loaded before the rollback is used afterwards: the blocked check is evaluated inside the expression before the rollback, and the function only uses the `template_id` parameter.
  - The router computes `caller.party_id` as a plain UUID before the service call, so the profile ORM object is never touched after the rollback, and there is no MissingGreenlet risk.
  - **Admin path**: `set_background` / `set_avatar` (`SYSTEM`) re-load through `_response` after the refreshed template. System templates cannot be blocked (`ck_scene_templates_blocked_user_scene`).
- **`update_my_scene` (service.py:490-510)**: `current_texts` is captured as a tuple of plain strings before the rollback. The expired `stored` object is not touched again. The response is rebuilt by `get_my_scene` with `populate_existing`.

### Runbook (resolved)

- **Step 0** checks `alembic_version` plus the `custom_layout` column (old 0119 adds `groups.custom_layout`, verified in `514546b`).
- **Step 4** says to deploy off-peak and explains why.
- **Step 6** has the INVALID-index check and its fix.
- **The step 8 recovery SQL is correct**:
  - Columns `(id, event_type, payload, status, attempts, created_at, updated_at)`, `'storage.objects_delete'`, `'PENDING'`, `0`, `timezone('utc', now())`, one row per media key holding `<key>/w1600.webp` and `<key>/w400.webp`.
  - This matches `0069::_STAGE_PHOTO_FILES_DELETE`, `OBJECTS_DELETE` and `queries.rendition_keys` (`LARGE_RENDITION = "w1600.webp"`, `THUMB_RENDITION = "w400.webp"`).
  - `OutboxEntry` has no other NOT NULL columns (`last_error` and `processed_at` are nullable).
  - The 0119 `_RECOVERY` message says the same.

## Critical Issues
None.

## Warnings
None.

## Informational

### N1. The scene path of `update_group`/`update_term` no longer answers 409 to a concurrent save
- **Location**: `src/backend/app/groups/application/circles.py:296`, `src/backend/app/groups/application/terms.py:310`
- **What happens**:
  - The row is read unlocked at the start (version v0). The classifier then runs, which can take several seconds.
  - Only when `scene_template_id` is a non-null id does `db.refresh(entity, with_for_update=...)` reload every attribute, `updated_at` included (version v1).
  - The flush therefore compares against v1. A form save that committed in between is silently overwritten by this full replace, with no `StaleDataError` → 409.
  - The same request without a scene field compares against v0 and gets a 409.
- **What stays correct**:
  - The text and place skips compare against the stale values, but every value written back had itself been stored and checked earlier.
  - The merged payment fields, `current_id` and `attendance_closed_at` come from the locked row.
  - A group soft-deleted concurrently is not re-checked after the refresh, so the edit lands on a deleted Circle. This is harmless.
- **Suggestion**: lock without refreshing the entity, for example `await db.scalar(select(Group.scene_template_id).where(Group.id == group.id).with_for_update(key_share=True))`, and pass that as `current_id`. The ORM version then stays v0 and the concurrent save gets a 409 again.
  - Alternatively, remember `group.updated_at` before the refresh and raise `SceneTemplateChangedException` / `StaleDataError` when it differs afterwards.
  - Read the payment and frozen-level fields from the same locked select if they must stay "under the lock".
- **Fixable**: true

### N2. Reused revision ids 0119/0120 against the old phase-2 revisions
- **Location**: `0119_user_scene_library.py`, `0120_user_scene_indexes.py`; `architecture.md` runbook steps 0 and 10
- **What happens**: a dev DB stamped with the old `0120_scene_media` (or `0119_custom_scene_columns`) reads as already at the new head or one step below it. `upgrade head` does nothing (or builds only the indexes), and the app fails on the first scene read with a missing `owner_party_id`.
- **Coverage**: documented with detection, recovery from commit `514546b` and a dump fallback. Production never ran phase 2, and step 0 guards the shared environments.
- **Suggestion**: optionally add a lifespan check that `scene_templates.owner_party_id` exists (as the wants `to_regclass` refusal does), so the failure is loud at startup instead of on the first request.
- **Fixable**: true (optional)

### N3. The INVALID-index recovery branch of 0120 has no test, and the slow group/term checks still run inside an open read transaction
- **Location**: `0120_user_scene_indexes.py:41-60`; `circles.py:280-294`, `terms.py:292-308`
- **What happens**:
  - `_is_invalid` → `DROP INDEX CONCURRENTLY` is not exercised by any test.
  - In `update_group`/`update_term`, the classifier now runs with no row lock but still inside the transaction that `get_group`/`get_term` started. That transaction holds a pool connection and `ACCESS SHARE` on `groups`/`terms`. This was already the case before phase 3, and it does not block the scene delete's row locks.
- **Suggestions**:
  - Add a test that builds the index, sets `pg_index.indisvalid = false` and runs `upgrade 0120`.
  - Optionally end the read transaction before `check_text`, as the scene service now does. That would also turn N1 into a plain version check after re-reading.
- **Fixable**: true

## Verification Run
- `uv run --no-sync python -m pytest -q tests/test_user_scene_migration.py tests/test_user_scenes_api.py tests/test_user_scene_uploads.py tests/test_user_scene_blocking.py tests/test_group_scenes.py tests/test_term_scenes.py tests/test_scene_templates_api.py` → **52 passed**
- `uv run --no-sync python -m alembic heads` → `0120 (head)`; only 0120 names `down_revision = "0119"`.
- `npx tsc --noEmit` (src/frontend): no errors in scene-related files.

## Metrics
- Potential vulnerabilities: 0
- N+1 query risks: 0
- New lost-update windows: 1 (N1, scene path only)

## Prioritized Recommendations
1. N1: lock only the needed columns in the scene path (or compare the pre-lock `updated_at`), so concurrent form saves get a 409 again.
2. N3: add the INVALID-index recovery test for 0120.
3. N2: optional startup check for the `owner_party_id` column against the old phase-2 ids.
