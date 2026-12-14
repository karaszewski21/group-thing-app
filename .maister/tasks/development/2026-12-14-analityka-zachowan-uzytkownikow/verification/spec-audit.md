# Spec Audit: Analityka zachowań użytkowników (E1 + E2 + E3), pre-implementation

## TL;DR
Verdict: **pass-with-concerns** (⚠️ Mostly Compliant). 0 critical, 5 high, 9 medium, 12 low.
Most of the spec's claims about the code hold: the matrix, boundary tests, session factory, stats timeout, slug lists, nginx, admin nav, the facade's `Navigate` and the attendee page's group id.
Five gaps would ship visibly wrong numbers or break privacy or dev, and each is a small spec edit: cohorts never backfilled, `attended` frozen before presence is marked, search phrases linkable to accounts, the host nginx logging the beacon, and `crypto.randomUUID` on http dev.
One claim the writer flagged is wrong: **terms have no `deleted_at`** (and no `title`).

## Key Decisions
- Severity High only where the shipped feature would show systematically wrong numbers, break a privacy promise in production, or break every API call in the documented dev setup — not for wording or test mechanics.
- The 32-row "Changes" table is judged justified overall (rows 24, 25, 28, 31, 32 trace to mockups or `brief.md:35`); row 26 is consistent on its own but exposes H1.
- Medium for implementability gaps (missing columns, guard-test collisions) that an implementer would hit at once and resolve ad hoc.

## Open Questions / Risks
- Should `/api/analytics/events` move to a neutral path because of ad blockers (M9)? It needs a decision before nginx, the matrix and the tests pin the path.
- Privacy wording for search phrases and the "3 osoby" threshold (H3, M5) is the owner's call. The spec must either change the data flow or the text.
- `attended` source (H2): re-roll a trailing window vs. read live counts for the 10 terms. Pick one before planning.

---

## Verification of the flagged assumptions

| Assumption | Result | Evidence |
|---|---|---|
| `TermAttendeesPage` has the term's group id | **True** | `src/frontend/src/features/meetings/TermAttendeesPage.tsx:23-25` (`attendeesRead.term?.group_id`, `attendeesRead.group`); `TermResponse.group_id` at `src/backend/app/groups/schemas.py:288` |
| Routing facade offers a client redirect for `app/admin/page.tsx` | **True, with a caveat** | `Navigate` at `src/frontend/src/routing/navigation.tsx:148-157`. But `app/admin/page.tsx` sits **outside** `admin/(shell)`, so it has no `ClientOnly`/`AuthGuard` (`app/admin/(shell)/layout.tsx:9-19`); see M8 |
| Terms have `deleted_at` ("live terms") | **False** | `Term` (`src/backend/app/groups/models.py:270-367`) has no `deleted_at` and no `title`; the `deleted_at` at line 384 belongs to `NeededItem`. No code or migration deletes terms (grep for `delete(Term`/`DELETE FROM terms`: none). See M1 |

Other claims checked and confirmed:
- Alembic head is `0125_conversation_archive_term_org.py`.
- `app.db.async_session_factory` is a module attribute (`app/db.py:18`). `main.py:36` imports it by name, and tests patch `main.async_session_factory` (`tests/test_email_config.py:271`, `tests/test_wants_embeddings.py:398`).
- `_stats_time_limit` and `STATS_TIMED_OUT_MESSAGE` are at `app/pages/application/account_reads.py:39, 94-105`. The Organization budgets 6/5 are at `tests/test_organization_stats.py:59-60`.
- `holds_active_leadership` accepts a correlated column (`app/groups/infrastructure/membership.py:91-106`).
- `EventNotFound` overrides `args` (`app/events/service.py:65-70`), and `AccessDeniedException.public_message` exists (`app/core/errors.py:53-58`).
- Row 26 `^/api/groups(/.*)?$` would swallow `/api/groups/{id}/stats` (`app/core/authorization_matrix.py:128`), so "before row 26" is required.
- There are 3 raw fetches in `auth/AuthContext.tsx:117,136,159`.
- `privacy` is not yet reserved. The 3 lists exist (`app/organizations/slugs.py`, `routing/reservedSlugs.ts`, `routing/subdomains.ts:11`), and `APEX_ONLY_SEGMENTS` derives from `RESERVED_SLUGS` (`subdomains.ts:100-102`), so `/privacy` becomes apex-only automatically.
- nginx `token_safe` access log, the zones and `@too_many_requests` are at `src/frontend/nginx.conf:3-9`, `nginx/locations.conf:8,68-71`. `real_ip` comes from `40-public-host.sh:47-48`, so the per-IP limit is per real client.
- `AdminNav.tsx` and `adminSections.ts` are Polish (`components/layout/AdminNav.tsx:85-112`). `/groups` is in `PROTECTED_PREFIXES` (`routing/paths.ts:181-201`).
- `events.starts_at` is naive Warsaw (`app/events/models.py:5,59`).
- `reservations.*_user_id` → `users.id`, and both SWAP legs point at each other (`app/inventory/models.py:298-334`, `app/groups/application/term_item_listings.py:1355-1356`), so "smaller id" counts a swap once.
- `BackgroundTasks` is not used anywhere yet (new pattern, as stated).

