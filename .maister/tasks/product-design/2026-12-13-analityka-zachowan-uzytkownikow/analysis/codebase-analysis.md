# Codebase Analysis Report

**Date**: 2026-12-13
**Task**: Product design for product/user-behaviour analytics on gooo.pl
**Description**: Prepare a product design for adding product/user-behaviour analytics to gooo.pl (measure key things, what users do, paths/funnels, key insights). FastAPI+PostgreSQL backend (src/backend), Next.js 16 frontend (src/frontend), nginx, shared VPS.
**Analyzer**: codebase-analyzer skill (4 Explore agents: File Discovery, Code Analysis, Context Discovery, Pattern Mining)

---

## TL;DR
No analytics or telemetry exists anywhere. The database already holds most of the funnel outcomes as durable domain rows: reservations, ledger, swap proposals, RSVPs, wants and matches, registrations, points, messages. Only page views, logins, search queries and anonymous visitors go unrecorded. The VPS is too small for ClickHouse-based tools (PostHog, Plausible), so the practical path is an in-app `app/analytics` module on the existing Postgres (or at most a small sidecar). Persistent visitor IDs or cookies would be the first non-essential storage on the site and would require a consent banner and a privacy policy, which do not exist yet.

## Key Decisions
- **Two layers: KPIs from existing domain tables plus a thin event layer for what isn't stored.** About 80% of the funnel metrics can be computed from rows that already exist. New capture is needed only for page views, logins, search queries, auth-sheet gates and form abandonment.
- **Self-hosted, in-app Postgres storage rather than PostHog or Plausible.** The memory limits total about 3 GB on a shared VPS with 1.5–2 GB free. ClickHouse doesn't fit. Umami or GoatCounter (about 100–256 MB) is the only realistic sidecar alternative.
- **Cookieless by default, with no persistent visitor ID before consent.** All storage today is functional (auth cookie/localStorage, Google nonce, UI preferences). An analytics ID would bring a banner and policy obligations. A session-scoped, non-persistent key (or aggregate-only counts) avoids them.
- **The identity key is `party_id`, or a hash of it, and never the JWT or username.** `party_id` comes back from register and Google sign-in, which is where an anonymous session can be joined to an account.
- **Follow existing module patterns.** Use `app/pages`/`app/search` as the read-only template and `app/plans` for the leaf module with an admin router. Producers write through `<ctx>/infrastructure/analytics_acl.py`, and admin stats follow `account_reads.py` (SET LOCAL timeout, pinned statement counts).

## Open Questions / Risks
- **Legal prerequisite:** there is no privacy policy, no cookie banner and no CSP. A privacy policy is already an unmet production prerequisite (architecture.md, Google brand verification D14). New `/privacy` and `/cookies` pages need reserved slugs on both stacks.
- **Anonymous attribution:** without a persistent ID, there is no cross-session funnel for anonymous visitors (the landing → register path). The product needs to decide how far anonymous funnels must reach.
- **POST beacon authorisation:** `/api/public/*` POSTs are not PUBLIC (asserted in tests). A beacon needs an anchored PUBLIC matrix row (95+) with a justification, a test entry, its own nginx `limit_req` zone and a small body limit. The backend never reads the client IP today.
- **Log-based analytics is deliberately weak:** the nginx `token_safe` format drops query strings and referers, so access logs can't serve as the source.
- **Retention:** no purge job exists anywhere (outbox rows are never deleted). Raw events would need the project's first retention job, with a batched DELETE … SKIP LOCKED.
- **Charts:** there is no chart library. Adding one is a dependency decision under the minimal-implementation standard. The alternative is hand-rolled SVG/CSS (stat tiles already exist).
- **Outbox caveat:** an event with no handler in the polling process gets marked PROCESSED. Reusing the outbox as an analytics stream needs care, and reservation, listing and registration writes don't emit outbox events today.
- **Search queries:** query text is stored nowhere. Storing it raises PII and moderation questions (free text, up to 100 chars).
- **Login tracking:** `POST /api/auth/login` writes nothing (no last_login/last_seen). DAU/WAU/MAU needs either login/activity capture or proxies (created_at, last_read_at, read_at).

---

## Summary

The codebase has no analytics instrumentation, but the domain model records almost every meaningful outcome with timestamps. That covers giving, taking, swapping, RSVPs, attendance, wants and matches, points, messaging and registrations, so the core KPIs and server-side funnels can be built as read-only SQL aggregates over existing tables. The gaps are client-only behaviour and a few unrecorded server actions (page views, anonymous sessions, logins, searches, sheet and form interactions). These need a small, privacy-conscious event capture: a same-origin `/api/...` beacon handled by a new `app/analytics` module, gated by an `ANALYTICS_ENABLED` flag and shown in a new admin page.

