# Production Readiness Report: Re-verification (cycle 2)

**Date**: 2026-12-01
**Path**: changes since `9ac81b3` (organizer scene customization, migrations 0119–0120), including the untracked files
**Target**: production
**Status**: With Concerns (lower than in cycle 1)
**Previous report**: `verification/production-readiness-report.md` (GO with mitigations)

## TL;DR
- **Recommendation: GO WITH MITIGATIONS.** There are 0 blockers. Of the 5 cycle-1 warnings, W1 and W4 are resolved and W2 is mostly resolved. W3 and W5 remain as accepted risks, documented and owner-signed.
- The new nginx `scene_uploads` location gives the same 429 envelope as the other limited locations and the same 16m body limit and proxying as `/api/`. In nginx's matching order it wins over the `/api/` prefix.
- The 30 s `read_timeout` is safe for 15 MB uploads. The 15 MB original is never sent to Spaces. Only the small WebP renditions are, and the timeout applies to each socket operation, not to the whole transfer.
- The remaining items are info only: I3–I7 still apply, I6 (untracked files) applies until the user commits, and there are 2 new info items (N1, N2).

## Key Decisions
- **W2 is downgraded from a warning to info (residual).** Storage calls made under the group locks now fail within a bounded time. A failed call aborts the copy-on-write and rolls it back. A slow-but-successful endpoint can still hold the locks for a while, and that is the accepted risk (5) in `architecture.md`.
- **Rate-limiting DELETE on the same location is acceptable.** Removing an image is cheap, and with burst 3 normal editing (replace the background, replace the avatar, remove one) stays under the limit.
- **The verdict stays scoped to this feature.** The missing error tracking and metrics are project-wide (I5) and do not block this change.

## Open Questions / Risks
- **I6:** 0119, 0120, `groups/application/scene.py`, `groups/router/scene.py`, both `media_acl.py`, the plugin pages and components, the new frontend scene modules and `tests/test_storage_client.py` are still untracked. An image built from a clean checkout or by CI would be broken. Commit them before building the images; the user must approve the commit.
- **N1:** a slow upload can show the user a 504 even though the write commits (details below).
- **W3:** someone still has to be named to review `/admin/photos` for scene images during the first weeks.

## Executive Summary
- **Recommendation**: GO with mitigations
- **Overall Readiness**: 91% (cycle 1: 86%)
- **Deployment Risk**: Medium. The rollback is lossy, three images and a manifest step are deployed together, and the public images are not scanned.
- **Blockers**: 0  **Concerns**: 2 (W3, W5, both accepted)  **Recommendations**: 8 (residual W2, I1, I3–I7, N1, N2)

## Category Breakdown
| Category | Score | Status |
|----------|-------|--------|
| Configuration | 95% | Ready. No new env vars. The storage timeouts are constants in the code, not configuration. |
| Monitoring | 80% | Ready. The runbook grep now covers every log string from this feature. There are no success logs (I4) and no error tracking (I5, pre-existing). |
| Resilience | 90% | Ready. Storage calls are bounded at 5 s connect, 30 s read and 3 attempts in total. |
| Performance | 88% | Ready. The upload routes are rate-limited. Residual: lock hold time while Spaces is slow (accepted risk 5). |
| Security | 85% | Concern, accepted: scene images are not scanned (W3), and PRIVATE groups' images are protected only by the URL (W5, now stated plainly). |
| Deployment | 93% | Ready. The runbook covers the pinned-template rollback, the RESTRICT FK hard delete, the restore step and the 429 check. Untracked files remain (I6). |

## State of the Cycle-1 Findings

| ID | Cycle 1 | Now | Evidence |
|----|---------|-----|----------|
| W1 | warning: the runbook grep missed the cleanup lines | **Resolved** | See "W1 evidence" below. |
| W2 | warning: storage I/O under locks with boto3 default timeouts | **Mostly resolved; residual info** | See "W2 evidence" below. |
| W3 | warning: images go public at once with no scan | **Residual, accepted** | No change in the code. Accepted risk (1) in `architecture.md:612`. Mitigation: review `/admin/photos` by hand. |
| W4 | warning: no rate limit on the uploads | **Resolved** | See "New nginx location" below. |
| W5 | warning: PRIVATE images are public-read | **Residual, accepted, now documented precisely** | `architecture.md:612` accepted risk (3): "the only protection is that the URL … is hard to guess"; the API gate "does not protect the files", and a URL once shared or seen by a former member stays readable. |
| I1 | deploy off-peak | Still applies | Runbook step 3 still says to retry off-peak after a `lock_timeout`. |
| I2 | pinned templates after rollback | **Resolved** | Runbook step 6, "Pinned templates survive the downgrade…", with the fix: „Jak w grupie” in the old version. |
| I3 | RESTRICT FKs and future hard deletes | **Resolved (documented)** | New runbook step 7. |
| I4 | no success log lines | Still applies | No change. |
| I5 | no error tracking or metrics (pre-existing) | Still applies | Project-wide. |
| I6 | untracked migrations and modules | **Still applies** | See "I6 evidence" below. |
| I7 | the downgrade rewrites `media` | Still applies | The runbook stops the backend and the matcher first, which covers it. |

