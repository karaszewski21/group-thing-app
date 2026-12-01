# Design context index

## TL;DR
One local mockup (`mockups/sceny-grupy.html`, 16:10 scene drawings and seat layouts for 17 scenes plus the editor controls) and one external canvas link. The spec `analysis/input/feature-sceny-grupy.md` wins over the mockup: the format is 4:5 (160 × 200), and the editor lives in the `plugins/scenes` plugin.

## Key Decisions
- The mockup supplies the drawings, seat coordinates and editor interactions. The data model, the 4:5 format and the plugin/app split come from the spec.

| id | source | description |
|---|---|---|
| `screen:scene-editor` | `mockups/sceny-grupy.html` (Układ miejsc, Obraz, Dopasowanie, Miejsca ręcznie) | Editor: seat count, rest, sliders, drag handles, background fit, preview with sample families |
| `component:scene-view` | `mockups/sceny-grupy.html` (stage) | Scene renderer: background, ghost seats, family slots, rest point, organizer |
| `component:scene-gallery` | `mockups/sceny-grupy.html` (scene cards by category) | Template tiles grouped by category, the base for the picker |
| `component:ai-prompt` | `mockups/sceny-grupy.html` (Prompt do AI) | Phase 2 prompt generator |
| `screen:admin-scenes-canvas` | external canvas (`external-links.md`) | Admin editor, avatar, picker, term view, search meeting tile |

## Phase 4 mockups (binding over the spec where they show new decisions)

| ID | Type | Source | Description |
|----|------|--------|-------------|
| screen:search-grid | screen | analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html | Search "Spotkania" grid of 4:5 tiles: term, event, group, organization; fallbacks (system avatar, brand initial) |
| component:term-tile | component | analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html | Term tile: scene avatar, gradient, date chip, +N pkt, label, title, time · place, "W Twoich grupach" |
| component:event-tile | component | analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html | Event tile: 4:3 banner + white strip inside 4:5 |
| component:group-tile | component | analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html | Group tile 4:5 with scene avatar, organizer, next term |
| component:organization-tile | component | analysis/design-context/mockups/wyszukiwarka-siatka-spotka-4-5.html | Organization tile 4:5: cover/gradient + logo or initials |
| component:scene-picker-group | component | analysis/design-context/mockups/picker-sceny-formularz-grupy.html | "Wygląd grupy" radiogroup: first option "Domyślna scena (…)"/"Bez sceny", categories, unpublished current marked "niedostępny" |
| component:scene-picker-term | component | analysis/design-context/mockups/picker-sceny-formularz-terminu.html | "Wygląd spotkania": "Jak w grupie (…)" first, tiles, "Ten termin ma inną scenę niż grupa" |
| screen:admin-settings-scenes | screen | analysis/design-context/mockups/admin-ustawienia-domy-lna-scena-i-awatar.html | /admin/settings: default scene select + default meeting avatar upload/delete |
| screen:term-page-no-scene | screen | analysis/design-context/mockups/strona-terminu-bez-sceny-i-ze-scen.html | Term page without scene (organizer hint "Dodaj scenę grupy") vs with SceneView |
| screen:admin-plugin-scenes-list | screen | analysis/design-context/mockups/admin-plugin-sceny-lista-menu-mobilne.html | Plugin "Sceny" list in admin shell (categories, 4:5 thumbs, Opublikowany/Szkic, Domyślna marker, Nowy szablon) + mobile drawer plugin items |
