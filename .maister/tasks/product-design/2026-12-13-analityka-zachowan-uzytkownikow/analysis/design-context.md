# Design Context: Analityka zachowań użytkowników (gooo.pl)

## TL;DR
gooo.pl has no analytics, consent banner, privacy policy or CSP today. About 80% of the useful KPIs and server-side funnels can be computed from tables that already exist. Those tables are timestamped and keyed by `party_id`, and they cover reservations, the ledger, swaps, RSVPs, wants and signups. Missing: page views, logins, search queries, anonymous visitors and client-only UI steps. The shared VPS has little spare RAM, so ClickHouse-based tools are out. The realistic options are an in-app module on Postgres, or a light sidecar (Umami/GoatCounter, ~100–256 MB).

## Key Decisions
- Analytics must fit the existing VPS. No heavy external stack (PostHog/Plausible self-hosted on ClickHouse) — memory budget is ~1.5–2 GB free for the whole gooo stack.
- Any persistent analytics cookie/ID would be the first non-essential storage on the site. It either requires a consent banner plus a privacy policy, or the design must stay cookieless.

## Open Questions / Risks
- Which business questions matter most (activation, take → confirm conversion, wants effectiveness, organizer health, traffic sources)?
- Consent banner acceptable, or cookieless only?
- Chart library allowed, or hand-rolled SVG/CSS (minimal-implementation standard)?
- May search query text be stored? It is free text, so storing it raises PII and moderation questions.
- Hot paths (auth, search) must stay cheap and fail-open if event writes are added.
- Reusing the outbox for analytics is risky, because an event type with no handler in the polling process is marked PROCESSED.

## Sources
- Project docs: `.maister/docs/project/tech-stack.md`, `.maister/docs/project/architecture.md` (via INDEX.md)
- Codebase analysis: `analysis/codebase-analysis.md` (4 parallel Explore agents + reporter)
- User-supplied files, URLs, web research: none (user chose to proceed without)

## Project context
- Product: a Polish platform for giving away and swapping items, with groups ("kręgi"), meetings (terms), events, wants ("Szukam"), points, messaging, Organizations with subdomains `<slug>.gooo.pl`.
- Stack: FastAPI + SQLAlchemy async + PostgreSQL 18 (pgvector image), Next.js 16 App Router + Chakra (admin) / Tailwind (public), nginx in front, deployed with docker compose on a shared VPS (backend 1536m, postgres 512m, web 512m, matcher 256m, frontend 128m).
- Architecture rules: bounded-context modules with `infrastructure/*_acl.py`, boundary tests, authorization matrix (next row 95), migrations (next 0126), APScheduler jobs in the `main.py` lifespan, `*_ENABLED` feature flags in `app/config.py`, Warsaw domain clock.

## What already exists (zero new tracking)
| Area | Data | Example insight |
|---|---|---|
| Signups | `user_profiles.created_at`, `email_verified_at`, `user_identities` (Google), `users.password_hash IS NULL` | daily signups, Google vs e-mail, verification rate |
| Supply | `inventory_items.added_at`, `listing_status`, `item_listing_preferences` (mode GIFT/SWAP/POINTS) | items added/listed per day, draft → listed conversion |
| Exchange | `reservations` (status, type), `inventory_transactions` (GIFT/SWAP/POINTS), `swap_proposals` | takes, confirm rate, cancel rate, time to hand-over |
| Community | `groups`, `terms`, `term_attendances` (RSVP, withdrawn, present), `events`, `event_attendances` | RSVPs, show-up rate, returning attendees |
| Wants | `wants`, `want_matches` (seen_at, opened_at) | what people look for, match → open → take funnel |
| Engagement | `messages`, `conversations`, `notifications.read_at`, `email_messages` status | chats started, reply rates, bell/e-mail effectiveness |
| Economy | `point_transactions` | points issued/spent |
| Organizers | `organizations`, existing `organizer_stats.py`, `hand_over_stats.py` | per-organization health (already shown per org; no app-wide view) |

## What is not recorded
- Page views and navigation paths (incl. anonymous visitors, traffic sources/referrers, landing pages).
- Logins (no `last_login`/`last_seen`; failed logins not logged) → "active users" can only be approximated from write activity.
- Search query text and result clicks.
- Client-only steps: AuthSheet gate opened, form started/abandoned, take dialog opened, filter changes.
- nginx access logs deliberately drop query strings and referers, so they are not a usable source.

## Integration points
- Frontend: `src/frontend/src/app/providers.tsx` (a tracker next to `NavigationTracker` inside `AuthProvider`), `routing/NavigationTracker.tsx` (pub/sub, no subscribers), `usePathname`, with subdomain normalization via `routing/subdomains.ts`. Same-origin `/api/...` is already rewritten to the backend.
- Backend: a new `app/analytics` module (pattern `app/pages` / `app/plans`), producers through `<ctx>/infrastructure/analytics_acl.py` with a `db.add`-only append, admin reads under `/api/admin/analytics` (ADMIN row), and a public POST ingest. The ingest needs an explicit anchored PUBLIC matrix row and an nginx `limit_req` zone.
- Jobs: daily rollup + retention purge (first such job; template `media/service.py::sweep_superseded_media`).
- Admin UI: `features/admin/*Page.tsx` + `app/admin/(shell)/<x>/page.tsx` + Sidebar/MobileDrawer NavItem. There is no chart library yet. The stat-tile template is `OrganizationStatsView.tsx`.

## Cross-reference insights
- The highest-value metrics for a swapping marketplace (liquidity: listed → taken → handed over; activation: signup → first item / first take) are **already server-side**. Building a dashboard on existing data is low-risk and needs no consent.
- "What users do on the page / their moves" (the user's words) needs **client events**. That is where privacy, consent and infrastructure decisions concentrate.
- The project standards (minimal implementation, ACL boundaries, pinned statement counts) favour an in-app module over a third-party SaaS. A sidecar is still a viable alternative for page-view traffic analytics.

## Implications for design
1. A staged scope is natural: (A) KPI dashboard from existing data → (B) cookieless first-party page views/events → (C) optional consent-based identity.
2. A privacy policy page is needed regardless; it is already listed as a production prerequisite.
3. The dashboard lives in `/admin` (ADMIN only). Organizers already have their own stats.
