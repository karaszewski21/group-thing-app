# Design Resources

## TL;DR
Mockups bind to the app's Tailwind 4 theme in `src/frontend/src/app/globals.css`: paper `#ffffff`, ink `#1e2e27`, ink-soft `#5c7069`, line `#e2eadf`, primary `#1b8168`, primary-soft `#dcf5ec`, primary-fg `#117b63`. Headings use Bricolage Grotesque (`font-serif`), body text uses Figtree. Owner sub-pages reuse `OwnerPageHeader`, the `OrganizationGroupsList` card and the `GroupTermsPage` blocks.

## Standards (tier 1)
- .maister/docs/standards/frontend/css.md
- .maister/docs/standards/frontend/components.md
- .maister/docs/standards/frontend/accessibility.md
- .maister/docs/standards/frontend/responsive.md

## Design system (tier 2)
- tailwind / css-var: src/frontend/src/app/globals.css (`@theme static`, themable organizer roles via `OrganizerThemeScope`)
- component: components/shared/OwnerPageHeader.tsx (`OwnerBanner`, `OwnerPageHeaderSkeleton`, `OwnerPageTitleSkeleton`)
- component: features/organization-groups/blocks/OrganizationGroupsList.tsx (`GroupListCard`)
- component: features/scenes/SceneAvatar.tsx (4:5 scene tile)

## Skill hints (tier 3)
- maister:mockup-studio (this run); no Figma or design MCP is connected.
