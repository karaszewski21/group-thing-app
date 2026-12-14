# Production Readiness Report

**Date**: 2026-12-14
**Path**: user-behaviour analytics (`src/backend/app/analytics/`, migrations 0126–0127, beacon `POST /api/visits`, nginx/compose/env files, runbook in `.maister/docs/project/architecture.md`)
**Target**: production
**Status**: With Concerns

## TL;DR

- **Deploying with `ANALYTICS_ENABLED=false`: GO WITH MITIGATIONS.** Both migrations only create empty tables under `lock_timeout = '5s'`, both have a tested downgrade-then-upgrade round trip, the flag defaults to `false` in all five places, and with it off nothing is collected, the job is not scheduled and the beacon answers 204 without touching the DB.
- **Turning on `ANALYTICS_ENABLED=true`: NO-GO for now.** The only blocker is the gate you already know about: `/privacy` still has 6 placeholders (`[NAZWA ADMINISTRATORA]`, `[ADRES]`, `[E-MAIL]`, `[DOSTAWCA HOSTINGU]`, `[DATA OSTATNIEJ ZMIANY]`, `[OKRES]`). Once they are filled in and released, and the host vhost has been reloaded (runbook step 4), turning it on is GO.
- **No code blockers.** 41 analytics tests pass in this run (deploy-config, migration, rollup, ingest: 28.8 s). The work log records the full suites green, apart from known baseline failures.
- **Main concerns:**
  1. The `/privacy` page with its placeholders goes public as soon as you deploy. It is linked from the footer and the register form, even with the flag off.
  2. Raw-event purging (the 60-day promise) only runs inside the rollup. It stops when the flag is off and when a day keeps failing.
  3. The `[OKRES]` for server logs must match a real log retention. The prod compose sets no Docker log rotation.

## Key Decisions (as found in code/runbook)

- The flag gates the deploy only for collection. Schema, `/privacy`, the footer link and the admin page ship at once; the flag is flipped later (runbook steps 2 and 6).
- There is no image-only rollback past 0126. Rollback is: flag off first (keeps the data), or `alembic downgrade 0125` from the new image (lossy), then retag `:previous`.
- The beacon is fail-open: it always answers 204 for a valid body and 400 only for an invalid one. It is Bearer-only for identity, drops bots by User-Agent and caps each `visit_id` at 200 events per process-hour.
- Privacy: no IP, UA, full URL, e-mail or token columns. Search phrases reach the permanent aggregates only when:
  - they come from ≥3 distinct visits,
  - they are ≤60 characters,
  - they contain no run of 3 digits and no `@`,
  - they are in the day's top 50.

  Sources seen in fewer than 3 visits are folded into „inne” at read time.
- The access log is off for `/api/visits` in both the stack nginx and the host nginx.

## Open Questions

1. Should `/privacy` (with placeholders) really be public from deploy day? The runbook gates only the flag. Filling the placeholders before the deploy itself would avoid a public legal page showing `[NAZWA ADMINISTRATORA]`.
2. What should happen to raw `analytics_events` when the flag is switched off for longer than 60 days? Today they are kept indefinitely (the purge job is not scheduled), which goes against „Pojedyncze zapisy usuwamy po 60 dniach”.
3. What value will `[OKRES]` (server log retention) take, and what enforces it? Docker `json-file` logs have no `max-size`/`max-file` in `deploy/docker-compose.prod.yml`, so the stack nginx and uvicorn logs are kept without a limit unless the VPS daemon config sets one.

## Risks

- **Privacy/legal (medium):** the 60-day retention depends on the rollup succeeding (see C2) and on the flag staying on.
- **Shared-IP undercount (low):** 2 r/s with burst 20 per client address. Users behind carrier NAT or in an office share one bucket, and the client silently drops beacons that get 429.
- **Pool pressure (low):** each recorded beacon checks out its own pool connection (default pool 5 + overflow 10, `pool_timeout` 30 s). The 2 s `statement_timeout` does not bound the wait for a connection.
- **Ordering (low):** after step 3 (deploy) and before step 4 (host vhost reload), the host's default access log records beacon requests. Nothing is stored in the DB while the flag is off, and the page loads themselves are logged anyway.

