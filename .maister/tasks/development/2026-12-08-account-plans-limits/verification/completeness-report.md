# Implementation Completeness Report: Account plans, per-plan limits and Organization statistics

## TL;DR
- Status: **passed_with_issues**. All 76 of 76 plan steps are checked, and spot checks found code behind every task group (migration 0122, `app/plans`, limit switch, group cap, stats reads, four frontend surfaces, docs).
- Standards: mostly compliant. No critical gaps; 2 warnings (verification bookkeeping) and several info items (diff noise, a duplicated constant, the race test running at service level).
- Docs: `architecture.md` has the "Account plans and Organization statistics" section and the 0122 runbook; `INDEX.md` matches (rows 89–92, `app_settings` without limits).
- Issue counts: critical 0, warning 2, info 7.

## Key Decisions
- Counted every `[x]` step in `implementation/implementation-plan.md`: 76 sub-steps (7+9+8+8+9+8+7+6+8+6) plus 10 group headers, all checked.
- Spot checks cover each group's core file, not every test; ruff was re-run on the feature files (clean). The full suites were not re-run here; that belongs to the test-suite runner.
- Departures that the spec records (inline 409 alert instead of toast, `parsePlanLimit` vs `validation.md`, seed in the schema revision) were counted as compliant.

## Open Questions / Risks
- eslint shows 40 against a baseline of 39, and the work log does not name the extra finding.
- In group 9, the `GroupFormDescription` scene-picker failure was flagged "investigate in group 10". The group 10 entry does not close it explicitly.

---

## 1. Plan Completion

| Metric | Value |
|---|---|
| Total steps | 76 |
| Completed steps | 76 |
| Completion | 100% |
| Status | Complete |

