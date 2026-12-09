# Code Review Report: re-verification after the cycle 1 fixes

**Date**: 2026-12-08
**Path**: account plans feature, the files touched by the cycle 1 fixes
**Scope**: all (static review plus targeted tests)
**Status**: ⚠️ Issues Found (info only, nothing blocking)

## TL;DR

All 13 fixed items checked are **resolved**. The fixes introduce no critical issues and no warnings. There are two new informational notes:

- **N1**: the W1 rewrite now scans the whole platform's ledger for the last 30 days, and the new entries index does not serve that query.
- **N2**: the I2 409 message is built after the rollback rather than before it. This is safe, because it uses only plain values.

Targeted tests all pass:

- backend: 19 passed (`test_organization_stats`, `test_hand_over_stats_migration`, `test_group_cap`)
- frontend: 28 passed (`OrganizationStatsPanel`, `PlansPage`, `PublicOrganizationPage`)
- ruff is clean on the changed backend files.

## Summary
- **Critical**: 0
- **Warnings**: 0
- **Info**: 2 (new)

## Fix verification

| Issue | Result | Evidence |
|---|---|---|
| W1 hand-over `recent` correlated, no indexes | Resolved (see N1) | `hand_over_stats.py:42-53` is now an uncorrelated `Reservation.id.in_(select InventoryEntry.reservation_id … occurred_at >= since)`. `0123` builds `ix_reservations_term_id` and `ix_inventory_entries_reservation_id` as partial indexes (`WHERE col IS NOT NULL`) `CONCURRENTLY` in `autocommit_block()`, drops an INVALID leftover, then uses `IF NOT EXISTS`. The models declare both (`models.py:281-285, 384-388`). `test_hand_over_stats_migration.py` covers the downgrade and upgrade round trip and an existing valid index. |
| W2 no statement timeout on the stats reads | Resolved | `account_reads.py::_stats_time_limit` runs `SET LOCAL statement_timeout = '5s'` and maps 57014 to `ServiceUnavailableException` (other `DBAPIError`s re-raised), the same as `search.py:981-997`. Both stats reads wrap their whole body. `test_organizationStats_statementTimeout_returns503` passes. |
| W3 second-person admin copy | Resolved | `OrganizationStatsPanel.tsx` `COPY.admin` uses „tej organizacji” and „pierwszym spotkaniu organizacji”, and the admin lock line reads „Widoczne dla właściciela i administratorów”. Tests at `OrganizationStatsPanel.test.tsx:66-84`. |
| I10 empty corner `<th>` | Resolved | The corner cell is now `<td />` (`OrganizationStatsPanel.tsx`, thead). |
| I6 admin stats fire while `useMyOrganization` loads | Resolved | `PublicOrganizationPage.tsx:29` uses `enabled = isAdmin && !myOrganization.loading && owner === null`. `loading` is `token !== null && isPending`, so a non-404 error still lets the admin read run, which is correct. `PublicOrganizationPage.test.tsx:424-459` asserts that the stats are not called. |
| I7 `MY_PLAN_KEY` not invalidated on a 409 | Resolved | `AppDataContext.tsx:428,432` invalidates on success and on `hasStatus(err, 409)`. A StaleDataError 409 also invalidates, which does no harm. |
| I8 `role="status"` mounted with its text | Resolved | `PlansPage.tsx:233-235`: the `Text role="status"` is always mounted and only its content toggles. |
| I2 Party lock held through the 409 | Resolved (see N2) | `circles.py:86-92` calls `await db.rollback()` before both `BusinessConflictException`s. The exception is not a `DBAPIError`, so `mapped_transaction_conflicts` lets it through untouched and does not roll back twice. No ORM attribute is read after the rollback: `limits` is the frozen `PlanLimits` dataclass, `count` is an `int`, and the router (`router/circles.py:99,115`) only receives the exception, so there is no MissingGreenlet risk. `test_group_cap.py` passes, including the concurrent last-slot test. |
| I4 stale `lock_owner_party` docstring | Resolved | `repository.py:823-826` now names the group-cap role. |
| I13 dead `limits_for`/`PlanLimits` re-exports | Resolved | `pages/infrastructure/plans_acl.py` imports only `PLAN_NAMES, Plan, PlanCode, load_plans, plan_code_for`, and nothing in `app/pages` references the removed names. |
| I19 unused `createCircle` | Resolved | Removed from `api/groups.ts`. `CreateCircleRequest` is kept as the base of `CreateAdditionalCircleRequest`. |
| I1 two copies of the counted-attendance rule | Resolved (with a parity test) | `test_countedAttendance_statsAndAttendeeListRules_agree` compares `organizer_stats._counted_term_attendance()` with `repository._counted_attendance(closed_at)` on an open and a closed list, with rows withdrawn before and after the close. The two copies remain, now pinned by this test. |
| I21 item counts only from hand-built ledger rows | Resolved | `test_getMyOrganizationStats_giftTakenAndConfirmedAtEndedTerm_countsItemGiven` runs the real listing, a take in the term and the `confirm-transaction` HTTP call, then expects `items_given == (1, 1)`. |
| Docs (architecture.md, INDEX.md 0123) | Resolved | `architecture.md:618,629-632` now gives the statement counts 6/7, 6 and 5 including the `SET LOCAL`, and the `:1200-1208` runbook has step 2a for 0123 and a downgrade note. INDEX.md now reads „migrations 0122–0123”, (6/7, 6, 5 …) and has the 0123 index sentence. |

## Informational (new)

### N1: the `recent` subquery scans the whole platform's 30-day ledger (info, performance)
- **Location**: `src/backend/app/inventory/application/hand_over_stats.py:42-53`
- **Description**: The subquery sits inside an aggregate `FILTER`, so PostgreSQL runs it as a hashed SubPlan that is evaluated once and in full. It reads every ledger entry posted in the last 30 days, platform-wide. `inventory_transactions.occurred_at` has no index, so the transactions table is read in full, and the new partial `ix_inventory_entries_reservation_id` does not serve this shape. The new partial `ix_reservations_term_id` still helps the outer `term_id IN (…)` filter.
- **Why it matters**: The cost grows with the platform's total activity, not with the Organization's. At demo scale this is fine, and the 5 s timeout (W2) turns the worst case into a 503 instead of a hang.
- **Suggestion** (optional): limit the subquery to the same reservations, for example add `InventoryEntry.reservation_id.in_(select Reservation.id where term_id IN term_ids OR event_id IN event_ids)`, which lets the entries index serve it. Otherwise, add an index on `inventory_transactions(occurred_at)` when the ledger grows. `fixable: true`.

### N2: the 409 message is built after the rollback (info, quality)
- **Location**: `src/backend/app/groups/application/circles.py:87-92`
- **Description**: The f-string and `group_limit_message(...)` run after `db.rollback()`. They read only `PlanLimits` (a frozen dataclass) and an `int`, so nothing expires and there is no lazy load. This is safe today, but a future change that reads an ORM attribute there would break after the rollback. Building the message into a local before the rollback would make the order robust.
- `fixable: true`, cosmetic.

## Metrics
- Potential vulnerabilities: 0
- N+1 query risks: 0. The stats statement counts are pinned at 6 and 5.

## Prioritized Recommendations
1. (Optional) N1: limit the `recent` subquery to the Organization's reservations so the new entries index serves it.
2. (Optional) N2: build the 409 message before `db.rollback()`.
