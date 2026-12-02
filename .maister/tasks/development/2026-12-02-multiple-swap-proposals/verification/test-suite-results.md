# Test Suite Results — multiple swap proposals (re-run after W1, W2, G1 fixes)

Run date: 2026-12-02

## TL;DR

**Status: passed_with_issues (no regressions from this feature).** Every failure matches the known baseline or comes from the user's unrelated uncommitted edits.

| Check | Result | Baseline | Verdict |
|---|---|---|---|
| Backend pytest (full) | 2296 passed, 2 failed (24:30) | 2 stale failures | = baseline |
| Backend mypy `app` | 15 errors | 15 | = baseline |
| Backend ruff `app tests` | 31 errors | 31 | = baseline |
| Matcher pytest | 125 passed | — | clean |
| Frontend vitest | 2516 passed, 36 failed (14 files) | 28 baseline + 6 unrelated = 34 (13 files) | +2, both unrelated (see below) |
| Frontend `tsc --noEmit` | 1 error (SceneLibraryView.tsx `viewPath`) | 1 | = baseline (unrelated) |
| Frontend eslint | 40 problems (12 errors, 28 warnings) | 40 | = baseline |

The test-flaky `test_item_featured` lock test passed in this run.

## Key Decisions

- Classified every failure against the baselines given in the brief. Feature-introduced failures: **0**.
- **Backend failures (both known stale, baseline):**
  - `tests/test_owner_items_page.py::test_getOwnerItems_nearest_privateCircleTermExcludedPublicTermWithPath` — pre-existing stale test, unrelated.
  - `tests/test_terms_circle_occurs_on_index_migration.py::test_migration0053_downgradeUpgrade_roundTrip` — pre-existing stale migration test, unrelated.
- **Vitest failures, 28 baseline (unchanged):** AppPage 11, EventPage 7, PublicLayout 2, extension-points 2, and 1 each in foundation, ItemDetailPage, OrganizerItemRoute, ParticipantItemsPreview, PendingActionsHost (GIFT post-term-end) and TermPage.
- **Vitest failures, 6 from the known unrelated user edits:** ScenePicker 2, GroupFormDescription 1, SearchView 3.
- **Vitest failures, 2 new but unrelated:** `src/test/SceneLibraryView.test.tsx`, in "renders header, Moje sceny counter and Systemowe sections" and "Systemowe groups published templates by category in label order". Both fail with `Unable to find an accessible element with the role "link" and name "‹ Konto"`. The user's uncommitted edit to `src/frontend/src/features/scenes/SceneLibraryView.tsx` (modified 15:49 today) removed the `<Link to={viewPath("account")}>‹ Konto</Link>`. That same edit causes the baseline tsc error (unused `viewPath`). This feature never touched that file (it is not in work-log.md). These are **not regressions of this task**. The previous run had 34 failures because that edit was not yet in place.

## Open Questions / Risks

- The user's in-progress scenes edits (SceneLibraryView, ScenePicker) and the SearchView edit now account for 8 vitest failures, 1 tsc error (which blocks `next build`) and +1 eslint error. They have to be finished, or left out of the release, before the web image can ship.
- Backend warnings count is large (96,510), as in earlier runs. These are pre-existing and not investigated.

## Commands

- Backend (`src/backend`): `uv run --no-sync python -m pytest -q`, `uv run --no-sync python -m mypy app`, `uv run --no-sync python -m ruff check app tests`
- Matcher (`src/matcher`): `uv run --no-sync python -m pytest -q`
- Frontend (`src/frontend`): `npx vitest run`, `npm run typecheck`, `npx eslint .`

## Structured result

```yaml
status: "passed_with_issues"
metrics:
  backend: {total: 2298, passing: 2296, failing: 2, errors: 0, pass_rate: 99.9}
  matcher: {total: 125, passing: 125, failing: 0}
  vitest: {total: 2552, passing: 2516, failing: 36, pass_rate: 98.6}
  mypy_errors: 15
  ruff_errors: 31
  tsc_errors: 1
  eslint_problems: 40
regressions:
  count: 0
issues:
  - source: test_suite
    severity: info
    description: "2 known stale backend failures (owner_items nearest, migration 0053 round trip)"
    fixable: false
  - source: test_suite
    severity: warning
    description: "8 vitest failures + tsc error from unrelated uncommitted user edits (SceneLibraryView 2 new, ScenePicker 2, GroupFormDescription 1, SearchView 3)"
    location: "src/frontend/src/features/scenes/SceneLibraryView.tsx, ScenePicker.tsx, features/search/SearchView.tsx"
    fixable: true
issue_counts: {critical: 0, warning: 1, info: 1}
```
