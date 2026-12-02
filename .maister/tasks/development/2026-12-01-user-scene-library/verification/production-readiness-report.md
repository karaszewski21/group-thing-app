# Production Readiness Report

**Date**: 2026-12-01
**Path**: uncommitted working tree vs HEAD `14bdc5a` (branch `feature/group-scenes`), user scene library, migration 0119
**Target**: production
**Status**: With Concerns

## TL;DR

**GO WITH MITIGATIONS.** The deploy blocks nothing. The migration is small, has a 5 s lock timeout, builds its indexes CONCURRENTLY with recovery after an interrupted build, and refuses to downgrade before it drops anything. Its tests pass: 41 of 41 in the migration, upload, API, delete and blocking suites, against real PostgreSQL 18. The runbook covers the dump, the `scenes` slug-collision query, the deploy order (backend before web and nginx), the manifest re-registration at `/mine`, the lack of an image-only rollback, and the dev-DB transition. Four things should be done before or during the deploy:

1. The new migration and four ACL modules are **untracked**. If they are not committed, the built image has no revision 0119.
2. Add a **pre-deploy check** to the runbook. Production `alembic_version` must read `0118`, and the `custom_layout` column count must be 0. Today "phase-2 never released" is an assumption, not a verified step.
3. Decide on a **takedown path** for unmoderated images. A blocked scene's files stay publicly reachable on the CDN, and an admin cannot delete a user scene.
4. Plan the deploy **off-peak**. Recreating the two FKs takes ACCESS EXCLUSIVE on `groups`/`terms` and checks the whole table again.

## Key Decisions (as built)

- Production goes straight from 0118 to the new 0119. The phase-2 revisions (`0119_custom_scene_columns`, `0120_scene_media`) are deleted, and the new revision reuses the number.
- 0119 is schema only, with no backfill. It adds `owner_party_id` (FK with no ON DELETE action) and `blocked_at` (CHECK: only user scenes can be blocked). It recreates the groups/terms scene FKs as `ON DELETE SET NULL`. It adds `max_user_scenes` (default 20, CHECK 0–100) and two partial indexes, built CONCURRENTLY.
- The downgrade is guarded. It refuses while any user scene exists, checking both before and under a SHARE lock, and names the recovery (restore the dump, or stage an outbox delete and then delete the rows).
- User images are unmoderated (an accepted risk). The admin can only block a scene after the fact.
- Uploads store files before any row lock. The row is locked only to swap the key, and old files go to the `OBJECTS_DELETE` outbox. On failure the new files are deleted, or a "Could not delete orphaned scene files" log line is written.
- nginx `scene_uploads` allows 6 r/min per IP with `burst=6 nodelay` and a 16 MB body limit on `/api/scenes/{id}/(background|avatar)`, plus the JSON 429 envelope. It has no raised proxy timeouts: those were removed together with the phase-2 copy-on-write routes.
- The create cap is enforced under the party `FOR NO KEY UPDATE` lock, per the queries standard. Lowering the limit keeps the scenes that already exist.

## Open Questions / Risks

1. **Was phase-2 ever applied anywhere shared (staging or production)?** The runbook's step 10 covers dev DBs only. If a shared DB reads `0119` with `groups.custom_layout` present, the new code treats the old schema as migrated. It then fails at the first scene read, not at startup.
2. **Takedown of illegal content.** Files are stored `public=True`. Blocking hides the scene in rendering, but its CDN URLs keep working. Only the owner can delete the scene. Legal or abuse removal needs a manual storage delete, and the runbook does not describe one.
3. **Storage abuse via throwaway accounts.** The cap is 20 scenes × 2 images per party, and a replaced image's old files are deleted. Registration is cheap and the rate limit is per IP, so the exposure is bounded but not closed. This is accepted at the current scale.
4. **Upload worst case versus the nginx 60 s default.** In the worst case two storage puts take about 2 × 105 s. nginx would answer 504 while the backend still commits. No locks are held, so there is no false 409. The client may still show an error for an upload that succeeded. This is low impact.

