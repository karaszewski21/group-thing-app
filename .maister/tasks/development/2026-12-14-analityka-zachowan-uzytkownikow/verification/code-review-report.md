# Code Review Report

**Date**: 2026-12-14
**Path**: user-behaviour analytics feature (`src/backend/app/analytics/**`, alembic 0126/0127, producer `analytics_acl.py` files, `app/core/stats_timeout.py`, matrix rows 95–97, `app/main.py` job wiring, frontend `features/analytics/**`, `features/admin/AnalyticsPage.tsx`, `features/groups/GroupStatsView.tsx`, `api/analytics.ts`, hooks, nginx configs)
**Scope**: all (quality, security, performance, best practices), with emphasis on the public beacon, privacy, rollup SQL, authorization, fail-open, frontend
**Status**: ⚠️ Issues Found

## TL;DR

No critical issues. The beacon is well hardened: a strict Pydantic body with `extra="forbid"`, a route regex, slug and UUID typing, no control characters in UTM values, a 4 KB nginx body cap, a 2 r/s per-IP `limit_req`, no access log, and a real-IP setup that cannot be spoofed (the host nginx overwrites `X-Forwarded-For`). Identity comes only from a valid Bearer token. Writes fail open, and IP and user agent are never stored. The rollup is idempotent: each day is delete+insert under an advisory transaction lock, behind a `NULLS NOT DISTINCT` unique key. Group stats check 404 before 403 correctly, and the admin read is ADMIN-only.

The main risks are abuse through attacker-chosen values:
- `visit_id`, `entity_id`, `route`, `utm_*` and the referrer host all reach `analytics_daily`, which is never purged. This allows unbounded permanent row growth, inflated organizer stats, and visitor-made text on the admin and organizer pages.
- The in-memory limiter is keyed on a client-chosen UUID. It does not limit anything, and its memory grows only as fast as requests arrive.
- For 60 days, a search phrase marked "anonymous" can be re-identified through its `visit_id`.
- One frontend display bug: the activation funnel prints "−-NN%" when a later step is larger than the one before it.

## Key Decisions (observed, judged sound)

- The beacon always answers 204 and is fail-open (`ingest.py:132-141`, `record.py:281-298`): one WARNING with only the exception type, so no data leaks into logs.
- Identity only from `Authorization: Bearer` (`router/ingest.py:18-24`). The cookie and `_token` are ignored, and an invalid token makes the view anonymous instead of a 401.
- No IP, user agent or full URL columns (`models.py`, 0127). Referrers are reduced to their host server-side (`ingest.py:94-122`), and the client sends only the origin (`PageViewTracker.tsx:63-77`). Route templates replace free-text segments with `[x]` (`routeTemplate.ts:179-182`).
- Phrase privacy applies before a phrase is stored in aggregates (`privacy.py`, `rollup.py:332-373`): it must be folded, ≤ 60 characters, contain no 3-digit run and no `@`, appear in ≥ 3 distinct visits, and rank in the top 50 per day. Sources seen in fewer than 3 visits are folded into "inne" at read time.
- Rollup: `pg_try_advisory_xact_lock` per transaction, `SET LOCAL statement_timeout = '30s'`, delete+insert per day plus a marker upsert, and purge batches with `SKIP LOCKED`. The job is `max_instances=1`, and failures are logged and never re-raised (`main.py:201-229`).
- Stats reads: a shared `stats_time_limit` (5 s, `57014` → 503), a constant statement count, and `private, no-store` with `Vary`.
- Matrix: row 97 (`GET /api/groups/[^/]+/stats`, READ only, no `mcp:read`) is declared before the blanket row 26. Rows 95 (PUBLIC POST) and 96 (ADMIN) are correct.

## Open Questions

