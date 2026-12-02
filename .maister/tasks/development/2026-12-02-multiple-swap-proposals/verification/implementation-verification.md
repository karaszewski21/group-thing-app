# Implementation Verification: multiple swap proposals per item

## TL;DR
**⚠️ Passed with issues — after one fix cycle.** Remaining: 0 critical, 7 warnings, 13 info. Fixed: W1, W2, G1, D1–D3.
- Plan: 75/75 steps. Re-run after the fixes:
  - backend 2296 passed, 2 known stale failures;
  - matcher 125 passed;
  - mypy 15, ruff 31: unchanged;
  - vitest: only baseline failures, plus 8 from unrelated user edits.
- Code re-review: W1, W2 and G1 resolved, nothing new introduced.
- Remaining items:
  - deployment conditions (untracked files; the unrelated tsc error blocks `next build`);
  - a stale dev backend;
  - W3 (reject loop under locks);
  - optional polish.

## Open Questions / Risks
- **Dev stack:** the backend on :8080 runs old code and the database is not at 0121. Run `alembic upgrade head` and restart before trying it by hand or running E2E.
- **Pre-build:**
  - the new feature files are untracked;
  - the user's unrelated edits break the web build: SceneLibraryView (`viewPath`, the „‹ Konto” link), ScenePicker and SearchView. They cause 8 vitest failures, 1 tsc error and 2 eslint errors.
- **Accepted residual:** `delete_event` does not mark the owner's SWAP_PROPOSED bells read. The frontend groups them, so at most one prompt per item remains.

## Executive summary
Several accounts can now hold pending SWAP proposals for one item. The owner chooses on the item page, proposers can withdraw, and unlisting the item auto-rejects all pending proposals. Every write path shares one lock order and answers a race with a 409. No review found a critical defect. The warnings are a lock-mode refinement, UX polish, documentation, and deployment steps.

## Implementation plan verification
Source: `completeness-report.md`.
- All 75 steps are checked, and spot checks of every group found code behind them: migration 0121, the lock helpers, the write paths, withdraw with row 88, `swap_offers` batching, and the frontend components.

## Test suite
Skipped in verification: the full suites ran in Group 10 (`work-log.md`).
- Backend: 2291 passed, 2 failed. Both failures are known stale tests: the owner_items `location_name` test and the migration 0053 round trip.
- Matcher: 125 passed.
- Vitest: 34 failed in 13 files.
  - 28 are baseline failures. `MyItemsViewCategory` is now fixed.
  - 6 come from unrelated uncommitted user edits in `ScenePicker.tsx` and `SearchView.tsx`.
- The reality check re-ran targeted tests:
  - backend swap files: 21 passed;
  - frontend feature files: 156 passed, 2 failed, both baseline.
- The TDD red test is now green.

## Standards compliance
- 16 of 16 applicable standards are followed.
- The gap is documentation upkeep: D1–D3 below.

## Documentation
- The work log is complete, and the 0121 runbook is present.
- `architecture.md` and `INDEX.md` are stale on SWAP_WITHDRAWN, the withdraw route and 0121.

## Optional reviews
| Review | Verdict | Key points |
|---|---|---|
| Code review | issues, 0 critical | W1 lock cycles; W2 stale success sheet; W3 unbounded reject loop under locks. Authorization, privacy and N+1 are all OK |
| Pragmatic | ✅ appropriate | L1 `can_withdraw` is always true; L2 orphan fallback branch; L3 reject duplicates `_reject_pending_proposals` |
| Production readiness | GO with mitigations (88) | Untracked files; unrelated tsc error; lossy downgrade (documented); backend→web window; no rate limit |
| Reality check | ⚠️ issues, functionally complete | G1 duplicate pending prompts; stale dev backend; G2 offered name; G4 nominative case of the owner's name |