---

## Critical Issues
None.

## High

### H1 — Activation cohorts older than 6 weeks are never computed on a fresh deploy
- **Spec:** §4 "Activation cohorts: … Recompute the last 6 weekly cohorts", but the response has 10 cohorts (table row 26), and the bars sum "the 4 last complete cohorts" (`in_progress` iff `week_start + 36 > to`).
- **Evidence:** the cohorts shown that are 7–10 weeks old (the complete ones the bars rely on) were only ever computed while they were "recent". On the first `ANALYTICS_ENABLED=true` run (or after a fresh DB) they never get rows. The day backfill does not compute cohorts (cohorts run "once per run, after the days").
- **Impact:** the „Lejek aktywacji” bars and the table read 0 for the complete cohorts for weeks after launch. Success criterion 4 fails.
- **Fix:** recompute every cohort with `week_start ≥ monday(to) − 9 weeks` (the 10 displayed) on each run, still one statement. Alternatively, recompute all cohorts from `start_day` that have no `signup` row while their week has signups. Add a test: a fresh DB with signups 9 weeks ago gives a non-zero complete cohort.

### H2 — `attended` (and `returning_attendees`) frozen before presence is marked
- **Spec:** §4 "`attended` counts `present_marked_at IS NOT NULL` on the meeting day". A day is rolled up once (marker present → skipped) shortly after it ends.
- **Evidence:** presence is ticked by the organizer at or after the meeting, and the list stays open until `occurs_on + auto_close_days` (`app/groups/application/attendance_points.py:89,289`, configurable 1–90 days, `app/points/application/config.py:26`). Marks made the next day or later never reach day `d`'s rows. Only a `ROLLUP_VERSION` bump would fix them.
- **Impact:** the organizer's „przyszło”, the 90-day „obecnych”, „powracających” and the hint „Sporo zapisanych nie przychodzi” become systematically wrong. That is core E3 value.
- **Fix (pick one):** (a) each run, also re-roll the domain part of the trailing `max(auto_close_days)` days (cap 14, i.e. `MAX_DAYS_PER_RUN`). (b) date `attended`/`returning_attendees` by `terms.attendance_closed_at` (frozen at close, `models.py:358`), which makes them final when counted. (c) read per-term `attended` live in statement 3 of group stats (budget unchanged). Add a test: presence marked on `d+1` shows up.

### H3 — `/privacy` says search phrases are not linked to the account, but `visit_id` links them
- **Spec:** §8 item 4 „Search phrases are recorded without a link to the account”. §3 search events store `visit_id` from `X-Visit-Id` with `party_id = None`. Page views of the same visit store `party_id`.
- **Evidence:** a join `analytics_events s JOIN analytics_events p USING (visit_id) WHERE s.name='search' AND p.party_id IS NOT NULL` re-identifies a logged-in searcher for 60 days. The D3 runbook step 8 deletes only `WHERE party_id = …`, so that person's search rows (and their anonymous same-visit rows) survive an objection.
- **Fix:** either (a) change the text to say phrases are stored for up to 60 days with the visit identifier and only aggregated phrases are shown, and make runbook step 8 delete `WHERE party_id = :p OR visit_id IN (SELECT visit_id FROM analytics_events WHERE party_id = :p)`; or (b) drop the link. The phrase threshold needs distinct visits, so store a per-day salted hash of `visit_id` on search rows instead of the raw id. (a) is the minimal change.

### H4 — The production host nginx logs every beacon with IP, user agent and referer
- **Spec:** R14 / success criterion 16 „The beacon location writes no nginx access log”; row 8 (C8) "so the privacy promise stays true".
- **Evidence:** production traffic passes the host vhost `deploy/host-nginx-gooo.pl.conf:15-37` (a single `location /`, default `combined` log with `$remote_addr`, `$http_user_agent`, `$http_referer` and the full `$request`). `access_log off` in `src/frontend/nginx/locations.conf` only silences the stack's own nginx.
- **Fix:** add `location = /api/analytics/events { access_log off; proxy_pass http://127.0.0.1:8180; … same headers … }` to `deploy/host-nginx-gooo.pl.conf`. List it in R14/R18 and in the runbook (copy, `nginx -t`, reload) before step 5. Extend the smoke test to `grep -c analytics/events /var/log/nginx/access.log` returning 0 (no personal data printed).