### Code evidence (spot checks)
| Group | Evidence |
|---|---|
| 1 DB | `src/backend/alembic/versions/0122_account_plans.py`: `lock_timeout`, `plans` with `pk_plans`/`uq_plans_code`/3 `ck_plans_*_range`, seed with `_NOW_UTC`, drops both `app_settings` CHECKs and columns. Its downgrade runs in reverse order (re-add 3 → drop default → CHECK, re-add 20 → CHECK, drop `plans`). `app/plans/models.py`: `PlanCode` StrEnum, module `_enum_column`, business-key `__eq__`/`__hash__`, `PLAN_NAMES`/`PLAN_ORDER`. `tests/test_plans_migration.py` has 4 tests. |
| 2 Plans + admin API | `app/plans/service.py` (`plan_code_for`, `limits_for`, `load_plans`, `plans_response`, `update_plans` with `FOR UPDATE` by code inside `mapped_transaction_conflicts`, `PlansChangedException`), `schemas.py` (`extra="forbid"`, `StrictInt`), `router.py` (`require_any("ADMIN")`), `main.py:59,399`. In `core/authorization_matrix.py`, rows 89–91 sit before the catch-all, row 92 `POST ^/api/groups$` comes right after the restore row (ahead of row 27), and row 83's comment is trimmed. `tests/test_admin_plans_api.py` has 8 tests. |
| 3 Limit source | `groups/infrastructure/settings_acl.py` was deleted and `groups/infrastructure/plans_acl.py` added. `term_item_listings.py::set_item_featured` reads `plans_acl.limits_for(...).featured` only on the feature-new branch, and its docstring lock order is updated. `scenes/infrastructure/plans_acl.py::max_user_scenes`, `scenes/service.py::count_own_scenes`, `list_my_scenes`/`create_my_scene` use the plan. `settings/models.py`, `schemas.py` and `service.py` are trimmed. In `test_module_boundaries.py`, `_SETTINGS_IMPORTERS = {"main.py"}`, and the test is renamed `test_settingsModule_importingModule_exactlyMain`. |
| 4 Group cap | `groups/application/circles.py` has `_add_circle`, `group_limit_message` (`grupy` when `m == 1`), `_require_group_slot` (limit-0 text), and `create_own_circle` with text checks before the lock: lock → re-check → `db.commit()` on the existing branch (H1) → slot → add → leadership → one commit. `create_additional_circle` follows the same shape. `repository.count_active_led_groups` is built over `group_ids_for(..., organizer_only=True)`. In `router/circles.py`, `POST /api/groups` uses `ModerationPrincipal` = `require_any("ADMIN")`. `tests/test_group_cap.py` has 8 tests. |
| 5 Stats reads | `groups/application/organizer_stats.py` builds the `UNION ALL` attendee aggregate with `join_from`, the counted-attendance column rule, `party_id != owner` and scalar `has_past_meetings`, with `clock.local_now()`. `inventory/application/hand_over_stats.py` runs one FILTER/EXISTS statement. `events_acl.past_authored_event_attendances_select` and `inventory_bridge.count_fulfilled_hand_overs` are added. `pages/application/account_reads.py` and `pages/router/account.py` serve 3 routes with `set_personalised_cache_headers`. `pages/schemas.py` has the 5 schemas. The pages ACLs `plans_acl`, `groups_acl`, `scenes_acl` and `users_acl.get_caller_party_id` are added; `organizations_acl` already exported the 3 functions it needs. `test_my_plan_api.py` has 3 tests and `test_organization_stats.py` has 6. |
| 6 FE admin | `api/plans.ts`, `hooks/myPlanKey.ts` (leaf), `hooks/useAdminPlans.ts` (awaits invalidation of `admin-plans` + `my-plan`, verbatim problem text), `features/admin/plansForm.ts` (documented L2 departure), `PlansPage.tsx` (`type="text" inputMode="numeric" pattern="[0-9]*"`, `aria-invalid`/`aria-describedby`, `role="alert"`, `aria-disabled` + „Popraw błędy, aby zapisać.”, H1 and footer verbatim), route `app/admin/(shell)/plans/`, Sidebar/MobileDrawer entries. `settingsForm.ts` is deleted. |
| 7 FE Twój plan | `hooks/useMyPlan.ts` (`[MY_PLAN_KEY, token]`, `enabled: token !== null`), `features/account/planUsage.ts` (no `pluralPl`), `AccountPlanSection.tsx` (`aria-labelledby`, „Darmowy”, text badge „limit”, `aria-hidden` bar, `/organization`). `useCreateMyOrganization.ts` invalidates `MY_PLAN_KEY`. |
| 8 FE group limit | `features/groups/groupLimit.ts`. `GroupsView.tsx` has `group-limit-hint`, `aria-disabled="true"` and `MY_PLAN_KEY` invalidation after delete (L277). `AppDataContext.tsx:428` invalidates after add. |
| 9 FE stats | `api/organizations.ts` additions and `hooks/useOrganizationStats.ts` (token in key). `OrganizationStatsPanel.tsx` has a real `<table>`, both lock lines, the empty state → `viewPath("add/term")` and the error line. `OrganizationPageView` takes `beforePage`; the owner page and the public page (ADMIN, `owner === null`) wire the panel in. |
| 10 Review + docs | 3 gap tests (DST window, admin raises limit, admin save invalidates my-plan). Regressions fixed in `test_needed_items_batch`, `test_party_groups` and `routeManifest`. The architecture section, runbook and INDEX are present (see §3). |

### Minor plan-vs-code notes
- The step 1.6 file list names `tests/test_scene_migrations.py`, but the file is unchanged. Grep shows no reference to the dropped columns there, so no change was needed.
- Step 4.1 #7 called for a race of two `/mine/new` HTTP creates. The test (`test_group_cap.py::test_createGroup_concurrentAtLastSlot_oneSucceedsOne409`) instead races `service.create_additional_circle` on two `AsyncSession(engine)` sessions. It covers the same transaction and lock, but not the router.

## 2. Standards Compliance