1. Should the rollup write organizer-scope rows (`term`/`group`/`event`/`organization`) only for entities that exist? Today any UUID a client sends gets permanent rows.
2. Is the 60-day link between anonymous `search` events and a logged-in person's `page_view`/`login` rows, through the shared `visit_id`, accepted by the privacy notice? (`PrivacyView.tsx` does not mention it.)
3. Should the site dimensions (`landings × route/source/utm_campaign`) be capped per day like phrases (top N), so a visitor cannot write arbitrary distinct values into permanent rows?
4. Is the backfill expected to run on production-sized source tables within the 30 s per-statement limit? Several source columns filtered by day are probably not indexed (see W6).

## Risks

- **Permanent storage growth driven by visitors**. Aggregates are never purged, and each distinct fake `entity_id`, `route`, `utm_campaign` or source adds rows per day for good. The only limit is nginx's 2 r/s per IP (~170k requests per IP per day).
- **Organizer stats can be inflated**. Anyone can post views and sources for any group, term, event or Organization id or slug.
- **Process memory**. `VisitLimiter._counts` is bounded only by unique `visit_id`s per hour, and each request can send a fresh one.
- **A backfill day that times out stalls the whole rollup**. Days are processed oldest first and the run returns on failure.

## Summary
- **Critical**: 0 issues
- **Warnings**: 7 issues
- **Info**: 9 issues

## Critical Issues

None.

## Warnings

### W1. Per-visit limiter is keyed on a client-chosen id: no protection, and memory grows only with request rate
- **Location**: `src/backend/app/analytics/application/visit_limiter.py:21-36`, `src/backend/app/analytics/application/ingest.py:133`
- **Description**: `PER_VISIT_EVENT_CAP` counts per `body.visit_id`, which the client generates. An abuser sends a new UUID with each request, so the cap never triggers. Every new UUID adds a dict entry (~150–200 B with the UUID object) that lives until the hourly clear. The only real limit is nginx (`limit_req zone=analytics_events rate=2r/s burst=20`, per real IP). Requests from many IPs, or a misconfigured `TRUSTED_PROXY` (all clients then share one key, or none), push memory up linearly. For example, 500 r/s for an hour is about 1.8 M entries, roughly 300+ MB, on a host with memory limits. The dict only reaches its peak size and then clears, so this does not leak forever, but its size is set by attackers.
- **Recommendation**: Add a hard size bound, for example clear (or refuse new keys) once `len(self._counts)` exceeds N (such as 100k). Consider also documenting that per-IP abuse is handled only by nginx. The cap stops a runaway client loop, not an attacker.
- **Fixable**: true

### W2. Attacker-chosen `entity_id`/slug creates permanent organizer-scope rows and inflates real organizers' stats
- **Location**: `src/backend/app/analytics/application/rollup.py:407-453` (`_scoped_traffic_rows`), `ingest.py:150-156`
- **Description**: For `term`/`group`/`event`, `entity_id` is any UUID and is never checked against the source tables. The rollup writes `page_views`, `visits`, `landings` and `landings × source` for every distinct `entity_id` of the day, and those rows are never purged. (Organizations are resolved by slug in SQL, so a fake slug is dropped. That path is fine.) Two effects:
  - (a) Unbounded permanent `analytics_daily` growth: up to 4+ rows per fake id per day.
  - (b) Anyone can inflate a real group's or term's "Wyświetlenia/Wizyty" and plant fake sources (via `utm_source`) on an organizer's stats page. Each source needs only ≥ 3 landings to escape folding into "inne".
- **Recommendation**: Join the scoped union to the existing ids in the rollup (`terms`, `groups`, `events`, `organizations` via the ACLs) so unknown ids produce no rows. Accept (b) for real ids as a known limit and document it in the spec and architecture risks.
- **Fixable**: false (design decision for (b); (a) is a straightforward join)