## Executive Summary
- **Recommendation**: GO with mitigations
- **Overall Readiness**: 86%
- **Deployment Risk**: Medium (an irreversible schema step without an image-only rollback, and a coordinated 4-artifact deploy: backend, web, nginx with the plugin, and the manifest)
- **Blockers**: 0  Concerns: 6  Recommendations: 5

## Category Breakdown
| Category | Score | Status |
|----------|-------|--------|
| Configuration | 95% | Ready: no new env vars, limit in DB settings (admin UI), manifest per environment documented |
| Monitoring | 75% | With concerns: orphan-file log line and existing `/api/health`; no metrics/error tracker (project-wide, pre-existing) |
| Resilience | 88% | Ready: `mapped_transaction_conflicts` on all writes, fixed lock orders, two-session delete race test, upload cleanup on failure |
| Performance | 85% | With concerns: FK re-validation under ACCESS EXCLUSIVE; idle-in-transaction connection held during storage I/O |
| Security | 82% | With concerns: unmoderated public images without a takedown path; rate limit, authz rows 85–87, owner-scoped 404s, upload allowlist OK |
| Deployment | 88% | With concerns: migration untracked; runbook lacks explicit prod revision pre-check and a verbatim recovery SQL |

## Blockers (Must Fix)

None, provided the deploy is built from a commit that contains the currently untracked files (see C1).

## Concerns (Should Fix)

**C1. Untracked files required at runtime** (deployment, fixable)
`src/backend/alembic/versions/0119_user_scene_library.py`, `app/scenes/infrastructure/{groups,moderation,party,users}_acl.py` and seven new test files are `??` in git. The phase-2 `0119`/`0120` files are deleted in the working tree. An image built from a partial commit either lacks revision 0119, so `upgrade head` stops at 0118 and the app fails on `owner_party_id`, or it carries the old phase-2 0119. *Fix:* commit all of them together, and check that `alembic heads` prints `0119` in the built image before the deploy.

**C2. No explicit production pre-check that the DB is at 0118 without phase-2 columns** (deployment, fixable)
`architecture.md` §"Deploy / rollback for the user scene library", step 10, applies the detection query only to dev DBs. *Fix:* add a step 0 that runs `SELECT version_num FROM alembic_version` (expect `0118`) and `SELECT count(*) FROM information_schema.columns WHERE table_name='groups' AND column_name='custom_layout'` (expect `0`) on every shared environment before step 4.

**C3. FK recreation takes ACCESS EXCLUSIVE and re-validates `groups`/`terms`** (performance, not easily fixable now)
`0119_user_scene_library.py::_recreate_scene_fks` drops the FK and then `ADD FOREIGN KEY` (validated), inside the transaction that also alters `scene_templates` and `app_settings`. Every scene read (`effective_template_id` reads `app_settings`) and every term/group read waits for the validation scan. With `lock_timeout = 5s` it fails fast rather than piling up, and at the current table sizes the scan takes well under a second. *Recommendation:* deploy off-peak (the runbook mentions off-peak only for the retry). `NOT VALID` + `VALIDATE CONSTRAINT` is an option if `terms` grows large.

**C4. Blocked images remain publicly served; no admin takedown** (security, `fixable: false`, owner decision)
`app/scenes/service.py::set_user_scene_blocked` only sets `blocked_at`. The renditions under `scenes/{id}/…` are `public=True` and stay reachable at their CDN URL. *Recommendation:* document a manual takedown in the runbook: stage an `OBJECTS_DELETE` outbox row for the scene's keys, or delete them in the bucket and purge the CDN. Consider an admin delete for user scenes as a follow-up.

