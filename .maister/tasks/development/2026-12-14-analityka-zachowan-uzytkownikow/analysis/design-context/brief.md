# Product Brief: Analityka zachowań użytkowników (gooo.pl)

## TL;DR
An in-app `app/analytics` module on the existing Postgres gives the admin a one-minute daily health check at `/admin/analytics` and gives any group leader per-group stats at `/groups/{id}/stats`. Data is aggregate-only, cookieless and refreshed up to yesterday. It ships in three independent stages: E1 domain KPIs + `/privacy`, E2 traffic/search/active users, E3 organizer stats. Implementation detail lives in `analysis/feature-spec.md`, which is the binding spec.

## Key Decisions
- In-app module on the existing Postgres, no external analytics stack (fits the shared VPS, native joins to groups/terms/events).
- Hybrid capture: client page-view beacon with an in-memory visit id; `login`/`signup`/`search` recorded server-side after the response, fail-open.
- Raw `analytics_events` kept 60 days; one generic `analytics_daily` facts table kept forever; 15-minute catch-up rollup per Warsaw day.
- One hand-rolled SVG/CSS admin page; per-group organizer page for any active leader plus Organization page traffic.
- No cookies, no consent banner, no per-person views; search phrases shown only from ≥ 3 visits, without digit runs or `@`.

## Open Questions / Risks
- `/privacy` wording (administrator details, legal bases, retention) needs the owner's sign-off. E2 collects nothing before it is published.
- Objections to statistics are handled manually in v1 (no in-app opt-out).
- Beacon numbers are indicative (spoofable within nginx limits); reloads and new tabs slightly inflate visits; an anonymous visit is never linked to a signup on another day.
- First retention (purge) job in the project; the first-enable backfill runs ~6.5 h in the background.
- Organizer reads must scope by led group ids in SQL (leak risk), pinned by tests.

---

## Layer 0: Core Brief

### Problem
The owner of gooo.pl cannot see whether the service grows, where people drop off, whether exchanges happen, or which pages and features are used. Organizers only see an attendee count and don't know whether their announcements work. Decisions are made by gut feeling. (Full: `analysis/problem-statement.md`.)

### Target users
- **Admin (service owner):** daily or several-times-a-week check of growth, funnel, market, search and sources; before/after comparisons.
- **Neighbourhood group organizer:** a private person, not an analyst; a few numbers per group and meeting (views vs sign-ups, where guests came from, attendance, items handed over).

### Feature overview
| Stage | What ships | Starts when |
|---|---|---|
| **E1** | `app/analytics`, `analytics_daily` + `analytics_rollup_days`, rollup over domain tables, `GET /api/admin/analytics`, `/admin/analytics` (8 KPI tiles with deltas and sparklines, weekly activation cohort funnel, market), `/privacy` page (reserved slug), `ANALYTICS_ENABLED` flag, `/admin` → `/admin/analytics` | now |
| **E2** | `analytics_events` (60 days, no IP/UA), PUBLIC `POST /api/analytics/events` (always 204, nginx zone 2 r/s burst 20, 4 KB, bot filter, 200 per visit), `PageViewTracker` (route template, landing, source/UTM), server events `login`/`signup`/`search`, purge job, sections: traffic, sources, search phrases (incl. zero-result), visit funnel, DAU/WAU/MAU | `/privacy` published |
| **E3** | `GET /api/groups/{id}/stats` + `/groups/[id]/stats` (last meeting, 90-day sums, sources with "<3 → inne", 10 meetings), „📊 Statystyki” links, „Twoja strona (90 dni)” on `/organization/stats` (also for ADMIN on the Organization page) | E2 page views tied to objects |

### Constraints
No analytics cookies or banner; aggregates only; data up to yesterday; aggregates forever, raw 60 days; up to 1,000 people/day on the shared VPS; fail-open (analytics never slows or breaks a user action); project standards (module boundaries + ACLs, authorization matrix, Alembic, lifespan jobs, Warsaw clock, pinned statement budgets).

