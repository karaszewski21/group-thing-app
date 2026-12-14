# Design Alternatives: Analityka zachowań użytkowników (gooo.pl)

## TL;DR
Five decision areas, 20 alternatives in total. Recommended path:
- Build an **in-app `app/analytics` module on the existing Postgres**.
- Use a **small client page-view beacon** plus **server-side capture of login, signup and search**, with an **in-memory visit id** (no browser storage at all). The visit id is stitched to the account at signup.
- Store **raw events for 60 days** and roll them up each night, with an **idempotent catch-up job**, into **one generic daily-facts table**. Domain KPIs are read from the existing tables during the same rollup.
- Show a **single `/admin/analytics` page with hand-rolled SVG** (no chart library).
- Give **any group leader a per-group stats page**.

Ship in three stages: (1) the domain-KPI dashboard and the privacy policy, (2) traffic and search capture, (3) organizer stats.

## Key Decisions
- In-app Postgres module rather than a sidecar (Umami/GoatCounter). Organizer-scoped views need page views joined to group, term and event ids, and a sidecar's path-only data cannot provide that without a second integration.
- Hybrid capture. Page views come from the client, because only the browser sees SPA navigation and the referrer. Login, signup and search are recorded on the server, because they are authoritative there and need no client trust.
- Visit identity is a random id held in JS memory, with no sessionStorage and no cookie. Signup and Google sign-in carry it, so the visit is stitched to the account before the full-page reload.
- Raw events store the raw `party_id` for 60 days. Aggregates never carry a person key, and no API ever returns per-person rows.
- One long `analytics_daily` facts table (day, metric, scope, dimension, value), filled by a 15-minute catch-up job that rolls up every Warsaw day not yet done. It uses no cron trigger, and the purge runs in the same job.
- There are two funnels: per visit (visit → signup, same visit only) and per signup cohort (signup → first item → first reservation → hand-over, within 30 days). Both are labelled honestly in the UI.
- No chart dependency. The page uses stat tiles with week-over-week deltas, SVG sparklines and CSS funnel bars, inside the Chakra admin shell.
- Organizer stats live on `/groups/{id}/stats` for any active leader (`holds_active_leadership`, 404 before 403). Organization page views are added to the existing `/organization/stats`. Traffic-source buckets under 3 visits are folded into "inne".

## Open Questions / Risks
- **ePrivacy/PKE storage rule:** writing even a sessionStorage key can count as "storing information on the terminal". The in-memory id avoids that question, but the visit splits on hard reloads. The owner should confirm which wording the privacy policy needs.
- **The cookieless funnel ceiling is structural:** an anonymous visit days before signup is never linked to it. Visit → signup conversion is a same-visit number only.
- **Beacon abuse:** a PUBLIC POST can be spammed to inflate counts. Mitigations are nginx `limit_req`, a small body, a server-side bot UA filter, a per-visit event cap and JS-only capture, which no curl-based crawler runs. The numbers are indicative, not audited.
- **Organizer leakage:** every organizer read must scope by led group ids in SQL. Small numbers combined with a referrer could reveal an individual ("1 visit from a given Facebook group"), hence the "<3 → inne" rule.
- **First retention job in the project:** the batched purge must not lock hot tables. Raw events live in their own table, so the risk is low.
- **Search phrases may contain personal data** (names, phone numbers). The min-3-distinct-people rule handles most cases. Phrases containing digit runs or `@` are additionally dropped at rollup.
- **Hand-rolled charts can grow.** If the dashboard later needs zoom or tooltips across many series, revisit a chart library as a separate decision.

---

## Problem Reframing

### Research Question
How can gooo.pl give its owner, and in scoped form its group organizers, a daily-refreshed, aggregate-only, cookieless view of growth, funnels, the exchange market and page usage, on the existing shared VPS, without slowing or breaking any user action?

### How Might We Questions
1. HMW measure visits, sources and page usage **without cookies, persistent ids or a heavy analytics stack**?
2. HMW reuse the **~80% of KPIs already in domain tables** (reservations, ledger, swaps, attendances, wants, signups) instead of re-capturing them as events?
3. HMW know **who is active** and **what people search for** when logins and queries are not recorded today, without creating per-person histories?
4. HMW keep **daily aggregates forever** while raw data lives only 30–90 days, on a single Postgres with ~1,000 people/day?
5. HMW give the owner a **one-minute morning health check** (week over week, the weakest funnel step) with minimal frontend dependencies?
6. HMW show a **private group leader** (not an analyst) whether their announcement works, without leaking other organizers' data or identifying individual guests?

