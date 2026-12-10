# Test Suite Results — Organization subdomains

## TL;DR
- Status: **passed_with_issues**. The one failure is the known, pre-existing stale migration test, which is not related to this feature. No regressions.
- Backend pytest: 2433 passed, 1 failed (99.96%). Frontend vitest: 2812/2812 passed in 243 files.
- tsc: 0 errors. mypy: 15 (baseline 15, delta 0). ruff `app tests`: 28 (baseline 28, delta 0). eslint: 39 problems (baseline 39, delta 0).
- None of the failures, lint findings or type errors come from files this feature changed.

## Commands run
| Suite | Command (cwd) | Result |
|---|---|---|
| Backend tests | `uv run --no-sync python -m pytest -q` (src/backend) | 2433 passed, 1 failed, 0 errors, 0 skipped; 27m32s |
| Backend lint | `uv run --no-sync python -m ruff check .` (src/backend) | 58 total = 28 in `app`+`tests` (baseline) + 30 in old `alembic/versions` (0002–0041, untouched) |
| Backend types | `uv run --no-sync python -m mypy app` | 15 errors in 8 files (baseline) |
| Frontend tests | `npx vitest run` (src/frontend) | 243 files, 2812 tests passed, 0 failed |
| Frontend types | `npm run typecheck` | exit 0 |
| Frontend lint | `npx eslint .` | 39 problems (10 errors, 29 warnings), matching the baseline |

## Metrics
- total: 5246 (backend 2434 + frontend 2812); passing: 5245; failing: 1; errors: 0; skipped: 0; pass rate: 99.98%

## Failures
### tests/test_terms_circle_occurs_on_index_migration.py::test_migration0053_downgradeUpgrade_roundTrip
- Error: `AssertionError: assert ['circle_group_id'] == ['group_id']`. After the 0053 round trip, the index column has its old 0053-era name.
- Type: integration (migration). Related to the implementation: **no**. The test file and `alembic/` have no working-tree changes.
- Classification: pre-existing stale test, already known. Regression risk: low. Fixable: true (update the test's expectation, or scope its assertion to the revision).

## Lint and type deltas (checked against HEAD)
- ruff: the only hit in a file this task changed is `tests/test_organizations.py:181` E501. The HEAD version has the same E501, so the delta is 0.
- eslint: two files this task changed are flagged. `src/api/client.ts` has one `no-location-assign-relative-destination` warning. `src/auth/AuthContext.tsx` has a set-state-in-effect warning, a location-assign warning and an only-export-components error. Linting the HEAD versions gives the same 4 problems, so the delta is 0.
- mypy: the 15 baseline errors are in groups/families/main.py, and this task changed none of those files.

## Key Decisions
- The ruff baseline of 28 matches `ruff check app tests`. `ruff check .` also lints the 30 old findings in alembic revisions that this task did not change, so those are not a regression.

## Open Questions / Risks
- None from the suites. Warnings in vitest stderr (the next/image `quality 90` config notice in ssrSafety) and the pytest `utcnow` DeprecationWarnings are noise that was already there.
