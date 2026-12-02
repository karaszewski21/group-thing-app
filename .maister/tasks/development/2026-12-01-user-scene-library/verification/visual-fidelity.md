# Visual Fidelity Report

**Mode**: Report-only (does NOT gate completion)
**Comparison**: LLM-judged structural match (not pixel-perfect)
**Source**: analysis/design-context/INDEX.md
**Captured**: verification/screenshots/ (rendered mockups saved as `screenshots/mockup-*.png`)

## TL;DR
Structural fidelity is high: 7 items compared, 5 ✓ match, 2 ⚠ minor deviation, 0 ✗ drift.
Both deviations are known or small. The picker has no „Odrzucić zmiany?” dialog (an owner decision recorded in the spec), and the own-mode editor shows two extra phase-1 controls (Edycja/Podgląd, „Miejsca ręcznie”).
Copy, section order, states and primary actions follow the mockups.

## Summary
- Total screens compared: 7 (5 screens + 2 components)
- Match (✓): 5
- Minor deviation (⚠): 2
- Substantive drift (✗): 0

## Per-Screen Comparison

### screen:scenes-library (✓ Match)
- Mockup: `analysis/design-context/mockups/moje-sceny-lista-scenes.html` (render: `screenshots/mockup-moje-sceny-lista-scenes.png`)
- Screenshots: `screenshots/02-scenes-library-empty.png`, `screenshots/12-scenes-library-usage-tags.png`, `screenshots/19-library-blocked-tile.png`, `screenshots/27-library-limit-reached.png`, `screenshots/30-mobile-scenes-library.png`
- Layout: „‹ Konto”, h1 „Sceny”, intro, „Moje sceny” with the counter right-aligned, the 4:5 tile grid (2-up on a phone) with „＋ Nowa scena” first, „Systemowe” with uppercase category sub-headings — matches
- States covered: default, empty (info box + primary button), limit reached (warn box, disabled create), blocked tile greyed with a red tag
- Not verified: the „ + reszta N” meta (no test scene had rest > 0)

### screen:scene-editor-page (⚠ Minor Deviation)
- Mockup: `analysis/design-context/mockups/kreator-sceny-scenes-new-i-scenes-id.html` (render: `screenshots/mockup-kreator-sceny-scenes-new-i-scenes-id.png`)
- Screenshots: `screenshots/05-editor-desktop-autosaved.png`, `screenshots/06-editor-background-avatar-uploaded.png`, `screenshots/08-delete-dialog-unused.png`, `screenshots/24-delete-blocked-scene-group-and-term.png`, `screenshots/31-mobile-editor.png`
- Top bar: „‹ Sceny”, name, save dot + „Zapisano”/„Zapisywanie…”, „Usuń scenę” — matches
- Body: stage left, side groups Dane sceny / Układ / Tło / Awatar sceny — matches. Phone tabs Układ / Tło / Awatar / Dane — match.
- Delete dialog: title, body with counts, Anuluj / Usuń scenę — matches
- Deviation: the plugin also shows the phase-1 Edycja/Podgląd toggle and a „Miejsca ręcznie” group that the mockup omits, and „Ciemne tło” is present (documented in spec Assumption 12)
- Impact: none on hierarchy; the editor is a little denser than the mockup

### screen:scene-picker-sections (⚠ Minor Deviation)
- Mockup: `analysis/design-context/mockups/wyb-r-sceny-w-grupie-i-terminie-moje-systemowe.html` (render: `screenshots/mockup-wyb-r-sceny-w-grupie-i-terminie-moje-systemowe.png`)
- Screenshots: `screenshots/09-group-picker-sections.png`, `screenshots/11-term-picker-draft-kept.png`, `screenshots/15-coorganizer-foreign-scene-option.png`, `screenshots/21-picker-own-blocked-current.png`
- Order: first option → „MOJE SCENY” → „＋ Utwórz własną scenę” → „SYSTEMOWE · {kategoria}” — matches. The group title „Scena spotkań” and the term title „Wygląd spotkania” match.
- Co-organizer option: the „Scena innego organizatora” tag and the note match
- Deviation: the mockup's „Odrzucić zmiany?” dialog on following the link is not built. This is an intentional owner decision (2026-12-01, AC21.2), and drafts persist instead (verified).

### screen:admin-user-scenes (✓ Match)
- Mockup: `analysis/design-context/mockups/admin-sceny-u-ytkownik-w-z-blokowaniem.html` (render: `screenshots/mockup-admin-sceny-u-ytkownik-w-z-blokowaniem.png`)
- Screenshots: `screenshots/16-admin-user-scenes-list.png`, `screenshots/17-admin-block-confirm.png`, `screenshots/18-admin-after-block.png`
- Heading, description, filter buttons with counts, columns (thumbnail, Scene + „Rola:”, Owner, Used in, Created, Status, action), Block/Unblock, and the confirm copy — match
- Nav: „User scenes” after „Settings”, followed by the plugin's „Sceny” entry — matches

### screen:admin-settings-scene-limit (✓ Match)
- Mockup: `analysis/design-context/mockups/admin-ustawienie-limitu-scen.html` (render: `screenshots/mockup-admin-ustawienie-limitu-scen.png`)
- Screenshots: `screenshots/25-admin-settings-limit-invalid.png`, `screenshots/26-admin-settings-limit-saved.png`
- The field „Limit scen na użytkownika” comes after the max-featured, default-scene and meeting-avatar blocks; help text follows; then Save — matches. The Polish help text is the specified rendering of the mockup's English one (spec Assumption 9).
- Note: inputs and button render unstyled on this page, pre-existing for the featured field as well (E2E report 5.4-D5)

### component:scene-usage-tag (✓ Match)
- Mockup: `.tag.used` in `moje-sceny-lista-scenes.html`
- Screenshot: `screenshots/12-scenes-library-usage-tags.png`
- „Używana: 1 grupa”, „Używana: 1 termin” and „Nieużywana” (grey) — match

### component:scene-blocked-tag (✓ Match)
- Mockup: `.tile.blocked`, `.tag.block` in `moje-sceny-lista-scenes.html`
- Screenshots: `screenshots/19-library-blocked-tile.png`, `screenshots/20-editor-blocked-card.png`, `screenshots/21-picker-own-blocked-current.png`
- Greyed tile with the red „Zablokowana przez administratora” tag in the library and the picker, and the blocked card text in the editor host — match
