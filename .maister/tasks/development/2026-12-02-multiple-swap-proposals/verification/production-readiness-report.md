# Production Readiness Report

**Date**: 2026-12-02
**Path**: multiple pending swap proposals per item (migration 0121, withdraw route, SWAP_WITHDRAWN, read-shape changes)
**Target**: production (the app is pre-release dev; findings are graded at production rigor and noted where dev changes the weight)
**Status**: With Concerns

## TL;DR
- **GO with mitigations.** The feature has no deploy blockers of its own. The migration is small, reversible and tested (round trip, unique index, view, downgrade mapping). The runbook covers backend-before-web ordering, the duplicate pre-check, the downgrade and the dev matcher reset.
- **Two gating items come from the working tree, not from the feature design:**
  1. Eight feature files are **untracked**: the migration, `swap_offers.py`, four test files and two frontend components. An image built from a commit that leaves them out fails at import or at the web build.
  2. `tsc --noEmit` fails on an **unrelated** uncommitted edit (`SceneLibraryView.tsx:7` unused `viewPath`). `next build` type-checks, so the web image cannot be built from this tree as it is.
- Other risks are minor. The rollback downgrade is lossy and unguarded, which is documented. The owner may get more mail through propose/withdraw cycles, limited by the existing e-mail daily cap.

## Key Decisions
- **No feature blockers.** Health checks, error tracking, pooling, timeouts and security headers are unchanged platform concerns; this change does not touch them. They were judged out of scope for this delta.
- **The untracked files and the tsc error are graded as pre-build conditions, not code defects.** Each is a one-step fix (`git add`; remove the unused import, or keep the unrelated scene/search edits out of this build).
- **An unguarded, lossy downgrade is acceptable** for a pre-release dev app. The losses are bounded: WITHDRAWN is mapped to REJECTED, SWAP_WITHDRAWN bells are deleted, and unsent mail is deleted while sent mail is kept. The runbook states all of it. Several pending proposals on one listing survive a downgrade, and the old code then shows the item as reserved by one of them. This is documented and accepted.
- **The unique index is built in the transaction, not CONCURRENTLY.** That is fine because `swap_proposals` is small, and `SET LOCAL lock_timeout = '5s'` bounds the lock wait.

## Open Questions / Risks
1. **Will the deploy commit include all eight untracked files?** Missing `0121_multiple_swap_proposals.py` means no schema change. Missing `swap_offers.py` means the backend fails at import. Missing `MyProposalCard.tsx`/`SwapProposalList.tsx` means the web build fails.
2. **Should the unrelated uncommitted edits ship in the same build?** These are the ScenePicker label, `SearchView.tsx` summary and `SceneLibraryView.tsx` changes. They cause 6 new vitest failures, 1 tsc error and +1 eslint error (work-log, Group 10).
3. **An old web on the new backend shows the wrong reservation state:** it reads `reservation: null` on items with pending proposals. The runbook forbids web-ahead-of-backend, but deploying the backend first still opens a short window where the old web is live against the new backend. That is acceptable for dev; production would need a coordinated release.
4. **The owner may get more mail from propose/withdraw cycles.** SWAP_WITHDRAWN and SWAP_PROPOSED are both mailed in the RESERVATIONS category. The existing `daily_cap` and the category preference bound this, so there is no dedicated rate limit. Acceptable.
5. **Interrupted downgrade:** if the downgrade fails midway it rolls back as one transaction. That is safe, but the runbook does not say how to re-run it. Minor.

---

## Executive Summary
- **Recommendation**: GO with mitigations
- **Overall Readiness**: 88%
- **Deployment Risk**: Low (dev), Medium if run against real production data, because the downgrade is lossy
- **Blockers**: 0 feature blockers (2 pre-build conditions, listed under Concerns C1–C2)  **Concerns**: 5  **Recommendations**: 4

## Category Breakdown
| Category | Score | Status |
|----------|-------|--------|
| Configuration | 100% | Pass. No new env vars or config. The new mail kind uses the existing `EMAIL_*` switches. |
| Monitoring | 85% | Pass. Existing `email send:` and matcher `window run:` lines cover the new paths. There is no withdraw-specific metric. |
| Resilience | 90% | Pass. Every proposal path runs in `mapped_transaction_conflicts`, so 40P01/40001 map to 409. Lock order is documented per path family, and concurrency tests exist. |
| Performance | 90% | Pass. The `/actions` offer builder is batched (constant statements in N). The index is tiny. The view lost a correlated subquery, so it is cheaper. |
| Security | 90% | Pass. Row 88 is `EDIT`/`mcp:edit`. The proposer check returns 403 and an unknown id returns 404. Withdraw is not rate-limited, but mail is capped. |
| Deployment | 75% | Concerns. The runbook is complete, but 8 files are untracked, the tsc error blocks the web build, and the downgrade is lossy. |