### W1 evidence
- Runbook step 5(c) now greps `-E "Could not delete (orphaned|the copied files of a failed scene write|the files of a failed scene media copy|the files of failed media upload)"`.
- Checked against every `logger.exception("Could not delete …")` in `app/`. The pattern matches:
  - `groups/application/scene.py:252`
  - `media/service.py:747` (scene media copy)
  - `media/service.py:454` (failed upload)
  - the "orphaned" lines in `scenes/service.py:235`, `events/service.py:488` and `settings/service.py:156`
- The only string it does not match is `media/service.py:662`, „Could not delete the files of a failed media copy”. That line comes from the founder's profile-media copy and existed before this feature (it is line 551 in `9ac81b3`), so it is out of scope.
- Step 5(d) adds the 429 check.

### W2 evidence
- `app/storage/service.py` sets `connect_timeout=5`, `read_timeout=30` and `retries={"total_max_attempts": 3, "mode": "standard"}`.
- botocore 1.43.107 in `uv.lock` supports `total_max_attempts`.
- `tests/test_storage_client.py` pins the config.
- Worst cases:
  - An unreachable endpoint fails in about 3 × 5 s plus backoff.
  - An endpoint that hangs fails in about 3 × 35 s.
  - The first failure aborts the copy and rolls it back.
  - A copy-on-write that is slow at every step can still add up across its 8 sequential get and put calls while the locks are held. This is accepted risk (5).

### I6 evidence
- `git status` still lists these as untracked (`??`):
  - `alembic/versions/0119_custom_scene_columns.py`
  - `alembic/versions/0120_scene_media.py`
  - `app/groups/application/scene.py`
  - `app/groups/router/scene.py`
  - `app/groups/infrastructure/media_acl.py`
  - `app/scenes/infrastructure/media_acl.py`
  - `plugins/scenes/src/pages/CustomizePage.tsx`
  - `plugins/scenes/src/components/BackgroundSection.tsx` and `FitControls.tsx`
  - `src/frontend/src/features/scenes/sceneCopy.ts`, which the nginx image now `COPY`s
  - `customScene.ts`, `SceneEditorModal.tsx`, `useOrganizerScene.ts`, `organizerSceneKey.ts`
  - `tests/test_storage_client.py`
- Commit them before building the images, with the user's approval.

### Other fixes checked
- **`nginx.Dockerfile`** copies `sceneLayout.ts` and `sceneCopy.ts` into `/app/src/frontend/src/features/scenes/`, the same relative path the plugin imports from. The `COPY` has several sources and the destination ends with `/`, which Docker requires. Note that `sceneCopy.ts` is untracked (I6): an image built from a clean checkout fails at this `COPY` step, so the failure is loud.
- **`own_template_id`**:
  - The backend sets it in `groups/infrastructure/scenes_acl.py:225,242` (term or group `scene_template_id`), returns it through `OrganizerSceneResponse` (`groups/schemas.py:1215`) and fills it in `groups/application/scene.py:163`.
  - The consumers are `plugins/scenes/src/domain.ts`, `CustomizePage.tsx` and `src/frontend/src/api/scenes.ts`, and the test fixtures are updated.
  - It is additive, and the web and nginx images are deployed together with the backend (runbook step 3), so there is no version skew.

