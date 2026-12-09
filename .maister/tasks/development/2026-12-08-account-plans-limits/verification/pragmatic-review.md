# Pragmatic Review: Account plans (Użytkownik / Organizacja Basic), limits and Organization stats

## TL;DR
**Status: ✅ Appropriate.** The complexity fits the project's own conventions: a leaf module, one ACL per consumer, cap = lock → limit → count → 409, statement-count pins and optimistic admin saves. Measured against those conventions, the feature adds no new infrastructure, no speculative abstraction and no new pattern. The core code is about 850 backend LOC plus about 740 frontend LOC, and the cost sits mostly in the parts the requirements call for (stats SQL, group cap transaction, admin form).

Findings: **0 critical, 0 high, 2 medium (DX), 6 low/info.** None of them blocks the feature. Each one is a cleanup of 5–30 minutes, or a note for future features.

## Key Decisions
- Judged against the project's conventions (`.maister/docs/INDEX.md`): strict ACL boundaries, the `app/pages` composition, statement-count pins, Polish 400s and `updated_at` 409s. Generic minimalism was not the yardstick. Because of that, the three `plans_acl.py` files, the dataclass → schema mapping and the `PlanLimits` value object count as conventional, not as over-engineering.
- A separate `plans` table (instead of six columns on `app_settings`) is justified. Scenes must not import settings, a future Pro plan costs one row, and plan names are a code constant, so there is no plan CRUD.
- The two stats statements (attendees via `UNION ALL` + `GROUP BY`, hand-overs via `FILTER` counts) are about the minimum for the four all-time/30-day pairs. No caching, materialized views or indexes were added, which is right for demo scale.

## Open Questions / Risks
- **Copy drift risk**: the group-limit sentence is written twice, in `groups/application/circles.py::group_limit_message` and in `features/groups/groupLimit.ts::groupLimitMessage`. The spec asks for this, but a later backend copy change will silently diverge from the frontend.
- **Fixture churn from `api/organizations.ts`**: 17 frontend test files had to gain `getMyOrganizationStats`/`getAdminOrganizationStats` in their `vi.mock` factories. A recurring pattern is worth capturing in the standards (see M2).

---

## 1. Complexity Assessment

| Dimension | Observation | Verdict |
|---|---|---|
| Project scale | Demo stage, no production data, but run with production-grade conventions (runbooks, ACLs, statement pins) | Production-style conventions on demo data |
| New module | `app/plans` (models 65, schemas 48, service 139, router 32, one 15-line ACL) | Proportional |
| New ACLs | `groups/`, `scenes/`, `pages/infrastructure/plans_acl.py` (9 / 16 / 19 LOC) | Required by the boundary rule; thin |
| Stats | `organizer_stats.py` 145 + `hand_over_stats.py` 73 + two `events_acl` selects | Two statements, constant in rows; fine |
| Group cap | `circles.py` split into `_add_circle`, `_require_group_slot`, `_lead_new_circle` | Removes duplicated Leadership code and adds the cap; net simplification |
| Frontend | 11 new files, about 740 LOC, the largest being `PlansPage.tsx` (240) | Matches the `SettingsPage` precedent |
| Migration | One revision with schema + seed and a plain lossy downgrade | Justified (0113 precedent, demo data) |

**Overall complexity: Medium, appropriate for the requirement** (three caps, two plans, admin tuning, eight stat numbers with two audiences).

## 2. Key Issues Found

### Medium

**M1. DX: the default group limit of 3 forces `set_plan_limits` into unrelated tests** (`src/backend/tests/conftest.py::set_plan_limits`; `test_needed_items_batch.py`, `test_party_groups.py`, `test_groups_moderation.py`, `test_group_description.py`, `test_conversation_inbox.py`, `test_membership_characterisation.py`)
- Problem: any test that creates more than 3 groups for one user now needs the helper. The work log shows this surfaced as regressions in two separate waves (group 4 and group 10).
- Impact: every future group test author pays this cost. The failure is a 409 and does not obviously point at the plan limit.
- Suggestion, no code change needed now: either document `set_plan_limits` in `standards/testing/backend-testing.md` next to `leaf_category_ids`, or give the `client` fixture a session-wide raised USER limit and let only the cap tests use the seeded default. The second option moves churn into one place, but it would also hide real defaults from tests. The documentation route is the pragmatic one.
- Fixable: yes. Effort: 10 minutes for the doc line.

