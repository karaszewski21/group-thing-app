# Gap Analysis: Analityka zachowań użytkowników (E1 + E2 + E3)

## TL;DR
Nothing analytics-related exists today, so this is a new leaf module (`app/analytics`, migrations 0126/0127) wired into about 9 existing seams: login/register/search, the Organization stats reads, AdminNav, providers, the group screens and nginx. Of the 13 spec-vs-code conflicts, 2 are already settled by the user (C4, C8), 11 are mechanical corrections (C1–C3, C5–C7, C9–C13), and none needs a new decision. Three new findings do need the user: (1) one switch for everything vs a separate switch for collection (E2), because the spec wants E1 running before the privacy text is approved while the user wants all stages in one delivery; (2) „Wystawione” and the activation funnel undercount, because a listing row is deleted when the item is handed over; (3) the privacy text promises an objection mechanism that does not exist. Risk: medium. Effort: high.

## Key Decisions
- Characteristics: new capability plus changes to existing code, with data operations and heavy UI; no defect — there is no bug to reproduce, only new behaviour.
- C1–C13 are classified below. Only C4 and C8 were user decisions, and both are already answered in `clarifications.md`. The rest are applied as corrections to the spec during specification (Phase 5).
- Additional corrections from verification: `events.starts_at` is naive Warsaw wall-clock time (bucket by `starts_at::date`, as with `terms.occurs_on`). `holds_active_leadership` accepts a correlated column, so budget 5 for the group stats holds. The admin pages are Chakra, as the spec says.
- The data lifecycle is complete for the intended model (aggregates are created by the job and read by 3 views; raw events are created by the beacon and the server and read only by the job). There are no orphaned operations.

## Open Questions / Risks
- One flag vs collection before privacy approval: decision D1.
- `items_listed` / `first_listing` undercount: decision D2.
- The privacy text's objection promise has no mechanism: decision D3.
- The backfill seq-scans unindexed timestamp columns (`created_at`, `reserved_at`, `added_at`). It is acceptable on demo data, but keep `SET LOCAL statement_timeout='30s'` and `MAX_DAYS_PER_RUN=14`.
- Several patterns are new to the project: `BackgroundTasks`, an advisory lock, a retention (purge) job and a public unauthenticated POST. Each needs explicit tests for failure isolation and spam limits.
- The nginx 429/413 limits work only in production (dev `next dev` rewrites straight to the backend), so they are not covered by tests. Use the manual smoke test from the runbook.

## Summary
- **Risk Level**: Medium
- **Estimated Effort**: High (~25 new files, ~35 modified; 2 migrations; 4 pages + a global tracker; nginx; runbook)
- **Detected Characteristics**: modifies_existing_code, creates_new_entities, involves_data_operations, ui_heavy

## Task Characteristics
- Has reproducible defect: no
- Modifies existing code: yes (auth/users/search routers, pages account reads + schemas, authorization matrix, main.py lifespan, config, AdminNav, providers, client.ts/AuthContext, GroupDetailsPage/GroupsView/TermAttendeesPage, Organization stats views, reserved slugs ×3, nginx)
- Creates new entities: yes (3 tables, `app/analytics`, 3 endpoints, 4 pages, tracker)
- Involves data operations: yes (CREATE raw events / daily facts, READ dashboards, DELETE purge)
- UI heavy: yes

## Gaps Identified

### Missing Features
- `app/analytics` module, `analytics_daily`, `analytics_rollup_days`, `analytics_events`: absent; Alembic head is 0125.
- Rollup + purge job (`_run_analytics_rollup`): absent; the template is `_run_email_send` in `main.py`.
- `GET /api/admin/analytics`, `POST /api/analytics/events`, `GET /api/groups/{id}/stats`: absent; the highest matrix row is 94.
- Frontend `/admin/analytics`, `/privacy`, `/groups/[groupId]/stats`, `PageViewTracker`, SVG charts: absent. There is no chart library, no footer and no privacy page.
- `ANALYTICS_ENABLED` flag: absent from `app/config.py`.

### Incomplete Features
- Organization stats (`OrganizationOwnerStatsResponse`, `OrganizationStatsView`, `OrganizationStatsPanel`) have no traffic. The new optional `traffic` field raises the budgets from 6/5 to 7/6 (`tests/test_organization_stats.py:59–60`).
- `PublicLayout` has no footer. The user decided on a new minimal footer with „Prywatność”.

### Behavioral Changes Needed
- `/admin` currently redirects to `/admin/products` (`src/frontend/src/app/admin/page.tsx`). It should send ADMIN to `/admin/analytics` (see C11).
- Login, Google sign-in, register and search gain a post-response event write. Responses and pre-response statement counts stay unchanged.
- Every API call carries `X-Visit-Id` (`api/client.ts`, plus 3 raw fetches in `AuthContext.tsx`).

## Spec Conflicts C1–C13: classification

