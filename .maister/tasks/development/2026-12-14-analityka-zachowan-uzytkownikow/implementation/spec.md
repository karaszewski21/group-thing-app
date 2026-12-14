# Specification: Analityka zachowań użytkowników (E1 + E2 + E3)

## TL;DR
A new leaf module `app/analytics` adds three tables: `analytics_daily` and `analytics_rollup_days` (migration 0126) and `analytics_events` (0127). It also adds a 15-minute rollup and purge job, three endpoints (matrix rows 95–97) and a "traffic" field on the Organization stats. The frontend gets `/admin/analytics`, `/groups/[groupId]/stats`, `/privacy` with a new footer, a cookieless `PageViewTracker`, and „📊 Statystyki” links.
It is built from the binding `analysis/product-design/feature-spec.md` with C1–C13, K1–K9, D1–D3 and the spec audit (H1–H5, M1–M9, L1–L12) applied; departures are in "Changes vs product-design spec", audit fixes in "Audit resolution".
One switch, `ANALYTICS_ENABLED` (default false), turns everything on; the beacon is `POST /api/visits`; attendance counts on the day the list is closed. The owner fills in the `/privacy` placeholders first.
No new dependencies. The charts are hand-rolled SVG, and the 5 mockups are binding.

## Key Decisions
- One `ANALYTICS_ENABLED` switch for collection, rollup and reads (D1) — demo data, so there is nothing to gain from running E1 alone; fewer code paths and test combinations.
- Analytics has its own boundary-test pair `_ANALYTICS_IMPORTERS`, not an entry in `MODULES` (C1) — `MODULES` demands `main.py` as the only importer and forbids `app.config`.
- The advisory lock `pg_try_advisory_xact_lock` is taken inside every per-day, cohort and purge transaction (C2) — an xact lock taken once would be released at the first per-day commit.
- `record_event` runs after the response via `BackgroundTasks`, in its own session looked up as the module attribute `app.db.async_session_factory` (C12) — no statement runs before the response, and tests can patch the factory.
- The beacon writes synchronously in the module's own session, catches every error and always answers 204 (K2). The request is one `SET LOCAL` plus one `INSERT … SELECT`, with the party and Organization ids resolved by scalar subqueries.
- The „pierwsze wystawienie” funnel step also counts a person who gave an item away through a reservation, and the „Wystawione” tile is labelled approximate (D2) — listing rows are deleted on hand-over.
- The `/privacy` objection wording is honest, and an objection deletes every raw row of every visit in which the account appeared, searches included (D3, H3). There is no in-app opt-out.
- Search rows keep `visit_id` (the phrase threshold counts distinct visits; the visit funnel has no search step, so nothing else reads it), and `/privacy` does not claim phrases are unlinkable: „fraza pojawia się w statystykach dopiero, gdy wystąpi w co najmniej 3 różnych wizytach” (H3, M5, user decision).
- Attendance enters the daily facts on the Warsaw day the attendance list is **closed**, using the frozen `terms.attendance_present_count`. Group stats show per meeting the live present count while the list is open and the frozen count after close. No trailing re-roll window (H2, user decision).
- The beacon path is the neutral `POST /api/visits` everywhere (M9, user decision) — `/analytics/` paths are commonly blocked by ad blockers.
- Every run recomputes all 10 displayed activation cohorts, so a fresh deploy fills the complete ones at once (H1).
- `landing=true` only for an empty or foreign `document.referrer`; the reloads forced by login, signup and logout are continuations (M4).
- The visit id comes from `crypto.randomUUID` when present, else from a `crypto.getRandomValues` v4 fallback, and building the header never throws (H5) — dev runs on the insecure `http://lvh.me` origin.
- Analytics `infrastructure/` reads every source table through Core `table()`/`column()` references, as `app/points` does; the only imported code is the leadership rule in `app.groups.infrastructure.membership` (M3).
- Whether a day's numbers come from events or from actions is stored per day (`active_users` × `basis`). Every "before E2" null in the read APIs comes from this stored basis, because with one switch the E2 tables always exist.
- `/admin` → `adminHomePath(permissions)`: ADMIN lands on `/admin/analytics`, PLUGIN_MANAGEMENT-only staff stay on `/admin/products` (C11).

## Open Questions / Risks
- `/privacy` ships with placeholders (`[NAZWA ADMINISTRATORA]`, `[ADRES]`, `[E-MAIL]`, `[DOSTAWCA HOSTINGU]`, `[DATA OSTATNIEJ ZMIANY]`, `[OKRES]`). Production must not set `ANALYTICS_ENABLED=true` until the owner fills them in, which is a runbook gate. The legal wording is the owner's call.
- Beacon numbers are indicative: they can be spoofed within the nginx limits, some blockers may still drop the beacon despite the neutral path, and an anonymous visit never joins a signup on another day. Typed URLs and bookmarks in a new tab start a new visit.
- Phrase protection is per visit, not per person: one person can surface a phrase from 3 visits. The `/privacy` text says so honestly.
- Attendance reaches the 90-day „obecnych” only when a meeting's list closes (up to `auto_close_days`, 1–90, after the meeting); the per-meeting table shows the live count meanwhile.
- `rsvps` are dated by `term_attendances.created_at`, so a re-RSVP that reactivates a withdrawn row (0106) is not counted again (accepted, L10).
- Backfill seq-scans unindexed timestamp columns. With `MAX_DAYS_PER_RUN = 14` and a 30 s `SET LOCAL statement_timeout`, a year of history takes about 6.5 h in the background.
- The 7- and 30-day active windows, and `returning_users_30d`, for the oldest days in raw range are only partly recomputable after a `ROLLUP_VERSION` bump, because the 60-day purge removes what lies before them. This is accepted.
- nginx 429/413 and `access_log off` exist only in production (dev `next dev` rewrites straight to the backend), in two places: the stack nginx and the host vhost `deploy/host-nginx-gooo.pl.conf`. They are verified by the runbook smoke test, not by automated tests.
- `BackgroundTasks`, a Postgres advisory lock, a retention (purge) job and an unauthenticated public POST are new to the project. After implementation, suggest standards entries for them (CLAUDE.md "Standards Evolution").
- Never print secret values: no env or `.env` dumps, presence checks only. This applies to every configuration and runbook step below.

---

## Goal
Give the owner a one-minute daily health check at `/admin/analytics` and give every group leader per-group statistics at `/groups/{id}/stats`. Everything is built from aggregates only, cookieless and fail-open, so analytics never slows down or breaks a user action.

## User Stories
1. As the **admin (owner)**, I want KPI tiles for 7/30/90 days compared with the previous period, so I can tell within a minute whether things are getting better or worse.
2. As the **admin**, I want the activation and visit funnels, so I can see the weakest step and compare before and after a change.
3. As the **admin**, I want the traffic sources, landing pages, search phrases (including zero-result ones) and active users, so I know where people come from and what they cannot find.
4. As a **group leader** (with or without an Organization), I want views vs sign-ups vs attendance vs items handed over per meeting, plus guest sources, so I know whether my announcements work.
5. As an **Organization owner**, I want my page's 90-day views, visits and sources on `/organization/stats`, so I see my reach. The admin sees the same section on the public Organization page.
6. As **any visitor**, I want a clear privacy page, and I want no cookies or device storage used for statistics.

---

## Core Requirements

### E1: KPIs from existing data
- **R1** New module `src/backend/app/analytics/` with `models.py`, `schemas.py`, `domain/metrics.py` (the metric, dimension and scope registry), `domain/privacy.py` (phrase and source rules, thresholds), `application/{ingest,record,rollup,reads,visit_limiter}.py`, `infrastructure/*_acl.py`, and `router/{admin,ingest,organizer}.py`.
- **R2** Migration `0126_analytics_daily.py` creates `analytics_daily` and `analytics_rollup_days`. It has a round-trip test.
- **R3** Rollup job `_run_analytics_rollup` runs every 15 min with `max_instances=1`, always registered. With `ANALYTICS_ENABLED` it covers per-day catch-up from the first signup, at most 14 days per run, the activation cohorts and the purge; with the flag off it runs only the purge (`run_rollup(roll_up=False)`), and the purge also runs after a failed day (verification fix 1).
- **R4** `GET /api/admin/analytics?period=7|30|90` (ADMIN, row 96) with a budget of 4 statements and a 5 s timeout → 503.
- **R5** `/admin/analytics` page following `screen:admin-analytics-backfill` / `screen:admin-analytics-full`: first nav item, and the target of `/admin` for ADMIN.
- **R6** `/privacy` page, a new `PublicLayout` footer link „Prywatność”, a line under `RegisterForm`, and `privacy` reserved in 3 slug lists.
- **R7** `ANALYTICS_ENABLED` flag (default false) in config, compose and env examples, with the startup log line `analytics: enabled=…`.

### E2: Traffic, search, active users
- **R8** Migration `0127_analytics_events.py` creates `analytics_events`. It has a round-trip test.
- **R9** PUBLIC `POST /api/visits` (row 95): always 204 from the backend, bot filter, 200 events per visit, strict validation (400), fail-open.
- **R10** `PageViewTracker` plus `classifyRoute` plus in-memory `getVisitId` (`randomUUID` or a `getRandomValues` fallback), and `X-Visit-Id` on every API call (`client.ts` and 3 raw fetches in `AuthContext`); building the header never throws.
- **R11** Server events `login` (email/Google), `signup` (email/Google) and `search` (page 1, q ≥ 2 characters) written after the response, fail-open.
- **R12** Admin sections for the visit funnel, traffic (landing pages, sources, campaigns), search and active users (DAU/WAU/MAU).
- **R13** Raw events purged after 60 days, in batches. Daily sums stay.
- **R14** nginx `location = /api/visits` with its own zone (2 r/s, burst 20), `client_max_body_size 4k` and `access_log off` in the stack's `src/frontend/nginx/locations.conf`, plus a `location = /api/visits` with `access_log off` in the host vhost `deploy/host-nginx-gooo.pl.conf`.

### E3: Organizer stats
- **R15** `GET /api/groups/{group_id}/stats` (READ, row 97, directly after row 71 and before row 26): 404 → 403, budget 5, scope isolation; per-meeting attendance live while the list is open, frozen after close.
- **R16** `/groups/[groupId]/stats` page following `screen:group-stats-phone`, with links following `component:group-stats-link` (group details, the „⋯” sheet in „Moje grupy”, and the term attendee list with `#term-{id}`).
- **R17** Organization stats gain a `traffic` field, always present and nullable (budgets 6→7 owner, 5→6 admin), and the „Twoja strona (90 dni)” section following `component:organization-page-traffic`.

