# Design resources

## TL;DR
Same design language as phase 1 (`2026-11-30-group-scenes`). The app's look comes from Tailwind 4 tokens in `src/frontend/src/app/globals.css`: primary `#1b8168`, ink `#1e2e27`, line `#e2eadf`, paper white, cream `#f4f8f0`, accent `#a9c24f`, orange `#ff6a0d` for points, and the fonts Bricolage Grotesque (serif/display) and Figtree (sans). Public pages are built with Tailwind. The admin shell is Chakra UI 3. Mockups echo these tokens by name.

## Standards (binding)
- `.maister/docs/standards/frontend/css.md`, `components.md`, `accessibility.md`, `responsive.md`

## Design system
- tailwind: `src/frontend/src/app/globals.css` `@theme` (`--color-primary`, `--color-ink`, `--color-ink-soft`, `--color-line`, `--color-line-strong`, `--color-paper`, `--color-cream`, `--color-stage`, `--color-primary-soft`, `--color-accent`, `--color-orange`, `--font-serif`, `--font-sans`)
- component-lib: Chakra UI 3 (admin shell, `AdminTable`), local `components/shared/*` (`ModalSheet`, `ConfirmDeleteDialog`, `ItemCard`), `features/editor/LayoutTab.tsx` (radio tiles)
- icon-lib: lucide (admin Sidebar), `components/shared/appIcons.tsx`

## Skill hints
- `artifact-design` skill exists, but it is for published artifacts, not used here.

## Phase 2 additions
- Reused phase-1 mockup tokens and classes (`.card`, `.btn`, `.opt`, `.first`, `.ratio45`, `.info`) so the new screens match the approved phase-1 picker mockups.
- Plugin editor copy (`plugins/scenes/src/components/SceneEditor.tsx`, `AvatarSection.tsx`, `useSceneAutosave.ts`): „Zapisywanie…”, „Zapisano”, „Liczba osób”, „Reszta”, „Rozmiar awatarów”, „Miejsca ↔ reszta”, „Punkt reszty”, „Miejsce organizatora”.
- Shared components: `ModalSheet` (gets a `size` variant), `ConfirmDeleteDialog`, `UnsavedChangesDialog`.

## Phase 3 additions
- Same tokens and mockup classes as phases 1–2. Admin screens echo the Chakra admin shell (AdminTable, Settings page). Panel list modelled on features/places/PlacesView.tsx.
