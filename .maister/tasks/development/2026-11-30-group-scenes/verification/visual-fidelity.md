# Visual Fidelity Report

**Mode**: Report-only (does NOT gate completion)
**Comparison**: LLM-judged structural match (not pixel-perfect)
**Source**: analysis/design-context/INDEX.md
**Captured**: verification/screenshots/ (the mockups were rendered to `screenshots/mockup-*.png` for side-by-side viewing)

## TL;DR
- **Overall: high structural fidelity.** 13 screens and components compared: 9 match (✓), 4 have minor deviations (⚠), none drift (✗).
- 2 IDs were not compared because they are out of scope or inspiration only: `component:ai-prompt` and `screen:admin-scenes-canvas`.
- The deviations are placement and styling details: the sidebar "PLUGINY" header and active state, the editor's "2 Obraz" section, the settings button styling, and where the organizer hint sits.
- The organization tile drops locality and counts. That was user-approved and is not counted as a deviation.

## Key Decisions
- Where the spec records an approved deviation (the organization tile without locality and counts, the group picker with no live preview), the screen is judged against the spec.
- `component:scene-view` and `component:scene-gallery` were judged from the term page, the plugin list and the pickers, because `sceny-grupy.html` is the 16:10 source drawing and the spec moves it to 4:5.

## Open Questions / Risks
- **Desktop admin sidebar:** the mockup shows a "PLUGINY" section header with "Sceny" highlighted. The implementation lists "Sceny" without a header and highlights "Plugins". Design owner: keep it or align it?
- **Settings page buttons** render without visible button chrome. This is likely a pre-existing admin-shell styling issue, but it diverges from the mockup's green "Zapisz" and outlined "Wgraj nowy".

## Summary
- Total screens compared: 13
- Match (✓): 9
- Minor deviation (⚠): 4
- Substantive drift (✗): 0
- Not compared: 2 (`component:ai-prompt`, out of scope; `screen:admin-scenes-canvas`, inspiration only)

## Per-Screen Comparison

### screen:scene-editor (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/sceny-grupy.html
- Screenshot: verification/screenshots/03-editor-overlap-warning.png, verification/screenshots/05-editor-background-fit.png, verification/screenshots/06-editor-avatar-uploaded.png
- Layout: stage on the left, control column on the right, as in the mockup. Present:
  - "Liczba osób"/"Reszta" fields;
  - the "Rozmiar awatarów" and "Miejsca ↔ reszta" sliders;
  - the summary line;
  - the "Dopasowanie" sliders (Powiększenie/Poziomo/Pionowo);
  - "Miejsca ręcznie" with "+ Dodaj miejsce", "Usuń zaznaczone" and "Cofnij";
  - the overlap warning;
  - the Edycja/Podgląd toggle.
- Deviation: the sections are numbered 1, 3, 4. The mockup's "Obraz" section is the "Wgraj tło" control in the metadata block above (R13.7). The iframe also scrolls inside the host page.
- Impact: cosmetic only.
- Recommendation: renumber the sections or add a "2 Obraz" heading.

