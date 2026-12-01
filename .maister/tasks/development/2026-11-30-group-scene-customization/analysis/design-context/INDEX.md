# Design context index

## TL;DR
Five phase-2 screens (HTML, same tokens as the phase-1 mockups): group edit scene section, organizer editor modal on desktop and mobile, term edit scene section, and the term page/tiles with a customized scene incl. the PRIVATE non-member view.

| ID | Type | Source | Description |
|----|------|--------|-------------|
| screen:group-edit-scene | screen | analysis/design-context/mockups/edycja-grupy-sekcja-sceny-z-dostosuj.html | Group edit: template tiles + „Dostosuj scenę”; customized summary with „✓ Dostosowano” and „Przywróć szablon”; confirms for template change (layout only) and restore (layout + images) |
| screen:scene-editor-desktop | screen | analysis/design-context/mockups/okno-edytora-sceny-komputer-scene-editor.html | Wide ModalSheet hosting the plugin /customize page (scene.editor): stage with dim + seat pads, Układ / Tło (upload, crop, zoom, dim 0–60%) / Awatar sceny (upload, „Użyj tła sceny”, „Odrzucone”), autosave status, „Gotowe” = done |
| screen:scene-editor-mobile | screen | analysis/design-context/mockups/okno-edytora-sceny-telefon-i-zamkni-cie-w-trakcie-zapisu.html | Full-height sheet on mobile with Układ/Tło/Awatar tabs; close-while-saving UnsavedChangesDialog; save error „Ponów”, 409 „Odśwież”, upload errors |
| screen:term-edit-scene | screen | analysis/design-context/mockups/edycja-terminu-jak-w-grupie-szablon-dostosowano.html | Term edit: „Jak w grupie” inheriting a customized group, „Dostosuj dla tego terminu” with copy-on-write note; customized term with „W weryfikacji” tag; „Jak w grupie” full-reset confirm |
| screen:term-page-tiles-private | screen | analysis/design-context/mockups/strona-terminu-i-kafle-scena-dostosowana-grupa-private.html | Term page for a member (own background) vs PRIVATE non-member (template images, own layout); 4:5 search tiles for the avatar chain |
| component:custom-scene-summary | component | analysis/design-context/mockups/edycja-grupy-sekcja-sceny-z-dostosuj.html | Customized-state box replacing the selected template tile (thumbnail, „✓ Dostosowano”, bullet summary) |
| component:moderation-status-tag | component | analysis/design-context/mockups/okno-edytora-sceny-komputer-scene-editor.html | „Odrzucone” / „W weryfikacji” tags on scene images |
