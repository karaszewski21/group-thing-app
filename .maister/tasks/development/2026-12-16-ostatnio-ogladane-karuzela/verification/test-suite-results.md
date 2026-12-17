# Test Suite Results — "Ostatnio oglądane" carousel (re-run after the consent gate wiring)

## TL;DR
- Status: **passed** — 0 failures in any suite run.
- Vitest (full): 3094/3094 passed, 272 files. Backend (targeted): 308/308 passed.
- mypy 15 (= baseline 15), ESLint 39 (= baseline 39), `tsc --noEmit` clean, ruff on app/search + the new test: all checks passed.
- The ItemDetailPage map failure from the previous run is gone (the consent task has since updated that test).

## Commands and Metrics

| Suite | Command (cwd) | Total | Pass | Fail | Pass rate |
|---|---|---|---|---|---|
| Frontend (full) | `npx vitest run` (src/frontend), 272 files, 166 s | 3094 | 3094 | 0 | 100% |
| Backend (targeted) | `uv run --no-sync python -m pytest tests/test_recently_viewed_items.py tests/test_search_api.py tests/test_search_acceptance.py tests/test_authorization_matrix.py tests/test_module_boundaries.py tests/test_organizations.py -q -p no:cacheprovider` (src/backend), 2 min 44 s | 308 | 308 | 0 | 100% |

| Static check | Result | Baseline |
|---|---|---|
| `uv run --no-sync python -m mypy app` | 15 errors in 8 files (420 files checked) | 15 |
| `uv run --no-sync python -m ruff check app/search tests/test_recently_viewed_items.py` | All checks passed | — |
| `npm run typecheck` | 0 errors | 0 |
| `npm run lint` | 39 problems (10 errors, 29 warnings) | 39 |

ESLint on this task's frontend files only (`src/features/home`, `src/api/recentlyViewed.ts`, `src/hooks/useRecentlyViewedItems.ts`, `RecentlyViewedSection.test.tsx`, `recentlyViewedStore.test.ts`, `useRecentlyViewedItems.test.tsx`, plus `src/features/consent`): 0 problems.

## Failures
None. The previous run's two failures:
- Backend `test_terms_circle_occurs_on_index_migration.py::test_migration0053_downgradeUpgrade_roundTrip` (pre-existing stale test): not in the targeted set this time, so not re-checked. Status unchanged.
- Frontend `ItemDetailPage.test.tsx` map test (caused by the parallel consent task): now passes.

## Previous full backend run (kept from the earlier results)
| Suite | Command (cwd) | Total | Pass | Fail | Pass rate |
|---|---|---|---|---|---|
| Backend | `uv run --no-sync python -m pytest -q -p no:cacheprovider` (src/backend), 31 min | 2621 | 2620 | 1 | 99.96% |

- The one failure: `tests/test_terms_circle_occurs_on_index_migration.py::test_migration0053_downgradeUpgrade_roundTrip`, `AssertionError: assert ['circle_group_id'] == ['group_id']`. Category: **pre-existing** (the known stale backend test; file last changed in 295b4c12, not in the working tree, unrelated to search). Regression risk low; fixable by updating the expected column name.
- ruff on the whole backend was 57 against the stated baseline 28. All 57 are in files this task does not touch.

## Key Decisions
- **The full backend suite was not re-run**, because no backend file has changed since the full run. Evidence: `git status`/`git diff --stat` on src/backend shows this task's files (`app/search/application/search.py`, `app/search/router/items.py`, `app/search/router/__init__.py`, `tests/test_recently_viewed_items.py`, `tests/test_authorization_matrix.py`), all last modified 16:32–16:35. The previous results file was written at 17:20.
- `git status` also shows two backend files outside the expected list: `app/organizations/slugs.py` (reserved slugs `pomoc`, `regulamin`, `cookies`) and `tests/test_organizations.py`. Both belong to the **parallel consent task**, not this one. They were modified at 16:51/16:54. A 31-minute run that finished around 17:20 started around 16:49, so those edits may have landed while that run was in progress. To cover this, `tests/test_organizations.py` was added to the targeted run. It passed.
- The frontend files changed since the last run are only `recentlyViewedStore.ts` and its tests, plus the consent task's own files. The full vitest run is green, so there are no failures to attribute to either task.

## Open Questions / Risks
- The stale migration-0053 test still needs a fix outside this task.
- The ruff baseline of 28 should be measured again on a clean tree. The latest measured count is 57, and none of those findings are in this task's files.