### H5 — `crypto.randomUUID()` is unavailable on the documented http dev origin
- **Spec:** §3 `getVisitId()` uses `crypto.randomUUID()`, and `api/client.ts` adds `X-Visit-Id` to **every** request.
- **Evidence:** dev runs on `http://lvh.me:5173` / `:5174` (INDEX tech-stack; `APP_PUBLIC_BASE_URL`). That is not a secure context (only `localhost`/`*.localhost`/loopback IPs are), and `crypto.randomUUID` is `[SecureContext]`. An unguarded call throws inside `client.ts` and breaks every API call in dev and on any http deployment. The existing use in `plugin-sdk/messaging.ts:13` runs only in the plugin iframe.
- **Fix:** generate the UUID with `crypto.getRandomValues` (available in insecure contexts), or fall back to it when `randomUUID` is missing. Wrap header building so analytics can never throw from `client.ts` or `AuthContext`. Add a test that stubs `crypto.randomUUID` as undefined.

---

## Medium

### M1 — Terms have no `deleted_at` and no `title`
- **Spec:** §5 group stats "the last 10 past **live** terms" with fields `{term_id, occurs_on, **title**, …}`.
- **Evidence:** `app/groups/models.py:270-367`. `TermResponse` has no title either (`schemas.py:283-302`).
- **Fix:** define "past terms" as `circle_group_id = :g AND occurs_on < local_now()` (terms are never deleted; group deletion is already a 404). Drop `title` from the response and the key-set test; the mockup's table shows only the date.

### M2 — Matrix placement is ambiguous and collides with more offset tests than named
- **Spec:** row 95 "near 78/79", row 96 "next to 89/91". It names only `patterns[row_69 + 8]` and `test_matrix_rows89to91_followRow81BeforeCatchAll`.
- **Evidence:** `tests/test_authorization_matrix.py:375-398` (`test_matrix_emailRows_orderedAfterRows73And69`) pins the slices `row_69+1:+5` (78–81) and `row_69+5:+8` (89–91). Inserting 95 between 79 and 80, or 96 between 89 and 91, breaks those too. `:401-420` pins `row_81+1:+4` and `row_81+4` = catch-all.
- **Fix:** pin the exact positions. Rows 95 and 96 go directly after row 91, before the catch-all (then exactly the two named assertions change to point at the new rows). Row 97 goes directly after row 71 (payment) and before row 26 (the `row_71 == row_70 + 1` test at `:853-856` still holds). Add new order tests for 95/96 and 97.

### M3 — Allowing analytics `infrastructure/` to import source modules' models breaks the `wants` boundary
- **Spec:** table row 1 "`infrastructure/` may also import the source modules' models". §4 uses `wants` for `wants_created` and the actions basis.
- **Evidence:** `tests/test_module_boundaries.py:33,67-77`: `MODULES = ("pages", "search", "wants")`, and importers of `app.wants` must be exactly `["main.py"]`. Points reads wants via a Core `table()` ref (`app/points/infrastructure/wants_acl.py:9`).
- **Fix:** state that `wants` (and anything in `MODULES`) is read through Core `table()/column()` refs only. Prefer Core refs for all source tables, as §4 already says ("via ACLs, Core table refs").

### M4 — Full page loads after login, registration and logout create fake "direct" landings
- **Spec:** "The first send per module life has `landing=true` with `document.referrer`". Own-host referrers give `source = null` → `bezposrednio`.
- **Evidence:** the frontend standard forces a full page load after a session change (`<Navigate … reload />` in `auth/AuthGuard.tsx:45`, `window.location` on logout). Each reload starts a new module life, so a new `visit_id` plus a landing with an own-host referrer.
- **Impact:** visits and the "bezpośrednio" source are inflated on every login, signup and logout, and `/` dominates „Najczęstsze wejścia”. This is systematic, not the "a little" the risks section accepts.
- **Fix:** send `landing=true` only when `document.referrer` is empty or a foreign host. An own-host referrer means a continuation (`landing=false`, no source/UTM). Add a tracker test.