### Cross-cutting
- **R18** Docs and runbook: `architecture.md`, `INDEX.md`, `tech-stack.md`, `standards/frontend/data-fetching.md`, `standards/backend/models.md`, `CHANGELOG.md`, `.env.example`, both compose files, `deploy/env.prod.example` (K9) and `deploy/host-nginx-gooo.pl.conf` (H4).
- **R19** Guard tests updated in the same task group as the change that breaks them: matrix offsets (`test_matrix_emailRows_orderedAfterRows73And69`, `test_matrix_rows89to91_followRow81BeforeCatchAll`), boundaries, clock guard, Organization budgets and `STATS_KEYS`, reserved slugs ×3, route manifest, SSR safety (incl. `/admin`) and the conftest flag.

---

## Changes vs product-design spec
`feature-spec.md` stays the source for everything not listed here. The corrections below override it.

| # | feature-spec.md says | This spec says | Source |
|---|---|---|---|
| 1 | Add `analytics` to `MODULES` (§2.1, §8.2) | Own pair in `tests/test_module_boundaries.py`. `_ANALYTICS_IMPORTERS = {main.py, auth/infrastructure/analytics_acl.py, users/infrastructure/analytics_acl.py, search/infrastructure/analytics_acl.py, pages/infrastructure/analytics_acl.py}`. Outside `infrastructure/`, analytics imports only `app.core`, `app.db`, `app.config` and `app.analytics`. `infrastructure/` reads every source table (users, profiles, inventory, reservations, groups, terms, events, messaging, wants, organizations) through Core `table()`/`column()` refs, as `app/points/infrastructure/wants_acl.py` does, and imports no other module's models; the one code import is `app.groups.infrastructure.membership` (the leadership rule). `wants` and every other `MODULES` entry stay untouched | C1 + M3 |
| 2 | One `pg_try_advisory_xact_lock` per run | The lock is taken first in every day transaction, the cohort transaction and each purge batch; when it is not granted, the run stops | C2 |
| 3 | Nav in `Sidebar.tsx`/`MobileDrawer.tsx`, label „Analytics” | `components/layout/AdminNav.tsx` + `adminSections.ts`. The admin nav is Polish since the AdminV19 restyle (HEAD `35aa8ae1`), so a new first section „Przegląd” (ADMIN only) holds the item „Analityka” with the lucide `BarChart3` icon | C3 + HEAD |
| 4 | Footer link „Prywatność” | A new minimal footer component in `PublicLayout`, plus a line under `RegisterForm` | C4 (user) |
| 5 | `items_listed × mode` incl. LEND | Modes GIFT/SWAP/POINTS only | C5 |
| 6 | 404 copy via generic error | `GroupStatsNotFound(EntityNotFoundException)` overrides `args` with „Nie znaleziono grupy.” (pattern `events/service.py::EventNotFound`). 403 is `NotGroupLeader(AccessDeniedException)` with `public_message` „Statystyki widzi tylko prowadzący grupę.” | C6 |
| 7 | 503 „Statystyki chwilowo niedostępne…” | Reuse the text of `STATS_TIMED_OUT_MESSAGE` („Liczenie statystyk trwa zbyt długo. Spróbuj ponownie za chwilę.”). Move `_stats_time_limit` + constant to `app/core/stats_timeout.py` and import it from both `pages` and `analytics`; never import `app.pages` from analytics | C7 |
| 8 | No mention of nginx logs | `access_log off` in the beacon location. The privacy text says statistics store no IP/UA, and separately discloses short-lived technical server logs | C8 (user) + honesty |
| 9 | `privacy` reserved on 2 lists | 3 lists: `app/organizations/slugs.py`, `routing/reservedSlugs.ts`, `routing/subdomains.ts::SUBDOMAIN_RESERVED_LABELS` | C9 |
| 10 | "Next row number, before AUTHENTICATED" | Rows **95** (POST `/api/visits` PUBLIC) and **96** (GET admin ADMIN) directly after row 91, before the catch-all; row **97** (GET group stats `("READ",)`, no `mcp:read`) directly after row 71 and before row 26. Exact test changes in §6 | C10 + M2 + M9 |
| 11 | `/admin` → `/admin/analytics` unconditionally | `adminHomePath(permissions)` in `auth/homePath.ts`, used by `app/admin/page.tsx` (client redirect), `homePath`, `PublicLayout.tsx:60` and `OAuth2AuthorizePage.tsx:84` | C11 |
| 12 | `async_session_factory()` | `record.py` and `ingest.py` look up `app.db.async_session_factory` (module attribute) at call time. The job wrapper `_run_analytics_rollup` lives in `main.py` and uses the name `main.py` already imports, so job tests patch `main.async_session_factory` like the existing job tests | C12 + M7 |
| 13 | "Always 204" | 204 is the backend contract. nginx may answer 413/429 first, and the beacon ignores every response | C13 |
| 14 | Beacon: "one INSERT in the request transaction" | Own session inside the request (not `get_db`), `SET LOCAL statement_timeout='2s'` + one `INSERT … SELECT`; any error → one WARNING + 204 | K2 |
| 15 | `returning_attendees` missing from catalog | Not a daily metric. Computed at read time in group-stats statement 5 as **distinct people** (L9): present at a meeting of the group whose list closed in the last 90 days, and present at an earlier closed meeting of the same group | K3 + L9 |
| 16 | `GroupStatsPage` / tracker in `routing/` | `features/groups/GroupStatsView.tsx`, `features/analytics/*` | K4 |
| 17 | Add `/groups` to `PROTECTED_PREFIXES` | Already there; no change | K5 |
| 18 | `events.starts_at` convention unspecified | Naive Warsaw wall clock; bucket by `starts_at::date` like `terms.occurs_on` | K1 |
| 19 | E1 runs before E2; E2 waits for privacy approval | One switch; both migrations ship together; production stays `false` until `/privacy` is filled in | D1 |
| 20 | `first_listing` = listing row in window | Listing row in window **or** giver of a reservation reserved in window. „Wystawione” tile note „(historia przybliżona)” and a market footnote | D2 |
| 21 | Privacy item 7: „konto zostanie pominięte w zbieraniu” | „Sprzeciw zgłoś mailem — usuniemy wszystkie pojedyncze zapisy z wizyt, w których korzystano z Twojego konta, łącznie z wyszukiwaniami.” Manual removal in the runbook (every row of every visit the account appeared in) | D3 + H3 |
| 22 | E2 sections `null` "until the events table exists" | With one switch the table always exists. E2 sections (and the `visits` KPI) are null/omitted when **no day of the current period has basis `events`**. A day's basis is `events` iff that day has at least one `analytics_events` row | consequence of D1 |
| 23 | Mockup E1: "pojawią się po włączeniu etapu 2" | Copy changes to „Ruch, źródła wejść i wyszukiwanie pojawią się dzień po pierwszych zebranych wyświetleniach stron.” | consequence of D1 |
| 24 | `traffic.top_routes` = page views by route | The mockup is binding: „Najczęstsze wejścia — Strona, od której zaczęła się wizyta”. New metric `landings × route` replaces `page_views × route` (no reader). Fields `{route, landings, previous}` | mockup |
| 25 | No DAU/WAU/MAU display | The task asks for DAU/WAU/MAU, so the response gains `active: {dau, wau, mau, returning}` (last day of the period, from rows already read, +0 statements), shown as one line under „Skąd przychodzą”. `active` is null iff the E2 keys are null | task description + L7 |
| 26 | 8 activation cohorts | 10 cohorts, all 10 recomputed on every run (H1). With the strict rule (in progress while `week_start + 36 days > to`) 5–6 cohorts are always in progress, so 10 guarantees the "4 last complete cohorts" the bars sum. Statement 3 stays one statement | consistency + H1 |
| 27 | Campaign line with source/medium („grudzien (fb/post)”) | Campaign name and visits only; `utm_source`/`utm_medium` are not aggregated per campaign | minimal |
| 28 | Source = host without `www.` | Host lowercased, a leading `www.` or `m.` stripped (so `m.facebook.com` → `facebook.com`, as in the mockups). `utm_source` lowercased | mockup |
| 29 | Group stats: views null "before E2" | Per-term `views`/`visits` are null for meetings dated before tracking began (first day with basis `events`). The 90-day `views`/`visits`/`sources_90d` are null until tracking began. Derived in statement 5, so the budget stays 5 | consequence of D1 |
| 30 | Mockup rows „gooo – szukaj” (group sources), „fb (kampania)” (admin sources), badge „nowe” (Organization section) | Illustrative only. Own-domain referrers are never a source, utm-derived sources carry no marker, and no „nowe” badge ships | spec rules |
| 31 | Group hint example shows 14 % | The hint rule stays „< 10 % zapisów z wyświetleń” or „< 50 % obecnych z zapisanych” (mockup annotation). The 14 % in the mockup is illustrative. The hint copy includes the percentage, as in the mockup | mockup annotation |
| 32 | Market chart: all days | The chart shows the most recent 15 days of the period: „Dziennie, ostatnie 15 z {N} dni” (for 7 days: „Dziennie, ostatnie 7 dni”). The API still returns the full period | mockup |
| 33 | Beacon `POST /api/analytics/events` | `POST /api/visits` in the matrix, both nginx files, `api/analytics.ts`, tests, `/privacy` and the runbook; the nginx zone keeps the name `analytics_events` | M9 (user) |
| 34 | `attended` = presence marked on the meeting day | Group-scope `attended` = `terms.attendance_present_count`, dated by the Warsaw day of `terms.attendance_closed_at`; no term-scope `attended` row. Per meeting, group stats read the live present count while the list is open and the frozen count after close | H2 (user) |
| 35 | Privacy: phrases „bez powiązania z kontem”, „co najmniej 3 osoby” | Phrases are kept with the visit id for up to 60 days; „fraza pojawia się w statystykach dopiero, gdy wystąpi w co najmniej 3 różnych wizytach”; an objection deletes every raw row of every visit in which the account appeared | H3 + M5 (user) |
| 36 | Host nginx not mentioned | `deploy/host-nginx-gooo.pl.conf` gains `location = /api/visits` with `access_log off` | H4 |
| 37 | `crypto.randomUUID()` | `randomUUID` if present, else a v4 UUID from `crypto.getRandomValues`; header building wrapped so it never throws | H5 |
| 38 | Terms: „last 10 past live terms” with `title` | `circle_group_id = :g AND occurs_on < local_now()` (terms are never deleted); no `title`; new `attendance_closed` flag per term | M1 + H2 |
| 39 | First send per module life is the landing | `landing=true` only on the first send **and** an empty or foreign-host referrer; own-host referrer = continuation (no source, no UTM) | M4 |
| 40 | Number types unspecified | Counters JSON `int`; `handover_hours_p50` and `delta_pct` JSON `float` (1 decimal) or `null` | M6 |
| 41 | `/admin` client redirect | `"use client"` page: `<ClientOnly><AuthGuard><AdminHomeRedirect/></AuthGuard></ClientOnly>` with `<Navigate to={adminHomePath(permissions)} replace />` | M8 |
| 42 | Link „📊 Statystyki” after „＋ Nowe spotkanie” | After „Edytuj” inside `organizerActions` (rendered only when `leads`) | L1 |
| 43 | Visit funnel steps in order | Steps counted independently („co najmniej raz w wizycie”); `signup` may exceed `auth_view` (in-page `AuthSheet`, Google). Caption says so | L12 |

