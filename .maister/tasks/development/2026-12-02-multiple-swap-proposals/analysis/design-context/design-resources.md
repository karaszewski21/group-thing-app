# Design Resources

## TL;DR
The mockups follow the existing Tailwind 4 theme tokens in `src/frontend/src/app/globals.css`, the shared pill component `ItemTileBadges`, the confirmation dialog `ConfirmDeleteDialog` and the bottom sheet `ModalSheet`. Frontend standards (components, accessibility, responsive, CSS) are binding.

## Standards (tier 1)
- `.maister/docs/standards/frontend/components.md`: view state resolved in `resolve…View()`, routing through the facade.
- `.maister/docs/standards/frontend/accessibility.md`: `ConfirmDeleteDialog` with Polish labels, `aria-disabled` hints.
- `.maister/docs/standards/frontend/responsive.md`: mobile-first.
- `.maister/docs/standards/frontend/css.md`: Tailwind, design tokens.

## Design system (tier 2)
- tailwind / css-var `src/frontend/src/app/globals.css`, theme colors:
  - `--color-primary #1b8168`
  - `--color-primary-soft #dcf5ec`
  - `--color-ink #1e2e27`
  - `--color-ink-soft #5c7069`
  - `--color-line #e2eadf`
  - `--color-paper #fff`
  - `--color-stage #edf1ea`
  - `--color-teal #6fb6b8`
  - `--color-teal-soft #d9ecec`
  - `--color-orange #ff6a0d`
  - `--color-danger #b23b3b`
  - `--color-danger-soft #f6e4e2`
  - `--color-lime-soft #eaf2ce`
- component-lib, local `components/shared/`:
  - `ItemTileBadges`: pills, sizes `sm` and `md`; the reserved pill is teal.
  - `ItemCard`
  - `ConfirmDeleteDialog`
  - `ModalSheet`
  - `features/product/PartyReservationActions`
  - `features/product/blocks/ItemPickupActions`
  - `features/items/MyItemsView`: photo tiles

## Skill hints (tier 3)
- skill `maister:mockup-studio` (this skill)
- `mcp__next-devtools__*`: not used
