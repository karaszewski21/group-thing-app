# Production Readiness Re-verification

**Date**: 2026-12-14
**Path**: user-behaviour analytics: `src/backend/app/analytics/application/rollup.py`, `src/backend/app/main.py`, and the runbook "Deploy / rollback for analytics (migrations 0126–0127)" in `.maister/docs/project/architecture.md`, checked against `verification/production-readiness-report.md`
**Target**: production
**Status**: With Concerns. No new blocker. The `/privacy` gate is still open, and it gates only the flag.

## TL;DR

- **Deploy with `ANALYTICS_ENABLED=false`: GO.** C2 and C3 are fixed in code and covered by tests, and the runbook covers C6, R1 and C4. The job that now always runs is cheap, takes no locks shared with other code, and logs nothing at INFO when it has nothing to do.
- **Set `ANALYTICS_ENABLED=true`: NO-GO until the owner acts.** All six `/privacy` placeholders are still in `PrivacyView.tsx`. `[OKRES]` also needs the real VPS log retention to be checked first, because no compose logging limit was added. Once both are done and the web image is released, turning the flag on is GO.
- **New concerns:** none that block. There are two low notes (N1 and N2 below).

## Item status

| ID | Item | Result | Evidence |
|----|------|--------|----------|
| Blocker | `/privacy` placeholders | **Owner decision, still open.** It gates the flag, not the deploy. | All 6 tokens are still in `src/frontend/src/features/privacy/PrivacyView.tsx` (lines 21, 22, 36, 91, 100 and 112). Runbook step 2 says "never set `ANALYTICS_ENABLED=true` while the page still shows a placeholder." |
| C1 | Placeholder page public from deploy day | **Owner decision, unchanged.** | The footer, the register form and the `/privacy` route ship with the deploy. Accepting this or filling the page first is the owner's call. |
| C2 | Purge depends on rollup success | **Resolved** | `run_rollup` catches any `Exception` from `_roll_up` and rolls back. It always calls `_purge`, then re-raises the original failure. A refused lock inside `_roll_up` returns normally, so the purge still runs and simply stops if the lock is held. Test: `test_runRollup_dayFails_purgesThenReraises`. |
| C3 | No purge while the flag is off | **Resolved** | `main.py` always schedules `_run_analytics_rollup` and passes `roll_up=settings.analytics_enabled`. With `roll_up=False` the run is the purge alone. Tests: `test_runRollup_rollUpOff_purgesOnlyWritingNoRows`; the lifespan end-to-end test checks that the job is registered and purges an old row. Runbook steps 1 (intro) and 10 now say "the job keeps purging raw events past 60 days." |
| C4 | Server log retention vs `[OKRES]` | **Residual, owner decision.** The docs part is done. | Runbook step 2 has the owner check `/etc/docker/daemon.json` (`log-driver`, `max-size`/`max-file`) and the host logrotate for `/var/log/nginx/*.log`, and fix either one before the flag goes on. `deploy/docker-compose.prod.yml` still has no `logging:` block. Until that is verified, the json-file logs of the stack nginx (`token_safe`: IP and UA on every page load) may grow and be kept without limit. |
| C5 | Beacon uses the shared DB pool | **Residual, monitoring.** | Unchanged. It matters only with the flag on, because with the flag off the beacon does no DB work. Watch for pool waits after the flag goes on. |
| C6 | Host vhost reload after the deploy | **Resolved** | The host vhost is now step 3 ("before the deploy, so the beacon route is never served while the host still logs it"). Deploy is step 4. |
| R1 | Runbook omits the matcher build | **Resolved** | Step 4 says the script "builds backend, the matcher, web and the nginx image … (the matcher image is rebuilt and recreated too, with no change of its own)". The step 10 retag loop includes `matcher`. |
| R2 | Unused `RollupResult.did_work` | **Resolved** (incidental) | `RollupResult` now has only `days`, `cohorts` and `purged`, and no `did_work` is referenced in `app/`. |
| R3 | Crawler searches inflate counts | **Unchanged, accepted** | Nice-to-have. The privacy thresholds are intact. |
| R4 | Client sends beacons with the flag off | **Unchanged, accepted** | One 204 per navigation with no DB work. |
| R5 | No Sentry or other error tracking | **Unchanged, project-wide** | Watch the logs for `analytics rollup run failed`. |

## Job safety with the flag off (every 15 min, on every deploy)