---

## Visual Design
Mockups in `analysis/design-context/` are binding inputs — implementation-planner will attach `Visual References` to UI task groups. Fidelity: high (rendered HTML). Copy is binding except where rows 23, 25, 27 and 30–32 above say otherwise. Colours come from the existing Tailwind tokens of the AdminV19 admin and of the panel, not from the mockup's inline hex values.

| ID | Mockup | Requirements |
|---|---|---|
| `screen:admin-analytics-backfill` | `mockups/admin-analityka-etap-1-liczenie-historii.html` | R4, R5 |
| `screen:admin-analytics-full` | `mockups/admin-analityka-pe-ny-widok-etap-2.html` | R4, R5, R12 |
| `screen:group-stats-phone` | `mockups/organizator-statystyki-grupy-telefon.html` | R15, R16 |
| `component:group-stats-link` | `mockups/organizator-gdzie-jest-link-statystyki.html` | R16 |
| `component:organization-page-traffic` | `mockups/organizacja-nowa-sekcja-twoja-strona.html` | R17 |

**`screen:admin-analytics-backfill` and `screen:admin-analytics-full`**, top to bottom:
1. **Header.** `AdminPageHeader` title „Analityka”, with a period switch (`AdminFilterChips`, pressed toggles with `aria-pressed` in a labelled `role="group"`, label „Okres”, options „7 dni | 30 dni | 90 dni”, default 30). Subtitle „Dane do {to, D MMMM YYYY} · przeliczone {dziś|D MMM} o {HH:mm}”, plus „ · porównanie z {previous_from} – {previous_to}” when data exists.
2. **Backfill banner** while `done_days < total_days`: „⏳ Liczymy historię: {done} z {total} dni. Starsze okresy uzupełnią się w ciągu kilku godzin.”
3. **KPI grid** (2 columns on a phone, 4 on desktop). Tiles in order: Wizyty (only with events basis), Rejestracje, Aktywni (7 dni) — „Aktywni (7 dni, wg działań)” when `active_basis = actions` —, Wystawione rzeczy (note „(historia przybliżona)”), Rezerwacje, Przekazania, Mediana czasu przekazania (note „(mniej = lepiej)”, value „{n} h”), Anulowane rezerwacje (note „(mniej = lepiej)”). Each tile shows the value, „▲/▼ {x,y}%” coloured by `better` (green = better, red = worse, „—” when `delta_pct` is null), „vs poprzednie {N} dni”, and a `Sparkline`.
4. **Lejek aktywacji** (`FunnelBars`). Intro: „Z osób zarejestrowanych w ostatnich 4 pełnych tygodniach: ile w ciągu 30 dni od rejestracji doszło do kolejnego kroku.” Bars: Rejestracja / Pierwsza dodana rzecz / Pierwsza wystawiona / Pierwsza rezerwacja / Pierwsze przekazanie, each „{n} · {pct}%”. Between steps „↓ −{drop}%”. The largest drop gets „· Najwięcej osób odpada tutaj” and highlight styling. Then a table with columns Tydzień rejestracji | Rejestracje | Rzecz | Wystawiona | Rezerwacja | Przekazanie (week as „3–9 lis”, percentages vs signup, a „w toku” pill), and the footnote „„w toku” – 30 dni od rejestracji jeszcze nie minęło, liczby mogą wzrosnąć.”
5. **Lejek wizyty** (events basis only). Caption „Liczone w ramach jednej wizyty – wizyta z innego dnia nie łączy się z późniejszą rejestracją. Kroki liczymy niezależnie, więc rejestracji bywa więcej niż wejść na logowanie.” Two columns, „Ostatnie {N} dni” and „Poprzednie {N} dni”, each with the steps Wejścia / Rzecz / spotkanie / Logowanie / rejestracja / Rejestracja.
6. **Rynek wymian.** Subtitle „Dziennie, ostatnie 15 z {N} dni.”, legend Wystawione / Zarezerwowane / Przekazane, `ColumnChart` with 3 bars per day. Table Tryb | Wystawione | Przekazane with rows Oddam / Wymienię / Za punkty; SWAP hand-overs read „{n} wymian” (pluralised). Footnote (D2): „Wystawione liczymy z aktualnych ofert — rzeczy już przekazane mogą nie być ujęte w starszych dniach.” In the backfill state the empty-state line from row 23 sits below.
7. **Najczęstsze wejścia** (events basis): „Strona, od której zaczęła się wizyta.” Columns Strona | Wejścia | Zmiana; „nowe” when `previous = 0`. Route labels from `features/analytics/metrics.ts`: `/` Strona główna, `/search` Wyszukiwarka, `/[slug]/product/[id]` Strona rzeczy, `/[slug]/group/[id]/term/[id]` Spotkanie, `/[slug]/group/[id]` Grupa, `/[slug]/event/[id]` Wydarzenie, `/[slug]` Strona organizacji, `/login` Logowanie; any other route shows its template.
8. **Skąd przychodzą** beside it: „Źródła z mniej niż 3 wizytami łączymy w „inne”.” Columns Źródło | Wizyty, with an inline bar. `bezposrednio` is shown as „bezpośrednio”. Below: „Kampanie: {name} {visits} · …” when there are any, and the active-users line „Aktywni wczoraj: {dau} · w 7 dni: {wau} · w 30 dni: {mau} · powracający: {returning}”.
9. **Wyszukiwanie**: tiles „Wyszukiwania {total}” and „Bez wyników {pct}%”, lists „Najczęściej szukane” and „Szukane bez wyników” ({phrase} {count}), and the footnote „Fraza pojawia się w statystykach dopiero, gdy wystąpi w co najmniej 3 różnych wizytach. Frazy z ciągami cyfr albo „@” są pomijane.”
10. **Other states**: loading (skeletons), error (problem message plus a retry button), disabled („Analityka wyłączona — zbieranie i przeliczanie statystyk jest wyłączone na tym serwerze.”), and no data yet (`computed_at` null: „Pierwsze liczby pojawią się po pierwszym przeliczeniu (do 15 minut).”).

**`screen:group-stats-phone`** (Tailwind, phone first, like `OrganizationStatsView`):
1. A back link „← {nazwa grupy}” to the group details page. Title „Statystyki”, subtitle „{nazwa grupy} · dane do wczoraj”.
2. Card „Ostatnie spotkanie · {dzień tygodnia skrót}. {D MMMM}” with 4 number tiles: „{views} obejrzało”, „{rsvps} zapisało się”, „{attended} przyszło”, „{handovers} rzeczy znalazły dom” (pluralised). „przyszło” is the live present count while the attendance list is open and the frozen count after close. Below it, at most one hint, the first that matches: „💡 Dużo osób ogląda, mało się zapisuje ({pct}%). Może warto doprecyzować opis spotkania, np. co będzie można przynieść?” when views > 0 and rsvps/views < 10 %; otherwise „💡 Sporo zapisanych nie przychodzi ({pct}% obecnych). Przypomnienie dzień wcześniej może pomóc.” only when the meeting's list is closed (`attendance_closed`), rsvps > 0 and attended/rsvps < 50 % — an open list may simply not be ticked yet. When views is null, the views tile and the first hint are hidden.
3. „Ostatnie 90 dni” tiles: „{views} wyświetleń”, „{rsvps} zapisów”, „{attended} obecnych”, „{returning} powracających”, „{handovers} rzeczy znalazło nowy dom” (all pluralised; views hidden when null). „obecnych” sums the frozen counts of meetings whose list closed in the 90 days; „powracających” counts distinct people present at such a meeting who were also present at an earlier closed meeting of the group.
4. „Skąd przychodzą goście”: a list with bars, and the footnote „Źródło to strona, z której ktoś kliknął link do Twojej grupy lub spotkania. Pojedyncze wejścia łączymy w „inne”.” Hidden when `sources_90d` is null or empty.
5. „Poprzednie spotkania” table: Data | Obejrzało | Zapisy | Przyszło | Przekazane, at most 10 rows; „Przyszło” follows the same live/frozen rule. Each row has `id="term-{id}"`, and the row matching the URL hash is scrolled into view and highlighted. Null views show „—”.
6. States: loading; 404 → the facade's `notFound()`; 403 → the backend message plus a link back to „Moje grupy”; disabled („Statystyki są chwilowo wyłączone.”); no data yet („Statystyki liczymy raz na dobę. Wróć jutro.”); no past meeting („Ta grupa nie miała jeszcze spotkań.” — the 90-day block still shows).

**`component:group-stats-link`**:
- On `GroupDetailsPage`, inside `organizerActions` (rendered only when `leads`), after „Edytuj”: a button-styled link „📊 Statystyki” → `groupStatsPath(groupId)`.
- In the `GroupsView` „⋯” action sheet for led groups: „📊 Statystyki”.
- On `TermAttendeesPage`, organizer view only, below the attendance list card: „📊 Statystyki tego spotkania →” → `groupStatsPath(groupId) + "#term-{termId}"`.
- None of these links is shown to non-leaders.

**`component:organization-page-traffic`**: a section „Twoja strona (90 dni)” after the existing tiles in `OrganizationStatsView` and `OrganizationStatsPanel`. It has two tiles in the existing tile style, „{page_views_90d} wyświetleń strony” and „{visits_90d} wizyt”, then the list „Skąd przychodzą odwiedzający” (source and count). Hidden when `traffic` is null.