### Success criteria
1. Admin sees within a minute whether things are better or worse than the previous period.
2. Admin sees the weakest funnel step and can compare before and after a change.
3. Organizers open their stats, including views of their meetings and page.
4. No noticeable page-speed impact; an analytics failure breaks no user action.

### Acceptance criteria (condensed; full list of 23 in `feature-spec.md` § 8.1)
- **E1:** backfill covers every day since the first signup with `analytics rollup: days=…` log lines; 8 tiles for 7/30/90 days with direction-aware colours; domain numbers equal manual SQL (SWAP counted once); 8 weekly cohorts with the weakest step highlighted; "aktywni (wg działań)" until E2; `/privacy` linked from footer and signup; flag off → "Analityka wyłączona"; rollup idempotent.
- **E2:** one `page_view` per path change (not per filter change, never `/admin*`); UTM and referrer sources appear next day; no new cookies or storage; login/signup/search recorded and still succeed when analytics fails; phrase threshold 3 and digit/`@` filter; same-visit signup counted in the visit funnel; 60-day purge keeps sums; bots and >200 per visit dropped, >2 r/s → 429.
- **E3:** any leader (with or without an Organization) sees the stats page; non-leader 403, missing/deleted group 404, no other groups' or people's data; term views count for the term and its group; Organization traffic section.
- **Non-functional:** statement budgets pinned (admin 4, group 5, Organization 7/6, rollup constant per day); existing search/login/signup query budgets unchanged; no new mypy/ruff/eslint/tsc errors.

---

## Layer 1: Persona Cards
| Persona | Goal | Journey | Entry point |
|---|---|---|---|
| Admin | Morning one-minute health check | KPI tiles → funnel → when a number drops, zero-result searches and sources | `/admin` → `/admin/analytics` |
| Group organizer | Does my announcement work? | Before/after a meeting: views vs sign-ups, sources, attendance, items handed over | „📊 Statystyki” on the group screen → `/groups/{id}/stats` |

Full cards: `analysis/personas.md`.

## Layer 2: Design Decisions
| Area | Chosen | Rejected (short) |
|---|---|---|
| 1. Architecture | 1A in-app module (1D domain-only as stage 1) | GoatCounter, Umami, domain-only as end state |
| 2. Capture | 2A hybrid + I1 in-memory visit id | client-only, server-only, `last_seen` only |
| 3. Storage & funnels | 3A raw 60 days + generic `analytics_daily` + catch-up rollup; cohort and visit funnels | typed tables, compute on read, materialized views |
| 4. Dashboard | 4A single page, hand-rolled SVG/CSS | chart library, tables only, multi-page |
| 5. Organizer stats | 5B per-group page + Organization views | org-only, all-groups page, inline strip |

Full rationale: `analysis/design-decisions.md`; alternatives and trade-off matrix: `analysis/alternatives.md`.

## Layer 3: Mockup References
Binding visual inputs for implementation (`analysis/mockups/`):
- `admin-analityka-etap-1-liczenie-historii.html`: admin page while the history backfill runs (E1).
- `admin-analityka-pe-ny-widok-etap-2.html`: full admin page with traffic, sources and search (E2).
- `organizator-statystyki-grupy-telefon.html`: group stats on a phone (E3).
- `organizator-gdzie-jest-link-statystyki.html`: placement of the „Statystyki” link (E3).
- `organizacja-nowa-sekcja-twoja-strona.html`: the „Twoja strona” section on Organization stats (E3).

---

## References
- `analysis/design-context.md`: context synthesis
- `analysis/codebase-analysis.md`: codebase analysis
- `analysis/problem-statement.md`: problem, constraints, success criteria
- `analysis/personas.md`: persona cards and journeys
- `analysis/alternatives.md` (+ `.html`): 20 alternatives in 5 areas
- `analysis/design-decisions.md` (+ `.html`): chosen direction
- `analysis/feature-spec.md` (+ `.html`): **binding implementation spec** (data model, capture, rollup, APIs, screens, privacy, deployment runbook, tests)
- `analysis/mockups/`: 5 HTML mockups