## Executive Summary

- **Recommendation**: GO with mitigations (deploy with the flag off); NO-GO for setting `ANALYTICS_ENABLED=true` until the `/privacy` placeholders are filled in.
- **Overall Readiness**: 88%
- **Deployment Risk**: Low (flag off) / Medium (flag on: retention and privacy-notice accuracy)
- **Blockers**: 1 (it gates the flag, not the deploy)  Concerns: 6  Recommendations: 5

## Category Breakdown

| Category | Score | Status |
|----------|-------|--------|
| Configuration | 90% | Pass: flag default false everywhere; blank value counts as unset; placeholder gate open |
| Monitoring | 80% | Pass with concerns: INFO/WARNING/traceback log lines; no job health surface beyond logs and `computed_at` |
| Resilience | 85% | Pass with concerns: advisory lock, idempotent days, fail-open writes; purge is coupled to rollup success |
| Performance | 88% | Pass: statement timeouts, batched purge, capped days per run; the beacon uses the shared pool |
| Security / Privacy | 85% | Pass with concerns: rate limit, 4k body, access log off, strict schema; placeholders public; log retention unenforced |
| Deployment | 95% | Pass: create-only migrations, lock_timeout, tested round trip, dump in deploy script, explicit rollback |

## Verified Checks

### Migrations 0126 / 0127
- `src/backend/alembic/versions/0126_analytics_daily.py` and `0127_analytics_events.py`:
  - Both start with `SET LOCAL lock_timeout = '5s'` (upgrade and downgrade) and only `CREATE TABLE`/`CREATE INDEX` on new, empty tables. No existing table is locked or rewritten, and nothing is backfilled.
  - The non-concurrent index is fine on an empty table.
  - Names follow the standard (`pk_`, `uq_`, `ck_`, `ix_`). `uq_analytics_daily_key` uses NULLS NOT DISTINCT (Postgres 15+; the image is pg18).
  - Downgrades drop objects in reverse dependency order and are unguarded and lossy, as the docstrings and runbook say.
- Tests pass: `test_migration0127_downgradeUpgrade_dropsOnlyEventsAndRestoresHead`, `test_migration0126_downgradeUpgrade_dropsBothTablesAndRestoresHead`, plus the constraint tests.

### ANALYTICS_ENABLED flag
- Default `false` in all five places:
  - `app/config.py` (`analytics_enabled: bool = False`; a blank value falls back to the default through `_blank_email_setting_is_unset`)
  - `.env.example`
  - `docker-compose.yml` (`${ANALYTICS_ENABLED:-false}`)
  - `deploy/docker-compose.prod.yml` (`${ANALYTICS_ENABLED:-false}`)
  - `deploy/env.prod.example`
- `test_analyticsEnabled_envAndComposeFiles_defaultFalse` pins this.
- The startup log line includes `ANALYTICS_ENABLED=%s` (`app/main.py` lifespan).
- With the flag off:
  - The beacon does no DB work (`router/ingest.py`).
  - `record_event` returns at once (`application/record.py`).
  - The rollup job is not added to the scheduler (`app/main.py`).

### Rollup job (every 15 minutes)
- `app/main.py`: `_run_analytics_rollup` is scheduled with `max_instances=1`, `coalesce=True` and no misfire grace.
  - It runs in its own session.
  - `40P01`/`40001` → one WARNING (`analytics rollup lost a race`).
  - Any other error → `logger.exception("analytics rollup run failed")`, never re-raised.
  - Summary `analytics rollup: days=… cohorts=… purged=… ms=…` at INFO only when days or purged > 0, otherwise at DEBUG.
