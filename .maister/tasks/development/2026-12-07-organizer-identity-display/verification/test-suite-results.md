# Test Suite Results — Organizer identity display

## TL;DR

- **Status: passed_with_issues** (no regressions from this task).
- Backend: **2325 passed, 1 failed** (99.96 %), 25 min 27 s. The one failure is a stale migration test that was already failing before this task (`test_migration0053_downgradeUpgrade_roundTrip`). The other known stale test, `test_getOwnerItems_nearest_privateCircleTermExcludedPublicTermWithPath`, now passes.
- Frontend: **2561 passed, 26 failed** (98.99 %) in 11 of 228 files. These are exactly the 26 failures in the 11 files already on the baseline list. No new file failed, and none of the failing test files was changed by this task.
- All new and changed tests for this task pass, including `tests/test_party_groups.py` and `src/test/organizationGroupsViewState.test.ts`.

## Key Decisions

- Both full suites ran in parallel on 2026-12-07 with the commands from the task brief:
  - Backend, from `src/backend`: `uv run --no-sync python -m pytest -q -p no:warnings`. Docker was available, and testcontainers brought the database up to migration 0121.
  - Frontend, from `src/frontend`: `node node_modules/vitest/vitest.mjs run`.
- Each failure was classified by checking its test file against the files this task changed (`git diff --name-only` plus the two untracked test files) and by reading the assertion error.
- Nothing was fixed, committed, stashed or reset.

## Metrics

| Suite | Total | Passing | Failing | Errors | Skipped | Pass rate |
|---|---|---|---|---|---|---|
| Backend (pytest) | 2326 | 2325 | 1 | 0 | 0 | 99.96 % |
| Frontend (vitest) | 2587 | 2561 | 26 | 0 | 0 | 98.99 % |

## Failures

### Backend (1, pre-existing)

| Test | Error | Type | Related to this task | Regression risk |
|---|---|---|---|---|
| `tests/test_terms_circle_occurs_on_index_migration.py::test_migration0053_downgradeUpgrade_roundTrip` | `assert indexes["ix_terms_circle_group_id"] == ["group_id"]` fails: the column is `circle_group_id` | integration (migration) | No: the test file and the migrations are unchanged. The test's expectation is stale against the current schema. | low (known baseline) |

### Frontend (26 in 11 files, all on the baseline)

| File | Failures | Main error | Related |
|---|---|---|---|
| `AppPage.test.tsx` | 7 | Cannot find the heading "Prowadzę" or the button "Usuń" (outdated UI text) | No |
| `EventPage.test.tsx` | 4 | Cannot find delete and count hints or the auth sheet text | No |
| `SearchView.test.tsx` | 3 | Cannot find the "N przedmiot(y) dla „…”" and date text | No |
| `extension-points.test.tsx` | 2 | Sidebar and plugin filter expectations | No |
| `PublicLayout.test.tsx` | 2 | Cannot find the link "Szukaj rzeczy i spotkań" | No |
| `SceneLibraryView.test.tsx` | 2 | Cannot find the region "Systemowe" or the counter | No |
| `ScenePicker.test.tsx` | 2 | Cannot find the radio "Domyślna scena (Ognisko)" | No |
| `foundation.test.tsx` | 1 | AppShell sidebar expectation | No |
| `GroupFormDescription.test.tsx` | 1 | Scene picker radio missing | No |
| `ParticipantItemsPreview.test.tsx` | 1 | Expected relative-time text | No |
| `PendingActionsHost.test.tsx` | 1 | Spy called with unexpected arguments (`'55'`) | No |

None of these files is in the task's change set. The count of 26 in 11 files matches the baseline exactly.

## Regressions

- Count: **0**.

## Issues

- warning (pre-existing, fixable: true): `src/backend/tests/test_terms_circle_occurs_on_index_migration.py:43` is stale. It should expect `["circle_group_id"]`, or the test should be retired.
- info (pre-existing, fixable: true for most): 26 stale frontend assertions in the 11 baseline files, mostly outdated Polish UI text and role names.

## Open Questions / Risks

- The pre-existing failures are noise that could hide a future regression in the same files. Clearing the stale tests in a separate task would make the baseline zero again.
- The backend run takes about 25 minutes and needs Docker.
