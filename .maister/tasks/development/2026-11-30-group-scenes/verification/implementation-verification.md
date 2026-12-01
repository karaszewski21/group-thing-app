# Implementation verification: Group scenes, phase 1 (after fixes, cycle 1)

## TL;DR
⚠️ **Passed with issues. Nothing blocks the release.** There are 0 critical issues and 7 warnings, all accepted, deferred or carried to Phase 12. Fixes #1–#6 are resolved and re-verified. The full suites match the baseline with 0 regressions. Production readiness is now **GO** (91 %, up from 84 %). The remaining work is the live browser run (Phase 12 E2E), the user's decision on the standards entry for the `staleTime` exception, and the refactors the user deferred.

## Open Questions / Risks
- The `useMeetingAvatar` 5-minute `staleTime` exception still needs user approval before it goes into `standards/frontend/data-fetching.md` (`/maister:standards-update`).
- Nothing has been checked in a real browser yet: the plugin iframe and SDK through nginx, uploads to storage, drag on touch, and real media in `SceneView`. Phase 12 covers this.
- The plugin runs on the same origin as the app, so it is not isolated (accepted risk). A CSP is recommended.
- Existing groups show no scene until the admin sets a default scene. Runbook step 5 now covers this.

## Executive summary
All 14 task groups (96 steps) are implemented. The user chose fixes #1–#6 from the first verification cycle, and all six are in place and confirmed by five re-run reviews and a fresh full test run. No new critical issues or warnings appeared. The open items are accepted risks, deferred refactors, project-wide gaps, and the live run that Phase 12 does next.

## Implementation plan verification
110/110 checkboxes are ticked (96 steps + 14 group headers), with code evidence for every group. The work log has a dated entry for the fixes. Sources: `completeness-report.md`, `completeness-reverify.md`.

## Test suite (re-run after fixes: `test-suite-results.md`)
| Suite | Result | Baseline |
|---|---|---|
| Backend pytest | 2185 passed, 2 failed | the same 2 pre-existing failures |
| Frontend vitest | 2364 passed, 49 failed (11 files) | identical files and counts |
| Plugin `plugins/scenes` | 12/12 | new suite |
| mypy / ruff / tsc / eslint | 15 / 34 / 0 / 39 | equal |

0 regressions. The pass rate is 98.9 %, and every failure is pre-existing.

## Standards compliance
20 standards apply: 18 are fully followed and 2 have gaps. Both gaps are the undocumented `useMeetingAvatar` `staleTime` exception, which is waiting for user approval.

## Documentation completeness
Complete:
- CHANGELOG (includes the home 4:5 tiles)
- `architecture.md` feature section and the 0115–0118 runbook (with the pg_dump gate, build-once, the deploy-day default-scene step and the orphan grep)
- `plugins/CLAUDE.md`
- INDEX.md
- `visual-coverage.md`
- work log

## Optional reviews (after re-verification)
| Review | Verdict | Critical | Warning | Info | Reports |
|---|---|---|---|---|---|
| Completeness | passed with issues | 0 | 1 | 4 | `completeness-report.md`, `completeness-reverify.md` |
| Code review | issues found (no warnings left to fix) | 0 | 1 (accepted) | ~11 | `code-review-report.md`, `code-review-reverify.md` |
| Pragmatic | appropriate | 0 | 2 (deferred) | 8 | `pragmatic-review.md`, `pragmatic-reverify.md` |
| Production readiness | **GO**, 91 % | 0 | 2 | 6 | `production-readiness-report.md`, `production-readiness-reverify.md` |
| Reality check | issues found, nothing blocking | 0 | 1 (Phase 12) | 4 | `reality-check.md`, `reality-reverify.md` |

All reports are on disk.

## Remaining issues
| # | Severity | Source | Location | Issue | Status |
|---|---|---|---|---|---|
| R1 | warning | completeness | `hooks/useMeetingAvatar.ts:9`, `standards/frontend/data-fetching.md` | The `staleTime` exception is not in the standard. | needs user approval |
| R2 | warning | pragmatic | `app/scenes/service.py`, `app/settings/service.py` | Upload/rendition code is duplicated; settings depends on scenes only for rendition names. | deferred by user |
| R3 | warning | code review | `plugins/scenes/src/components/SceneEditor.tsx`, `Stage.tsx`, `TemplateEditPage.tsx` | The components are long. | deferred (refactor) |
| R4 | warning | production | `PluginFrame.tsx`, `/plugins/scenes/` | Same-origin plugin, so no isolation. A CSP is recommended. | accepted |
| R5 | warning | production | project-wide | There is no error tracking or metrics. Not caused by this change; an orphan-file grep was added. | accepted |
| R6 | warning | production | `architecture.md` runbook steps 1 and 6 | Run `pg_restore --list` inside the postgres container. Do the CSV restore (temp table + `\copy` + `UPDATE`) in one psql session. | fixable (wording) |
| R7 | warning | reality | whole feature | No live browser run yet. | Phase 12 |

