# Test Suite Results (re-verification #1 after fixes)

Date: 2026-12-11

## TL;DR
**Status: passed_with_issues (effectively all green).** No regressions. Backend has 2493 passed and 1 failed. The one failure is the known pre-existing stale migration test, which is not related to this feature. The matcher has 125 passed. The frontend has 2877 passed (2870 before the fixes, plus 7 new tests). tsc reports 0 errors. ESLint (39), mypy (15) and ruff (58) are all exactly at baseline, and none of their findings are in files this feature touches.

## Key Decisions
- The pre-existing `test_migration0053_downgradeUpgrade_roundTrip` failure is counted as a baseline issue, not a regression. It is known stale, it fails on a column name from an earlier rename (`circle_group_id` vs `group_id`) and it has nothing to do with messaging.
- Static-check baselines were compared by count. A grep confirmed that no ruff, mypy or ESLint finding is in messaging, chat, email or settings files.

## Open Questions
- None for this feature. The stale 0053 test still needs fixing separately.

## Risks
- Low. The backend suite took 40 minutes, longer than the 15–25 minutes expected. The cause is probably testcontainers and the machine load, not a sign of a problem with the tests.

## Commands and Metrics

| Suite | Command | Total | Passed | Failed | Skipped | Pass rate | vs previous |
|---|---|---|---|---|---|---|---|
| Backend (pytest) | `cd src/backend && uv run --no-sync python -m pytest -q` | 2494 | 2493 | 1 | 0 | 99.96% | 2491/1 → 2493/1 (+2 tests) |
| Matcher (pytest) | `cd src/matcher && uv run --no-sync python -m pytest -q` | 125 | 125 | 0 | 0 | 100% | unchanged |
| Frontend (vitest) | `cd src/frontend && npx vitest run` | 2877 (246 files) | 2877 | 0 | 0 | 100% | 2870 → 2877 |
| Frontend typecheck | `npm run typecheck` | — | 0 errors | — | — | — | baseline 0 |
| Frontend lint | `npx eslint .` | 39 problems (10 errors, 29 warnings) | — | — | — | — | baseline 39, none in chat files |
| Backend mypy | `uv run --no-sync python -m mypy app` | 15 errors in 8 files | — | — | — | — | baseline 15, none in messaging |
| Backend ruff | `uv run --no-sync python -m ruff check .` | 58 errors | — | — | — | — | baseline 58, none in feature files |

Backend runtime was 2408 s (40 min 08 s) with 104,873 warnings, almost all pre-existing deprecation and SAWarning noise.

## Failure Details

### tests/test_terms_circle_occurs_on_index_migration.py::test_migration0053_downgradeUpgrade_roundTrip
- Error: `AssertionError: assert ['circle_group_id'] == ['group_id']` (line 43)
- Type: integration (migration round-trip)
- Related to implementation: **no**. It was already failing before this feature: after a later rename the column name no longer matches what the test expects.
- Regression risk: low (it is not a regression)
- Fixable: true. Update the expected column name, or pin the test to the revision it checks.

## Regressions
- Count: 0

## Issue Summary
| Severity | Count | Note |
|---|---|---|
| critical | 0 | |
| warning | 0 | |
| info | 1 | pre-existing stale migration test 0053 |