## New nginx Location (W4 fix), Checked
`src/frontend/nginx.conf`:
```
limit_req_zone $binary_remote_addr zone=scene_uploads:10m rate=6r/m;
location ~ ^/api/(groups|terms)/[^/]+/scene/(background|avatar)$ {
    limit_req zone=scene_uploads burst=3 nodelay;
    limit_req_status 429;
    error_page 429 @too_many_requests;
    client_max_body_size 16m;
    proxy_pass http://backend:8080;
}
```
- **Which location wins.** `/api/` is a plain prefix location (no `^~`), so a matching regex takes precedence over it. The only other regex location is the `auth_flows` one, and the two cannot match the same path. The location `= /api/public/search` is exact-match only, so it does not interfere.
- **Which requests it covers.** The regex covers POST `…/scene/{slot}` (upload) and DELETE `…/scene/{slot}` (remove), from `groups/router/scene.py:73,102`. GET and PUT `…/scene` and DELETE `…/scene/custom` do not match (`custom` is not in the alternation), so they stay on `/api/` as the comment says. `$uri` excludes the query string, so `$` anchors correctly.
- **429 envelope.** It reuses `@too_many_requests`, which returns `{"status":429,"error":"Too Many Requests","message":"Za dużo zapytań naraz…"}`. That is the same backend-style envelope the frontend already shows as is.
- **Body size.** `client_max_body_size 16m` is the same as `/api/`. The backend cap is `MAX_UPLOAD_BYTES` = 15 MB, so a body over 16 MB gets nginx's 413 and anything in between gets the backend's Polish 400. Same behaviour as cycle 1.
- **Proxy parity.**
  - The `proxy_set_header` lines (Host, X-Forwarded-For, X-Forwarded-Proto, X-Forwarded-Host) sit at server level. The new location sets no `proxy_set_header` of its own, so it inherits them.
  - The `proxy_pass` target is the same as `/api/`.
  - It keeps the `token_safe` access log, which is fine: the path holds only a UUID.
  - Request buffering is on by default, so nginx reads the whole 16 MB body before it contacts the backend. A slow client does not tie up a uvicorn worker.
- **Logging.** `limit_req_log_level` is not set, so rejections are logged at `error` with the request line. That is harmless here because the path carries no token. The `auth_flows` locations use `info` for privacy reasons that do not apply here.
- **`nginx -t`.** The caller reports that it passed. The syntax matches the existing, working locations.
- **Rate.** 6 requests per minute with a burst of 3, per client address, shared across groups and terms. Organizers behind one NAT share the limit, which is acceptable for an organizer-only action.

## Is the 30 s Read Timeout Safe for 15 MB Uploads?
Yes:
- **What is sent to Spaces.** `images.process_upload` (`app/storage/images.py:43-70`) decodes the upload and encodes `large` (w1600) and `thumb` (w400) WebP renditions. Only those renditions are `put`. The 15 MB original is used for the SHA-256 and never stored, so each PUT is typically tens to hundreds of KB.
- **What the timeout limits.** botocore passes `read_timeout` to urllib3 as the socket timeout. It limits each blocking send or recv, not the total transfer time. Even a multi-MB body is safe as long as each chunk moves within 30 s.
- **Copy-on-write.** `copy_scene_media` (`media/service.py:739`) gets and puts the same small renditions.
- **Retries.** The PUT body is `bytes`, so it is seekable and a retry in standard mode resends it safely.

## Blockers (Must Fix)
None.

## Concerns (Should Fix / Accepted)
- **W3 (warning, security/moderation, accepted):** scene images go public without a scan. Mitigation: name an admin to review `/admin/photos` daily, filtered to „Approved” and the scene kinds, during the first weeks. On a takedown, look for copies with the same `content_sha256`. Fixable: false.
- **W5 (warning, security/privacy, accepted):** the image files of PRIVATE groups are public-read and protected only by the URL. This is now documented precisely. Revisit with signed URLs if sensitive imagery appears. Fixable: false.

## Recommendations (Info)

### N1 (info, resilience): a slow upload can return 504 to the user while the backend commits
- **Where:** `src/frontend/nginx.conf`, scene upload location (no `proxy_read_timeout`, default 60 s).
- **What happens:**
  1. A term's first upload does the image processing, 2 PUTs, and then the copy-on-write: up to 4 GETs and 4 PUTs.
  2. Each of those storage calls can now take up to about 105 s.
  3. Once the response takes longer than nginx's default 60 s, nginx answers 504 while the backend keeps going and may commit.
  4. The user then retries. The dedup key on `content_sha256` and the target limits the damage, but the editor may show an error for a write that succeeded.
- This only happens while Spaces is degraded.
- **Suggestion:** accept it. Optionally set `proxy_read_timeout 120s` on this location, or have the frontend refetch the organizer scene after a 504. Fixable: true.

