# Visual Coverage Matrix

## TL;DR
All 9 IDs in `analysis/design-context/INDEX.md` (7 screens, 2 components) are covered by at least one task group. Groups 7, 8 and 9 are the UI groups; backend groups and Group 6 have no visual surface.

Source: `analysis/design-context/INDEX.md`

| Screen/Component ID | Covered By Task Group(s) | Status |
|---------------------|--------------------------|--------|
| screen:owner-proposal-list | Group 8 (Item page) | ✅ |
| screen:reject-confirm | Group 8 (Item page) | ✅ |
| screen:proposer-withdraw | Group 8 (Item page) | ✅ |
| screen:withdraw-confirm | Group 8 (Item page), Group 9 ("Moje rezerwacje" Wycofaj) | ✅ |
| screen:other-viewer-available | Group 8 (Item page) | ✅ |
| screen:my-items-tile | Group 9 ("Moje rzeczy" tile) | ✅ |
| screen:list-badges | Group 7 (Tile pills and list cards) | ✅ |
| component:proposals-count-pill | Group 7 (`ItemTileBadges`), Group 8 (reused in `ItemHeader`) | ✅ |
| component:proposed-by-me-pill | Group 7 (`ItemTileBadges`), Group 8 (reused in `ItemHeader`) | ✅ |

## Uncovered Items

All screens covered.