**Accessibility (all charts):** every chart is a `<figure>` with a `<figcaption>`, the SVG is `aria-hidden`, and the same data is in an `sr-only` table. Arrows carry text for screen readers („wzrost o 15,9%”). Contrast is ≥ 4.5:1. Numbers use `Intl.NumberFormat('pl-PL')` and dates use `utils/dayjs.ts`.

---

## Reusable Components

### Existing Code to Leverage
| Need | Reuse | Path |
|---|---|---|
| Job wrapper (own session, conflict WARNING, `logger.exception`, never raise), flag-gated `add_job(..., max_instances=1)` | `_run_email_send`, scheduler block | `src/backend/app/main.py` (≈174–193, 321–341) |
| Summary log only when there was work | `_run_embedding_reconcile` style | `src/backend/app/main.py` |
| 5 s stats timeout → 503 | `_stats_time_limit`, `STATS_TIMED_OUT_MESSAGE` (moved to `app/core/stats_timeout.py`) | `src/backend/app/pages/application/account_reads.py:39, 93–104` |
| Admin router + ADMIN dependency | plans admin router | `src/backend/app/plans/router.py` |
| In-memory limiter with hourly clearing, autouse reset | `send_limiter`, `join_code_limiter` | `src/backend/app/messaging/application/send_limiter.py`, `tests/conftest.py` (≈163–180) |
| Batched purge `FOR UPDATE SKIP LOCKED` | `sweep_superseded_media` | `src/backend/app/media/service.py` (≈188–222) |
| Optional principal (never 401) | `OptionalPrincipal` | `src/backend/app/core/_auth/principal.py:35–64` |
| Leadership rule | `holds_active_leadership(party_or_column, group_id)` | `src/backend/app/groups/infrastructure/membership.py:91` |
| Reading another module's table without importing it | Core `table()`/`column()` refs | `src/backend/app/points/infrastructure/wants_acl.py:9` |
| Frozen attendance at close | `terms.attendance_closed_at`, `terms.attendance_present_count` (set together at close; organizers excluded) | `src/backend/app/groups/application/attendance_points.py:250-252`, `src/backend/app/groups/models.py:358-360` |
| Polish 404/403 | `EventNotFound` (`args` override), `AccessDeniedException.public_message` | `src/backend/app/events/service.py:65–78`, `src/backend/app/core/errors.py` |
| Warsaw clock | `local_now`, `local_to_utc`, `utc_to_local` (+ new `day_bounds_utc`) | `src/backend/app/core/clock.py` |
| Folding search phrases | SQL `fold_pl()` (migration 0087) | DB function |
| Personalised cache headers | `private, no-store` on Organization stats routes | `src/backend/app/pages/router/account.py` |
| Migration template / round-trip test | `0124_chat_safety_tables.py`, `tests/test_chat_safety_migration.py` | `src/backend/alembic/versions/`, `src/backend/tests/` |
| Statement budgets | `count_queries(engine)` | `src/backend/tests/conftest.py` (≈114–129) |
| Job test with patched `main.async_session_factory` + caplog | `tests/test_email_config.py` (≈257–310, patch at :271), `tests/test_wants_embeddings.py` (≈385–443, patch at :398) | `src/backend/tests/` |
| Admin page skeleton | `AdminGroupsPage`, `AdminPageHeader`, `AdminFilterChips`, `AdminTable`, `EmptyState`, `Skeleton` | `src/frontend/src/features/admin/`, `src/frontend/src/components/shared/` |
| Admin hook/api shape | `useAdminChatBans`, `useModerationGroups` (`placeholderData` on param change), `api/adminChat.ts` | `src/frontend/src/hooks/`, `src/frontend/src/api/` |
| Stats tiles (panel) | `OrganizationStatsView`, `OrganizationStatsPanel` | `src/frontend/src/features/account/`, `src/frontend/src/features/organization-public/` |
| Static public info page | `app/(public)/about/points/page.tsx` + `AboutPointsView` | `src/frontend/src/app/(public)/about/points/`, `src/frontend/src/features/points/` |
| Null-render global tracker in providers | `NavigationTracker` | `src/frontend/src/routing/NavigationTracker.tsx`, `src/frontend/src/app/providers.tsx` |
| Internal (host-normalised) path | `useAppPathname()` from the routing facade (already returns the internal path) | `src/frontend/src/routing/navigation.tsx:176-178` |
| Client-only + auth wrapper for `/admin` | `ClientOnly`, `AuthGuard`, `Navigate` | `src/frontend/src/routing/ClientOnly.tsx`, `src/frontend/src/auth/AuthGuard.tsx`, `src/frontend/src/routing/navigation.tsx:148-157`, pattern `app/admin/(shell)/layout.tsx:9-19` |
| Imperative, non-query API call | `getGoogleNonce` exception | `src/frontend/src/api/auth.ts` |
| Token read | `readStoredToken` | `src/frontend/src/auth/session.ts` |
| Pluralisation / dates | `pluralPl`, `dayjs` | `src/frontend/src/utils/plural.ts`, `src/frontend/src/utils/dayjs.ts` |
| Route inventory for `classifyRoute` tests | `test/appRoutes.ts` | `src/frontend/src/test/` |

### New Components Required
| New | Why reuse is not possible |
|---|---|
| `app/analytics` (models, rollup, reads, ingest, record, ACLs, 3 routers) | No analytics storage, ingest or aggregation exists |
| `analytics_daily`, `analytics_rollup_days`, `analytics_events` (plain `Base`, documented exception) | Immutable daily facts are deleted and reinserted, never edited, so `BaseEntity` versioning does not apply. Raw events need no FK so account deletion is never blocked |
| `app/core/stats_timeout.py` | `_stats_time_limit` must be shared without analytics importing `app.pages` |
| `clock.day_bounds_utc(day)` | No Warsaw day-to-UTC bounds helper exists, and DST correctness is needed |
| `analytics/application/visit_limiter.py` | The per-visit cap is keyed by `visit_id`, unlike existing limiters keyed by party |
| `auth`/`users`/`search`/`pages` `infrastructure/analytics_acl.py` | Module-boundary rule: producers reach analytics only through their own ACL |
| Frontend `features/analytics/{visit.ts, routeTemplate.ts, PageViewTracker.tsx, metrics.ts, charts/Sparkline.tsx, charts/ColumnChart.tsx, charts/FunnelBars.tsx}` | No tracker and no chart library; hand-rolled SVG by decision |
| `features/admin/AnalyticsPage.tsx` + `analyticsViewState.ts`, `hooks/useAdminAnalytics.ts`, `api/analytics.ts` | New screen and endpoint |
| `features/groups/GroupStatsView.tsx` + `groupStatsViewState.ts`, `hooks/useGroupStats.ts`, `getGroupStats` in `api/groups.ts` | New screen and endpoint |
| `features/privacy/PrivacyView.tsx`, `components/layout/SiteFooter.tsx` | No privacy page and no footer exist |

---

## Technical Approach

### 1. Data model and migrations
**`analytics_daily`** (0126). Columns: `id` UUID PK (`gen_random_uuid()`, `pk_analytics_daily`), `day` DATE, `metric` VARCHAR(48), `scope_type` VARCHAR(16), `scope_id` UUID NULL, `dimension` VARCHAR(24) NOT NULL DEFAULT `''`, `dim_value` VARCHAR(120) NOT NULL DEFAULT `''`, `value` NUMERIC(14,2), `created_at` naive UTC. Constraints:
- `uq_analytics_daily_key` UNIQUE (`day`, `metric`, `scope_type`, `scope_id`, `dimension`, `dim_value`) NULLS NOT DISTINCT.
- `ck_analytics_daily_scope`: `(scope_type = 'site') = (scope_id IS NULL)`.
- `ck_analytics_daily_scope_type`: IN (`site`, `organization`, `group`, `term`, `event`).
- `ix_analytics_daily_scope_metric_day` (`scope_type`, `scope_id`, `metric`, `day`).

`scope_id` has no FK.

**`analytics_rollup_days`** (0126): `day` DATE PK (`pk_analytics_rollup_days`), `computed_at` naive UTC, `version` SMALLINT.

**`analytics_events`** (0127). Columns: `id` UUID PK, `occurred_at` naive UTC, `name` VARCHAR(16) with `ck_analytics_events_name` IN (`page_view`, `login`, `signup`, `search`), `visit_id` UUID NULL, `party_id` UUID NULL (no FK), `route` VARCHAR(120) NULL, `entity_type` VARCHAR(16) NULL (`item`/`term`/`group`/`event`/`organization`/`party`), `entity_id` UUID NULL with `ck_analytics_events_entity` (both or neither), `landing` BOOLEAN NOT NULL DEFAULT false, `source` VARCHAR(120) NULL, `utm_source`/`utm_medium`/`utm_campaign` VARCHAR(80) NULL, `props` JSONB NULL (allowlisted: search `{phrase ≤60, mode, total}`, login/signup `{method}`). Index `ix_analytics_events_occurred_at`. No IP, user agent, full URL, name, e-mail or token, ever.

**Migrations:**
- Both migrations follow the `0124` template (explicit names, `SET LOCAL lock_timeout = '5s'`; empty new tables, no locks on existing ones).
- Downgrades are unguarded and lossy: 0127 drops the raw events, 0126 drops the aggregates.
- Each has a downgrade → upgrade-head pytest that restores head in `finally` and calls `engine.dispose()`.
- Models live on plain `Base` with a docstring stating the exception (`standards/backend/models.md` updated).

### 2. Metric registry (`domain/metrics.py`)
These are the codes from feature-spec §1.3, with these corrections:
- `items_listed × mode` covers GIFT/SWAP/POINTS only.
- `landings × route` is added; `page_views × route` is removed.
- `returning_attendees` is not a daily metric; group stats compute it at read time (L9).
- `attended` exists only for group scope and is dated by the day the attendance list closed (H2).
- `active_users` gains `dimension='basis'` rows (`actions`/`events`, value 1).

The registry holds the 8 KPI codes in display order, their `better` direction (`down` for `handover_hours_p50` and `reservations_cancelled`), how each aggregates over a period (sum / last day / weighted mean), and the domain vs event classification. A test asserts every registered code is produced by the rollup and every read code is registered.

