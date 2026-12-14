# Reality Check: Analityka zachowań użytkowników (E1 + E2 + E3)

## TL;DR
**Status: ⚠️ Issues Found.** The feature works, but it cannot be switched on in production yet.
- **Works end to end.** A page view sent to `POST /api/visits` reaches `analytics_events`. The rollup turns it into `analytics_daily` rows, and the three reads (admin, group stats, Organization `traffic`) return those numbers in the shapes the frontend types expect. Both the code and a passing end-to-end test confirm this.
- **Error paths are correct.** With the flag off, nothing is written or scheduled and every read returns `enabled:false`. Other errors return Polish 400/403/404 or a 503 on timeout, and the beacon always answers 204.
- **Integration is correct.** The routers are mounted, the job is scheduled only when the flag is on, and nginx routes the beacon with no access log.
- **What blocks real use is a deploy gate, not a code defect.** The owner must fill in the `/privacy` placeholders, and the host nginx vhost must be copied by hand, before `ANALYTICS_ENABLED=true`.
- **Nothing has been checked in a real browser.** No browser run of the tracker exists, and there is no `visual-fidelity.md`. One data-semantics wrinkle: the active-users KPI compares across a change of counting basis (see Q1).

## Key Decisions
- I did not re-run the full suites (`skip_test_execution: true`). As my own evidence I re-ran the feature tests only:
  - backend: 11 files, **88 passed**: `test_analytics_*` ×9 (all of them), `test_group_stats`, `test_admin_analytics`, `test_organization_stats`;
  - vitest: 9 files, **48 passed**: AnalyticsPage, GroupStatsView, visit, both view states, PrivacyView, GroupsViewStatsLink, OrganizationStatsView/Panel.
- I treated the unfilled `/privacy` placeholders as a deploy gate, not a code gap. The spec and the runbook both say production stays `false` until the owner fills them in.
- I scoped the review to the analytics files. The other uncommitted changes in the working tree were ignored.

## Open Questions
- Q1: Should the „Aktywni (7 dni)” delta be hidden (or `delta_pct` null) when the current and previous periods use different bases (`actions` vs `events`)? On first enablement the arrow compares people counted by actions with people counted by logged-in page views (see G3).
- Q2: Who runs the browser smoke test (the beacon via `next dev` rewrite and via nginx, landing detection after login)? Nothing has exercised it outside jsdom and httpx.

## Risks
- Turning on the flag in production before the `/privacy` text is filled in would publish a privacy page with `[NAZWA ADMINISTRATORA]`/`[E-MAIL]` placeholders (4 found in `PrivacyView.tsx`).
- The host vhost `location = /api/visits` exists only in the repository file. If the runbook step 4 (copy + `nginx -t` + reload) is skipped, the host's `combined` log records IP, UA and referer for every beacon, and the privacy promise is broken.
- Beacon numbers can be spoofed, and blockers or new tabs skew them. This is accepted in the spec.

---

## 1. Reality vs Claims

| Claim | Reality | Evidence |
|---|---|---|
| All 121 plan steps complete | 138 `[x]`, 0 `[ ]` in `implementation-plan.md` | grep of the plan |
| Full suites green (backend 2589/1 known stale, vitest 2968) | Not re-run by me, but feature subsets pass: backend 88/88, vitest 48/48 | runs above |
| A page view reaches the tables | True | `router/ingest.py` → `application/ingest.py::_insert` (`INSERT … SELECT` in its own session). `test_postVisit_validBody_204NoStoreOneRowInTwoStatements` |
| Rollup produces what the reads display | True | `test_analytics_end_to_end.py`: beacons + `/api/auth/register` with `X-Visit-Id` → `run_rollup` → admin `kpis` visits/signups/active = 3/1/1, `funnel_visit`, `traffic`; term/group views → group stats views 3/4, `sources_90d` google.com; Organization `traffic` page_views 2 |
| Backend schemas = frontend TS types | True, field by field | `app/analytics/schemas.py` vs `src/frontend/src/api/analytics.ts`, `api/groups.ts` (`GroupStats*`), `api/organizations.ts` (`OrganizationTraffic`, required `traffic: … \| null`). `period.from` is serialised through `serialization_alias="from"` (FastAPI `by_alias` default). The naive-UTC `computed_at` is parsed with `dayjs.utc(...).local()` (`AnalyticsPage.tsx:82`) |
| Flag off = no capture, no job, disabled reads | True | `test_analyticsOff_beaconJobAndAllThreeReads_noRowNoJobDisabledShapes`. `record_event` returns early, `ingest` is skipped in the router, and `add_job` sits under `if settings.analytics_enabled` (`main.py:380`) |
| 503 on timeout | True for admin (tested). Group stats and Organization use the same `app/core/stats_timeout.py` | `test_adminAnalytics_fourStatements_timeoutIs503`. No group-stats 503 test (G5) |
| 403/404 Polish, leader-only | True | `test_groupStats_unknownOrSoftDeletedGroup_returnsPolish404`, `…memberOrOutsider_returnsPolish403`, `…mcpReadOnlyToken_returns403…` |
| Routers mounted, no route shadowing | True | `main.py:442-444`. No `GET /api/groups/{id}/{x}` exists in `app/groups` that could swallow `/stats` |
| nginx routing, no access log, rate limit | True in config. Behaviour not observed live | `src/frontend/nginx/locations.conf:70` (before `location /api/`, inherits `proxy_set_header Host`), `nginx.conf:11` zone, `deploy/host-nginx-gooo.pl.conf` beacon location. `test_analytics_deploy_config.py` pins the text |
| No IP/UA stored | True | `analytics_events` has no such columns. The UA is used only in `is_bot()` and never persisted |
| Startup log `analytics: enabled=…` | Drift: the code logs `ANALYTICS_ENABLED=%s` in the existing startup line. The runbook in `architecture.md` follows the code | `main.py:323-330`; work-log Group 16 |