---

## Files Identified

### Primary Files

**src/backend/app/inventory/models.py**
- Defines `reservations` (type GIFT/SWAP/POINTS, status PENDING/CONFIRMED/CANCELLED/FULFILLED, reserved_at, term_id/event_id, paired_reservation_id), `inventory_transactions`/`inventory_entries` (movement REGISTER/REMOVE/GIFT/SWAP/POINTS, occurred_at) and `inventory_items` (added_at, deleted_at, listing_status).
- These tables are the backbone of the giving/taking funnel: supply, reservation and handover completion.

**src/backend/app/groups/models.py**
- Defines `item_listing_preferences` (mode, visibility, points_price, featured_at), `swap_proposals` (PROPOSED/ACCEPTED/REJECTED/WITHDRAWN), `term_attendances` (RSVP created_at, withdrawn_at, present_marked_at, payment_status), terms, groups, memberships, leaderships and pledges.
- Covers the listing, swap and organizer/participant funnels.

**src/backend/app/wants/models.py**
- Defines `wants` (name, status, expires_at, closed_at) and `want_matches` (seen_at, opened_at).
- Together they form a ready-made want funnel. `wants.name` is the only stored record of what users look for.

**src/backend/app/events/models.py**
- Defines `events` and `event_attendances` (signup created_at, withdrawn_at). This is the event participation funnel.

**src/backend/app/users/router.py**, **src/backend/app/auth/router.py**
- Register (users/router.py:43–44) and Google sign-in (auth/router.py:186/197: 201 when `created`, 200 otherwise) are the activation points and return `party_id`, the stitching point between anonymous and known users.
- Login (auth/router.py:97–131) persists nothing.

**src/backend/app/main.py**
- Router wiring (around lines 377–400), the lifespan AsyncIOScheduler jobs and startup flags. A new module and a rollup/purge job plug in here.

**src/backend/app/core/authorization_matrix.py**
- First-match-wins matrix, highest row 94. New rows are needed for the ADMIN stats read and possibly a PUBLIC beacon.

**src/frontend/src/app/providers.tsx**, **src/frontend/src/routing/NavigationTracker.tsx**
- The provider tree, with `<NavigationTracker/>` inside AuthProvider. A PageViewTracker fits beside it.
- NavigationTracker exposes `recordNavigation`/`subscribeNavigationCalls`, which have no subscribers today. A `usePathname`+`useSearchParams` effect is more robust because it also catches raw links and full page loads.

**src/backend/app/pages/application/account_reads.py**, **src/backend/app/groups/application/organizer_stats.py**
- The existing stats pattern: STATS_STATEMENT_TIMEOUT 5 s, 57014 → 503, frozen `StatPair` all_time/last_30_days, fixed statement counts. This is the direct template for admin KPIs.

### Related Files