### 3. Capture
**Beacon (browser).**
- `features/analytics/visit.ts`: `getVisitId()` returns a lazily generated UUID kept in a module variable: `crypto.randomUUID()` when the function exists (secure contexts only), otherwise a v4 UUID built from `crypto.getRandomValues(new Uint8Array(16))` (version and variant bits set), which works on the insecure dev origin `http://lvh.me:5173`/`:5174`. When neither exists, it returns null and no header is sent. No storage, no cookies.
- `visitHeaders()` (same module) returns `{"X-Visit-Id": id}` or `{}` inside a `try/catch`, so header building can never throw from `client.ts` or `AuthContext`.
- `routeTemplate.ts`: `classifyRoute(internalPath)` → `{route, entityType, entityId, entitySlug} | null`, mapping per feature-spec §3.1. The path is lowercased first; UUID segments → `[id]`; a first segment that is not a reserved slug → `[slug]`; any other segment not in the §3.1 table (2nd and later, non-reserved, non-UUID) → `[x]`. Every result matches the backend regex `^/[a-z0-9\[\]/_-]*$`, so the tracker never sends a body that would 400 (L5).
- `PageViewTracker.tsx`: mounted in `providers.tsx` next to `<NavigationTracker />` inside `AuthProvider`; renders null. A `useEffect` keyed on `useAppPathname()` (already the internal path, L6) sends one page view per path change. It skips `/admin*`, `/plugins*` and `navigator.webdriver`.
- Landing (M4): only the first send per module life can be a landing, and only when `document.referrer` is empty or its host is foreign (not the `APP_PUBLIC_BASE_URL` host, its subdomains or `location.host`). Then it carries `landing=true`, the referrer and the UTM parameters from the current URL. With an own-host referrer — the full page loads after login, signup and logout, links opened in a new tab — the send is a continuation: `landing=false`, no referrer, no UTM.
- `api/analytics.ts::sendPageView` is a raw `fetch("/api/visits", {method: "POST", keepalive: true})` with a Bearer token when a session exists, plus `visitHeaders()`. It is never `api.post`, because the 401 handler would clear the session. Every response and error is ignored.
- `api/client.ts` spreads `visitHeaders()` into every request in the browser. `auth/AuthContext.tsx` does the same for the login, register and Google raw fetches.
- Nothing calls `getVisitId` during render.

**Ingest (server)**, `router/ingest.py`, `POST /api/visits`, row 95 PUBLIC:
- Optional principal from Bearer; an invalid token makes the caller anonymous (the cookie is never read on POST).
- When the flag is off: 204 without touching the DB.
- Pydantic validation (400 through the project handler):
  - `name == "page_view"`;
  - UUIDs valid, and `visit_id` required;
  - `route` ≤ 120 characters, matching `^/[a-z0-9\[\]/_-]*$`;
  - `entity_type` allowlisted;
  - `entity_slug` ≤ 64 characters, only with `organization` and a null `entity_id`;
  - UTM fields ≤ 80 characters with no control characters;
  - `referrer` ≤ 500 characters;
  - `referrer` and the UTM fields are ignored unless `landing=true`;
  - unknown fields → 400.
- Silent drops (still 204) for an empty user agent or one matching `BOT_UA_PATTERN`, and for more than `PER_VISIT_EVENT_CAP = 200` per `visit_id` in the process (the counter is cleared hourly).
- Source: `utm_source` (lowercased), otherwise the referrer host (lowercased, leading `www.`/`m.` stripped). Own hosts give null: the `APP_PUBLIC_BASE_URL` host, its subdomains and the request's own host.
- Write: the module's own session via `app.db.async_session_factory`, `SET LOCAL statement_timeout='2s'`, then one `INSERT … SELECT`. `party_id` comes from a scalar subquery by principal username (through `infrastructure/users_acl.py`). The Organization id comes from a scalar subquery by `lower(slug)` (through `organizations_acl.py`); when the slug is unknown, `entity_type` and `entity_id` are both null.
- Any exception: one `logger.warning("analytics ingest failed: %s", type)` and 204. The response is always 204 with `Cache-Control: no-store`.

**Server events.** `application/record.py::record_event(background_tasks, name, *, party_id, visit_id, props)` does nothing when the flag is off. Otherwise it schedules a task that opens `app.db.async_session_factory()`, sets `statement_timeout='2s'`, inserts and commits, and turns any exception into one WARNING. Producers call it only through their ACL, from routers (never from `bootstrap_person_account`, whose retry loop would double-count). `visit_id` comes from `X-Visit-Id`; an invalid value becomes None. The producers:

| Router | When | Event, props |
|---|---|---|
| `auth/router.py` `/api/auth/login` | success | `login {method: EMAIL}`, `party_id` = profile party |
| `auth/router.py` `/api/auth/google` | 200 | `login {method: GOOGLE}` |
| `auth/router.py` `/api/auth/google` | 201 `created` | `signup {method: GOOGLE}` |
| `users/router.py` `/api/auth/register` | success | `signup {method: EMAIL}` |
| `search/router/search.py` | success, `page == 1`, non-blank `q` (≥ 2 characters after trim) | `search {phrase: q.strip()[:60], mode, total}`, `party_id = None` |

### 4. Rollup and purge (`application/rollup.py::run_rollup(db, *, today)`)
- `today = clock.local_now().date()`, and every day `d` is bounded by `clock.day_bounds_utc(d)`, which is DST-correct. Naive Warsaw columns (`terms.occurs_on`, `events.starts_at`) are bucketed by `::date` without conversion (K1).
- **Days to do:** from `start_day` (Warsaw date of the oldest `user_profiles.created_at` with `account_user_id IS NOT NULL`) to `today - 1`, where the marker is missing or `version < ROLLUP_VERSION`. Oldest first, at most `MAX_DAYS_PER_RUN = 14`.
- **Per day, one transaction:**
  1. Lock: when it is not granted, the run ends.
  2. `SET LOCAL statement_timeout='30s'`.
  3. Delete the computed metrics for `d`, all scopes.
  4. Run the constant series of `INSERT … SELECT` statements (one per metric group, non-zero rows only).
  5. Upsert the marker, then commit.

  Event metrics and `active_users*` are in the computed set only when `d >= today - RAW_RETENTION_DAYS`. Exception: on a day out of raw range whose stored basis is not `events`, the action-based `active_users*` are (re)computed, so first-time backfill fills them and old event-based counts are never overwritten.
