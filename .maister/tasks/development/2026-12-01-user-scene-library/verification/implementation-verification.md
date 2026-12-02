# Implementation Verification — Group scenes phase 3 (user scene library)

## TL;DR
- **Verdict: ✅ Passed (after fix cycle 1).** 0 critical issues and 0 open warnings. 2 optional items are left open: PG-M1 (simplification) and N2 (startup check).
- Every cycle-1 warning is fixed: CR-W1/W2/W3, CO-W1 and the runbook items PR-C2/C3/C5/R3. N1 and N3 from the re-review are fixed and have tests.
- Full suites were re-run after the fixes (2026-12-02) and match the baseline: backend 2264 pass / 2 known stale failures, vitest 49 known failures in 11 files.
- Not yet run live: Phase 12 E2E is next.

## Key Decisions
- Recompiled from the cycle-1 reports plus `code-review-reverify.md`. The reviews were not re-run, because the fixes were re-reviewed in a focused pass and the full suites were re-run.
- PG-M1 (generic `EditorMode<T>`) is left as is. The pragmatic review rated it optional, and it works.

## Open Questions / Risks
- Next `history.replaceState` from `/scenes/new` to `/scenes/<id>` has not been proven at runtime. Phase 12 E2E covers it.
- Local env before E2E:
  - Start the backend from the current code. The DB is at 0118, and the app will migrate it to 0119 → 0120.
  - Re-register the scenes manifest so `scene.editor` points at `/mine`.
  - Never start the old backend image, which still contains the phase-2 migrations.
- N2 (info): a dev DB stamped with the old phase-2 revision ids reads as migrated. It is documented in runbook steps 0 and 10, but there is no startup guard.
- The new files are untracked. They must be committed together before an image build, and only with the user's approval.

## Executive summary
All 17 task groups and every spec-audit resolution are implemented and tested. The backend, frontend and plugin agree on their contracts. The cycle-1 deploy-safety and lock-duration warnings are fixed, verified by a focused re-review and by full test runs after the fixes. What is left is optional polish and the live E2E run.

## Implementation plan verification
127/127 steps are done, and code exists for every group (`completeness-report.md`). The fix cycle added revision `0120_user_scene_indexes` and its tests on top of the plan.

## Test suite results
The full suites were re-run on 2026-12-02, after the cycle-1 fixes:

| Runner | Result | Baseline | Verdict |
|---|---|---|---|
| Backend pytest (24 min 12 s) | 2264 pass / 2 fail | the same 2 stale tests: `test_owner_items_page::test_getOwnerItems_nearest_privateCircleTermExcludedPublicTermWithPath`, `test_terms_circle_occurs_on_index_migration::test_migration0053_downgradeUpgrade_roundTrip` | = baseline |
| Frontend vitest | 2524 tests, 49 fail in 11 files | 49 in 11 files | = baseline |
| Plugin vitest | 27/27 | green | ✅ |
| mypy app | 15 | 15 | = baseline |
| tsc (frontend) | 0 | 0 | ✅ |

The backend count grew from 2257 to 2264 passing tests because of the fix-cycle tests: the 0120 index tests, the INVALID-index branch and the 409 on a concurrent scene-path save.

## Standards compliance
All 20 applicable standards are followed. The one gap from cycle 1 is fixed: `UserScenesPage` now formats the date with `dayjs` from `utils/dayjs`.

## Documentation completeness
Documentation is complete: the architecture runbook for 0119–0120 (step 0 revision check, off-peak FK recreate, INVALID-index check, paste-ready recovery SQL), INDEX, CHANGELOG, plugins/CLAUDE.md, the feature doc and the standards. Two minor items remain from cycle 1:
- The work-log has no standards lines for G16/G17.
- The spec's success criteria say 32 vitest failures, but the real baseline is 49.

## Optional review results
| Review | Cycle 1 | After fixes | Report |
|---|---|---|---|
| Completeness | passed with issues (0/1/7) | passed (CO-W1 fixed) | completeness-report.md |
| Code review | issues found (0/3/10) | re-review: 0/0/3, then N1 and N3 fixed → 0/0/1 (N2) | code-review-report.md, code-review-reverify.md |
| Pragmatic | appropriate (1 medium, 5 info) | unchanged (PG-M1 optional) | pragmatic-review.md |
| Production readiness | GO with mitigations, 86 % | runbook concerns addressed (PR-C2/C3/C5/R3) | production-readiness-report.md |
| Reality check | live run pending | live run pending → Phase 12 | reality-check.md |