## Verification Notes
- **Migration** `src/backend/alembic/versions/0121_multiple_swap_proposals.py`:
  - `CREATE OR REPLACE VIEW` keeps the column order and types, so no DROP is needed.
  - The unique partial index matches the model declaration in `app/groups/models.py`, so autogenerate does not drift.
  - The downgrade order is correct: data fixups, then drop the index, then restore the verbatim 0101 view. Restoring the view after the WITHDRAWN fixup avoids LookupErrors in the old code.
  - Column lengths fit: `swap_proposals.status` is `String(20)` and `WITHDRAWN` has 9 characters; `email_messages.notification_kind` is `String(50)`. No CHECK constraint restricts either value.
- **Tests**: `tests/test_multiple_swap_proposals_migration.py` has 4 tests (round trip, unique index, view, downgrade mapping). The work-log records a full backend run of 2291 passed / 2 known-stale failures and matcher 125 passed.
- **Withdraw path** `app/groups/application/term_item_listings.py:1391`:
  - The ownership check runs before the transaction.
  - Lock order: event (event legs only) → preference → proposal. It cancels the proposer leg, then notifies the owner, with a fallback when the preference was already removed.
- **Matrix row 88** `app/core/authorization_matrix.py`: it sits beside rows 62/63 with the same permission set, and a test is updated.
- **Mail rule** `app/email/rules.py`: `SWAP_WITHDRAWN` is in RESERVATIONS, so the existing preferences and caps apply.
- **Runbook**: `.maister/docs/project/architecture.md`, section "Deploy / rollback for multiple swap proposals (migration 0121)", steps 1–6. The dev matcher reset in step 6 uses presence-only config checks.
- **Matcher**: it only reads `matchable_listings` (`src/matcher` has no other `swap_proposals` references besides the test conftest truncate list). The view's columns are unchanged, so the matcher needs no rebuild.

## Blockers (Must Fix)
None in the feature itself. C1 and C2 below must be cleared before images are built.

## Concerns (Should Fix)
1. **C1: Untracked feature files.** Deployment area, fixable. Before committing or building, `git add` all eight:
   - `src/backend/alembic/versions/0121_multiple_swap_proposals.py`
   - `src/backend/app/groups/application/swap_offers.py`
   - `src/backend/tests/test_multiple_swap_proposals_migration.py`
   - `src/backend/tests/test_swap_proposal_concurrency.py`
   - `src/backend/tests/test_swap_proposal_unlist.py`
   - `src/backend/tests/test_swap_proposal_withdraw.py`
   - `src/frontend/src/features/product/MyProposalCard.tsx`
   - `src/frontend/src/features/product/SwapProposalList.tsx`
2. **C2: Web build blocked by an unrelated type error.** `src/frontend/src/features/scenes/SceneLibraryView.tsx(7,37): TS6133 'viewPath' is declared but never read`. `next build` runs the type check, so the web image fails. Fix the unrelated edit or exclude it from this release; the same goes for the `SearchView.tsx`/`ScenePicker.tsx` edits behind the 6 new vitest failures. Fixable.
3. **C3: Lossy, unguarded downgrade.** Deployment area, documented. WITHDRAWN history becomes REJECTED and SWAP_WITHDRAWN bells and unsent mail are deleted. Before any real-data release, keep the `pg_dump` step mandatory, as runbook step 1 already says.
4. **C4: Old-web/new-backend window.** An old web shows items with pending proposals as available, with no reserved badge. Deploy web right after the backend. Not fixable in code; it is an operational step.
5. **C5: No rate limit on propose/withdraw cycles.** Security/performance area. Owner mail is bounded by `daily_cap` and the RESERVATIONS preference, but bells are not bounded. Consider an nginx `limit_req` on `/api/swap-proposals/*/withdraw` or a per-pair cool-down if abuse shows up.

## Recommendations (Nice to Have)
1. Add one line to runbook step 5 saying the downgrade is transactional: a failure leaves 0121 in place, so retry it or restore the dump.
2. `can_withdraw` is a constant `true` (`src/frontend/src/api/itemActions.ts:51`). Either derive it from the write predicate like the other action flags, or drop it to avoid a future drift.
3. The 0077/0099 index `ix_swap_proposals_listing_item_id (listing_item_id, updated_at)` is no longer read by the view. Keep it for now (the proposal reads may use it), but check its usage after release.
4. Consider a log line or counter for withdrawals so proposal churn can be observed.

## Next Steps
1. `git add` the eight untracked feature files (C1).
2. Resolve or set aside the unrelated scene/search edits so `npx tsc --noEmit` and the vitest baseline are clean (C2).
3. Follow runbook 0121: `pg_dump`, run the matcher suite, run the duplicate pre-check query, deploy the backend (verify `alembic current` = `0121 (head)`), then deploy web straight away.
4. Dev only: do the matcher reset from runbook step 6, with presence-only config checks and no printing of environment values.
5. After deploy, check the `email send:` line for `SWAP_WITHDRAWN` rows and grep the matcher `window run:` line.