**M2. DX: stats API functions added to the widely mocked `api/organizations.ts`** (`src/frontend/src/api/organizations.ts`; 17 test files under `src/frontend/src/test/` now list `getMyOrganizationStats`)
- Problem: the frontend test standard requires `vi.mock` factory functions. Every new export of a widely mocked module therefore has to be added to every factory of that module that a render path touches. This feature already paid that cost: 17 files, plus `api/plans` mocks in `AppPage`/`AccountPointsView`/`PublicOrganizationPage` tests.
- Impact: this cost is spent once and is already paid. The pattern will repeat with every addition to `api/organizations.ts`.
- Suggestion: leave this feature as it is. For future features, consider a standard such as: "new reads used by only one or two views go into their own `api/<feature>.ts`, so the factories of busy modules do not grow" (for example, `api/organizationStats.ts` would have touched about 3 test files instead of 17). Suggest it to the user via `/maister:standards-update` if they agree.
- Fixable: optional. Effort: 20 minutes to move the functions now, or none.

### Low / Info

**L1. Dead re-exports in `pages/infrastructure/plans_acl.py`** (`src/backend/app/pages/infrastructure/plans_acl.py`)
- `limits_for` and `PlanLimits` are exported, but `app/pages` uses only `plan_code_for`, `load_plans`, `Plan`, `PlanCode` and `PLAN_NAMES`. The docstring also mentions "the limits read".
- Before: `__all__ = ["PLAN_NAMES", "Plan", "PlanCode", "PlanLimits", "limits_for", "load_plans", "plan_code_for"]`
- After: `__all__ = ["PLAN_NAMES", "Plan", "PlanCode", "load_plans", "plan_code_for"]`, with the docstring trimmed to match.
- Fixable: yes. Effort: 2 minutes.

**L2. `PlanLimits.code` is never read** (`src/backend/app/plans/service.py::PlanLimits`)
- Consumers read only `.groups`, `.featured`, `.scenes` and `.name`. Nothing in `app/` reads `limits.code`.
- Suggestion: drop the field, or keep it as an obviously cheap part of the value object. Keeping it is defensible, because it costs nothing at runtime. Info only.

**L3. Unrelated reformatting in touched files** (`src/backend/app/groups/application/circles.py`: `assign_leadership`, `list_active_leaderships_for_party` and `_require_active_organizer` were rewrapped; `src/backend/app/groups/infrastructure/inventory_bridge.py::find_personal_inventory`)
- These hunks come from the formatter, not from the feature. They add review noise to an already large diff.
- Suggestion: accept them (ruff format output), or revert those hunks before commit. Info only.

**L4. The genitive "1 vs many" rule is spelled out three times** (`circles.py::group_limit_message`, `features/groups/groupLimit.ts`, `features/account/planUsage.ts::genitive`)
- `planUsage.ts` has a `genitive()` helper, but `groupLimit.ts` inlines `max === 1 ? "grupy" : "grup"`.
- Suggestion: have `groupLimit.ts` import a shared `genitive()` (moved to `utils/`), or leave it: it is a 1-line rule. Info only.

**L5. `GroupLimitTail` mixes a sentinel and literal copy** (`src/frontend/src/features/groups/groupLimit.ts`)
- `type GroupLimitTail = "upgrade" | "Usuń grupę, aby dodać nową." | null` uses one union for both a control flag and display text.
- Simpler: `tail: "upgrade" | "delete" | null`, with the sentence held in `GroupLimitHint`, or a `plan === "USER"` check in the component and no tail type at all.
- Fixable: yes. Effort: 5 minutes. Purely readability.

**L6. `EMPTY_ORGANIZER_STATS` is routed through two facades for one edge case** (`groups/application/organizer_stats.py` → `groups/service.py` → `pages/infrastructure/groups_acl.py` → `pages/application/account_reads.py::_owner_stats`)
- It is used only when an admin opens an Organization that has no active owner. Building the all-zero response in `account_reads.py` (`StatPairResponse(all_time=0, last_30_days=0)`) would save three exports.
- Info only. The current form is consistent and harmless.