| # | Topic | Class | Resolution to apply in spec |
|---|---|---|---|
| C1 | `MODULES` in boundary test | Correction | Dedicated `_ANALYTICS_IMPORTERS` test pair (plans/email pattern). Importers are exactly `main.py` + `auth`/`users`/`search`/`pages` `infrastructure/analytics_acl.py`. Analytics may import `app.core`, `app.db`, `app.config` |
| C2 | xact advisory lock vs per-day commits | Correction | `pg_try_advisory_xact_lock` inside every day transaction (and the cohort and purge transactions), plus `max_instances=1` |
| C3 | Sidebar/MobileDrawer nav | Correction | `components/layout/AdminNav.tsx` + `adminSections.ts`; label „Analytics” first under ADMIN |
| C4 | Footer link | **Resolved by user** | New minimal footer in `PublicLayout` + line under `RegisterForm` |
| C5 | `items_listed` mode LEND | Correction | Modes are GIFT/SWAP/POINTS only |
| C6 | 404 copy for group stats | Correction | Subclass with `public_message` „Nie znaleziono grupy.” (pattern in `events/service.py`), since the spec's Polish copy is binding |
| C7 | 503 copy | Correction | Reuse `STATS_TIMED_OUT_MESSAGE` („Liczenie statystyk trwa zbyt długo. Spróbuj ponownie za chwilę.”) for consistency with the Organization stats; move the 5 s helper + constant to `app.core` or duplicate it, never import from `app.pages` |
| C8 | IP/UA in nginx log | **Resolved by user** | `access_log off` in `location = /api/analytics/events` |
| C9 | Reserved slug `privacy` | Correction | Backend `slugs.py`, frontend `reservedSlugs.ts` **and** `routing/subdomains.ts` `SUBDOMAIN_RESERVED_LABELS` |
| C10 | Matrix rows | Correction | 95 POST beacon PUBLIC, 96 GET admin ADMIN, 97 GET group stats READ placed **before row 26**; update the two catch-all offset tests |
| C11 | `/admin` redirect | Correction | One helper `adminHomePath(permissions)`: ADMIN → `/admin/analytics`, PLUGIN_MANAGEMENT-only → `/admin/products`. Use it in `app/admin/page.tsx` (a client redirect, because the permissions live in the session), `auth/homePath.ts`, `PublicLayout.tsx:60` and `OAuth2AuthorizePage.tsx:84` |
| C12 | Session factory in tests | Correction | Reference `app.db.async_session_factory` as a module attribute; tests monkeypatch it |
| C13 | „Always 204” vs nginx 413/429 | Correction (docs) | 204 is the backend contract; nginx may answer 413/429 first; the beacon ignores every response |

### Additional corrections found in this analysis (no decision needed)
- **K1** `events.starts_at`/`ends_at` are naive Warsaw wall-clock times (`app/events/models.py:5`). Bucket by `starts_at::date` without UTC conversion, like `terms.occurs_on`.
- **K2** Ingest write: the spec says „jeden INSERT w transakcji żądania”. Keep it inside the request but in the module's own session (or `get_db` with a try/rollback), so a DB error is caught and still answers 204. Pin this with a test.
- **K3** `returning_attendees` (spec 4.5) is missing from the metric catalog 1.3. Add it to `domain/metrics.py` (group scope).
- **K4** File names are inconsistent inside the spec (`GroupStatsView` vs `GroupStatsPage`, tracker under `features/analytics/` vs `routing/`). Follow the spec section 3.1/6.2 names: `features/analytics/*`, `features/groups/GroupStatsView.tsx`.
- **K5** `/groups` is already in `PROTECTED_PREFIXES` (`routing/paths.ts:184`), so nothing needs adding there.
- **K6** `item_listing_preferences.mode` changes in place (`term_item_listings.py:303`), so `items_listed × mode` reflects the mode at rollup time. This is acceptable because a day is computed right after it ends.
- **K7** `conftest.py` pins `ANALYTICS_ENABLED=false`. Analytics tests switch it on with monkeypatch, and the per-visit limiter joins the autouse limiter reset.
- **K8** Statement budget 5 for group stats: fold the caller's party lookup into the group statement (`holds_active_leadership` accepts a correlated column).
- **K9** Docs: `architecture.md` (module + runbook), `INDEX.md`, `tech-stack.md`, `standards/frontend/data-fetching.md` (`sendPageView` exception), `standards/backend/models.md` (plain `Base` exception), `CHANGELOG.md`, `.env.example`, both compose files, `deploy/env.prod.example`.

## User Journey Impact Assessment

| Dimension | Current | After | Assessment |
|-----------|---------|-------|------------|
| Reachability: admin dashboard | none | `/admin` → `/admin/analytics`, first nav item | ✅ |
| Reachability: group stats | none | „📊 Statystyki” on group management (GroupDetailsPage organizer actions, GroupsView action sheet) + term attendees list (`#term-{id}`) | ✅ |
| Reachability: Organization traffic | none | new section on existing `/organization/stats`, and for ADMIN on the Organization page | ✅ |
| Reachability: privacy | none | footer „Prywatność” + register form line | ✅ |
| Discoverability | – | admin 9/10; group stats 7/10; Organization traffic 7/10; privacy 6/10 | + |
| Flow Integration | – | additive; the existing flows only gain links and a hidden-until-data section | ✅ neutral/positive |

