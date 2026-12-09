# Production Readiness Report

**Date**: 2026-12-08
**Path**: account-plans feature (migration 0122, `app/plans`, group cap, Organization stats, frontend plans/stats views)
**Target**: production
**Status**: With Concerns

## TL;DR

- **Recommendation: GO.** No blockers were found.
- Migration 0122 is sound. It runs under `SET LOCAL lock_timeout = '5s'` in one transaction. The seed rows meet every CHECK. The downgrade restores the original 0113/0119 column shapes, defaults and CHECKs exactly. The migration and feature tests pass: 39 passed in 5 files, run during this check.
- The 0122 runbook in `architecture.md` is complete. It covers `pg_dump` first, backend before web, the backend container exiting on a `lock_timeout`, no image-only rollback, a lossy downgrade from the new image, dump restore, and presence-only configuration checks.
- The main concern is performance. The item-count statement in the Organization stats has no index on `reservations.term_id` or `inventory_entries.reservation_id`. EXPLAIN (seqscan disabled) shows two things:
  - It reads every FULFILLED reservation on the platform, not just this owner's.
  - Its "last 30 days" EXISTS runs once per matching reservation, and each run scans all of `inventory_entries`.
- This is harmless at demo scale: 46 reservations and 2,276 entries in the dev DB. It grows roughly as the owner's hand-overs × the whole ledger. The spec chose "no new indexes" on purpose and listed a follow-up measurement.
- An old web running against the new backend only breaks the admin `/admin/settings` save (400) until web is deployed. This is documented. No old-web user flow calls `POST /api/groups`, which is now ADMIN-only. `createCircle` exists in `api/groups.ts` but nothing calls it.

## Key Decisions

- **GO, not GO WITH MITIGATIONS.** By the user's decision this is a demo app with no real users and no grandfathering. The stats query cost does not matter at current data volumes, so the index follow-up does not need to come before the deploy.
- **Scope.** Project-wide checks are out of scope for this feature: health endpoint, error tracking (Sentry), HTTPS, CORS, rate limits and the dependency audit. This release adds no endpoint class, environment variable or infrastructure that changes them. They are not counted as blockers here.
- **Schema plus seed in one revision is accepted.** It follows the 0113 exception and is recorded in the migration docstring and in `architecture.md`.

## Open Questions / Risks

- **Stats scaling (warning).** Add a partial index `ix_reservations_term_id` (`WHERE term_id IS NOT NULL`) and `ix_inventory_entries_reservation_id`, built CONCURRENTLY in their own revision, before Organizations build up real history. Or measure first, as the spec planned. The stats reads also have no transaction-scoped `statement_timeout`, unlike `app/search`.
- **Old web between the two deploys (info).** The old `/admin/settings` page shows "undefined" in the two removed limit fields, and saving it returns 400. Only admins are affected, and the window is short. This is documented in the runbook.
- **Downgrade is lossy (info, documented).** The admin's per-plan limits are lost, and `app_settings` limits come back at 3/20. The pre-deploy `pg_dump` is the only way to recover the old values.

## Executive Summary

- **Recommendation**: GO
- **Overall Readiness**: 90%
- **Deployment Risk**: Low
- **Blockers**: 0 · Concerns: 2 · Recommendations: 4

## Category Breakdown

| Category | Score | Status |
|----------|-------|--------|
| Configuration | 100% | Ready. No new environment variables. Limits live in the DB and can be tuned without a deploy. Seed values are inside the CHECK ranges. |
| Monitoring | 85% | Acceptable. 409/400s are user-facing and consistent with existing caps. No new log lines, which is fine for synchronous request paths. |
| Resilience | 95% | Ready. The cap runs under the Party `FOR NO KEY UPDATE` lock inside `mapped_transaction_conflicts`. A refused create writes nothing. The race test is green. The idempotent `/mine` branch commits instead of rolling back, which avoids `MissingGreenlet`. |
| Performance | 70% | Concern. Statement counts are constant (5/4/6/7), but the item-count statement in the stats lacks supporting indexes. |
| Security | 95% | Ready. Admin rows 89/91/92 are ADMIN. `/api/plans/me` is READ with no `mcp:*`. Owner stats come only through `mine` (404 without an Organization). Responses are `private, no-store`. Leaderless create is now ADMIN-only. |
| Deployment | 95% | Ready. The runbook is complete and the migration is reversible. The downgrade test and the 0113/0119 migration tests are updated. |

## Migration 0122 Review

