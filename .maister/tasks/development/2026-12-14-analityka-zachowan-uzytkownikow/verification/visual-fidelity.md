# Visual Fidelity Report

**Mode**: Report-only (does NOT gate completion)
**Comparison**: LLM-judged structural match (not pixel-perfect)
**Source**: analysis/design-context/INDEX.md
**Captured**: verification/screenshots/

## TL;DR
Fidelity is high. All 5 binding mockups are implemented with the same layout regions, section order, primary actions and copy, recoloured into the AdminV19 and panel tokens. 3 match, 2 have minor deviations and none has drifted. Both deviations follow decisions written into the spec: the „Statystyki” button sits after „Edytuj”, and the backfill tile shows no „wg działań” suffix while yesterday is not computed yet.

## Open Questions / Risks
- On a phone, the admin analytics page scrolls sideways because of `sr-only` chart tables. This is not a mockup drift, but it is visible on the phone layout (e2e report §5.3 Minor 1).

## Summary
- Total screens compared: 5
- Match (✓): 3
- Minor deviation (⚠): 2
- Substantive drift (✗): 0

## Per-Screen Comparison

### screen:admin-analytics-backfill (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/admin-analityka-etap-1-liczenie-historii.html (rendered: `screenshots/mockup-m1-admin-backfill.png`)
- Screenshot: `screenshots/an-02-admin-analytics-backfill-desktop.png`
- Layout: sidebar and main column, header with the period switch on the right, full-width backfill banner with a progress bar, a 4-column KPI grid (7 tiles, no „Wizyty”), the „Lejek aktywacji” card with bars and the cohort table, „Rynek wymian” with chart, legend and mode table, then the dashed empty-state line. Order matches.
- Field order: KPI tiles Rejestracje → Aktywni → Wystawione → Rezerwacje → Przekazania → Mediana → Anulowane match. Cohort columns Tydzień | Rejestracje | Rzecz | Wystawiona | Rezerwacja | Przekazanie match.
- Primary action: the 7/30/90 switch is present, with 30 pressed.
- States covered: backfill banner („14 z 77 dni”), „w toku” pills, weakest-step highlight (orange bar plus „Najwięcej osób odpada tutaj”), „—” neutral delta.
- Copy: banner, funnel intro and footnotes match. The empty-state line uses the spec row-23 wording („…pojawią się dzień po pierwszych zebranych wyświetleniach stron.”), which is an intended change.
- Deviation 1: the tile reads „Aktywni (7 dni)”, not „Aktywni (7 dni, wg działań)”, because the `to` day is not computed yet during oldest-first backfill.
- Deviation 2: current-period values show 0 during backfill (oldest days first), whereas the mockup shows filled values.
- Deviation 3: the nav is the Polish AdminV19 sidebar („Przegląd → Analityka”), not the mockup's English list. This follows spec changes row 3.
- Impact: low. The banner explains the state.
- Recommendation: optionally show the „wg działań” suffix when the basis is unknown.

### screen:admin-analytics-full (✓ Match)
- Mockup: analysis/design-context/mockups/admin-analityka-pe-ny-widok-etap-2.html (rendered: `screenshots/mockup-m2-admin-full.png`)
- Screenshot: `screenshots/an-03-admin-analytics-full-desktop.png` (phone: `screenshots/an-05-admin-analytics-phone.png`)
- Layout: 8 KPI tiles in 2 rows of 4, then Lejek aktywacji, Lejek wizyty (two columns), Rynek wymian (chart plus mode table), „Najczęstsze wejścia” and „Skąd przychodzą” side by side, then Wyszukiwanie with two tiles and two phrase lists. Order and regions match. The phone layout has 2 columns.
- Field order: the tile order Wizyty → … → Anulowane, the route table columns Strona | Wejścia | Zmiana and the source columns Źródło | Wizyty with inline bars all match.
- Primary action: the period switch matches.
- States covered: data state with deltas in both directions, red/green coloured by `better`, „nowe” in Zmiana, „inne” folding, campaigns line.
- Copy matches. The spec-sanctioned changes are present: the visit-funnel caption extended (L12), the phrase footnote reworded (M5), the DAU/WAU/MAU line under „Skąd przychodzą” (row 25), campaign name without source/medium (row 27), and no „fb (kampania)” marker (row 30).
- Deviation: none beyond the spec overrides.

### screen:group-stats-phone (✓ Match)
- Mockup: analysis/design-context/mockups/organizator-statystyki-grupy-telefon.html (rendered: `screenshots/mockup-m3-group-stats-phone.png`)
- Screenshot: `screenshots/an-12-group-stats-phone.png`, `screenshots/an-13-group-stats-hash-highlight-phone.png`
- Layout:
  - Back link „← {grupa}”, the „Statystyki” title and the „· dane do wczoraj” subtitle.
  - The „Ostatnie spotkanie · {dzień}” card with tinted number tiles.
  - The „Ostatnie 90 dni” card with a 2-column tile grid and a full-width last tile.
  - „Skąd przychodzą goście” with bars and a footnote.
  - The „Poprzednie spotkania” table.
  These match.
- Field order: table columns Data | Obejrzało | Zapisy | Przyszło | Przekazane match.
- Primary action: none on this screen. The highlighted `#term-{id}` row matches the mockup annotation.
- States covered: data. The views tile and the first hint are hidden because the meetings predate tracking (spec row 29). The 403, 404, disabled and empty states were also reached (e2e §4.12, §4.15).
- Copy: the labels are pluralised („zapisały się”, „przyszła”, „obecny”); the mockup shows plural forms for larger numbers.

### component:group-stats-link (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/organizator-gdzie-jest-link-statystyki.html (rendered: `screenshots/mockup-m4-group-stats-link.png`)
- Screenshot: `screenshots/an-11-group-details-stats-link-desktop.png`, `screenshots/an-10-groupsview-sheet-stats-desktop.png`, `screenshots/an-14-term-attendees-stats-link-phone.png`
- Layout: the button-styled „📊 Statystyki” is in the organizer action row, and „📊 Statystyki tego spotkania →” sits below the attendance list. Both match.
- Deviation: in the mockup the order is „+ Nowe spotkanie · 📊 Statystyki · Edytuj grupę”; the implementation renders „+ Termin · Edytuj · 📊 Statystyki”. That is spec changes row 42 / L1 („after „Edytuj””) and the existing button labels, not a drift. The extra entry in the „⋯” sheet of „Moje grupy” is specified in the spec but not shown in the mockup.
- Impact: none on discoverability. The button stays in the first action row.
- Recommendation: none. The spec already decided this.

### component:organization-page-traffic (✓ Match)
- Mockup: analysis/design-context/mockups/organizacja-nowa-sekcja-twoja-strona.html (rendered: `screenshots/mockup-m5-organization-traffic.png`)
- Screenshot: `screenshots/an-16-organization-stats-traffic-phone.png` (owner), `screenshots/an-17-public-org-admin-panel-traffic-desktop.png` (ADMIN on the public page)
- Layout: the section „Twoja strona (90 dni)” comes after the existing tiles, with two tiles (views, visits) and then the „Skąd przychodzą odwiedzający” list with bars. This matches. In the ADMIN panel the section follows the panel's uppercase heading style.
- Field order: views → visits → sources matches.
- States covered: data, and hidden when `traffic` is null (flag off).
- Deviation: no „nowe” badge (spec row 30, intended). The heading reads „Twoja strona” for an ADMIN looking at another Organization's page, as the spec specifies.
