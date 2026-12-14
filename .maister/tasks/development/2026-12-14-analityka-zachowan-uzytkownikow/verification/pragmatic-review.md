# Pragmatic Review: Analityka zachowań użytkowników (E1 + E2 + E3)

**Scope:** `src/backend/app/analytics/**`, the four `*/infrastructure/analytics_acl.py`, `app/core/stats_timeout.py`, `clock.day_bounds_utc`, the pages traffic read, and the frontend `features/analytics/**`, `features/admin/{AnalyticsPage,analyticsViewState,AdminHomeRedirect}`, `features/groups/{GroupStatsView,groupStatsViewState}`, `features/privacy/PrivacyView`, the Organization traffic sections, `api/analytics.ts`, `hooks/use{AdminAnalytics,GroupStats}.ts`. Other uncommitted changes in the working tree were not reviewed.
**Project scale:** demo stage, one VPS, no real data, no back-compat needed (memory: "Demo code, no back-compat").
**Reviewer stance:** read-only. Nothing in the code was modified.

---

## TL;DR
- **Status: ⚠️ Mildly over-built. The design is appropriate, but a trim is worthwhile.** The architecture fits the job: one flag, daily aggregates in Postgres, an in-process job, no new dependencies or infrastructure, and hand-rolled SVG charts of about 240 LOC. Nothing here is a Redis- or Kafka-style mistake.
- The excess is mostly **computed but never shown**. That covers about 9 domain metrics the rollup writes and nothing reads, an `all_time` block plus 3 more group-stats fields that the UI never renders, the `party` page-view entity, and `utm_medium`. These add rollup statements, schema surface and tests without any reader.
- There is one real **duplication**. The rule that folds small sources into „inne” is written twice, once in SQL for admin and once in Python for group and Organization. The frontend source-bar list also appears 4 times.
- **DX:** the `routeTemplate.ts` allowlist of static segments is maintained by hand and has already drifted once. The 4-statement admin read packs two row shapes into one `UNION ALL` with a null `day` acting as the discriminator. That is clever, but it is the hardest code in the feature to change.
- **Severity count:** 0 critical · 5 warning · 7 info.

## Key Decisions (assessed)
| Decision | Verdict |
|---|---|
| One `ANALYTICS_ENABLED` switch for capture, rollup and reads | ✅ Good: halves the code paths and test matrix |
| Daily facts table plus a 60-day raw events table, purged in batches | ✅ Proportionate. Postgres only, no new infrastructure |
| In-process APScheduler job, advisory xact lock per transaction | ✅ Reuses the existing job pattern. The lock is cheap insurance |
| Hand-rolled SVG `Sparkline` / `ColumnChart` / `FunnelBars` (72 + 87 + 83 LOC) | ✅ Right call. A chart library would cost more (bundle size, theming, a11y wiring) than three small components with `sr-only` tables |
| In-memory `VisitLimiter` (41 LOC) plus nginx `limit_req` | ✅ Fine for one process on one VPS. It copies the existing `send_limiter` pattern |
| Metric registry `domain/metrics.py` (`Metric.source/aggregation/dimensions/scopes`) | ⚠️ Partly earns its place: `source` drives deletion and `aggregation` drives KPIs. `dimensions`/`scopes` are read only by two tests, so they are a declarative schema guard, not runtime logic |
| Writing the whole product-design metric catalogue, including metrics no screen reads | ⚠️ Speculative for **domain** metrics, which can be recomputed from source tables at any time with a `ROLLUP_VERSION` bump. It is justified only for **event** metrics, which are lost after the 60-day purge |
| Statement budgets (4 / 5 / +1) reached by packing queries | ⚠️ Matches the project convention, but it makes `_site_rows` the densest code in the module |

## Open Questions
1. Should the group-stats API keep `all_time`, per-term `visits`/`reserved` and `last_90_days.visits`, which no screen shows (W1)? Either render them or drop them. Today they are spec-mandated, but the UI never displays them.
2. Should the never-read **domain** metrics (`email_verified`, `items_added`, `swap_proposals`, `wants_created`, `event_signups`, `signups×method`, `reservations_created×type`, the site `rsvps`) stay in the rollup? They can be added later at no data loss.
3. Is collecting `entity_type="party"` with a person's party UUID intentional? No rollup reads it, so it is raw personal-ish data with no purpose (W3).

