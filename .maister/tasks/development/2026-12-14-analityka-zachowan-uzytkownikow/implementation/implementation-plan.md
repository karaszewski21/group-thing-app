# Implementation Plan: Analityka zachowań użytkowników (E1 + E2 + E3)

## TL;DR
17 task groups: 9 backend (`app/analytics`, migrations 0126–0127, rollup, beacon, server events, 3 read paths), 5 frontend, 1 nginx/config/deploy, 1 docs/runbook and a final test review with the full suites.
Three independent starting points: DB foundations (1), the matrix rows (2), and frontend capture (10) plus nginx/config (15). The backend chain is 1 → 3 → 4 → 5 → 7 → 8 → 9; the frontend chain is 10 → 11 → 12 → 13/14.
`spec.md` is the source of truth. Every UI group is bound to a mockup (see `visual-coverage.md`, 5/5 covered). There are no commit steps.

## Key Decisions
- Matrix rows 95/96/97 and both offset tests change together in one small group (2) with no dependencies. Route groups then never touch `authorization_matrix.py`, and the guard tests change in the same group as the rows (R19).
- Ingest (5) and server events (6) are separate groups, and so are admin read (7) and group stats (8). Each spec test file then stays within 2–8 tests, and 6 can run beside 5 because it touches neither `main.py` nor `conftest.py`.
- `_ANALYTICS_IMPORTERS` is written once in group 3 with all five importer paths, including ACL files that groups 5, 6 and 9 create later. An allowlist entry does not require the file to exist, so the producer groups never edit the boundary test.
- `stats_timeout` moves to `app/core` in group 1, before any reader needs it, so groups 7–9 only import it.
- The frontend groups code against the API contract in spec §5 and do not wait for the backend groups. The contract is pinned by exact-key backend tests and typed fixtures without casts.
- The docs group (16) has no tests. Its first step is a consistency check of the docs against the code that was built.
- Total test count (~95–115 new or updated) is above the generic 16–34 guideline, because the spec defines 17 test areas (Testing Approach tables). Each group still keeps to 2–8 tests.

## Open Questions / Risks
- `TaskCreate`/`TaskUpdate` are not available to this planner, so no group-level task items were created. The orchestrator or executor has to create them from the "Execution Order" section.
- `main.py` is touched by groups 3, 5, 7 and 8, `app/analytics/application/reads.py` by 7, 8 and 9, and `src/frontend/src/test/ssrSafety.test.tsx` / `routing/paths.ts` / `routeManifest.test.ts` by 10–13. All of them are declared in "Files to Modify", so the executor serializes them.
- The rollup SQL (≈40 statements, DST bounds, swap de-duplication, cohorts) is the highest-complexity work, in groups 3–4. The constant-statement-count and manual-SQL tests are the guard.
- The nginx limits (429/413) and `access_log off` are checked only statically here (group 15) and by the runbook smoke test, as the spec puts them out of scope for automated tests.
- `/privacy` ships with placeholders. Production `ANALYTICS_ENABLED=true` is gated by the runbook (group 16), not by code.

## Overview
Total Steps: 121
Task Groups: 17
Expected Tests: ~95–115 new or updated (2–8 per group across 15 groups, 0 in docs, ≤10 in the test review)

## Implementation Steps

### Task Group 1: Database Layer & Shared Foundations
**Dependencies:** None
**Files to Modify:** src/backend/alembic/versions/0126_analytics_daily.py, src/backend/alembic/versions/0127_analytics_events.py, src/backend/app/analytics/__init__.py, src/backend/app/analytics/models.py, src/backend/app/core/clock.py, src/backend/app/core/stats_timeout.py, src/backend/app/pages/application/account_reads.py, src/backend/app/config.py, src/backend/tests/conftest.py, src/backend/tests/test_analytics_migration.py, src/backend/tests/test_clock.py
**Estimated Steps:** 8

- [x] 1.0 Complete the database layer and shared foundations
  - [x] 1.1 Write 4–6 focused tests
    - `tests/test_analytics_migration.py`: 0127 downgrade → upgrade head round-trip, and a 0126 round-trip (downgrade to 0125, upgrade head), each restoring head in `finally` + `engine.dispose()` (pattern `tests/test_chat_safety_migration.py`).
    - The same file: the `uq_analytics_daily_key` NULLS NOT DISTINCT rejects a duplicate site row, and `ck_analytics_daily_scope` rejects `site` with a `scope_id`.
    - `tests/test_clock.py`: `clock.day_bounds_utc(day)` gives 23 h on the spring-DST day, 25 h on the autumn-DST day and 24 h on a normal day (naive UTC bounds).
  - [x] 1.2 Migration `0126_analytics_daily.py` (template `0124_chat_safety_tables.py`, `SET LOCAL lock_timeout = '5s'`)
    - `analytics_daily`: `id` UUID PK `gen_random_uuid()` `pk_analytics_daily`, `day` DATE, `metric` VARCHAR(48), `scope_type` VARCHAR(16), `scope_id` UUID NULL (no FK), `dimension` VARCHAR(24) NOT NULL DEFAULT `''`, `dim_value` VARCHAR(120) NOT NULL DEFAULT `''`, `value` NUMERIC(14,2), `created_at` naive UTC.
    - `uq_analytics_daily_key` UNIQUE (`day`,`metric`,`scope_type`,`scope_id`,`dimension`,`dim_value`) NULLS NOT DISTINCT; `ck_analytics_daily_scope` (`(scope_type='site') = (scope_id IS NULL)`); `ck_analytics_daily_scope_type` IN (site, organization, group, term, event); `ix_analytics_daily_scope_metric_day`.
    - `analytics_rollup_days`: `day` DATE PK `pk_analytics_rollup_days`, `computed_at` naive UTC, `version` SMALLINT.
    - Unguarded, lossy downgrade dropping both tables.
  - [x] 1.3 Migration `0127_analytics_events.py`
    - Columns per spec §1: `occurred_at`, `name` with `ck_analytics_events_name` (page_view/login/signup/search), `visit_id`, `party_id` (no FK), `route`, `entity_type`/`entity_id` with `ck_analytics_events_entity` (both or neither), `landing` BOOLEAN NOT NULL DEFAULT false, `source`, `utm_source`/`utm_medium`/`utm_campaign` VARCHAR(80), `props` JSONB; `ix_analytics_events_occurred_at`.
    - No IP, user agent, full URL, name, e-mail or token columns.
  - [x] 1.4 `app/analytics/models.py` on plain `Base` (docstring states the documented exception: immutable daily facts, raw rows without FKs), one mapped class per table; `app/analytics/__init__.py`.
  - [x] 1.5 `clock.day_bounds_utc(day) -> tuple[datetime, datetime]` (Warsaw midnight → next Warsaw midnight, via `local_to_utc`, naive UTC).
  - [x] 1.6 Move `_stats_time_limit` and `STATS_TIMED_OUT_MESSAGE` from `pages/application/account_reads.py` to `app/core/stats_timeout.py` (public names, unchanged behaviour); `account_reads.py` imports them.
  - [x] 1.7 `app/config.py`: `analytics_enabled: bool = False`, added to the blank-placeholder validator. `tests/conftest.py`: pin `ANALYTICS_ENABLED=false` next to the other pinned flags.
    - Never print secret values: no `env`/`printenv`/`cat .env`; presence checks only.
  - [x] 1.8 Ensure the Group 1 tests pass
    - `cd src/backend && uv run --no-sync python -m pytest tests/test_analytics_migration.py tests/test_clock.py tests/test_organization_stats.py`
    - Run ONLY these files (the Organization stats file confirms the `stats_timeout` move changed nothing).

**Acceptance Criteria:**
- The 4–6 new tests and the existing `test_organization_stats.py` pass.
- `alembic upgrade head` reaches 0127 and both round-trips restore head (R2, R8).
- `ANALYTICS_ENABLED` defaults to false and is pinned in tests (R7 part).

### Task Group 2: Authorization Matrix Rows 95–97
**Dependencies:** None
**Files to Modify:** src/backend/app/core/authorization_matrix.py, src/backend/tests/test_authorization_matrix.py
**Estimated Steps:** 5