- **Domain sources** (via `infrastructure/*_acl.py`, Core `table()`/`column()` refs only, no other module's models — M3) follow feature-spec §4.2:
  - users are mapped to parties via `user_profiles.account_user_id`;
  - a hand-over is a FULFILLED reservation, dated by `inventory_transactions.occurred_at` through `inventory_entries.reservation_id`;
  - a SWAP is counted once (the leg without `paired_reservation_id`, or the one with the smaller id);
  - `handover_hours_p50` is `percentile_cont(0.5)`;
  - `rsvps` excludes rows withdrawn the same day;
  - `attended` (group scope only) is the sum of `terms.attendance_present_count` over the group's terms whose `attendance_closed_at` (naive UTC) falls inside `day_bounds_utc(d)`. The count is frozen at close (`attendance_points.py:250-252`, organizers excluded), so a closed day is final. Meetings whose list is still open are not in any day yet; no trailing re-roll window (H2).
- **Basis:** `active_users` basis is `events` iff day `d` has at least one `analytics_events` row. Then the active users are distinct `party_id` with `page_view` or `login`. Otherwise the basis is `actions`: distinct parties with an item added, a reservation (taker or giver), an RSVP, an event signup, a message or a want that day. The 7- and 30-day windows and `returning_users_30d` follow the same basis.
- **Event metrics** (feature-spec §4.3):
  - `page_views`, `visits`;
  - `landings × source` (null → `bezposrednio`), `landings × utm_campaign`, `landings × route`;
  - `searches`, `searches_zero`;
  - `search_phrase` / `search_phrase_zero`: `fold_pl` in SQL, ≥ 3 distinct visits, no `[0-9]{3}`, no `@`, ≤ 60 characters, top 50 per metric per day;
  - `funnel_visit` steps `landing`/`content_view`/`auth_view`/`signup`, for the same `visit_id` that landed on `d`. Each step is counted independently („co najmniej raz w wizycie”, L12), so `signup` can exceed `auth_view`.
- **Organizer scopes** (feature-spec §4.5):
  - term, group, event and organization `page_views`/`visits`/`landings × source`;
  - term views also count for their group;
  - term `rsvps`/`reservations_created`/`handovers` (via `reservations.term_id`);
  - group = the sum over its terms, plus `attended` by close day (above);
  - event `event_signups`/`handovers` (via `reservations.event_id`).
- **Activation cohorts:** once per run, after the days, in their own locked transaction with `SET LOCAL statement_timeout='30s'`. Recompute **all 10 displayed** weekly cohorts, `week_start ≥ monday(today − 1) − 9 weeks`, in one statement (H1), so a fresh deploy fills the complete ones on its first run (`day` = Monday, `metric='funnel_activation'`, `dimension='step'`). The steps are `signup`, `first_item`, `first_listing` (listing row in window **or** giver of a reservation reserved in window, D2), `first_reservation` (as taker) and `first_handover` (either side), each within 30 days of the person's own signup.
- **Purge:** in short locked transactions, each with `SET LOCAL statement_timeout='30s'` (L11), delete up to 5,000 `analytics_events` older than `start(today - 60)` per batch (`FOR UPDATE SKIP LOCKED`), at most 20 batches.
- **Log:** when anything was done, one line `analytics rollup: days=N cohorts=M purged=K ms=T`. The wrapper in `main.py` handles `TRANSACTION_CONFLICTS` with a WARNING and anything else with `logger.exception`, and never raises.
- Constants live in code: `ROLLUP_VERSION`, `ANALYTICS_ROLLUP_LOCK`, `RAW_RETENTION_DAYS=60`, `MAX_DAYS_PER_RUN=14`, `MIN_DISTINCT_FOR_PHRASE=3`, `MIN_VISITS_FOR_SOURCE=3`, `PER_VISIT_EVENT_CAP=200`, `_ANALYTICS_ROLLUP_INTERVAL_MINUTES=15`.

### 5. Read APIs
**`GET /api/admin/analytics?period=`** (`router/admin.py`, `require_any("ADMIN")`, included before `system_router`).
- `period` must be one of 7, 30 or 90; anything else is 400 „Okres musi wynosić 7, 30 albo 90 dni.”
- `to` = yesterday; the previous period is the same length immediately before it.
- `private, no-store`, 5 s limit.
- Flag off → `{enabled: false, ...all null}` with 0 statements.
- Response keys (exact set, pinned by a test):

| Key | Content |
|---|---|
| `enabled` | — |
| `period` | `{days, from, to, previous_from, previous_to}` |
| `computed_at` | — |
| `backfill` | `{done_days, total_days}` |
| `active_basis` | basis of `to` |
| `kpis` | `[{code, value, previous, delta_pct, better, series[{day, value}]}]` — 8 codes, or 7 without `visits` |
| `active` | `{dau, wau, mau, returning}` \| null |
| `funnel_activation` | 10 × `{week_start, in_progress, steps{signup, first_item, first_listing, first_reservation, first_handover}}`. `in_progress` iff `week_start + 36 days > to` |
| `funnel_visit` | `{current, previous}` \| null |
| `market` | `{series[{day, listed, reserved, handovers}], by_mode{GIFT, SWAP, POINTS: {listed, handovers}}}` |
| `traffic` | `{top_routes[{route, landings, previous}] ≤10, top_sources[{source, visits, previous}] ≤10 (< 3 in period → inne), campaigns[{campaign, visits}] ≤10}` \| null |
| `search` | `{total, zero, top[{phrase, count}] ≤20, top_zero ≤20}` \| null |

- Aggregation rules:
  - `delta_pct` is null when `previous == 0`;
  - counters are summed over the period;
  - `active_users_7d` takes the last day's value;
  - p50 is the mean weighted by hand-overs.
- E2 keys (`funnel_visit`, `traffic`, `search`) and `active` are null when no day of the current period has basis `events` (L7).
- JSON number types (M6): every counter (`value`/`previous`/series values of counter KPIs, `active.*`, cohort steps, funnel steps, `market.*`, `landings`, `visits`, `count`, `total`, `zero`, `backfill.*`) is a JSON integer — cast in SQL or typed `int` in the schema, never `Decimal`. `handover_hours_p50` (`value`, `previous`, series) and `delta_pct` are JSON floats rounded to 1 decimal, or `null`. The frontend types are `number`.
- Statement 2 returns daily series only for the KPI, market and basis/active codes; dimension rows (phrases, sources, campaigns, routes, visit-funnel steps) are aggregated in SQL per (metric, dimension, dim_value, current/previous half) and top-N cut there — still one statement (L11).

**`GET /api/groups/{group_id}/stats`** (`router/organizer.py`, `PERMISSION_READ`, row 97).
- Checks: group missing or soft-deleted → 404 `GroupStatsNotFound`; caller not an active leader (`holds_active_leadership` with the caller party as a correlated scalar subquery by username, K8) → 403 `NotGroupLeader`.
- `private, no-store`, 5 s limit.
- Flag off → `{enabled: false, ...null}` before the checks, with 0 statements (simpler, and it leaks nothing).
- Response:
  - `enabled`, `group{id, name}`, `computed_at`;
  - `terms` (the last 10 past terms, newest first; past = `circle_group_id = :g AND occurs_on < clock.local_now()` — terms have no `deleted_at` and no `title`, and are never deleted, M1): `{term_id, occurs_on, views, visits, rsvps, attended, attendance_closed, reserved, handovers}`. Views and visits are summed over all days and are null for terms dated before tracking began. `attended` comes from statement 3 directly: `terms.attendance_present_count` when `attendance_closed_at` is set, otherwise a live correlated count of present, non-withdrawn, non-organizer attendances (the close rule). `attendance_closed` is `attendance_closed_at IS NOT NULL` (H2);
  - `last_90_days{views, visits, rsvps, attended, returning_attendees, handovers}`: `attended` sums the group `attended` rows (dated by close day); `returning_attendees` is computed at read time in statement 5 as distinct people (L9) — present in the attendances counted at the close of a meeting of this group closed in the last 90 days, and present at an earlier closed meeting of the same group, organizers excluded;
  - `all_time{views, rsvps, attended, handovers}`;
  - `sources_90d` (≤ 6 entries, < 3 → `inne`, null until tracking began).
- The response never contains person names or ids.
- Number types: all counters are JSON integers (M6).

**Organization `traffic`.**
- `OrganizationOwnerStatsResponse.traffic: {page_views_90d, visits_90d, sources_90d[{source, visits}]} | null`, read through `pages/infrastructure/analytics_acl.py` → `analytics.application.reads.organization_traffic`, with scope id `organizations.id`, over the 90 days ending yesterday.
- null when the flag is off (no statement) or tracking has not begun.
- Used by row 49 (owner) and row 91 (admin).
- Counters are JSON integers (M6).
- The key is always present: add `traffic` to `STATS_KEYS` in `tests/test_organization_stats.py` (L4). Frontend type `traffic: OrganizationTraffic | null` (required, not optional) in `api/organizations.ts`; update the typed fixtures, and add `traffic` to the `Omit<…>` in both components' tile key types.

### 6. Authorization matrix (`app/core/authorization_matrix.py`)
| Row | Method, pattern | Requirement | Placement |
|---|---|---|---|
| 95 | POST `^/api/visits$` | PUBLIC (comment: measurement must work for guests; identity from Bearer only) | directly after row 91 |
| 96 | GET `^/api/admin/analytics$` | `("ADMIN",)` | directly after row 95, before the catch-all |
| 97 | GET `^/api/groups/[^/]+/stats$` | `("READ",)` — logged-in only, no `mcp:read` | directly after row 71 (payment), before row 26 |

Tests (M2), all in `tests/test_authorization_matrix.py`:
- `test_matrix_emailRows_orderedAfterRows73And69`: `patterns[row_69 + 8]` becomes `^/api/visits$`, `patterns[row_69 + 9]` `^/api/admin/analytics$`, and the catch-all moves to `patterns[row_69 + 10]`. The `row_69+1:+5` and `row_69+5:+8` slices stay unchanged.
- `test_matrix_rows89to91_followRow81BeforeCatchAll`: `patterns[row_81 + 4]` and `row_81 + 5` become rows 95/96, the catch-all moves to `row_81 + 6`; the rename/docstring follows.
- `test_resolveRequirement_termPaymentPut_resolvesToRow71EditAheadOfRows26And27` still holds (`row_71 == row_70 + 1`, `row_71 < row 26`).
- New: `test_matrix_rows95and96_followRow91BeforeCatchAll` (exact order, methods, requirements), `test_matrix_row97_groupStats_readRightAfterRow71BeforeRow26` (`row_97 == row_71 + 1`, `< row 26`), `resolve_requirement` cases (guest POST `/api/visits` → PUBLIC, `/api/groups/g1/stats` → READ ahead of row 26), and a token with only `mcp:read` → 403 on group stats.

### 7. Frontend routes and integration
- **Routes:**
  - `app/admin/(shell)/analytics/page.tsx` (one-line client entry);
  - `app/(public)/(panel)/groups/[groupId]/stats/page.tsx` (thin, `useAppParams`);
  - `app/(public)/privacy/page.tsx` (server, static, `metadata` title „Polityka prywatności – gooo”).
- **Paths:** `PRIVACY_PATH` and `groupStatsPath(groupId)` in `routing/paths.ts`.
- **Hooks:**
  - `useAdminAnalytics(period)`: key `[ADMIN_ANALYTICS_KEY, period]`, `placeholderData` keeps the previous period, `enabled` only for ADMIN.
  - `useGroupStats(groupId)`: key `[GROUP_STATS_KEY, groupId]`.
  - Both use the standard `{data, loading, error, refetch}` shape; 403/404 are exposed as `denied`/`notFound` flags (the `useGroupDetails` pattern) so the view state can branch.
  - Types in `api/analytics.ts` and `api/groups.ts` use `number` for counters and floats, `number | null` where nullable (M6).
- **View states:** `resolveAnalyticsView` (loading | error | disabled | empty | data with a backfill flag) and `resolveGroupStatsView` (loading | notFound | forbidden | error | disabled | empty | data) are pure functions in `*ViewState.ts`, table-tested; the pages only `switch` on `view.kind`.
- **Admin home:** `adminHomePath(permissions)` in `auth/homePath.ts` (ADMIN → `/admin/analytics`, otherwise `/admin/products`), used by `homePath`, `PublicLayout.tsx:60` and `OAuth2AuthorizePage.tsx:84`. `app/admin/page.tsx` sits outside `admin/(shell)`, so it gets no `ClientOnly`/`AuthGuard` from that layout (M8): it becomes a `"use client"` page rendering `<ClientOnly><AuthGuard><AdminHomeRedirect /></AuthGuard></ClientOnly>`, where `AdminHomeRedirect` reads `permissions` from `useAuth()` and returns `<Navigate to={adminHomePath(permissions)} replace />` from the routing facade. Add an `ssrSafety.test.tsx` case for `/admin` and `homePath.test.ts` rows. Update the `AuthGuard.tsx` comment.
- **Admin nav:** `AdminNav.tsx` gets the first section „Przegląd” (`isAdmin`) with „Analityka”; `adminSections.ts` gets `["/admin/analytics", "Analityka"]`.
- **Footer and register form:**
  - `components/layout/SiteFooter.tsx` is a small, discreet row with a „Prywatność” `Link`, rendered by `PublicLayout` at the end of the scrollable main area, so it never overlaps `BottomNav`.
  - Under the `RegisterForm` submit button: „Zakładając konto, potwierdzasz, że znasz naszą [Politykę prywatności].”

### 8. `/privacy` content (`PrivacyView`, AboutPointsView pattern)
The text is drafted from feature-spec §7.1 with placeholders, and is not legal advice. Sections:
1. The administrator: `[NAZWA ADMINISTRATORA]`, `[ADRES]`, `[E-MAIL]`.
2. Account data and its purpose (art. 6 ust. 1 lit. b). Short-lived technical server logs (IP address, browser) kept for security for `[OKRES]` (lit. f).
3. Statistics:
   - no analytics cookies;
   - nothing stored on the device for statistics;
   - statistics store no IP address and no browser information;
   - each page view is sent to our own server (`/api/visits`), never to a third party;
   - pages viewed, the referring domain and campaign parameters are recorded, with a random visit identifier that lives only in the open tab;
   - the activity of a logged-in account is recorded;
   - single records are deleted after 60 days; only aggregates are kept;
   - legal basis: lit. f.
4. Search phrases are stored for up to 60 days with the visit identifier, so they can be linked with the other pages of the same visit, and with the account if someone was logged in during that visit. Statistics show only aggregated phrases: „Fraza pojawia się w statystykach dopiero, gdy wystąpi w co najmniej 3 różnych wizytach.” Phrases with digit runs or „@” are skipped. The page does **not** claim phrases are unlinkable or counted per person (H3, M5).
5. Organizers see only numbers about their own groups and meetings.
6. External services: Google (sign-in, maps, fonts), Mailgun, DigitalOcean Spaces, and the server hosting provider `[DOSTAWCA HOSTINGU]` (processor of the server logs, L8).
7. Rights: access, rectification, erasure, objection — „Sprzeciw zgłoś mailem — usuniemy wszystkie pojedyncze zapisy z wizyt, w których korzystano z Twojego konta, łącznie z wyszukiwaniami.”
8. „Data ostatniej zmiany: [DATA OSTATNIEJ ZMIANY]”.

### 9. nginx (stack image and host vhost)
- `src/frontend/nginx.conf`: `limit_req_zone $binary_remote_addr zone=analytics_events:10m rate=2r/s;` (the zone name stays analytics-related; it is never visible to browsers).
- `src/frontend/nginx/locations.conf`, before `location /api/`: `location = /api/visits` with `limit_req zone=analytics_events burst=20 nodelay`, `limit_req_status 429`, `limit_req_log_level info`, `error_page 429 @too_many_requests`, `client_max_body_size 4k`, `access_log off`, `proxy_pass http://backend:8080`. Comment on why the log is off (the privacy promise).
- `deploy/host-nginx-gooo.pl.conf` (H4), in the 443 server before `location /`: `location = /api/visits { access_log off; … }` with the same `proxy_pass http://127.0.0.1:8180`, `proxy_http_version`, `Host`, `X-Forwarded-For $remote_addr` (overwritten, not appended), `X-Forwarded-Proto` and timeouts as `location /`. Without it the host's default `combined` log records IP, user agent and referer for every beacon.

### 10. Configuration, docs, runbook
- **Configuration:**
  - `app/config.py`: `analytics_enabled: bool = False`, included in the blank-placeholder validator.
  - `main.py`: startup line `analytics: enabled=%s`.
  - `tests/conftest.py`: pin `ANALYTICS_ENABLED=false`, and reset the visit limiter in the autouse fixture.
  - `.env.example`, `docker-compose.yml`, `deploy/docker-compose.prod.yml`, `deploy/env.prod.example`: placeholder or default only.
- **Secrets:** **Never print secret values.** No `env`/`printenv`/`cat .env`/`docker inspect` Env; check configuration by presence or by the startup log line.
- **Docs:**
  - `architecture.md`: the module, boundaries, the job and the runbook below;
  - `INDEX.md`;
  - `tech-stack.md`: the `ANALYTICS_ENABLED` variable;
  - `standards/frontend/data-fetching.md`: the `sendPageView` imperative exception;
  - `standards/backend/models.md`: the plain-`Base` exception for analytics tables;
  - root `CHANGELOG.md` (Unreleased).
- **Runbook "Deploy / rollback for analytics (0126–0127)"** in `architecture.md`:
  1. Read-only slug-collision query: no Organization with `lower(slug) = 'privacy'` (expect 0).
  2. `/privacy` placeholders filled in by the owner. This gates step 6, not the deploy.
  3. `deploy/remote-deploy.sh` (its `pg_dump` lands in `/var/backups/gooo/`). Backend, web and the nginx image are rebuilt and deployed together. The migrations create empty tables, with no locks on existing tables.
  4. Host vhost (H4): copy `deploy/host-nginx-gooo.pl.conf` to `/etc/nginx/sites-available/gooo.pl`, then `sudo nginx -t && sudo systemctl reload nginx`. This must be done before step 6.
  5. Keep `ANALYTICS_ENABLED=false`, check health.
  6. Set `true`, `up -d backend`, and confirm the log line `analytics: enabled=True`. Check the variable by presence or by this log line only — never print secret values (no `env`, `printenv`, `cat .env` or `docker inspect` Env).
  7. Watch `analytics rollup: days=14 …` until the backfill ends. Verify that the count of `analytics_rollup_days` equals the number of days from the first signup to yesterday.
  8. Smoke test: `POST /api/visits` with `{}` → 400, a valid body → 204, and a burst → 429. Then count only, never print the lines: `sudo grep -c '/api/visits' /var/log/nginx/access.log` → 0 on the host, and `docker compose logs nginx | grep -c '/api/visits'` → 0 for the stack. The next day the traffic sections show.
  9. Objection (D3, H3): find the person's party id from their account e-mail, then in one transaction delete every raw row of every visit in which the account appeared, plus the account's own rows: `DELETE FROM analytics_events WHERE party_id = :p OR visit_id IN (SELECT visit_id FROM analytics_events WHERE party_id = :p AND visit_id IS NOT NULL)`. This removes that visit's searches and anonymous page views too. Aggregates hold no person, so nothing else changes. Never paste the e-mail or other personal data into reports.
  10. Rollback: set the flag to `false` (no image change). For a schema rollback, stop the backend and run `alembic downgrade 0125` from the new image. This is lossy: events and aggregates are dropped. Then retag `gooo-*:previous`. There is no image-only rollback past 0126. The host `location = /api/visits` may stay (it only forwards).

### 11. Statement budgets (pinned with `count_queries`)
| Path | Budget |
|---|---|
| `GET /api/admin/analytics` | 4: `SET LOCAL`; site rows for `[previous_from, to]` (daily series for KPI/market/basis codes, dimension rows aggregated in SQL); 10 cohorts; rollup-day state + `start_day` |
| `GET /api/groups/{id}/stats` | 5: `SET LOCAL`; group + leadership; 10 past terms with live/frozen `attended` and `attendance_closed`; group/term rows; all-time sums + tracking start + distinct `returning_attendees` |
| Organization stats owner / admin | 7 / 6 (+1 traffic, flag on); 6 / 5 with the flag off |
| Beacon ingest | 2 (`SET LOCAL` + `INSERT … SELECT`) |
| Rollup per day | constant (same count for 1× and 3× rows) |
| Login / register / Google / search | flag off: unchanged (existing tests pass untouched). Flag on: exactly the flag-off count + 2 (`SET LOCAL` + `INSERT`), because the test client's `ASGITransport` returns only after background tasks finish (M7) |

---

## Implementation Guidance

### Testing Approach
- 2–8 focused tests per implementation step group. Test verification runs only the new and updated tests, not the entire suite (the full suite runs in final verification).
- Backend tests use pytest against the real Postgres via testcontainers, `freeze_local_now`, exact key sets, `test_<operation>_<scenario>_<expected>` names, and `uv run python -m pytest` from `src/backend`.
- Session factory patching (M7): `record` and `ingest` tests patch `app.db.async_session_factory`; job tests patch `main.async_session_factory`, as `tests/test_email_config.py:271` and `tests/test_wants_embeddings.py:398` do. The `client` fixture's `ASGITransport` returns only after background tasks finish, so "after the response" is not pinned by timing: the producer tests assert the flag-on count is exactly the flag-off count + 2, and that a failing background write leaves the status and body unchanged.

| Area | File | Focus (2–8 tests) |
|---|---|---|
| Migrations | `tests/test_analytics_migration.py` | 0126 and 0127 round-trip |
| Rollup | `tests/test_analytics_rollup.py` | domain metrics = manual SQL (SWAP once); DST day bounds; idempotent re-run; 14-day cap and catch-up; version bump keeps out-of-range traffic; basis `actions` vs `events`; `attended` lands on the close day with the frozen count (presence marked on `d+1`, closed on `d+3` → counted on `d+3`); constant statement count; lock not granted → no-op |
| Funnels | `tests/test_analytics_funnels.py` | 30-day window; `first_listing` via giver (D2); `in_progress`; fresh DB with signups 9 weeks ago → non-zero complete cohort on the first run (H1); visit funnel same-visit signup |
| Ingest | `tests/test_analytics_ingest.py` | `POST /api/visits` 204 + row; 400 bad fields; bot/cap no row; invalid token → anonymous; source rules (UTM, host, own domain null; referrer/UTM ignored without `landing`); organization slug; flag off; DB error → 204 + one WARNING |
| Record | `tests/test_analytics_record.py` | login/Google/register/search write a row (search with `visit_id`); failure leaves status and body unchanged; `page>1`/blank `q` skip; flag-on count = flag-off count + 2 |
| Privacy | `tests/test_analytics_privacy.py` | phrase threshold 3 distinct visits; digits/`@`/length; purge keeps sums; no person column in `analytics_daily`; the runbook objection DELETE removes the account's visits incl. their search and anonymous rows and keeps other visits |
| Admin read | `tests/test_admin_analytics.py` | 403 non-admin; exact keys; JSON types (`int` counters, `float`/`null` hours and `delta_pct`); period/previous math; `better`; `inne` folding; E2 and `active` null without events basis; 503 on `57014`; budget 4 |
| Group stats | `tests/test_group_stats.py` | 404 unknown/deleted (Polish); 403 member/outsider (Polish); 200 leader without an Organization; exact keys (no `title`, with `attendance_closed`); `attended` live while open, frozen after close; distinct `returning_attendees`; `inne`; budget 5 with 1 and 3 terms; no other group's data |
| Organization | `tests/test_organization_stats.py` | budgets 7/6, flag-off 6/5; `traffic` in `STATS_KEYS`, shape, `int` types and null |
| Guards | `test_authorization_matrix.py` (the two offset tests and the new order tests in §6), `test_module_boundaries.py`, `test_domain_clock_guard.py` (+`analytics`), `test_organizations.py` (`privacy`) | new rows, offsets, importer allowlist, no model imports from analytics, clock guard |

- Frontend tests use Vitest + Testing Library in `src/test/`, typed fixture factories with no `as` casts, `createQueryWrapper()`, `renderWithRoute`, and `vi.useFakeTimers({toFake: ["Date"]})` for dates.

| Area | File | Focus (2–8 tests) |
|---|---|---|
| Route classification | `routeTemplate.test.ts` | `it.each` over the §3.1 table and `test/appRoutes.ts`; UUID → `[id]`; reserved slugs; unknown later segments → `[x]`; uppercase lowercased; every result matches the backend regex |
| Tracker | `PageViewTracker.test.tsx` | one send to `/api/visits` per path change; none on query change; `landing` once and only with an empty or foreign referrer (own-host referrer → `landing=false`, no UTM); `/admin` and webdriver skipped; network error swallowed; no storage/cookies |
| Visit header | `visit.test.ts`, `apiClient.test.ts` (+ AuthContext) | `X-Visit-Id` on API and auth fetches; `crypto.randomUUID` stubbed undefined → valid v4 id from `getRandomValues`; both missing or throwing → no header and the request still runs |
| Admin page | `analyticsViewState.test.ts`, `AnalyticsPage.test.tsx` | state table; backfill banner; 7 vs 8 tiles; `better=down` colour; weakest step; period switch; E2 sections hidden |
| Charts | `charts.test.tsx` | SVG `aria-hidden` + sr-only table for each chart |
| Group stats | `groupStatsViewState.test.ts`, `GroupStatsView.test.tsx` | states; both hints (attendance hint only when closed); null views hidden; `#term-{id}` highlight; links on group details (after „Edytuj”) / sheet / attendees |
| Organization | `OrganizationStatsView.test.tsx`, `OrganizationStatsPanel.test.tsx` | section shown / hidden on null; typed fixtures with `traffic` |
| Privacy and nav | `PrivacyView.test.tsx`, `homePath.test.ts`, existing `reservedSlugs`, `routeManifest`, `ssrSafety` | footer and register link; honest phrase and objection copy; `adminHomePath`; 3 slug lists; manifest entries; tracker, `/privacy` and the `/admin` redirect page SSR-safe |

### Standards Compliance
- `global/minimal-implementation.md`: constants rather than settings, no speculative endpoints, one switch.
- `global/error-handling.md`: fail-open writes; job conflicts → WARNING; `57014` → 503.
- `global/validation.md`: strict Pydantic, 400.
- `backend/api.md`: plural REST, `private, no-store`.
- `backend/models.md`: plain-`Base` exception documented, no cross-module FKs, ACL access.
- `backend/queries.md`: Core table refs, constant statements, `SET LOCAL` timeouts.
- `backend/migrations.md`: explicit names, round-trip tests, runbook.
- `backend/security.md`: matrix rows with tests, Bearer-only on POST, no tokens in logs.
- `backend/time.md`: `clock.local_now()` only; analytics added to the clock guard.
- `testing/backend-testing.md`, `testing/frontend-testing.md`: as above.
- `frontend/components.md`: thin route files, routing facade, view-state resolvers, SSR safety.
- `frontend/data-fetching.md`: TanStack hooks, plus a documented imperative exception for `sendPageView`.
- `frontend/accessibility.md`: figures, sr-only tables, contrast, the period switch as `AdminFilterChips` pressed toggles (`aria-pressed`, labelled group).
- `frontend/css.md`, `frontend/responsive.md`: tokens, phone first.
- Baselines must not grow: mypy 15, ruff 28 (`ruff check app tests`), eslint 39, tsc 0.

## Out of Scope
- In-app opt-out or a skip list of people; a listing-history table; any external analytics stack; cookies, storage or a consent banner.
- Per-person views or timelines; UI click tracking, form abandonment, session recordings; live data; CSV export.
- Wants-match, points, messaging and e-mail effectiveness metrics; a per-event organizer page (event-scope rows are computed but have no reader yet, per feature-spec §4.5).
- Final legal wording of `/privacy` (the owner fills in the placeholders).
- Automated tests for the nginx limits (checked by the runbook smoke test only).

## Success Criteria
These are the acceptance criteria from feature-spec §8.1, corrected.

**E1**
1. With `ANALYTICS_ENABLED=true`, `analytics_rollup_days` covers every day from the first signup to yesterday within a few hours, and the log shows `analytics rollup: days=…`.
2. `/admin/analytics` is ADMIN only. `/admin` leads there for ADMIN, while PLUGIN_MANAGEMENT-only staff land on `/admin/products`. For 7/30/90 days it shows the KPI tiles with value, comparison, direction-aware colour and a sparkline: 7 tiles without the events basis, 8 with it.
3. For a test day, `signups`, `items_added`, `reservations_created`, `handovers` and `rsvps` equal the manual SQL. A SWAP counts once.
4. The activation funnel shows 10 weekly cohorts with percentages, all filled from the first rollup run after a fresh deploy. The weakest step of the last 4 complete cohorts is highlighted and in-progress cohorts are marked. `first_listing` includes givers through a reservation.
5. Until events exist for the period, the active-users tile reads „Aktywni (7 dni, wg działań)”, and the E2 sections are replaced by the row-23 note.
6. `/privacy` is reachable from the footer and the register form. `privacy` is reserved in all 3 slug lists.
7. With `ANALYTICS_ENABLED=false` the panel shows „Analityka wyłączona”, the job runs only the 60-day purge, the beacon answers 204 without a write, and the reads answer `{enabled: false}`.
8. Rolling up a day again gives identical rows. An interrupted day leaves no partial data.

**E2**
9. Each path change records one `page_view`. Query-only changes and `/admin*`/`/plugins*` paths record nothing.
10. A landing from `?utm_source=fb&utm_campaign=x`, or from `m.facebook.com`, shows the source `fb` (or `facebook.com`) and the campaign `x` the next day. The reloads after login, signup and logout create no new landing.
11. DevTools shows no new cookies or storage entries after several navigations. On `http://lvh.me:5173` every API call still works and carries `X-Visit-Id`.
12. Email and Google login, signup and search record their events. With the analytics DB failing, all of them still succeed for the user.
13. A phrase from 3 distinct visits appears in „Najczęściej szukane”; one from 2 visits does not. Phrases containing „123” or „@” never appear. The objection removal deletes every raw row of every visit in which the account appeared, searches included.
14. A signup in the same visit as earlier page views counts toward the `signup` step of the visit funnel.
15. Events older than 60 days are deleted, and the daily sums for those days remain.
16. Bot user agents and events past 200 per visit are not stored. More than 2 r/s from one IP gets 429 from nginx (runbook smoke test). `POST /api/visits` writes no access log line in either the stack nginx or the host nginx (counted, never printed).

**E3**
17. A group leader, with or without an Organization, sees „📊 Statystyki” on the group screen (after „Edytuj”), in the „⋯” sheet and on the attendee list. They also see `/groups/{id}/stats` with the last meeting, the 90-day sums, sources and the 10-meeting table. „Przyszło” shows presence ticked after the meeting at once (live while the list is open, frozen after close); the 90-day „obecnych” includes a meeting from the day its list closes.
18. A non-leader gets 403 „Statystyki widzi tylko prowadzący grupę.”. A missing or deleted group gets 404 „Nie znaleziono grupy.”. The response contains no other group's data and no person.
19. Term page views count for the term and its group. Sources with fewer than 3 visits are folded into „inne”.
20. The Organization owner sees „Twoja strona (90 dni)” on `/organization/stats`, and ADMIN sees it on the public Organization page. It is hidden when `traffic` is null.

**Non-functional**
21. Statement budgets are pinned: admin 4, group 5, Organization 7/6 (6/5 with the flag off), ingest 2, and a constant count per rollup day.
22. The existing login, register, Google and search query-count tests pass unchanged (flag off); with the flag on the count grows by exactly 2.
23. mypy, ruff, eslint and tsc stay at or below their baselines (15/28/39/0), and every test passes except the one known stale backend test.

---

## Audit resolution
Source: `verification/spec-audit.md`. User decisions applied to H2, H3/M5 and M9.

| ID | Resolution |
|---|---|
| H1 | Every run recomputes all 10 displayed cohorts (`week_start ≥ monday(today − 1) − 9 weeks`) in one statement; fresh-DB funnel test (§4, changes row 26) |
| H2 | User decision: group `attended` dated by the Warsaw day of `attendance_closed_at` with the frozen `attendance_present_count`; per meeting live while open, frozen after close; `attendance_closed` flag; attendance hint only after close; no re-roll window (§4, §5, changes row 34) |
| H3 | User decision: `visit_id` kept on search rows; `/privacy` states the 60-day link to the visit honestly; objection DELETE removes every row of every visit the account appeared in (§8, runbook step 9, changes row 35) |
| H4 | `location = /api/visits` with `access_log off` in `deploy/host-nginx-gooo.pl.conf`; runbook step 4 (copy, `nginx -t`, reload) and count-only log checks (§9, R14, R18) |
| H5 | `randomUUID` or `getRandomValues` v4 fallback; `visitHeaders()` never throws; stubbed-crypto tests (§3, changes row 37) |
| M1 | Past terms = `circle_group_id = :g AND occurs_on < local_now()`; no `deleted_at`, no `title` (§5, changes row 38) |
| M2 | Rows 95/96 directly after 91 before the catch-all; row 97 directly after 71 before 26; exact test edits and new order tests listed (§6) |
| M3 | Analytics `infrastructure/` reads source tables only through Core `table()`/`column()` refs; only code import is `membership` (changes row 1, §4) |
| M4 | `landing=true` only on an empty or foreign referrer; own-host = continuation (§3, changes row 39) |
| M5 | Copy „fraza pojawia się w statystykach dopiero, gdy wystąpi w co najmniej 3 różnych wizytach” on `/privacy` and the admin footnote (§8, screen item 9) |
| M6 | Counters JSON `int`; hours and `delta_pct` JSON `float` (1 decimal) or `null`; frontend `number`; schema tests (§5, §7) |
| M7 | Flag-on producer counts = flag-off + 2; failure leaves the response unchanged; job tests patch `main.async_session_factory`, `record`/`ingest` patch `app.db.async_session_factory` (Testing Approach, changes row 12) |
| M8 | `/admin` page = `ClientOnly` + `AuthGuard` + `Navigate`; `ssrSafety` and `homePath` tests (§7, changes row 41) |
| M9 | User decision: `POST /api/visits` everywhere (matrix, both nginx files, `api/analytics.ts`, tests, `/privacy`, runbook) (changes row 33) |
| L1 | Link after „Edytuj” inside `organizerActions` (changes row 42) |
| L2 | Period switch described as `AdminFilterChips` pressed toggles |
| L3 | Admin colours from Tailwind tokens |
| L4 | `traffic` in `STATS_KEYS`; TS `traffic: OrganizationTraffic \| null` with typed fixtures (§5) |
| L5 | `classifyRoute` lowercases, unknown later segments → `[x]`, results always match the backend regex (§3) |
| L6 | Tracker keyed on `useAppPathname()`; `internalPathname` dropped |
| L7 | `active` null iff E2 keys null; the line sits under „Skąd przychodzą” (changes row 25) |
| L8 | `[DOSTAWCA HOSTINGU]` placeholder in `/privacy` item 6 |
| L9 | `returning_attendees` = distinct people, computed at read time in statement 5 (changes row 15) |
| L10 | Re-RSVP not re-counted — accepted, in Open Questions / Risks |
| L11 | `statement_timeout='30s'` in cohort and purge transactions; admin statement 2 aggregates dimension rows in SQL |
| L12 | Visit-funnel steps independent; caption updated (changes row 43) |
