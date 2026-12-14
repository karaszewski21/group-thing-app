# Implementation Verification: User Behaviour Analytics (after fixes)

## TL;DR
- **Verdict: ⚠️ Passed with Issues.** The code is ready to merge. Deploying with `ANALYTICS_ENABLED=false` is GO. Turning the flag on is gated by the owner's `/privacy` text and by checking server-log retention.
- **Re-verification 1:** 11 of the 16 warnings were fixed and re-checked as resolved, 2 were declined by the owner and 3 remain open (accepted or owner items). The fixes caused no regression.
- **Full suites after the fixes:**
  - backend: 2600/2601, with only the known stale migration-0053 test failing;
  - vitest: 2974/2974;
  - matcher: 125;
  - mypy 15, ruff 27, eslint 39, tsc 0.
- **Remaining:** 0 critical, 1 accepted gate, 5 open warnings (owner or monitoring), about 10 low-severity or info notes.

## Open Questions / Risks
- The `/privacy` page has 7 placeholders of 6 kinds. They block `ANALYTICS_ENABLED=true`, and the page is public from deploy day.
- `[OKRES]` must match the real server-log retention. Compose sets no logging limit, so check the VPS `daemon.json` and logrotate.
- A rollup day that keeps failing blocks every later day. Each failure logs a traceback every 15 minutes, and the only alert is the runbook grep. The purge still runs regardless.
- The beacon uses the shared DB pool with no concurrency cap. Watch it after enabling.
- For about the first 6 days of tracking, the 7-day active-users count is undercounted, and its delta can show a false ▲ for one period.
- Nothing has been checked in a real browser yet. That happens in Phase 12.

## Executive Summary
All 17 task groups (121 steps) are implemented. The first verification found no critical code defect and 16 warnings. Eleven were fixed: the purge is now independent of the rollup and of the flag, organizer scope rows are kept only for real entities, breakdowns are capped at the top 50 per day, the visit limiter has a memory cap, the funnel sign bug is fixed, search phrases are filtered at write time, the active-users delta is guarded, the source list keeps „inne”, and the runbook and cleanup items are done. The code review, production readiness and reality re-checks confirm the fixes, and the full suites are green.

## Implementation Plan Verification
✅ 138/138 checkboxes, 100% (completeness-report.md).

## Test Suite Results (after fixes, test-suite-results.md)
| Suite | Result | Baseline |
|---|---|---|
| Backend pytest | 2600 passed, 1 failed: the known stale `test_migration0053_downgradeUpgrade_roundTrip` | same |
| mypy / ruff | 15 / 27 | ≤ 15 / ≤ 28 |
| Vitest | 257 files / 2974 passed | all green |
| tsc / eslint | 0 / 39 | 0 / 39 |
| Matcher | 125 passed | — |

## Standards Compliance
✅ 19/19 applicable standards are followed. The clock-guard module list in `standards/backend/time.md` and in INDEX is now refreshed to include `app/analytics`, `app/email` and `app/points`.

## Documentation Completeness
✅ The architecture Analytics section and the 0126–0127 runbook are updated for the fixes:
- the job is always scheduled, and runs only the purge while the flag is off;
- the host vhost step now comes before the deploy;
- the matcher build is mentioned;
- `[OKRES]` is tied to the real log retention.

Stale text remains in three places, which still say the job is not scheduled while the flag is off: `implementation/spec.md` R3 (line 59), acceptance item 7 (line 547), and `analysis/product-design/feature-spec.md:653`.

## Optional Review Results (after re-check)
| Review | Status |
|---|---|
| Code review | W1, W2a, W3, W4 (phrase) and W5 resolved; W6 and W7 open, accepted for monitoring; 0 new warnings, 5 info (code-review-reverify.md) |
| Pragmatic review | Unchanged. The owner chose to keep the unread fields and metrics and the person-page/`utm_medium`/login-method capture; W5 drift is already guarded by `routeTemplate.test.ts` |
| Production readiness | 92%. Flag off: GO. Flag on: NO-GO until `/privacy` and log retention are done. C2, C3, C6 and R1 resolved; C1, C4 and C5 owner/monitoring; 2 new low items (production-readiness-reverify.md) |
| Reality check | G3–G6 resolved; G1 (owner) and G2 (Phase 12) open; 3 new low items (reality-check-reverify.md) |