- [x] 2.0 Complete the authorization matrix rows
  - [x] 2.1 Write/update 4–6 tests in `tests/test_authorization_matrix.py` (spec §6)
    - Update `test_matrix_emailRows_orderedAfterRows73And69`: `patterns[row_69 + 8]` = `^/api/visits$`, `+9` = `^/api/admin/analytics$`, catch-all at `+10`; the `+1:+5` and `+5:+8` slices unchanged.
    - Update `test_matrix_rows89to91_followRow81BeforeCatchAll` (`row_81 + 4`/`+5` = rows 95/96, catch-all at `+6`; rename/docstring).
    - New `test_matrix_rows95and96_followRow91BeforeCatchAll` (exact order, methods, requirements).
    - New `test_matrix_row97_groupStats_readRightAfterRow71BeforeRow26` (`row_97 == row_71 + 1`, `< row 26`).
    - New `resolve_requirement` cases: guest POST `/api/visits` → PUBLIC; GET `/api/groups/g1/stats` → `("READ",)` ahead of row 26.
  - [x] 2.2 Add row 95 POST `^/api/visits$` PUBLIC directly after row 91, with a comment (measurement for guests; identity from Bearer only).
  - [x] 2.3 Add row 96 GET `^/api/admin/analytics$` `("ADMIN",)` directly after row 95, before the catch-all.
  - [x] 2.4 Add row 97 GET `^/api/groups/[^/]+/stats$` `("READ",)` (no `mcp:read`) directly after row 71, before row 26.
  - [x] 2.5 Ensure the matrix tests pass
    - `uv run --no-sync python -m pytest tests/test_authorization_matrix.py` only; `test_resolveRequirement_termPaymentPut_resolvesToRow71EditAheadOfRows26And27` must still pass.

**Acceptance Criteria:**
- All matrix tests pass, with the new rows in the exact positions from spec §6 (R19 matrix offsets).

