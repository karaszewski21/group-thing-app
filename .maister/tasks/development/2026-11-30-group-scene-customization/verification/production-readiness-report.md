# Production Readiness Report

**Date**: 2026-12-01
**Path**: changes since `9ac81b3` (organizer scene customization, migrations 0119–0120) plus the untracked files in the phase 2 list
**Target**: production
**Status**: With Concerns

## TL;DR
- **Recommendation: GO WITH MITIGATIONS.** No blockers in the feature's scope. There are 5 warnings and 7 info items.
- The migrations are additive and run under `lock_timeout`, and the tests pass: `test_custom_scene_migrations.py` and `test_organizer_scene_api.py` both pass, 16 tests in all. The downgrade path is documented, and the runbook in `architecture.md` covers the dump, the image tags, the manifest re-registration and the VPS B cron.
- Before the deploy, fix the runbook's log grep (W1). Then decide whether to accept or bound object-storage I/O under the group locks (W2). During the rollout, watch the unscanned scene images in `/admin/photos` (W3).
- Gaps that existed before this feature (no Sentry or metrics stack) are listed as info only. This feature did not introduce them.

## Key Decisions
- **Verdict is based on the feature's changes, not the whole platform.** Error tracking and metrics are missing project-wide. This change did not cause that, so it does not block the change.
- **No AI scan of scene images is treated as an owner-accepted risk** (spec and `architecture.md`, accepted risks 1–3). It is a warning, not a blocker.
- **The lossy, unguarded downgrade is acceptable.** The runbook requires a verified `pg_dump` first (step 1) and offers restore as the way back for the data (step 7).
- **The manifest re-registration (runbook step 4) works as the UI feature switch.** Until it is done, „🎨 Dostosuj” stays hidden, but the organizer API (matrix row 85) is live as soon as the backend is deployed.

## Open Questions / Risks
- How long the Spaces round-trips take under the group party lock during copy-on-write (W2). Nobody has measured this on production storage.
- Who will review newly uploaded scene images in `/admin/photos` during the first weeks, and how often (W3)?
- Will the deploy run from the working tree? 0119, 0120 and the new modules are still untracked (I6).

## Executive Summary
- **Recommendation**: GO with mitigations
- **Overall Readiness**: 86%
- **Deployment Risk**: Medium (lossy rollback, three images plus a manifest step, unscanned public user images)
- **Blockers**: 0  **Concerns**: 5  **Recommendations**: 7

## Category Breakdown
| Category | Score | Status |
|----------|-------|--------|
| Configuration | 95% | Ready: no new env vars. Scene media are APPROVED whatever `MODERATION_IMAGE_ENABLED` says. A missing storage gives 409, not a crash. |
| Monitoring | 70% | Concern: the runbook grep misses the new cleanup log lines. There are no logs or metrics for scene writes. Project-wide, there is no error tracking. |
| Resilience | 85% | Ready: `mapped_transaction_conflicts`, the re-check under locks, cleanup of copied files on every failure path, deletes staged in the outbox |
| Performance | 80% | Concern: storage GET/PUT while the group party and row locks are held, using boto3 default timeouts |
| Security | 80% | Concern: unscanned public images, public-read objects for PRIVATE groups (accepted), no rate limit on the 15 MB uploads |
| Deployment | 92% | Ready: dump, tags, deploy order, manifest, cron check and the downgrade/restore paths are documented. Migrations tested. |

## Verified (evidence)
- **0119** (`alembic/versions/0119_custom_scene_columns.py`) does the following:
  - starts with `SET LOCAL lock_timeout = '5s'`
  - adds nullable columns with no default. This only changes metadata.
  - adds the two `ck_*_custom_background_dim_range` CHECKs
  - has a downgrade that reverses the order
- **0120** (`alembic/versions/0120_scene_media.py`) does the following:
  - sets the same `lock_timeout`
  - widens `kind` from VARCHAR(10) to VARCHAR(20). This is a binary-coercible change, so there is no rewrite and no reindex.
  - adds nullable FK columns with partial indexes and `ck_media_scene_target`
  - rebuilds the unique constraint and the pending-slot index with `NULLS NOT DISTINCT`. This needs SQLAlchemy 2.0.44 and Alembic 1.17.1 (both in `uv.lock`) and PostgreSQL 18.
  - in its downgrade, stages `storage.objects_delete` outbox rows in the same transaction before the DELETE (one row per media item, 2 keys each)
