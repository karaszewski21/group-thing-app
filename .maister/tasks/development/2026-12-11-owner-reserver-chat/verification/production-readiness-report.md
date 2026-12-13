## TL;DR

- **Recommendation: GO with mitigations** (unchanged). This is re-verification #2, limited to the 0124–0125 runbook (`.maister/docs/project/architecture.md` lines 1239–1252).
- **W1 (restore into a 0125 database) is resolved.** Step 8 now restores into an empty database. It runs `DROP DATABASE aj WITH (FORCE)` and `CREATE DATABASE aj OWNER aj` from the `postgres` maintenance database, then `pg_restore --exit-on-error`, then checks `alembic_version` = `0123`. This works with `deploy/docker-compose.prod.yml` and `deploy/remote-deploy.sh` (details below).
- **W2 (`:previous` being overwritten) is resolved.** The new step 6 says not to re-run the deploy until the rollback is decided, and to rebuild from the pre-release commit if `:previous` was overwritten. Downgrade is renumbered to step 7, and every cross-reference (steps 2, 6, 8 → 5, 7 (b), 6) is consistent.
- **Two small doc notes remain, both informational (not blockers or concerns).** (a) Step 1 says the pre-deploy dump is "the only way to keep blocks, reports, bans and TERM_ORG threads across a restore". That is wrong: the dump is at 0123 and contains none of them. (b) Step 6's rebuild has to happen **after** step 7 (a), because the downgrade needs the new image as `:latest`.
- Readiness **93%** (was 90%), deployment risk **Low–Medium**. Blockers 0, concerns 5 (all carried over), recommendations 7.
- Static analysis only. Nothing was run on a host, and no secret value was read or printed.

## Key Decisions

- **W1 and W2 are marked resolved**, not residual. The new commands are correct for this stack. The leftover notes are wording issues that would not mislead an operator into a broken state. Note (b) comes closest, but an operator who rebuilds too early would find out at once, because the downgrade fails with "Can't locate revision 0124" and changes nothing.
- **`WITH (FORCE)` is enough.** Step 8 stops backend, matcher and web first. `frontend` (nginx) never connects to the database. `restart: unless-stopped` does not restart containers stopped by hand. FORCE ends any session that is left, such as an operator's `psql`. Since `-c` runs the `DROP` on its own, outside a transaction block, it is allowed.
- **Carried concerns 3–7 from the earlier passes were not re-checked against code**, because this pass only covered the runbook. Project-wide gaps (no error tracking, no metrics) stay under Recommendations, as before.

## Open Questions

- Is the immediate archive wanted for current production data? Every thread idle for more than 90 days becomes read-only as soon as 0125 lands. The owner should confirm before the push to `main` (carried over).
- Should the deploy workflow itself refuse to run while a failed release is undecided, for example with a lock file? Step 6 now covers this in the docs only (carried over, optional).

## Risks

- Rollback is lossy: blocks, reports, bans, TERM_ORG threads, `CHAT_REPORTED` bells and every `admin_alert` row are lost. There is no image-only rollback past 0124. Both are documented. The restore path now works, but it loses every write since the dump.
- Step 8 runs `pg_restore` without `--single-transaction`. A failed restore leaves a partly restored database. The runbook handles this: "treat a non-zero exit as a failed restore (stop and investigate)", and the operator can repeat the DROP/CREATE. Adding `--single-transaction` would make a failure clean (Recommendation 6).
- When a migration hits its 5 s `lock_timeout`, the backend restart-loops. This is documented, with a read-only `pg_stat_activity` query for finding the blocker.

---

# Production Readiness Report

**Date**: 2026-12-11
**Path**: C:\Users\karas\Desktop\swaptime\group-thing-app (uncommitted chat-improvements changes; runbook in `.maister/docs/project/architecture.md`)
**Target**: production
**Status**: With Concerns

## Executive Summary
- **Recommendation**: GO with mitigations
- **Overall Readiness**: 93%
- **Deployment Risk**: Low–Medium
- **Blockers**: 0  Concerns: 5  Recommendations: 7

