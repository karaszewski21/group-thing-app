# Codebase Analysis Report

**Date**: 2026-12-14
**Task**: User-behaviour analytics for gooo.pl (stages E1/E2/E3)
**Description**: Implement the analytics feature whose binding spec is `analysis/product-design/feature-spec.md`: in-app `app/analytics` module, `analytics_daily` / `analytics_rollup_days` / `analytics_events` tables, 15-min catch-up rollup + purge lifespan job, ADMIN `GET /api/admin/analytics` + `/admin/analytics` page, `/privacy` page, PUBLIC beacon `POST /api/analytics/events` + `PageViewTracker`, server events login/signup/search, per-group organizer stats `GET /api/groups/{id}/stats` + `/groups/[id]/stats`, Organization „Twoja strona (90 dni)” traffic section.
**Analyzer**: codebase-analyzer skill (3 Explore agents: File Discovery + Code Analysis (backend), Pattern Mining (frontend), Context Discovery (integration/tests/infra))
**Baseline**: HEAD `35aa8ae1`; verifies and corrects `analysis/product-design/codebase-analysis.md`

---

## TL;DR

- Greenfield module: `app/analytics` does not exist; Alembic head is `0125`, so E1 = `0126` (daily + rollup-days), E2 = `0127` (events). Nothing new on existing tables.
- Every building block has a template (email-send job, plans admin router, account_reads stats timeout, `send_limiter`, `NavigationTracker`, `OrganizationStatsView`, about/points page), but three patterns are new to the codebase: `BackgroundTasks`, a Postgres advisory lock, and hand-rolled SVG charts.
- The spec has **11 conflicts with current HEAD** (module-boundary test, xact advisory lock vs per-day commits, admin nav files, footer that does not exist, LEND mode, 404/503 copy, IP/UA privacy claim vs nginx log, subdomain reserved labels, matrix test offsets, `/admin` redirect for non-ADMIN staff, session factory in tests). See "Spec Conflicts and Corrections".
- Overall: Complex (≈40+ files across backend, frontend, nginx, docs), risk Medium.

## Key Decisions

