# Implementation Verification — Group scenes phase 2 (organizer scene customization)

## TL;DR
- **Verdict (cycle 3, after two fix rounds): ⚠️ Passed with Issues — 0 critical, 0 code warnings.** Plan 100 % (103/103), full suites equal to the baseline, standards followed, docs complete.
- All 13 cycle-1 warnings and the cycle-2 findings (W4 data loss, W1 timeout, I9–I12) are resolved; production readiness **GO with mitigations (91 %)**.
- Remaining: accepted risks (no scan of scene images, PRIVATE images public-read, takedown not reaching term copies) and **no live run yet** — Phase 12 E2E covers that. 3 info items from the cycle-3 focused review (I-A slow two-phase upload may still 504 while committing; I-B dropped pick not announced; I-C pre-existing template race).

## Open Questions / Risks
- W4 and W1 from cycle 2 are resolved in cycle 3 (`onEditorClosed` reset; 120 s nginx timeouts on the scene routes). Residual info I-A: an upload whose store phase and copy-on-write phase are both slow can still exceed 120 s and return 504 while the backend commits — reload the editor after a 504.
- Accepted risks stay: no automated scan of scene images; takedown does not reach term copies; PRIVATE images are public-read (only the URL is secret); Esc inside the iframe does not close the editor.
- Not run live yet → Phase 12 E2E.
- New files are untracked; images built from a clean checkout need them committed (user approval).

## Executive summary
All 14 task groups, every spec-audit resolution and all 12 verification fixes are implemented and pinned by tests. The second cycle confirmed the fixes and found one new data-loss path in the form/editor interaction (W4) plus a residual timeout mismatch (W1); everything else is informational.

## Implementation plan verification
103/103 steps; all 12 verification fixes found in code with tests (`completeness-report.md`, cycle 2: 0 critical / 0 warning / 5 info).

## Test suite results (cycle 2, `test-suite-results.md`)
| Runner | Total | Pass | Fail | Baseline |
|---|---|---|---|---|
| Backend pytest (28 min) | 2255 | 2253 | 2 | same 2 names |
| mypy app | — | — | 15 | 15 |
| ruff check app tests | — | — | 34 | 34 |
| Frontend vitest | 2468 | 2419 | 49 / 11 files | same files, counts and names |
| tsc | — | — | 0 | 0 |
| eslint | — | — | 39 (10/29) | 39 |
| Plugin vitest | 33 | 33 | 0 | — |
| Plugin tsc -b | — | — | 0 | 0 |

## Standards compliance
19 applicable standards of 21 checked in the fixed code, all followed.

## Documentation completeness
architecture.md (runbook 0119–0120 incl. widened grep, 429 check, pinned-template rollback note, RESTRICT hard-delete step, PRIVATE URL risk, lock-hold bound), INDEX.md, CHANGELOG, plugins/CLAUDE.md (shared `sceneCopy.ts`, autosave 409 rule), docs/feature-sceny-grupy.md (`own_template_id`), work-log entry for the verification fixes.

## Optional reviews (cycle 2)
| Review | Status | Critical | Warning | Info | Report |
|---|---|---|---|---|---|
| Code review | issues found | 0 | 2 (W4 new, W1 residual) | 4 new + 7 carried | `code-review-reverify.md` |
| Pragmatic review | appropriate | 0 | 0 | 4 | `pragmatic-reverify.md` |
| Production readiness | GO with mitigations (91 %) | 0 | 2 (accepted: no scan, PRIVATE public-read) | 6 | `production-readiness-reverify.md` |
| Reality check | issues found (live run pending) | 0 | 1 (W2 live run → E2E) | 7 | `reality-reverify.md` |
| Completeness | passed with issues | 0 | 0 | 5 | `completeness-report.md` |