## Category Breakdown
| Category | Score | Status |
|----------|-------|--------|
| Configuration | 95% | Ready. No new env var; checks are presence-only. |
| Monitoring | 75% | With concerns. No error tracking or metrics (pre-existing). |
| Resilience | 90% | Ready. Unchanged. |
| Performance | 90% | Ready. Unchanged. |
| Security | 90% | Ready. Unchanged. |
| Deployment | 95% | Ready. The rollback and restore paths now match the stack; two wording notes remain. |

## Re-verification #2: step 8 (restore) and step 6 (`:previous`)

| Runbook claim | Source | Result |
|---|---|---|
| The dump is at 0123 | `remote-deploy.sh` l.31–38: `pg_dump` runs before `compose up -d` | Matches. Only a re-run of the script would produce a 0125 dump; step 6 forbids that, and step 1 says to note the file name. |
| `psql -U aj -d postgres` | compose l.21–23 (`POSTGRES_USER: aj`, `POSTGRES_DB: aj`); the official entrypoint (which the pgvector image is built on) creates `aj` as superuser, and initdb always creates the `postgres` database | Works. Connecting to `postgres` is needed, since you cannot drop the database you are connected to. |
| `DROP DATABASE aj WITH (FORCE)` | PostgreSQL 13+, and the image is pg18; `-c` runs each command as its own statement, outside a transaction block | Works. FORCE ends any session left over after `compose stop backend matcher web`. `frontend` holds no DB connection. |
| `-v ON_ERROR_STOP=1` with two `-c` | psql | If the DROP fails, the CREATE is skipped, and the operator sees the error before doing anything else. |
| `CREATE DATABASE aj OWNER aj` | from `template1`, with the cluster's encoding and locale, the same as the original `POSTGRES_DB` database | Works. Collation matches the original. |
| `pg_restore -U aj -d aj --exit-on-error < <dump>` via `compose exec -T` | `-Fc` archive on stdin (sequential restore, no `-j`); same image, so pg_dump and pg_restore versions match | Works. As superuser, `aj` re-creates `pg_trgm` (0086) and `vector` (0100), both shipped in `pgvector/pgvector:0.8.7-pg18-trixie`, and owns every object. |
| The `alembic_version` check prints `0123` | dump taken at 0123 | Correct guard. |
| "then retag `:previous` → `:latest` as in step 7 (b) (or rebuild per step 6) and `compose up -d`" | compose `image: gooo-*:latest`, no `--build` | Correct. The old backend's `alembic upgrade head` is a no-op at 0123. |
| Step 6: every run of the script retags `:latest` → `:previous` | `remote-deploy.sh` l.19–23 | Matches |
| Step 6: rebuild with `compose build` from the pre-release commit | `compose build` tags `gooo-*:latest` | Works, but see Note (b): it must come after step 7 (a). |
| Cross-references: step 2 → 5, step 6 → 7 (b), step 8 → 7 (b) and 6 | lines 1246, 1250, 1252 | Consistent after the renumbering |

## Blockers (Must Fix)

None within this change's scope.

## Concerns (Should Fix)

1. **Admin alert mail bypasses suppressions, the daily cap and the verified-address gate** (carried over). It is documented and bounded by the per-day idempotency key. Accept the risk, or add a per-reporter daily cap later.
2. **The limiter is per process** (carried over). This is correct with the single uvicorn worker (compose l.45). Revisit on any scale-out.
3. **The release changes behaviour right away** (carried over). Idle threads are archived at once, and an old `/admin/settings` tab gets 400 on save during the deploy window. Both are documented in step 3.
4. **There is no edge rate limit on the report and block routes** (carried over). App-level guards exist; an nginx `limit_req` is optional.
5. **The admin lists are capped at 100 with no pagination** (carried over, accepted risk).

Resolved in this pass:
- ~~W1: step 8 restored with `pg_restore --clean` into a 0125 database~~. **Resolved**: it now restores into an empty database.
- ~~W2: `:previous` holds only one generation~~. **Resolved** in the docs by step 6.

## Recommendations (Nice to Have)