### M5 — The phrase threshold counts visits, but `/privacy` says "3 osoby"
- **Spec:** §4 `search_phrase` "≥ 3 distinct visits"; §8 item 4 "only phrases typed by ≥ 3 people".
- **Evidence:** a visit resets on every reload and new tab (in-memory id), so one person can surface any phrase with 3 reloads. The protection is weaker than promised.
- **Fix:** align the text ("wpisane w co najmniej 3 różnych wizytach"), or raise `MIN_DISTINCT_FOR_PHRASE` (e.g. 5) and say so. Same for the footnote copy in screen item 9.

### M6 — Numeric types of the read APIs are unspecified (`NUMERIC` → JSON strings)
- **Spec:** `analytics_daily.value NUMERIC(14,2)`; responses list `value`, `previous`, `delta_pct`, `views` and so on without types.
- **Evidence:** Pydantic v2 serialises `Decimal` as a string. The project's money convention (`standards/backend/models.md`) makes decimal strings the default, but these are not money.
- **Fix:** state that counters are `int` (cast in SQL or the schema), `handover_hours_p50` is a `float` with 1 decimal, and `delta_pct` is a `float` with 1 decimal or `null`. Mirror this as `number` in `api/analytics.ts`/`api/groups.ts`, and add a schema test.

### M7 — "After the response" cannot be pinned with the planned tests; job patch target is inconsistent
- **Spec:** budgets row "Login / register / Google / search before the response | unchanged"; `test_analytics_record.py` "producers' budgets unchanged". Row 12: the factory is referenced as `app.db.async_session_factory` "in `record.py`, `ingest.py` and the job".
- **Evidence:** httpx `ASGITransport` (the `client` fixture) returns only after the ASGI call ends, background tasks included. So `count_queries(engine)` around a request with the flag on also counts the background `SET LOCAL` + `INSERT` (the patched factory yields a session on the same engine). The job wrapper lives in `main.py`, which imports the factory by name (`main.py:36`); existing job tests patch `main.async_session_factory`.
- **Fix:** pin the producer budgets with the flag on and the analytics factory patched to a session on a **separate engine** not observed by `count_queries`. Alternatively, assert the extra statements are exactly the 2 analytics ones. Say the job wrapper follows the `main.async_session_factory` pattern, and only `record.py`/`ingest.py` look up `app.db.async_session_factory`.

### M8 — The `/admin` client redirect lacks auth and SSR handling
- **Spec:** "`app/admin/page.tsx` becomes a client component that redirects with the routing facade (`replace`)".
- **Evidence:** the page is outside `admin/(shell)`, whose layout supplies `ClientOnly` + `AuthGuard` (`app/admin/(shell)/layout.tsx:9-19`). Permissions come from the session (`useAuth`).
- **Fix:** `"use client"` page rendering `<ClientOnly><AuthGuard><AdminHomeRedirect/></AuthGuard></ClientOnly>`, where the inner component returns `<Navigate to={adminHomePath(permissions)} replace />`. Add an `ssrSafety.test.tsx` case and a `homePath.test.ts` row.

### M9 — Ad blockers may block `/api/analytics/events`
- **Evidence:** common privacy filter lists match generic `/analytics/` URL paths. Blocked beacons bias every E2 number (visits, sources, funnel, organizer views), with no error visible.
- **Fix:** decide before planning. Either use a neutral path (e.g. `POST /api/v/pv`) consistently in the matrix row, nginx and the tests, or keep the path and add the bias to Open Questions / Risks and the admin footnote.

---

## Low

