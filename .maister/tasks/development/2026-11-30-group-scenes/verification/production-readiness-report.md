# Production Readiness Report

**Date**: 2026-11-30
**Path**: group scenes change set (uncommitted working tree): migrations 0115–0118, `app/scenes`, settings/groups/search/pages ACLs, `src/frontend/nginx.Dockerfile`, `nginx.conf`, `docker-compose.yml`, `plugins/scenes`, frontend scene views
**Target**: production
**Status**: With Concerns

## TL;DR
- **GO WITH MITIGATIONS.** No feature-specific blockers: migrations are lock-bounded, reversible (lossy, documented), outbox-staged on downgrade and covered by passing round-trip tests (207 scene/boundary/matrix tests passed).
- The new nginx image builds, `nginx -t` passes, and `/plugins/scenes/` serves `index.html` with `Cache-Control: no-cache` and SPA fallback (verified in a throw-away container).
- Main risk is operational: after deploy every existing group and term shows **no scene to participants** until the admin registers the plugin manifest, creates and publishes a template and sets it as default. The runbook does not yet make that a deploy step.
- Secondary: the same-origin plugin iframe (`allow-scripts allow-same-origin`) now has full app privileges; missing hashed assets fall back to HTML 200; the project-wide gaps (no error tracking or metrics) still apply.

## Key Decisions
- Classified the project-wide gaps (no Sentry/error tracking, no metrics, TLS and security headers terminated outside this nginx) as **pre-existing concerns**, not blockers of this change: the change set neither introduces nor worsens them.
- Classified the visible regression (groups lose their visualization) as a **concern with a required mitigation**, not a blocker: it is intentional, recorded in `CHANGELOG.md` and the runbook, the attendee list still renders, and organizers get the „Dodaj scenę grupy” hint.
- Accepted the plain (unguarded) lossy downgrades: the runbook names a `pg_dump` as the only full way back and the migration standard allows plain downgrades when no ledger-linked rows are involved.
- Verified the nginx image by building it under a temporary tag (`prc-scenes-nginx-check`, removed afterwards). Compose was validated only with `docker compose config --quiet`. No environment values were read.

## Open Questions / Risks
- Who creates and publishes the first default scene in production, and when? Until then participants see nothing where the circle/pitch/table used to be. Consider preparing the template right after steps 3–5 (in the same maintenance window) and setting it as default before announcing the release.
- Upload of backgrounds/avatars needs Spaces: with storage disabled the endpoints return 409 „Dodawanie zdjęć jest chwilowo niedostępne”. A template without background still renders (brand-colour fallback), but confirm the production `SPACES_*` presence before the deploy (presence check only).
- Is the production deploy able to **build** the `frontend` image on the VPS (it now runs `npm ci` + `vite build` in a `node:22-alpine` stage, needing registry/network access and RAM), or are images built elsewhere and pushed? The compose service has `build:` but no `image:` tag, so “roll back to the old nginx setup” means reverting `docker-compose.yml`.

## Executive Summary
- **Recommendation**: GO with mitigations
- **Overall Readiness**: 84%
- **Deployment Risk**: Medium (lossy one-way migrations + a visible behaviour change, both documented)
- **Blockers**: 0  Concerns: 6  Recommendations: 5

## Evidence Collected
| Check | Result |
|-------|--------|
| `docker compose config --quiet` | OK |
| `docker build -f src/frontend/nginx.Dockerfile .` | OK; plugin `dist` copied to `/usr/share/nginx/plugins/scenes` |
| `nginx -t` in the built image | syntax ok, test successful |
| `GET /plugins/scenes/`, deep link, `/index.html` | 200 `text/html`, `Cache-Control: no-cache` |
| `GET /plugins/scenes/assets/index-*.js` | 200 `application/javascript`, no Cache-Control (ETag/Last-Modified only) |
| `GET /plugins/scenes/assets/missing.js` | **200 `text/html`** (SPA fallback) |
| `GET /plugins/scenes` (no slash) | proxied to `web` (Next) |
| Backend tests: scene migrations, uploads, templates API, group/term/search scenes, layout, module boundaries, authorization matrix | **207 passed** |
| Leftover `layout_mode` references in app/frontend/matcher/plugins | none |

## Category Breakdown
| Category | Score | Status |
|----------|-------|--------|
| Configuration | 90% | Ready — no new env vars; Spaces reused with a 409 fallback; manifest URL per environment documented |
| Monitoring | 70% | Concerns — orphan-file cleanup failures logged with `logger.exception`; no new metrics; project has `/api/health` but no error tracking (pre-existing) |
| Resilience | 88% | Ready — uploads put files before locking, roll back and delete orphans on failure; writes inside `mapped_transaction_conflicts`; optimistic `updated_at` → 409 |
| Performance | 88% | Ready — constant statement budgets (+0/+1/+2), LEFT JOINs in search/org page; image processing in `asyncio.to_thread`; upload read capped at limit+1; nginx `client_max_body_size 16m` |
| Security | 78% | Concerns — ADMIN-only matrix row 84; same-origin plugin iframe with `allow-same-origin`; no CSP on plugin page; public scene list not rate limited |
| Deployment | 82% | Concerns — complete 0115–0118 runbook (dump, no image-only rollback, backend-before-web, downgrade order, lossy items listed); missing “create default scene” step; image now built on deploy |