- `upgrade()`:
  - `SET LOCAL lock_timeout = '5s'`, then `CREATE TABLE plans` with `pk_plans`, `uq_plans_code` and three named range CHECKs.
  - The two seed rows get explicit `gen_random_uuid()` and naive-UTC `now()` values. USER 3/3/3 and ORGANIZATION_BASIC 10/5/10 are inside 0–100 / 0–20 / 0–100.
  - Finally it drops both `app_settings` CHECKs and columns.
  - It takes an ACCESS EXCLUSIVE lock on the single-row `app_settings` only briefly. `lock_timeout` makes the backend exit instead of piling up behind a long reader, and the runbook covers the retry.
- `downgrade()`:
  - It re-adds `max_featured_items` with server default 3, then drops the default, exactly as 0113 did.
  - It re-adds `max_user_scenes` with server default 20, which is kept, exactly as 0119 did. It restores both CHECKs under their original names, then drops `plans`.
  - The order is reverse-dependency safe, since nothing references `plans`.
- Tests: `tests/test_plans_migration.py`, the updated `test_featured_items_migration.py` and `test_user_scene_migration.py`. The feature suites pass: 39/39 in this check. The work log reports the full backend suite green except the known stale 0053 baseline test.
- The dev DB is at 0121, so this check did not apply 0122 to it. The testcontainers tests exercise upgrade and downgrade.

## Backward Compatibility

| Pair | Result |
|------|--------|
| New backend + old web | Works except the admin settings save (400, documented). The old "Dodaj grupę" flows (`/mine`, `/mine/new`) still work and now return 409 at the cap, which the old views show as a server error. No old caller of `POST /api/groups` exists in web or plugins. |
| Old backend + new web | Not allowed. The new web calls `/api/plans/me`, `/api/admin/plans` and the stats routes. The runbook says "never the web image ahead of the backend". |
| Old backend image on a 0122 DB | Will not start: unknown revision, and it reads the dropped columns. The runbook says there is no image-only rollback. |

## Blockers (Must Fix)

None.

## Concerns (Should Fix)

1. **Stats item-count statement scans the platform's FULFILLED reservations and the whole `inventory_entries` per row.**
   - **Location**: `src/backend/app/inventory/application/hand_over_stats.py` (`count_fulfilled_hand_overs`); the indexes are missing in `app/inventory/models.py`.
   - **Evidence**: EXPLAIN with `enable_seqscan=off` on the dev DB:
     - Reservations are read through `ix_reservations_giver_user_id_status` with only `status='FULFILLED'` as the index condition. `term_id`/`event_id` are applied as hashed-subplan filters.
     - The correlated `recent` EXISTS is `SubPlan 1`. Per row, it runs a full index scan of `ix_inventory_entries_transaction_id` with `Filter: reservation_id = r.id`.
   - **Fix**: add a new revision with partial `ix_reservations_term_id` and `ix_inventory_entries_reservation_id`, built CONCURRENTLY in `autocommit_block()` as 0120 does. Optionally, also wrap the stats reads in `SET LOCAL statement_timeout`.
2. **No statement timeout on the stats reads.**
   - **Location**: `src/backend/app/pages/application/account_reads.py` (owner/admin stats).
   - **Fix**: use a transaction-scoped `SET LOCAL statement_timeout`, as `app/search` does, so a slow stats panel cannot hold a connection. The panel already "never breaks the page" on the frontend.

## Recommendations (Nice to Have)

1. Remove the unused `createCircle` from `src/frontend/src/api/groups.ts` now that `POST /api/groups` is ADMIN-only. Otherwise a future caller will get a 403 for non-admins.
2. `AccountProfileSection`'s static "Do 10 grup" text may drift from an edited Basic limit (already an accepted risk). Read it from `/api/plans/me` later.
3. The counted-attendance rule is duplicated: as SQL in `organizer_stats._counted_term_attendance` and in Python in `repository._counted_attendance`. Consider a parity test.
4. Before deploy, optionally confirm that no existing USER has more than 3 own scenes, groups or featured marks, if the demo should not show "4 z 3". The data stays either way, as designed.

## Next Steps

1. Deploy per the 0122 runbook: `pg_dump`, backend, verify `alembic current` = 0122 and the two plan rows, then web right after.
2. Before real-user data builds up, start a follow-up: measure the stats on seeded volume and add the two partial indexes plus a stats statement timeout.
3. Clean up `createCircle` at the next frontend touch.

## Structured Result

```yaml
status: "with_concerns"
recommendation: "GO"
overall_readiness: 90
deployment_risk: "low"
issue_counts: { critical: 0, warning: 2, info: 4 }
```