| # | Finding | Evidence | Fix |
|---|---|---|---|
| L1 | The link is placed "after „＋ Nowe spotkanie”", but the organizer actions are „+ Termin” and „Edytuj” | `features/groups/GroupDetailsPage.tsx:53-70` | Place „📊 Statystyki” after „Edytuj” inside `organizerActions` (shown only when `leads`) |
| L2 | Standards line says "radiogroup period switch", but `AdminFilterChips` is `role="group"` with `aria-pressed` | `features/admin/AdminFilterChips.tsx:18-27` | Say "`AdminFilterChips` (pressed toggles)" or build a radiogroup |
| L3 | "Colours from the existing admin (Chakra + tokens)", but the AdminV19 admin components are Tailwind | `features/admin/AdminPageHeader.tsx:17-26` | Say Tailwind tokens for the admin page |
| L4 | `traffic` changes the pinned exact key set; the TS type is optional although the backend always sends it | `tests/test_organization_stats.py:61,161`; `api/organizations.ts:74` | Add `traffic` to `STATS_KEYS`; type it `traffic: OrganizationTraffic \| null` and update the typed fixtures |
| L5 | `classifyRoute` rule for 2nd+ non-reserved non-UUID segments is unspecified; uppercase segments fail the backend regex (silent 400) | §3, ingest regex `^/[a-z0-9\[\]/_-]*$` | Map any other segment to `[x]` (or drop the event), lowercase first; add table rows |
| L6 | `internalPathname` is redundant: `useAppPathname()` already returns the internal path | `routing/navigation.tsx:176-178` | Key the effect on `useAppPathname()` |
| L7 | When `active` is null is unstated; "„Ruch” section" does not exist in the screen list (item 8 hosts the line) | §5 table, row 25, screen item 8 | `active` is null iff E2 keys are null; put the line under „Skąd przychodzą” |
| L8 | Privacy external services omit the VPS hosting provider (a processor of the server logs) | §8 item 6 | Add `[DOSTAWCA HOSTINGU]` placeholder |
| L9 | `returning` (group, 90 days) sums daily person-attendances, but the label „powracających” reads as distinct people | §4 group scope, screen item 3 | Define it as returning attendances, or compute distinct people at read time |
| L10 | `rsvps` by `created_at` misses re-RSVPs that reactivate a withdrawn row (0106) | INDEX paid terms: "a re-RSVP reactivates a withdrawn row" | Document as accepted |
| L11 | Cohort and purge transactions have no stated `statement_timeout`; admin statement 2 returns every site row for up to 180 days (phrases, sources, routes) | §4, §11 | `SET LOCAL statement_timeout='30s'` in both; aggregate dimension rows per (metric, dim_value, period half) in SQL and return daily series only for KPI/market codes, still one statement |
| L12 | `auth_view` = `/login` only; signups via the in-page `AuthSheet` (event page) or Google never pass it, so the visit funnel can show signup > auth_view | §4 `funnel_visit`; INDEX "anonymous visitors get the in-page `AuthSheet`" | Steps are independent: say so in the caption, or count `signup` without requiring `auth_view` |

Also noted, no action needed:
- D2 also counts a SWAP proposer (giver of the offered-item leg) as a „first_listing” even if that item was never listed. That is acceptable under "approximate".
- The uvicorn access log sees only the nginx container IP (no `--forwarded-allow-ips`, `src/backend/Dockerfile:92,106`), so the backend log holds no client IP. Optionally filter beacon lines out of `uvicorn.access` for volume.

---

## Extra / additions review (the 32-row "Changes" table)
- Rows 1–21 apply gap-analysis C1–C13, K1–K9 and D1–D3 faithfully. Row 10 needs M2's precision, and row 12 needs M7's split.
- Row 22 (basis per day) is sound and consistent with success criterion 5. Note that server-side events alone make a day `events`-basis even if the beacon is blocked (M9).
- Rows 23, 24, 27, 28, 30, 31 and 32 match the binding mockups (checked: E1 mockup „Aktywni (7 dni, wg działań)”, „Dziennie, ostatnie 15 z 30 dni”; the full mockup's „Kampanie: grudzien (fb/post)” and „nowe”).
- Row 25 (DAU/WAU/MAU) is justified by `analysis/design-context/brief.md:35`.
- Row 26 (10 cohorts) is internally consistent, but see H1.
- Row 29 is fine.
- No unjustified scope expansion found.

## Standards compliance
- Warsaw clock: `clock.local_now()`, plus the new `day_bounds_utc` on top of `local_to_utc` (`app/core/clock.py:43`); analytics added to `_GUARDED_DIRS` (`tests/test_domain_clock_guard.py:27-36`). OK.
- Query timeouts: `SET LOCAL` on reads, ingest and per-day rollup. OK, except L11.
- Data fetching: TanStack hooks, plus the documented imperative `sendPageView` exception. Exposing 403/404 should follow the `useGroupDetails` `denied`/`notFound` flags pattern rather than raw status. OK.
- Money: not applicable, but see M6 for `NUMERIC` serialisation.
- Migrations: explicit names, `lock_timeout`, round-trip with `finally: upgrade head + engine.dispose()`, unguarded lossy downgrades documented. OK. `NULLS NOT DISTINCT` is supported on SQLAlchemy 2.0.44 / PG 18.
- Security: matrix rows with tests, Bearer-only on POST (the cookie is GET/HEAD only per `_COOKIE_METHODS`), `private, no-store`. OK.

## Recommendations (in order)
1. Edit the spec for H1–H5 and M1–M3 before planning; they change SQL, nginx and the client.
2. Decide M9 (beacon path) and the H2 option, then record them in Key Decisions.
3. Apply M4–M8 and the Low items as spec wording; none needs a new decision except the M5 text, which is the owner's call.