## Risks
- **Drift risk:** `STATIC_SEGMENTS` in `routeTemplate.ts` must track every route folder by hand. A miss silently turns a real segment into `[x]` in the "Najczęstsze wejścia" table. This has already happened once (`analytics`, fixed in Group 17).
- **Change cost:** `_site_rows` (`reads.py:203–287`) and `organization_traffic`'s `outerjoin(sums, true())` (`reads.py:671–678`) bend SQL to save one statement each. Anyone who adds a section to the admin dashboard has to understand the null-`day` union protocol.
- **Two "inne" rules:** a change to `MIN_VISITS_FOR_SOURCE` semantics, for example per-period versus per-day, must be made in two languages (W2).

---

## 1. Complexity Assessment

| Area | LOC | Assessment |
|---|---|---|
| Backend `app/analytics` | 2 915 (rollup 558, reads 691, schemas 282, ACLs ~630) | Medium-High, mostly driven by the spec |
| Cross-module ACL shims | 54 (3 × 9-line pass-throughs plus pages 27) | Low. Project convention |
| Frontend feature files | 1 923 (AnalyticsPage 539, GroupStatsView 305) | Medium |
| Tests (backend analytics) | 2 745 | Proportionate to a rollup with privacy rules |
| New infrastructure | none (Postgres, existing scheduler, nginx zone) | ✅ |
| New dependencies | none | ✅ |

The spec covers three epics (site KPIs, traffic, organizer stats) with privacy thresholds, DST-correct Warsaw days, a backfill and cohorts. For that scope, the complexity of about 3k backend LOC is **appropriate in kind**. The reductions below are trims, not a redesign.

---

## 2. Key Issues Found

### ⚠️ Warning

**W1. Group-stats API computes fields no screen renders**
- Evidence: `app/analytics/schemas.py:222–254`, `reads.py:535–540` (`all_time`), `reads.py:593–612` (`_group_totals_select` sums `_ALL_TIME_CODES` over all time), `reads.py:623, 627, 529`. Frontend: `api/groups.ts:218` types `all_time`, but no component reads it (`grep all_time features/` finds only the Organization stats, which are unrelated). `GroupStatsView.tsx` never reads `term.visits`, `term.reserved` or `last_90_days.visits`.
- Impact: an unbounded all-time aggregate runs inside a 5 s budget on every request. Each unused field also needs a schema, TS types, exact key-set tests and docs.
- Recommendation: remove `all_time`, per-term `visits`/`reserved` and `last_90_days.visits`, or render them if the mockup really needs them. `_group_totals_select` then keeps only `tracked_from`, `computed_at` and `returning_attendees`.
- Effort: about 1 h (backend, frontend types, test key sets, architecture doc line).

**W2. The source-folding rule („inne”) is implemented twice**
- Evidence: SQL in `privacy.shown_source` used by `reads.py:233–247` (admin), and Python in `reads.py:632–644` `_group_sources` (group and Organization), each with its own top-N cut (`TOP_LIST_SIZE = 10` versus `GROUP_SOURCES = 6`).
- Impact: the same privacy rule lives in two places in two languages. The work log already notes a side effect: "sources cut at 6 after folding (can drop „inne”)".
- Recommendation: fold in Python for all three readers. The admin source list is at most a few dozen rows per period, so pull `landings × source` sums and reuse `_group_sources(rows, limit)`. That deletes `shown_source` and the `folded` subquery level in `_site_rows`.
  ```python
  # before: case(... privacy.shown_source(v.dim_value, v.current) ...) + GROUP BY shown
  # after:  top_sources = fold_sources(per_value["landings","source"], limit=TOP_LIST_SIZE)
  ```
- Effort: about 1–2 h. The statement count stays 4.

**W3. Collected data that nothing reads (`party` entity, `utm_medium`, login `method`)**
- Evidence: `routeTemplate.ts` sends `entityType: "party", entityId: <party uuid>` for `/<party-uuid>` pages. `ORGANIZER_TRAFFIC_SCOPES` (`metrics.py`) and `CONTENT_ENTITY_TYPES` exclude `party`, so no rollup reads it. `utm_medium` (`models.py:129`, `ingest.py`) is stored but never aggregated (spec row 27). `props={"method": ...}` on `login` events (`auth/router.py:144, 255`) has no reader either, because `signups × method` comes from the domain tables.
- Impact: the minimal-implementation standard says to build only what is needed. On the privacy side, the raw table holds which person's page was viewed, for 60 days, with no purpose stated in `/privacy`.
- Recommendation: send `entity_type: null` for party pages, or roll them up deliberately. Drop the `utm_medium` column and field, and drop the login `method` prop.
- Effort: about 1 h. `utm_medium` touches migration 0127, which is unreleased, so it can be amended.

