# Implementation verification: account plans and Organization statistics

## TL;DR
- **Final verdict after one fix cycle: ✅ Passed.** 0 critical issues remain and 2 warnings stay open, neither a code defect:
  - W4: the feature has not been run in the real app yet. Phase 12 (E2E) will do it.
  - W5: commit `AccountProfileSection.tsx` together with this feature.

  Not code defects either: W6 and W7 are standards suggestions. Of the info items, I5 is won't-fix and 14 are accepted (I9, I11, I12, I14–I18, I20, I22–I26); the rest are fixed. The first cycle found 0 critical / 9 warnings / 26 info; the fixes are in "Fix & Re-Verification History" below.
- All 76 of 76 plan steps are done.
- The feature tests pass:
  - backend: 293 passed in 13 files during the reality check, and 39 passed in 5 files during the production-readiness check;
  - frontend: 86 passed in 12 files;
  - the full suites ran during implementation and showed no new failures over the baseline.
- The production-readiness check gives a **GO**, with low risk.
- The main open point: the feature has not yet run in the real app (the local database is at 0121). Phase 12 (E2E) covers that.

## Open Questions / Risks
- The feature has not yet been seen running in the real app (local database at 0121). Phase 12 (E2E) covers this.
- To commit this feature, the untracked `AccountProfileSection.tsx` (other uncommitted work that `AccountView.tsx` imports) must be committed with it, or the web build breaks.
- `inventory_transactions.occurred_at` has no index. The recent-items subquery is now limited to the meetings' own reservations and bounded by a 5-second timeout. Add an index only if the ledger grows large.

## Executive summary
Two free plans, Użytkownik and Organizacja Basic, now enforce admin-editable caps on groups, featured items and scenes. The plan is derived from owning an Organization. Owners and admins see Organization statistics. All five reviews found the core paths correct: the lock and transaction for the group cap, the authorization rows, the cache headers, and the migration's reversibility. The remaining items are performance hardening, copy, documentation and small cleanups.

## Implementation plan verification (completeness checker)
- 76 of 76 steps (100%), with code spot-checked for every group.
- Deviations, all acceptable:
  - `test_scene_migrations.py` needed no change;
  - the race test runs at the service level, not over HTTP.

## Test suite
The verification phase skipped the full-suite run (`skip_test_suite: true`); the suites ran in implementation group 10.

| Suite | Result | Comparison with baseline |
|---|---|---|
| Backend full suite | 2369 passed / 3 failed | The 2 failures caused by this feature were fixed. Only the stale 0053 test still fails, and it was already failing. |
| Frontend vitest | 26 failures in 11 files | 18 baseline failures plus 8 that come from earlier committed changes (commit 6022a66 and SearchView), not from this feature. |
| mypy | 15 | Same as the baseline. |
| ruff (`app tests`) | 28 | Baseline is 34. None of the 28 is in a feature file. |
| eslint | 40 | Baseline is 39. The extra finding is not in a feature file but is not identified (warning W8). |
| typecheck | 0 | — |

The verification agents re-ran the targeted tests:
- reality check: backend 293 passed, frontend 86 passed;
- production check: 39 passed.

## Standards compliance
Mostly compliant: 19 of the 19 standards that apply are followed. Info notes:
- the counted-attendance rule is duplicated;
- `SECTION_LABEL` is duplicated;
- some changes are formatter-only;
- one docstring line is too long.

## Documentation
Complete:
- `architecture.md` has the plans and statistics section and the 0122 runbook;
- `INDEX.md` matches it.

Minor gaps:
- the work log does not explicitly close the GroupFormDescription question (W9);
- the Standards Reading Log section is still a placeholder.

## Optional reviews

| Review | Status | Critical | Warnings | Info |
|---|---|---|---|---|
| Code review | issues_found | 0 | 2 | 12 |
| Pragmatic | appropriate | 0 | 2 | 6 |
| Production readiness | GO, with concerns, about 90% | 0 | 2 | 4 |
| Reality check | issues found; code complete, not seen running | 0 | 2 | 5 |
| Completeness | passed_with_issues | 0 | 2 | 7 |

Visual fidelity has not been checked yet; Phase 12 (E2E) will produce `visual-fidelity.md`.

## Issues requiring attention (deduplicated)

### Warnings