### Task Group 3: Rollup Engine — Domain Metrics, Job & Purge
**Dependencies:** 1
**Files to Modify:** src/backend/app/analytics/domain/__init__.py, src/backend/app/analytics/domain/metrics.py, src/backend/app/analytics/application/__init__.py, src/backend/app/analytics/application/rollup.py, src/backend/app/analytics/infrastructure/__init__.py, src/backend/app/analytics/infrastructure/*_acl.py, src/backend/app/main.py, src/backend/tests/test_analytics_rollup.py, src/backend/tests/test_module_boundaries.py, src/backend/tests/test_domain_clock_guard.py
**Estimated Steps:** 10

- [x] 3.0 Complete the rollup engine core
  - [x] 3.1 Write 7–8 focused tests in `tests/test_analytics_rollup.py` (with `freeze_local_now`)
    - Domain metrics for a test day equal manual SQL: `signups`, `items_added`, `reservations_created`, `handovers`, `rsvps`; a SWAP counts once.
    - DST: a hand-over at 23:30 Warsaw on the autumn-DST day lands on that day.
    - Idempotent re-run gives identical rows; the 14-day cap and catch-up across two runs; a `ROLLUP_VERSION` bump recomputes domain metrics.
    - `attended` lands on the close day with the frozen count (presence marked on `d+1`, closed on `d+3` → counted on `d+3`).
    - Basis `actions` on a day without events (`active_users` × `basis` row); constant statement count per day (`count_queries`, 1× vs 3× rows).
    - Lock not granted → no-op; purge deletes events older than 60 days and keeps the daily sums.
    - Job wrapper: patch `main.async_session_factory`, assert one `analytics rollup:` line only when work was done, and a raising run is logged, not raised (pattern `tests/test_email_config.py:271`).
  - [x] 3.2 Update guards
    - `tests/test_module_boundaries.py`: a dedicated `_ANALYTICS_IMPORTERS` pair = {`main.py`, `auth/infrastructure/analytics_acl.py`, `users/infrastructure/analytics_acl.py`, `search/infrastructure/analytics_acl.py`, `pages/infrastructure/analytics_acl.py`}. Outside `infrastructure/`, analytics imports only `app.core`, `app.db`, `app.config` and `app.analytics`. `infrastructure/` imports no other module's models; the only code import is `app.groups.infrastructure.membership`. `MODULES` stays untouched.
    - `tests/test_domain_clock_guard.py`: add `app/analytics`.
  - [x] 3.3 `domain/metrics.py`: the registry (codes, dimensions, scopes; the 8 KPI codes in display order with `better` — `down` for `handover_hours_p50` and `reservations_cancelled` —, period aggregation sum/last/weighted mean, domain vs event class). `items_listed × mode` covers GIFT/SWAP/POINTS only. Add a test asserting every produced code is registered (in the 3.1 file, counted in the 8).
  - [x] 3.4 `infrastructure/*_acl.py` source reads through Core `table()`/`column()` refs only (users/profiles, inventory items/transactions/entries, reservations, listing preferences, groups, terms, term attendances, events, messaging, wants, organizations), as in `app/points/infrastructure/wants_acl.py`.
  - [x] 3.5 `application/rollup.py::run_rollup(db, *, today)` day selection: `start_day` from the oldest `user_profiles.created_at` with `account_user_id IS NOT NULL`, missing or outdated markers, oldest first, `MAX_DAYS_PER_RUN = 14`.
  - [x] 3.6 Per-day transaction: `pg_try_advisory_xact_lock(ANALYTICS_ROLLUP_LOCK)` first (stop the run when not granted), `SET LOCAL statement_timeout='30s'`, delete the day's computed metrics, a constant series of `INSERT … SELECT` (non-zero rows only), upsert the marker, commit.
    - Domain metrics per spec §4: user→party via `user_profiles.account_user_id`; hand-over = FULFILLED reservation dated by `inventory_transactions.occurred_at` through `inventory_entries.reservation_id`; SWAP once; `handover_hours_p50` with `percentile_cont(0.5)`; `rsvps` without same-day withdrawals; group-scope `attended` = sum of `attendance_present_count` for terms whose `attendance_closed_at` falls in `day_bounds_utc(d)`.
    - Naive Warsaw columns (`terms.occurs_on`, `events.starts_at`) bucketed by `::date` (K1).
    - Basis rule: `events` iff the day has any `analytics_events` row (event `active_users*` come in Group 4), otherwise `actions` (distinct parties with an item added, a reservation as taker or giver, an RSVP, an event signup, a message or a want); 7/30-day windows and `returning_users_30d` on the same basis. Out of raw range: recompute action-based `active_users*` only when the stored basis is not `events`.
  - [x] 3.7 Purge: short locked transactions, `SET LOCAL statement_timeout='30s'`, up to 5,000 rows older than `start(today − 60)` per batch with `FOR UPDATE SKIP LOCKED`, at most 20 batches.
  - [x] 3.8 Constants in code (`ROLLUP_VERSION`, `ANALYTICS_ROLLUP_LOCK`, `RAW_RETENTION_DAYS=60`, `MAX_DAYS_PER_RUN=14`, `_ANALYTICS_ROLLUP_INTERVAL_MINUTES=15`).
  - [x] 3.9 `main.py`: `_run_analytics_rollup` wrapper (own session via `async_session_factory`, `TRANSACTION_CONFLICTS` → WARNING, other errors → `logger.exception`, never raises, one `analytics rollup: days=N cohorts=M purged=K ms=T` line when work was done); `add_job(..., minutes=15, max_instances=1)` only when `settings.analytics_enabled`; startup line `analytics: enabled=%s`.
  - [x] 3.10 Ensure the Group 3 tests pass
    - `uv run --no-sync python -m pytest tests/test_analytics_rollup.py tests/test_module_boundaries.py tests/test_domain_clock_guard.py` only.

**Acceptance Criteria:**
- The 7–8 rollup tests and the updated guards pass.
- Success criteria 1, 3 and 8: catch-up from the first signup, manual-SQL parity, idempotent and atomic days.
- Success criterion 15: purge keeps the sums. Statement count per day is constant (criterion 21).

### Task Group 4: Rollup — Event, Organizer-Scope & Cohort Metrics
**Dependencies:** 3
**Files to Modify:** src/backend/app/analytics/application/rollup.py, src/backend/app/analytics/domain/metrics.py, src/backend/app/analytics/domain/privacy.py, src/backend/app/analytics/infrastructure/*_acl.py, src/backend/tests/test_analytics_funnels.py, src/backend/tests/test_analytics_privacy.py
**Estimated Steps:** 8

- [x] 4.0 Complete the event, organizer and cohort metrics
  - [x] 4.1 Write 7–8 focused tests
    - `tests/test_analytics_funnels.py`: 30-day activation window; `first_listing` via a giver through a reservation (D2); `in_progress` cohorts; a fresh DB with signups 9 weeks ago → a non-zero complete cohort on the first run (H1); a visit-funnel `signup` in the same visit as earlier page views (criterion 14).
    - `tests/test_analytics_privacy.py`: a phrase from 3 distinct visits is stored and one from 2 is not; phrases with `123`, `@` or > 60 characters are never stored; `analytics_daily` has no person column; the runbook objection `DELETE` removes every row of the account's visits (incl. searches and anonymous rows) and keeps other visits.
  - [x] 4.2 `domain/privacy.py`: `MIN_DISTINCT_FOR_PHRASE=3`, `MIN_VISITS_FOR_SOURCE=3`, phrase rules (`fold_pl` in SQL, no `[0-9]{3}`, no `@`, ≤ 60 characters, top 50 per metric per day), source folding to `inne`.
  - [x] 4.3 Event metrics (only when `d >= today − RAW_RETENTION_DAYS`): `page_views`, `visits`, `landings × source` (null → `bezposrednio`), `landings × utm_campaign`, `landings × route` (no `page_views × route`), `searches`, `searches_zero`, `search_phrase`, `search_phrase_zero`.
  - [x] 4.4 Event-basis `active_users*` (distinct `party_id` with `page_view` or `login`) and the `funnel_visit` steps `landing`/`content_view`/`auth_view`/`signup` for visits that landed on `d`, each counted independently (L12).
  - [x] 4.5 Organizer scopes: term/group/event/organization `page_views`/`visits`/`landings × source`; term views also count for their group; term `rsvps`/`reservations_created`/`handovers` via `reservations.term_id`; group = sum over its terms; event `event_signups`/`handovers` via `reservations.event_id`.
  - [x] 4.6 Activation cohorts: once per run, after the days, in their own locked transaction with `SET LOCAL statement_timeout='30s'`; recompute all 10 cohorts (`week_start ≥ monday(today − 1) − 9 weeks`) in one statement; steps `signup`, `first_item`, `first_listing` (listing row or giver of a reservation reserved in window), `first_reservation` (taker), `first_handover` (either side), each within 30 days of the person's signup.
  - [x] 4.7 Keep the per-day statement count constant (rerun the Group 3 count test) and extend the registry test so every new code is registered.
  - [x] 4.8 Ensure the Group 4 tests pass
    - `uv run --no-sync python -m pytest tests/test_analytics_funnels.py tests/test_analytics_privacy.py tests/test_analytics_rollup.py` only.

**Acceptance Criteria:**
- The 7–8 new tests pass, and the Group 3 rollup tests still pass.
- Success criteria 4, 13 and 14 are met at the data level: 10 cohorts filled on the first run, and the phrase threshold and objection removal behave as specified.

### Task Group 5: Capture — Beacon Ingest (`POST /api/visits`)
**Dependencies:** 1, 2, 3
**Files to Modify:** src/backend/app/analytics/schemas.py, src/backend/app/analytics/application/ingest.py, src/backend/app/analytics/application/visit_limiter.py, src/backend/app/analytics/router/__init__.py, src/backend/app/analytics/router/ingest.py, src/backend/app/analytics/infrastructure/users_acl.py, src/backend/app/analytics/infrastructure/organizations_acl.py, src/backend/app/main.py, src/backend/tests/conftest.py, src/backend/tests/test_analytics_ingest.py
**Estimated Steps:** 7

- [x] 5.0 Complete the beacon ingest
  - [x] 5.1 Write 7–8 focused tests in `tests/test_analytics_ingest.py`
    - A valid body → 204, `Cache-Control: no-store`, one row; 2 statements (`count_queries`).
    - 400 for a bad name, route regex, unknown field, `entity_slug` with a non-organization type, and a missing `visit_id` (parametrised).
    - Bot UA and the 201st event of one visit → 204 with no row.
    - Invalid Bearer → anonymous row (`party_id` null); a valid Bearer → `party_id` set; the cookie is ignored on POST.
    - Source rules: `utm_source` lowercased wins; `m.facebook.com` → `facebook.com`; own host and its subdomains → null; referrer/UTM ignored without `landing`.
    - The Organization slug resolves to its id, and an unknown slug gives null entity fields.
    - Flag off → 204 with 0 statements; a raising session (patch `app.db.async_session_factory`) → 204 plus one `analytics ingest failed` WARNING.
  - [x] 5.2 `schemas.py`: a strict Pydantic body (`extra="forbid"`) with the spec §3 rules (name `page_view`, UUIDs, route ≤ 120 and `^/[a-z0-9\[\]/_-]*$`, allowlisted `entity_type`, `entity_slug` ≤ 64 only for `organization` with a null `entity_id`, UTM ≤ 80 without control characters, referrer ≤ 500).
  - [x] 5.3 `visit_limiter.py`: an in-process counter keyed by `visit_id`, `PER_VISIT_EVENT_CAP = 200`, cleared hourly; reset it in the autouse limiter fixture in `tests/conftest.py`.
  - [x] 5.4 `ingest.py`: `BOT_UA_PATTERN` and empty-UA drop; source derivation (own hosts from `APP_PUBLIC_BASE_URL`, its subdomains and the request host → null); write in a session looked up at call time as `app.db.async_session_factory`, `SET LOCAL statement_timeout='2s'`, one `INSERT … SELECT` with `party_id` (`users_acl.py`) and Organization id (`organizations_acl.py`, by `lower(slug)`) as scalar subqueries; any exception → one WARNING.
  - [x] 5.5 `router/ingest.py`: `POST /api/visits`, optional principal from Bearer only, flag off → 204 with no DB access, always 204 with `Cache-Control: no-store`.
  - [x] 5.6 Include the ingest router in `main.py`.
  - [x] 5.7 Ensure the ingest tests pass
    - `uv run --no-sync python -m pytest tests/test_analytics_ingest.py tests/test_authorization_matrix.py` only.

**Acceptance Criteria:**
- The 7–8 tests pass. The beacon never answers anything but 204 or 400 from the backend (R9, criteria 7 and 16 at the backend level).
- The statement budget is 2 (criterion 21).

### Task Group 6: Capture — Server Events (login, signup, search)
**Dependencies:** 1, 3
**Files to Modify:** src/backend/app/analytics/application/record.py, src/backend/app/auth/infrastructure/analytics_acl.py, src/backend/app/users/infrastructure/analytics_acl.py, src/backend/app/search/infrastructure/analytics_acl.py, src/backend/app/auth/router.py, src/backend/app/users/router.py, src/backend/app/search/router/search.py, src/backend/tests/test_analytics_record.py
**Estimated Steps:** 7

- [x] 6.0 Complete the server events
  - [x] 6.1 Write 5–6 focused tests in `tests/test_analytics_record.py` (flag on via monkeypatch)
    - Email login and register write `login {method: EMAIL}` / `signup {method: EMAIL}` with `party_id` and the `X-Visit-Id`; an invalid header → `visit_id` null.
    - Google login (200) → `login {GOOGLE}`, Google signup (201) → `signup {GOOGLE}` (stub the verifier as existing Google tests do).
    - Search page 1 with `q` ≥ 2 characters → `search {phrase, mode, total}` with `visit_id` and `party_id` null; `page>1` and blank `q` write nothing.
    - A raising background write (patch `app.db.async_session_factory`) leaves the status and body unchanged and logs one WARNING.
    - The flag-on statement count = the flag-off count + 2 for login, register and search.
  - [x] 6.2 `record.py::record_event(background_tasks, name, *, party_id, visit_id, props)`: no-op when the flag is off; otherwise schedule a task that opens `app.db.async_session_factory()`, `SET LOCAL statement_timeout='2s'`, inserts and commits, with any exception → one WARNING. Add `parse_visit_id(header)` → UUID or None.
  - [x] 6.3 Producer ACLs `auth/`, `users/`, `search/infrastructure/analytics_acl.py`, each a thin pass-through to `record_event`.
  - [x] 6.4 `auth/router.py`: `/api/auth/login` success → login EMAIL; `/api/auth/google` 200 → login GOOGLE, 201 `created` → signup GOOGLE. Add `BackgroundTasks` and the `X-Visit-Id` header to the routes; never call from `bootstrap_person_account`.
  - [x] 6.5 `users/router.py` `/api/auth/register` success → signup EMAIL.
  - [x] 6.6 `search/router/search.py`: success, `page == 1`, `len(q.strip()) >= 2` → `search {phrase: q.strip()[:60], mode, total}`, `party_id=None`.
  - [x] 6.7 Ensure the Group 6 tests pass
    - `uv run --no-sync python -m pytest tests/test_analytics_record.py tests/test_module_boundaries.py` plus the existing login, register, Google and search query-count tests (flag off, unchanged).

**Acceptance Criteria:**
- The 5–6 tests pass, and the existing auth and search tests pass untouched (criteria 12 and 22, R11).
- No statement runs before the response; every failure is fail-open.

### Task Group 7: Read API — Admin Analytics
**Dependencies:** 2, 4, 5
**Files to Modify:** src/backend/app/analytics/schemas.py, src/backend/app/analytics/application/reads.py, src/backend/app/analytics/router/__init__.py, src/backend/app/analytics/router/admin.py, src/backend/app/main.py, src/backend/tests/test_admin_analytics.py
**Estimated Steps:** 7

- [x] 7.0 Complete `GET /api/admin/analytics`
  - [x] 7.1 Write 7–8 focused tests in `tests/test_admin_analytics.py` (seed `analytics_daily` / run the rollup)
    - 403 for a non-admin; `period=14` → 400 „Okres musi wynosić 7, 30 albo 90 dni.”
    - The exact key set, and the JSON types: `int` counters, `float`/`null` for hours and `delta_pct`.
    - Period/previous date math, `delta_pct` null when previous = 0, and `better`.
    - Sources with < 3 visits fold into `inne`; top-N caps.
    - E2 keys and `active` null when no day has basis `events`, and 7 KPIs vs 8 with events.
    - Flag off → `{enabled: false, …null}` with 0 statements; budget 4 with the flag on; `57014` → 503 with `STATS_TIMED_OUT_MESSAGE`.
  - [x] 7.2 `schemas.py`: the response models from spec §5 (counters typed `int`, `handover_hours_p50`/`delta_pct` `float | None` rounded to 1 decimal).
  - [x] 7.3 `reads.py::admin_overview(db, *, period, today)` in 4 statements: `SET LOCAL` (via `app.core.stats_timeout`); site rows for `[previous_from, to]` (daily series for KPI/market/basis codes, dimension rows aggregated in SQL per current/previous half, top-N cut there); the 10 cohorts with `in_progress` (`week_start + 36 days > to`); rollup-day state + `start_day` for `backfill`.
  - [x] 7.4 Aggregation rules: counters summed, `active_users_7d` last day, p50 weighted by hand-overs; `active {dau, wau, mau, returning}` from the period's last day; `market.series` + `by_mode`.
  - [x] 7.5 `router/admin.py`: `require_any("ADMIN")`, `private, no-store`, flag off → the disabled shape before any statement.
  - [x] 7.6 Include the admin router in `main.py` before `system_router`.
  - [x] 7.7 Ensure the admin read tests pass
    - `uv run --no-sync python -m pytest tests/test_admin_analytics.py` only.

**Acceptance Criteria:**
- The 7–8 tests pass with the exact key set and a budget of 4 (R4, R12 data, criteria 2, 5 and 21).

### Task Group 8: Read API — Group Stats
**Dependencies:** 7
**Files to Modify:** src/backend/app/analytics/schemas.py, src/backend/app/analytics/application/reads.py, src/backend/app/analytics/infrastructure/groups_acl.py, src/backend/app/analytics/router/__init__.py, src/backend/app/analytics/router/organizer.py, src/backend/app/main.py, src/backend/tests/test_group_stats.py
**Estimated Steps:** 7

- [x] 8.0 Complete `GET /api/groups/{group_id}/stats`
  - [x] 8.1 Write 7–8 focused tests in `tests/test_group_stats.py`
    - 404 „Nie znaleziono grupy.” for unknown and soft-deleted groups; 403 „Statystyki widzi tylko prowadzący grupę.” for a member and an outsider; a token with only `mcp:read` → 403.
    - 200 for a leader without an Organization, with the exact key set (no `title`, with `attendance_closed`).
    - `attended` live while the list is open and frozen after close; `returning_attendees` counts distinct people, organizers excluded.
    - Sources `< 3` → `inne`; views null for terms before tracking began.
    - Budget 5 with 1 and with 3 terms; no other group's data and no person names or ids in the body.
  - [x] 8.2 `GroupStatsNotFound(EntityNotFoundException)` with the `args` override and `NotGroupLeader(AccessDeniedException)` with `public_message` (pattern `events/service.py::EventNotFound`).
  - [x] 8.3 `infrastructure/groups_acl.py`: group + leadership in one statement, with `holds_active_leadership` and the caller's party as a correlated scalar subquery by username (K8).
  - [x] 8.4 `reads.py::group_stats` in 5 statements: `SET LOCAL`; group + leadership; the last 10 past terms (`circle_group_id = :g AND occurs_on < local_now()`) with live/frozen `attended` and `attendance_closed`; group/term daily rows; all-time sums + tracking start + distinct `returning_attendees`.
  - [x] 8.5 Schemas: `terms[]`, `last_90_days`, `all_time`, `sources_90d` (≤ 6), all counters `int`.
  - [x] 8.6 `router/organizer.py`: `PERMISSION_READ`, `private, no-store`, flag off → disabled shape with 0 statements before the checks; include the router in `main.py`.
  - [x] 8.7 Ensure the group stats tests pass
    - `uv run --no-sync python -m pytest tests/test_group_stats.py tests/test_admin_analytics.py` only.

**Acceptance Criteria:**
- The 7–8 tests pass (R15, criteria 18, 19 and 21: budget 5, scope isolation, Polish 404/403).

### Task Group 9: Organization Page Traffic (backend)
**Dependencies:** 1, 8
**Files to Modify:** src/backend/app/analytics/application/reads.py, src/backend/app/pages/infrastructure/analytics_acl.py, src/backend/app/pages/application/account_reads.py, src/backend/app/pages/schemas.py, src/backend/tests/test_organization_stats.py
**Estimated Steps:** 5

- [x] 9.0 Complete the Organization `traffic` field
  - [x] 9.1 Write/update 4–5 tests in `tests/test_organization_stats.py`
    - Add `traffic` to `STATS_KEYS`; budgets 7 (owner) / 6 (admin) with the flag on and 6 / 5 with it off.
    - Shape `{page_views_90d, visits_90d, sources_90d[{source, visits}]}` with `int` types; null when the flag is off or tracking has not begun.
  - [x] 9.2 `reads.py::organization_traffic(db, *, organization_id, today)`: one statement over the 90 days ending yesterday, scope `organization`, sources `< 3` → `inne`; null before tracking began.
  - [x] 9.3 `pages/infrastructure/analytics_acl.py` → `organization_traffic`; no statement when the flag is off.
  - [x] 9.4 `pages/schemas.py`: `OrganizationOwnerStatsResponse.traffic: OrganizationTraffic | None` (always present); fill it in both account reads (rows 49 and 91).
  - [x] 9.5 Ensure the Organization stats tests pass
    - `uv run --no-sync python -m pytest tests/test_organization_stats.py tests/test_module_boundaries.py` only.

**Acceptance Criteria:**
- The 4–5 tests pass with the new budgets 7/6 (6/5 when the flag is off) (R17 backend, criterion 21).

### Task Group 10: Frontend Capture — Visit Id, Route Template, Tracker
**Dependencies:** None
**Files to Modify:** src/frontend/src/features/analytics/visit.ts, src/frontend/src/features/analytics/routeTemplate.ts, src/frontend/src/features/analytics/PageViewTracker.tsx, src/frontend/src/api/analytics.ts, src/frontend/src/api/client.ts, src/frontend/src/auth/AuthContext.tsx, src/frontend/src/app/providers.tsx, src/frontend/src/test/visit.test.ts, src/frontend/src/test/routeTemplate.test.ts, src/frontend/src/test/PageViewTracker.test.tsx, src/frontend/src/test/apiClient.test.ts, src/frontend/src/test/AuthContextSubdomain.test.tsx, src/frontend/src/test/ssrSafety.test.tsx
**Estimated Steps:** 8

- [x] 10.0 Complete the frontend capture
  - [x] 10.1 Write 7–8 focused tests
    - `routeTemplate.test.ts`: `it.each` over the feature-spec §3.1 table and `test/appRoutes.ts`; UUID → `[id]`; reserved slugs; unknown later segments → `[x]`; uppercase lowercased; every result matches `^/[a-z0-9\[\]/_-]*$`.
    - `visit.test.ts`: `crypto.randomUUID` stubbed undefined → a valid v4 id from `getRandomValues`; both missing or throwing → `visitHeaders()` returns `{}` without throwing.
    - `PageViewTracker.test.tsx`: one send to `/api/visits` per path change, none on a query change; `landing` only on the first send with an empty or foreign referrer (own host → `landing=false`, no UTM); `/admin` and `navigator.webdriver` skipped; a network error is swallowed; no storage or cookie writes.
    - `apiClient.test.ts` + `AuthContextSubdomain.test.tsx`: `X-Visit-Id` on API calls and on the login/register/Google fetches, and the request still runs when the header cannot be built.
    - `ssrSafety.test.tsx`: providers with the tracker render on the server.
  - [x] 10.2 `visit.ts`: lazy module-level `getVisitId()` (`randomUUID`, otherwise a `getRandomValues` v4 with version/variant bits set, otherwise null) and `visitHeaders()` in `try/catch`. No storage, no cookies, never called during render.
  - [x] 10.3 `routeTemplate.ts::classifyRoute(internalPath)` → `{route, entityType, entityId, entitySlug} | null` per feature-spec §3.1 and the spec §3 rules.
  - [x] 10.4 `api/analytics.ts::sendPageView(body)`: raw `fetch("/api/visits", {method: "POST", keepalive: true})` with Bearer from `readStoredToken` when present, plus `visitHeaders()`; ignores every response and error (never `api.post`).
  - [x] 10.5 `PageViewTracker.tsx` (renders null): a `useEffect` keyed on `useAppPathname()`, skipping `/admin*`, `/plugins*` and webdriver; the landing rule (own hosts = `APP_PUBLIC_BASE_URL` host, its subdomains and `location.host`), referrer and UTM only on a landing.
  - [x] 10.6 Mount `<PageViewTracker />` beside `<NavigationTracker />` inside `AuthProvider` in `app/providers.tsx`.
  - [x] 10.7 Spread `visitHeaders()` into every browser request in `api/client.ts`, and into the 3 raw fetches in `auth/AuthContext.tsx`.
  - [x] 10.8 Ensure the Group 10 tests pass
    - `cd src/frontend && npx vitest run src/test/visit.test.ts src/test/routeTemplate.test.ts src/test/PageViewTracker.test.tsx src/test/apiClient.test.ts src/test/AuthContextSubdomain.test.tsx src/test/ssrSafety.test.tsx` only.

**Acceptance Criteria:**
- The 7–8 tests pass (R10; criteria 9, 10 and 11 at the client level: one page view per path, no storage, the header works on an insecure origin).

### Task Group 11: Frontend Privacy Page, Footer & Reserved Slugs
**Dependencies:** 10
**Files to Modify:** src/frontend/src/app/(public)/privacy/page.tsx, src/frontend/src/features/privacy/PrivacyView.tsx, src/frontend/src/components/layout/SiteFooter.tsx, src/frontend/src/components/layout/PublicLayout.tsx, src/frontend/src/features/auth/RegisterForm.tsx, src/frontend/src/routing/paths.ts, src/frontend/src/routing/reservedSlugs.ts, src/frontend/src/routing/subdomains.ts, src/backend/app/organizations/slugs.py, src/backend/tests/test_organizations.py, src/frontend/src/test/PrivacyView.test.tsx, src/frontend/src/test/PublicLayout.test.tsx, src/frontend/src/test/reservedSlugs.test.ts, src/frontend/src/test/subdomains.test.ts, src/frontend/src/test/routeManifest.test.ts, src/frontend/src/test/ssrSafety.test.tsx
**Estimated Steps:** 7

- [x] 11.0 Complete the privacy page, footer and slugs
  - [x] 11.1 Write 5–6 focused tests
    - `PrivacyView.test.tsx`: the honest phrase copy („…co najmniej 3 różnych wizytach”), the objection copy, `/api/visits` named, no claim of unlinkable phrases.
    - `PublicLayout.test.tsx`: the footer „Prywatność” link → `/privacy`; the register-form line links to it.
    - `reservedSlugs.test.ts` + `subdomains.test.ts` + backend `tests/test_organizations.py`: `privacy` reserved in all 3 lists.
    - `routeManifest.test.ts` gains `/privacy`; `ssrSafety.test.tsx` renders `/privacy`.
  - [x] 11.2 `PRIVACY_PATH` in `routing/paths.ts`.
  - [x] 11.3 `app/(public)/privacy/page.tsx` (server, static, `metadata` title „Polityka prywatności – gooo”) over `features/privacy/PrivacyView.tsx`, with the 8 sections from spec §8 and the placeholders `[NAZWA ADMINISTRATORA]`, `[ADRES]`, `[E-MAIL]`, `[DOSTAWCA HOSTINGU]`, `[OKRES]`, `[DATA OSTATNIEJ ZMIANY]` (AboutPointsView pattern).
  - [x] 11.4 `components/layout/SiteFooter.tsx`: a discreet row with a „Prywatność” `Link` (routing facade), rendered by `PublicLayout` at the end of the scrollable main area so it never overlaps `BottomNav`.
  - [x] 11.5 `RegisterForm.tsx`: under the submit button, „Zakładając konto, potwierdzasz, że znasz naszą [Politykę prywatności].”
  - [x] 11.6 Reserve `privacy` in `app/organizations/slugs.py`, `routing/reservedSlugs.ts` and `routing/subdomains.ts::SUBDOMAIN_RESERVED_LABELS`.
  - [x] 11.7 Ensure the Group 11 tests pass
    - `npx vitest run` on the 6 frontend files above, and `uv run --no-sync python -m pytest tests/test_organizations.py`.

**Acceptance Criteria:**
- The 5–6 tests pass (R6, criterion 6).

### Task Group 12: Frontend Admin Analytics Page & Admin Home
**Dependencies:** 10, 11
**Files to Modify:** src/frontend/src/features/analytics/metrics.ts, src/frontend/src/features/analytics/charts/Sparkline.tsx, src/frontend/src/features/analytics/charts/ColumnChart.tsx, src/frontend/src/features/analytics/charts/FunnelBars.tsx, src/frontend/src/features/admin/AnalyticsPage.tsx, src/frontend/src/features/admin/analyticsViewState.ts, src/frontend/src/hooks/useAdminAnalytics.ts, src/frontend/src/api/analytics.ts, src/frontend/src/app/admin/(shell)/analytics/page.tsx, src/frontend/src/app/admin/page.tsx, src/frontend/src/features/admin/AdminHomeRedirect.tsx, src/frontend/src/auth/homePath.ts, src/frontend/src/auth/AuthGuard.tsx, src/frontend/src/components/layout/AdminNav.tsx, src/frontend/src/components/layout/adminSections.ts, src/frontend/src/components/layout/PublicLayout.tsx, src/frontend/src/features/auth/OAuth2AuthorizePage.tsx, src/frontend/src/test/analyticsViewState.test.ts, src/frontend/src/test/AnalyticsPage.test.tsx, src/frontend/src/test/charts.test.tsx, src/frontend/src/test/homePath.test.ts, src/frontend/src/test/routeManifest.test.ts, src/frontend/src/test/ssrSafety.test.tsx
**Visual References:**
- mockup: analysis/design-context/mockups/admin-analityka-etap-1-liczenie-historii.html
  element: screen:admin-analytics-backfill
  locator: `#mockup-content`, lines 234–243 (header + subtitle, the „⏳ Liczymy historię” banner with its progress bar, 7 KPI tiles, „Lejek aktywacji” bars + cohort table, „Rynek wymian” chart + mode table)
  acceptance: the backfill banner reads „⏳ Liczymy historię: {done} z {total} dni. Starsze okresy uzupełnią się w ciągu kilku godzin.” while `done_days < total_days`; 7 tiles without „Wizyty”, the active tile labelled „Aktywni (7 dni, wg działań)”; „Wystawione rzeczy” noted „(historia przybliżona)”; the cohort table columns Tydzień rejestracji | Rejestracje | Rzecz | Wystawiona | Rezerwacja | Przekazanie with „w toku” pills; the market subtitle „Dziennie, ostatnie 15 z {N} dni.” and the row-23 empty-state line below it instead of the E2 sections
- mockup: analysis/design-context/mockups/admin-analityka-pe-ny-widok-etap-2.html
  element: screen:admin-analytics-full
  locator: `#mockup-content`, lines 234–252 (subtitle with the comparison range, 8 KPI tiles, „Lejek aktywacji”, „Lejek wizyty” two columns at line 240–241, „Rynek wymian”, „Najczęstsze wejścia” + „Skąd przychodzą” grid at lines 244–248, „Wyszukiwanie” at lines 248–252)
  acceptance: the KPI order Wizyty, Rejestracje, Aktywni (7 dni), Wystawione rzeczy, Rezerwacje, Przekazania, Mediana czasu przekazania „(mniej = lepiej)” in „{n} h”, Anulowane rezerwacje „(mniej = lepiej)”; arrows coloured by `better` (green better, red worse, „—” for null); the largest funnel drop marked „· Najwięcej osób odpada tutaj”; the visit funnel with columns „Ostatnie {N} dni” / „Poprzednie {N} dni” and the spec caption (independent steps); SWAP hand-overs as „{n} wymian”; landing routes with labels from `metrics.ts` and „nowe” when previous = 0; sources without the „fb (kampania)” marker; the campaign line as name + visits only; the active-users line under „Skąd przychodzą”; the search footnote with the spec wording („…co najmniej 3 różnych wizytach…”), not the mockup's „3 osoby”; the admin nav first section „Przegląd” → „Analityka” (BarChart3), not the mockup's English sidebar; colours from Tailwind tokens
**Estimated Steps:** 10

- [x] 12.0 Complete the admin analytics page and the admin home redirect
  - [x] 12.1 Write 7–8 focused tests
    - `analyticsViewState.test.ts`: `it.each` over loading | error | disabled | empty (`computed_at` null) | data with/without backfill, including stale/refresh-error rows.
    - `AnalyticsPage.test.tsx` (typed fixtures, `createQueryWrapper()`, fake Date): the backfill banner; 7 vs 8 tiles; `better=down` colouring; the weakest step highlighted; the period switch (`aria-pressed`) refetches; E2 sections hidden without the events basis.
    - `charts.test.tsx`: each chart is a `<figure>` with `<figcaption>`, an `aria-hidden` SVG and an sr-only table.
    - `homePath.test.ts`: `adminHomePath` ADMIN → `/admin/analytics`, PLUGIN_MANAGEMENT-only → `/admin/products`; `homePath` rows.
    - `ssrSafety.test.tsx` case for `/admin` and `routeManifest.test.ts` entry for `/admin/analytics`.
  - [x] 12.2 `api/analytics.ts`: response types (all `number`/`number | null`) and `getAdminAnalytics(period)`; `hooks/useAdminAnalytics.ts` with key `[ADMIN_ANALYTICS_KEY, period]`, `placeholderData` keeping the previous period, `enabled` for ADMIN only, the standard `{data, loading, error, refetch}` shape.
  - [x] 12.3 `features/analytics/metrics.ts`: KPI labels/notes, route labels (spec screen item 7), source label (`bezposrednio` → „bezpośrednio”), `pl-PL` number formatting and the delta text for screen readers („wzrost o 15,9%”).
  - [x] 12.4 Charts `Sparkline`, `ColumnChart` (3 bars per day, last 15 days), `FunnelBars`: hand-rolled SVG, `<figure>` + `<figcaption>`, `aria-hidden` SVG, sr-only table, contrast ≥ 4.5:1.
  - [x] 12.5 `analyticsViewState.ts::resolveAnalyticsView` and `AnalyticsPage.tsx` switching on `view.kind`: `AdminPageHeader` „Analityka”, the „Okres” `AdminFilterChips` group (7/30/90, default 30), the subtitle, banner, KPI grid (2 columns on a phone, 4 on desktop), activation funnel + cohort table + footnote, visit funnel, market, landing routes, sources + campaigns + active line, search; the disabled, empty, error (retry) and loading (skeletons) states with the spec copy.
  - [x] 12.6 Route `app/admin/(shell)/analytics/page.tsx` (one-line client entry).
  - [x] 12.7 `AdminNav.tsx`: a new first section „Przegląd” (ADMIN only) with „Analityka” and the lucide `BarChart3` icon; `adminSections.ts`: `["/admin/analytics", "Analityka"]`.
  - [x] 12.8 `auth/homePath.ts::adminHomePath(permissions)`, used by `homePath`, `PublicLayout.tsx:60` and `OAuth2AuthorizePage.tsx:84`.
  - [x] 12.9 `app/admin/page.tsx` → a `"use client"` page rendering `<ClientOnly><AuthGuard><AdminHomeRedirect/></AuthGuard></ClientOnly>`; `AdminHomeRedirect` returns `<Navigate to={adminHomePath(permissions)} replace />`. Update the `AuthGuard.tsx` comment.
  - [x] 12.10 Ensure the Group 12 tests pass
    - `npx vitest run` on the 6 test files above only.

**Acceptance Criteria:**
- The 7–8 tests pass (R5, R12 UI, criteria 2 and 5).
- The page matches every `acceptance` item under Visual References for both admin screens.

### Task Group 13: Frontend Organizer Group Stats & Links
**Dependencies:** 11, 12
**Files to Modify:** src/frontend/src/features/groups/GroupStatsView.tsx, src/frontend/src/features/groups/groupStatsViewState.ts, src/frontend/src/hooks/useGroupStats.ts, src/frontend/src/api/groups.ts, src/frontend/src/app/(public)/(panel)/groups/[groupId]/stats/page.tsx, src/frontend/src/routing/paths.ts, src/frontend/src/features/groups/GroupDetailsPage.tsx, src/frontend/src/features/groups/GroupsView.tsx, src/frontend/src/features/meetings/TermAttendeesPage.tsx, src/frontend/src/test/groupStatsViewState.test.ts, src/frontend/src/test/GroupStatsView.test.tsx, src/frontend/src/test/GroupDetailsPage.test.tsx, src/frontend/src/test/TermAttendeesPage.test.tsx, src/frontend/src/test/routeManifest.test.ts
**Visual References:**
- mockup: analysis/design-context/mockups/organizator-statystyki-grupy-telefon.html
  element: screen:group-stats-phone
  locator: `#mockup-content .phone`, lines 222–234 (back link, title + meta, „Ostatnie spotkanie” card with 4 number tiles and the hint, „Ostatnie 90 dni” tiles, „Skąd przychodzą goście” bars, „Poprzednie spotkania” table with the highlighted row)
  acceptance: back link „← {nazwa grupy}”, title „Statystyki”, subtitle „{nazwa grupy} · dane do wczoraj”; last-meeting tiles „obejrzało / zapisało się / przyszło / rzeczy znalazły dom” (pluralised, views hidden when null); at most one 💡 hint — views hint when rsvps/views < 10 %, attendance hint only when the list is closed and attended/rsvps < 50 %, both with the percentage; 90-day tiles „wyświetleń / zapisów / obecnych / powracających / rzeczy znalazło nowy dom”; sources list with bars and the footnote, hidden when null or empty, no „gooo – szukaj” row; table Data | Obejrzało | Zapisy | Przyszło | Przekazane, ≤ 10 rows, `id="term-{id}"`, the URL-hash row scrolled into view and highlighted, „—” for null views; phone-first Tailwind like `OrganizationStatsView`
- mockup: analysis/design-context/mockups/organizator-gdzie-jest-link-statystyki.html
  element: component:group-stats-link
  locator: `#mockup-content .phone`, line 224 (button row with „📊 Statystyki”) and lines 227–228 (attendance card with „📊 Statystyki tego spotkania →”)
  acceptance: on `GroupDetailsPage` a button-styled „📊 Statystyki” link inside `organizerActions` right after „Edytuj” (the spec placement overrides the mockup's position after „＋ Nowe spotkanie”); „📊 Statystyki” in the `GroupsView` „⋯” sheet for led groups; „📊 Statystyki tego spotkania →” below the attendance list card on `TermAttendeesPage` (organizer view) → `groupStatsPath(groupId)#term-{termId}`; none shown to non-leaders
**Estimated Steps:** 8

- [x] 13.0 Complete the organizer group stats and links
  - [x] 13.1 Write 7–8 focused tests
    - `groupStatsViewState.test.ts`: loading | notFound | forbidden | error | disabled | empty | data, plus a refresh-error row.
    - `GroupStatsView.test.tsx`: both hints (attendance only when closed), null views hidden, `#term-{id}` highlight, the „no past meeting” state still showing the 90-day block, and 403 with the backend message and the „Moje grupy” link.
    - `GroupDetailsPage.test.tsx`: the link after „Edytuj” for a leader, absent for a member; a `GroupsView` sheet case (in the same or a new test file).
    - `TermAttendeesPage.test.tsx`: the term link with `#term-{id}` for the organizer only; `routeManifest.test.ts` entry for `/groups/[groupId]/stats`.
  - [x] 13.2 `api/groups.ts::getGroupStats` with typed response (`number`, `number | null`); `hooks/useGroupStats.ts` with key `[GROUP_STATS_KEY, groupId]` and `denied`/`notFound` flags (the `useGroupDetails` pattern).
  - [x] 13.3 `groupStatsPath(groupId)` in `routing/paths.ts` (`/groups` is already protected, K5).
  - [x] 13.4 `groupStatsViewState.ts::resolveGroupStatsView` and `GroupStatsView.tsx` switching on `view.kind`, with the spec §Visual Design copy and states; 404 → the facade's `notFound()`.
  - [x] 13.5 Thin route `app/(public)/(panel)/groups/[groupId]/stats/page.tsx` using `useAppParams`.
  - [x] 13.6 Links: `GroupDetailsPage.tsx` (inside `organizerActions`, after „Edytuj”), `GroupsView.tsx` „⋯” sheet, `TermAttendeesPage.tsx` below the attendance card.
  - [x] 13.7 Pluralisation with `pluralPl`, dates with `utils/dayjs.ts`, numbers with `Intl.NumberFormat('pl-PL')`.
  - [x] 13.8 Ensure the Group 13 tests pass
    - `npx vitest run` on the test files above only.

**Acceptance Criteria:**
- The 7–8 tests pass (R16, criterion 17).
- The view and links match every `acceptance` item under Visual References.

### Task Group 14: Frontend Organization Traffic Section
**Dependencies:** 12
**Files to Modify:** src/frontend/src/api/organizations.ts, src/frontend/src/features/account/OrganizationStatsView.tsx, src/frontend/src/features/organization-public/OrganizationStatsPanel.tsx, src/frontend/src/test/OrganizationStatsView.test.tsx, src/frontend/src/test/OrganizationStatsPanel.test.tsx, src/frontend/src/test/fixtures/*
**Visual References:**
- mockup: analysis/design-context/mockups/organizacja-nowa-sekcja-twoja-strona.html
  element: component:organization-page-traffic
  locator: `#mockup-content .phone`, lines 227–229 (the „Twoja strona (90 dni)” card: two tiles and the „Skąd przychodzą odwiedzający” list)
  acceptance: a section „Twoja strona (90 dni)” after the existing tiles in both `OrganizationStatsView` and `OrganizationStatsPanel`; two tiles in the existing tile style „{page_views_90d} wyświetleń strony” and „{visits_90d} wizyt”; the list „Skąd przychodzą odwiedzający” with source (label via `metrics.ts`, „bezpośrednio”) and count; no „nowe” badge and no highlighted border; the whole section hidden when `traffic` is null
**Estimated Steps:** 5

- [x] 14.0 Complete the Organization traffic section
  - [x] 14.1 Write 4 focused tests
    - `OrganizationStatsView.test.tsx` and `OrganizationStatsPanel.test.tsx`: the section shown with traffic, hidden when `traffic` is null; typed fixtures with `traffic` (no `as` casts).
  - [x] 14.2 `api/organizations.ts`: `OrganizationTraffic` type and the required `traffic: OrganizationTraffic | null` field; update every typed fixture.
  - [x] 14.3 Add `traffic` to the `Omit<…>` of both components' tile key types.
  - [x] 14.4 Render the section in both components (shared rendering only if it stays a component, per `frontend/components.md`).
  - [x] 14.5 Ensure the Group 14 tests pass
    - `npx vitest run src/test/OrganizationStatsView.test.tsx src/test/OrganizationStatsPanel.test.tsx` only; `npx tsc --noEmit` shows no fixture drift.

**Acceptance Criteria:**
- The 4 tests pass and tsc stays at 0 (R17 UI, criterion 20).

### Task Group 15: nginx, Configuration & Deploy Files
**Dependencies:** None
**Files to Modify:** src/frontend/nginx.conf, src/frontend/nginx/locations.conf, deploy/host-nginx-gooo.pl.conf, .env.example, docker-compose.yml, deploy/docker-compose.prod.yml, deploy/env.prod.example, src/backend/tests/test_analytics_deploy_config.py
**Estimated Steps:** 6

- [x] 15.0 Complete the nginx and configuration changes
  - **Never print secret values**: no `env`, `printenv`, `cat .env`, `docker compose exec … env` or `docker inspect` Env. Edit only the example/compose files, with placeholders or defaults; never open or echo `.env`.
  - [x] 15.1 Write 2–3 static checks in `tests/test_analytics_deploy_config.py` (reads tracked files only)
    - Both `src/frontend/nginx/locations.conf` and `deploy/host-nginx-gooo.pl.conf` contain `location = /api/visits` with `access_log off`; the stack location also has `client_max_body_size 4k` and the `analytics_events` zone.
    - `ANALYTICS_ENABLED` appears with default/placeholder `false` in `.env.example`, `docker-compose.yml`, `deploy/docker-compose.prod.yml` and `deploy/env.prod.example`.
  - [x] 15.2 `src/frontend/nginx.conf`: `limit_req_zone $binary_remote_addr zone=analytics_events:10m rate=2r/s;`.
  - [x] 15.3 `src/frontend/nginx/locations.conf`, before `location /api/`: `location = /api/visits` with `limit_req zone=analytics_events burst=20 nodelay`, `limit_req_status 429`, `limit_req_log_level info`, `error_page 429 @too_many_requests`, `client_max_body_size 4k`, `access_log off`, `proxy_pass http://backend:8080`, and a comment on the privacy promise.
  - [x] 15.4 `deploy/host-nginx-gooo.pl.conf`, in the 443 server before `location /`: `location = /api/visits { access_log off; … }` with the same `proxy_pass http://127.0.0.1:8180`, `proxy_http_version`, `Host`, `X-Forwarded-For $remote_addr` (overwritten), `X-Forwarded-Proto` and timeouts as `location /`.
  - [x] 15.5 `ANALYTICS_ENABLED=false` in `.env.example`, `docker-compose.yml` (backend environment), `deploy/docker-compose.prod.yml` and `deploy/env.prod.example`.
  - [x] 15.6 Ensure the checks pass
    - `uv run --no-sync python -m pytest tests/test_analytics_deploy_config.py` only; optionally validate the stack config with the nginx image's `nginx -t` (no production compose commands).

**Acceptance Criteria:**
- The 2–3 checks pass (R14, R7 configuration part). The rate limit and log behaviour are left to the runbook smoke test (criterion 16).

### Task Group 16: Documentation, Runbook & Changelog
**Dependencies:** 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15
**Files to Modify:** .maister/docs/project/architecture.md, .maister/docs/INDEX.md, .maister/docs/project/tech-stack.md, .maister/docs/standards/frontend/data-fetching.md, .maister/docs/standards/backend/models.md, CHANGELOG.md
**Estimated Steps:** 7

- [x] 16.0 Complete the documentation
  - **Never print secret values** in any doc or runbook step: presence checks or the `analytics: enabled=…` log line only; never paste e-mails or personal data.
  - [x] 16.1 Consistency check (no automated tests): the docs list exactly the built names — routes, matrix rows 95–97, constants, the job log line, migration ids, budgets — checked by grep against the code.
  - [x] 16.2 `architecture.md`: the `app/analytics` section (tables, plain-`Base` exception, boundaries with `_ANALYTICS_IMPORTERS`, the rollup/purge job and advisory lock, beacon, server events via `BackgroundTasks`, read APIs and budgets, frontend surfaces).
  - [x] 16.3 `architecture.md`: the runbook „Deploy / rollback for analytics (0126–0127)” with the 10 steps from spec §10 (slug query, placeholders gate, `deploy/remote-deploy.sh` + `pg_dump`, host vhost copy + `nginx -t` + reload, flag false then true with the log-line check, backfill watch, count-only smoke test, the objection DELETE, rollback incl. `alembic downgrade 0125` from the new image and no image-only rollback past 0126).
  - [x] 16.4 `INDEX.md`: summary lines for the analytics module, the runbook and the updated standards.
  - [x] 16.5 `tech-stack.md`: `ANALYTICS_ENABLED` (name only, default false).
  - [x] 16.6 `standards/frontend/data-fetching.md`: the `sendPageView` imperative exception; `standards/backend/models.md`: the plain-`Base` exception for analytics tables.
  - [x] 16.7 Root `CHANGELOG.md` (Unreleased): the analytics feature, the `/admin` home change for ADMIN and the `/privacy` page.

**Acceptance Criteria:**
- R18 is satisfied, and every name in the docs matches the code.

### Task Group 17: Test Review & Gap Analysis
**Dependencies:** 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16
**Files to Modify:** src/backend/tests/test_analytics_*.py, src/backend/tests/test_group_stats.py, src/backend/tests/test_admin_analytics.py, src/frontend/src/test/*.test.ts, src/frontend/src/test/*.test.tsx
**Estimated Steps:** 6

- [x] 17.0 Review the tests and fill critical gaps
  - Never print secret values while running suites (no env dumps; Docker/testcontainers need no secrets).
  - [x] 17.1 Review the tests from groups 1–15 (~95–105) against the spec Testing Approach tables and the 23 success criteria.
  - [x] 17.2 Analyse gaps for this feature only: end-to-end rollup → admin read with events basis, beacon → rollup → group stats for a term view counted for its group, the flag-off path across all three reads.
  - [x] 17.3 Write up to 10 additional strategic tests where gaps remain.
  - [x] 17.4 Run the feature tests: every `tests/test_analytics_*.py`, `test_admin_analytics.py`, `test_group_stats.py`, `test_organization_stats.py` and the analytics frontend tests.
  - [x] 17.5 Run the full suites and baselines (the caller's explicit requirement)
    - Backend from `src/backend`: `uv run --no-sync python -m pytest` (only the known stale `test_terms_circle_occurs_on_index_migration.py::test_migration0053_downgradeUpgrade_roundTrip` may fail), `uv run --no-sync python -m mypy app` (≤ 15), `uv run --no-sync python -m ruff check app tests` (≤ 28).
    - Frontend from `src/frontend`: `npx vitest run` (all green), `npx eslint .` (≤ 39), `npx tsc --noEmit` (0).
    - Matcher suite (`src/matcher`), because the backend schema changed.
  - [x] 17.6 Record any baseline regression and fix it inside the group that caused it.

**Acceptance Criteria:**
- All feature tests pass, with no more than 10 added here.
- Criterion 23: mypy 15, ruff 28, eslint 39, tsc 0 not exceeded; every test passes except the one known stale backend test.

## Execution Order

1. Database Layer & Shared Foundations (8 steps)
2. Authorization Matrix Rows 95–97 (5 steps)
3. Rollup Engine — Domain Metrics, Job & Purge (10 steps, depends on 1)
4. Rollup — Event, Organizer-Scope & Cohort Metrics (8 steps, depends on 3)
5. Capture — Beacon Ingest (7 steps, depends on 1, 2, 3)
6. Capture — Server Events (7 steps, depends on 1, 3)
7. Read API — Admin Analytics (7 steps, depends on 2, 4, 5)
8. Read API — Group Stats (7 steps, depends on 7)
9. Organization Page Traffic, backend (5 steps, depends on 1, 8)
10. Frontend Capture (8 steps)
11. Frontend Privacy Page, Footer & Reserved Slugs (7 steps, depends on 10)
12. Frontend Admin Analytics Page & Admin Home (10 steps, depends on 10, 11)
13. Frontend Organizer Group Stats & Links (8 steps, depends on 11, 12)
14. Frontend Organization Traffic Section (5 steps, depends on 12)
15. nginx, Configuration & Deploy Files (6 steps)
16. Documentation, Runbook & Changelog (7 steps, depends on 1–15)
17. Test Review & Gap Analysis (6 steps, depends on 1–16)

## Standards Compliance

Follow standards from `.maister/docs/standards/`:
- global/ — minimal implementation (constants, one switch, no speculative endpoints), error handling (fail-open writes, job conflicts → WARNING, `57014` → 503), validation (strict Pydantic → 400), conventions, commenting.
- backend/ — `api.md` (plural REST, `private, no-store`), `models.md` (plain-`Base` exception, no cross-module FKs, ACLs), `queries.md` (Core table refs, constant statement counts, `SET LOCAL` timeouts), `migrations.md` (explicit names, round-trip tests, runbook), `security.md` (matrix rows with tests, Bearer-only on POST, no tokens in logs), `time.md` (`clock.local_now()` only; analytics in the clock guard).
- frontend/ — `components.md` (thin route files, routing facade, view-state resolvers, SSR safety), `data-fetching.md` (TanStack hooks, the documented `sendPageView` exception), `accessibility.md` (figures, sr-only tables, `aria-pressed` toggles, contrast), `css.md`, `responsive.md`.
- testing/ — `backend-testing.md` (`uv run --no-sync python -m pytest`, testcontainers, exact key sets, `count_queries`), `frontend-testing.md` (Vitest, typed fixtures, `createQueryWrapper()`, `renderWithRoute`, fake Date).

## Notes

- Test-driven: each group starts with its 2–8 tests.
- Run incrementally: only the group's tests after each group; the full suites run once, in Group 17.
- Mark progress: check off steps as they are completed.
- Reuse first: the templates listed in spec "Reusable Components".
- No commits: the user's rule. Leave all work uncommitted.
- Never print secret values in any group touching configuration, deploy files or infrastructure (groups 1, 15, 16, 17).
- After implementation, suggest standards entries for `BackgroundTasks`, the advisory lock, the retention job and the public POST (CLAUDE.md "Standards Evolution").
