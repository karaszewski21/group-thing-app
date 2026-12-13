# Design Resources

## TL;DR
The design is Tailwind 4 with the theme tokens in `src/frontend/src/app/globals.css` (primary `#1b8168`, cream/stage backgrounds, ink text, `danger`). The fonts are Figtree (sans) and Bricolage Grotesque (headings). Panel views are Tailwind; admin pages are Chakra (AdminTable, ConfirmDialog). Mockups reuse ThreadPage, ConfirmDeleteDialog, ModalSheet, PartyReservationActions and UserScenesPage.

## Standards (binding)
- .maister/docs/standards/frontend/components.md, accessibility.md, css.md, responsive.md, data-fetching.md; global/validation.md (numeric input as text + inputMode)

## Design system
- tailwind tokens: src/frontend/src/app/globals.css (`--color-primary`, `--color-primary-soft`, `--color-cream`, `--color-stage`, `--color-line`, `--color-ink`, `--color-ink-soft`, `--color-danger`, `--color-danger-soft`, `--color-accent-soft`, `--font-sans`, `--font-serif`)
- component-lib: Chakra UI 3 (admin only), local `components/shared` (Avatar, ModalSheet, ConfirmDeleteDialog)
