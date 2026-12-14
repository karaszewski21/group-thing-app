# Requirements

## TL;DR
Implement all three analytics stages (E1 + E2 + E3) from the binding `analysis/product-design/feature-spec.md`, with the corrections in `analysis/gap-analysis.md` (C1–C13, K1–K9) and the decisions in `analysis/clarifications.md` and `analysis/scope-clarifications.md`. One `ANALYTICS_ENABLED` switch. `/privacy` uses placeholders for the data administrator. The 5 product-design mockups are binding. No new dependencies; charts are hand-rolled SVG.

## Key Decisions
- Scope E1 + E2 + E3 in one task, migrations 0126 (E1) and 0127 (E2).
- One switch `ANALYTICS_ENABLED` (D1); the owner fills in `/privacy` before switching it on.
- `/privacy` with placeholders `[NAZWA ADMINISTRATORA]`, `[E-MAIL]` (and an address placeholder if the text needs it). Honest objection wording: „Sprzeciw zgłoś mailem — usuniemy zapisy powiązane z Twoim kontem”, plus a removal SQL in the runbook (D3).
- nginx `access_log off` on `location = /api/analytics/events`.
- A new small footer in `PublicLayout` with „Prywatność”, plus the line under `RegisterForm`.
- The „pierwsze wystawienie” funnel step also counts givers through a reservation; the „Wystawione” tile notes that history is approximate (D2).
- Reuse `OrganizationStatsView` tiles, `AdminPageHeader`/`AdminFilterChips`, and the `/about/points` page pattern. Hand-rolled SVG sparklines and funnel; no chart library.

## Initial description
User-behaviour analytics for gooo.pl as designed in product-design task `2026-12-13-analityka-zachowan-uzytkownikow` (brief: `analysis/design-context/brief.md`).

## Q&A
### Phase 1
- Scope? → all 3 stages.
- `/privacy` admin data? → spec text + placeholders.
- nginx log of IP/UA for the beacon? → `access_log off` for the beacon.
- Privacy link placement? → new small footer (+ RegisterForm line).

### Phase 2
- D1 switch → one switch. The user asked why `/privacy` matters; once it was explained that the page must exist before visit collection starts, and that they can fill it in themselves, one switch suffices.
- D2 → count givers + note.
- D3 → honest text + manual removal.

### Phase 5
- User journey: admin `/admin` → `/admin/analytics` (first nav entry „Analityka”; non-ADMIN staff keep landing on products, correction C11). Organizer: „📊 Statystyki” on the group details screen, in the „⋯” sheet in „Moje grupy”, and from the term attendee list → `/groups/{id}/stats`. Organization: „Twoja strona (90 dni)” on `/organization/stats`, also shown to ADMIN on the public Organization page. → Confirmed.
- Reuse: OrganizationStatsView tiles, AdminPageHeader, AdminFilterChips, `/about/points` pattern, own SVG. → Confirmed.
- Visual assets: the 5 mockups are sufficient and binding. → Confirmed.
- Admin data for `/privacy`: still placeholders.

## Similar features / reuse
- Backend: the `_run_email_send` job wrapper (`app/main.py`), `account_reads._stats_time_limit` (statement timeout → 503), `app/plans/router.py` (admin router), `messaging/application/send_limiter.py` (limiter), `media/service.py::sweep_superseded_media` (purge), migration template `0124_chat_safety_tables.py`, `groups/application/organizer_stats.py`, `groups/infrastructure/membership.py`.
- Frontend: `features/admin/AdminGroupsPage.tsx`, `hooks/useAdminChatBans.ts`, `api/adminChat.ts`, `features/account/OrganizationStatsView.tsx`, `features/organization-public/OrganizationStatsPanel.tsx`, `features/points/AboutPointsView.tsx`, `routing/NavigationTracker.tsx`, `api/auth.ts::getGoogleNonce` (the imperative-call exception).

## Visual assets
`analysis/design-context/INDEX.md` lists 5 binding mockups (`screen:admin-analytics-backfill`, `screen:admin-analytics-full`, `screen:group-stats-phone`, `component:group-stats-link`, `component:organization-page-traffic`).

## Functional requirements summary
See `feature-spec.md` §§ 2–6 and the 23 acceptance criteria in § 8.1, as corrected by `gap-analysis.md`.

## Scope boundaries
- In: E1, E2 and E3 as specified; the docs/runbook updates (architecture.md, INDEX.md, standards exceptions, CHANGELOG).
- Out: an in-app opt-out, a listing-history table, any external analytics stack, cookies or a consent banner, per-person views.

## Technical considerations
Module boundary test pair `_ANALYTICS_IMPORTERS`; authorization matrix rows 95–97 (97 before row 26); advisory lock per day-transaction; the session factory looked up as a module attribute (tests patch it); `BackgroundTasks` hooks in routers only; statement budgets admin 4, group 5, Organization 7/6; privacy in 3 reserved-slug lists; baselines mypy 15, ruff 28, eslint 39, tsc 0. Never print secrets.