### N2 (info, behaviour change): the storage bounds apply to every storage user
- The new timeouts and retry limit also apply to item photos, event banners, profile media, the meeting avatar and outbox deletes. Standard mode with 3 attempts in total replaces the legacy default of 5 attempts.
- This is a reasonable tightening. Outbox deletes already retry on later runs.
- No action is needed. It is worth a line in the CHANGELOG if operators track storage behaviour.

### Residual W2 (info): lock hold time while Spaces is slow
- This is accepted risk (5).
- During the rollout, watch `pg_stat_activity` for `Lock` waits on `parties`.

### Carried over
- **I1:** deploy off-peak.
- **I4:** add one INFO line per scene upload.
- **I5:** no error tracking or metrics (pre-existing, project-wide).
- **I6:** commit the untracked files before building (blocks a clean-checkout build).
- **I7:** the downgrade rewrites `media`.

## Next Steps
1. With the user's approval, commit the untracked files listed under I6 before building the images. `sceneCopy.ts` is now required by the nginx image build.
2. Deploy off-peak according to the runbook:
   - verified `pg_dump`
   - tag the images `:pre-scene-custom`
   - build backend, web and frontend
   - start backend first, then the others
   - check `alembic current` = `0120 (head)`
   - re-register the manifest
   - run verification steps 5(a)–(d), including the new grep and the 429 check
3. Name the admin who will review scene images (W3).
4. Optional: `proxy_read_timeout 120s` on the scene upload location (N1).

## Structured Result

```yaml
status: "with_concerns"
recommendation: "GO_WITH_MITIGATIONS"
report_path: "C:\\Users\\karas\\Desktop\\swaptime\\group-thing-app\\.maister\\tasks\\development\\2026-11-30-group-scene-customization\\verification\\production-readiness-reverify.md"
overall_readiness: 91
deployment_risk: "medium"
categories:
  configuration: { score: 95, status: "ready" }
  monitoring: { score: 80, status: "ready" }
  resilience: { score: 90, status: "ready" }
  performance: { score: 88, status: "ready" }
  security: { score: 85, status: "concern_accepted" }
  deployment: { score: 93, status: "ready" }
issues:
  - source: "production_readiness"
    severity: "warning"
    category: "security"
    description: "W3 residual: scene images public without automated scan (accepted risk 1)"
    location: "app/media/service.py::upload_media"
    fixable: false
    suggestion: "Daily /admin/photos review of scene kinds during first weeks"
  - source: "production_readiness"
    severity: "warning"
    category: "security"
    description: "W5 residual: PRIVATE groups' scene files public-read, URL-only protection (accepted risk 3, documented)"
    location: "app/media/service.py (public=True)"
    fixable: false
    suggestion: "Signed URLs if sensitive imagery appears"
  - source: "production_readiness"
    severity: "info"
    category: "resilience"
    description: "N1: nginx default 60 s proxy_read_timeout can 504 a slow upload + copy-on-write that still commits"
    location: "src/frontend/nginx.conf scene_uploads location"
    fixable: true
    suggestion: "proxy_read_timeout 120s on the location, or refetch after 504"
  - source: "production_readiness"
    severity: "info"
    category: "resilience"
    description: "N2: bounded storage timeouts/retries now apply to every storage caller"
    location: "app/storage/service.py"
    fixable: true
    suggestion: "Optional CHANGELOG note"
  - source: "production_readiness"
    severity: "info"
    category: "performance"
    description: "W2 residual: slow-but-successful Spaces can still hold group locks during copy-on-write (accepted risk 5)"
    location: "app/media/service.py::copy_scene_media"
    fixable: false
    suggestion: "Watch pg_stat_activity Lock waits on parties during rollout"
  - source: "production_readiness"
    severity: "info"
    category: "deployment"
    description: "I6: migrations 0119/0120, scene modules, sceneCopy.ts and new tests untracked"
    location: "git working tree"
    fixable: true
    suggestion: "Commit before building images (user approval required)"
  - source: "production_readiness"
    severity: "info"
    category: "deployment"
    description: "I1 off-peak deploy; I7 downgrade rewrites media"
    location: "architecture.md runbook"
    fixable: false
    suggestion: "Follow runbook"
  - source: "production_readiness"
    severity: "info"
    category: "monitoring"
    description: "I4 no success log for scene uploads; I5 no project-wide error tracking/metrics (pre-existing)"
    location: "app/groups/application/scene.py; project-wide"
    fixable: true
    suggestion: "One INFO line per scene upload"
issue_counts:
  critical: 0
  warning: 2
  info: 6
```