## Issues Remaining
| # | Severity | Issue | Status |
|---|---|---|---|
| gate | accepted | `/privacy` placeholders block enabling | owner |
| 12 | warning | Backfill timeout on unindexed date columns blocks later days | accepted; measure on a prod-size dump before enabling |
| 13 | warning | Beacon uses the shared DB pool with no concurrency cap | accepted; monitor |
| 15 | warning | `/privacy` placeholder page public from deploy day | owner |
| C4 | warning | Log retention unverified; no compose `logging` limit | owner |
| 16 | warning | No real-browser check yet | Phase 12 |
| 9, 10 | — | Unread data and metrics kept | declined by owner |
| N-a | low | First about 6 days of tracking: 7-day active users undercounted, possible false ▲ | open |
| N-b | low | Stale spec text: job "not scheduled" when the flag is off | open (docs) |
| N-c | low | No `AnalyticsPage` test for a null KPI delta („—”) | open (test) |
| info | info | Limiter full drops new visits silently; per-day top-50 can under-sum long tails; NFKC gap between the Python and SQL phrase rules; a failed rollback can mask the original error; `lower(slug)` misses the index | noted |

## Fix & Re-Verification History
| Issue | Fix applied | Re-check outcome |
|---|---|---|
| 1 Purge depends on the rollup and is off with the flag | `run_rollup(roll_up=…)` runs the purge after a failure; the job is always scheduled (`rollup.py:113-133`, `main.py:201-231,383`) | ✅ resolved (production C2/C3; tests `test_runRollup_dayFails_purgesThenReraises`, `…rollUpOff_purgesOnly…`, end-to-end flag-off) |
| 2 Fake entity ids | Scope rows inner-joined to terms, groups and events (`rollup.py:465-478`) | ✅ resolved (code W2a) |
| 3 Unbounded breakdowns | `TOP_BREAKDOWN_VALUES_PER_DAY = 50`, `_top_values` (`rollup.py:355-367`) | ✅ resolved (code W3) |
| 4 Limiter memory | `MAX_TRACKED_VISITS = 50_000` (`visit_limiter.py:16,36`) | ✅ resolved (code W1) |
| 5 Funnel „−-NN%” | `stepChangeText` / `stepChangeArrow` (`metrics.ts:114-125`) | ✅ resolved (code W5) |
| 6 Raw phrases with digits or `@` | `privacy.phrase_storable` at write time (`search.py:95-97`) | ✅ resolved for the phrase; the `visit_id` link is accepted |
| 7 Active-users delta mixes bases | Delta is null when the bases differ (`reads.py:388-397`) | ✅ resolved (reality G3); N-a remains |
| 8 „inne” dropped | Top 5 kept, the rest folded into „inne” (`reads.py:633-651`) | ✅ resolved (reality G4) |
| 11 `STATIC_SEGMENTS` drift | Already guarded by `routeTemplate.test.ts` | ✅ no change needed |
| 14 Runbook | Vhost step before the deploy, matcher build, `[OKRES]` retention note | ✅ resolved (production C6/R1; C4 now owner-only) |
| 17 Cleanups | `did_work` removed, `day_bounds_utc` used, group 503 test added, clock-guard list refreshed | ✅ resolved (reality G5/G6) |

Re-verification count: 1. Full suites re-run after the fixes: green.

## Recommendations
1. Owner: fill in `/privacy`, verify log retention, then set `[OKRES]`.
2. Optional small cleanups: fix the stale spec text (N-b), add a null-delta UI test (N-c), and decide on N-a.
3. Measure backfill on a production-size dump before enabling (12).
4. Run the Phase 12 browser checks.

## Verification Checklist
- [x] Completeness checker
- [x] Test suite (re-run after fixes)
- [x] Code review + re-check
- [x] Pragmatic review
- [x] Production readiness + re-check
- [x] Reality check + re-check
- [x] All reports on disk (`*-report.md`, `*-reverify.md`, `test-suite-results.md`)
- [ ] Visual fidelity: pending Phase 12

### Fix round 2 (after re-verification)
| Issue | Fix applied | Outcome |
|---|---|---|
| N-b Stale spec text | `implementation/spec.md` R3 and acceptance item 7, `feature-spec.md` item 7: the job is always scheduled and only purges while the flag is off | ✅ resolved |
| N-c No null-delta UI test | `src/frontend/src/test/AnalyticsPage.test.tsx` „shows a neutral dash when the change cannot be compared” (7/7 pass, tsc 0, eslint clean) | ✅ resolved |
| N-a Active-users undercount in the first ~6 days | Documented under „Accepted limits” in `architecture.md` (owner chose documentation, not code) | accepted |