---

## Decision Area 1: Overall architecture (build vs buy for traffic analytics)

Evidence: the VPS has ~1.5–2 GB free, so ClickHouse-based tools are out (design-context). Umami/GoatCounter fit in ~100–256 MB (codebase-analysis). Organizer views need views per term, group and event (personas). The standards favour in-app modules with ACLs and minimal dependencies (INDEX: minimal-implementation, conventions). A same-origin `/api` rewrite already exists (next.config.ts).

### 1A. In-app first-party module on the existing Postgres (`app/analytics`)
A new leaf/read module, following the `app/pages` and `app/plans` pattern. It owns a raw `analytics_events` table, a daily aggregate table, a PUBLIC ingest endpoint, ADMIN and organizer reads, and the rollup/purge job. Domain KPIs are read through `infrastructure/*_acl.py` Core table references.
- **Pros:** zero extra RAM or containers. Page views can carry domain ids (term/group/event/org), so organizer stats and funnels join natively. One deploy, one backup and one auth model (matrix rows). Full control of the privacy semantics (no IP stored, no hashing tricks). Fits module-boundary tests and runbook conventions.
- **Cons:** we build the ingest, the bot filtering, the referrer/UTM parsing and the dashboard ourselves. Bespoke code needs maintenance. There is no ready-made traffic UI.
- **Effort:** M–L (the backend module is ~1.5–2 weeks across stages, the dashboard ~1 week).
- **Fit with constraints:** full. Cookieless, aggregates only, fail-open and VPS budget are all under our control.
- **Best when:** organizer scoping and domain funnels matter as much as raw traffic, which is the case here.

### 1B. Hybrid: GoatCounter sidecar for traffic, in-app SQL for domain KPIs
Run GoatCounter (a single Go binary, tens of MB of RAM) against the existing Postgres in its own database. It collects page views, referrers and campaigns through its script, served same-origin through nginx. Growth, funnels and market numbers come from in-app SQL over the domain tables.
- **Pros:** a traffic dashboard on day one. Very small footprint. Cookieless by design. Less custom ingest code.
- **Cons:** two dashboards (GoatCounter UI and `/admin`) and a second auth surface. Data is per path only: organizer views per term would need path parsing against its API, and there would be no clean join to group ownership. Its own unique-visitor heuristic, not our "one visit" definition. One more container, upgrade cycle and nginx route. Search phrases and logged-in "active user" are not covered, so those still need in-app capture.
- **Effort:** M (sidecar ops ~2–3 days, plus the in-app domain KPIs and the search/login capture anyway).
- **Fit with constraints:** memory OK, cookieless OK. Organizer scope is only partial, and "aggregates only, our retention" depends on the vendor's semantics.
- **Best when:** only the admin needs traffic, and organizer views per meeting are not required.

### 1C. Hybrid: Umami sidecar for traffic, in-app SQL for domain KPIs
Same as 1B with Umami (Node.js, Postgres-backed, ~150–256 MB). It has a richer UI (events, UTM, basic funnels in recent versions) and a share-link feature.
- **Pros:** polished UI, custom events and UTM reports out of the box, and an API.
- **Cons:** the heaviest sidecar option on a tight VPS. Its visitor hash (IP + UA + rotating salt) recognises a visitor beyond one visit, which conflicts with the "recognised only within one visit" decision unless reconfigured. It is a separate product to secure and upgrade. Organizer scoping has the same problem as 1B. Its Node runtime also competes with `web` for RAM.
- **Effort:** M.
- **Fit with constraints:** weak on the identity constraint, borderline on RAM, partial on organizer scope.
- **Best when:** there is more RAM headroom and a ready-made marketing-analytics UI is valued over integration.

### 1D. Domain-only analytics (no page-view capture at all)
Build only the SQL-over-domain-tables dashboard: signups, supply, reservations, hand-overs, attendances, wants. Do not record visits, sources or searches.
- **Pros:** smallest scope. No PUBLIC endpoint, no legal questions beyond the existing ones. Covers the market and the post-signup funnel fully.
- **Cons:** fails goal 4 (page usage, sources, search) and the organizers' "views vs sign-ups" and "where guests came from". "Active users" is only a write-activity proxy.
- **Effort:** S–M (~1 week).
- **Fit with constraints:** full, but it misses half of the goals.
- **Best when:** used as a first stage, not as the end state.