### W3. Site dimension values are not capped per day, so visitor text becomes permanent rows
- **Location**: `src/backend/app/analytics/application/rollup.py:299-320`
- **Description**: `landings × source` (from `utm_source` or the referrer host), `landings × utm_campaign` and `landings × route` are grouped over all distinct values of the day, with no top-N limit. The phrases get one (`TOP_PHRASES_PER_DAY`), these do not. `route` only has to match `^/[a-z0-9\[\]/_-]*$` up to 120 characters. Within the nginx rate, a client can create thousands of distinct values per day, each stored permanently. Visitor-chosen text such as an offensive campaign name can also reach the admin top-10 lists. React escapes it, so there is no XSS.
- **Recommendation**: Rank the values per dimension and keep the top N per day, as for phrases. Optionally drop values that appear in fewer than 2 distinct visits.
- **Fixable**: true

### W4. An "anonymous" search phrase can be linked to a logged-in person for 60 days through `visit_id`
- **Location**: `src/backend/app/search/router/search.py:92-100`, `src/backend/app/analytics/application/ingest.py:162` (page view `party_id`), `src/backend/app/auth/router.py:139-145` (login with `visit_id`)
- **Description**: Search events are written with `party_id=None`, but they carry the tab's `visit_id`. The same `visit_id` is on that tab's `page_view` rows with the Bearer user's `party_id`, and on the `login` event. A single join on `visit_id` therefore turns raw phrases back into "person X searched Y". The phrase is only cut to 60 characters, so phone numbers and e-mail addresses stay in raw form for the 60-day retention. The digit and `@` filters apply only at aggregation time. Logging in also links the visit's earlier anonymous page views to the person. This weakens the data minimisation the feature describes.
- **Recommendation**: Either strip digit runs and `@` tokens from `phrase` before storing the raw event, and do not keep `visit_id` on searches (but the "≥ 3 distinct visits" rule needs it; a per-day salted hash of `visit_id` would keep distinctness without allowing the join). Or state the linkage and the 60-day raw retention explicitly in the privacy notice and the spec.
- **Fixable**: false (privacy and design decision)

### W5. Activation funnel shows "↓ −-NN%" when a step is larger than the one before it
- **Location**: `src/frontend/src/features/analytics/metrics.ts:104-110`, `src/frontend/src/features/analytics/charts/FunnelBars.tsx:182-186,199-205`
- **Description**: `stepDrops` returns a negative number when `value > before`. `dropText` then formats `−${drop}%`, which gives "−-35%". In the activation funnel this is realistic: `first_reservation` (as taker) does not depend on `first_listing`, so it can easily be higher. Many users reserve without ever listing anything.
- **Recommendation**: Show increases as "↑ +NN%" (or hide them) when `drop < 0`, and add an `it.each` row to the metrics tests.
- **Fixable**: true

### W6. One day timing out stalls the rollup; backfill scans source tables on columns that are probably not indexed
- **Location**: `src/backend/app/analytics/application/rollup.py:113-116`, `src/backend/app/analytics/infrastructure/inventory_acl.py:66-157`, `groups_acl.py:65-115`, `users_acl.py:230-256`
- **Description**: Each backfill day runs about 15 `INSERT … SELECT` statements. They filter on `reservations.reserved_at`/`updated_at`, `item_listing_preferences.created_at`, `term_attendances.created_at`, `inventory_items.added_at`, `inventory_transactions.occurred_at` and `user_profiles.created_at`, which are probably not indexed, so each is a sequential scan. The actions-basis active users scans 31 days of all action tables per day, using an `OR` join to `user_profiles`. That is fine at demo scale, but the 30 s `statement_timeout` will eventually cancel a statement. Days are processed oldest first and `run_rollup` returns on the error, so every later run hits the same day and nothing after it is ever computed. The only symptom is a logged exception every 15 minutes.
- **Recommendation**: Measure on a production-sized copy. Add the missing range indexes (concurrently, in their own revision), or skip and record a failed day so later days can proceed. At least document the stall symptom and its recovery in the runbook.
- **Fixable**: false

