# Visual Coverage Matrix

## TL;DR
All 7 screen and component IDs in `analysis/design-context/INDEX.md` have at least one task group covering them.
- `screen:scene-editor-page` is split: the host page is Group 12 and the plugin editor content is Group 15.
- `component:scene-blocked-tag` is reused by Groups 11, 12 and 13.
- One mockup element is intentionally not built: the picker's „Odrzucić zmiany?” dialog (owner decision 2026-12-01, AC21.2).

## Key Decisions
- **The picker dialog deviation is documented, not silently omitted.** The link navigates directly, and the drafts in `AppDataContext` persist (AC21.2a, Group 13).
- **`component:scene-usage-tag` text comes from one shared module.** `features/scenes/sceneUsage.ts` is built in Group 10, rendered in Group 11 and reused in the Group 12 delete confirm.

Source: `analysis/design-context/INDEX.md`

| Screen/Component ID | Covered By Task Group(s) | Status |
|---------------------|--------------------------|--------|
| screen:scenes-library | Group 11 (Scene Library Page `/scenes`) | ✅ |
| screen:scene-editor-page | Group 12 (Editor Host Page: top bar, iframe, delete confirm), Group 15 (Plugin Own-Scene Mode: Dane sceny/Układ/Tło/Awatar sceny, phone tabs) | ✅ |
| screen:scene-picker-sections | Group 13 (Scene Picker with „Moje sceny” and „Systemowe”) | ✅ (dialog deviation below) |
| screen:admin-user-scenes | Group 14 (Admin User-Scenes Page) | ✅ |
| screen:admin-settings-scene-limit | Group 14 (Settings Limit Field) | ✅ |
| component:scene-usage-tag | Group 10 (`sceneUsage.ts` strings), Group 11 (tile tag) | ✅ |
| component:scene-blocked-tag | Group 11 (greyed tile), Group 12 (blocked card), Group 13 (blocked current value in picker) | ✅ |

## Uncovered Items

All screens are covered.

Intentional deviation inside a covered screen: in `screen:scene-picker-sections`, the mockup's „Odrzucić zmiany?” unsaved-changes dialog is not built. The owner decided this on 2026-12-01, and it is recorded in spec AC21.2 and the Visual Design section. Visual-fidelity verification should treat its absence as expected.