## Fix & Re-Verification History
| Issue | Severity | Fix applied | Re-check outcome |
|---|---|---|---|
| CR-W1: 0119 commits DDL before the CONCURRENTLY build, so a failure left it half-applied | warning | The indexes moved to a new `0120_user_scene_indexes` (autocommit block, drop INVALID leftover, `IF NOT EXISTS`). 0119 is fully transactional. | Resolved. Single head 0120. Tests: downgrade/upgrade round trip, existing valid index kept, INVALID index rebuilt. The downgrade guard still refuses. |
| CR-W2: classifier and place checks ran under the group/term row lock and template FOR SHARE | warning | The checks now run before `db.refresh(..., with_for_update=key_share)` and `check_assignable`. | Resolved. The 404 → 403 → 400 order is unchanged. |
| CR-W3: a read transaction stayed open through image processing and storage PUTs | warning | `db.rollback()` runs before slow I/O in `_set_media` and `update_my_scene`, then the row is re-locked with `populate_existing`. | Resolved. No ORM object is used after the rollback. |
| I7: blocked PUT ran the classifier before the 409 | info | `_ensure_not_blocked` runs right after `_load`, and again under the lock. | Resolved. |
| CO-W1: admin Created date did not use dayjs | warning | Now uses `dayjs(...).format("YYYY-MM-DD")`. | Resolved. |
| PR-C2/C3/C5/R3: runbook gaps | warning | Added step 0 (0118 + no `custom_layout`), off-peak step 4, INVALID check in step 6, recovery SQL matching `0069::_STAGE_PHOTO_FILES_DELETE` in step 8. | Resolved. Columns and rendition keys checked against the code. |
| I2: OwnSceneNewPage left in `error` on a failed create | info | Reports `saveState("idle")` on every rejection. | Resolved. |
| useMyScene unused `fetching` | info | Removed. | Resolved. A grep finds no consumers, and tsc is clean. |
| N1 (re-review): scene-path save lost the 409 on a concurrent write (refresh reloaded `updated_at`) | info | `updated_at` is remembered before the refresh, and a difference raises the conflict (`circles.py:297-301`, same in `terms.py`). | Resolved. New tests: `test_patchGroupScene_saveCommittedDuringTextCheck_409KeepsConcurrentSave`, `test_updateTermScene_saveCommittedDuringTextCheck_409KeepsConcurrentSave`. |
| N3 (re-review): 0120 INVALID-index branch had no test | info | Added `test_upgrade0120_invalidIndex_dropsAndRebuildsIt` (sets `pg_index.indisvalid = false`). | Resolved. |
| N2 (re-review): reused ids 0119/0120 against the old phase-2 revisions | info | Not fixed. Documented in runbook steps 0 and 10. | Open (optional startup check). |
| PG-M1: generic `EditorMode<T>` for two callers | medium (pragmatic) | Not changed. | Open (optional). |
| Stale `.pyc` caches, nginx comments | info | Cleaned and reworded. | Resolved. |

Full suites after all fixes: see Test suite results above (= baseline).

## Remaining issues
| # | Source | Sev | Description | Location | Fixable |
|---|---|---|---|---|---|
| N2 | code review | info | No startup check that `scene_templates.owner_party_id` exists, so an old phase-2 DB fails on the first scene read | lifespan, `architecture.md` steps 0/10 | yes (optional) |
| PG-M1 | pragmatic | info (medium) | `EditorMode<T>` could be a simpler `useLoadedScene` hook | `plugins/scenes/src/pages/TemplateEditPage.tsx:48` | yes (optional) |
| RC-1 | reality | info | Live run pending; re-register the manifest | env | Phase 12 |
| misc | various | info | Duplicated limit message; upload 60 s proxy timeout; `/scenes/<non-uuid>` shows the error view; picker link at the limit; `_mine`/`_with_usage` duplicate; no usage metrics; no takedown for blocked images | various | optional |

## Recommendations
1. Phase 12 E2E: start the backend from the current code, re-register the manifest (`/mine`), run the dev host on :8080/:5173/:3005, and verify the `/scenes/new` → `/scenes/<id>` address switch without an iframe remount.
2. Optional: an N2 lifespan guard, like the wants `to_regclass` refusal.
3. Commit the new files together before any image build, with the user's approval.

## Verification checklist
- [x] Completeness, code, pragmatic, production, reality: all reports on disk
- [x] Fixes for every warning (cycle 1)
- [x] Focused re-review of the fixes (`code-review-reverify.md`)
- [x] Full suites re-run after the fixes (2026-12-02) = baseline
- [ ] Live/E2E run (Phase 12)
