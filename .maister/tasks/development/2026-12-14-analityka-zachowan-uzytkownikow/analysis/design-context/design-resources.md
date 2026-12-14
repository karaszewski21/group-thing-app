# Design Resources

## TL;DR
Mockups bind to the frontend standards (css, components, accessibility, responsive), the Tailwind 4 theme tokens in `src/frontend/src/app/globals.css` (`--color-primary #1b8168`, `--color-ink`, `--color-ink-soft`, `--color-line`, `--color-paper`, `--color-stage`, `--color-primary-soft`, `--color-danger`, `--color-orange`…), Chakra v3 for the admin shell, and lucide-react icons. Public/panel pages use rounded-[22px] cards on `bg-paper` with `border-line` and serif extrabold headings (`OrganizationStatsView.tsx`).

## Standards (tier 1)
- .maister/docs/standards/frontend/css.md
- .maister/docs/standards/frontend/components.md
- .maister/docs/standards/frontend/accessibility.md
- .maister/docs/standards/frontend/responsive.md

## Design system (tier 2)
- tailwind / css-var: src/frontend/src/app/globals.css (`@theme` color tokens listed above)
- component-lib: @chakra-ui/react v3 (admin shell, `features/admin/*Page.tsx`)
- icon-lib: lucide-react (`BarChart3` for Analytics nav)
- reference components: `features/account/OrganizationStatsView.tsx` (stat tiles), `components/layout/Sidebar.tsx` (admin nav)

## Skill hints (tier 3)
- none consulted (no project design skill/MCP; generation from codebase patterns)
