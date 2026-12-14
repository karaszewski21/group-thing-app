# Design Decisions: Analityka zachowań użytkowników

## TL;DR
Build an in-app `app/analytics` module on the existing Postgres. Page views come from a client beacon with an in-memory visit id; login, signup and search are captured on the server, fail-open, after the response. Raw events are kept 60 days and rolled up into one generic `analytics_daily` table by a 15-minute catch-up job; domain KPIs are frozen in the same rollup. There is one hand-rolled-SVG `/admin/analytics` page and a `/groups/{id}/stats` page for any active group leader. Delivery is in three stages: domain KPIs + privacy policy, then traffic and search, then organizer stats.

## Key Decisions
- Area 1 — 1A in-app module (stage 1 = 1D domain-only) — organizer views need page views joined to terms and groups; zero extra RAM; one system.
- Area 2 — 2A hybrid capture + I1 in-memory visit id — exact signups and searches from the server, real referrers from the client, nothing written to the device.
- Area 3 — 3A raw events (60 days) + generic daily-facts table + catch-up rollup, two funnels (per visit, per weekly signup cohort over 30 days) — satisfies "aggregates forever, raw short" with no migration per metric.
- Area 4 — 4A single `/admin/analytics` page, hand-rolled SVG/CSS — one-minute morning check, no new dependency.
- Area 5 — 5B `/groups/{id}/stats` for any active leader + Organization page views in `/organization/stats`, sources under 3 visits folded into "inne" — serves private group leaders, the primary organizer persona.

## Open Questions / Risks
- Privacy policy wording (in-memory id, 60-day raw `party_id`, aggregated search phrases) needs the owner's sign-off before stage 2 collects anything.
- An anonymous visit on another day is never linked to a later signup; visit → signup is a same-visit number only.
- The public beacon can be spammed; numbers are indicative, protected by nginx `limit_req`, a body limit, a bot UA filter, a per-visit cap and JS-only capture.
- Organizer reads must scope by led group ids in SQL (leak risk).
- Search phrases can contain personal data; minimum 3 distinct people, and phrases with digit runs or `@` are dropped.
- This is the first retention (purge) job in the project.

## Selected approach
In-app `app/analytics` (1A) + hybrid capture with an in-memory visit id (2A + I1) + raw events with a generic daily-facts rollup (3A) + a single hand-rolled admin dashboard (4A) + per-group organizer stats (5B), delivered in three stages. Full alternatives and the trade-off matrix are in `analysis/alternatives.md`.

## Decisions per area
| Area | Chosen | Main reason | Rejected (short) |
|---|---|---|---|
| 1. Architecture | 1A in-app module, 1D as stage 1 | Native joins to terms, groups and events for organizer stats; no extra container | 1B GoatCounter (path-only data, two UIs), 1C Umami (heavy, visitor hash spans more than one visit), 1D as end state (misses traffic, search) |
| 2. Capture | 2A hybrid + I1 in-memory id | Authoritative signup and search counts; referrers only visible in the browser; no device storage | 2B client-only (spoofable, lost when blocked), 2C server-only (no referrers, writes on hot GETs), 2D last_seen only (superseded) |
| 3. Storage & funnels | 3A generic `analytics_daily`, raw events 60 days, catch-up job, visit + cohort funnels | Aggregates forever with no migration per metric; idempotent catch-up after downtime | 3B typed tables (heavier), 3C compute on read (breaks retention), 3D materialized views (lose purged history) |
| 4. Dashboard | 4A single page, SVG/CSS | One-minute check; no dependency | 4B chart library (dependency for 3 shapes), 4C tables only (trends unreadable), 4D multi-page (fragments the check) |
| 5. Organizer stats | 5B per-group page + Organization views | Private group leaders included; discovery from the group screen | 5A org-only (excludes leaders), 5C all-groups page (extra level), 5D inline strip (no room for sources) |

## Staging
1. **Stage 1 — domain KPIs + privacy policy:** module skeleton, `analytics_daily` + rollup over domain tables, `/admin/analytics` (tiles, deltas, sparklines, activation cohort funnel, market), `/privacy` page, `ANALYTICS_ENABLED` flag.
2. **Stage 2 — traffic, search, active users:** `analytics_events`, `POST /api/analytics/events` (PUBLIC row, nginx zone, bot filter), `PageViewTracker`, server-side login/signup/search, 60-day purge, traffic/sources/search/visit-funnel sections, DAU/WAU.
3. **Stage 3 — organizer stats:** `/groups/{id}/stats` + API, "Statystyki" links, Organization views and sources, "<3 → inne".

## Trade-offs accepted
- More custom code than a sidecar, for one system and correct organizer scoping.
- A hard reload or new tab starts a new visit (visits slightly inflated, same-visit conversion slightly understated).
- No tooltips or zoom in the first version.
- Metric names are strings in one table, guarded by a constant registry and tests.
- Data up to yesterday.