- Analytics gets its **own boundary-test pair** (`_ANALYTICS_IMPORTERS`, email/plans pattern), not an entry in `MODULES` — `MODULES` requires `importers == ["main.py"]` and forbids `app.config`.
- Rollup advisory lock is **per day-transaction** (`pg_try_advisory_xact_lock` inside each day's transaction) or **session-level with unlock in `finally`** — not a single xact lock for the run, because the rollup commits per day.
- Server events (login, Google, register, search) are hooked **in the routers**, never in `bootstrap_person_account` (its retry loop would double-count).
- `record_event` and the rollup look up `app.db.async_session_factory` **as a module attribute** so tests can monkeypatch it (otherwise tests write to the dev DB).
- Admin nav goes into `src/frontend/src/components/layout/AdminNav.tsx` (+ `adminSections.ts`), not `Sidebar.tsx`/`MobileDrawer.tsx`.
- The 5 s stats timeout helper is duplicated in `app/analytics` (or moved to `app.core`), never imported from `app.pages`.
- Beacon is a raw `fetch(..., { keepalive: true })` in `api/analytics.ts`, never `api.post` (its 401 handler clears the session and redirects).

## Open Questions / Risks

- **Privacy text vs nginx**: `token_safe` logs `$remote_addr` and `$http_user_agent` for every request incl. the beacon. Either the `/privacy` copy is softened ("nie zapisujemy w bazie analityki") or the beacon location gets `access_log off` / its own format.
- **Footer**: no site footer exists; the „Prywatność” link needs a new minimal footer in `PublicLayout.tsx` or another placement (account menu, register form only).
- **`items_listed` drift**: `item_listing_preferences` rows are deleted when a mode is cleared or GIFT/SWAP is fulfilled, so recomputing a past day from `created_at` undercounts. `ROLLUP_VERSION` bumps must not recompute domain metrics past what raw data supports, or the metric must be marked approximate.
- **Backfill cost**: no indexes on `created_at`/`reserved_at`/`added_at` → each per-day `INSERT … SELECT` is a seq scan; full-history backfill at 14 days/run × ~25–40 statements. Consider multi-day `GROUP BY day` statements, keep the 30 s `SET LOCAL` guard.
- **`/admin` redirect**: `/admin/products` is visible to PLUGIN_MANAGEMENT; redirecting `/admin` to ADMIN-only `/admin/analytics` would 403 non-ADMIN staff → redirect conditionally on permissions.
- **Matrix test offsets**: two tests pin the catch-all at a fixed offset from rows 69/81; inserting rows 95–97 before the catch-all breaks them and they must be updated.
- **Statement budget for group stats (5)** only holds if the caller's party lookup is folded into the group statement (scalar subquery by username); otherwise pin 6.
- **Anonymous search cache headers** (`public, s-maxage=60`): a future CDN would hide repeat searches from the server event; acceptable today (no CDN).
- **Rate limit only in production**: dev `next dev` rewrites `/api` straight to the backend; the nginx 429/413 are not exercised in dev or tests.
- **Spec metric LEND**: `item_listing_preferences.mode` is GIFT/SWAP/POINTS only — LEND dimension must be dropped from the spec.

---

## Summary

The analytics feature is a new leaf module that plugs into existing, well-patterned seams: Alembic (new-table template 0124), the lifespan APScheduler (email-send job template), the authorization matrix (rows 95–97), module-boundary/clock guard tests, the account_reads stats-timeout pattern, and the frontend admin shell/stats tiles/static page/navigation-tracker patterns. The prior product-design analysis is largely correct but several spec assumptions (nav files, footer, boundary-test mechanics, advisory-lock scope, copy strings, LEND, subdomain labels) are wrong against HEAD and must be resolved before planning.

---

## Spec Conflicts and Corrections

Each must be resolved in gap analysis / spec before implementation planning.

| # | Spec says (feature-spec.md) | Reality at HEAD 35aa8ae1 | Proposed resolution |
|---|---|---|---|
| C1 | l.120, l.691: add `analytics` to `MODULES` in `tests/test_module_boundaries.py`, producers via `_POINTS_IMPORTERS` pattern | `MODULES=("pages","search","wants")` (l.32) asserts `importers == ["main.py"]` and forbids `app.config`; analytics is imported by auth/users/search/pages ACLs and needs `app.config` | Dedicated `_ANALYTICS_IMPORTERS` test pair (pattern `_PLANS_IMPORTERS` ~330–372, email 154–184). Allowed importers exactly: `main.py`, `auth/infrastructure/analytics_acl.py`, `users/infrastructure/analytics_acl.py` (new directory), `search/infrastructure/analytics_acl.py`, `pages/infrastructure/analytics_acl.py`. Analytics itself may import `app.core`, `app.db`, `app.config`, `app.analytics` outside `infrastructure/` |
| C2 | l.292: `pg_try_advisory_xact_lock` once, then each day in its own transaction | An xact lock is released at the first per-day commit; no advisory locks exist anywhere in `app/` yet | Take the xact lock inside every day-transaction, or `pg_try_advisory_lock` (session) with `pg_advisory_unlock` in `finally` on a dedicated connection. Keep `max_instances=1` too |
| C3 | l.450: nav in `Sidebar.tsx` and `MobileDrawer.tsx`, icon `BarChart3` | Admin nav single source is `src/frontend/src/components/layout/AdminNav.tsx` (items 86–111, isAdmin gating, sections Katalog/Moderacja/Społeczność/Konfiguracja) + phone titles `adminSections.ts::adminSectionTitle` | Edit `AdminNav.tsx` + `adminSections.ts` only |
| C4 | l.559, l.652: „Prywatność” link in the public layout footer | `PublicLayout.tsx` (38–88) has header/main/BottomNav only; `SignUpFooter.tsx` is a term CTA, not a site footer | Decide: new minimal footer, or link from account menu + register form (`features/auth/RegisterForm.tsx` ~l.79) |
| C5 | l.63: `items_listed × mode` incl. LEND | `item_listing_preferences.mode` ∈ GIFT/SWAP/POINTS (LEND only as legacy `reservation_type`) | Drop LEND from the dimension |
| C6 | l.476: 404 „Nie znaleziono grupy.” | `EntityNotFoundException("Group", id)` renders English „Group with id … not found” | Raise an exception with `public_message` (pattern `events/service.py:74–78`) or accept the existing English 404; decide explicitly |
| C7 | l.389: 503 „Statystyki chwilowo niedostępne, spróbuj za chwilę.” | Existing constant `STATS_TIMED_OUT_MESSAGE` = „Liczenie statystyk trwa zbyt długo. Spróbuj ponownie za chwilę.” (`app/pages/application/account_reads.py`) | Reuse the existing text for consistency (recommended) or justify a new one |
| C8 | l.567, l.174: „Nie zapisujemy adresu IP ani informacji o przeglądarce.” | nginx `token_safe` log format (`src/frontend/nginx.conf:20–22`) logs `$remote_addr` + `$http_user_agent` for every request incl. beacon | `access_log off` (or IP-less format) on `location = /api/analytics/events`, or qualify the privacy copy |
| C9 | Reserved slug `privacy` on both stacks (backend `slugs.py`, frontend `reservedSlugs.ts`) | A third list `src/frontend/src/routing/subdomains.ts:11` `SUBDOMAIN_RESERVED_LABELS` must equal the backend list (asserted by `reservedSlugs.test.ts`) | Add `privacy` to all three; `stats` needs no reservation (under `/groups/`) |
| C10 | l.236/385/474: new matrix rows "before AUTHENTICATED" | Highest row 94; two tests pin catch-all offset (`patterns[row_69 + 8]` ~l.399, `test_matrix_rows89to91_followRow81BeforeCatchAll` 401–420 uses `row_81 + 4`) | Rows 95 (POST beacon PUBLIC), 96 (GET admin ADMIN), 97 (GET group stats READ, **before row 26** at l.128); update both offset tests |
| C11 | l.10: `/admin` redirects to `/admin/analytics` | `/admin` → `/admin/products`, visible to PLUGIN_MANAGEMENT; other hard-coded back-office homes: `src/auth/homePath.ts`, `PublicLayout.tsx:60`, `features/auth/OAuth2AuthorizePage.tsx:84`, `AuthGuard.tsx` comment | Conditional redirect (ADMIN → analytics, else products); review the other homes |
| C12 | l.237/258: own session via `async_session_factory()` | `app/db.py:16–18` binds the factory to `settings.database_url` (dev DB); `client` fixture only overrides `get_db` | Reference `app.db.async_session_factory` as a module attribute; tests monkeypatch it (pattern `tests/test_wants_embeddings.py:385–398/443`, `tests/test_email_config.py:271,297`) |
| C13 | l.593: nginx limit 2 r/s burst 20, body ≤ 4 KB, "always 204" | nginx returns 413/429 (JSON `@too_many_requests`) before the backend; "always 204" is backend-only | Document; frontend beacon ignores all responses |

Prior analysis corrections also folded in: `app/config.py` (not `app/core/config.py`); BackgroundTasks has no precedent; no chart library exists; no footer; no privacy/cookie page; no `last_seen` columns.

---

## Files Identified

### Primary Files (to create)

Backend (`src/backend/`):
- `alembic/versions/0126_analytics_daily.py` — E1: `analytics_daily`, `analytics_rollup_days` (template `0124_chat_safety_tables.py`)
- `alembic/versions/0127_analytics_events.py` — E2: `analytics_events`
- `app/analytics/` — `models.py` (plain `Base`, documented exception), `record.py`, `rollup.py`, `application/reads.py`, `router/ingest.py`, `router/admin.py`, `router/organizer.py`, `schemas.py`, limiter, `infrastructure/*_acl.py` (users, groups, settings as needed)
- `app/auth/infrastructure/analytics_acl.py`, `app/users/infrastructure/analytics_acl.py` (new dir), `app/search/infrastructure/analytics_acl.py`, `app/pages/infrastructure/analytics_acl.py`
- Tests: `test_analytics_rollup.py`, `test_analytics_record.py`, `test_analytics_ingest.py`, `test_analytics_admin.py`, `test_analytics_group_stats.py`, `test_analytics_migration.py`

Frontend (`src/frontend/src/`):
- `app/admin/(shell)/analytics/page.tsx` + `features/admin/AnalyticsPage.tsx` + `hooks/useAdminAnalytics.ts` + `api/analytics.ts` (`sendPageView` + admin/group reads)
- `app/(public)/privacy/page.tsx` + `features/privacy/PrivacyView.tsx`
- `routing/PageViewTracker.tsx` + pure `classifyRoute(internalPath)`
- `app/(public)/(panel)/groups/[groupId]/stats/page.tsx` + `features/groups/GroupStatsPage.tsx` + `hooks/useGroupStats.ts`
- Tests: `AnalyticsPage.test.tsx`, `classifyRoute.test.ts`, `PageViewTracker.test.tsx`, `GroupStatsPage.test.tsx`, `PrivacyView.test.tsx`

### Primary Files (to modify)

**src/backend/app/main.py** (406 lines)
- Interval constants 94–99; job wrappers 111–193 (`_run_email_send` 174–193 = template for `_run_analytics_rollup`); flag log line 286–291 (add `ANALYTICS_ENABLED`); scheduler 321–341 (flag-gated `add_job(..., max_instances=1)`); routers 377–406 (before `system_router`)

**src/backend/app/config.py**
- Flags 51, 58, 74–75; blank-placeholder validator 105–128 (extend to `analytics_enabled`, else `ANALYTICS_ENABLED=` fails bool parse); `settings = Settings()` 178

**src/backend/app/core/authorization_matrix.py**
- Row 26 at l.128 (`GET ^/api/groups(/.*)?$`); row 94 at l.249; rows 89–91 at 329–335; catch-all #25 at l.336; `resolve_requirement` 344–357

**src/backend/app/auth/router.py** — `/login` 97–132 (success 128–132, `profile.party_id`); `/google` 196–234 (`signed_in.created`, `_google_json`)

**src/backend/app/users/router.py** — register 43–54 (party_id l.49)

**src/backend/app/search/router/search.py** — `search()` 46–92: record when `page == 1` and `len(q.strip()) >= 2`, `party_id=None`

**src/backend/app/pages/application/account_reads.py** — `_stats_time_limit` 93–104 (timeout constants); add traffic read via `pages/infrastructure/analytics_acl.py`

**src/backend/app/pages/router/account.py** + **app/pages/schemas.py:264** (`OrganizationOwnerStatsResponse` + optional `traffic`)

**src/backend/app/organizations/slugs.py** (24–132) — add `privacy`

**src/frontend/src/components/layout/AdminNav.tsx** (86–111), **adminSections.ts**, **src/app/admin/page.tsx**

**src/frontend/src/app/providers.tsx** — mount `PageViewTracker` beside `<NavigationTracker/>`

**src/frontend/src/api/client.ts** (26–42 add `X-Visit-Id`), **src/auth/AuthContext.tsx** (raw fetch 117/136/159 add `X-Visit-Id`)

**src/frontend/src/api/organizations.ts** (67–89, add `traffic?: … | null`), **features/account/OrganizationStatsView.tsx**, **features/organization-public/OrganizationStatsPanel.tsx** (both type ROWS/TILES as `keyof Omit<OrganizationOwnerStats,"has_past_meetings">` → add `traffic` to the `Omit`)

**src/frontend/src/features/groups/GroupDetailsPage.tsx** (organizerActions 53–72), **features/groups/GroupsView.tsx** (GroupActionsSheet 26–90), **features/meetings/TermAttendeesPage.tsx** (`#term-{id}` link)

**src/frontend/src/routing/paths.ts** (l.39 `ABOUT_POINTS_PATH` → add `PRIVACY_PATH`, `groupStatsPath`; `PROTECTED_PREFIXES` l.181 unchanged), **routing/reservedSlugs.ts**, **routing/subdomains.ts:11**

**src/frontend/src/features/auth/RegisterForm.tsx** (~l.79 privacy link), **components/layout/PublicLayout.tsx** (footer decision)

**src/frontend/nginx.conf** (zones 3–9, log format 20–22) and **src/frontend/nginx/locations.conf** (exact `location = /api/analytics/events` before l.73; `limit_req` zone, `client_max_body_size 4k`, access-log decision)

Config/docs: `.env.example` (~56, 80–94), `docker-compose.yml` (33–67), `deploy/docker-compose.prod.yml` (47–74), `deploy/env.prod.example` (40–41), `CHANGELOG.md` „Unreleased”, `.maister/docs/project/architecture.md` (feature section after l.634, Configuration 679–685, runbook under "## Deployment Architecture" l.771), `tech-stack.md:45`, `INDEX.md`, `standards/frontend/data-fetching.md:77–78` (imperative `sendPageView` exception), `standards/backend/models.md:59–77` (plain-`Base` exception)

### Related Files (templates / read-only references)

- `alembic/versions/0124_chat_safety_tables.py` — new-table template (`SET LOCAL lock_timeout='5s'`, `_id()`/`_timestamps()`, explicit `pk_/fk_/uq_/ck_/ix_`); `0123_hand_over_stats_indexes.py` (CONCURRENTLY; not needed for empty tables); `alembic/env.py` (`target_metadata=None`); `0087_*` (`fold_pl`)
- `app/plans/router.py:17–24` — admin router template
- `app/media/service.py:188–222` — purge template (`sweep_superseded_media`)
- `app/messaging/application/send_limiter.py`, `app/groups/application/join_code_limiter.py` — in-memory limiter templates
- `app/core/_auth/principal.py:35–64` — `OptionalPrincipal` (never raises); token sources Bearer → `_token` → cookie on GET/HEAD only
- `app/users/service.py::find_party_id_by_principal` (1 statement); `bootstrap_person_account` 305–337 (do NOT hook)
- `app/groups/infrastructure/membership.py` — `holds_active_leadership` 91–105, `group_ids_for` 54–88 (via `groups/service.py` facade); `circles.py:470–477` `is_active_group_organizer`
- `app/groups/application/organizer_stats.py` — StatPair/OrganizerStats/30-day window
- `app/core/clock.py` — `local_now`, `utc_to_local`, `local_to_utc`, `warsaw_zone`; no day-bounds helper (add one in analytics or clock)
- `app/core/access_log.py` — `TokenRedactingFilter` (installed main.py:282)
- `app/core/errors.py:130–137` — RequestValidationError → 400
- Frontend: `features/admin/AdminGroupsPage.tsx` (best skeleton), `SettingsPage`, `PointsConfigPage`; `AdminPageHeader`, `AdminFilterChips`, `components/shared/AdminTable.tsx`, `EmptyState`, `Skeleton`; `hooks/useAdminChatBans.ts`, `hooks/useModerationGroups.ts` (placeholderData), `api/adminChat.ts`; `app/(public)/about/points/page.tsx` + `features/points/AboutPointsView.tsx`; `routing/NavigationTracker.tsx`; `routing/navigation.tsx` (`useAppPathname`), `routing/subdomains.ts:196` (`internalPathname`); `lib/useClientValue.ts`; `api/problem.ts`; `api/auth.ts::getGoogleNonce`; `utils/plural.ts`, `utils/dayjs.ts`; `src/app/globals.css` tokens

---

## Current Functionality

Nothing analytics-related exists: no tables, no event recording, no page-view tracking, no charts, no privacy/cookie/terms page, no `last_seen`/`last_login` columns. Cookies today: `auth_token`, `aj_google_nonce`. The only organizer statistics are the Organization-level ones (`organizer_stats.py`, `account_reads.py`, owner page `/organization/stats`, admin panel on the public Organization page).

### Key Components/Functions to reuse

- **`_run_email_send`** (main.py 174–193): own `async_session_factory()` session; `DBAPIError` with sqlstate in `TRANSACTION_CONFLICTS` → WARNING "lost a race"; else `logger.exception`; never re-raises. Summary log style from `_run_embedding_reconcile` (`logger.log(INFO if work else DEBUG, ...)`).
- **Scheduler**: `AsyncIOScheduler(job_defaults={"misfire_grace_time": None, "coalesce": True})`; flag-gated jobs with `max_instances=1`.
- **`_stats_time_limit`**: `SET LOCAL statement_timeout='5s'`, `57014` → 503.
- **`count_queries(engine)`** (conftest 114–129) for statement budgets.
- **`set_personalised_cache_headers`** for the Organization stats routes.
- **Frontend hook shape**: exported `*_KEY`, `{data ?? EMPTY, loading: isPending, error, refetch}`, `enabled: permissions.includes("ADMIN")`.

### Data Flow (target)

1. Browser: `PageViewTracker` (useEffect only) → `classifyRoute(internalPathname(path))` → raw `fetch` keepalive `POST /api/analytics/events` with in-memory visit id → nginx (rate limit, 4 KB) → ingest router: bot UA/visit limiter → `BackgroundTasks` → own session, `SET LOCAL statement_timeout='2s'` → `analytics_events` (E2). Always 204 from backend.
2. Server events: login/Google/register/search routers → producer `analytics_acl` → `record_event` scheduled via `BackgroundTasks` (zero pre-response statements; existing query-count tests unchanged). Under httpx `ASGITransport`, background tasks finish before the client call returns.
3. Rollup job every 15 min (flag-gated): lock → days missing/outdated in `analytics_rollup_days` (oldest first, ≤ 14/run) → per day: delete + constant series of `INSERT … SELECT` from domain tables and `analytics_events` into `analytics_daily` → mark day → commit. Purge raw events > 60 days with `FOR UPDATE SKIP LOCKED` batches.
4. Reads: admin overview (site scope), group stats (group + term scopes, leadership-checked), Organization traffic (organization scope) — all from `analytics_daily`, 5 s timeout.

### Domain tables read by the rollup (with caveats)

- `user_profiles` (users/models.py:46): signups = `account_user_id IS NOT NULL` (family members have NULL); `email_verified_at`, `created_at`
- `user_identities` (auth/models.py:89, provider GOOGLE)
- `groups` (groups/models.py:122, `deleted_at`), group roles/leaderships/memberships
- `terms` (273): `circle_group_id`, `occurs_on` **naive Warsaw wall clock** (bucket by `occurs_on::date`, no UTC conversion), `attendance_closed_at`, `attendance_present_count`; index `ix_terms_circle_group_id_occurs_on`
- `term_attendances` (420): `withdrawn_at`, `present_marked_at`, `payment_status`, `created_at`
- `item_listing_preferences` (469): mode GIFT/SWAP/POINTS — row deleted on clear/fulfil (drift risk)
- `swap_proposals` (534): PROPOSED/ACCEPTED/REJECTED/WITHDRAWN
- `inventory_items` (194): `listing_status`, `added_at`, `deleted_at`; `inventories.owner_user_id` is a user, not a party
- `reservations` (272): types SWAP/GIFT/POINTS (+ legacy LEND/RETURN); `reserved_by_user_id`/`giver_user_id` are `users.id` → map via `user_profiles.account_user_id`; `paired_reservation_id` (count a swap once); `term_id`/`event_id`; status PENDING/CONFIRMED/CANCELLED/FULFILLED
- `inventory_transactions` (348) / `inventory_entries` (380)
- `events` (events/models.py:46 `author_party_id`, `starts_at`, `ends_at` — UTC vs Warsaw convention **to verify**), `event_attendances` (144)
- `wants` (wants/models.py:52), `messages` (messaging/models.py:148), `organizations` (82: `party_id`, `slug`)

---

## Dependencies

### Imports (what analytics depends on)

- `app.core` (clock, errors, auth principal, authorization), `app.db` (session factory, `mapped_transaction_conflicts`), `app.config` (flag), SQLAlchemy Core table refs to domain tables via its own ACLs, FastAPI `BackgroundTasks`, APScheduler (already present).

### Consumers (what depends on analytics)

- **app/main.py**: routers + lifespan job
- **auth/users/search `infrastructure/analytics_acl.py`**: `record_event` for login/Google/signup/search
- **pages/infrastructure/analytics_acl.py**: Organization traffic section
- **Frontend**: providers.tsx (tracker), AdminNav, admin page, group details / Moje grupy / attendees links, Organization stats view + panel

**Consumer Count**: ~9 backend + frontend integration points
**Impact Scope**: Medium — touches hot paths (login, register, search) and the global provider tree, but only after the response / inside `useEffect`.

---

## Test Coverage

### Existing tests to extend / that will be affected

- **tests/test_authorization_matrix.py**: 3 new rows; update offset tests ~399 and 401–420; add public-POST and regression cases (row 92 at 443, Google public POST at 474 as templates)
- **tests/test_module_boundaries.py**: new `_ANALYTICS_IMPORTERS` pair
- **tests/test_domain_clock_guard.py:27–37**: add `analytics` to `_GUARDED_DIRS`
- **tests/test_organization_stats.py**: `OWNER_STATEMENTS` 6→7, `ADMIN_STATEMENTS` 5→6 (l.59–60); budget test 354–384; 57014 test 432–451
- **tests/test_organizations.py:115–160**: reserved slug `privacy`
- **tests/conftest.py**: pin `ANALYTICS_ENABLED=false` (54–57); autouse limiter reset (163–180) — add analytics limiter
- Job test templates: `tests/test_term_attendance_close.py:381` (direct call, run twice), `tests/test_email_config.py:257–310` (patched `main.async_session_factory` + caplog)
- Migration round-trip: `tests/test_chat_safety_migration.py` / `test_hand_over_stats_migration.py` (`_alembic`, upgrade head in `finally`, `engine.dispose()`)
- Frontend: `reservedSlugs.test.ts` (3 lists), `routeManifest.test.ts` INVENTORY (`/privacy`, `/admin/analytics` ADMIN, `/groups/:groupId/stats` PANEL, `groupStatsPath`), `ssrSafety.test.tsx` (`/privacy` + tracker), `OrganizationStatsPanel.test.tsx`, `OrganizationStatsView.test.tsx`, `apiClient.test.ts` (`X-Visit-Id`), `themeTokenUsage.test.tsx` (organizer-themed files list), `AdminGroupsPage.test.tsx`/`PlansPage.test.tsx`/`ChatBansPage.test.tsx` as templates; `test/appRoutes.ts` can validate `classifyRoute` against every real route pattern.

### Coverage Assessment

- **Baselines** (from earlier task files): pytest 2488 passed, 1 known stale test (`test_terms_circle_occurs_on_index_migration.py::test_migration0053_downgradeUpgrade_roundTrip`); vitest 246 files / 2870 passed; mypy 15; ruff 28 (`ruff check app tests`); eslint 39; tsc 0.
- **Gaps**: nginx rate limit/413 untested anywhere (production-only); BackgroundTasks failure isolation is new and needs explicit tests; DST day-bound tests needed for the rollup.

---

## Coding Patterns

### Naming Conventions

- **Backend**: modules `app/<bc>/{models,schemas,service}.py`, `application/`, `router/`, `infrastructure/<other>_acl.py`; tests `tests/test_<feature>.py`, `test_<operation>_<scenario>_<expected>`; constraint names `pk_/fk_<table>_<col>_<ref>/uq_/ck_/ix_`.
- **Frontend**: thin route files in `src/app/`, feature code in `src/features/<domain>/`, hooks `src/hooks/use*.ts` wrapping `src/api/*.ts`, path builders in `routing/paths.ts`, tests flat in `src/test/`.
- **Copy**: Polish user-facing text; admin nav labels in English („Analytics” consistent with „Plans”, „Settings”).

### Architecture Patterns

- **Style**: functional services, SQLAlchemy Core + ORM, ACL-per-bounded-context, constant statement budgets pinned by tests.
- **State Management**: TanStack Query v5 (array keys with resource prefix, `placeholderData` for period switches), module-state null-render components for trackers, no storage/cookies for the visit id.
- **Settings**: feature flags in `app/config.py`, intervals as constants in `main.py` (never settings).

---

## Complexity Assessment

| Factor | Value | Level |
|--------|-------|-------|
| File Size | ~25 new + ~35 modified files | High |
| Dependencies | ~10 domain tables via ACLs, APScheduler, BackgroundTasks | High |
| Consumers | ~9 integration points | Medium |
| Test Coverage | Strong existing harness; new patterns need new tests | Medium |

### Overall: Complex

Three stages, two migrations, a scheduled job with locking and backfill, a public unauthenticated write endpoint with abuse controls, three read APIs with statement budgets, four frontend pages plus a global tracker, nginx changes, and a deployment runbook.

---

## Key Findings

### Strengths
- Every required pattern has a close template in the codebase.
- Strong guard tests (matrix, boundaries, clock, statement counts, reserved slugs, route manifest, SSR safety) will catch integration mistakes early.
- New tables are empty at creation → no lock or CONCURRENTLY concerns in 0126/0127.

### Concerns
- First use of BackgroundTasks and advisory locks — need explicit standards notes.
- Test harness writes to the dev DB unless the session factory is monkeypatched.
- Rollup over unindexed timestamp columns; backfill of full history.
- Privacy promise vs nginx access log.
- Spec conflicts C1–C13.

### Opportunities
- Add a Warsaw day-bounds helper to `app/core/clock.py` (`day_bounds_utc(d)`), reusable elsewhere.
- Move `_stats_time_limit` to `app.core` instead of duplicating.
- Introduce a minimal public footer that also hosts future legal links.

---

## Impact Assessment

- **Primary changes**: new `app/analytics`, migrations 0126/0127, `main.py`, `config.py`, `authorization_matrix.py`, auth/users/search routers, pages account reads/schemas, frontend admin/privacy/group-stats pages, providers, AdminNav, nginx.
- **Related changes**: reserved slugs (3 lists), route manifest, Organization stats types/components, client.ts/AuthContext headers, env/compose files, docs (architecture, tech-stack, INDEX, two standards), CHANGELOG.
- **Test updates**: matrix offsets, boundaries, clock guard, Organization stats budgets 7/6, conftest flag + limiter reset, new backend and frontend suites.

### Risk Level: Medium

Hot paths (login/register/search) and the global provider are touched, but writes happen after the response in a separate session and the tracker runs only in effects, so failure modes are isolated. Main risks are correctness of rollup metrics (drift, DST, swap double-counting), rollup cost during backfill, leadership isolation on group stats, and the guard-test churn.

---

## Recommendations

Creating a new capability that integrates with existing code:

1. **Resolve C1–C13 first** (gap analysis / spec update), especially C1, C2, C4, C8, C11.
2. **E1 order**: migration 0126 + models (plain `Base`) → `record_event` + producer ACLs + BackgroundTasks (with failure-isolation and monkeypatched-factory tests) → rollup with per-day lock, Warsaw day bounds, constant statements, `MAX_DAYS_PER_RUN=14`, idempotency → admin read (budget 4, 5 s timeout) → admin page with hand-rolled SVG → `/privacy` + reserved slug in 3 lists.
3. **E2**: migration 0127 → ingest router (row 95, Bearer-only optional principal, bot UA filter, 200/visit limiter, strict 400 validation) → nginx exact location with own `limit_req` zone and log decision → `PageViewTracker` + `classifyRoute` validated against `test/appRoutes.ts` → `X-Visit-Id` in `client.ts` and `AuthContext` raw fetches → purge.
4. **E3**: group stats (row 97 before row 26; 404 → 403 via `holds_active_leadership`; fold party lookup into the group statement to keep budget 5) → group stats page + links from GroupDetailsPage, GroupsView sheet, TermAttendeesPage → Organization traffic (`traffic?: … | null`, budgets 7/6, `Omit` fix in both components).
5. **Rollup SQL**: count swaps once via `paired_reservation_id`; map user ids via `user_profiles.account_user_id`; signups `account_user_id IS NOT NULL`; terms by `occurs_on::date`; verify `events.starts_at` convention; consider multi-day `GROUP BY` for backfill.
6. **Ops**: `ANALYTICS_ENABLED` in config validator, startup log line, `.env.example`, both compose files, `env.prod.example`, conftest pin; runbook `### Deploy / rollback for analytics (migrations 0126–0127)` with `privacy` slug-collision query, `pg_dump`, frontend image rebuild (nginx), no image-only rollback, downgrade from the new image.

---

## Next Steps

Invoke the gap-analyzer with this report and `feature-spec.md`; the gap analysis must produce explicit decisions for conflicts C1–C13 and the Open Questions above, then feed the updated spec into implementation planning (stages E1 → E2 → E3).