Personas: ADMIN (dashboard; PLUGIN_MANAGEMENT-only staff keep `/admin/products`), active group leader with or without an Organization (group stats; 403 for members and outsiders), Organization owner (traffic section), every visitor (tracker invisible; privacy page).

## Data Lifecycle Analysis

### Entity: analytics_events (raw, 60 days)
| Operation | Backend | UI | Access | Status |
|---|---|---|---|---|
| CREATE | beacon POST (row 95) + `record_event` in auth/users/search | `PageViewTracker` in providers | every page outside `/admin*`, `/plugins*` | ✅ (to build) |
| READ | rollup only (by design) | none (by design) | – | ✅ intended |
| UPDATE | none (by design) | – | – | n/a |
| DELETE | purge > 60 days in the job | – | – | ✅ (to build) |

### Entity: analytics_daily (aggregates, forever)
| Operation | Backend | UI | Access | Status |
|---|---|---|---|---|
| CREATE | rollup delete + insert per day | – | job | ✅ (to build) |
| READ | admin overview, group stats, Organization traffic | AnalyticsPage, GroupStatsView, Organization stats views | AdminNav, group links, `/organization/stats` | ✅ (to build) |
| UPDATE/DELETE | only through re-rollup / downgrade | – | – | n/a |

**Completeness**: 100% of the intended lifecycle (every operation that should exist has backend, UI and access paths planned).
**Orphaned Operations**: none.
**Missing touchpoints / data quality**: the `items_listed` and `first_listing` source rows are deleted on hand-over (D2). The privacy-objection path is promised but not modelled (D3).

## Issues Requiring Decisions

### Critical
None. Nothing blocks the specification. Each item below has a safe default.

### Important

1. **D1 — Jeden włącznik czy osobny dla zbierania odwiedzin?**
   The spec wanted E1 (counted only from existing data) to run before the privacy text is approved, and E2 (recording visits) only after. With one `ANALYTICS_ENABLED` flag and all stages in one delivery, switching it on starts both at once.
   - Options: [A] one flag, switched on only once `/privacy` is filled in (recommended; demo data, minimal code). [B] Two flags: `ANALYTICS_ENABLED` (job + panels) and `ANALYTICS_TRACKING_ENABLED` (beacon + server events).
   - Default: A
   - Rationale: no real users and no data yet, so running E1 alone brings nothing; one flag means less code and fewer test combinations.

2. **D2 — „Wystawione” i krok lejka „pierwsze wystawienie” będą zaniżone.**
   The listing row (`item_listing_preferences`) is deleted when an item is handed over (`term_item_listings.py:1614`). Back history and the 6-week cohort recount then lose those listings, and the funnel can show fewer „wystawione” than „przekazane”.
   - Options: [A] the funnel step `first_listing` also counts someone who gave an item away through a reservation, and the „Wystawione” tile gets a short note that past days are approximate (recommended). [B] Accept the undercount and only describe it. [C] Add a listing history table (scope expansion, a migration on domain code).
   - Default: A
   - Rationale: one extra condition in SQL fixes the visible contradiction in the funnel. A history table is out of proportion for a demo.

3. **D3 — Polityka prywatności obiecuje sprzeciw, którego system nie obsłuży.**
   The spec text says „zalogowane konto zostanie wtedy pominięte w zbieraniu”, but v1 has no mechanism (a list of people to skip is out of scope).
   - Options: [A] honest wording in v1: „Sprzeciw zgłoś mailem — usuniemy zapisy powiązane z Twoim kontem”, plus a ready SQL command in the runbook (recommended). [B] Add the „Nie licz mnie w statystykach” switch in `/settings` (a column, a migration, UI, a filter in the beacon and in `record_event`; scope expansion).
   - Default: A
   - Rationale: the page has to tell the truth. The final legal wording is the owner's call, and the switch can come once real users exist.

## Recommendations
- Before planning, update the spec with C1–C3, C5–C7, C9–C13 and K1–K9. Build E1 → E2 → E3 in order inside one plan, with guard tests updated in the same task group as the change that breaks them (matrix offsets, boundaries, clock guard, Organization budgets, reserved slugs ×3, route manifest, SSR safety).
- Rollup SQL: Warsaw day bounds through a helper in `app/core/clock.py`, a swap counted once, user→party through `user_profiles.account_user_id`, a constant statement count pinned by `count_queries`, DST tests.
- Hot paths: zero statements before the response; failure-isolation tests with a monkeypatched session factory raising.
- Runbook: `privacy` slug-collision query, `pg_dump`, a rebuilt frontend/nginx image, no image-only rollback past 0126, downgrade from the new image.

## Risk Assessment
- **Complexity Risk**: Medium-High. ~40 rollup statements, two funnels, DST bounds, swap de-duplication.
- **Integration Risk**: Medium. Login, register and search are touched, but only after the response. The global provider is touched, but only in an effect. There are many guard tests to update.
- **Regression Risk**: Low-Medium. Existing responses and budgets stay unchanged, except the Organization stats (+1, intended). The `/admin` home path changes for ADMIN.
