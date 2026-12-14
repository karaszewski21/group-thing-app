# Visual Coverage Matrix

## TL;DR
All 5 screens/components in `analysis/design-context/INDEX.md` are covered by at least one task group (5/5). Admin screens → Group 12; group stats screen and links → Group 13; Organization traffic section → Group 14 (backend data from Groups 7–9).

## Key Decisions
- Where the mockups conflict with `spec.md`, the spec wins, and each group's `acceptance` says so: link placement after „Edytuj”, the search footnote wording, no „nowe” badge, no „fb (kampania)” or „gooo – szukaj” rows, and the Polish admin nav.

Source: `analysis/design-context/INDEX.md`

| Screen/Component ID | Mockup | Covered By Task Group(s) | Status |
|---------------------|--------|--------------------------|--------|
| screen:admin-analytics-backfill | mockups/admin-analityka-etap-1-liczenie-historii.html | Group 12 (Frontend Admin Analytics Page & Admin Home); data: Group 7 | ✅ |
| screen:admin-analytics-full | mockups/admin-analityka-pe-ny-widok-etap-2.html | Group 12 (Frontend Admin Analytics Page & Admin Home); data: Groups 4, 7 | ✅ |
| screen:group-stats-phone | mockups/organizator-statystyki-grupy-telefon.html | Group 13 (Frontend Organizer Group Stats & Links); data: Group 8 | ✅ |
| component:group-stats-link | mockups/organizator-gdzie-jest-link-statystyki.html | Group 13 (Frontend Organizer Group Stats & Links) | ✅ |
| component:organization-page-traffic | mockups/organizacja-nowa-sekcja-twoja-strona.html | Group 14 (Frontend Organization Traffic Section); data: Group 9 | ✅ |

## Uncovered Items

All screens covered.