## 3. Developer Experience
- **Good**:
  - The cap pattern is identical across featured, scenes and groups (lock → plan limit → count → 409), so the three caps read the same.
  - The lock order is documented in docstrings.
  - Statement counts are pinned.
  - The admin page reuses the `SettingsPage` model.
  - The `create_own_circle` idempotent branch documents its commit-not-rollback choice inline (H1).
- **Friction**: the test-fixture churn (M1, M2). Also, the cap value that tests rely on (3) now lives in a migration seed rather than in a visible test constant. A failing test therefore shows a Polish 409 and not "limit reached".
- **Feedback loop**: unchanged. No new services, containers or env vars.

## 4. Requirements Alignment
- All of spec items 1–12 map to code. No features beyond the spec were found:
  - no plan CRUD, no billing stubs, no Pro placeholder rows;
  - the upgrade offer is hard-wired to ORGANIZATION_BASIC (`_UPGRADE_PLAN`), which is exactly today's need.
- "Future-proofing" is limited to what the spec states (one more row plus one resolution rule for Pro). `PLAN_ORDER` plus a code-constant name map is the smallest form of that.
- Stats are not inflated: four pairs and a `has_past_meetings` flag, with no time-series, charts or export.
- Admin stats reuse the public page (no admin list, nav entry or page), which is the smallest admin surface.

## 5. Context Consistency
- No contradictory patterns:
  - the settings ACLs were removed cleanly (`groups/infrastructure/settings_acl.py` deleted, scenes `read_max_user_scenes` dropped);
  - `settingsForm.ts` was deleted, not left orphaned;
  - the old Leadership duplication in `circles.py` was consolidated into `_lead_new_circle`.
- The counted-attendance rule now exists twice: `repository._counted_attendance` (per-term Python) and `organizer_stats._counted_term_attendance` (SQL column form). The work log already flags this, and the docstring cross-references it. The duplication is acceptable because the two forms serve different query shapes, but a change to the rule must touch both. Info.
- Unused code: only L1 (re-exports) and L2 (`PlanLimits.code`). No unused private functions, and all new hooks have callers. `refetch` on the new hooks is unused, but the data-fetching standard's app-shaped return requires it.

## 6. Recommended Simplifications (top 3)
1. **Trim `pages/infrastructure/plans_acl.py`** (L1). Remove `limits_for`/`PlanLimits` from imports and `__all__`. Impact: 2 dead exports and a misleading docstring line. Effort: 2 minutes.
2. **Document `set_plan_limits`** in `standards/testing/backend-testing.md` (M1). Impact: prevents the recurring "unexpected 409 in group tests" regressions. Effort: 10 minutes. Suggest it to the user first, per CLAUDE.md "Standards Evolution".
3. **Simplify `GroupLimitTail`** (L5). Before: `"upgrade" | "Usuń grupę, aby dodać nową." | null`. After: `"upgrade" | "delete" | null`, with the copy in the component. Effort: 5 minutes.

Optional: M2 as a future-facing standard, not a change to this feature.

## 7. Summary Statistics

| Metric | Current | After simplifications |
|---|---|---|
| Backend feature LOC (non-test) | ~850 | ~845 |
| Frontend feature LOC (non-test) | ~740 | ~738 |
| Dead exports | 2 (+1 unused dataclass field) | 0–1 |
| New infrastructure / deps | 0 | 0 |
| New ACL files | 4 (3 consumer + 1 plans→organizations) | 4 (required by convention) |
| Statements per read | plan 6/7, owner stats 5, admin stats 4 | unchanged |

## 8. Conclusion
The implementation is pragmatic for this codebase: it reuses every existing pattern the spec named, adds no infrastructure, and the group-cap refactor removes duplication while closing a real double-create race. Only cosmetic cleanups remain (L1, L5), plus one or two standards suggestions for the user (M1, M2). Estimated total effort is under 30 minutes, and none of it is required to ship.