## 2. Critical Gaps
None in code. The only deployment blocker is the planned gate in G1.

## 3. Quality Gaps

| # | Severity | Gap | Evidence | Impact |
|---|---|---|---|---|
| G1 | High (deploy gate) | `/privacy` placeholders unfilled | 4 placeholder hits in `features/privacy/PrivacyView.tsx` | Production cannot enable analytics until the owner fills in the text. By design, but it is the real "done" condition for the business goal |
| G2 | Medium | No real-browser verification of capture | Tracker tested in jsdom (`PageViewTracker.test.tsx`, `visit.test.ts`), ingest via httpx. No `verification/visual-fidelity.md` | Landing detection after the forced reloads, the `keepalive` fetch through the `next dev` rewrite and nginx, the `getRandomValues` fallback on `http://lvh.me` and the footer vs BottomNav overlap are unobserved |
| G3 | Medium | The active-users KPI mixes bases across periods | `reads.py::_kpi` compares current vs previous regardless of `rows.basis`. `_active_users` counts logged-in page views/logins on `events` days but actions on `actions` days | For one period after enablement, „Aktywni (7 dni)” shows a delta between two different measures (likely a spurious ▲ or ▼). The tile label follows only `active_basis` of `to` |
| G4 | Low | Group and Organization sources are cut to 6 after folding, so „inne” can drop out | `reads.py::_group_sources` (`ranked[:GROUP_SOURCES]`); noted in the work-log | Small sources silently vanish instead of summing into „inne” |
| G5 | Low | No 503 test for group stats or Organization traffic | `test_group_stats.py` has no timeout case | The shared helper is tested via admin only. Risk is low because it is the same context manager |
| G6 | Low | `RollupResult.did_work` unused | `rollup.py` | Dead code (minimal-implementation standard) |

## 4. Integration Issues
None found. Checked:
- **Data flow.**
  - Beacon: Bearer-only identity, where an invalid token makes the caller anonymous (tested).
  - Producers: register, login, Google and search each pass `X-Visit-Id` through their own `analytics_acl`.
  - Frontend: `visitHeaders()` is spread into `api/client.ts` and the 3 raw `AuthContext` fetches, so signup/login events join the visit funnel.
- **Scheduling.** `_run_analytics_rollup` runs every 15 min with `max_instances=1`. Every per-day, cohort and purge transaction takes the advisory xact lock, and the "lock held elsewhere → no-op" behaviour is tested.
- **Route classifier vs backend regex.** `classifyRoute` lowercases the path and maps non-static segments to `[x]`. The reserved list includes `terms`, `items`, `meetings` and `groups`, so group and term pages classify as `group`/`term`, matching the `ORGANIZER_TRAFFIC_SCOPES` rollup.
- **Links.** Only leaders see them: `GroupDetailsPage` inside `leads`, the `GroupsView` sheet (led groups only), and `TermAttendeesPage` (organizer view).

## 5. Functional Completeness
About **95%** of the specified scope is implemented and tested (R1–R19).

Outstanding:
- the owner's legal text (G1);
- live-browser and production-nginx smoke checks (G2, runbook step 8);
- the cosmetic and semantic items G3–G6.

## 6. Pragmatic Action Plan

| # | Task | Success criterion | Priority | Effort |
|---|---|---|---|---|
| 1 | Owner fills in the `/privacy` placeholders | `grep -c '\[[A-Z ]*\]' PrivacyView.tsx` = 0 | High (gate) | owner, ~1 h |
| 2 | Browser smoke test in dev (`http://lvh.me:5173`, flag on locally) | One `page_view` row per path change, with `landing=true` only on a foreign/empty referrer. Login keeps the funnel's signup on the pre-reload visit. No console errors. Footer not hidden by BottomNav on a phone viewport | Medium | 1 h |
| 3 | Decide Q1. If yes, null `delta_pct` (or hide the arrow) for `active_users_7d` when the previous period has a different basis | Test: an events-basis current vs an actions-basis previous gives `delta_pct: null` | Medium | 1–2 h |
| 4 | Fold sources beyond the 6th into „inne” instead of cutting them | Test with 8 sources ≥ 3 visits: 5 named + „inne” with the remainder | Low | 30 min |
| 5 | Add a group-stats `57014` → 503 test; delete `RollupResult.did_work` | Test passes; mypy/ruff unchanged | Low | 30 min |
| 6 | Production runbook steps 4–8 (host vhost copy, flag on, counts-only log greps) | `grep -c '/api/visits'` on the host and the stack logs = 0. Burst → 429 | High at rollout | 30 min |

## 7. Completion Verdict
**⚠️ Gaps. Technically complete and actually working end to end; not yet production-enabled.** Capture, rollup, the three reads, the UI contracts, the flag-off behaviour and the error paths are real and tested, including a cross-layer end-to-end test that I re-ran. "Done" for the business means `ANALYTICS_ENABLED=true` in production, which waits on the owner's privacy text and the manual host-nginx step.

Before rollout, add a short browser smoke test (G2) and decide the active-users delta question (G3). Neither blocks merging the code.
