# Visual Fidelity Report

**Mode**: Report-only (does NOT gate completion)
**Comparison**: LLM-judged structural match (not pixel-perfect)
**Source**: analysis/design-context/INDEX.md
**Captured**: verification/screenshots/ (mockups rendered to `screenshots/mockup-*.png` for side-by-side viewing)

## TL;DR
The implementation follows the mockups closely: 3 of 4 entries match structurally (✓), 1 has a minor deviation (⚠) and none drift (✗). The deviation is on `/admin/plans`: the inputs and the „Zapisz” button render without visible chrome. The existing `/admin/settings` page shows the same styling, so the cause is not this feature. All copy, field order, states and ARIA wiring match.

## Open Questions / Risks
_None._ Both deviations in the group-limit notice are deliberate and documented in `implementation/visual-coverage.md` and the spec (audit L4). The admin styling point is pre-existing.

## Summary
- Total screens compared: 4
- Match (✓): 3
- Minor deviation (⚠): 1
- Substantive drift (✗): 0

## Per-Screen Comparison

### screen:admin-plans (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/admin-plans-page.html (rendered: verification/screenshots/mockup-admin-plans-page.png)
- Screenshots: verification/screenshots/01-admin-plans-initial.png, 03-admin-plans-invalid.png, 04-admin-plans-409.png, 06-admin-nav-plans.png
- Layout: H1, intro, card with a three-column table (Limit | Użytkownik | Organizacja Basic), save row and footer note outside the card. Matches.
- Field order: Aktywne grupy (0–100) → Wyróżnione rzeczy (0–20) → Własne sceny (0–100), each with a muted range line ✓
- States covered: inline „Najwyżej 100.” error, the 409 alert box with the verbatim message, and the hint „Popraw błędy, aby zapisać.” next to the save button. All reachable and matching.
- Nav: „Plans” between „Points” and „Settings” ✓
- Deviation: the inputs show no border until invalid (the mockup shows bordered, right-aligned inputs) and „Zapisz” renders as plain text (the mockup shows a filled button). The existing `/admin/settings` page (05-admin-settings.png) renders its buttons the same way.
- Impact: the save action is harder to discover; the information hierarchy is preserved
- Recommendation: check the admin Chakra theme or recipes separately; no change needed in `PlansPage`

### screen:account-my-plan (✓ Match)
- Mockup: analysis/design-context/mockups/account-twoj-plan.html (rendered: verification/screenshots/mockup-account-twoj-plan.png)
- Screenshots: verification/screenshots/07-account-plan-user.png, 07b-account-full.png, 12-account-plan-at-limit.png, 15-account-plan-org.png
- Layout: section label „TWÓJ PLAN” above a card, with the plan name H3 on the left and the „Darmowy” badge on the right ✓
- Rows: Grupy → Wyróżnione rzeczy → Własne sceny, „N z M” right-aligned, a bar under each ✓
- At-limit state: „3 z 3” + „limit” text badge + full orange bar, as in the mockup ✓
- Upgrade sentence + ghost „Załóż organizację” link (USER only); absent for Organizacja Basic ✓
- States not exercised: limit 0 („wyłączone”, no bar)
- Note: the existing perks card above also carries a „Załóż organizację” CTA. That card is out of scope (see E2E report §5.4 C3).

### screen:org-owner-stats (✓ Match)
- Mockup: analysis/design-context/mockups/org-owner-stats.html (rendered: verification/screenshots/mockup-org-owner-stats.png)
- Screenshots: verification/screenshots/17-org-owner-stats-empty.png, 18-org-owner-stats-numbers.png, 18b-org-owner-page-full.png, 21-org-page-admin-stats.png
- Layout: „Twoja strona organizacji · [Organizacja Basic]” lime badge line, label „STATYSTYKI” and a card placed before the page blocks ✓
- Table: empty corner header, „Od początku” / „Ostatnie 30 dni” right-aligned; rows Uczestnicy → Powracający → Rzeczy oddane → Rzeczy wymienione; footnote verbatim ✓
- Empty state: „Statystyki pojawią się po Twoim pierwszym spotkaniu.” + button-styled „Dodaj spotkanie” ✓
- Admin variant: no badge line, „🔒 Widoczne dla właściciela i administratorów”, third-person footnote ✓
- Minor visual: on a narrow screen the column headers wrap onto two lines („OD / POCZĄTKU”). This is acceptable responsive behaviour.

### component:group-limit-notice (✓ Match)
- Mockup: analysis/design-context/mockups/group-limit-notice.html (rendered: verification/screenshots/mockup-group-limit-notice.png)
- Screenshots: verification/screenshots/10-groups-at-limit-user.png, 11-group-create-409.png
- Disabled „+ Dodaj grupę”: greyed pill with `aria-disabled` and `aria-describedby="group-limit-hint"` ✓
- Hint copy verbatim, with an underlined „załóż organizację” link ✓
- Position: in the header row with the hint directly under it, above the group grid. The mockup places the button below the list, but the spec's audit L4 sets the header placement, so this is a deliberate, documented decision.
- The 409 shows in `GroupCreateView`'s inline red alert instead of the mockup's dark toast. This deliberate deviation is documented in `visual-coverage.md`, and the copy is verbatim.