- `app/analytics/application/rollup.py`:
  - Every transaction (day, cohorts, each purge batch) takes `pg_try_advisory_xact_lock(ANALYTICS_ROLLUP_LOCK)` and stops the run when refused, then sets `SET LOCAL statement_timeout = '30s'`.
  - At most 14 days per run (`MAX_DAYS_PER_RUN`).
  - Each day is a delete + re-insert, so re-runs and interrupted runs are idempotent.
- Retention: `RAW_RETENTION_DAYS = 60`. Purge works in batches of 5000 × at most 20 (100k rows per run), with `FOR UPDATE SKIP LOCKED`, and deletes only `analytics_events` (the daily facts stay).
- Shutdown: `scheduler.shutdown(wait=False)` cancels a running rollup. Its open transaction rolls back and the day is redone on the next run (safe).

### Beacon `POST /api/visits`
- Stack nginx (`src/frontend/nginx.conf`, `src/frontend/nginx/locations.conf`):
  - `limit_req_zone … zone=analytics_events:10m rate=2r/s`
  - `location = /api/visits` with `limit_req … burst=20 nodelay`, `limit_req_status 429` → `@too_many_requests` (defined), `client_max_body_size 4k`, `access_log off`
  - Proxy headers inherited from the server-level `proxy_set_header`.
  - An exact match, so it wins over any `/api` prefix.
- Real client IP: `TRUSTED_PROXY: 172.16.0.0/12` in the prod compose makes `40-public-host.sh` write `set_real_ip_from` + `real_ip_header X-Forwarded-For`, so the per-IP limit sees clients, not the host proxy.
- Host vhost (`deploy/host-nginx-gooo.pl.conf`): `location = /api/visits` with `access_log off`, overwriting `X-Forwarded-For $remote_addr` (no client spoofing). It sets no rate limit (the stack does that), which is correct.
- Backend:
  - `PageViewRequest` uses `extra="forbid"`, a route regex, max lengths and control-character checks.
  - 204 with `Cache-Control: no-store`; ingest has a 2 s `statement_timeout` and is fail-open with one WARNING carrying only the exception type.
  - The uvicorn access log line has no User-Agent and only the nginx container's address.
- Tests: `test_visitsLocation_stackAndHostNginx_logOffAndLimited`, `test_visitsLocation_stackNginx_beforeApiPrefixWithZoneDeclared`, and 24 ingest cases.

### Runbook „Deploy / rollback for analytics (migrations 0126–0127)”
It covers:
- a slug-collision query
- the `/privacy` gate before the flag
- deploying through `deploy/remote-deploy.sh` (which tags `:previous`, builds, writes `pg_dump -Fc` to `/var/backups/gooo/pre-deploy-<date>-<rev>.dump`, then `up -d --remove-orphans` and a health wait)
- `alembic current` = `0127 (head)`
- the host vhost reload before the flag
- a flag-off health check, then turning the flag on with presence-only checks
- watching the backfill
- a smoke test with count-only log greps
- handling an objection without echoing personal data
- a rollback order: flag off → downgrade from the new image → retag → up, with "never `compose up` before the retag"

`restart: unless-stopped` is on the prod backend, so the `lock_timeout` retry claim holds. Secret handling is presence-only throughout.

## Blockers (Must Fix)

1. **`/privacy` placeholders. This gates `ANALYTICS_ENABLED=true`, not the deploy (user decision).**
   - **Location:** `src/frontend/src/features/privacy/PrivacyView.tsx`. Six placeholder tokens are still present: `[NAZWA ADMINISTRATORA]`, `[ADRES]`, `[E-MAIL]`, `[DOSTAWCA HOSTINGU]`, `[DATA OSTATNIEJ ZMIANY]`, `[OKRES]`.
   - **Fix:** the owner fills them in, then release the web image. Only after that, runbook step 6.
   - Fixable: true (content), but it needs the owner's data.

## Concerns (Should Fix)

1. **C1. Placeholder privacy page is public from deploy day.**
   - **Location:** `components/layout/SiteFooter.tsx`, `features/auth/RegisterForm.tsx` and the `/privacy` route. All ship with the deploy whatever the flag.
   - **Recommendation:** fill in the placeholders before the deploy, or accept that a legal page shows template tokens for a while.