| Standard | Applies? | Reasoning / Result |
|---|---|---|
| global/error-handling.md | Yes | Typed `BusinessConflictException` 409s; `mapped_transaction_conflicts` around the plans PUT and both group creates; Polish copy. Followed. |
| global/validation.md | Yes | Server: `StrictInt`, `extra="forbid"`, range 400s. Client: numeric text inputs, inline `role="alert"`, `aria-invalid`/`aria-describedby`, submit `aria-disabled`. Parser shape is a documented departure (L2, comment in `plansForm.ts`). Followed. |
| global/conventions.md | Yes | Docs updated. Some unrelated reformatting crept into the diff (info). |
| global/coding-style.md | Yes | ruff clean on the feature files (re-run). One docstring line in `scenes/service.py:11` goes over the wrap width (cosmetic). |
| global/commenting.md | Yes | Comments explain locks and decisions, not change logs. Followed. |
| global/minimal-implementation.md | Yes | No Pro row, no stored plan, no admin org list, no indexes. Followed. |
| backend/api.md | Yes | Responses built in the service layer (`plans_response`, `account_reads`), never `model_validate` in the router. Followed. |
| backend/models.md | Yes | `BaseEntity`, string-backed enum, business key, cross-context access via `*_acl.py` (`plans/infrastructure/organizations_acl.py`; groups/scenes/pages `plans_acl.py`). Followed. |
| backend/queries.md | Yes | Party lock via `lock_owner_party` (`FOR NO KEY UPDATE`); `join_from` in both stats selects; membership via `group_ids_for` only; statement counts pinned. Followed. The counted-attendance rule now has a second (column) form beside `repository._counted_attendance` (info). |
| backend/jooq.md (Core DSL) | No | The filter-DSL query services are untouched. |
| backend/migrations.md | Yes | `lock_timeout` on both sides, explicit `pk_`/`uq_`/`ck_` names, reverse-order downgrade, round-trip test restoring head in `finally`, same-revision seed justified (0113 precedent), runbook in `architecture.md`. Followed. |
| backend/security.md | Yes | `require_any` on every route; rows 89–92 placed and tested (row 92 before row 27); `private, no-store` via `set_personalised_cache_headers` after the service call. Followed. |
| backend/plugin-auth.md | No | No plugin surface. |
| backend/time.md | Yes | `clock.local_now()` in `groups/application/organizer_stats.py` (guarded path), UTC via `clock.local_to_utc`; the clock guard test was run in group 5. Followed. |
| frontend/css.md | Yes | Tailwind tokens and the existing card classes. Followed. |
| frontend/components.md | Yes | Thin route file, feature code in `features/`, pure `*.ts` helpers, `.tsx` modules export only components, routing facade `Link`/`viewPath`. Followed. `SECTION_LABEL` is copied into 4 files (info). |
| frontend/accessibility.md | Yes | `aria-disabled` + `aria-describedby` + guarded click (`DisabledNewScene` pattern), real `<table>` with `th scope=row`, text badges, `aria-labelledby` section. Followed. |
| frontend/responsive.md | Yes (light) | Reuses existing responsive card layouts; nothing new to check. |
| frontend/data-fetching.md | Yes | Hooks wrap `api/*`, prefix array keys, token in key, leaf `myPlanKey.ts`, awaited invalidation, `extractProblemMessage` verbatim, stable empty fallback. Followed. |
| testing/backend-testing.md | Yes | Real PostgreSQL, `count_queries`, exact key sets, migration tests restore head, camelCase `test_<op>_<scenario>_<expected>` names, `set_plan_limits` in conftest. Followed. |
| testing/frontend-testing.md | Yes | Explicit `vitest` imports in all 6 new test files, factory mocks of `../api/plans`/`../api/organizations`, `createQueryWrapper()`, typed fixtures (no `as …Response` casts found). Followed. |

Applicable: 19 of 21 checked; followed: 19, with info-level notes only.

## 3. Documentation Completeness

| Artifact | Result |
|---|---|
| implementation-plan.md | Intact; 76/76 checked. |
| work-log.md | 12 dated entries covering all 10 groups (wave order), with standards, tests and files per group and a final "Implementation Complete" entry with suite numbers against the baselines. The "Standards Reading Log → Loaded Per Group" section is still the placeholder; the standards appear in each group entry instead (info). |
| spec alignment | Requirements 1–12 all trace to code (see §1). Success criteria are backed by tests: exact 409 text, H1 full body, statement pins 6/7, 5 and 4, round-trip migration. |
| architecture.md | New section "Account plans and Organization statistics" (L618+): table, resolution rule, consumers, boundaries, admin API, group cap with lock order, row 92, the three reads with statement counts, stats definitions and the accepted risk. The `app/settings`, featured and scenes paragraphs are updated for 0122. The runbook "Deploy / rollback for account plans (migration 0122)" (L1200+) covers: `pg_dump` first; backend then web; no image-only rollback; downgrade 0121 from the new image (unguarded, lossy); the restore alternative; the verify query; and presence-only config checks. |
| INDEX.md | The Architecture summary carries the plans/stats sentence, rows 89–92 (row 92 ahead of row 27) and the 0122 runbook. The App settings text now reads "holding since 0122 no limits". The scenes text reads "counted against the caller's plan `max_user_scenes`". No stale `settings_acl`/`/admin/settings` limit references. |
| visual-coverage.md | 4/4 screens covered, deviations recorded. |

