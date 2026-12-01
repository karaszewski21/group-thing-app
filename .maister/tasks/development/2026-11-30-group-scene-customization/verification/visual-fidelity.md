# Visual Fidelity Report

**Mode**: Report-only (does NOT gate completion)
**Comparison**: LLM-judged structural match (not pixel-perfect)
**Source**: analysis/design-context/INDEX.md
**Captured**: verification/screenshots/ (mockups rendered as `m-*.png`)

## TL;DR
- **Overall: high fidelity.** 7 IDs were compared: 5 match (✓), 2 have minor deviations (⚠) and 0 drift (✗).
- Layout regions, field order, primary actions and copy follow the mockups on the group edit form, the term edit form, the phone sheet and the term page/tiles.
- The deviations are on the desktop editor and the phone sheet:
  - the desktop editor reuses the admin editor's extra controls, has a blue upload button and unframed sections;
  - the phone sheet shows a host scrollbar strip.

## Open Questions / Risks
- **Extra admin controls on `/customize`.** The desktop editor keeps the admin editor's Edycja/Podgląd toggle, the „Miejsca ręcznie” section and the tile preview, which the mockup does not show. Owner to confirm whether organizers should keep them.

## Summary
- Total screens compared: 7 (5 screens + 2 components)
- Match (✓): 5
- Minor deviation (⚠): 2
- Substantive drift (✗): 0

## Per-Screen Comparison

### screen:group-edit-scene (✓ Match)
- Mockup: analysis/design-context/mockups/edycja-grupy-sekcja-sceny-z-dostosuj.html (`screenshots/m-edycja-grupy-sekcja-sceny-z-dostosuj.png`)
- Screenshots: `screenshots/01-group-edit-not-customized.png`, `screenshots/06-group-edit-customized-summary.png`, `screenshots/09-confirm-template-change.png`, `screenshots/10-confirm-restore-group.png`
- Layout:
  - State A: title, intro, template tiles, then „🎨 Dostosuj scenę” with its hint.
  - State B: summary box replacing the selected tile, „Dostosuj scenę” + „↺ Przywróć szablon” (danger), then „ZMIEŃ SZABLON” with the tiles.
- Copy: the „Zmienić szablon?” and „Przywrócić szablon?” bodies match the mockup word for word (with the template name substituted).
- Note: the customized summary's bullets follow the data („Własny awatar” when an own avatar exists; the mockup shows „Awatar: tło sceny”), as R11.4 specifies.

### screen:scene-editor-desktop (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/okno-edytora-sceny-komputer-scene-editor.html (`screenshots/m-okno-edytora-sceny-komputer-scene-editor.png`)
- Screenshots: `screenshots/02-editor-modal-desktop-open.png`, `screenshots/03-editor-background-dim-crop.png`, `screenshots/04-editor-own-avatar.png`, `screenshots/22-editor-odrzucone.png`
- Matches:
  - Host header: title „Scena grupy „<name>””, subtitle „Szablon: … · zmiany zapisują się same”, save status with a dot, „Gotowe”, ✕.
  - Two columns: the stage with dim and pads on the left, the sections on the right: Układ, Tło (name, status text, Zmień zdjęcie / Usuń tło, Kadrowanie Poziomo|Pionowo, Powiększenie, Przyciemnienie + hint), Awatar sceny, „↺ Przywróć szablon”.
  - The hint line „Zaznaczono miejsce N. …” sits under the stage.
- Deviations:
  - extra „Edycja / Podgląd” toggle, „MIEJSCA RĘCZNIE” section and tile preview, carried over from the admin editor;
  - the sections are plain headings, not framed cards;
  - the first-upload button „Wgraj tło” is blue and filled;
  - the Układ fields are ordered Liczba osób / Reszta / Rozmiar / Miejsca ↔ reszta (the mockup puts Miejsca ↔ reszta before Rozmiar).
- Impact: the information hierarchy is preserved; the screen is visually busier.
- Recommendation: owner review of the extra controls; align the upload button with the outline style (e2e §5.4 C3).