2. **C2. The 60-day purge depends on the rollup succeeding.**
   - **Location:** `rollup.py::run_rollup`. `_purge` runs only after every due day and the cohorts succeed.
   - A day that keeps failing (for example a 30 s `57014`) raises every run, so the purge never runs.
   - When a lock is refused, the run returns before the purge. That is harmless because the next run purges.
   - **Recommendation:** run `_purge` regardless of how the day and cohort steps end (for example in its own try/finally path, still under the lock), so retention does not depend on aggregation. Fixable: true.
3. **C3. Retention while the flag is off.**
   - Switching the flag off (runbook step 10 „the data stays”) also stops the purge, so raw rows that carry `party_id`, `visit_id` and search phrases outlive 60 days.
   - **Recommendation:** schedule the purge independently of the flag, or add a runbook step: when switching off for good, `DELETE FROM analytics_events WHERE occurred_at < now() - interval '60 days'` periodically, or truncate the table.
4. **C4. Server log retention vs the `[OKRES]` promise.**
   - **Location:** `deploy/docker-compose.prod.yml`. No `logging:` options are set. The stack nginx `token_safe` log (IP + UA for every page load) and uvicorn logs go to Docker `json-file` with no rotation, unless the VPS daemon config sets it.
   - **Recommendation:** set `logging: {driver: json-file, options: {max-size: …, max-file: …}}` (or confirm `/etc/docker/daemon.json`), and confirm the host `/var/log/nginx` logrotate period. Then fill `[OKRES]` to match.
5. **C5. The beacon uses the shared DB pool.**
   - **Location:** `application/ingest.py`, `app/db.py` (default pool, `pool_timeout` 30 s).
   - Under a burst, a beacon may wait up to 30 s for a connection, holding a request slot and competing with user requests. The 2 s statement timeout starts only after the connection is checked out.
   - **Recommendation:** watch for it after turning the flag on. If pool waits appear, consider a short `pool_timeout` for the beacon path or a small dedicated engine.
6. **C6. Host vhost order.** Runbook step 4 (host vhost reload) comes after step 3 (deploy), but the new web image starts sending beacons right after step 3.
   - **Recommendation:** move the host vhost copy and reload ahead of step 3. It is harmless before the deploy because it only forwards.

## Recommendations (Nice to Have)

- **R1.** The runbook step 3 text says the deploy script builds "backend, web and the nginx image". The script also builds `matcher`. A one-word fix.
- **R2.** `RollupResult.did_work` is unused (work log). Remove it in a cleanup.
- **R3.** Bot filtering applies to the beacon only. The `search` server event is recorded for any first-page search from any UA. Crawlers on `/search` (rate limited at 5 r/s) can inflate `searches`/`searches_zero`. The phrase thresholds keep personal data safe, but counts may be noisy.
- **R4.** The client sends beacons even with the flag off: one extra 204 request per navigation. This is acceptable, and a frontend gate could be added later if the volume matters.
- **R5.** Error tracking (Sentry or similar) is not set up for the project as a whole. This predates the feature and is out of its scope. For now, rollup failures surface only as log tracebacks: grep `analytics rollup run failed` after turning the flag on.

## Next Steps

1. Deploy with `ANALYTICS_ENABLED=false` using `deploy/remote-deploy.sh` (runbook steps 1, 3 and 5), with the host vhost reload (step 4) done before or right after it. Verify `alembic current` = `0127 (head)`.
2. Decide on C1: fill `/privacy` before the deploy if possible.
3. Fix C2/C3 (separate the purge from aggregation and from the flag) before turning the flag on, or record them as accepted risks.
4. Settle log retention (C4) and fill `[OKRES]` to match it, together with the other placeholders. Release the web image.
5. Turn the flag on (step 6), watch the backfill and the `analytics rollup:` lines (step 7), and run the smoke test (step 8), including the count-only check that `/api/visits` has 0 lines in both access logs.