- `alembic/env.py` uses `transaction_per_migration=True`.
- **Tests**: `uv run --no-sync python -m pytest tests/test_custom_scene_migrations.py tests/test_organizer_scene_api.py` gave 16 passed. These include the downgrade-then-upgrade round trips for both revisions and the NULLS NOT DISTINCT slot behaviour.
- **Upload limits**: `MAX_UPLOAD_BYTES` is 15 MB (`app/storage/images.py`), and nginx `/api/` has `client_max_body_size 16m` (`src/frontend/nginx.conf:80`). The router reads at most one byte past the limit, after the 404 and 403 checks.
- **Lock discipline** (`app/groups/application/scene.py`): image processing and the upload PUTs happen before any lock. The order is party lock, then target row `FOR NO KEY UPDATE`, then group `FOR SHARE` when copying. Deletion and the organizer are checked again under those locks.
- **Cleanup**: on every failure path, the copied keys are deleted after the rollback, and each cleanup failure is logged with `logger.exception`.
- **Authorization**: matrix row 85 covers PUT/DELETE with EDIT/`mcp:edit`. GET and POST stay on rows 26/27/32/33. The active-organizer check (404 before 403) runs in the service, and ADMIN gets no exception.
- **Images**: the nginx image copies `plugins/sdk.ts` and `sceneLayout.ts`. Those are the only out-of-tree imports of the plugin, including the new `CustomizePage`, `BackgroundSection` and `FitControls`. The `web` image rebuilds `public/assets/plugin-sdk.js` via `prebuild`.
- **VPS B cron** (`../group-thing-ai/app/photo_store.py`):
  - It never reads `media.kind`.
  - It claims `status = 'PENDING'` rows only, so it never sees scene media (always APPROVED).
  - Column grants survive `ALTER COLUMN TYPE`.
  - The self-check should pass. Runbook step 5(a) verifies it.
- **Hard deletes**: no code path in `app/groups` hard-deletes a group or a term, so the new RESTRICT FKs cannot break existing flows.
- **Health**: `GET /api/health` exists (matrix row 7). The backend container runs `alembic upgrade head` before uvicorn, so a `lock_timeout` leaves the container exited and visible, as the runbook says.

## Blockers (Must Fix)
None.

## Concerns (Should Fix)

### W1 (warning, monitoring): the runbook's verification grep misses the feature's cleanup log lines
- **Location**: `.maister/docs/project/architecture.md`, "Deploy / rollback for organizer scene customization", step 5(c)
- **Issue**: the step greps `"Could not delete orphaned"`. That string is emitted only by `app/scenes/service.py` (admin templates) and `app/events/service.py`. This feature logs other strings, so step 5(c) would report a clean deploy even when the new cleanup paths are leaking files:
  - „Could not delete the copied files of a failed scene write” (`groups/application/scene.py:251`)
  - „Could not delete the files of a failed scene media copy” (`media/service.py:736`)
  - „Could not delete the files of failed media upload” (`media/service.py:450`)
- **Suggestion**: `docker compose logs backend | grep -E "Could not delete (orphaned|the copied files|the files of (a )?failed)"`.
- **Fixable**: true (docs only)

### W2 (warning, performance/resilience): object-storage I/O while group-level locks are held
- **Location**: `app/media/service.py::copy_scene_media`, called from `groups/application/scene.py::_copy_on_write`. The boto3 client is set up in `app/storage/service.py:52-65`.
- **Issue**:
  - A term's first scene write copies up to 2 images × 2 renditions, each a `get` and a `put`.
  - It does this while holding the group party lock (`Party FOR UPDATE`, which serializes all media writes of the group and its terms), the term row `FOR NO KEY UPDATE` and the group row `FOR SHARE`.
  - The boto3 `Config` sets no `connect_timeout`, `read_timeout` or `retries`. The defaults are 60 s for each timeout, plus retries.
  - A slow or degraded Spaces could therefore hold those locks, and a pooled DB connection, for minutes. That blocks the group's PATCH and every scene or profile-media write of that party.
- This is documented as accepted risk (5), but the timeouts are not bounded.
- **Suggestion**: set `connect_timeout` and `read_timeout` (for example 5 s / 15 s) and `retries={"max_attempts": 2, "mode": "standard"}` on the storage `Config`. Alternatively, copy the objects before taking the locks and re-check under them, as `upload_media` already does. At minimum, watch `pg_stat_activity` for long `Lock` waits on `parties` during the rollout.
- **Fixable**: true (config); false if the copy is restructured

### W3 (warning, security/moderation): scene images go public at once, with no automated scan
- **Location**: `app/media/service.py::upload_media` (`approved = target is not None or ...`)
- **Issue**:
  - Any active organizer can publish a 15 MB image that is shown to every visitor of a PUBLIC group with no AI check.
  - Admins can find these images only by browsing `/admin/photos` with the filter set to „All” or „Approved”.
  - A takedown does not cascade to the term copies made by copy-on-write (accepted risk 2).
  - The owner has accepted this, but it is the largest real-world risk of the release.
