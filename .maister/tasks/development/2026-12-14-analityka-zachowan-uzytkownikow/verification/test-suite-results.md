# Test Suite Results (re-verification after fixes)

**Date**: 2026-12-14
**Task**: Analytics of user behaviour (analityka zachowań użytkowników), re-verification after fixes
**Status**: Passed with issues (only the known, pre-existing backend failure; every other suite green or within baseline)

## Summary

| Suite | Command | Result | Baseline | Verdict |
|-------|---------|--------|----------|---------|
| Backend pytest | `uv run --no-sync python -m pytest -q -p no:cacheprovider` (src/backend) | 2601 total: 2600 passed, 1 failed, 0 errors, 0 skipped (1784.80 s) | 1 known failure | OK |
| Backend mypy | `uv run --no-sync python -m mypy app` | 15 errors in 8 files (415 files checked) | ≤ 15 | OK (none in analytics code) |
| Backend ruff | `uv run --no-sync python -m ruff check app tests` | 27 errors (9 fixable) | ≤ 27 | OK (none in analytics code) |
| Frontend vitest | `npx vitest run` (src/frontend) | 257 files, 2974 tests passed, 0 failed | all green | OK |
| Frontend tsc | `npx tsc --noEmit` | 0 errors | 0 | OK |
| Frontend eslint | `npx eslint .` | 39 problems (10 errors, 29 warnings) | ≤ 39 | OK (none in analytics code) |
| Matcher pytest | `uv run --no-sync python -m pytest -q` (src/matcher) | 125 passed | all green | OK |

Backend pass rate: 2600/2601 = 99.96 %.

## Failures

### tests/test_terms_circle_occurs_on_index_migration.py::test_migration0053_downgradeUpgrade_roundTrip
- Error: `AssertionError: assert ['circle_group_id'] == ['group_id']` on `indexes["ix_terms_circle_group_id"]`
- Type: integration (migration round-trip)
- Related to implementation: no
- Category: pre-existing (the known allowed failure; a stale test expecting a column name the later schema renamed)
- Regression risk: low

## Regressions

None. No failure in areas touched or untouched by the analytics feature beyond the known pre-existing one. No mypy, ruff or eslint finding sits in analytics files (ruff findings are in families, groups, inventory, plugin and three older tests).

## Issues

| Severity | Description | Location | Fixable |
|----------|-------------|----------|---------|
| info | Known pre-existing failing migration test (0053 round-trip) | src/backend/tests/test_terms_circle_occurs_on_index_migration.py | true (update the stale assertion), out of scope |

Issue counts: critical 0, warning 0, info 1.
