# E2E Verification Report

## TL;DR
Verdict: **GO WITH CAVEATS**. 15 of 15 scenarios ran in a live browser at 1366×900 and 390×844. All 15 passed, 2 of them with issues, and there are no Critical or Major findings.
The admin page (no-data, backfill, full and disabled states), the beacon, the `X-Visit-Id` header, the server events, the rollup, group stats, the Organization traffic section, `/privacy` and the flag-off states all behave as the spec says.
One Minor defect: on a phone, `/admin/analytics` scrolls sideways by about 166 px. The cause is `sr-only` applied directly to `<table>` elements in the chart components.

## Key Decisions
- Test data came from the API plus SQL on the dev DB. Raw events and two meetings were moved back to yesterday so that the "data to yesterday" read screens had something to show. The rollup was called directly (`run_rollup`) instead of waiting 15 minutes.
- Some beacons were sent straight to `POST /api/visits` with a browser user agent, to cover sources, UTM, bots, validation and the phrase threshold. The browser flows checked the client side: landing, continuation, `X-Visit-Id`, no storage and no beacon from `/admin`.
- Credentials never appeared in tool output. The browser read them from a temporary local file that was deleted afterwards, and the ADMIN grant on the test account was revoked at the end.

## Open Questions / Risks
- Minor: horizontal overflow on phones on `/admin/analytics` (§5.3). It is easy to fix and does not affect data.
- Not verifiable in dev: the nginx 429/413 limits and `access_log off`, Google sign-in (the GSI origin is not allowed on localhost), and own-host detection for `APP_PUBLIC_BASE_URL` subdomains (the variable is unset in the backend's dev env).
- The backend's uvicorn access log still writes one line per `POST /api/visits`. In production it would carry the nginx container IP, because uvicorn runs without `--proxy-headers`. The spec only promises no nginx log line, so this is a note for the owner, not a defect.
- When the dev server was first started, Next.js printed a notice that the installed Next.js version has a known security advisory. This is outside the task scope, and no upgrade was run.

## 1. Identifier
- **Task**: 2026-12-14-analityka-zachowan-uzytkownikow (Analityka zachowań użytkowników, E1+E2+E3)
- **Task path**: C:\Users\karas\Desktop\swaptime\group-thing-app\.maister\tasks\development\2026-12-14-analityka-zachowan-uzytkownikow
- **Spec**: C:\Users\karas\Desktop\swaptime\group-thing-app\.maister\tasks\development\2026-12-14-analityka-zachowan-uzytkownikow\implementation\spec.md
- **Date**: 2026-12-14
- **Git ref**: 35aa8ae1 on `main` (the implementation is uncommitted working-tree changes)
- **Tester**: e2e-test-verifier (maister)

## 2. Test Environment
| Field | Value |
|---|---|
| Base URL | http://localhost:5173 (Next 16.4.4 dev, `/api` rewritten to uvicorn on 127.0.0.1:8080) |
| Browser | Playwright MCP, Chromium |
| Viewport | 1366×900 (desktop) and 390×844 (phone) |
| Auth context | anonymous; test "leader" (ORGANIZER, group leader, Organization owner, ADMIN granted for the run); test "member" (GUEST, RSVP'd, non-leader) |
| Test data | Live dev DB (196 existing users, history from 2026-09-28) plus seeded group, Organization, 2 past meetings, RSVPs, presence, one closed list and synthetic beacons/searches; migrations 0126–0127 applied; `ANALYTICS_ENABLED=true`, later `false` |

## 3. Executive Summary
**Verdict**: ⚠️ GO WITH CAVEATS

| Metric | Count |
|---|---|
| Scenarios planned | 15 |
| Scenarios executed | 15 |
| Passed | 15 |
| Failed | 0 |
| Blocked | 0 |
| Pass rate | 100% |
| Critical issues | 0 |
| Major issues | 0 |
| Minor issues | 1 |
| Cosmetic issues | 3 |

Every user-facing flow in the spec works end to end:
- **Admin page.** `/admin` sends ADMIN to `/admin/analytics`, which shows the no-data, backfill ("14 z 77 dni"), full and disabled states. It has 7 KPI tiles without visits and 8 with them, direction-aware colours, the "—" neutral delta, the activation and visit funnels, the market, traffic and search sections, and DAU/WAU/MAU.
- **Beacon.** One page view per path change, `landing` only with an empty or foreign referrer, continuation after login and logout, no beacon from `/admin*`, `X-Visit-Id` on every API call, and no new cookies or storage.
- **Group leaders.** All three „📊 Statystyki” entry points work, `/groups/[id]/stats` shows live vs frozen attendance and highlights `#term-{id}`, a non-leader gets 403 and an unknown group gets 404.
- **Organization.** The „Twoja strona (90 dni)” section shows for the owner and for ADMIN on the public page.
- **Privacy.** `/privacy`, the footer link and the register line are all in place.

The only real defect is a horizontal scroll on phones on the admin analytics page, caused by `sr-only` tables. The rollup re-run was byte-identical (md5 of yesterday's rows unchanged), and the phrase threshold and digit/`@` exclusion hold.

## 4. Verification Scenarios

### 4.1 `/admin` redirect and admin nav — ✅ Passed
- **User story / acceptance criterion**: US1; R5; Success criterion 2; changes rows 3 and 11 (`adminHomePath`)
- **Preconditions**: leader account with ADMIN, logged in via the UI

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Log in on `/login` | ADMIN lands on the admin home | Landed on `/admin/analytics` | ✅ |
| 2 | Open `/admin` | Client redirect to `/admin/analytics` | `location.pathname` = `/admin/analytics` after about 1 s | ✅ |
| 3 | Inspect the nav | First section „Przegląd” with „Analityka” | „Przegląd” → „Analityka” (`/admin/analytics`) is first, above „Katalog” | ✅ |
| 4 | Network on `/admin/analytics` | No `POST /api/visits` from `/admin*` | None sent; `GET /api/admin/analytics?period=30` 200 | ✅ |
| 5 | Call the API as non-admin "member" | 403 | 403 | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/an-01-admin-analytics-no-data.png`
- **Acceptance criteria checklist**:
  - [x] `/admin` leads ADMIN to `/admin/analytics`
  - [x] nav „Przegląd” → „Analityka” is first
  - [x] ADMIN-only API
  - [ ] PLUGIN_MANAGEMENT-only staff land on `/admin/products` (not exercised; no such test account)

### 4.2 Admin "no data yet" state — ✅ Passed
- **User story / acceptance criterion**: Visual Design item 10 (`computed_at` null)
- **Preconditions**: flag on, no rollup run yet (`analytics_rollup_days` empty)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/admin/analytics` | „Pierwsze liczby pojawią się po pierwszym przeliczeniu (do 15 minut).” | Shown under the header with the period switch | ✅ |
| 2 | Check the period switch | `role="group"` „Okres”, 30 dni pressed | `group "Okres"`, „30 dni” `aria-pressed=true` | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/an-01-admin-analytics-no-data.png`
- **Acceptance criteria checklist**:
  - [x] empty state copy
  - [x] accessible period switch

### 4.3 Admin backfill state — ⚠️ Passed with issues
- **User story / acceptance criterion**: R3, R5; `screen:admin-analytics-backfill`; Success criteria 1, 2, 4, 5
- **Preconditions**: one rollup run (14 of 77 days, oldest first; cohorts recomputed)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Run `run_rollup` once | 14 days, 10 cohorts | `RollupResult(days=14, cohorts=10, purged=0)` | ✅ |
| 2 | Reload the page | Banner „⏳ Liczymy historię: {done} z {total} dni…” | „⏳ Liczymy historię: 14 z 77 dni. Starsze okresy uzupełnią się w ciągu kilku godzin.” with a progress bar | ✅ |
| 3 | Count the KPI tiles | 7 tiles, no „Wizyty” (no events basis) | 7 tiles, no „Wizyty” | ✅ |
| 4 | Check deltas | „—” when previous = 0 | „— brak porównania vs poprzednie 30 dni” | ✅ |
| 5 | Check the activation funnel | 10 cohorts filled on the first run, last 4 complete summed, weakest step highlighted, „w toku” pills | 10 weeks (5–11 paź … 7–13 gru), 5 „w toku”, bars sum 80 = 18+25+28+9, „↓ −73% · Najwięcej osób odpada tutaj” on „Pierwsza dodana rzecz” | ✅ |
| 6 | Check the E2 placeholder | Row-23 copy | „Ruch, źródła wejść i wyszukiwanie pojawią się dzień po pierwszych zebranych wyświetleniach stron.” | ✅ |
| 7 | Check the active tile label | „Aktywni (7 dni, wg działań)” on the actions basis | „Aktywni (7 dni)”: the basis of `to` is still unknown during backfill, so no suffix is shown (§5.4) | ⚠️ |

- **Issues observed**: §5.4 Cosmetic 1 (label without „wg działań” while the `to` day is not yet computed)
- **Evidence**: `screenshots/an-02-admin-analytics-backfill-desktop.png`
- **Acceptance criteria checklist**:
  - [x] backfill banner
  - [x] 7 tiles without events basis
  - [x] 10 cohorts on first run (H1)
  - [x] weakest step and in-progress marked
  - [ ] „wg działań” label observed live (not reached; see §8)

### 4.4 Admin full view (events basis) — ✅ Passed
- **User story / acceptance criterion**: US1–US3; R4, R5, R12; `screen:admin-analytics-full`; Success criteria 2, 10, 13, 14
- **Preconditions**: full backfill (77/77), yesterday has events (synthetic and browser beacons moved back one day, then recomputed)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Reload `/admin/analytics` | 8 tiles incl. „Wizyty” | 8 tiles: Wizyty 18, Rejestracje 82 ▲18,8%, Aktywni 1, Wystawione 36 ▼93,7% (red), Rezerwacje 28, Przekazania 10, Mediana 110,2 h —, Anulowane 10 ▲42,9% (red, `better=down`) | ✅ |
| 2 | Subtitle | „Dane do … · przeliczone dziś o HH:mm · porównanie z …” | „Dane do 13 grudnia 2026 · przeliczone dziś o 19:29 · porównanie z 15 paź – 13 lis” | ✅ |
| 3 | Lejek wizyty | Two columns, steps counted independently | Ostatnie 30 dni: Wejścia 18 / Rzecz/spotkanie 8 / Logowanie/rejestracja 4 / Rejestracja 1; previous all 0 | ✅ |
| 4 | Rynek wymian | 15-day chart, mode table, SWAP pluralised | „Dziennie, ostatnie 15 z 30 dni.”, Oddam 21/6, Wymienię 12/„2 wymiany”, Za punkty 3/2, footnote D2 | ✅ |
| 5 | Najczęstsze wejścia | Route labels, „nowe” when previous = 0 | Strona organizacji 5, Strona główna 4, Spotkanie 4, Grupa 3, `/groups` 1, Logowanie 1, all „nowe” | ✅ |
| 6 | Skąd przychodzą | < 3 visits → „inne”, `bezposrednio` → „bezpośrednio”, campaigns, active line | bezpośrednio 6, inne 5 (google 2 + duckduckgo 1 + 2 single), facebook.com 4 (from `m.facebook.com`), fb 3 (`utm_source=FB` lowercased); „Kampanie: grudzien 3”; „Aktywni wczoraj: 1 · w 7 dni: 1 · w 30 dni: 1 · powracający: 0” | ✅ |
| 7 | Wyszukiwanie | Phrase only from ≥ 3 distinct visits; digits/@ never shown | Wyszukiwania 14, Bez wyników 78,6%; „rower 3”, „xyzbrakwynikow 3”; „dwiewizyty” (2 visits), „tel 123456”, „ktos@poczta” absent | ✅ |
| 8 | API contract | Exact keys, `private, no-store`, 400 on a bad period | keys = active, active_basis, backfill, computed_at, enabled, funnel_activation, funnel_visit, kpis, market, period, search, traffic; `private, no-store`; `period=14` → 400 „Okres musi wynosić 7, 30 albo 90 dni.” | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/an-03-admin-analytics-full-desktop.png`
- **Acceptance criteria checklist**:
  - [x] 8 tiles with events basis, direction-aware colours, sparklines
  - [x] `m.facebook.com` → `facebook.com`; `utm_source=fb` → `fb`; campaign shown
  - [x] phrase threshold 3 visits; „123”/„@” never shown
  - [x] same-visit signup counted in the visit funnel

### 4.5 Period switch 7 / 30 / 90 — ✅ Passed
- **User story / acceptance criterion**: US1; Visual Design item 1; changes row 32
- **Preconditions**: as 4.4

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Click „7 dni” | Pressed state moves; previous 7 days; „Dziennie, ostatnie 7 dni.” | `aria-pressed` on 7 only; „porównanie z 30 lis – 6 gru”; „vs poprzednie 7 dni”; „Dziennie, ostatnie 7 dni.” | ✅ |
| 2 | Click „90 dni” | Previous 90 days; „ostatnie 15 z 90 dni” | „porównanie z 17 cze – 14 wrz”; „Dziennie, ostatnie 15 z 90 dni.” | ✅ |
| 3 | Click „30 dni” | Back to default | „porównanie z 15 paź – 13 lis”; „ostatnie 15 z 30 dni” | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/an-04-admin-analytics-7d-desktop.png`
- **Acceptance criteria checklist**:
  - [x] 7/30/90 toggles with correct previous-period math

### 4.6 Admin analytics on a phone (390 px) — ⚠️ Passed with issues
- **User story / acceptance criterion**: Visual Design item 3 (2 columns on a phone); `frontend/responsive.md`
- **Preconditions**: as 4.4, viewport 390×844

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/admin/analytics` | KPI grid in 2 columns, sections stacked | 2-column tiles, stacked sections, cohort table scrolls inside its own `overflow-x:auto` box | ✅ |
| 2 | Measure the page width | `scrollWidth` ≤ viewport | `scrollWidth` 542 > 390; `window.scrollTo(200,0)` scrolls 166 px into a blank strip | ❌ |
| 3 | Locate the cause | — | `<table class="sr-only">` (FunnelBars, about 512 px wide); the table ignores `width:1px` (table auto layout) | — |

- **Issues observed**: §5.3 Minor 1
- **Evidence**: `screenshots/an-05-admin-analytics-phone.png`, `screenshots/an-06-admin-analytics-phone-horizontal-scroll.png`
- **Acceptance criteria checklist**:
  - [x] 2-column KPI grid on a phone
  - [ ] no horizontal page scroll

### 4.7 Beacon, landing rules and `X-Visit-Id` — ✅ Passed
- **User story / acceptance criterion**: US6; R10; M4, H5; Success criteria 9, 10, 11
- **Preconditions**: browser at localhost:5173; anonymous, then logged in

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/login` fresh | `page_view` `/login`, `landing=true`, 204 | Row `/login`, landing true, visit id set; `POST /api/visits` 204 | ✅ |
| 2 | Log in, inspect API requests | `X-Visit-Id` (v4) on every API call incl. `/api/auth/login`; login event carries the same visit | Every call carried one v4 id; `login {method: EMAIL}` stored with the `/login` page view's visit id | ✅ |
| 3 | Reload after login (member) | Continuation: `landing=false`, Bearer sent | `/` with landing false, Authorization present | ✅ |
| 4 | Log out from `/account` | Continuation: `landing=false`, no referrer, no UTM | `/login` with landing false, no referrer, no UTM | ✅ |
| 5 | Open `/search?utm_source=fb&utm_campaign=x` with referrer `m.facebook.com` | landing true, referrer and UTM sent | landing true, referrer host `m.facebook.com`, utm fb/x | ✅ |
| 6 | Change only the query (`pushState`, search) | No new beacon | No beacon | ✅ |
| 7 | Client navigation to `/` | One beacon, landing false, no referrer/UTM | One beacon, landing false | ✅ |
| 8 | Inspect cookies and storage | No new cookies or storage entries | Cookies unchanged (`aj_google_nonce`, `g_state`, both pre-existing Google sign-in); localStorage/sessionStorage empty | ✅ |
| 9 | Navigate `/admin*` | No beacon | None | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/an-01-admin-analytics-no-data.png` (no beacon on `/admin`); request traces in §8
- **Acceptance criteria checklist**:
  - [x] one page view per path change; none on query change or `/admin*`
  - [x] reloads after login and logout are no new landing
  - [x] no cookies or storage; `X-Visit-Id` on every API call

### 4.8 Ingest validation, bots and source rules — ✅ Passed
- **User story / acceptance criterion**: R9; Success criteria 7, 16 (backend part)
- **Preconditions**: flag on; direct POSTs and POSTs through the Next proxy

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | `{}` | 400 | 400 | ✅ |
| 2 | Route `/Foo Bar`, unknown field, `name=login` | 400 | 400, 400, 400 | ✅ |
| 3 | Googlebot UA | 204, no row | 204, 0 rows | ✅ |
| 4 | Invalid Bearer | 204, anonymous, `no-store` | 204, `Cache-Control: no-store`, `party_id` null | ✅ |
| 5 | `entity_slug` of the Organization | `entity_type=organization`, id resolved | Resolved (organization rows with an id) | ✅ |
| 6 | Landing with `http://localhost:5173/...` referrer via the proxy | Own host → no source | source null | ✅ |
| 7 | `referrer` on a non-landing view | Ignored | No source on continuation rows | ✅ |

- **Issues observed**: _None observed._ (subdomain own-host rule not testable, see §8)
- **Evidence**: inline results in §8
- **Acceptance criteria checklist**:
  - [x] strict validation 400
  - [x] bot drop
  - [x] invalid token → anonymous

### 4.9 Server events, rollup idempotency and privacy rules — ✅ Passed
- **User story / acceptance criterion**: R11, R13; Success criteria 8, 12, 13, 14
- **Preconditions**: flag on

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Register 3 accounts and log in via the API | `signup`/`login` rows with `{method: EMAIL}` | Present, `party_id` set | ✅ |
| 2 | Search page 1 (q ≥ 2) and page 2 | page 1 writes `search {phrase, mode, total}` with `visit_id`, `party_id` null; page 2 none | 14 rows for 14 page-1 searches, all with a visit id; page 2 none | ✅ |
| 3 | Signup in the same visit as views | Visit-funnel `signup` = 1 | `funnel_visit/step/signup` = 1 | ✅ |
| 4 | Delete yesterday's marker and roll up again | Identical rows | md5 of yesterday's 50 rows identical before and after | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: inline DB results in §8
- **Acceptance criteria checklist**:
  - [x] login/signup/search events
  - [x] idempotent re-roll
  - [x] phrase threshold, digits/@ excluded

### 4.10 Group leader entry points — ✅ Passed
- **User story / acceptance criterion**: US4; R16; `component:group-stats-link`; Success criterion 17
- **Preconditions**: leader of „Klub wymiany E2E …”

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | „Moje grupy” → „⋯” sheet | Row „📊 Statystyki” | Sheet row „Statystyki” (📊) → `/groups/{id}/stats` | ✅ |
| 2 | Group details | „📊 Statystyki” right after „Edytuj” | Order: „+ Termin”, „Edytuj”, „📊 Statystyki”, „Zobacz stronę organizatora” | ✅ |
| 3 | Term attendee list (organizer) | „📊 Statystyki tego spotkania →” → `…/stats#term-{id}` | Below the list card; href `/groups/{g}/stats#term-{t}`; clicking opens the stats page with the row highlighted | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/an-10-groupsview-sheet-stats-desktop.png`, `screenshots/an-11-group-details-stats-link-desktop.png`, `screenshots/an-14-term-attendees-stats-link-phone.png`
- **Acceptance criteria checklist**:
  - [x] three entry points for leaders

### 4.11 Group stats page content — ✅ Passed
- **User story / acceptance criterion**: US4; R15, R16; H2; Success criteria 17, 19
- **Preconditions**: 2 past meetings (4 gru closed with frozen count 1, 11 gru open with 1 present), 2 RSVPs each, term and group page views yesterday

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/groups/{id}/stats` (phone) | Back link, title, subtitle „· dane do wczoraj” | „← Klub wymiany …”, „Statystyki”, „… · dane do wczoraj” | ✅ |
| 2 | Last meeting card | Views tile hidden when views null; live „przyszło” while open | „pt. 11 grudnia”: 2 zapisały się, 1 przyszła (live), 0 rzeczy; no views tile; no hint (views null, list open) | ✅ |
| 3 | 90-day tiles | views incl. term views; „obecnych” by close day | 12 wyświetleń (term 5 + group 7), 4 zapisy, 1 obecny (closed 13 Dec), 0 powracających, 0 rzeczy | ✅ |
| 4 | Sources | < 3 → „inne”, footnote | facebook.com 4, fb 3, footnote shown | ✅ |
| 5 | Table | „—” for null views, live/frozen „Przyszło” | 11 gru — 2 1 0; 4 gru — 2 1 0 | ✅ |
| 6 | `#term-{id}` | Row scrolled into view and highlighted | `tr#term-…` `bg-primary-soft`, `aria-current=true`, in viewport; other row plain | ✅ |
| 7 | API | `private, no-store`; no names; exact keys incl. `attendance_closed`, no `title` | As expected | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/an-12-group-stats-phone.png`, `screenshots/an-13-group-stats-hash-highlight-phone.png`
- **Acceptance criteria checklist**:
  - [x] live vs frozen attendance
  - [x] term views count for the group
  - [x] „inne” folding
  - [x] hash highlight

### 4.12 Group stats access rules — ✅ Passed
- **User story / acceptance criterion**: R15, R16; Success criterion 18
- **Preconditions**: "member" (RSVP'd, not a leader); leader for the unknown id

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Member opens `/groups/{id}/stats` | 403 copy plus a link to „Moje grupy” | „Statystyki widzi tylko prowadzący grupę.” and „‹ Moje grupy” → `/groups` | ✅ |
| 2 | Member on group details, attendees, „Moje grupy” | No stats links | 0 links on all three | ✅ |
| 3 | Leader opens an unknown group id | Not-found page; API 404 „Nie znaleziono grupy.” | „Nie znaleziono tej strony.”; API 404 with the Polish message | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/an-21-group-stats-forbidden-phone.png`, `screenshots/an-15-group-stats-not-found-phone.png`
- **Acceptance criteria checklist**:
  - [x] 403 Polish copy
  - [x] 404 Polish copy and `notFound()`
  - [x] links hidden for non-leaders

### 4.13 Organization „Twoja strona (90 dni)” — ✅ Passed
- **User story / acceptance criterion**: US5; R17; `component:organization-page-traffic`; Success criterion 20
- **Preconditions**: leader owns „Fundacja E2E …” (5 page views yesterday); a second Organization „zespol-k” with 3 views from instagram

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Owner opens `/organization/stats` (phone) | Section after the tiles: views, visits, sources | „Twoja strona (90 dni)”: 5 wyświetleń strony, 5 wizyt; bezpośrednio 3, inne 2 | ✅ |
| 2 | ADMIN opens the public page of another Organization | Same section in the admin stats panel | „TWOJA STRONA (90 DNI)”: 3 wyświetlenia strony, 3 wizyty, l.instagram.com 3 | ✅ |
| 3 | `GET /api/admin/organizations/{slug}/stats` | `traffic` key, int counters | `traffic {page_views_90d: 3, visits_90d: 3, sources_90d: [...]}` | ✅ |
| 4 | Flag off | Section hidden | Hidden | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/an-16-organization-stats-traffic-phone.png`, `screenshots/an-17-public-org-admin-panel-traffic-desktop.png`
- **Acceptance criteria checklist**:
  - [x] owner section
  - [x] admin section on the public page
  - [x] hidden on null

### 4.14 `/privacy`, footer and register line — ✅ Passed
- **User story / acceptance criterion**: US6; R6; §8; Success criterion 6
- **Preconditions**: anonymous and logged in

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/privacy` | Title „Polityka prywatności – gooo”; 8 sections; placeholders; honest phrase and objection copy | All 8 sections; placeholders `[NAZWA ADMINISTRATORA]`, `[ADRES]`, `[E-MAIL]`, `[OKRES]`, `[DOSTAWCA HOSTINGU]`, `[DATA OSTATNIEJ ZMIANY]`; phrase sentence and objection sentence exactly as specified | ✅ |
| 2 | Footer „Prywatność” on a phone | Visible above the bottom nav | Link bottom 754 px < nav top 773 px; topmost element at its centre is the link | ✅ |
| 3 | Register tab | „Zakładając konto, potwierdzasz, że znasz naszą Politykę prywatności.” → `/privacy` | Present, href `/privacy` | ✅ |

- **Issues observed**: §5.4 Cosmetic 3 (footer tap target)
- **Evidence**: `screenshots/an-18-privacy-desktop.png`, `screenshots/an-19-privacy-footer-phone.png`, `screenshots/an-20-register-privacy-line-phone.png`
- **Acceptance criteria checklist**:
  - [x] `/privacy` reachable from the footer and the register form
  - [x] footer not hidden by the bottom nav

### 4.15 Flag off — ✅ Passed
- **User story / acceptance criterion**: R7; D1; Success criterion 7
- **Preconditions**: backend restarted with `ANALYTICS_ENABLED=false` (startup line `… ANALYTICS_ENABLED=False`)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | `POST /api/visits` | 204, no write | 204; `analytics_events` count 73 → 73 | ✅ |
| 2 | `/admin/analytics` | „Analityka wyłączona — …” | Exact copy | ✅ |
| 3 | `/groups/{id}/stats` | „Statystyki są chwilowo wyłączone.” | Exact copy | ✅ |
| 4 | `/organization/stats` | No traffic section | Absent | ✅ |

- **Issues observed**: §5.4 Cosmetic 2 (startup log wording vs spec R7)
- **Evidence**: `screenshots/an-22-admin-analytics-disabled-desktop.png`, `screenshots/an-23-group-stats-disabled-desktop.png`
- **Acceptance criteria checklist**:
  - [x] disabled admin state
  - [x] beacon 204 without a write
  - [x] reads disabled

## 5. Discrepancies

### 5.1 Critical
_None observed._

### 5.2 Major
_None observed._

### 5.3 Minor
**Minor 1 — Horizontal page scroll on phones on `/admin/analytics`**
- **Spec requirement**: Visual Design §`screen:admin-analytics-*` item 3 („2 columns on a phone”); `standards/frontend/responsive.md` (mobile first, fluid layouts); Accessibility „the same data is in an `sr-only` table”.
- **Expected**: The page fits 390 px with no sideways scroll; only the cohort table scrolls inside its own box.
- **Actual**: `document.documentElement.scrollWidth` = 542 at a 390 px viewport, and the page pans 166 px into an empty strip. The cause is `<table className="sr-only">` in `features/analytics/charts/FunnelBars.tsx:61` (about 512 px wide). `ColumnChart.tsx:63` and `Sparkline.tsx:54` use the same pattern; a table ignores the 1 px width under auto table layout, so its box still widens the document.
- **Evidence**: `screenshots/an-06-admin-analytics-phone-horizontal-scroll.png`, `screenshots/an-05-admin-analytics-phone.png`
- **Root cause hypothesis**: Tailwind `sr-only` on the `<table>` element itself. `width:1px; overflow:hidden; position:absolute` does not shrink a table box.
- **User impact**: Admin on a phone. The page wobbles sideways and shows blank space on the right. No data is lost and the content stays readable.
- **Recommended fix**: Wrap each screen-reader table in `<div className="sr-only">…</div>` and drop `sr-only` from the `<table>`, in all three chart components. Add a regression check (e.g. the `charts.test.tsx` assertion that the `sr-only` class sits on a wrapper, or a layout check).
- **Workaround**: Use the page on a desktop, or ignore the sideways pan.

### 5.4 Cosmetic
**Cosmetic 1 — The active tile has no „wg działań” suffix during backfill**
- **Spec requirement**: Visual Design item 3: „Aktywni (7 dni, wg działań)” when `active_basis = actions`; mockup `admin-analityka-etap-1-liczenie-historii.html` shows the suffix in the backfill state.
- **Expected**: The backfill screen labels the tile „Aktywni (7 dni, wg działań)”.
- **Actual**: „Aktywni (7 dni)”. During oldest-first backfill the `to` day is not yet computed, so `active_basis` is unknown and the frontend shows no suffix.
- **Evidence**: `screenshots/an-02-admin-analytics-backfill-desktop.png`
- **Root cause hypothesis**: `active_basis` is read from the `to` day only; it is null until backfill reaches yesterday.
- **User impact**: For the few hours of the first backfill the tile does not say its numbers come from actions. All values in the current period are 0 at that time anyway.
- **Recommended fix**: Optional. Either treat a null basis as `actions` in the label, or accept the behaviour and note it in the spec.
- **Workaround**: None needed; the label corrects itself when backfill reaches yesterday.

**Cosmetic 2 — The startup log line differs from spec R7**
- **Spec requirement**: R7 and runbook step 6 in spec §10 say „startup log line `analytics: enabled=…`”.
- **Expected**: `analytics: enabled=True`.
- **Actual**: `MODERATION_TEXT_ENABLED=… EMBEDDINGS_ENABLED=… ANALYTICS_ENABLED=True` (combined line). The runbook in `architecture.md` (step 6) already greps for `ANALYTICS_ENABLED=True`, so code and runbook agree; only the spec text drifts.
- **Evidence**: backend startup log (presence-only check; no values printed)
- **Root cause hypothesis**: The flag was added to the existing combined feature-flag log line.
- **User impact**: Operators following the spec text would grep the wrong string. The runbook is correct.
- **Recommended fix**: Update spec R7 and §10 to the combined line, or leave it as is; the runbook is the operative document.
- **Workaround**: Use the runbook's grep.

**Cosmetic 3 — The footer „Prywatność” tap target is about 15 px tall**
- **Spec requirement**: §7 „a small, discreet row with a „Prywatność” `Link`”; `standards/frontend/accessibility.md`.
- **Expected**: A comfortable touch target (WCAG 2.5.8 recommends at least 24×24 px).
- **Actual**: The link box is 15 px tall at 390 px (top 739, bottom 754).
- **Evidence**: `screenshots/an-19-privacy-footer-phone.png`
- **Root cause hypothesis**: The link has no vertical padding or `min-h`.
- **User impact**: Slightly harder to tap on a phone.
- **Recommended fix**: Give the link `inline-flex min-h-6` (or `py-1`).
- **Workaround**: None needed.

## 6. Console & Network Errors
| Source (file:line) | Message | Frequency | Severity | Impact |
|---|---|---|---|---|
| accounts.google.com/gsi/button | 403; `[GSI_LOGGER] The given origin is not allowed for the given client ID.` | every `/login` load | Cosmetic | Pre-existing dev setup (localhost not an allowed GIS origin); unrelated to analytics |
| `/api/groups/{unknown}/stats` | 404 | 2 (intentional probe) | — | Expected for scenario 4.12 |
| `/api/groups/{id}/stats` as member | 403 | 1 (intentional) | — | Expected for scenario 4.12 |
| `/api/admin/analytics?period=14` | 400 | 1 (intentional) | — | Expected validation |
| `/api/admin/analytics` as member | 403 | 1 (intentional) | — | Expected |
| `/api/organizations/mine` | 404 | several, member account | — | Pre-existing: an account without an Organization |
| `/api/groups/{id}/members`, `/terms/{id}/attendees`, `/attendance` as member | 403 | 1 each | — | Pre-existing access rules |

No JavaScript exceptions and no backend tracebacks were logged; there were no `analytics ingest failed` or `analytics rollup` WARNINGs. The backend uvicorn access log has one line per `POST /api/visits` (55 lines); see Open Questions / Risks.

## 7. Spec Alignment
- **Fully implemented**:
  - R3 rollup (14 days per run, 10 cohorts each run, idempotent);
  - R4/R5 admin read and page (all states, 7/30/90, sections);
  - R6 `/privacy`, footer, register line;
  - R7 flag;
  - R9 ingest (validation, bots, own host, slug resolution, flag-off no-op);
  - R10 tracker plus `X-Visit-Id`;
  - R11 server events;
  - R12 E2 admin sections incl. DAU/WAU/MAU;
  - R15/R16 group stats and links;
  - R17 Organization traffic (owner and admin).
- **Partially implemented**: R5 responsive behaviour. The phone layout works, but the page scrolls sideways (§5.3 Minor 1).
- **Not implemented**: _None observed._
- **Extra (unspecified) behavior**:
  - Search phrases containing a 3-digit run or „@” are dropped at ingest (the `search` row keeps `mode`/`total` but no `phrase`). That is stricter than the spec, which filters them at rollup, and consistent with `/privacy` („pomijamy”).
  - The group stats row matching the hash also gets `aria-current="true"`.

## 8. Variances from Plan
- **Time shifting**:
  - Raw `analytics_events` created during the run (all today) were moved back one day by SQL, and yesterday's rollup marker was deleted and recomputed, so the "data to yesterday" screens had data.
  - The two test meetings were moved to 10 and 3 days ago, their RSVP `created_at` set before them, and the closed list's `attendance_closed_at` moved back one day. Terms cannot be created in the past through the API.
- **Synthetic traffic**: Landings from `m.facebook.com`, UTM `FB/grudzien`, `www.google.com` and `duckduckgo.com`, Organization views, a bot, invalid bodies, a signup inside a visit and 5 search phrases were sent by an httpx script with a browser user agent, not by clicking through real external sites.
- **Rollup trigger**: `run_rollup` was called from a Python snippet (6 passes to drain the 77-day backfill) instead of waiting for the 15-minute job.
- **Not exercised**:
  - Google sign-in/signup: the GIS origin is not allowed on localhost.
  - nginx 429/413 and `access_log off`: dev uses `next dev` rewrites, with no nginx.
  - Own-host detection for `APP_PUBLIC_BASE_URL` subdomains: the backend dev env has no such variable. A `kluby.lvh.me` referrer was therefore stored as a source, which is correct for this config.
  - The „wg działań” label on a computed actions-basis `to` day.
  - The PLUGIN_MANAGEMENT-only `/admin` redirect.
  - The 200-events-per-visit cap.
  - A signup through the UI form (covered via the API with an `X-Visit-Id` header).
- **Measurement method**: Request headers and beacon bodies were read with Playwright request listeners. Tokens and passwords were never printed. The ADMIN grant on the test account was revoked at the end, and the temporary credential file was deleted.

## 9. Evaluation Against Exit Criteria
| Criterion (from spec) | Status | Evidence |
|---|---|---|
| 1. `analytics_rollup_days` covers first signup → yesterday; log line | ✅ | 77/77 after 6 runs; `backfill {done_days: 77, total_days: 77}` (log line not observed because the rollup was called directly) |
| 2. `/admin/analytics` ADMIN only; `/admin` leads there; 7/8 tiles with deltas and sparklines | ✅ | §4.1, §4.3, §4.4; member → 403 |
| 3. Daily domain metrics equal manual SQL; SWAP once | ⚠️ | Not re-derived by hand in E2E (covered by backend tests); values plausible (Wymienię 2 wymiany) |
| 4. 10 cohorts on the first run; weakest step; in-progress; `first_listing` via giver | ✅ | §4.3 step 5 |
| 5. „wg działań” label and E2 placeholder before events | ⚠️ | Placeholder ✅; label not observed (§5.4 Cosmetic 1) |
| 6. `/privacy` from footer and register form | ✅ | §4.14 |
| 7. Flag off: disabled panel, beacon 204 without a write, reads disabled | ✅ | §4.15 |
| 8. Re-roll gives identical rows | ✅ | §4.9 step 4 (md5 equal) |
| 9. One `page_view` per path change; none for query changes or `/admin*` | ✅ | §4.7 |
| 10. UTM / `m.facebook.com` source and campaign; no landing after login/logout | ✅ | §4.4 step 6, §4.7 steps 3–5 |
| 11. No cookies or storage; `X-Visit-Id` on every call | ✅ | §4.7 steps 2, 8 (localhost; `lvh.me` not exercised) |
| 12. Login/signup/search events; fail-open | ⚠️ | Events ✅ (email); Google and DB-failure paths not exercised in E2E |
| 13. Phrase threshold and digit/@ exclusion | ✅ | §4.4 step 7 |
| 14. Same-visit signup in the visit funnel | ✅ | §4.9 step 3 |
| 15. 60-day purge keeps sums | ⚠️ | Not exercised (no events older than 60 days) |
| 16. Bots and cap not stored; nginx 429; no access log | ⚠️ | Bot ✅; cap and nginx not exercised in dev |
| 17. Leader sees the links and stats; live/frozen „Przyszło” | ✅ | §4.10, §4.11 |
| 18. Non-leader 403, missing 404, no other data | ✅ | §4.12 |
| 19. Term views count for the group; < 3 → „inne” | ✅ | §4.11 steps 3–4; §4.4 step 6 |
| 20. Organization section for owner and ADMIN; hidden on null | ✅ | §4.13 |

## 10. Recommendations
- **Must fix before merge**: _None._
- **Should fix soon**: §5.3 Minor 1 (wrap the `sr-only` chart tables in a `div` so phones do not scroll sideways).
- **Nice-to-have**: §5.4 Cosmetic 1 (treat a null basis as „wg działań” during backfill, or document it), §5.4 Cosmetic 2 (align spec R7 with the combined startup line), §5.4 Cosmetic 3 (larger footer tap target).

## 11. Artifacts
- **Screenshots**: `verification/screenshots/` (25 files: 20 app captures `an-*.png` and 5 rendered mockups `mockup-m*.png`)
- **Visual-fidelity report**: `verification/visual-fidelity.md` (+ `visual-fidelity.html`)
- **Console log dump**: inline in §6

## 12. Conclusion
**GO WITH CAVEATS**: the analytics feature works end to end from the user's side across all three stages, desktop and phone. There are no Critical or Major findings. Collection, rollup, reads and the flag-off states match the spec, and the privacy rules (phrase threshold, digit/@ exclusion, no storage or cookies) hold in practice. Recommended next step: fix-then-merge for the one Minor phone-overflow defect (a few lines in three chart components). It can also be merged as is and fixed right after, since it does not affect data or function.

## Post-E2E fixes (applied after the run, at the owner's request)
| Finding | Fix | Check |
|---|---|---|
| Minor 1: phone horizontal scroll on /admin/analytics | sr-only tables wrapped in `<div className="sr-only">` (FunnelBars.tsx:61, ColumnChart.tsx:63, Sparkline.tsx:54) | charts tests updated |
| Cosmetic 1: active label missing „wg działań” during the first backfill | `active_basis !== "events"` (AnalyticsPage.tsx:139) | `it.each` test for actions / null / events |
| Cosmetic 3: small footer tap target | link `inline-flex min-h-11 items-center px-3`, footer padding reduced (SiteFooter.tsx:9-13) | PublicLayout test |
Result: 5 files / 52 tests pass, tsc 0, eslint 39. The screenshots above predate these fixes.