- **Cost.** Each run checks out one pool connection and runs one transaction:
  1. `pg_try_advisory_xact_lock`
  2. `SET LOCAL statement_timeout = '30s'`
  3. `DELETE … WHERE id IN (SELECT id … WHERE occurred_at < cutoff ORDER BY occurred_at LIMIT 5000 FOR UPDATE SKIP LOCKED) RETURNING id`

  Step 3 uses `ix_analytics_events_occurred_at`. On an empty table, or one with nothing past the cutoff, it is an empty index range scan. The run stops after the first batch that returns fewer than 5000 rows. That makes 96 tiny transactions a day, which is negligible. The day and cohort SQL (`_due_days`, the domain ACL selects) is not run when `roll_up=False`.
- **Locks.**
  - The advisory key `0x616E616C79746963` is used only by the rollup. The matcher uses a different key (`0x77616E7473`).
  - The lock is a try-lock scoped to the transaction, so a run never waits for it.
  - Row locks are only `FOR UPDATE SKIP LOCKED` on `analytics_events`, a table nothing else writes to while the flag is off.
  - No other table is touched, and there is no interaction with user-facing locks.
  - The job uses `max_instances=1`, plus the scheduler defaults `coalesce=True` and `misfire_grace_time=None`, so runs never overlap or pile up.
  - On shutdown, `scheduler.shutdown(wait=False)` cancels the run. The open transaction rolls back and the next run redoes it (safe).
- **Logging noise.**
  - A run with `days=0` and `purged=0` logs the summary at DEBUG, so it adds nothing at INFO with the flag off. The one exception is the first runs 60 or more days after collection stopped: those log `purged=N` once at INFO, which is useful.
  - A lost race gives one WARNING.
  - Any other error gives one `logger.exception` and is never re-raised, so the scheduler loop survives.
  - The startup line still shows `ANALYTICS_ENABLED=False`.
- **Privacy correctness.** With the flag off, no rows are written. Rows collected earlier are now deleted when they pass 60 days, which matches „Pojedyncze zapisy usuwamy po 60 dniach”.

## New concerns

- **N1 (low, resilience).** In the failure path, `await db.rollback()` runs before the purge. If the original failure was a broken connection, that rollback, or the first `_locked` call in `_purge`, can raise a second exception. That second exception is what gets logged (the original stays as `__context__` in the traceback), and that run skips its purge. The next run retries both. No action needed; this note only explains why the log might show a connection error and not the day's error.
- **N2 (low, monitoring).** A day that keeps failing (for example a `57014` timeout) now logs one full traceback every 15 minutes, 96 a day, and it still blocks the later days and the cohorts. Purging continues, so retention is safe. Aggregation stays stuck until someone acts. This is intended as a signal. Without error tracking (R5), the runbook grep in step 7 is the only alert, so check it on the days after the flag goes on.

## Executive Summary

- **Recommendation**:
  - Deploy with the flag off: **GO**.
  - Enable the flag: **NO-GO** until the owner fills in `/privacy`, verifies log retention and sets `[OKRES]` to match. Then **GO with mitigations**: watch C5 and N2.
- **Overall Readiness**: 92%
- **Deployment Risk**:
  - Low with the flag off.
  - Medium with the flag on, until C4 is verified.
- **Blockers**: 1 (it gates the flag only)  Concerns: 3 residual (C1, C4, C5) + 2 low new (N1, N2)  Recommendations: 3 open (R3, R4, R5)

## Category Breakdown

| Category | Score | Status |
|----------|-------|--------|
| Configuration | 90% | Pass. The flag defaults to false. The placeholder gate is still open. |
| Monitoring | 80% | Pass with concerns. Logs only; failures log a traceback every 15 min (N2). |
| Resilience | 95% | Pass. The purge no longer depends on aggregation or on the flag. |
| Performance | 90% | Pass. The always-on job costs almost nothing. C5 matters only with the flag on. |
| Security / Privacy | 85% | Pass with concerns. Retention is enforced. Log retention behind `[OKRES]` is not verified yet. |
| Deployment | 98% | Pass. Vhost before deploy, matcher mentioned, explicit rollback. |

## Next Steps

1. Deploy with `ANALYTICS_ENABLED=false`, following runbook steps 1, 3, 4 and 5 in that order.
2. Owner:
   1. Check the Docker daemon and logrotate retention on the VPS, or add a compose `logging:` limit.
   2. Fill in all six `/privacy` placeholders, with `[OKRES]` matching that retention.
   3. Release the web image.
3. Turn the flag on (step 6). Then watch `analytics rollup:` and `analytics rollup run failed` (step 7) and the pool behaviour (C5), and run the smoke test (step 8).
