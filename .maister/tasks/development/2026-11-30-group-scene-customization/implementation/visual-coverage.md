# Visual Coverage Matrix

## TL;DR
- All 7 screens and components in `analysis/design-context/INDEX.md` are covered by at least one UI task group (8, 9, 10, 11, 12). Nothing is uncovered.
- The data behind `screen:term-page-tiles-private` comes from the backend groups 4 (gating) and 5 (search tiles). Those groups have no UI surface, so they carry no Visual References.

Source: `analysis/design-context/INDEX.md`

| Screen/Component ID | Mockup | Covered by task groups | Status |
|---|---|---|---|
| screen:group-edit-scene | edycja-grupy-sekcja-sceny-z-dostosuj.html | Group 11 (Group and Term Edit Form Scene Sections) | ✅ |
| screen:scene-editor-desktop | okno-edytora-sceny-komputer-scene-editor.html | Group 9 (ModalSheet `wide` chrome), Group 10 (Scene Editor Modal), Group 12 (plugin `/customize` body) | ✅ |
| screen:scene-editor-mobile | okno-edytora-sceny-telefon-i-zamkni-cie-w-trakcie-zapisu.html | Group 9 (full-height sheet), Group 10 (bottom Gotowe, close-while-saving dialog), Group 12 (tabs, error banners) | ✅ |
| screen:term-edit-scene | edycja-terminu-jak-w-grupie-szablon-dostosowano.html | Group 11 (Group and Term Edit Form Scene Sections) | ✅ |
| screen:term-page-tiles-private | strona-terminu-i-kafle-scena-dostosowana-grupa-private.html | Group 8 (`SceneView` dim and pads, tile rendering). Data comes from Group 4 (PRIVATE gating) and Group 5 (search avatar chain) | ✅ |
| component:custom-scene-summary | edycja-grupy-sekcja-sceny-z-dostosuj.html | Group 11 (`CustomSceneSummary`) | ✅ |
| component:moderation-status-tag | okno-edytora-sceny-komputer-scene-editor.html | Group 11 (summary tags), Group 12 (Tło / Awatar section tags) | ✅ |

## Uncovered Items

All screens are covered.