- **Suggestion**: give an admin a daily review of `/admin/photos` („Approved”, the kinds „Scene background” and „Scene avatar”) during the first weeks. When taking an image down, search for copies with the same `content_sha256`. Consider a follow-up to queue scene media for the VPS B cron as post-moderation, scanning APPROVED rows.
- **Fixable**: false (product decision and infrastructure)

### W4 (warning, security/performance): no rate limit on the organizer upload routes
- **Location**: `src/frontend/nginx.conf`. `/api/` has no `limit_req`, and the backend has no limiter on `POST /api/(groups|terms)/{id}/scene/(background|avatar)`.
- **Issue**:
  - Each upload is up to 16 MB, does CPU-heavy WebP processing (`asyncio.to_thread(images.process_upload)`) and makes 2 storage PUTs.
  - Only active organizers can upload, which bounds the abuse, and profile media uploads already follow the same pattern.
  - Still, on VPS A, a single organizer looping uploads competes with the API process for CPU, alongside the in-process models.
- **Suggestion**: add an nginx `limit_req_zone` (for example 6 r/min with a burst of 3) on `~ ^/api/(groups|terms)/[^/]+/scene/(background|avatar)$` and reuse the `@too_many_requests` handler.
- **Fixable**: true

### W5 (warning, security/privacy): PRIVATE groups' own images are public-read objects
- **Location**: `copy_scene_media` and `upload_media` (`public=True`)
- **Issue**: the API gates the image URLs by `own_scene_media_visible_to`, but anyone who has a URL can open the object. The keys are unguessable (`media/{party}/{uuid}`). This is accepted risk (3).
- **Suggestion**: keep it documented. Revisit if PRIVATE groups start to hold sensitive imagery (for example signed URLs for scene kinds of PRIVATE groups).
- **Fixable**: false

## Recommendations (Nice to Have / Info)

- **I1 (info, deployment): deploy 0119/0120 off-peak.** Each `ADD CONSTRAINT … CHECK` in 0119 takes an ACCESS EXCLUSIVE lock and scans `groups` and `terms`. The scan is trivial because every value is NULL, but in one transaction the lock on `groups` is held while `terms` is altered. In 0120, adding the FKs takes SHARE ROW EXCLUSIVE locks on `groups` and `terms` while the `media` indexes are built. Everything is bounded by `lock_timeout = 5s`, so the worst case is a retry. The runbook says to retry off-peak; going off-peak from the start avoids 5 s stalls behind long readers.
- **I2 (info, deployment): rollback leaves pinned templates on terms.** Copy-on-write writes `terms.scene_template_id`, a column from before 0119. `downgrade 0118` does not reset it, so terms that were customized stay pinned to the group's template from that moment instead of inheriting later group changes. Add one sentence to runbook step 6. Optionally list the affected terms first with `SELECT id FROM terms WHERE custom_layout IS NOT NULL OR scene_updated_at IS NOT NULL`, run before the downgrade.
- **I3 (info, deployment): future hard deletes must handle the RESTRICT FKs.** `media.scene_group_id` and `media.scene_term_id` are `ON DELETE RESTRICT`. Any future hard delete of a group or term (for example account deletion, not built yet) must delete the scene media and stage the outbox first.
- **I4 (info, monitoring): scene writes log nothing on success.** Uploads, takedowns and restores leave a trail in the DB (`uploaded_by_user_id`, `moderation_decisions`) but not in the logs. One INFO line per scene image upload (party, target, media id) would make the first-weeks review in W3 easier.
- **I5 (info, monitoring, pre-existing): no project-wide error tracking or metrics.** There is no Sentry or Prometheus, so failures in the new routes show only in `docker compose logs backend`. This is the same as every other feature and not introduced here.
- **I6 (info, deployment): the migrations and new modules are untracked in git.** This applies to `0119`, `0120`, `groups/application/scene.py`, `groups/router/scene.py`, both `media_acl.py`, and the plugin's `CustomizePage`, `BackgroundSection` and `FitControls`. A build from the working tree includes them (none are dockerignored). A build from a clean checkout or CI would produce a backend that serves routes for columns it never migrates. Commit before building images, when the user approves; the project rule is no commits without asking.
- **I7 (info, deployment): the downgrade rewrites `media`.** Narrowing `kind` back to VARCHAR(10) needs a rewrite of `media` under ACCESS EXCLUSIVE. The table is small, but the runbook already stops the backend and matcher first, which covers it.

