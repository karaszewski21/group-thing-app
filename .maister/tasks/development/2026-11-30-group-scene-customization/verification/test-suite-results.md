# Test Suite Results — group scene customization (re-verification after fixes 1–12)

## TL;DR
- Status: **passed_with_issues**. No new failures and no regressions on any runner. Every failure matches the baseline by test name.
- Backend pytest: 2255 total / 2253 pass / 2 fail. The 2 failures are the same as baseline. The 4 added tests all pass.
- Frontend vitest: 2468 total / 2419 pass / 49 fail in 11 files. Same files, same per-file counts and same names as baseline. The 6 added tests all pass.
- Plugin vitest: 33/33 pass. tsc -b, frontend tsc, mypy (15), ruff (34) and eslint (39: 10 errors, 29 warnings) all equal baseline.

## Key Decisions
- Failures in the test files this task changed (`AppPage.test.tsx`, `TermPage.test.tsx`) were matched by name against `git show HEAD:`. All 13 exist at HEAD. Two AppPage names only looked missing because of escaped quotes in the source: `'"Nowy termin" group select keeps the selected group\'s UUID'` and `"a leader's own RSVP … \"Zapisane\" …"`. They are present at HEAD lines 1141 and 1466.
- The other 9 failing files are not touched by this task (`git status` shows them unmodified). Their per-file counts equal the baseline.
- None of the eslint findings are in scene or plugin-SDK files changed by this task. The files are in admin, places, items, panel, auth and plugins/host, and the total equals the baseline.

## Open Questions / Risks
- The pre-existing failures are still open and outside this task's scope: 49 vitest failures (UI text drift such as the "Prowadzę" heading, the "Wróć" button, "Szukaj rzeczy i spotkań" and the "Miejsce" region) and 2 stale backend tests.

## Commands
| Runner | Command (cwd) | Result |
|---|---|---|
| Backend pytest | `uv run --no-sync python -m pytest -q -p no:cacheprovider` (src/backend) | 2 failed, 2253 passed in 28m15s |
| mypy | `uv run --no-sync python -m mypy app` | 15 errors in 8 files (baseline 15) |
| ruff | `uv run --no-sync python -m ruff check app tests` | 34 errors (baseline 34) |
| Frontend vitest | `npx vitest run` (src/frontend) | 49 failed / 2419 passed (2468), 11 of 230 files failing |
| Frontend typecheck | `npm run typecheck` | 0 errors |
| eslint | `npx eslint .` | 39 problems (10 errors, 29 warnings) (baseline 39 = 10/29) |
| Plugin vitest | `npx vitest run` (plugins/scenes) | 33/33 passed, 4 files |
| Plugin tsc | `npx tsc -b` | exit 0 |

## Metrics vs baseline
| Runner | Total | Pass | Fail | Baseline total/pass/fail | Delta |
|---|---|---|---|---|---|
| Backend pytest | 2255 | 2253 | 2 | 2251 / 2249 / 2 | +4 tests, all passing |
| Frontend vitest | 2468 | 2419 | 49 | 2462 / 2413 / 49 | +6 tests, all passing |
| Plugin vitest | 33 | 33 | 0 | 28 / 28 / 0 | +5 tests, all passing |

Backend pass rate: 99.9%. Frontend: 98.0%. Plugin: 100%.

## Backend failures (both in the baseline, unrelated to this task)
| Test | Type | Related | Regression risk |
|---|---|---|---|
| `tests/test_owner_items_page.py::test_getOwnerItems_nearest_privateCircleTermExcludedPublicTermWithPath` | integration | no | low (stale test, baseline) |
| `tests/test_terms_circle_occurs_on_index_migration.py::test_migration0053_downgradeUpgrade_roundTrip` | integration (migration) | no | low (stale test, baseline) |

## Frontend vitest failures by file (all in the baseline)
| File | Now | Baseline | Modified by task | Cause (from baseline) |
|---|---|---|---|---|
| AppPage.test.tsx | 12 | 12 | yes (names checked at HEAD) | Spotkania UI drift: missing "Prowadzę" heading, "+ Dodaj termin", "Usuń"/"Edytuj" |
| MyItemsViewCategory.test.tsx | 20 | 20 | no | baseline |
| EventPage.test.tsx | 7 | 7 | no | "Wydarzenie"/"Organizator" texts no longer rendered |
| PublicLayout.test.tsx | 2 | 2 | no | "Szukaj rzeczy i spotkań" link missing |
| extension-points.test.tsx | 2 | 2 | no | baseline |
| foundation.test.tsx | 1 | 1 | no | baseline |
| ItemDetailPage.test.tsx | 1 | 1 | no | "Wróć" button |
| OrganizerItemRoute.test.tsx | 1 | 1 | no | "Wróć" button |
| ParticipantItemsPreview.test.tsx | 1 | 1 | no | baseline |
| PendingActionsHost.test.tsx | 1 | 1 | no | baseline |
| TermPage.test.tsx | 1 | 1 | yes (name checked at HEAD) | region "Miejsce" not found (place card) |

The new and changed scene tests all pass: CustomSceneSummary, GroupFormScene, PhotoModerationCard, PluginMessageHandler, SceneEditorModal, TermEditFormScene, pluginSdkContext, sceneCopy, useOrganizerScene, ScenePicker, SceneView, GroupVisualization, TermEditForm, SettingsPage, ModalSheet, ssrSafety, themeTokenUsage and GroupFormDescription.

## Regressions
count: 0

## Issue summary
| Severity | Count | Note |
|---|---|---|
| critical | 0 | — |
| warning | 0 | — |
| info | 2 | 49 vitest and 2 backend failures, all in the baseline and unrelated to scenes |