**Recommendation for Area 1: 1A (in-app module), delivered with 1D as its first stage.** The organizer persona and the funnels depend on joining page views to domain entities, which only first-party capture gives cheaply. The sidecar options save ingest code but add a container, a second UI and an identity model we cannot fully control.

---

## Decision Area 2: Event capture model (what, where, and how a visit is identified)

Evidence: not recorded today are page views, logins, search text, anonymous visits and client-only steps (codebase-analysis). The backend reads the cookie only on GET/HEAD, so a POST beacon must carry a Bearer token to be attributed (security standard). `navigator.sendBeacon` cannot set headers. `NavigationTracker` has no subscribers, and a `usePathname` effect is the robust hook (codebase-analysis). Register and Google sign-in return `party_id`, which is the stitching point. The nginx log drops referers and query strings, so it cannot serve as the source.

### 2A. Hybrid: client beacon for page views, server-side capture for login/signup/search (recommended)
- **Client:** a `PageViewTracker` beside `NavigationTracker` sends one `page_view` per route change via `fetch(..., {keepalive: true})` to `POST /api/analytics/events`, with Bearer when logged in. Payload: route template (`/[slug]/term/[termId]`), entity type + id (term/group/event/organization/item), landing flag, referrer **host only** and `utm_source/medium/campaign` on the landing view only. Paths are normalised with `internalPathname()` and query strings stripped.
- **Server:** `login`, `signup` (with method e-mail/Google) and `search` (folded phrase, mode, result total, zero-result flag) are recorded through a tiny `record_event()` exposed to producer contexts via `<ctx>/infrastructure/analytics_acl.py`. It writes in a **separate short transaction after the response** (BackgroundTasks or a fire-and-forget task with its own session and a timeout), and swallows and logs errors once, so it stays fail-open and the read-only search transaction is untouched.
- **Pros:** each fact is captured where it is authoritative. The search total and zero-result flag are exact. Logins are counted even if the tracker is blocked. The client sends only navigation context.
- **Cons:** two capture paths to test. A small coupling (an ACL file) in auth, users and search. Their boundary tests need an allowlist entry.
- **Effort:** M.
- **Fit:** full. No cookies, no IP stored, fail-open by construction.

### 2B. Everything client-side through the beacon
The tracker also sends `search` (phrase + the result count it received), `login`/`signup` and optional UI steps (AuthSheet shown, take dialog opened).
- **Pros:** one ingest path. Backend producer modules stay untouched (no ACLs in auth or search). Client-only steps (AuthSheet gate) become measurable.
- **Cons:** client-reported counts are spoofable and are lost when the beacon is blocked or the tab closes. The search phrase travels twice. It invites scope creep into UI-step tracking (more events, more privacy review).
- **Effort:** S–M.
- **Fit:** good, but data quality is weaker for the KPIs the owner cares about most (signups, searches).