## Issues requiring attention
| # | Source | Severity | Description | Location | Fixable |
|---|---|---|---|---|---|
| W4 | code review | warning | Unsaved scene pick (term „Jak w grupie”/other template, group other template) made before opening the editor is sent on „Zapisz” after the editor customized the scene — wipes layout/images without confirm | `TermEditForm.tsx:93-116, 206-208`; `GroupEditView.tsx:38-45`; `SceneCustomizeControls.tsx:88-96` | yes — reset pick on editor close or disable „Dostosuj” while a pick is unsaved; regression test |
| W1 | code review / production | warning (reduced) | Stuck storage call during copy-on-write ≈95 s > nginx 60 s `proxy_read_timeout` → 504 while backend commits; retry shows false conflict | `groups/application/scene.py:215-243`, `nginx.conf` | yes — `proxy_read_timeout 120s` on scene routes or tighter copy-path limits |
| I9 | code review | info | `FOR SHARE` source select has no `ORDER BY` | `media/service.py:701-715` | yes — `.order_by(Media.id)` |
| I10 | code review | info | ModalSheet with a ReactNode title and no `ariaLabel` gets no accessible name | `ModalSheet.tsx:76` | yes — `aria-labelledby` on the `<h3>` |
| I11 | code review / reality / production | info | Upload limit 6 r/min burst 3 per IP (POST + DELETE) can trip during active editing or shared NAT; recovers via „Ponów” | `nginx.conf:9,77-80` | yes — e.g. `burst=6` |
| I12 / N1 | code review / pragmatic / reality | info | Host term restore text uses `term.scene_template_id`, plugin uses `own_template_id`; can differ briefly | `TermEditForm.tsx:92`; `CustomizePage.tsx:82-85` | yes — shared `restoreTemplateName` in `sceneCopy.ts` from `own_template_id` |
| I1–I3 | completeness | info | audit IDs in comments; generic `{target}` route; 5 candidate standards not yet proposed | various | yes |
| — | reality | warning | Not run live | env | Phase 12 E2E |

**Cycle 3 status:** W4, W1, I9, I10, I11, I12 resolved (`code-review-reverify-2.md`, 35/35 targeted tests); new info I-A, I-B, I-C only.

## Fix & Re-Verification History
| Cycle-1 issue | Fix applied | Cycle-2 outcome |
|---|---|---|
| CR-W2 copy vs concurrent rejection | source rows `FOR SHARE` + `populate_existing` | resolved (concurrency test) |
| CR-W3 `lock_owner` FOR UPDATE | `FOR NO KEY UPDATE` | resolved (FK-insert test) |
| CR-W1 / PR-W2 storage under locks | botocore 5 s / 30 s / 3 attempts | residual, reduced (≈95 s worst case vs nginx 60 s) |
| RC-W1 plugin 409 handling | only PUT 409 is a conflict | resolved (2 tests) |
| PG-W1 restore text drift | shared `sceneCopy.ts`, owner wording | resolved (+ `own_template_id` fix 12) |
| PG-W3 import cycle | `hooks/organizerSceneKey.ts` | resolved |
| PR-W1 runbook grep | widened `grep -E` | resolved |
| PR-W4 no upload rate limit | nginx `scene_uploads` | resolved (new info I11 on strictness) |
| PG-W2 duplicated sections | `SceneCustomizeControls` | resolved; review found W4 in the shared pick flow |
| PG-W4 matchMedia | CSS spans, visible-button focus | resolved (new info I10) |
| PR-W5 PRIVATE public-read wording | architecture.md accepted risk (3) | resolved (documented) |
| PR-W3 no scan | — | accepted risk, process |
| RC-W2 live run | — | open → Phase 12 |
| Cycle-2 W4 unsaved pick wipes customization | `onEditorClosed` resets the pick on every editor close (group → saved id, term → saved) | resolved (3 regression tests) |
| Cycle-2 W1 residual nginx 60 s | `proxy_read/send_timeout 120s` on scene upload and `…/scene` locations | resolved for one stuck call (info I-A for two slow phases) |
| Cycle-2 I9 ORDER BY | `.order_by(Media.id)` before FOR SHARE | resolved |
| Cycle-2 I10 dialog name | `aria-labelledby` via `useId` when no `ariaLabel` | resolved |
| Cycle-2 I11 burst | `burst=6` | resolved |
| Cycle-2 I12 restore text parity | shared `restoreTemplateName` in `sceneCopy.ts` | resolved |

## Recommendations
1. Fix W4 (data loss) with a regression test; fix W1 with `proxy_read_timeout 120s` on the scene routes.
2. Cheap info fixes: I9, I10, I12; consider `burst=6` (I11).
3. Run Phase 12 E2E against a migrated local DB with the manifest re-registered.
4. Propose the candidate standards (paired scene columns, hook constants at module load, own conflict-token column, party locks `FOR NO KEY UPDATE`, storage timeouts under locks, files shared with plugins import-free and copied in nginx.Dockerfile).

## Verification checklist
- [x] Completeness, test suite, code, pragmatic, production, reality — cycle 2
- [x] All reports on disk
- [x] Canonical report rewritten with fix history
- [x] W4 / W1 residuals (cycle 3)
- [ ] Live/E2E run (Phase 12)
