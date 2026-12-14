# Code Review Re-verification

**Date**: 2026-12-14
**Path**: fixes for `verification/code-review-report.md` W1–W7 (`app/analytics/**`, `app/search/router/search.py`, `app/search/infrastructure/analytics_acl.py`, `app/main.py`, `app/core/clock.py`, frontend `features/analytics/metrics.ts`, `charts/FunnelBars.tsx`)
**Scope**: re-check of fixes (read-only; suites not re-run, as instructed)
**Status**: ⚠️ Issues Found (no critical issues and no new warnings; two warnings were left open on purpose, and there are 5 new informational notes)

## TL;DR

W1, W2(a), W3 and W5 are resolved. W4 is resolved for raw phrases. The `visit_id` link stays by the user's decision. W6 and W7 were left open on purpose and should be monitored. The extra changes are correct:
- The purge always runs, and a failed rollup is re-raised only after it.
- The `active_users_7d` delta is null when the basis differs between the two periods.
- Group sources show the top 5 plus `inne`, and the total is kept.
- `day_bounds_utc` is used in the group stats.

The fixes introduced no defects that change correctness. The new notes are informational edge cases: the full limiter refuses new visits for up to an hour, the per-day cap drops long-tail values from period lists, and the Python and SQL phrase rules can differ on non-ASCII digits.

## Original warnings

| # | Verdict | Evidence |
|---|---------|----------|
| W1 limiter memory | **Resolved** | `visit_limiter.py:16` `MAX_TRACKED_VISITS = 50_000`; `:36-37` refuses an unseen visit once the table is full, so memory is bounded (~10 MB per process). Covered by `tests/test_analytics_ingest.py:163`. The cap still cannot stop an attacker who rotates UUIDs, but it no longer has to: nginx `limit_req` is the abuse control. See N1. |
| W2 fake entity ids → permanent rows | **Resolved (a)**; (b) **accepted** | `rollup.py:465-472` joins `term`/`group`/`event` views to `groups_acl.terms`, `groups_acl.groups` and `events_acl.events` (`groups_acl.py:41,47`, `events_acl.py:14`), and the term→group row joins `terms` (`rollup.py:476-478`). Organizations can only be named by slug, resolved at ingest (`schemas.py` `_entity_named_once`, `ingest.py:112-115`), so no arbitrary Organization id gets through. Tested at `test_analytics_funnels.py:321`. Inflating the views and sources of a *real* entity remains a known limit. |
| W3 uncapped site dimensions | **Resolved** | `rollup.py:334-351` wraps source, `utm_campaign` and route in `_top_values` (`:355-367`, `row_number()` per `scope_id`, ties broken by `dim_value`, `TOP_BREAKDOWN_VALUES_PER_DAY = 50`, `metrics.py:133`). The organizer `landings × source` rows are capped the same way (`rollup.py:496-507`). The totals stay exact. Tested at `test_analytics_funnels.py:341`. Up to 50 visitor-chosen values per dimension per day can still be stored, and they are bounded. |
| W4 phrase re-identification | **Resolved (raw phrase)**; `visit_id` link **accepted** | `search/router/search.py:95-97` stores `props["phrase"]` only if `phrase_storable(phrase)` (`privacy.py:44-53`: non-empty, ≤ 60 characters, no 3-digit run, no `@`). The ACL re-exports it (`search/infrastructure/analytics_acl.py:7-10`). Tested at `test_analytics_record.py:147-148`. The anonymous search ↔ person join through `visit_id` remains for 60 days by the user's decision. See N3 for gaps in the rule. |
| W5 "−-NN%" in the funnel | **Resolved** | `metrics.ts:114-125`: `stepChangeText` prints `−N%`, `+N%` or `0%`, and `stepChangeArrow` prints ↓, ↑ or →. `FunnelBars.tsx:43-44,76` uses both. `weakestStep` considers only positive drops (`metrics.ts:129-135`). `Math.round` returning `-0` renders as "0%" and "→", which is correct. Tested in `src/test/charts.test.tsx`. |
| W6 backfill stall / unindexed scans | **Open (accepted, monitor)** | `rollup.py:143-147` still processes days oldest first and stops at the first failure, which is re-raised (`:131-132`), so one day that times out still blocks every later day. What changed: the purge now runs anyway (`:130`), so raw retention is no longer affected. No range indexes were added on the source tables. Monitor the `analytics rollup run failed` logs and the `analytics_rollup_days` marker. |
| W7 beacon on the shared pool | **Open (accepted, monitor)** | `ingest.py:95-102` still opens a session from the shared `async_session_factory` with no concurrency limit. The 2 s `SET LOCAL statement_timeout` does not cover the wait for a pool connection. Monitor pool waits under traffic peaks. |