### 2C. Server-side only (no client beacon)
Record a view whenever the backend serves a public read (`GET /api/public/terms/...`, `/events/...`, `/organizations/.../layout/...`, item details), plus login/signup/search in handlers.
- **Pros:** no PUBLIC write endpoint, no tracker script, cannot be blocked by ad blockers. Simplest abuse story.
- **Cons:** wrong unit. SSR anonymous reads, TanStack Query refetches and prefetches inflate or deflate counts. There is no referrer or UTM (the backend never sees the page's `document.referrer`). Panel/client-only pages have no single read per view. It puts writes on hot public GETs that are cached `s-maxage=60` for anonymous visitors, so cached hits are never counted.
- **Effort:** M.
- **Fit:** it fails "where people come from", which is a core admin and organizer goal.

### 2D. Domain tables only plus a minimal login marker
No traffic or search capture. Add `last_seen_on` (a Warsaw date) to the user profile, updated at most once a day on an authenticated request, for DAU/WAU/MAU.
- **Pros:** tiny. Gives "active users" honestly.
- **Cons:** no visits, sources, pages or searches. Effectively 1D.
- **Effort:** S.
- **Fit:** partial, best as a stage-1 add-on.

### Visit identity sub-options (applies to 2A/2B)
| Option | How | Pros | Cons |
|---|---|---|---|
| **I1. In-memory visit id (recommended)** | Random UUID in a module variable of the tracker. It lives until a full page load or a closed tab. | Writes nothing to the device, so the "storing information on the terminal" question disappears entirely. Matches "recognised only within one visit". | The visit splits on a hard reload or a new tab. Login/registration does a full reload (frontend standard), so the signup event must carry the id before the reload. |
| I2. sessionStorage key | UUID in sessionStorage, per tab. | Survives reloads within a tab. | Still device storage, so the ePrivacy/PKE wording is arguable (often treated as exempt audience measurement, but not certain). New tabs split anyway. |
| I3. Server-derived daily hash (IP + UA + daily salt) | Plausible-style. | No client storage. Survives tabs. | Processes the IP (personal data) and recognises across visits within a day, so it exceeds "one visit". The backend never reads client IPs today, and behind nginx it would need `real_ip` care. |

**Logged-in identity:** raw `party_id` in raw events, kept 60 days, needed to join visits with domain funnels and count distinct actives. It is never exposed by any API, and it never appears in aggregates. Hashing it would add ceremony without protection, because the join to domain tables needs a reversible key anyway.

**Bot filtering:** the beacon runs only in JS (most crawlers do not execute it). Add a server-side UA regex (bot/crawler/spider/preview fetchers), skip `navigator.webdriver`, cap events per visit id (e.g. 200), nginx `limit_req` with a dedicated zone and `client_max_body_size` ~4 KB. Prefetches are not counted (the tracker fires on committed navigations only).

**Recommendation for Area 2: 2A with I1.** It is the only option that gives exact search and signup data plus real referrers, while writing nothing to the device. 2D's `last_seen_on` is not needed once logged-in page views exist (DAU = distinct parties with a page view or a domain write that day).

---

## Decision Area 3: Storage, rollup, retention and funnel computation

Evidence: the user decided on daily aggregates forever, raw events for 30–90 days and data up to yesterday. There are no purge jobs yet; `media/service.py::sweep_superseded_media` and the email `_claim` are the batched SKIP LOCKED templates. APScheduler runs interval jobs only (no cron triggers yet). The stats reads pattern is `SET LOCAL statement_timeout` 5 s with pinned statement counts. Domain tables are durable, but soft deletes and account deletion change history.

### 3A. Raw events + one generic long daily-facts table (recommended)
- `analytics_events` (UUID PK, `occurred_at` naive UTC, `name`, `visit_id`, `party_id` NULL, `route`, `entity_type`/`entity_id`, `referrer_host`, `utm_*`, small allowlisted props). Indexed by `occurred_at`.
- `analytics_daily` (`day` Warsaw date, `metric`, `scope_type` site/organization/group/term/event, `scope_id` NULL, `dimension` e.g. source/route/phrase, `value` bigint), unique on the full key.
- **Rollup:** a 15-minute interval job under an advisory lock. For each Warsaw day not yet marked done (a marker row), up to yesterday, it deletes and re-inserts that day's facts in one transaction. It computes traffic metrics from raw events **and** domain KPIs (signups, items listed, reservations, hand-overs, RSVPs, attendance) from domain tables through ACLs, which freezes them as of that night. It catches up after downtime without cron.
- **Purge:** the same job deletes raw events older than 60 days in batches of 5,000 (`ctid IN (SELECT … LIMIT … FOR UPDATE SKIP LOCKED)`), logging one line.
- **Pros:** one table serves the admin, organizer scopes and every dimension. Adding a metric means no migration. Idempotent re-runs. Reads are trivially cheap (a few thousand rows a year per metric).
- **Cons:** loosely typed (metric names are strings, so a constant registry and tests are needed). Distinct counts across days (e.g. WAU) cannot be summed from daily facts and must be rolled up as their own metric (`active_7d` per day).
- **Effort:** M.
- **Fit:** full.

### 3B. Raw events + typed aggregate tables per area
`daily_traffic`, `daily_page_views(route, entity)`, `daily_sources(source)`, `daily_search(phrase)`, `daily_market`, `daily_funnel_cohort`.
- **Pros:** strong typing, natural CHECKs and readable SQL.
- **Cons:** 5–7 tables and a migration per new metric. More model, repository and test surface, which runs against the minimal-implementation standard. Organizer scope has to be repeated in each table.
- **Effort:** M–L.
- **Fit:** full, but heavier.

### 3C. Compute on read (no rollup)
The dashboard queries raw events and domain tables live, for the chosen period.
- **Pros:** no job or aggregate tables. Always consistent with the current data.
- **Cons:** contradicts "aggregates forever, raw 30–90 days" (history beyond retention is lost). Heavier admin reads on a shared DB. Organizer reads would scan raw events. History shifts as rows get soft-deleted.
- **Effort:** S–M.
- **Fit:** fails the retention decision.

### 3D. Postgres materialized views refreshed nightly
Daily views over raw events and domain tables, `REFRESH MATERIALIZED VIEW CONCURRENTLY` at night.
- **Pros:** declarative SQL and no upsert code.
- **Cons:** a view is recomputed in full from its sources, so once raw events are purged, history disappears from the view as well. That contradicts "forever" unless the view is copied into a table anyway. Refreshes get costlier over time, and each change needs a migration that recreates the view.
- **Effort:** M.
- **Fit:** fails retention on its own.

### Funnel computation (applies to 3A/3B)
| Funnel | Unit | Computation | Label in UI |
|---|---|---|---|
| Acquisition: visit → signup | **visit** (in-memory id) | Visits with a landing view that day → visits with a `signup` event in the same visit | "Rejestracje w trakcie wizyty" (same visit only) |
| Activation: signup → first item → first listing → first reservation (as taker) → first hand-over | **signup cohort** (week of signup) | Domain tables keyed by `party_id`, each step reached within 30 days | "Z osób zarejestrowanych w tygodniu X, Y% dodało rzecz w 30 dni" |
| Market | **item / reservation** | Listed, reserved, handed over per day; median hours reservation → hand-over | Daily series + median |
| Organizer | **term / group** | Views of the term or group pages (sum over visits) → RSVPs (`term_attendances`) → present → returning | Per meeting + all-time |

Cohort steps are re-computed during the rollup for cohorts younger than 30 days, then frozen. Recommendation: **3A with both funnel units, a 60-day raw retention** (inside the 30–90 band and long enough to recompute a 30-day cohort window), and a catch-up job instead of a cron trigger.

---

## Decision Area 4: Dashboard UX and chart rendering

Evidence: there is no chart library (codebase-analysis). The admin is Chakra v3 and public pages are Tailwind. The stat-tile templates are `OrganizationStatsView.tsx` and `OrganizationStatsPanel.tsx`. Success criterion 1 is "within a minute: better or worse than a week ago". Success criterion 2 is "which funnel step loses most, before/after a change". The admin pattern is `features/admin/*Page.tsx` + `app/admin/(shell)/<x>/page.tsx` + Sidebar and MobileDrawer entries.

### 4A. One `/admin/analytics` page, hand-rolled SVG/CSS (recommended)
Layout top to bottom:
1. Period picker: 7 / 30 / 90 days, always compared with the previous equal period (custom from/to optional later).
2. KPI tiles with a delta arrow and %: visits, signups, active users (DAU avg, WAU), items listed, reservations, hand-overs, median time to hand-over. Each tile has a 30-day SVG sparkline.
3. Funnels as horizontal CSS bars with step-to-step % and the weakest step highlighted (acquisition per visit, activation per cohort).
4. Market: daily listed / reserved / handed over as an SVG column chart, with the mode split GIFT/SWAP/POINTS.
5. Traffic: top landing routes, top sources (referrer host / UTM), as ranked tables with inline bars.
6. Search: top phrases and zero-result phrases (≥3 distinct people), as ranked tables.

- **Pros:** no dependency. The admin bundle stays small. Three chart primitives (sparkline, columns, bars) cover everything. Accessible tables underneath, consistent with the existing stat tiles.
- **Cons:** no hover tooltips or zoom out of the box. Axes and labels are hand-made. Some UI polish effort.
- **Effort:** M (~4–6 days).
- **Fit:** full (minimal implementation).

### 4B. Same layout with a chart library (e.g. uPlot, Chart.js or Recharts / Chakra Charts)
- **Pros:** tooltips, axes, responsive resizing and legends for free. Faster to add new chart types later.
- **Cons:** a new dependency (roughly 20–100 KB gzipped depending on the library) for 3 chart shapes. SSR care is needed (canvas libraries are client-only). Theme alignment is extra work. The standard asks for a dependency decision.
- **Effort:** S–M.
- **Fit:** acceptable (admin-only route), but against the minimal-dependency standard without a clear need.

### 4C. Numbers and tables only (no charts)
Tiles with deltas plus ranked tables. Funnels as a table with percentages.
- **Pros:** fastest, zero visual code, fully accessible.
- **Cons:** trends (is growth steady or a spike?) are hard to read. The "one-minute check" is weaker. Before/after comparison is numeric only.
- **Effort:** S.
- **Fit:** full, but weaker on success criterion 1.

### 4D. Split into several admin pages (Growth, Funnels, Market, Traffic & Search)
Separate routes under `/admin/analytics/*` with their own nav.
- **Pros:** each page focused and loading less data.
- **Cons:** breaks the morning check into several clicks. More routes, nav entries and tests. Premature at the current data volume.
- **Effort:** M–L.
- **Fit:** OK, but over-structured.

**Recommendation for Area 4: 4A.** It gives one page with one read endpoint (`GET /api/admin/analytics?period=30`, pinned statement count, `private, no-store`) and hand-rolled SVG. Revisit 4B only if interactive exploration becomes a real need.

---

## Decision Area 5: Organizer stats scope and delivery

Evidence: organizer stats exist only for Organization owners at `/organization/stats` (`organizer_stats.py`, `GET /api/organizations/mine/stats`, `OrganizationStatsView`). The persona is a private person who leads a group, possibly without an Organization, and wants a few numbers per group and meeting, discovered from group and term management screens. Membership/leadership rules are defined once in `groups/infrastructure/membership.py` (`holds_active_leadership`, `group_ids_for`). Personas also note: views vs sign-ups, sources, attendance and returns, items listed and rehomed per meeting.

### 5A. Extend only the existing `/organization/stats`
Add page views, sources and per-term rows to the Organization owner's stats.
- **Pros:** one existing page, endpoint and auth path, so the least new UI.
- **Cons:** excludes private group leaders, who are the primary organizer persona. Organization-wide numbers blur per-meeting insight.
- **Effort:** S.
- **Fit:** fails the persona decision.

### 5B. Per-group stats page for any active leader (recommended), plus organization views in the existing page
A new route, `/groups/{id}/stats`, linked as "Statystyki" from group and term management. It is backed by `GET /api/groups/{id}/stats` (new login READ matrix row, 404 if not visible, 403 if not an active leader). It shows:
- for the last meeting: page views → RSVPs → present, items listed and items rehomed at that meeting;
- all-time / last 90 days: views of the group page, returning attendees, top sources (with "<3 → inne").

Organization page views and sources are added as tiles to the existing `/organization/stats`.
- **Pros:** serves both organizer types. Authorization reuses the single membership definition. Per-meeting numbers answer "did the announcement work?". Data comes from `analytics_daily` rows scoped to group/term (cheap reads).
- **Cons:** a new route, endpoint and matrix row. The rollup must fan out page views to the group scope (term → group via the domain table).
- **Effort:** M.
- **Fit:** full.

### 5C. One "Moje statystyki" page across all groups the person leads
A single panel page listing every led group with its key numbers and an expandable per-meeting table.
- **Pros:** one entry point (Konto). Easy to compare groups.
- **Cons:** most leaders have one group, so the list adds a level. The persona's discovery path is from the group screen. A wider read means a larger statement budget.
- **Effort:** M.
- **Fit:** good, but slightly misaligned with the discovery path.

### 5D. Inline numbers on existing group and term management screens (no new page)
Add a small stats strip to the group and term organizer views (e.g. "124 wyświetleń · 18 zapisów · 12 obecnych").
- **Pros:** zero navigation, seen exactly where the organizer works.
- **Cons:** clutters management screens. No room for sources or history. Each screen gets an extra read.
- **Effort:** S–M.
- **Fit:** partial (no sources, no trends).

**Recommendation for Area 5: 5B,** optionally with 5D's single headline line on the term view later. Privacy rules: organizers see counts only, never names in a stats context (the attendee list already exists separately), and source buckets with fewer than 3 visits fold into "inne".

---

## Trade-Off Analysis

Ratings: H = favourable, M = mixed, L = unfavourable (for Risk: H = low risk).

| Alternative | Technical feasibility | User impact | Simplicity | Risk | Scalability |
|---|---|---|---|---|---|
| 1A In-app module | H (all patterns exist) | H (admin + organizers) | M | H | M–H (Postgres fine to ~10^5 events/day) |
| 1B GoatCounter hybrid | H | M (no organizer joins) | M (2 systems) | M | H |
| 1C Umami hybrid | M (RAM) | M | L | M–L (identity conflict) | H |
| 1D Domain-only | H | L–M (no traffic) | H | H | H |
| 2A Hybrid capture | H | H | M | H | H |
| 2B Client-only capture | H | M (spoofable data) | H | M | H |
| 2C Server-only capture | M | L (no sources) | M | M (writes on hot GETs) | M |
| 2D last_seen only | H | L | H | H | H |
| 3A Generic facts table | H | H | H | H | H |
| 3B Typed aggregates | H | H | M | H | H |
| 3C Compute on read | H | M | H | L (breaks retention) | L |
| 3D Materialized views | M | M | M | L (history lost) | M |
| 4A Hand-rolled SVG page | H | H | M | H | M |
| 4B Chart library | H | H | M | M (dependency) | H |
| 4C Tables only | H | M | H | H | M |
| 4D Multi-page | H | M | L | H | H |
| 5A Org stats only | H | L (excludes leaders) | H | H | M |
| 5B Per-group page | H | H | M | M (scoping) | H |
| 5C All-groups page | H | M–H | M | M | M |
| 5D Inline strip | H | M | M | H | L |

Key cross-perspective trade-offs:
- **Integration vs. off-the-shelf:** sidecars win on time-to-first-chart but lose on organizer scope and identity semantics, which the user explicitly chose.
- **Data quality vs. single path:** server-side capture of signup and search costs three small ACL files, but makes the two KPIs the owner watches most exact.
- **Device storage vs. visit continuity:** in-memory ids give up continuity across reloads to avoid any terminal-storage question.
- **Polish vs. dependencies:** hand-rolled SVG costs a few days of UI work and saves a permanent dependency.

---

## Recommended Approach

**In-app `app/analytics` (1A) + hybrid capture with an in-memory visit id (2A + I1) + raw events with a generic daily-facts rollup (3A) + a single hand-rolled admin dashboard (4A) + per-group organizer stats (5B), delivered in three stages.**

### Primary rationale
It is the only combination that answers all four goals for both audiences under the user's constraints. Organizer views need page views joined to terms and groups. "Aggregates forever, raw 60 days" needs a rollup into a table. Cookieless + one visit is satisfied most strictly by an id that never touches the device. Everything reuses existing project patterns (leaf module + ACLs, interval job + advisory lock, stats read with timeout and pinned statement count, PUBLIC row + nginx zone), so the new concepts are few.

### Staging / rollout
| Stage | Scope | Why first |
|---|---|---|
| **1. Domain KPIs + privacy policy** | `app/analytics` skeleton, `analytics_daily` + catch-up rollup over domain tables only (signups by method, items listed, reservations, hand-overs, time to hand-over, RSVPs/attendance, activation cohort funnel), `/admin/analytics` with tiles, deltas, sparklines and the cohort funnel. `/privacy` page (reserved slug on both stacks). `ANALYTICS_ENABLED` flag. | Delivers ~80% of the owner's value with no capture, no PUBLIC endpoint and no legal exposure. The privacy policy must exist before stage 2 collects anything. |
| **2. Traffic + search + active users** | `analytics_events`, `POST /api/analytics/events` (PUBLIC row 95+, nginx zone, body limit, bot filter), `PageViewTracker` (in-memory visit id, fetch keepalive + Bearer), server-side login/signup/search via ACLs (fail-open after the response), purge at 60 days, dashboard sections for traffic, sources, search and the visit funnel, DAU/WAU. | Adds what the domain tables cannot provide, once the legal page and the rollup exist. |
| **3. Organizer stats** | `/groups/{id}/stats` + `GET /api/groups/{id}/stats` (login READ row, leader check), "Statystyki" links, organization views and sources in `/organization/stats`, "<3 → inne" bucketing. | Needs the stage-2 page views with entity scopes. |

### Key trade-offs accepted
- More custom code than a sidecar, in exchange for one system and correct organizer scoping.
- Visit continuity breaks on a hard reload or a new tab, so visit counts are slightly inflated and the same-visit conversion slightly understated.
- No interactive charts (tooltips/zoom) in the first version.
- Metric names are strings in one table (guarded by a constant registry and tests) rather than typed per-area tables.
- Data is yesterday's, by design.

### Key assumptions (if wrong, revisit)
1. Volume stays around ≤1,000 people/day (≤ ~50k events/day). At 10–100× that, consider partitioning `analytics_events` by month or moving traffic to a sidecar.
2. The owner accepts that anonymous pre-signup visits on another day are never linked to the signup.
3. In-memory ids are acceptable to the owner and the privacy-policy wording. If continuity across reloads matters more, switch to I2 (sessionStorage); the change is contained in the tracker.
4. Raw `party_id` in a 60-day raw table, never exposed, is acceptable under the "aggregates only" decision (it is required to compute DAU and to join to domain funnels).
5. Three chart shapes are enough for the morning check.

### Confidence
**Medium-high.** High for 1A/3A/4A (they follow established patterns and the evidence is strong). Medium for the exact identity choice (I1 vs I2), which hinges on the owner's privacy-policy wording rather than on technical facts.

---

## Why Not Others
- **1B GoatCounter hybrid:** a great small traffic counter, but path-only data and a second UI make the organizer per-meeting view and the visit → signup stitching awkward. We would still build search, login and domain capture in-app.
- **1C Umami hybrid:** the heaviest sidecar on a tight VPS. Its cross-visit visitor hash conflicts with the "one visit" decision.
- **1D Domain-only (as end state):** misses traffic sources, page usage and search, which are goal 4 and half of the organizer goals. It is kept as stage 1.
- **2B Client-only capture:** simpler, but signup and search counts become client-reported and lost when the tracker is blocked. Those are the owner's key numbers.
- **2C Server-only capture:** cannot see referrers, UTM or SPA navigations, and it puts writes on hot, cached public GETs.
- **2D last_seen only:** superseded by logged-in page views in stage 2. It could be a stopgap if stage 2 slips.
- **3B Typed aggregate tables:** correct but heavier (several tables, a migration per metric) for the same reads.
- **3C Compute on read:** breaks "aggregates forever" once raw events are purged, and loads the shared DB on every dashboard open.
- **3D Materialized views:** a full refresh loses purged history. It still needs a copy into a table, which is just 3A with extra steps.
- **4B Chart library:** a permanent dependency for three simple shapes. Revisit if interactive exploration becomes a need.
- **4C Tables only:** trends become hard to see at a glance, which weakens success criterion 1.
- **4D Multi-page dashboard:** fragments the one-minute check, so premature.
- **5A Org stats only:** excludes private group leaders, the primary organizer persona.
- **5C All-groups page:** a good later addition for multi-group leaders, but most leaders have one group and discover stats from the group screen.
- **5D Inline strip only:** no room for sources or history. It can complement 5B later.

---

## Deferred Ideas
| Idea | Classification | Why later |
|---|---|---|
| Client-only UI step events (AuthSheet shown, take dialog opened, form abandon) | Stretch | Valuable for funnel diagnosis, but each event widens the privacy review. Add once the page-view funnel shows where to look. |
| Custom two-period comparison (arbitrary from/to vs from/to) | Stretch | Preset period vs previous period covers success criterion 2 at first. |
| Wants effectiveness panel (want → match → opened → taken) | Stretch | The data exists (`want_matches.seen_at/opened_at`), but it is not one of the four stated goals. Easy to add as metrics later. |
| Points economy and messaging engagement panels | Out of scope | Interesting health signals, but outside the stated goals. |
| E-mail/bell effectiveness (delivered → read) | Out of scope | Separate concern; Mailgun tracking is deliberately off. |
| CSV export of aggregates | Stretch | Only aggregates, so it is privacy-safe. Wait for a demonstrated need. |
| Consent-based persistent identity for cross-visit attribution | Out of scope | Explicitly ruled out by the user (no banner). |
| Partitioning `analytics_events` / moving traffic to a sidecar | Stretch | Only if volume exceeds the assumption by 10×. |
| Organizer "all my groups" overview (5C) and an inline term headline (5D) | Stretch | Complements 5B for multi-group leaders. |
| CSP header (noted missing) | Out of scope | Security hardening, adjacent to but independent of analytics. |
