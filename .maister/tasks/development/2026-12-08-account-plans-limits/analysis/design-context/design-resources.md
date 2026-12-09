# Design Resources

## TL;DR
Mockups bind to the Tailwind 4 `@theme` tokens in `src/frontend/src/app/globals.css`. Key tokens: primary `#1b8168`, primary-soft, accent/lime, cream `#f4f8f0` (the app's own page background), line, ink/ink-soft, danger. Fonts are Bricolage Grotesque for headings and Figtree for body. Rounded-2xl cards on paper. Polish copy, mobile-first.

## Standards (binding)
- .maister/docs/standards/frontend/components.md
- .maister/docs/standards/frontend/accessibility.md
- .maister/docs/standards/frontend/css.md
- .maister/docs/standards/frontend/responsive.md
- .maister/docs/standards/global/validation.md (integer inputs as text + inputMode numeric, inline Polish role=alert)

## Design system
- tailwind/theme: src/frontend/src/app/globals.css `@theme static` (colors above, `--font-serif`, `--font-sans`)
- components: AccountView SECTION_LABEL sections, ConfirmDeleteDialog, admin SettingsPage (Chakra-era admin), StatsBlock tiles (features/organization-public/blocks)