### component:scene-view (✓ Match)
- Mockup: analysis/design-context/mockups/sceny-grupy.html (stage), analysis/design-context/mockups/strona-terminu-bez-sceny-i-ze-scen.html (variant B)
- Screenshot: verification/screenshots/17-term-page-organizer-scene-empty.png, verification/screenshots/18-term-page-participant-viewer-first-plusN.png
- Layers: background (or neutral #EEE8DC), ghost seats, family slots, rest "+N", organizer on top. 4:5 frame under the "Kto przychodzi" heading.
- States covered: empty (ghost seats + "Nikt się jeszcze nie zapisał"), n > S ("+1"), no background (neutral).

### component:scene-gallery (✓ Match)
- Mockup: analysis/design-context/mockups/sceny-grupy.html (cards by category), analysis/design-context/mockups/admin-plugin-sceny-lista-menu-mobilne.html
- Screenshot: verification/screenshots/14-mobile-plugin-list.png, verification/screenshots/15-group-scene-picker.png
- Category headings in enum order, 4:5 thumbnails, name and seat-count label.

### screen:search-grid (✓ Match)
- Mockup: analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html
- Screenshot: verification/screenshots/24-search-grid-375.png, verification/screenshots/24-search-grid-800.png, verification/screenshots/24-search-grid-1200.png
- Layout: 2/3/4 columns at 375/800/1200, gap 12 px, 4:5 tiles, the result count above.
- States covered:
  - scene image;
  - system avatar (verification/screenshots/25-search-scene-fallbacks.png);
  - brand initial (verification/screenshots/27-search-brand-initial-fallback.png).

### component:term-tile (✓ Match)
- Mockup: analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html
- Screenshot: verification/screenshots/32-search-four-tile-kinds.png, verification/screenshots/24-search-grid-1200.png
- Full-tile avatar with a dark gradient, white date chip at the top left, orange "+N pkt" at the top right, "SPOTKANIE" label, title, "godzina · miejsce", "W Twoich grupach" pill.

### component:event-tile (✓ Match)
- Mockup: analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html
- Screenshot: verification/screenshots/32-search-four-tile-kinds.png
- 4:3 banner (measured ratio 1.333) with the date chip, white strip with "WYDARZENIE" in the primary colour, title, "11:00 · Warszawa". Without a banner: brand fill with a calendar icon (verification/screenshots/24-search-grid-1200.png).

### component:group-tile (✓ Match)
- Mockup: analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html
- Screenshot: verification/screenshots/32-search-four-tile-kinds.png
- Scene avatar with the gradient, "GRUPA", title, organizer, "Najbliżej: sob 12 gru, 18:00".

### component:organization-tile (✓ Match)
- Mockup: analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html
- Screenshot: verification/screenshots/29-search-organization-logo-cover.png, verification/screenshots/28-search-organization-tiles.png
- Cover on the top part (or a gradient), logo overlapping the cover edge (or initials such as "QO"), "ORGANIZACJA" in the primary colour, name.
- The locality and "N grup · M terminów" lines are absent, as user-approved (spec Key Decisions, audit M1).

### component:scene-picker-group (✓ Match)
- Mockup: analysis/design-context/mockups/picker-sceny-formularz-grupy.html
- Screenshot: verification/screenshots/15-group-scene-picker.png, verification/screenshots/21-group-picker-bez-sceny.png, verification/screenshots/23-group-picker-unpublished-current.png
- Present:
  - "Wygląd grupy" heading and intro;
  - first option "Domyślna scena (…)" or "Bez sceny" with the exact subtitles;
  - category headings and tiles with a check mark;
  - the unpublished current tile in grayscale with the "niedostępny – wycofany przez admina" badge.
- No live preview, which matches the spec.

### component:scene-picker-term (✓ Match)
- Mockup: analysis/design-context/mockups/picker-sceny-formularz-terminu.html
- Screenshot: verification/screenshots/16-term-scene-picker-override.png
- "Wygląd spotkania" and intro. All three "Jak w grupie (…)" variants were observed with their subtitles, plus the info line "Ten termin ma inną scenę niż grupa."

### screen:admin-settings-scenes (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/admin-ustawienia-domy-lna-scena-i-awatar.html
- Screenshot: verification/screenshots/11-settings-avatar-uploaded-draft-kept.png, verification/screenshots/26-settings-avatar-deleted.png
- Layout: "Wyróżnione rzeczy" box, "Domyślna scena" box (4:5 preview + select + note), "Zapisz", "Domyślny awatar spotkania" box (4:5 preview + miniatura + upload/delete). This matches the mockup.
- Deviations:
  - "Zapisz", "Wgraj nowy" and "Usuń (wróć do koloru marki)" render as plain text, not as a green button and outlined buttons;
  - the brand-fill preview replaces the image after deletion instead of being shown as a second "after deletion" sample (the mockup's second preview is explanatory).
- Impact: the actions are less visible. The structure is intact.
- Recommendation: check the Chakra button styling in the admin shell (likely pre-existing, since "Zapisz" used the same `PrimaryButton` before this feature).

### screen:term-page-no-scene (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/strona-terminu-bez-sceny-i-ze-scen.html
- Screenshot: verification/screenshots/20-term-page-organizer-no-scene-hint.png, verification/screenshots/17-term-page-organizer-scene-empty.png
- Variant A: the dashed mint hint card with 🎭, "Dodaj scenę grupy", the spec text and a "Wybierz scenę" button. It matches.
- Variant B: "Kto przychodzi" with `SceneView`. It matches.
- Deviation: the hint (and the scene section) sit directly under the group title, above the term date card. The mockup places them below the term header card.
- Impact: none functional.

### screen:admin-plugin-scenes-list (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/admin-plugin-sceny-lista-menu-mobilne.html
- Screenshot: verification/screenshots/12-plugin-list-default-marker.png, verification/screenshots/13-mobile-drawer-pluginy.png, verification/screenshots/14-mobile-plugin-list.png
- Present:
  - plugin list title "Sceny" with "＋ Nowy szablon";
  - the hint line;
  - category sections with 4:5 thumbnails, name, seat count, "Opublikowany"/"Szkic" badge and "Domyślna" marker;
  - the mobile drawer "PLUGINY → Sceny".
- Deviation: the desktop sidebar has no "PLUGINY" header, and "Sceny" is not highlighted while open ("Plugins" is).
- Recommendation: match plugin menu items by exact path, and optionally add the section header on desktop.