1. Add error tracking and basic metrics (project-wide, pre-existing).
2. Have `remote-deploy.sh` print `alembic current` after a healthy start.
3. Add a periodic log line or metric for the NEW chat report count.
4. Add an expression index on `greatest(last_message_at, reopened_at)` if inbox volume grows.
5. Handle the `parties` FKs without ON DELETE when account deletion is built (documented).
6. **Two notes on the runbook wording** (fixable: true, doc only):
   - (a) Step 1 (l.1245): "it is the only way to keep blocks, reports, bans and TERM_ORG threads across a restore" is wrong. The 0123 dump contains none of them, and step 8 restores the state from *before* they existed. Suggested wording: "it is the only way back to the exact pre-deploy data (step 8)".
   - (b) Step 6 (l.1250): say that the rebuild from the pre-release commit replaces step 7 (b) and is done **after** step 7 (a). The downgrade needs the new image as `:latest`. After the rollback, return the VPS checkout to `main` so the workflow's next `git pull` works.
7. In step 8, consider `pg_restore --single-transaction --exit-on-error`, so that a failed restore leaves an empty database instead of a partial one.

## Next Steps

1. Optionally apply Recommendation 6 (two short doc edits) and 7.
2. Confirm that the immediate 90-day archive is wanted for current production data.
3. Push to `main`. After the script reports healthy, check that `compose exec -T backend alembic current` prints `0125 (head)` and that `SELECT message_archive_days FROM app_settings;` returns 90.
4. Check `EMAIL_ENABLED` by presence only before relying on admin alerts. `EMAIL_NOTIFICATIONS_ENABLED=false` does not stop them.

```yaml
status: "with_concerns"
recommendation: "GO_WITH_MITIGATIONS"
report_path: "C:\\Users\\karas\\Desktop\\swaptime\\group-thing-app\\.maister\\tasks\\development\\2026-12-11-owner-reserver-chat\\verification\\production-readiness-report.md"
overall_readiness: 93
deployment_risk: "low-medium"
categories:
  configuration: { score: 95, status: "ready" }
  monitoring: { score: 75, status: "with_concerns" }
  resilience: { score: 90, status: "ready" }
  performance: { score: 90, status: "ready" }
  security: { score: 90, status: "ready" }
  deployment: { score: 95, status: "ready" }
issues:
  - { source: "production_readiness", severity: "warning", category: "security", description: "admin_alert mail bypasses suppressions/cap/verified gate", location: "app/email/sending.py", fixable: false, suggestion: "Accept as documented or add per-reporter cap" }
  - { source: "production_readiness", severity: "warning", category: "resilience", description: "Per-process new-conversation limiter", location: "app/messaging/application/send_limiter.py", fixable: false, suggestion: "Revisit on scale-out" }
  - { source: "production_readiness", severity: "warning", category: "deployment", description: "Immediate archive and old-bundle settings 400 during deploy window", location: "architecture.md step 3", fixable: false, suggestion: "Confirm with owner" }
  - { source: "production_readiness", severity: "warning", category: "performance", description: "No nginx limit_req on report/block routes", location: "nginx/locations.conf", fixable: true, suggestion: "Optional limit_req zone" }
  - { source: "production_readiness", severity: "warning", category: "performance", description: "Admin lists capped at 100, no pagination", location: "admin_moderation.py::LIST_LIMIT", fixable: false, suggestion: "Accepted risk" }
  - { source: "production_readiness", severity: "info", category: "deployment", description: "Step 1 claims the pre-deploy (0123) dump keeps blocks/reports/bans/TERM_ORG threads; it contains none", location: ".maister/docs/project/architecture.md:1245", fixable: true, suggestion: "Reword: the only way back to the exact pre-deploy data" }
  - { source: "production_readiness", severity: "info", category: "deployment", description: "Step 6 rebuild must happen after step 7 (a), since the downgrade needs the new image as :latest", location: ".maister/docs/project/architecture.md:1250", fixable: true, suggestion: "State that the rebuild replaces 7 (b) and follows 7 (a); return the checkout to main afterwards" }
  - { source: "production_readiness", severity: "info", category: "deployment", description: "pg_restore without --single-transaction leaves a partial DB on failure", location: ".maister/docs/project/architecture.md:1252", fixable: true, suggestion: "Add --single-transaction" }
issue_counts:
  critical: 0
  warning: 5
  info: 8
```