## Other changes checked

- **Purge always runs** (`rollup.py:116-133`, `main.py:201-223, 384-389`): the job is always scheduled with `max_instances=1`, and `roll_up=settings.analytics_enabled` is passed. A failure in the days or cohorts is rolled back, the purge runs in its own locked transactions, and then the failure is re-raised. The `DBAPIError`/`TRANSACTION_CONFLICTS` WARNING branch still sees the original exception. Correct. Tested at `test_analytics_rollup.py:593, 611`.
- **`active_users_7d` delta** (`reads.py:388-397`): `delta_pct` is null when the basis at `span.end` differs from the basis at `previous_end`. It is the only active-users KPI (`metrics.py:114-122`). Correct.
- **`_group_sources` top 5 + `inne`** (`reads.py:633-651`, `GROUP_SOURCES = 6` at `:112`): sources under the minimum are folded into `inne` first. When there are more than 6 entries, the largest 5 named sources are kept and the rest are added to `inne`, so the sum is preserved. A visitor who sends `utm_source=inne` only merges into the `inne` bucket, which is harmless.
- **`did_work` removed**: no references remain. The log level is INFO when `days` or `purged` is non-zero (`main.py:224-231`).
- **`day_bounds_utc` in group stats** (`reads.py:512`, `clock.py:49-53`): a half-open Warsaw day in UTC that handles DST. Correct.
- `ROLLUP_VERSION = 2` without a migration bump is fine: the analytics module and revisions 0126/0127 are still untracked, so they are unreleased and no stored rows depend on the version.

## New findings

No critical issues and no warnings.

### Informational

- **N1** `visit_limiter.py:36-37`: once `MAX_TRACKED_VISITS` is reached, every *new* visit's page views are dropped until the hourly clear (up to 60 minutes). Data is lost, but nothing else is affected. Reaching it takes about 50k fresh UUIDs per worker per hour. That means roughly 7 or more IPs at nginx's 2 r/s, or real traffic far beyond current scale. This is documented in the module docstring. Consider a WARNING log the first time the table fills in each window, so a blackout is visible.
- **N2** `rollup.py:355-367` together with `reads.py:450-464`: the cap is applied per day, so a value that ranks 51st or lower every day but is large over a 30- or 90-day period never shows up in the admin or organizer lists. Category sums (`sources`, `routes`) can therefore be lower than the exact `landings` total. This is inherent to the design and acceptable. Mention it in the UI help text or the spec if admins compare the totals.
- **N3** `privacy.py:44-53` compared with `:33-41`: `phrase_storable` checks the raw text in Python, while `phrase_allowed` checks the `fold_pl()` output in SQL. They can disagree in a few ways:
  - Python's `[0-9]` matches only ASCII digits, so full-width digits or a full-width `＠` are stored raw.
  - Digit groups of 2 (`60 07 00 80`) pass both checks. This gap already existed.
  - An `unaccent` expansion (`ß`→`ss`, `æ`→`ae`) can make a ≤ 60-character raw phrase exceed 60 characters after folding, but SQL drops it anyway.

  The impact is low: the raw phrase lives for 60 days and is aggregated only under the SQL rule.
- **N4** `rollup.py:127-129`: if `await db.rollback()` itself raises (for example after the connection is lost), that exception replaces the original failure, and the purge is skipped for that run. This is rare, and the next run retries.
- **N5** `organizations_acl.py:19`: `func.lower(slug) == slug.lower()` (previously I1) is still present, so each Organization-page beacon scans `organizations` sequentially. This was not part of the fixes. It remains a cheap improvement.

The earlier I2–I8 notes are unchanged. I9 (`__pycache__`) is resolved: the files are git-ignored (`git check-ignore` confirms).

## Metrics
- Potential vulnerabilities: 0 critical. The abuse vectors W1–W3 are bounded. W4's raw-phrase leak is closed, and the `visit_id` link is accepted.
- N+1 risks: 0. The statement counts are unchanged: `_top_values` and the existence joins are inside the same `INSERT … SELECT`.

## Prioritized Recommendations
1. W6: measure the backfill on production-sized data before it matters. Either add range indexes concurrently, or let a failed day be skipped and recorded so later days proceed.
2. W7: put an `asyncio.Semaphore` around beacon writes and drop the event when it is saturated, if pool waits ever show up.
3. N1: log once when the visit limiter fills up.
4. N5: compare `slug` directly so the unique index is used.
5. N3 (optional): apply NFKC normalization before `phrase_storable`, so full-width digits and `@` are caught.