| # | Source | Issue | Location | Fixable |
|---|---|---|---|---|
| W1 | code, production | The hand-over stats `recent` EXISTS is correlated per row, and `inventory_entries.reservation_id` and `reservations.term_id` have no index. Fix: rewrite it as an uncorrelated `IN (select …)`, and add partial indexes CONCURRENTLY in a new revision. | `inventory/application/hand_over_stats.py:42-71` | yes |
| W2 | production | The owner and admin stats reads have no statement timeout. Fix: `SET LOCAL statement_timeout`, as `app/search` does. | `pages/application/account_reads.py` | yes |
| W3 | code | The admin panel copy uses the second person („Twoje”). Fix: third-person copy for `audience="admin"`. | `OrganizationStatsPanel.tsx:12-13,50` | yes, wording needs approval |
| W4 | reality | The feature has not run in the real app: the local database is at 0121 and the backend runs old code. Fix: `alembic upgrade head`, restart, then click through (Phase 12). | environment | yes |
| W5 | reality | The commit depends on the untracked `AccountProfileSection.tsx`. Fix: commit them together. | `AccountView.tsx` | yes, at commit time |
| W6 | pragmatic | Tests that create more than 3 groups per user need `set_plan_limits`, which caused regressions twice. Fix: a standard in `backend-testing.md`, if the user approves. | `tests/conftest.py` | doc |
| W7 | pragmatic | `api/organizations.ts` is mocked in 17 test files. Fix: a possible future standard; nothing to change now. | frontend tests | optional |
| W8 | completeness | ESLint 40 vs 39: the extra finding is not named. | work-log | yes |
| W9 | completeness | GroupFormDescription is not explicitly closed in the work log. Group 10 found it pre-existing (the label changed in commit 6022a66). | work-log | yes |

### Info
| # | Issue | Location |
|---|---|---|
| I1 | The counted-attendance rule exists in two copies, SQL and Python. Fix: a parity test or a shared column helper. (Raised by 4 reviews.) | `organizer_stats.py:64-73`, `repository._counted_attendance` |
| I2 | `_require_group_slot` raises the 409 without `db.rollback()`, so the Party lock is held until the session closes. | `circles.py:84-90` |
| I3 | A repeat `/mine` call now moderates the name first: a failing name gives 400 instead of the existing group, and `architecture.md` does not mention it. | `circles.py:133-134` |
| I4 | The `lock_owner_party` docstring is stale; the lock is now also the group-cap lock. | `repository.py:823` |
| I5 | The 0122 downgrade could restore the settings values from the USER plan row (optional). | `0122_account_plans.py:89-104` |
| I6 | The admin stats query fires while `useMyOrganization` is still loading, so an admin who owns the page sends one wasted request. | `PublicOrganizationPage.tsx:28-29` |
| I7 | `MY_PLAN_KEY` is not invalidated on a group-create 409. | `AppDataContext.tsx:428` |
| I8 | PlansPage's `role="status"` mounts together with its text, so it may not be announced. | `PlansPage.tsx:233-237` |
| I9 | Hard-coded hex colours in PlansPage, consistent with SettingsPage. | `PlansPage.tsx:18-56` |
| I10 | An empty corner `<th>` in the stats table. | `OrganizationStatsPanel.tsx:70` |
| I11 | `SECTION_LABEL`/`FOCUS_RING` are duplicated in 4 files. | account and organization-public |
| I12 | Owner stats accept `mcp:read` through row 49 (a decision for the user). | `pages/router/account.py:37-46` |
| I13 | Dead re-exports `limits_for`/`PlanLimits` in pages `plans_acl`. | `pages/infrastructure/plans_acl.py` |
| I14 | `PlanLimits.code` is never read. | `plans/service.py` |
| I15 | Formatter-only hunks, which add review noise. | `circles.py`, `router/circles.py`, `inventory_bridge.py` |
| I16 | The genitive „1 vs many” rule is written 3 times. | `groupLimit.ts`, `planUsage.ts`, `circles.py` |
| I17 | The `GroupLimitTail` type mixes a flag with display text. | `groupLimit.ts` |
| I18 | `EMPTY_ORGANIZER_STATS` is passed through 2 facades. | `groups/service.py`, `pages/groups_acl.py` |
| I19 | `createCircle` is unused and would now return 403. | `api/groups.ts` |
| I20 | The static „Do 10 grup” can drift from the admin-set limit. | `AccountProfileSection.tsx:17,111` |
| I21 | The item counts are tested only with hand-built ledger rows; no test runs a real take and confirm. | `test_organization_stats.py` |
| I22 | Other „Dodaj grupę” entry points (Start, `/add`) are not blocked in advance (by decision); the server returns 409. | — |
| I23 | Pre-existing: `get_own_circle` returns 404 when the first leadership points at a deleted group. | `circles.py` |
| I24 | The downgrade loses the per-plan limits (documented). | runbook |
| I25 | The old web's settings save returns 400 between the backend and web deploys (documented). | runbook |
| I26 | One docstring line is too long, and the work log's Standards Reading Log is a placeholder. | `scenes/service.py:11`, work-log |