**C5. Manual downgrade recovery SQL is described, not given** (deployment, fixable)
Step 8 and the migration's `_RECOVERY` point at `0069_vinted_categories.py::_STAGE_PHOTO_FILES_DELETE`. The operator must reproduce its required columns (`id, event_type, payload, status='PENDING', attempts=0, created_at, updated_at`). A mistake (for example a missing `status`) makes the INSERT fail, or makes the staged deletions never run. *Fix:* add a ready-to-paste transaction to the runbook, with one row per scene and `jsonb_build_array` of the 2–4 rendition keys, followed by the DELETE.

**C6. Upload path holds a pooled connection in an open read transaction during image processing and storage I/O** (performance, fixable)
`_set_media` calls `_load` (autobegin), then `asyncio.to_thread(process_upload)` and two `storage.put` calls, before `mapped_transaction_conflicts`. No row locks are held, which matches the error-handling standard. The connection is still idle in transaction, holding an AccessShare lock on `scene_templates` and a snapshot. With the default pool (5 + 10 overflow) and burst 6 per IP, slow storage could tie up pool slots, and a concurrent DDL would wait up to its lock timeout. *Fix:* `await db.rollback()` (or commit) after the blocked pre-check, before processing. This pattern already exists in the admin path, so it is not a regression.

## Recommendations (Nice to Have)

- R1. Consider `proxy_read_timeout 120s` (or more) on the `/api/scenes/.../(background|avatar)` location. It would avoid a misleading 504 when storage is slow, since the worst case is about 210 s for two puts with retries.
- R2. Add a post-deploy check that `SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid` prints nothing, which confirms the CONCURRENTLY builds completed.
- R3. If the downgrade is refused at the second (locked) guard, the indexes are already dropped while the revision stays `0119`. Mention in the runbook that rerunning the CONCURRENTLY `CREATE INDEX` statements (or `downgrade` after cleanup) recovers this state.
- R4. `datetime.utcnow()` in `set_user_scene_blocked` emits DeprecationWarnings on Python 3.14. This is consistent with the project's naive-UTC standard (`time.md`), so leave it, but track it project-wide.
- R5. Add a simple usage metric or log line, for example user scenes created, blocked and deleted per day. Abuse of unmoderated uploads would then be visible without SQL.

## Verified

- Tests run: `uv run --no-sync python -m pytest tests/test_user_scene_migration.py tests/test_scene_migrations.py tests/test_user_scene_uploads.py tests/test_user_scenes_api.py tests/test_user_scene_delete.py tests/test_user_scene_blocking.py`. Result: **41 passed** in 47.5 s. They cover downgrade then upgrade with valid CONCURRENTLY indexes, the refused downgrade naming the recovery, SET NULL on delete and the CHECKs.
- The `scenes` reserved slug is set on both stacks (`app/organizations/slugs.py`, `routing/reservedSlugs.ts`). Only `organizations.slug` holds slugs, so the runbook's collision query is complete.
- `/scenes` is in `PROTECTED_PREFIXES`, and the plugin upload allowlist is `^/api/scenes/{uuid}/(background|avatar)$`.
- `manifest.json` declares `scene.editor` → `/mine`. `nginx.Dockerfile` copies only `sceneLayout.ts`, since the `sceneCopy.ts` reference is removed.
- The phase-2 detection column `custom_layout` exists in the deleted `514546b:0119_custom_scene_columns.py`, so step 10's query is correct.
- No new environment variables, so there were no secrets to check. No configuration values were printed.

## Next Steps

1. Commit the untracked migration, ACLs and tests together with the deletions (C1), and verify `alembic heads` = `0119` in the built image.
2. Add the production revision pre-check (C2), the verbatim recovery SQL (C5) and a takedown procedure (C4) to the 0119 runbook.
3. Deploy off-peak (C3): dump, slug query, tag the images, build backend, web and frontend, start them with `up -d --no-build` (backend first), then re-register the manifest and verify.
4. Follow-ups: release the connection before upload processing (C6), raise the upload proxy timeout (R1), and add an admin delete or takedown for user scenes.