**W4. Rollup writes ~9 domain metrics that no reader uses**
- Evidence: `inventory_acl.py:98` `items_added`, `:104–108` `reservations_created × type`; `groups_acl.py:84` `swap_proposals`, `:87` site `rsvps`; `events_acl.py:27–30` `event_signups` (site and event scope); `users_acl` `email_verified` and `signups × method`; `wants_acl` `wants_created`; plus the event-scope `handovers`. None of them appears in `reads.py` (`_DAILY_CODES`, `_DIMENSIONS`, `_TERM_CODES`, `_GROUP_CODES`, `_ORGANIZATION_CODES`).
- Impact: each one adds a statement to every rollup day and an ACL table ref, and the registry tests must account for it. The work log also notes "Event-scope event_signups/handovers untested".
- Nuance: event-derived metrics (site `page_views`, event/term-scope traffic) **are** worth storing unread, because raw rows disappear after 60 days. Domain metrics are not: a later `ROLLUP_VERSION` bump recomputes them from the source tables across the whole history.
- Recommendation: keep the event-derived catalogue and drop the unread domain metrics until a screen asks for them. The product-design catalogue in `feature-spec.md` lists them, so this needs the owner's nod.
- Effort: about 1–2 h, mostly deletions in the ACLs, `METRICS` and tests.

**W5. `routeTemplate.ts` hand-maintained `STATIC_SEGMENTS`**
- Evidence: `features/analytics/routeTemplate.ts:20–46`. Group 17 had to add the missing `"analytics"`.
- Impact: every new route folder must also be added here, and nothing fails when it is forgotten.
- Recommendation: the cheapest fix is a test that walks `src/app/**` directory names (minus `[param]` and `(group)` folders) and asserts each one is in `STATIC_SEGMENTS ∪ RESERVED_SLUGS`, in the same style as the existing `routeManifest.test.ts`.
- Effort: about 30 min.

### ℹ️ Info

**I1. `RollupResult.did_work` is dead code.** It is at `rollup.py:101–103` and has no callers, because `main.py` logs on `days or purged`. Delete it (3 lines).

**I2. `group_stats` re-implements `clock.day_bounds_utc`.** `reads.py:510–511` uses `clock.local_to_utc(datetime.combine(start, datetime.min.time()))`, which is the same as `clock.day_bounds_utc(start)[0]`, a helper this feature added itself. Use it.

**I3. The period is validated twice.** `router/admin.py:31` checks the string and `reads.py:168` checks the int again. Keep one; the router check suffices.

**I4. The source-bar list is duplicated 4 times in the frontend.** It appears in `AnalyticsPage.tsx:319–350`, `GroupStatsView.tsx:217–235`, `OrganizationStatsView.tsx:156–190` and `OrganizationStatsPanel.tsx:~100`, each with a slightly different max/rounding guard (`Math.max(1, …)` versus `max > 0 ? … : 0`). A ~25-line `SourceBars({ rows })` in `features/analytics/` would remove about 60 LOC and the inconsistencies.

**I5. Horizontal bars are drawn three ways.** `FunnelBars` uses SVG `<rect>`, while the source lists and backfill bar use a `div` with `width:%`. The div approach is simpler and already used elsewhere, so `FunnelBars` could use it too. This is optional and the a11y is already correct.

**I6. `TopSources.previous` in the admin response is unused.** `SourceVisitsResponse.previous` (`schemas.py:168–171`) is never read by `AnalyticsPage` (only `top_routes` shows a change). Drop it or show it.

**I7. The `enabled: false` envelope with ~10 nullable keys.** `AdminAnalyticsResponse` and `GroupStatsResponse` make every key optional, so the view-state resolvers need multi-field null checks (`groupStatsViewState.ts:43`). This is acceptable and follows a known pattern. A plain `{enabled: false}` union on the TS side would be tidier but is not worth churning now. The frontend's `MAX_STATS_TERMS` slice duplicates the backend cap of 10, which is harmless.

---