## Overall assessment

| Dimension | Result |
|---|---|
| Implementation | ✅ 100% |
| Tests | ✅ No new failures (results taken from the implementation phase, plus targeted re-runs) |
| Standards | ⚠️ Mostly compliant |
| Documentation | ✅ Complete (minor work-log gaps) |
| Code review | ⚠️ 2 warnings |
| Pragmatic | ✅ Appropriate |
| Production | ✅ GO |
| Reality | ⚠️ Not yet seen running (Phase 12) |

## Recommendations
1. Fix W1 (uncorrelated query + indexes), W2 (statement timeout), I2 (rollback), I4, I7, I8, I10, I13, I19, I1 (parity test), I21 (real-flow stats test), W8/W9 (work log).
2. Ask the user about W3 (admin copy) and I12 (whether owner stats accept `mcp:read`).
3. Apply the migration locally and verify in Phase 12 (W4).
4. Commit `AccountProfileSection.tsx` together with this feature (W5).

## Verification checklist
- [x] Completeness checker run, report on disk
- [x] Test suite: skipped in verification (passed in implementation group 10)
- [x] Code review, pragmatic review, production readiness and reality check run; all reports on disk
- [x] Overall status determined

## Fix & Re-Verification History

The user's decisions in cycle 1:
- apply the recommended fixes;
- use third-person admin copy;
- keep `mcp:read` access to the owner stats (I12 is accepted, no change).

| Issue | Fix | Re-check |
|---|---|---|
| W1 | `recent` rewritten as an uncorrelated `IN (select …)`; migration 0123 adds partial `ix_reservations_term_id` and `ix_inventory_entries_reservation_id`, built CONCURRENTLY; both indexes declared in the models; migration test added. | resolved: reverify review plus `test_hand_over_stats_migration` |
| N1, found in re-check | The subquery read every ledger entry from the last 30 days. It is now limited to the meetings' own reservations (`at_meetings`). | resolved: 19 targeted tests pass |
| W2 | `SET LOCAL statement_timeout = '5s'` on both stats reads; error 57014 becomes a 503. Statement-count pins updated: owner 6, admin 5. | resolved: 503 test |
| W3 | Third-person admin copy („tej organizacji”). | resolved: tests |
| W8 | The extra eslint finding does not exist: HEAD also has 40, so the 39 baseline was out of date. | resolved |
| W9 | The GroupFormDescription failure was already there: the label changed in commit 6022a66. Recorded in the work log. | resolved |
| I1 | Parity test between the two copies of the counted-attendance rule. | resolved |
| I2 | Rollback before the group-cap 409. | resolved |
| N2, found in re-check | The 409 message is now built before the rollback. | resolved |
| I3 | `architecture.md` now says a repeat `/mine` moderates the name first. | resolved |
| I4 | Docstring updated. | resolved |
| I6 | The admin stats read waits for `useMyOrganization`. | resolved: test |
| I7 | `MY_PLAN_KEY` is invalidated on a 409. | resolved: test |
| I8 | The status region stays mounted. | resolved: test |
| I10 | The corner cell is now `<td>`. | resolved |
| I13 | Dead re-exports removed. | resolved |
| I19 | `createCircle` removed. | resolved |
| I21 | Real take → confirm stats test added. | resolved |
| I26 | The work log's Standards Reading Log placeholder is still there; the standards are listed in every group entry. | accepted |
| W6 | Standard `set_plan_limits` documentation | open; I will suggest it as a standards update |
| W7 | Suggested standard: a read used by only one or two views gets its own api module. | open; optional future standard |
| I5 | Downgrade restoring the old settings values from the plan rows | won't fix; the downgrade is lossy and documented |
| I9, I11, I14–I18, I20, I22–I25 | Style and duplication notes, decisions already taken, documented risks. | accepted |

Fix tests:
- backend: 41 + 139 passed during the fixes, then 19 targeted tests passed after N1/N2;
- frontend: 166 passed and 7 failed, all 7 the known AppPage baseline failures;
- typecheck 0, mypy 15, ruff clean.

Re-check report: `verification/code-review-reverify.md`.