## Blockers (Must Fix)
None specific to this change set.

## Concerns (Should Fix)

1. **Visible regression for every existing group — no mitigation step in the runbook** (deployment)
   - Location: `.maister/docs/project/architecture.md` §„Deploy / rollback for group scenes”, `src/frontend/src/features/terms/blocks/TermVisualization.tsx`
   - Issue: with no scene, participants see nothing (only organizers see the hint). No seed or default exists after 0118, and a default needs a published template, which needs the plugin (steps 3–5) to be registered.
   - Fix: add a runbook step after step 5: create at least one template in „Sceny”, publish it, set it as the default in `/admin/settings`, and check a public term page; optionally schedule the deploy so this happens in the same window. Communicate the change to organizers (CHANGELOG entry already exists).

2. **Same-origin plugin iframe has full app privileges** (security)
   - Location: `src/frontend/src/plugins/slots/PluginFrame.tsx` (`SANDBOX = "allow-scripts allow-same-origin …"`), `nginx.conf` `/plugins/scenes/`
   - Issue: served from the app's own origin, `allow-scripts` + `allow-same-origin` lets the frame remove its sandbox and read the parent's localStorage token/DOM. The plugin is first-party and admin-only, so this is an accepted trust boundary change, but any XSS in the editor becomes app XSS, and the „plugins are isolated” assumption no longer holds for this plugin.
   - Fix: record it as an accepted risk in `architecture.md`/`security.md`; keep the plugin dependency-light and free of `dangerouslySetInnerHTML`; consider a CSP header on the `/plugins/scenes/` locations.

3. **Missing hashed assets fall back to `index.html` with 200** (resilience)
   - Location: `src/frontend/nginx.conf`, `location /plugins/scenes/` → `try_files $uri /plugins/scenes/index.html`
   - Issue: after a rebuild an admin tab holding the old `index.html` requests an old chunk and gets HTML (`text/html`, 200) — a confusing module MIME error instead of a 404.
   - Fix: add `location /plugins/scenes/assets/ { root /usr/share/nginx; try_files $uri =404; }` (optionally with `Cache-Control: public, max-age=31536000, immutable` for the hashed files).

4. **The `frontend` service is now built at deploy time and untagged** (deployment)
   - Location: `docker-compose.yml` `frontend.build`, `src/frontend/nginx.Dockerfile`
   - Issue: the deploy host must run `npm ci` and a Vite build (network, RAM, time); there is no `image:` tag, so the rollback to the old nginx setup requires reverting the compose file, and the runbook's step 3 (`up -d --build … frontend`) already builds what step 4 describes as a separate step.
   - Fix: give the service an `image:` tag (e.g. `aj-frontend:<version>`) so a previous image can be retagged on rollback; reorder/merge runbook steps 3 and 4; confirm build resources on the VPS.

5. **No error tracking or metrics for the new admin flows** (monitoring, pre-existing)
   - Location: project-wide (`app/main.py`; only `/api/health`)
   - Issue: storage PUT failures or orphan-delete failures surface only in container logs; the plugin reports `saveState("error")` only to the admin's screen.
   - Fix: keep as the existing project-level gap; at minimum add the `grep "Could not delete orphaned"` line to the post-deploy checks in the runbook.

6. **Lossy, unguarded downgrade — `layout_mode` values are not recoverable** (deployment)
   - Location: `0117_drop_group_layout_mode.py`, runbook step 6
   - Issue: downgrade restores every group as CIRCLE; templates, assignments and the default are lost. Documented, but the only real rollback is the pre-deploy dump.
   - Fix: make the `pg_dump` a hard gate (verify the file exists and is non-empty) before `docker compose up`; optionally export `SELECT id, layout_mode FROM groups` alongside it so PITCH/TABLE groups could be identified later.

## Recommendations (Nice to Have)
1. Rate-limit or cache `GET /api/public/scene-templates` and `GET /api/public/settings/meeting-avatar` (anonymous, uncached; cheap today) — e.g. add them to the `public_reads` zone or send `Cache-Control: public, max-age=60`.
2. Redirect `/plugins/scenes` (no slash) to `/plugins/scenes/` in nginx so a mistyped manifest URL does not fall through to Next.
3. Pin `node:22-alpine` and `nginx:1.27-alpine` by digest (or at least minor), and plan a move off the 1.27 line.
4. Record the `useMeetingAvatar` 5-minute `staleTime` exception in `standards/frontend/data-fetching.md` (the architecture doc notes it is not yet recorded).
5. Add a smoke check to the runbook: `curl -sI https://<host>/plugins/scenes/ | grep -i cache-control` and opening the „Sceny” menu as an admin.

## Next Steps
1. Add the „create, publish and set a default scene” step (Concern 1) to the 0115–0118 runbook and plan it into the deploy window.
2. Add the `/plugins/scenes/assets/` `=404` location (Concern 3) and an `image:` tag for `frontend` (Concern 4).
3. Record the same-origin plugin trust decision (Concern 2).
4. Before deploy: presence-check `SPACES_*`, take and verify the `pg_dump`, then follow runbook steps 1–7.
