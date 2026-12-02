# Workflow summary — Sceny grupy, faza 3: biblioteka scen użytkownika

## TL;DR
- Done: users keep their own scenes in /scenes (Moje sceny + Systemowe), create and edit them in the scenes plugin at /scenes/new and /scenes/<id>, and use them in group and term pickers; admins block user scenes and set a per-user limit. Phase-2 per-group customization is removed.
- Verification passed after one fix cycle; full suites = baseline; E2E GO (14/14); user guide in Polish.
- Nothing committed: the new files are untracked and must go in together before any image build.

## Key Decisions
- Own scenes are scene_templates rows with owner_party_id (NULL = system) and blocked_at; blocked scenes are skipped inside effective_template_id.
- Unreleased phase-2 revisions replaced by 0119_user_scene_library (transactional) + 0120_user_scene_indexes (concurrent indexes).
- D3 from E2E not changed: aria-disabled is already set and test-covered.

## Open Questions / Risks
- Deferred: D4 (editor iframe scroll after create at narrow widths), D5 (pre-existing /admin/settings styling), N2 (no startup guard for old phase-2 revision ids), PG-M1 (optional EditorMode<T> simplification), editor avatar preview shows „G” instead of the system avatar.
- Deploy: follow the 0119–0120 runbook in architecture.md (step 0 revision check, pg_dump, off-peak, backend + web + nginx + plugin together, manifest re-registered per environment with scene.editor /mine).
- Local dev DB now at 0120 and holds E2E test data (e2e.sc3.* accounts, groups „E2E SC3 Grupa A/Other”, a term, drafts).

## Phases
| Phase | Result |
|---|---|
| 1–2 Analysis, gaps | 10 scope decisions |
| 3, 9 TDD | skipped (no reproducible defect) |
| 4 Mockups | 5 HTML screens |
| 5–6 Spec + audit | 25 requirements, 113 AC; audit pass with concerns, all resolved |
| 7–8 Plan + implementation | 17 groups, 127 steps |
| 10–11 Verification | passed after fix cycle 1 (7 warnings + N1/N3 fixed) |
| 12 E2E | GO 14/14; D1, D2 fixed |
| 13 User guide | documentation/user-guide.md, 30 screenshots |

## Tests (2026-12-02)
Backend 2264 pass / 2 baseline stale; vitest 2524 with 49 baseline failures in 11 files; plugin 27/27; mypy 15; tsc 0.

## Artifacts
All artifacts registered in state are present on disk (checked at finalization).