**Info highlights:**
- **N1 (code review):** a narrow two-admin race. An avatar write can advance the token past a foreign change. A fully safe fix needs a version check on the avatar endpoints.
- **I5 (reality):** after a 409 in settings, further saves keep failing until a reload. The message already says "Odśwież stronę".
- **I6 (reality):** a save that failed with a non-409 error is dropped when the admin goes back to the list inside the plugin.
- **I2/I3 (reality):** the AppPage scene assertions sit in baseline-failing tests, and saving the default scene does not refresh the templates list.
- **Earlier info items (unchanged):**
  - FK columns have no index.
  - No DB CHECKs.
  - Public reads have no cache headers or rate limit.
  - Base images are not pinned by digest.
  - Unused exports, and `queries.lock_published` is a pass-through.
  - Dev compose lost the conf mount.
  - Plugin tests run in no root script.
  - The `.dockerignore` header comment is stale.

## Fix & Re-Verification History
| Issue | Fix applied | Re-check outcome |
|---|---|---|
| #1 Settings lost update (code review W1) | `SettingsPage.tsx` saves with the seeded token, and the admin's own avatar writes advance it. 2 tests. | ✅ resolved: all paths traced, 11/11 tests (`code-review-reverify.md`). Residual narrow race N1 (info). |
| #2 Plugin saveState after 409 (reality W1) | `useSceneAutosave.ts` posts `saveState("idle")` on mount. 1 test. | ✅ resolved: remount via `key={loads}` clears the host error, plugin 12/12 (`reality-reverify.md`). |
| #3 No deploy-day default-scene step (production 1, reality I1) | Runbook step 5: create, publish and set the default scene and meeting avatar, check the term page and a search tile, then the orphan grep. | ✅ resolved (`production-readiness-reverify.md`). |
| #4 nginx returned index.html 200 for missing assets | `nginx.conf`: assets location with `=404` + immutable cache; no-slash 301 with `absolute_redirect off`. | ✅ resolved: verified live in the built image (404 / 200 immutable / 301 relative). |
| #5 Untagged built frontend; overlapping steps | compose `image: aj-frontend:latest`; runbook tags `pre-scenes`, builds once, `up --no-build`. | ✅ resolved. |
| #6 Lossy 0117 downgrade with no guard | Runbook: verified `pg_dump` is a hard gate; optional `layout_mode` CSV export and restore. | ✅ resolved. Wording refinements remain (R6). |
| Home "Spotkania" 4:5 grid (side effect) | The user kept it; CHANGELOG bullet added. | ✅ closed. |

Re-verification cycle count: 1.

## Visual fidelity
Not yet available. `verification/visual-fidelity.md` will be written in Phase 12 (report-only).

## Overall assessment
| Area | Status |
|---|---|
| Implementation plan | ✅ 100 % |
| Tests | ✅ 0 regressions (re-run after fixes) |
| Standards | ⚠️ 18/20 (one exception awaiting approval) |
| Documentation | ✅ complete |
| Code review | ✅ no fixable warnings left |
| Pragmatic | ✅ appropriate |
| Production readiness | ✅ GO (91 %) |
| Reality | ⚠️ live run pending (Phase 12) |

**Overall: ⚠️ Passed with issues. Nothing blocks the release.**

## Recommendations
1. Run Phase 12 E2E against a live stack: register the manifest, create a scene, set the default, then check the term page, search, pickers and the editor drag.
2. Approve (or decline) the `staleTime` standards entry.
3. Optionally fix the runbook wording (R6) and the settings 409 UX (I5).
4. Later: the upload helper refactor (R2), splitting the editor components (R3), a CSP for the plugin (R4).

## Verification checklist
- [x] Completeness checker (initial + re-check)
- [x] Full test suite re-run after fixes
- [x] Code review, pragmatic review, production readiness and reality check (initial + re-check)
- [x] All reports on disk
- [x] Canonical report reflects the post-fix verdict