- **src/backend/app/core/base_model.py**: `created_at`/`updated_at` on every BaseEntity table (naive UTC). Used as the general activity proxy.
- **src/backend/app/points/** (`point_transactions`/`point_entries`): GIVE_FREE/EXCHANGE/WISHLIST_MATCH/ATTENDANCE/HOLD/SALE/RELEASE with occurred_at. Covers the points economy.
- **src/backend/app/messaging/** (conversations, messages, conversation_reads, party_blocks, chat_reports, chat_bans): engagement, plus the safety funnel.
- **src/backend/app/notifications** (kind, read_at, link_path): bell engagement.
- **src/backend/app/email/** (`email_messages` lifecycle, sent_at, delivered_at; `senders.py:111` sets Mailgun `"o:tracking": "no"`): email delivery is measurable, opens and clicks are deliberately not tracked.
- **src/backend/app/outbox/** (`service.py::append`, `dispatcher.py`, `models.py`): an existing domain event stream (groups.pledge_*, groups.term_ended_*, embeddings.requested, wants.bells_due, storage.objects_delete). Processed rows are never deleted.
- **src/backend/app/groups/infrastructure/outbox_bridge.py**, **src/backend/app/wants/infrastructure/outbox_acl.py**: the producer-bridge pattern for an `analytics_acl.py`.
- **src/backend/app/plans/** (router, service, schemas, infrastructure/organizations_acl.py): template for a leaf module with an `/api/admin/...` router.
- **src/backend/app/search/router/search.py**: `GET /api/public/search` (q ≤100). The query text is not stored.
- **src/backend/app/inventory/application/hand_over_stats.py**: an existing per-organizer aggregate.
- **src/backend/app/media/service.py** (`sweep_superseded_media`, lines ~188–222), **src/backend/app/email/sending.py** (`_claim`): batched SKIP LOCKED purge/claim templates.
- **src/backend/app/config.py**: pydantic Settings with `*_enabled` flags. `ANALYTICS_ENABLED` would follow the same path.
- **src/backend/app/core/access_log.py**: `TokenRedactingFilter` on uvicorn.access.
- **src/backend/app/organizations/slugs.py** + **src/frontend/src/.../reservedSlugs.ts**: reserved slug parity, needed for `/privacy` and `/cookies`.
- **src/backend/tests/test_module_boundaries.py** (MODULES = pages, search, wants), **tests/test_authorization_matrix.py** (~627, 827–829), **tests/test_organization_stats.py**, **tests/conftest.py:115** (`count_queries`), **tests/test_media_sweep.py**, **tests/test_term_end_scan.py**, **tests/test_outbox.py**: test templates.
- **src/frontend/src/auth/session.ts**: JWT in localStorage plus a non-HttpOnly `auth_token` cookie, domain-wide across subdomains.
- **src/frontend/src/api/client.ts**: `/api` calls with Bearer auth. Login, register and Google use fetch directly in `auth/AuthContext.tsx`.
- **src/frontend/src/routing/subdomains.ts** (`internalPathname()`): normalises subdomain paths for page-view paths.
- **src/frontend/src/proxy.ts**: excludes api/_next/assets and sees prefetch noise, so it's not a good place for page views.
- **src/frontend/next.config.ts**: the `/api/:path*` rewrite covers a new `/api/analytics/...` endpoint automatically.
- **src/frontend/src/features/home/useLocationConsent.ts**: the only consent pattern (localStorage `home.location.declined`).
- **src/frontend/src/app/admin/(shell)/layout.tsx**, **plans/page.tsx**, **features/admin/PlansPage.tsx**, **src/api/plans.ts**, **src/hooks/useAdminPlans.ts**: admin page template (Chakra v3).
- **src/frontend/src/components/layout/Sidebar.tsx** (lines 76–91), **MobileDrawer.tsx** (~96–131): admin nav lives in two places.
- **src/frontend/src/features/account/OrganizationStatsView.tsx**, **features/organization-public/OrganizationStatsPanel.tsx**: stat-tile UI templates.
- **src/frontend/Dockerfile** (lines 24–29, `NEXT_TELEMETRY_DISABLED=1`), **docker-compose.yml**, **deploy/docker-compose.prod.yml**, **deploy/env.prod.example**, **deploy/remote-deploy.sh**, **deploy/README.md**: build args, memory limits, deploy.
- **src/frontend/nginx/nginx.conf**, **nginx/locations.conf**: `limit_req` zones (public_reads, auth_flows, scene_uploads), the `@too_many_requests` pattern and the `token_safe` log format.
- **src/backend/alembic/versions/0125_conversation_archive_term_org.py**: the latest migration, so the next one is 0126.

---

## Current Functionality

There is no analytics, telemetry, error tracking or metrics of any kind (grep found nothing for posthog, plausible, umami, gtag, matomo, sentry, prometheus, otel, mixpanel, amplitude, hotjar, clarity, statsd, datadog, sendBeacon). The only "analytics" strings are fake plugins in frontend tests.

### What is already durable (server-side, attributable to `party_id`)
| Domain | Table(s) | Measurable |
|---|---|---|
| Registration/activation | user_profiles.created_at, email_verified_at, users.password_hash NULL, user_identities (GOOGLE), account_tokens.used_at | signups by method, verification rate |
| Supply | inventory_items.added_at/deleted_at/listing_status, item_listing_preferences (mode, visibility, featured_at), REGISTER entries | items added, drafts vs listed, mode mix |
| Demand/handover | reservations (status, reserved_at, type), swap_proposals, inventory_transactions GIFT/SWAP/POINTS | take → confirm conversion, time to handover, cancel rate |
| Wants | wants, want_matches.seen_at/opened_at | want → match → seen → opened → take (WISHLIST_MATCH) |
| Groups/terms | groups, memberships, terms, term_attendances (RSVP, withdrawn, present, paid) | organizer activation, RSVP → presence |
| Events | events, event_attendances | event creation, attendance |
| Points | point_transactions/entries | economy flows, reputation |
| Messaging | conversations, messages, conversation_reads | chat starts, reply rate |
| Notifications/email | notifications.read_at, email_messages status | bell read rate, mail delivery |

### What is not recorded
- Page views (anonymous or logged-in) and referrers or entry points.
- Logins, both successful and failed. There is no last_login or last_seen.
- Search query text and filters, and clicks on results.
- Client-only UI events: auth sheet open/close, login/register tab, form start and abandon, sheet opens, filter changes.
- Anonymous visitor or device identity. None exists.

### Key Components/Functions
- **organizer_stats.py / hand_over_stats.py**: per-organizer aggregates (StatPair, 30-day window, Warsaw clock). There is no app-wide admin KPI view.
- **outbox/service.py::append**: adds a JSONB event in the caller's transaction (db.add only).
- **outbox/dispatcher.py**: `_claim_batch` SKIP LOCKED, MAX_ATTEMPTS 5. An event type with no handler gets marked PROCESSED.
- **NavigationTracker**: has the hooks for SPA navigation but no subscribers.
- **want_matches opened endpoint** (`POST /api/wants/{id}/matches/{item}/opened`): an existing server-recorded click. It is the precedent for explicit event capture.

### Data Flow
Frontend calls go through `api/client.ts` to `/api` (Next rewrite in dev, nginx in prod) to the FastAPI routers, the ORM and PostgreSQL. Public SSR reads (`api/server.ts`) are anonymous. Backend token sources are Bearer, then `_token`, then the cookie on GET/HEAD only, so client POST events must carry Bearer to be attributed. Public routes use `OptionalPrincipal`. Background work runs in a single uvicorn process with an AsyncIOScheduler (1 m/15 m/60 s interval jobs, no cron triggers yet) and the outbox poller (60 s).

### Key funnels identified (route → backend)
1. **Giver activation**: landing/shared product/search → register (`/login?mode=register` or inline AuthSheet via `useAccountGate`) → verify email → `/add/product` (chain: `/api/people/me`, `POST /api/inventories`, `/api/products/resolve`, `POST /api/inventory-items`, photos) → `PUT /api/item-listing-preferences/{id}` → first incoming take → confirmed.
2. **Taker**: search/owner page → product page (`/api/public/items/{id}/details` + `/actions`) → take/propose (`POST /api/items/{id}/take|propose`) → AuthSheet gate → register → reservation → `confirm-transaction` → points.
3. **Swap loop**: propose → accept/reject/withdraw (`/api/swap-proposals/{id}/...`). Entirely server-side.
4. **Wants loop**: `POST /api/wants` → bell → `matches/seen` → `matches/{item}/opened` → take.
5. **Organizer**: register ORGANIZER → `/organization` → `POST /api/groups/mine/new`, `POST /api/terms` → join code → RSVPs → attendance close.
6. **Participant**: term/event page → RSVP click (gated) → register → `POST /api/groups/{id}/rsvp` or `/api/events/{id}/attendances` → presence.
7. **Messaging**: chat click → `POST /api/conversations/...` → first message → reply.

Steps that are only client-observable: the view and click steps before the gate, the auth-sheet gate itself, and form abandonment.

---

## Dependencies

### Imports (what an analytics module would depend on)
- `app.core` (clock, authorization, principals), `app.db` (session, `mapped_transaction_conflicts`): foundations.
- Read ACLs into inventory, groups, wants, events, users/auth, points, messaging, email: KPI reads through Core table references.
- `app.outbox` (optional): if domain events are reused as the producer stream.
- APScheduler in the `main.py` lifespan: rollup and retention jobs.

### Consumers (what would depend on it)
- **Producer contexts** (auth/users for login and register, search for queries, others for any synchronous event): through `<ctx>/infrastructure/analytics_acl.py`.
- **app/main.py**: router include and job registration.
- **Frontend**: page-view tracker in providers, beacon API module, admin dashboard page and hook, Sidebar and MobileDrawer entries.

**Consumer Count**: about 6–10 touch points (main.py, 2–4 producer ACLs, matrix, config, frontend providers, admin page, nav ×2)
**Impact Scope**: Medium. The capture is additive and sits mostly in a new module, but it touches cross-cutting places (provider tree, auth routes, authorization matrix, nginx, deploy config, legal pages).

---

## Test Coverage

### Test Files (templates to follow; nothing exists for analytics)
- **tests/test_module_boundaries.py**: add `"analytics"` to MODULES, or use an importer allow-list like `_POINTS_IMPORTERS`.
- **tests/test_authorization_matrix.py**: requires `resolve_requirement` cases for new rows. It asserts that `/api/public` POST is not PUBLIC.
- **tests/test_organization_stats.py**: pinned statement counts via `count_queries`, and `pg_error("57014")` → 503.
- **tests/test_media_sweep.py, test_term_end_scan.py, test_outbox.py**: call job functions directly.
- **tests/test_domain_clock_guard.py**: add `app/analytics` (Warsaw-day buckets via `clock.local_now()`).
- Migration downgrade-then-upgrade round-trip test per revision.
- Frontend: Vitest + Testing Library, `ssrSafety.test.tsx` (the tracker must not touch browser globals during render), `createQueryWrapper()`.

### Coverage Assessment
- **Test count**: 0 for analytics (greenfield).
- **Gaps**: everything. The existing infrastructure (testcontainers Postgres, count_queries, job-function tests) supports thorough coverage.

---

## Coding Patterns

### Naming Conventions
- **Backend modules**: `app/<context>/` with `application/`, `domain/`, `infrastructure/<other>_acl.py`, `router/`, `models.py`, `schemas.py`.
- **Outbox event types**: `<context>.<snake_event>` (e.g. `wants.bells_due`).
- **DB objects**: `pk_`/`fk_<table>_<col>_<ref>`/`ix_`/`uq_`, UUID PKs with `gen_random_uuid()`, naive UTC timestamps.
- **Frontend**: `src/api/<x>.ts`, `src/hooks/use<X>.ts`, `src/features/<domain>/<X>View.tsx`/`<X>Page.tsx`, thin route files in `src/app/`.

### Architecture Patterns
- **Style**: modular monolith with bounded contexts, ACL-only cross-context access and boundary tests. Read models are separate from write modules (`app/pages`, `app/search`).
- **State Management**: TanStack Query 5 hooks wrapping `src/api`. There is a documented imperative exception for the Google nonce, which a fire-and-forget beacon could follow.
- **Jobs**: interval jobs with their own session factory, `misfire_grace_time=None`, coalesce, never re-raise, conflicts as one WARNING.
- **Stats reads**: `SET LOCAL statement_timeout` 5 s, 57014 → 503, constant statement count independent of row count, `private, no-store`.
- **Public writes**: an anchored PUBLIC row with a justification comment (like rows 72–82), an nginx exact `location =` with its own `limit_req` zone, `limit_req_status 429`, `@too_many_requests` and a small `client_max_body_size`.

### Anti-patterns flagged by the codebase
Assuming a `/api/public` POST is public, in-process-only limiters, rate limiting in the host vhost, engine-wide timeouts, per-day query loops, unbounded DELETE, default misfire grace, configurable intervals, direct cross-context imports, and outbox handlers that assume they run alone.

---

## Complexity Assessment

| Factor | Value | Level |
|--------|-------|-------|
| File Size / count | ~15–25 new and modified files across backend, frontend, nginx, deploy | High |
| Dependencies | ~8 contexts read for KPIs | Medium-High |
| Consumers | ~6–10 touch points | Medium-High |
| Test Coverage | 0 existing, strong templates available | Low (greenfield) |

### Overall: Moderate to Complex

KPIs over existing tables are moderate: read-only aggregates following an established pattern. Complexity rises with client event capture, which brings a PUBLIC beacon, rate limiting, consent and legal pages, anonymous identity, retention jobs and an admin dashboard with charts. The design phase should scope it in stages.

---

## Key Findings

### Strengths
- The domain data is rich and timestamped. Most funnel outcomes and the points economy are already queryable per `party_id`.
- `want_matches.seen_at`/`opened_at` show that explicit server-recorded engagement events already fit the codebase.
- There are proven patterns for every piece: read-only modules, ACLs, stats reads with timeouts, interval jobs, batched purges, admin pages, rate-limited public POSTs.
- The same-origin `/api` rewrite means a first-party endpoint needs no CORS, extra domain or third-party script.
- Privacy-conscious defaults are already in place (Mailgun tracking off, token-safe logs, Next telemetry disabled). An in-app, cookieless approach fits that culture.

### Concerns
- There is no privacy policy or consent mechanism, and any non-essential identifier triggers both.
- VPS memory headroom is tight. Heavy analytics stacks are excluded, and even sidecars must fit about 100–256 MB.
- There is no visitor identity, so anonymous-to-registered attribution is limited.
- Logins and searches aren't persisted, so DAU/MAU and search insight need new writes on hot paths, which must be cheap and fail-open.
- There is no retention or purge infrastructure, and raw event tables will grow without limit.
- There is no chart library.

### Opportunities
- Ship an admin "KPI" page first, computed only from existing tables. It brings no consent concerns and no new capture.
- Add minimal first-party events (page_view, login, search, auth_gate_shown/completed, form_abandon) with session-scoped keys and daily rollups into aggregate tables, then purge raw rows after N days.
- Use `party_id` stitching at register/Google sign-in to connect pre-signup sessions within the same session.
- Optionally reuse the outbox for server-side domain events. Reservation, listing and registration writes don't emit any today.

---

## Impact Assessment

- **Primary changes**: new `src/backend/app/analytics/` (models, router, application, infrastructure ACLs), migration 0126+, `app/main.py`, `app/core/authorization_matrix.py` (rows 95+), `app/config.py` (`ANALYTICS_ENABLED`); frontend `src/app/providers.tsx` (tracker), new `src/api/analytics.ts`, admin page `src/app/admin/(shell)/analytics/page.tsx` + `features/admin/...`, `Sidebar.tsx`, `MobileDrawer.tsx`.
- **Related changes**: `auth/router.py` and `users/router.py` (login/register events), `search/router/search.py` (query capture, if approved), nginx `nginx.conf`/`locations.conf` (beacon zone), compose files and `deploy/env.prod.example`, reserved slugs on both stacks plus `/privacy` (and `/cookies`, if needed) pages, architecture.md runbook, INDEX.md.
- **Test updates**: boundary, matrix, clock guard, stats statement counts, job functions, migration round-trip, frontend SSR safety and tracker tests.

### Risk Level: Medium

The work is mostly additive. The risks are cross-cutting: hot auth and search paths must stay fail-open and cheap, a new PUBLIC write must be abuse-resistant, legal and consent obligations apply, the VPS has limited memory, and an event table would grow without limit until a retention job exists.

---

## Recommendations

**Creating a new capability** (no existing implementation):

1. **Stage the scope.**
   - Stage A: an admin KPI dashboard over existing domain tables only (activation, supply, take → confirm, swap, wants funnel, organizer and term metrics, points, messaging), with weekly/30-day windows on Warsaw-day buckets. It needs no consent.
   - Stage B: first-party, cookieless event capture for unrecorded behaviour (page views, logins, searches, gates, abandonment).
   - Stage C (optional): consent-based persistent identity for cross-session anonymous funnels, only once there is a privacy policy and banner.
2. **Architecture.** Build the `app/analytics` leaf/read module on the existing Postgres, following the `app/pages` + `app/plans` templates. Producers append through `analytics_acl.py` using `db.add` in the caller's transaction, or fire-and-forget outside the critical path. Add a boundary-test entry and an ADMIN matrix row for `/api/admin/analytics/*`.
3. **Event capture.** Use a same-origin `POST /api/analytics/events` (batched, small body), with an anchored PUBLIC row and justification, an nginx exact location with a dedicated `limit_req` zone, and no PII in URLs. Attribute the event when a Bearer token is present, otherwise use a session-scoped random key in sessionStorage (no cookie, no localStorage). Normalise paths with `internalPathname()` and strip query strings, or allowlist safe parameters.
4. **Storage and retention.** Raw `analytics_events` (UUID PK, naive UTC, JSONB properties allowlisted per event name), plus daily aggregate tables filled by an idempotent interval rollup job. Add a batched SKIP LOCKED purge of raw rows after a fixed number of days, the project's first retention job.
5. **Dashboard UI.** Chakra admin page using the stat tiles from `OrganizationStatsView`. Funnels can be shown as simple bar/step visuals in hand-rolled SVG/CSS. Raise adding a chart library as an explicit decision.
6. **Privacy.** Draft a privacy policy page (already a production prerequisite), keep Stage A/B free of consent obligations, and never store JWTs, usernames, emails or raw IPs. Hash or omit `party_id` in exports.
7. **Operations.** `ANALYTICS_ENABLED` defaults to false, with a presence-only startup log, a deploy runbook entry and a migration round-trip test.

---

## Next Steps

Continue the product-design workflow. Clarify with the user (in Polish) which questions matter most: activation, liquidity (take → confirm), wants effectiveness, organizer health or traffic sources. Also confirm the tolerance for a consent banner versus staying cookieless, and whether a chart dependency is acceptable. Then derive the metric catalogue, the event taxonomy and the staged scope for the product brief.
