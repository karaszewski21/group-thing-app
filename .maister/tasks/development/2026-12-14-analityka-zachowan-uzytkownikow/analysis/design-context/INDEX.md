# Design Context Index

## TL;DR
Five binding HTML mockups and the product brief from product-design task `2026-12-13-analityka-zachowan-uzytkownikow`. The binding implementation spec is `analysis/product-design/feature-spec.md`. Screens cover the admin analytics page (E1 backfill state, E2 full view) and organizer stats (E3: group stats on phone, link placement, Organization „Twoja strona” section).

## Source
- Brief: `brief.md` (copied from `outputs/product-brief.md`)
- Binding feature spec: `../product-design/feature-spec.md`
- Design resources: `design-resources.md`

## Screens and components

| ID | Source mockup | Stage | Description |
|----|---------------|-------|-------------|
| `screen:admin-analytics-backfill` | `mockups/admin-analityka-etap-1-liczenie-historii.html` | E1 | `/admin/analytics` while the history backfill runs: progress notice, 8 KPI tiles with deltas and sparklines, weekly activation cohort funnel, market section |
| `screen:admin-analytics-full` | `mockups/admin-analityka-pe-ny-widok-etap-2.html` | E2 | Full `/admin/analytics`: KPI tiles, traffic, sources, search phrases (incl. zero-result), visit funnel, DAU/WAU/MAU |
| `screen:group-stats-phone` | `mockups/organizator-statystyki-grupy-telefon.html` | E3 | `/groups/[id]/stats` on a phone: last meeting, 90-day sums, sources („<3 → inne”), last 10 meetings |
| `component:group-stats-link` | `mockups/organizator-gdzie-jest-link-statystyki.html` | E3 | Placement of the „📊 Statystyki” link on the organizer's group screens |
| `component:organization-page-traffic` | `mockups/organizacja-nowa-sekcja-twoja-strona.html` | E3 | „Twoja strona (90 dni)” section on `/organization/stats` (also for ADMIN on the Organization page) |