## 3. Developer Experience
- ✅ The module boundaries are crisp: a leaf module, Core table refs, boundary tests, and one flag. A newcomer can find everything under `app/analytics`.
- ✅ The docstrings explain *why* (DST days, the lock per transaction, recomputability) without change-log noise.
- ⚠️ `_site_rows` is the hardest code to change. It packs the daily series and per-value sums into one `UNION ALL`, uses a null `day` as the discriminator, folds and ranks in SQL, and then re-sorts in Python (`reads.py:283–286`, duplicating the SQL `ORDER BY`). Folding sources in Python (W2) would remove one subquery level. Consider also splitting the daily and per-value reads into two statements and raising the budget to 5: one more indexed statement costs less than the cognitive load.
- ⚠️ `STATIC_SEGMENTS` drift (W5).
- ℹ️ The three 9-line `analytics_acl.py` pass-throughs (auth, users, search) are boilerplate, but they are the project's established ACL convention, so no change is advised.

## 4. Requirements Alignment
- The implementation follows `spec.md` closely. The departures are documented in the work log: the log text is `ANALYTICS_ENABLED=` rather than `analytics: enabled=`, and the sources cap is 6.
- There is **requirement inflation from the catalogue**. The product-design metric table (`feature-spec.md:51–76`) and the `all_time` JSON example (`feature-spec.md:499`) were carried into the code although no mockup displays them (W1, W4).
- There is no gold-plating beyond the spec, such as extra endpoints, exports or configurable thresholds. ✅

## 5. Context Consistency
- Dead code: `RollupResult.did_work` (I1).
- The same rule is implemented twice: source folding (W2) and day bounds (I2).
- Data is captured without a consumer: `party` entity, `utm_medium`, login `method` (W3).
- Metrics are written without a consumer (W4). Fields are serialised without a consumer (W1, I6).
- Error handling is consistent: fail-open WARNING with the exception type only in ingest, record and the job, and 503 via the shared `stats_time_limit`. ✅

---

## 6. Recommended Simplifications (top 3)

| # | Action | Before → After | Impact |
|---|---|---|---|
| 1 | Drop unused group-stats fields (W1) and unused domain metrics (W4) | `_group_totals_select` with 4 all-time sums → only tracked_from/computed_at/returning; ~9 metric selects removed from ACLs | ≈ −120 backend LOC, ≈ −8 rollup statements per day, smaller API, fewer key-set tests |
| 2 | One Python `fold_sources(rows, limit)` for all three readers (W2) and one `SourceBars` component (I4) | SQL `shown_source` + `folded` subquery + Python `_group_sources`; 4 inline bar lists → 1 function + 1 component | ≈ −40 backend LOC, ≈ −60 frontend LOC, one privacy rule |
| 3 | Stop capturing unread fields (W3) and guard `STATIC_SEGMENTS` with a route-folder test (W5) | party UUIDs, `utm_medium`, login `method` stored for 60 days → not collected; silent drift → failing test | Less personal data, one column fewer in unreleased 0127, drift caught in CI |

Plus quick wins: delete `did_work` (I1), use `day_bounds_utc` (I2), and keep a single period check (I3). Together these take about 10 minutes.

## 7. Summary Statistics (estimates)

| Metric | Current | After simplifications |
|---|---|---|
| Backend `app/analytics` LOC | 2 915 | ≈ 2 750 |
| Metrics written by the rollup | 27 codes (+ dimension rows) | ≈ 19 |
| Group-stats response fields | 7 top-level, 21 leaf | 6 top-level, ≈ 14 leaf |
| Implementations of „inne” folding | 2 (SQL + Python) | 1 |
| Frontend source-bar implementations | 4 | 1 |
| `analytics_events` columns | 14 | 13 |
| New dependencies / infrastructure | 0 | 0 |

## 8. Conclusion
The feature is **appropriately designed for its scale**. It is one flag, Postgres-only, adds no dependencies, and its charts are small and accessible. Nothing calls for rework before release. The recommended trims remove things that were built because the product-design catalogue listed them, not because a screen uses them. While migration 0127 and the API are unreleased, each trim is cheap.

**Action items (≈ 4–6 h total):**
1. Owner decision on W1/W4: drop the unread domain metrics and group-stats fields, or keep them deliberately.
2. W2 + I4: one fold rule and one `SourceBars` component.
3. W3: stop collecting `party` entities, `utm_medium` and login `method` (amend 0127).
4. W5: add a test for `STATIC_SEGMENTS` coverage.
5. I1–I3, I6: delete `did_work`, the duplicate day-bounds code, the second period check and `top_sources.previous`.
