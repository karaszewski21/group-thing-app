# Visual Coverage Matrix

## TL;DR
- `analysis/design-context/INDEX.md` lists 15 IDs. Task groups cover all 13 in-scope IDs.
- The remaining 2 IDs are out of scope by design: `component:ai-prompt` is phase 2, and `screen:admin-scenes-canvas` is inspiration only.

## Key Decisions
- **`component:scene-view` is covered three times.** Group 6 builds the app renderer, Group 7 uses it on the term page, and Group 12 builds the plugin's lightweight `Stage.tsx`. The plugin does not import `SceneView`.
- **`screen:admin-plugin-scenes-list` is split across two groups.**
  - Group 11 does the mobile drawer "Pluginy" part.
  - Group 12 does the plugin list page.

Source: `analysis/design-context/INDEX.md`

| Screen/Component ID | Covered By Task Group(s) | Status |
|---------------------|--------------------------|--------|
| screen:scene-editor | Group 12 (Scenes Plugin App) | ✅ |
| component:scene-view | Group 6 (Frontend Scene Foundations), Group 7 (Term Page and Group Card), Group 12 (Scenes Plugin App – `Stage.tsx`) | ✅ |
| component:scene-gallery | Group 8 (Scene Picker and Forms), Group 12 (Scenes Plugin App – list page) | ✅ |
| component:ai-prompt | — | ⛔ Out of scope (phase 2) |
| screen:admin-scenes-canvas | — | ⛔ Inspiration only (external canvas) |
| screen:search-grid | Group 9 (Search Tiles), Group 6 (`SceneAvatar` fallback states) | ✅ |
| component:term-tile | Group 9 (Search Tiles) | ✅ |
| component:event-tile | Group 9 (Search Tiles) | ✅ |
| component:group-tile | Group 9 (Search Tiles) | ✅ |
| component:organization-tile | Group 9 (Search Tiles). The locality and counts lines are dropped: a user-approved deviation (audit M1). | ✅ |
| component:scene-picker-group | Group 8 (Scene Picker and Forms) | ✅ |
| component:scene-picker-term | Group 8 (Scene Picker and Forms) | ✅ |
| screen:admin-settings-scenes | Group 10 (Admin Settings UI) | ✅ |
| screen:term-page-no-scene | Group 7 (Term Page and Group Card) | ✅ |
| screen:admin-plugin-scenes-list | Group 11 (Plugin Host – mobile drawer), Group 12 (Scenes Plugin App – list) | ✅ |

## Uncovered Items

All in-scope screens are covered. Two IDs are intentionally uncovered:
- **`component:ai-prompt`:** the AI prompt generator is phase 2 (spec, Out of Scope).
- **`screen:admin-scenes-canvas`:** an external canvas that the spec marks as inspiration only. It is not a binding mockup.