### screen:scene-editor-mobile (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/okno-edytora-sceny-telefon-i-zamkni-cie-w-trakcie-zapisu.html (`screenshots/m-okno-edytora-sceny-telefon-i-zamkni-cie-w-trakcie-zapisu.png`)
- Screenshots: `screenshots/23-mobile-editor-uklad.png`, `screenshots/24-mobile-editor-tlo.png`, `screenshots/25-mobile-editor-awatar.png`, `screenshots/26-mobile-editor-saved-status.png`, `screenshots/05-close-while-saving-guard.png`, `screenshots/08-editor-conflict-409.png`
- Matches:
  - full-height sheet; „Scena grupy” with the status and ✕ in the header; the stage; tabs „Układ / Tło / Awatar”; full-width bottom „Gotowe”;
  - the close-while-saving dialog and the 409 and upload-error copy are identical to the mockup.
- Deviation: the host page's scrollbar strip stays visible beside the sheet (e2e §5.4 C1).
- Impact: cosmetic.

### screen:term-edit-scene (✓ Match)
- Mockup: analysis/design-context/mockups/edycja-terminu-jak-w-grupie-szablon-dostosowano.html (`screenshots/m-edycja-terminu-jak-w-grupie-szablon-dostosowano.png`)
- Screenshots: `screenshots/11-term-edit-inheriting.png`, `screenshots/13-term-edit-customized.png`, `screenshots/14-confirm-jak-w-grupie.png`
- Layout and copy:
  - „Wygląd spotkania” → „Domyślnie termin wygląda jak grupa.”;
  - „Jak w grupie (święta, dostosowano)” with the inheriting or customized subtitle;
  - „Inny szablon tylko dla tego terminu”;
  - „🎨 Dostosuj dla tego terminu” with the copy-on-write info box;
  - State B: „Ten termin ✓ Dostosowano” with „Szablon: …” and bullets, „Dostosuj scenę” / „Przywróć szablon”;
  - the „Wrócić do sceny grupy?” confirm matches.
- „W weryfikacji” tag: not reachable under post-moderation (known owner-review item). The template tiles stay shown under a customized term (known owner-review item).

### screen:term-page-tiles-private (✓ Match)
- Mockup: analysis/design-context/mockups/strona-terminu-i-kafle-scena-dostosowana-grupa-private.html (`screenshots/m-strona-terminu-i-kafle-scena-dostosowana-grupa-private.png`)
- Screenshots: `screenshots/07-term-page-group-custom-scene-dim-pads.png`, `screenshots/15-private-term-member-own-bg.png`, `screenshots/18-private-term-nonmember.png`, `screenshots/19-public-term-anonymous-own-bg.png`, `screenshots/17-search-member-tiles.png`
- Member: own background with the dim and light pads; organizer in orange. No pad under the organizer spot (known owner-review item).
- PRIVATE non-member: the page shows the private-group gate, per spec R7.3 (audit L8). The API reads return the template images with the own layout, the state the mockup draws.
- Tiles: 4:5 with the own avatar; the chain is verified through the API after the takedown.

### component:custom-scene-summary (✓ Match)
- Mockup: in screen:group-edit-scene
- Screenshots: `screenshots/06-group-edit-customized-summary.png`, `screenshots/13-term-edit-customized.png`, `screenshots/21-summary-odrzucone.png`
- 4:5 thumbnail, „<name> ✓ Dostosowano” chip, bullets with the dim percent; the status tag appears inline after the bullet.

### component:moderation-status-tag (✓ Match)
- Mockup: in screen:scene-editor-desktop
- Screenshots: `screenshots/21-summary-odrzucone.png`, `screenshots/22-editor-odrzucone.png`
- „Odrzucone” in the danger tone, next to „Własne tło” in the editor and after the bullet in the summary. The editor shows the REJECTED text „Admin odrzucił ten obraz. Scena pokazuje tło szablonu. Wgraj inne.”
