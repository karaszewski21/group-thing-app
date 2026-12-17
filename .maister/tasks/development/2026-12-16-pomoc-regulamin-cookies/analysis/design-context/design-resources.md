# Design Resources

## TL;DR
Mockups bind to the gooo Tailwind v4 theme (`src/frontend/src/app/globals.css` `@theme` colors: primary #1b8168, ink #1e2e27, ink-soft #5c7069, line #e2eadf, paper #fff, cream #f4f8f0, lime-soft #eaf2ce; fonts Bricolage Grotesque (serif headings) / Figtree (sans)), to existing components (ListCard, ModalSheet, BottomNav, VerifyEmailBanner pill buttons, PrivacyView CARD sections, PlaceCard) and to the frontend standards (components, accessibility, css, responsive).

## Standards (tier 1, binding)
- .maister/docs/standards/frontend/components.md
- .maister/docs/standards/frontend/accessibility.md (ModalSheet focus trap, aria-disabled, ConfirmDeleteDialog, sr-only spacing)
- .maister/docs/standards/frontend/css.md
- .maister/docs/standards/frontend/responsive.md

## Design system (tier 2)
- css-var/tailwind: src/frontend/src/app/globals.css (`@theme static` tokens)
- theme: src/frontend/src/theme/system.ts (Chakra, font names)
- component-lib: components/shared/appComponents.tsx (ListCard), components/shared/ModalSheet.tsx, components/shared/uiStyles.ts (BTN_PRIMARY, BTN_GHOST, BTN_LG), components/layout/BottomNav.tsx, features/email/VerifyEmailBanner.tsx, features/privacy/PrivacyView.tsx (CARD/HEADING/TEXT/LIST), components/shared/PlaceCard.tsx + PlaceMapEmbed.tsx
- icon-lib: components/shared/appIcons.tsx (local SVG icons) + lucide-react

## Skill hints (tier 3)
- None beyond mockup-studio itself.