## Next Steps
1. Fix the runbook grep in step 5(c) (W1). Add the pinned-template note to step 6 (I2).
2. Decide on W2: bound the boto3 timeouts and retries, or accept and monitor `pg_stat_activity` lock waits on `parties` during the rollout.
3. Before building the images, commit the untracked migrations and modules, with the user's approval (I6).
4. Deploy off-peak in this order:
   - verified `pg_dump`
   - tag `pre-scene-custom`
   - build backend, web and frontend
   - `up -d --no-build`, backend first
   - check `alembic current` = `0120 (head)`
   - re-register the manifest
   - check the VPS B cron self-check
5. Put an admin review of scene images in `/admin/photos` in place for the first weeks (W3). Consider an nginx rate limit on the scene upload routes (W4).

## Structured Result

```yaml
status: "with_concerns"
recommendation: "GO_WITH_MITIGATIONS"
report_path: "C:\\Users\\karas\\Desktop\\swaptime\\group-thing-app\\.maister\\tasks\\development\\2026-11-30-group-scene-customization\\verification\\production-readiness-report.md"
overall_readiness: 86
deployment_risk: "medium"
categories:
  configuration: { score: 95, status: "ready" }
  monitoring: { score: 70, status: "concern" }
  resilience: { score: 85, status: "ready" }
  performance: { score: 80, status: "concern" }
  security: { score: 80, status: "concern" }
  deployment: { score: 92, status: "ready" }
issues:
  - { source: production_readiness, severity: warning, category: monitoring, description: "Runbook step 5(c) grep 'Could not delete orphaned' misses the feature's cleanup log lines", location: ".maister/docs/project/architecture.md (0119-0120 runbook step 5c)", fixable: true, suggestion: "grep -E \"Could not delete (orphaned|the copied files|the files of (a )?failed)\"" }
  - { source: production_readiness, severity: warning, category: performance, description: "Copy-on-write does storage get/put while holding the group party lock and row locks; boto3 default 60 s timeouts with retries", location: "app/media/service.py::copy_scene_media, app/storage/service.py", fixable: true, suggestion: "Set connect/read timeouts and retries on the botocore Config, or copy before locking and re-check" }
  - { source: production_readiness, severity: warning, category: security, description: "Scene images APPROVED and public at upload with no AI scan; takedown does not cascade to term copies (accepted)", location: "app/media/service.py::upload_media", fixable: false, suggestion: "Daily admin review in /admin/photos during rollout; follow-up post-scan of APPROVED scene media" }
  - { source: production_readiness, severity: warning, category: security, description: "No rate limit on 15 MB organizer scene upload routes", location: "src/frontend/nginx.conf", fixable: true, suggestion: "limit_req zone on ^/api/(groups|terms)/[^/]+/scene/(background|avatar)$" }
  - { source: production_readiness, severity: warning, category: security, description: "PRIVATE groups' own scene images stored public-read (accepted risk 3)", location: "app/media/service.py", fixable: false, suggestion: "Keep documented; consider signed URLs later" }
  - { source: production_readiness, severity: info, category: deployment, description: "0119/0120 take ACCESS EXCLUSIVE / SHARE ROW EXCLUSIVE locks on groups/terms; deploy off-peak", location: "alembic/versions/0119, 0120", fixable: true, suggestion: "Schedule off-peak" }
  - { source: production_readiness, severity: info, category: deployment, description: "Rollback keeps terms.scene_template_id pinned by copy-on-write", location: "runbook step 6", fixable: true, suggestion: "Document in step 6" }
  - { source: production_readiness, severity: info, category: deployment, description: "RESTRICT FKs on media scene targets constrain future hard deletes", location: "0120", fixable: false, suggestion: "Account-deletion design must delete scene media first" }
  - { source: production_readiness, severity: info, category: monitoring, description: "No INFO log on scene image uploads", location: "app/groups/application/scene.py", fixable: true, suggestion: "Log party/target/media id per upload" }
  - { source: production_readiness, severity: info, category: monitoring, description: "No project-wide error tracking or metrics (pre-existing)", location: "project", fixable: false, suggestion: "Separate initiative" }
  - { source: production_readiness, severity: info, category: deployment, description: "Migrations 0119/0120 and new modules are untracked", location: "git working tree", fixable: true, suggestion: "Commit (with user approval) before building images" }
  - { source: production_readiness, severity: info, category: deployment, description: "Downgrade narrows media.kind with a table rewrite", location: "0120 downgrade", fixable: false, suggestion: "Already covered by stopping backend/matcher" }
issue_counts:
  critical: 0
  warning: 5
  info: 7
```
