# Test Suite Results — group scenes

## TL;DR
- Status: **passed_with_issues**, with **0 new regressions**. Every failure matches the pre-existing baseline exactly.
- Backend pytest: 2185 passed, 2 failed (both baseline) in 23:00. mypy 15 and ruff 34 (both at baseline).
- Frontend vitest: 2364 passed, 49 failed in 11 files (same files and per-file counts as the baseline). tsc 0. eslint 39 (10 errors, 29 warnings; at baseline).
- Plugin `plugins/scenes`: 12/12 passed (2 files).
- The failures stay because they are baseline debt; nothing in the group-scenes change adds to them.

## Key Decisions
- Ran the FULL suites, not only the scene tests: the backend (pytest on testcontainers with PostgreSQL), mypy, ruff, vitest, tsc, eslint and the plugin vitest.
- Matching the per-file counts was not enough for files this task modified (`AppPage.test.tsx`, `TermPage.test.tsx`). Every failing test name in them was checked against `git show HEAD:` to confirm it already existed. All 13 exist at HEAD. One was renamed: "pre-fills the form from the group's current name and layout_mode" became "...current name". It fails on the same pre-existing missing "Prowadzę" heading as the other AppPage tests.
- No code, test or config was modified.

## Metrics

| Suite | Command | Total | Pass | Fail | Baseline | Verdict |
|---|---|---|---|---|---|---|
| Backend pytest | `uv run --no-sync python -m pytest -q -p no:cacheprovider` (src/backend) | 2187 | 2185 | 2 | 2 | = baseline |
| mypy | `uv run --no-sync python -m mypy app` | — | — | 15 errors / 8 files | 15 | = baseline |
| ruff | `uv run --no-sync python -m ruff check app tests` | — | — | 34 | 34 | = baseline |
| Frontend vitest | `npx vitest run` (src/frontend) | 2413 (221 files) | 2364 | 49 (11 files) | 49 / 11 | = baseline |
| tsc | `npm run typecheck` | — | — | 0 | 0 | = baseline |
| eslint | `npx eslint .` | — | — | 39 (10 err, 29 warn) | 39 (10/29) | = baseline |
| Plugin vitest | `npm test` (plugins/scenes) | 12 (2 files) | 12 | 0 | n/a (new) | pass |

Overall pass rate across the test runners: (2185 + 2364 + 12) / (2187 + 2413 + 12) = 98.9%.

## Failures (all baseline, none new)

### Backend (2)
| Test | Type | Related | Regression risk |
|---|---|---|---|
| `tests/test_owner_items_page.py::test_getOwnerItems_nearest_privateCircleTermExcludedPublicTermWithPath` | integration | no | low (baseline) |
| `tests/test_terms_circle_occurs_on_index_migration.py::test_migration0053_downgradeUpgrade_roundTrip` | integration (migration) | no | low (baseline) |

### Frontend vitest (49 in 11 files)
| File | Failures | Baseline | Typical cause (pre-existing) |
|---|---|---|---|
| AppPage.test.tsx | 12 | 12 | missing "Prowadzę" heading, "+ Dodaj termin" link, "Usuń"/"Edytuj" controls (Spotkania UI drift) |
| MyItemsViewCategory.test.tsx | 20 | 20 | baseline |
| EventPage.test.tsx | 7 | 7 | "Wydarzenie"/"Organizator" texts no longer rendered |
| PublicLayout.test.tsx | 2 | 2 | "Szukaj rzeczy i spotkań" link missing |
| extension-points.test.tsx | 2 | 2 | baseline |
| foundation.test.tsx | 1 | 1 | baseline |
| ItemDetailPage.test.tsx | 1 | 1 | "Wróć" button |
| OrganizerItemRoute.test.tsx | 1 | 1 | "Wróć" button |
| ParticipantItemsPreview.test.tsx | 1 | 1 | baseline |
| PendingActionsHost.test.tsx | 1 | 1 | baseline |
| TermPage.test.tsx (place card) | 1 | 1 | region "Miejsce" not found |

None of these failing files belongs to the new scene tests (`SceneView`, `ScenePicker`, `SceneAvatar`, `sceneLayout`, `MobileDrawer`, `UnsavedChangesDialog`, `resolveIcon`, `searchTiles`). All of those pass.

## Regressions
count: 0

## Issues
- info: 2 backend and 49 frontend failures are pre-existing debt (not fixable within this task).
- info: mypy flags `app/groups/application/public_view.py` (4 errors) and `exchange_summary.py`. The total is unchanged at 15, so they are pre-existing int/UUID typing errors.

issue_counts: critical 0, warning 0, info 2

## Open Questions / Risks
- The vitest baseline is matched by test name, not by error message. Within AppPage, a test failing earlier for the baseline reason could hide a later assertion on scene changes. This risk is low: the failing assertions are on Spotkania headings and links that are unrelated to scenes.
- The flaky AppPage test noted in the baseline did not change the count in this run.
