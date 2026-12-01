# Production Readiness Re-verification (cycle 1)

**Date**: 2026-11-30
**Path**: group scenes change set (migrations 0115–0118, `app/scenes`, `src/frontend/nginx.conf`, `src/frontend/nginx.Dockerfile`, `docker-compose.yml`, runbook in `.maister/docs/project/architecture.md` §„Deploy / rollback for group scenes (migrations 0115–0118)”)
**Target**: production
**Previous report**: `verification/production-readiness-report.md` (6 concerns, 5 recommendations)
**Status**: Ready (with residual, accepted concerns)

## TL;DR
- **GO.** All six previous concerns are resolved or reduced to documented, accepted risks; no blockers.
- nginx fixes verified in a throw-away container: `/plugins/scenes` → `301 Location: /plugins/scenes/` (relative); a real hashed asset → 200 `application/javascript` with `Cache-Control: public, max-age=31536000, immutable`; a missing asset → **404** (was 200 HTML); `index.html` and deep links still 200 with `no-cache`; `nginx -t` OK.
- Runbook now has the verified `pg_dump` hard gate, the optional `layout_mode` CSV export/restore, tag-before-build with `pre-scenes` tags and build-once/`up --no-build`, a deploy-day step that creates/publishes/sets the default scene and meeting avatar, and the orphan-file log grep.
- Remaining items are small: two runbook wording nits (host-side `pg_restore`, single psql session for the CSV restore) and the pre-existing project gaps (no error tracking/metrics, no CSP on the plugin page, uncached public scene reads).

## Key Decisions
- Treated Concern 2 (same-origin plugin iframe) as **resolved by acceptance**: `architecture.md` line ~597 now records it as an accepted risk with the rule that a third-party plugin must never be served from the app origin. A CSP on `/plugins/scenes/` stays a recommendation.
- Treated Concern 5 (no error tracking/metrics) as **residual, pre-existing**: the requested minimum mitigation (the `grep "Could not delete orphaned"` post-deploy check) is in the runbook; the project-wide gap is not introduced by this change.
- Treated Concern 6 (lossy unguarded downgrade) as **resolved**: the dump is a hard gate with a read-back check, and the old `layout_mode` values can be restored from the optional CSV without a full restore.
- Evidence gathering: `docker compose config --quiet` only; nginx image built under the temporary tag `prc-scenes-reverify`, run with `--add-host backend/web:127.0.0.1`, container and image removed afterwards. No environment values were read or printed.

## Open Questions / Risks
- Step 1 says `pg_restore --list pre-scenes.dump` — the VPS host may not have PostgreSQL client tools. Running it inside the container (`docker compose exec -T postgres pg_restore --list < pre-scenes.dump`) avoids a false "gate failed" or a skipped check.
- Step 6's CSV restore (`\copy` into a temporary table, then `UPDATE`) only works if both run in **one** psql session (temp tables are session-scoped); a single `psql` invocation with both commands should be spelled out.
- Step 3 `up -d --no-build backend web frontend` starts the services together; "backend before web" holds only loosely (web has no hard dependency on a migrated backend). The window is seconds and the old web is already stopped, so acceptable.
- The first scenes deploy has no `aj-frontend:pre-scenes` image; the nginx rollback is the old `docker-compose.yml` + `nginx.conf` from git (documented). Make sure that git revision is noted before the deploy.
- Spaces presence (`SPACES_*`, presence check only) must still be confirmed before step 5, since the admin uploads in step 5 need storage.

## Executive Summary
- **Recommendation**: GO
- **Overall Readiness**: 91% (was 84%)
- **Deployment Risk**: Medium → Low-Medium (still lossy one-way migrations, now fully gated and documented)
- **Blockers**: 0  Concerns: 2 (residual, pre-existing/accepted)  Recommendations: 6

## Evidence Collected
| Check | Result |
|-------|--------|
| `docker compose config --quiet` | OK |
| `docker build -f src/frontend/nginx.Dockerfile .` | OK |
| `nginx -t` (upstreams resolved via `--add-host`) | syntax ok, test successful |
| `GET /plugins/scenes` | **301**, `Location: /plugins/scenes/` (relative, `absolute_redirect off`) |
| `GET /plugins/scenes/`, `/plugins/scenes/deep/link` | 200 `text/html`, `Cache-Control: no-cache` |
| `GET /plugins/scenes/assets/index-ChuU97SG.js` | 200 `application/javascript`, `Cache-Control: public, max-age=31536000, immutable` |
| `GET /plugins/scenes/assets/missing.js` | **404** (was 200 `text/html`) |
| `docker-compose.yml` `frontend.image` | `aj-frontend:latest` |
| Runbook §0115–0118 steps 1–7 | read in full; see table below |
| Temp container/image | removed |