## Fix & Re-Verification History
| Issue | Fix applied | Re-check |
|---|---|---|
| W1 lock cycles | `inventory/infrastructure/repository.py::get_item_for_update` → `FOR NO KEY UPDATE`; new test `test_getItemForUpdate_heldLock_reservationInsertDoesNotWait_secondLockDoes` | resolved: re-review confirms the PK is the only key and no caller updates a key or deletes the row; both cycles and the older take-vs-save cycle are gone |
| W2 stale accept sheet | `useReservationSettlement.accept` resets `accepted`; new hook test | resolved |
| G1 one prompt per bell | Prompts grouped by item (`notificationIds`, count line); `notifications.mark_swap_prompts_read` called on accept, reject, withdraw and auto-reject; 4 backend and 6 frontend tests | resolved, except `delete_event` (accepted residual) |
| D1–D3 docs | architecture.md: 8 mailed kinds, withdraw row 88, lock mode, bells. INDEX.md: 0121 clause. spec.md: bells | resolved |

Re-run (`test-suite-results.md`):
- backend 2296 passed / 2 stale;
- matcher 125 passed;
- vitest 36 failed: 28 baseline, plus 8 from unrelated SceneLibraryView/ScenePicker/SearchView edits;
- tsc 1 and eslint 40, unchanged and unrelated.

Re-review: `code-review-reverify.md`, with info I1–I4; I4 (spec text) is fixed.

## Issues requiring attention (remaining)
### Warnings
| # | Source | Issue | Location | Fixable |
|---|---|---|---|---|
| W3 | code review | `_reject_pending_proposals` runs 6–8 statements per proposal under the owner's locks | term_item_listings.py:1231 | yes: batch profiles and the path |
| P1 | production | 8 new feature files are untracked | git working tree | user action (`git add` at commit time) |
| P2 | production | Unrelated tsc error blocks `next build` | features/scenes/SceneLibraryView.tsx:7 | user's own edit |
| P3 | production | Unguarded lossy downgrade | 0121 | no; documented, `pg_dump` mandatory |
| P4 | production | Old web against the new backend shows proposal items as unreserved | deploy order | no; deploy web right after backend |
| P5 | production | No rate limit on propose/withdraw cycles (bell spam) | /api/swap-proposals/* | optional |
| OPS | reality | Dev backend is stale and the database is not at 0121 | local stack | user action: `alembic upgrade head` + restart |

### Info
- L1: `can_withdraw` is a constant.
- L2: the orphan-row fallback in withdraw.
- L3: reject duplicates `_reject_pending_proposals`.
- N1/N2: small frontend duplications.
- G2: the "Moje rezerwacje" dialog has no offered item name.
- G3: mockup deviations: no owner chat button, no single „Zaproponuj zamianę” button, ghost-style withdraw button.
- G4: "odpowiedź Anna" uses the nominative instead of the genitive.
- Code-review info items 1–5:
  - the docstring omits withdraw;
  - an unreachable 23505 would give a 500;
  - a direct dict index in `build_swap_offers`;
  - the withdraw route bypasses the facade;
  - the reject message quote predates this feature.

## Overall assessment
| Area | Result |
|---|---|
| Plan | 100% |
| Tests | passed, verified during implementation |
| Standards | compliant; docs gap |
| Critical issues | 0 |
| Verdict | ⚠️ Passed with issues (after fixes; no critical) |

## Recommendations
1. Done: W1, W2, G1 and D1–D3.
2. Optional: W3, L1–L3, G2/G4, and re-review info I1–I3.
3. Before trying it by hand: `alembic upgrade head`, restart the backend and web, then smoke-test with 3 accounts (also Phase 12 E2E).

## Verification checklist
- [x] Completeness checker
- [x] Test suite (skipped: ran in implementation)
- [x] Code review
- [x] Pragmatic review
- [x] Production readiness
- [x] Reality check
- [x] Reports on disk (5/5, plus test-suite-results.md and code-review-reverify.md)
- [x] Fix cycle 1 re-verified
