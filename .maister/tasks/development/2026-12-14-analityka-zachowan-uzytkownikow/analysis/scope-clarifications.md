# Scope Clarifications (Phase 2)

## TL;DR
No scope expansion. One `ANALYTICS_ENABLED` switch: the owner fills in `/privacy` within this task, so the page is complete at deployment. Listing undercount is fixed by counting givers as listers plus a note. The privacy objection wording is honest (manual removal by e-mail + SQL in the runbook). All spec conflicts C1–C13 and K1–K9 apply as corrections from `gap-analysis.md`.

## Key Decisions
- D1: one switch `ANALYTICS_ENABLED` — the owner can fill in `/privacy` right away (data administrator details to be given at the Phase 5 spec review; placeholders until then), so there is no need to run E1 before E2.
- D2: the „pierwsze wystawienie” funnel step also counts a person who gave an item away through a reservation; the „Wystawione” tile carries a note that history is approximate.
- D3: `/privacy` says „Sprzeciw zgłoś mailem — usuniemy zapisy powiązane z Twoim kontem”; the deployment runbook carries a ready SQL command for the removal. No in-app opt-out in v1.
- Corrections C1, C2, C3, C5, C6, C7, C9, C10, C11, C12, C13 and K1–K9 from `gap-analysis.md` are applied without further decision; C4 (new footer) and C8 (`access_log off` for the beacon) were decided in Phase 1.

## Open Questions / Risks
- Data administrator name/contact for `/privacy`: the user will provide them during this task (at the Phase 5 spec review).