## Previous Issues — Status
| # | Previous issue | Status | Evidence |
|---|----------------|--------|----------|
| 1 | Visible regression, no "create default scene" step | **Resolved** | Runbook step 5: create + publish a scene, set „Domyślna scena”, upload „Domyślny awatar spotkania”, check a public term page and a `/search` tile, right after manifest registration |
| 2 | Same-origin plugin iframe has full app privileges | **Resolved (accepted risk)** | `architecture.md` „Accepted risk: same-origin sandbox”; CSP remains a recommendation |
| 3 | Missing hashed assets fall back to HTML 200 | **Resolved** | `location /plugins/scenes/assets/ { try_files $uri =404; immutable }`; verified 404 / immutable |
| 4 | `frontend` built at deploy, untagged | **Resolved** | `image: aj-frontend:latest`; step 3 tags `pre-scenes`, builds once (`docker compose build backend web frontend`), starts with `--no-build`, notes VPS build resources; first-deploy rollback via git |
| 5 | No error tracking/metrics | **Residual (pre-existing)** | Orphan-file grep added to step 5; project-level gap unchanged |
| 6 | Lossy, unguarded downgrade | **Resolved** | Step 1 hard gate with `pg_restore --list` read-back and off-host copy; optional `layout_mode` CSV export + restore in step 6 |
| R2 | `/plugins/scenes` without slash fell through to Next | **Resolved** | 301 verified |
| R5 | Smoke check in runbook | **Resolved** | Step 3 checks `no-cache` on `index.html` and 404 on a missing asset |

## Category Breakdown
| Category | Score | Status |
|----------|-------|--------|
| Configuration | 92% | Ready — named frontend image; no new env vars; manifest URL per environment documented |
| Monitoring | 72% | Concern (pre-existing) — `/api/health` only, no error tracking/metrics; orphan-file grep in the runbook |
| Resilience | 93% | Ready — missing chunks now 404; uploads/rollbacks unchanged from cycle 0 |
| Performance | 90% | Ready — hashed assets immutable-cached; public scene reads still uncached (cheap) |
| Security | 82% | Ready with accepted risk — same-origin plugin documented; no CSP on plugin page |
| Deployment | 94% | Ready — gated dump, tag-before-build, build-once, deploy-day scene step, ordered lossy downgrade, restore path |

## Blockers (Must Fix)
None.

## Concerns (Should Fix)
1. **No error tracking or metrics** (monitoring, pre-existing, project-wide) — `app/main.py`. Keep as the known project gap; the runbook grep covers this feature's orphan-file failures.
2. **Runbook wording nits** (deployment, fixable) — `architecture.md` step 1: run `pg_restore --list` inside the postgres container (`docker compose exec -T postgres pg_restore --list < pre-scenes.dump`); step 6: give the CSV restore as one psql session (create temp table, `\copy … FROM STDIN`, `UPDATE`, in a single invocation).

## Recommendations (Nice to Have)
1. CSP header (`frame-ancestors 'self'`, `script-src 'self'`) on the `/plugins/scenes/` locations.
2. Add `GET /api/public/scene-templates` and `/api/public/settings/meeting-avatar` to the `public_reads` limit zone, or send `Cache-Control: public, max-age=60`.
3. Pin `node:22-alpine` / `nginx:1.27-alpine` more tightly (digest) and plan a move off nginx 1.27.
4. Record the `useMeetingAvatar` 5-minute `staleTime` exception in `standards/frontend/data-fetching.md`.
5. Note the git revision of the pre-scenes `docker-compose.yml`/`nginx.conf` in the deploy log for the first-deploy nginx rollback.
6. Confirm `SPACES_*` presence (presence check only) before runbook step 5.

## Next Steps
1. (Optional, 5 minutes) Fix the two runbook wording nits.
2. Presence-check `SPACES_*`, then follow runbook steps 1–5 in one off-peak window.
3. Watch the orphan-file grep and the backend logs during the first days.
