# Completeness Report: Analityka zachowań użytkowników (E1 + E2 + E3)

## TL;DR
- **Overall: passed.** No critical issues and no warnings. There are 8 info items, 5 of which are the deviations the orchestrator already accepted.
- **Plan:** 138 of 138 checkboxes are `[x]` (17 group headers plus 121 sub-steps, which matches the work-log's "121 steps"). Spot checks found code for every group.
- **Standards:** 22 standards checked, 19 apply, and all 19 are followed. Two small departures are reported as info only:
  - `RollupResult.did_work` is unused (minimal-implementation; already accepted).
  - `tests/test_analytics_rollup.py` has 9 tests, against the 2–8 guideline.
- **Documentation:** complete. The work-log has entries for every group, the analytics section and the 0126–0127 runbook are in `architecture.md`, and INDEX, tech-stack, models.md, data-fetching.md and CHANGELOG are all updated. All 19 spec requirements (R1–R19) are traceable to code.

## Key Decisions
- The checkbox count is 138 against the work-log's 121 steps. These agree: the plan counts the 17 parent `N.0` checkboxes on top of the 121 sub-steps.
- The 5 known deviations from the brief are logged as info, not as failures. They are: the `/privacy` placeholders, the `ANALYTICS_ENABLED=` log text, ungrouped 4-digit numbers in pl-PL, the unused `did_work`, and the cap of 6 sources.
- The clock-guard file list in `standards/backend/time.md` and in INDEX does not name `app/analytics`. This is info, not a gap: the same list was already out of date (it also leaves out `app/email` and `app/points`), and the guard test itself does cover analytics.

## Open Questions
- Should the new patterns now be proposed as standards entries? These are `BackgroundTasks` for fail-open writes, the Postgres advisory lock in a job, the retention purge job, and the unauthenticated public POST beacon. The spec's Risks section asks for them after implementation, and no proposal is recorded yet.

## Risks
- `ANALYTICS_ENABLED=true` must not be set in production until the `/privacy` placeholders are filled in. `PrivacyView.tsx` still contains `[NAZWA ADMINISTRATORA]`, `[ADRES]`, `[E-MAIL]` and the other placeholders. Runbook step 2 already gates this.
- The nginx 429/413 limits and `access_log off` are only checked by a config-file test (`tests/test_analytics_deploy_config.py`) and the runbook smoke test. They do not run in dev.

---

## 1. Plan Completion — complete

| Metric | Value |
|---|---|
| Checkboxes `[x]` | 138 |
| Checkboxes `[ ]` | 0 |
| Completion | 100% |

Code evidence, spot-checked per group:

| Group | Evidence |
|---|---|
| 1 DB & foundations | `alembic/versions/0126_analytics_daily.py`, `0127_analytics_events.py` (`SET LOCAL lock_timeout`, named `pk_`/`uq_`/`ck_`/`ix_` constraints, reverse-order downgrades); `app/analytics/models.py`; `app/core/stats_timeout.py`; `app/config.py` flag |
| 2 Matrix rows | `app/core/authorization_matrix.py:127` (row 97 `GET ^/api/groups/[^/]+/stats$` READ), `:344–345` (rows 95 PUBLIC, 96 ADMIN after 91); offset tests in `tests/test_authorization_matrix.py:396–405` |
| 3 Rollup engine | `application/rollup.py` (`ROLLUP_VERSION = 2`, `MAX_DAYS_PER_RUN = 14`, `pg_try_advisory_xact_lock` :148, purge in batches `with_for_update(skip_locked=True)` :542); `main.py:201–224, 380–384` job is flag-gated |
| 4 Event/cohort metrics | `domain/metrics.py`, `domain/privacy.py`; tests `test_analytics_funnels.py` (5), `test_analytics_privacy.py` (4) |
| 5 Beacon | `router/ingest.py` (204 + `no-store`, Bearer-only identity), `application/ingest.py:98–103` (own session, `SET LOCAL statement_timeout = '2s'`, one WARNING) |
| 6 Server events | `application/record.py`; `BackgroundTasks` in `auth/router.py:103,216`, `users/router.py:50`, `search/router/search.py:51`; 3 producer `analytics_acl.py` |
| 7 Admin read | `router/admin.py`, `application/reads.py`; `test_admin_analytics.py` (8, incl. the 4-statement budget and 503) |
| 8 Group stats | `router/organizer.py`; `test_group_stats.py` (8, incl. 404 before 403, mcp:read-only 403, budget 5) |
| 9 Organization traffic | `pages/infrastructure/analytics_acl.py`; `test_organization_stats.py` |
| 10 Frontend capture | `features/analytics/{visit.ts, routeTemplate.ts, PageViewTracker.tsx}`; mounted at `app/providers.tsx:97` |
| 11 Privacy/footer/slugs | `features/privacy/PrivacyView.tsx`, `app/(public)/privacy/page.tsx`, `components/layout/SiteFooter.tsx`, `RegisterForm.tsx:87`; `privacy` in `organizations/slugs.py:56`, `reservedSlugs.ts:28`, `subdomains.ts:33` |
| 12 Admin page | `features/admin/{AnalyticsPage.tsx, analyticsViewState.ts, AdminHomeRedirect.tsx}`, `app/admin/(shell)/analytics/page.tsx`, `auth/homePath.ts::adminHomePath` used in `PublicLayout.tsx:61` and `OAuth2AuthorizePage.tsx:87`; SSR case `ssrSafety.test.tsx:339` |
| 13 Group stats UI | `features/groups/GroupStatsView.tsx`, `hooks/useGroupStats.ts`; links in `GroupDetailsPage.tsx:72`, `GroupsView.tsx:71`, `TermAttendeesPage.tsx:188` (`#term-{id}`) |
| 14 Organization traffic UI | `OrganizationStatsView.tsx:92,113,139` (`TrafficSection`), `OrganizationStatsPanel.tsx` |
| 15 nginx/config | `src/frontend/nginx.conf:11` zone `analytics_events`, `nginx/locations.conf:70`, `deploy/host-nginx-gooo.pl.conf:27`; `ANALYTICS_ENABLED` defaults to false in both compose files, `.env.example:110` and `deploy/env.prod.example:54` |
| 16 Docs | see §3 |
| 17 Test review | `test_analytics_end_to_end.py` (3) plus the event-scope rollup test; regressions fixed (E501, `panelPages.ts`, `STATIC_SEGMENTS`) |

## 2. Standards Compliance — compliant

| Standard | Applies? | Reasoning / evidence | Followed? |
|---|---|---|---|
| global/error-handling.md | Yes | Job wrapper: a conflict logs a WARNING, anything else goes to `logger.exception` and is never re-raised (`main.py:201–220`); fail-open writes log one WARNING with the exception type only; 503 via `stats_time_limit` | Yes |
| global/validation.md | Yes | `PageViewRequest` `extra="forbid"` with route regex, length caps and allowlisted `entity_type` → 400; period allowlist → 400 | Yes |
| global/conventions.md | Yes | env var in `.env.example` and both compose files with a false default; docs updated | Yes |
| global/coding-style.md | Yes | ruff 27 (below baseline 28), mypy 15 (baseline) | Yes |
| global/commenting.md | Yes | Docstrings explain non-obvious rules; no TODO/FIXME/print found | Yes |
| global/minimal-implementation.md | Yes | No new dependencies; hand-rolled SVG. `RollupResult.did_work` (`rollup.py:102`) is unused | Mostly (info, accepted) |
| backend/api.md | Yes | Responses built in `reads.py`, not `model_validate(orm)` in the routers | Yes |
| backend/models.md | Yes | The plain-`Base` carve-out for the three analytics tables is documented in models.md and in the `models.py` docstring; no FK on `scope_id`/`party_id`/`entity_id` by design; UUID PK with `gen_random_uuid()` | Yes |
| backend/queries.md | Yes | Constant statement budgets pinned with `count_queries` (4/5/7/6); `SET LOCAL statement_timeout`; Core table refs in ACLs; `SAWarning` as error in group stats | Yes |
| backend/jooq.md | No | Filter-DSL query services not touched | — |
| backend/migrations.md | Yes | `lock_timeout`, named constraints, reverse downgrades, a downgrade/upgrade-head round-trip test per migration (`test_analytics_migration.py`), schema-only revisions, runbook | Yes |
| backend/security.md | Yes | Matrix rows 95–97 with first-match order tests; `require_any`; `set_personalised_cache_headers`; Bearer-only beacon identity (cookie ignored); no IP/UA columns; nginx rate limit plus `access_log off` | Yes |
| backend/plugin-auth.md | No | No plugin changes | — |
| backend/time.md | Yes | `clock.local_now()` only; `app/analytics` in `test_domain_clock_guard.py:29`; new `clock.day_bounds_utc`; no `datetime.now()`/`date.today()` in `app/analytics` | Yes (the doc's module list is out of date — info) |
| frontend/components.md | Yes | `.tsx` files export only components; thin route files over `features/`; `resolve…View()` view states in `analyticsViewState.ts`/`groupStatsViewState.ts` with tests; no `next/navigation`/`next/link` imports in features | Yes |
| frontend/accessibility.md | Yes | Charts use `<figure>`+`<figcaption>`, `aria-hidden` SVG and an `sr-only` table (`charts/*.tsx`); period switch with `aria-pressed` | Yes |
| frontend/css.md | Yes | Tailwind tokens (`text-ink-soft`); `themeTokenUsage.test.tsx` passes | Yes |
| frontend/responsive.md | Yes | Phone-first group stats; KPI grid with 2 and 4 columns | Yes |
| frontend/data-fetching.md | Yes | Hooks in `src/hooks/` with prefix key constants (`ADMIN_ANALYTICS_KEY`, `GROUP_STATS_KEY`), app-shaped returns; dayjs only from `utils/dayjs`; the beacon is a documented exception added to the standard | Yes |
| testing/backend-testing.md | Yes | Integration tests over real Postgres, exact key sets, statement budgets, camelCase `test_<op>_<scenario>_<expected>` names. `test_analytics_rollup.py` has 9 tests (guideline 2–8) | Yes (info) |
| testing/frontend-testing.md | Yes | Every new test imports from `vitest`; no `as <Response>` casts in the fixtures; `ssrSafety` `/admin` case | Yes |
| (project) architecture.md / tech-stack.md | Yes | Updated (see §3) | Yes |

Counts: 22 checked, 19 applicable, 19 followed (2 with info notes).

## 3. Documentation Completeness — complete

- **implementation-plan.md:** intact, every step `[x]`.
- **work-log.md:** start entry; a standards-reading entry and a completion entry for each of the 17 groups (standards, files, tests, notes); a final "Implementation Complete" entry with the full-suite results and deferred items. Files outside the declared lists are flagged where they occur (Groups 9, 12, 14).
- **Spec alignment:** R1–R19 all traced (see §1); the "Changes vs product-design spec" rows checked include C11 `adminHomePath`, M9 `/api/visits`, L1 link placement and H4 host vhost.
- **architecture.md:** `## Analytics` section (line 653) and `### Deploy / rollback for analytics (migrations 0126–0127)` (line 1278), 10 steps:
  - slug-collision query
  - `/privacy` gate
  - deploy with dump
  - host vhost
  - flag-off health check
  - flag on, with presence-only checks
  - backfill
  - smoke test, counts only
  - objection deletion
  - rollback, including that no image-only rollback is possible past 0126

  The Configuration list has an Analytics entry.
- **INDEX.md, tech-stack.md, standards/backend/models.md, standards/frontend/data-fetching.md:** all mention analytics.
- **CHANGELOG.md:** 6 Polish user-facing lines (beacon/flag, admin page, admin home, group stats, Organization traffic, privacy page and slug).
- **Secrets:** the runbook uses presence and count checks only, and `psql -v` for the objection e-mail.

## Issues

| # | Source | Severity | Description | Location | Fixable | Suggestion |
|---|---|---|---|---|---|---|
| 1 | documentation | info | `/privacy` keeps placeholders (accepted); they must be filled in before `ANALYTICS_ENABLED=true` | `src/frontend/src/features/privacy/PrivacyView.tsx` | false | Owner fills them in; runbook step 2 is the gate |
| 2 | documentation | info | Spec R7 says the log line is `analytics: enabled=`; the code and docs use `ANALYTICS_ENABLED=` (accepted) | `src/backend/app/main.py:325` | true | Optionally amend the spec text |
| 3 | standards | info | pl-PL `Intl.NumberFormat` does not group 4-digit numbers (mockup shows „1 042”) (accepted) | `features/analytics/metrics.ts` | true | Accept, or use a custom formatter |
| 4 | standards | info | `RollupResult.did_work` is unused (minimal-implementation, accepted) | `src/backend/app/analytics/application/rollup.py:102` | true | Delete the property |
| 5 | plan_completion | info | Group/Organization sources are capped at 6 after folding, so „inne” can drop out (accepted) | `application/reads.py::_group_sources` | false | — |
| 6 | documentation | info | The clock-guard module list in `standards/backend/time.md:9` and INDEX does not include `app/analytics` (the list already left out email/points) | `.maister/docs/standards/backend/time.md` | true | Refresh the list from `test_domain_clock_guard.py` |
| 7 | standards | info | `tests/test_analytics_rollup.py` has 9 tests (guideline 2–8) | `src/backend/tests/test_analytics_rollup.py` | true | Accept; the file covers the core engine |
| 8 | standards | info | The spec asks for Standards Evolution suggestions (BackgroundTasks fail-open writes, advisory-lock job, retention purge, public POST beacon); none recorded yet | spec Risks; CLAUDE.md | true | Suggest them to the user after verification |

Issue counts: critical 0, warning 0, info 8.