### W7. Beacon writes run in the request path on the shared connection pool, with no concurrency limit
- **Location**: `src/backend/app/analytics/application/ingest.py:135-139`, `src/backend/app/db.py:16`
- **Description**: Every page view uses a connection from the default pool (5 + 10 overflow, 30 s `pool_timeout`) for one `INSERT … SELECT` with two scalar subqueries. A traffic spike or a multi-IP flood competes with user-facing requests for those 15 connections. Fail-open only applies after the 30 s pool wait. The 2 s `statement_timeout` does not cover the time spent waiting for a connection.
- **Recommendation**: Limit concurrent beacon writes with an `asyncio.Semaphore` and drop (fail-open) when it is saturated. Alternatively, queue the views in memory and batch-insert them from a background task.
- **Fixable**: true

## Informational

- **I1** `organizations_acl.py:274-276`: `func.lower(slug) == slug.lower()` prevents the use of the plain unique index on `organizations.slug`, so every beacon to an Organization page does a sequential scan. Slugs are generated lowercase (`slugify`) and the body pattern already requires lowercase, so `slug == body.entity_slug` would be enough.
- **I2** `ingest.py:81-91`: the bot regex is a user-agent blocklist. Any browser-like user agent bypasses it. This is expected and fine, but it is a measurement filter, not an abuse control.
- **I3** `ingest.py:94-122`: a referrer like `http://<anything>/` stores its arbitrary "host" as the source, up to 120 characters. React escapes it, so there is no XSS. It is covered by W3's cap.
- **I4** `reads.py:497-503`: any logged-in user can tell an existing group (403) from a missing one (404). This is intended (404-before-403) and needs a guessed UUID, so the risk is negligible.
- **I5** `rollup.py:237-284`: events-basis active users counts parties with any `page_view`/`login`. Because `party_id` comes from the Bearer token, this cannot be spoofed. Good.
- **I6** `router/admin.py:31-32`: an invalid `period` raises `ValueError` → 400 through the global handler. This runs after `require_any("ADMIN")`, so unauthenticated callers still get 401/403 first. Correct, but it relies on the generic `ValueError` handler, which turns any `ValueError` raised in `reads` into a 400 as well.
- **I7** `PageViewTracker.tsx:108-110`: a tab opened from our own site (middle-click, a new tab after the login reload) gets a new `visit_id` with no landing, so it never contributes to `visits` or the visit funnel. This is consistent with the documented definition, but it undercounts multi-tab sessions.
- **I8** `routeTemplate.ts:185-192`: person pages are sent as `entity_type: "party"` with the person's party id. They are never aggregated (`ORGANIZER_TRAFFIC_SCOPES` excludes them), but they stay in raw events for 60 days as "who viewed whose profile". Consider not sending the id when nothing uses it (minimisation).
- **I9** `src/backend/app/analytics/**/__pycache__/*.cpython-314.pyc` exist in the working tree. Check that they are git-ignored and not part of the change.

## Metrics
- Max function length: ~70 lines (`reads.admin_overview` + `_site_rows` ≈ 85 lines; `inventory_acl.daily_rows` ≈ 90 lines of declarative select list), all readable
- Max nesting depth: 3 levels
- Potential vulnerabilities: 0 critical; 3 abuse vectors (W1–W3), 1 privacy linkage (W4)
- N+1 query risks: 0 (reads are fixed statement counts; ingest is a single `INSERT … SELECT`)
- SQL injection: none. All values are bound, and the only f-strings in SQL are module constants (`STATEMENT_TIMEOUT`, `STATS_STATEMENT_TIMEOUT`)

## Prioritized Recommendations
1. Limit `analytics_daily` growth driven by visitors: join scoped traffic to existing entities (W2) and keep only the top N per day for each site dimension (W3).
2. Put a hard size limit on `VisitLimiter._counts` (W1) and a concurrency limit on beacon DB writes (W7).
3. Decide on the search/`visit_id` re-identification (W4): sanitise raw phrases and pseudonymise `visit_id` on searches, or disclose it in the privacy notice.
4. Fix the negative-drop display in `FunnelBars`/`stepDrops` (W5).
5. Measure the backfill on production-sized data, and add indexes or handling for a stalled day (W6).
6. Minor cleanups: I1 (`lower(slug)`), I8 (`party` entity id), I9 (pycache).