---

## Issues

| # | Source | Severity | Description | Location | Fixable | Suggestion |
|---|---|---|---|---|---|---|
| 1 | documentation | warning | eslint total 40 vs baseline 39. The work log claims "none in feature files/lines" but does not name the extra finding. | `implementation/work-log.md:100` | true | Run `npx eslint .`, diff against the baseline list and record the extra finding's file and origin, or fix it if it is from this task. |
| 2 | documentation | warning | Group 9 flagged a `GroupFormDescription` scene-picker failure "investigate in group 10". The group 10 and final entries do not explicitly close it; they say only "8 pre-existing from commit 6022a66 / SearchView". | `implementation/work-log.md:69,100` | true | Add a line to the work log naming whether `GroupFormDescription` is among the pre-existing failures, with evidence (e.g. a failure on a clean checkout). |
| 3 | plan_completion | info | The race test exercises `service.create_additional_circle` on two engine sessions, not two HTTP `/mine/new` calls as step 4.1 #7 says. | `src/backend/tests/test_group_cap.py:~180-205` | true | Acceptable as is; optionally note the deviation in the work log. |
| 4 | standards | info | Unrelated ruff-format churn in the diff makes review noisier: `circles.py` (`assign_leadership`, `list_active_leaderships_for_party` and `_require_active_organizer` signatures), the `router/circles.py` exchange-summary decorator and `inventory_bridge.find_personal_inventory`. | `src/backend/app/groups/application/circles.py`, `router/circles.py`, `infrastructure/inventory_bridge.py` | true | Leave as is, or revert the format-only hunks before committing. |
| 5 | standards | info | `SECTION_LABEL` (same class string) is now copied into 4 files. | `features/account/AccountView.tsx:26`, `AccountProfileSection.tsx:10`, `AccountPlanSection.tsx:5`, `features/organization-public/OrganizationStatsPanel.tsx:6` | true | Move it to a shared `*.ts` constant module; candidate for a components-standard note. |
| 6 | standards | info | The counted-attendance rule now exists twice: the column form in `organizer_stats._counted_term_attendance` and `repository._counted_attendance`. The spec says "same rule", but nothing pins that the two stay in sync. | `src/backend/app/groups/application/organizer_stats.py` | false | Consider one shared column-level helper in `repository`, or a parity test. |
| 7 | documentation | info | A behaviour change on a repeat `POST /api/groups/mine`: text moderation now runs before the existing-group return, so a failing name gives 400 instead of the existing group. It matches the spec ("text checks before any lock") and is in the work log, but is not mentioned in `architecture.md`. | `src/backend/app/groups/application/circles.py` `create_own_circle` | true | Add one clause to the group-cap bullet in `architecture.md` if it is worth recording. |
| 8 | documentation | info | The work-log "Standards Reading Log" section still holds only its placeholder. | `implementation/work-log.md:9-12` | true | Fill it in or drop it; the standards are listed per group entry. |
| 9 | standards | info | One docstring line goes over the wrap width after the edit ("only reads the caller's plan limit. An own-scene delete…"). | `src/backend/app/scenes/service.py:11` | true | Re-wrap the paragraph. |

```yaml
status: passed_with_issues
plan_completion: {status: complete, total_steps: 76, completed_steps: 76, completion_percentage: 100}
standards_compliance: {status: mostly_compliant, standards_checked: 21, standards_applicable: 19, standards_followed: 19}
documentation: {status: complete}
issue_counts: {critical: 0, warning: 2, info: 7}
```
