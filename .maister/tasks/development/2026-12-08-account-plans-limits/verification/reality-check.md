# Reality Check: Account plans (Użytkownik / Organizacja Basic): limits and statistics

## TL;DR
**Status: ⚠️ Issues Found. The code is functionally complete, but nobody has seen it run in the app yet.** All four parts the user asked for are implemented across the stack: the two free plans, the three limits per plan editable at `/admin/plans`, the organization statistics for the owner and for admins, and „Twój plan” in Konto. The server-side checks and the stats SQL hold up under independent re-testing: **293/293 targeted backend tests and 86/86 targeted frontend tests passed** in this check.

No check blocks deployment. The main gap: the feature has never run against a live stack.
- The local dev database is still at revision 0121.
- The backend on :8080 runs old code: `/api/plans/me`, `/api/admin/plans` and `/api/organizations/mine/stats` all answer the generic 404.
- No browser/E2E check was done (no `visual-fidelity.md`).

## Key Decisions
- Ran targeted suites instead of the 38-minute full backend run, as the caller asked. The full-suite result is taken from the work-log (group 10): only the known stale 0053 migration test fails, and frontend failures match the baseline.
- Judged the stats definitions against the Phase 2 decisions, not against an independent business definition (the user approved those decisions).
- Did not start the stack or migrate the dev DB. Changing the user's environment is outside a read-only assessment.

## Open Questions / Risks
- Konto now shows two "found an Organization" invitations. `AccountProfileSection` hard-codes „Do 10 grup”; `AccountPlanSection` uses live limits. If an admin changes the Basic group limit, the two texts disagree.
- `AccountView.tsx` imports the **untracked** `AccountProfileSection.tsx`, which belongs to another work item. Committing this feature alone would break the build unless that file is committed too.
- The item-count tests insert ledger rows by hand. They do not go through take → confirm. The real confirm path does write `inventory_entries.reservation_id` and set FULFILLED (`reservation_transitions.py` ~L180–186), so the join is correct, but no test covers it end to end.

---

## 1. Reality vs Claims

| Claim (work-log / spec) | Reality | Evidence |
|---|---|---|
| `plans` table, seeded USER 3/3/3, ORGANIZATION_BASIC 10/5/10, CHECK ranges, lossy downgrade | ✅ True | `alembic/versions/0122_account_plans.py`; `test_plans_migration.py` passed |
| Plan is derived from owning an Organization and never stored | ✅ True | `plans/service.py::plan_code_for` → `organizations_acl.owns_organization` |
| Limits are read fresh by every capped write | ✅ True | `limits_for` has no cache. Featured, scenes and the group cap call it under the owner lock. The gap test "admin raises limit → next create uses it" passed |
| Group cap is atomic and leaves no partial rows | ✅ True | `circles.py::create_own_circle` and `create_additional_circle` each run lock → `_require_group_slot` → inserts → one commit inside `mapped_transaction_conflicts`. Race and "no orphan party" tests passed |
| No path around the cap | ✅ True | The only Leadership writers are `_lead_new_circle` (capped) and `assign_leadership` (`POST /api/leaderships`, ADMIN-only, matrix L149). `POST /api/groups` is ADMIN-only (row 92 before row 27). The frontend calls only `/groups/mine/new` |
| `/admin/plans` with a 409 on stale `updated_at` and Polish 400s | ✅ True | `plans/service.py::update_plans`; `test_admin_plans_api.py` and `PlansPage.test.tsx` passed |
| `/admin/settings` no longer has the two limit fields | ✅ True | `SettingsPage.test.tsx` "has no plan limit fields" passed |
| `GET /api/plans/me` → „Twój plan” | ✅ True | `pages/application/account_reads.py::my_plan`; `AccountPlanSection.test.tsx` passed |
| Owner stats (attendees, returning, given, swapped; all-time + 30 days) | ✅ True | `groups/application/organizer_stats.py` (one attendee statement), `inventory/application/hand_over_stats.py` (one item statement); `test_organization_stats.py` (6 tests, incl. DST) passed |
| Admin stats for any Organization | ✅ True | `GET /api/admin/organizations/{slug}/stats` (row 91); a panel on the public page for ADMIN viewers |
| Group-limit notice: aria-disabled button + hint | ✅ True | `GroupsView.tsx` L257–262 and the hint markup; `GroupsViewLimit.test.tsx` passed |
| Usage refreshes after add, delete, founding and admin save | ✅ True | `MY_PLAN_KEY` invalidated in `AppDataContext` L428, `GroupsView` L277, `useCreateMyOrganization`, `useAdminPlans` |
| "Works in the running app" | ❌ Not shown | Dev DB at `0121`. The live backend returns the generic 404 for all three new routes. No E2E or visual-fidelity report |

## 2. Critical Gaps
None. No defect blocks the stated purpose.

## 3. Quality Gaps

| # | Severity | Finding | Location |
|---|---|---|---|
| Q1 | warning | **No live-stack verification.** Everything is proven only through the ASGI test client. The migration has never been applied to the dev DB, and the UI has never been rendered against the real API (route wiring, nginx/Next rewrites for `/api/plans/me` and `/api/admin/organizations/...`, the theme panel on the real org page). | dev DB `alembic_version = 0121`; backend on :8080 is stale |
| Q2 | warning | **Commit coupling.** `AccountView.tsx` renders the untracked `AccountProfileSection.tsx` from another work item. A commit of only this feature's files breaks the web build. | `src/frontend/src/features/account/AccountView.tsx`, `AccountProfileSection.tsx` (untracked) |
| Q3 | info | **Two invitations, and the perk text can drift.** „Do 10 grup” is hard-coded in `ORGANIZATION_PERKS` and in the invitation sentence. The plan section shows the live limits. The spec flagged this and left it alone. | `features/account/AccountProfileSection.tsx` L17, L111 |
| Q4 | info | **Item stats are tested only with hand-built ledger rows.** The real confirm path is consistent with the query, but no test runs take → confirm → stats. | `tests/test_organization_stats.py::_hand_over` |
| Q5 | info | **Other „Dodaj grupę” entry points are not pre-gated** (Start, `/add`, GhostBlock). Only the server 409 guards them. This is out of scope by decision, but a user at the limit can still fill a form before being refused. | spec Out of Scope |
| Q6 | info | **The counted-attendance rule is duplicated.** The stats SQL copies it as a column expression next to the per-term Python helper (`repository._counted_attendance`). If one changes, the two drift apart. | `organizer_stats.py::_counted_term_attendance` |
| Q7 | info | Pre-existing, now inside the capped transaction: `get_own_circle` uses `get_group(leaderships[0].to_group_id)`. If that first leadership points at a soft-deleted group, the call 404s. This was not introduced here. | `groups/application/circles.py::get_own_circle` |

## 4. Integration Issues
- **Rollout order matters.** The old web against the new backend fails admin settings saves with a 400 (`extra="forbid"` on the removed keys). The runbook covers this: deploy web right after the backend.
- **No image-only rollback past 0122.** The old code reads the dropped `app_settings` columns. This is documented in the `architecture.md` runbook.
- **Module boundaries hold.** `app.plans` is imported only via the `plans_acl.py` in groups, scenes and pages, plus `main.py`. Boundary, membership-guard and clock-guard tests passed.

## 5. Functional Completeness
**About 95%** against the stated goal:
- Plans and their derivation: 100%.
- Limits (groups, featured, scenes), admin-editable: 100%.
- Statistics (owner + admin, all-time + 30 days): 100% in code. Item counts are not proven through the real confirm flow.
- „Twój plan”: 100%.
- The missing ~5% is the run-it-for-real step: migrating, starting, and clicking through once.

## 6. Pragmatic Action Plan

| # | Task | Success criteria | Priority | Effort |
|---|---|---|---|---|
| A1 | Migrate the dev DB to head and restart the backend (`alembic upgrade head`, restart uvicorn on :8080) | `SELECT code, max_active_groups, max_featured_items, max_user_scenes FROM plans` returns 2 rows; `GET /api/plans/me` returns 401 (no token) instead of 404 | High | 10 min |
| A2 | Manual smoke on :5173: a person sees „Użytkownik” with usage in Konto. Create 3 groups; the 4th is blocked with the hint. Found an Organization; Konto shows „Organizacja Basic” and creation works again. An admin edits `/admin/plans`. The owner page shows the stats panel, and an admin sees it on `/<slug>` | Every step behaves as in the mockups; no console errors | High | 30 min |
| A3 | Commit `AccountProfileSection.tsx` together with this feature, or remove its import from `AccountView` | `npm run build` passes on a clean checkout of the commit | High (before commit) | 5 min |
| A4 | Optional: one backend test that runs a real GIFT take → confirm at a term, then reads the stats | `items_given.all_time == 1` through the real flow | Medium | 30 min |
| A5 | Optional: make the „Do 10 grup” perk use `useMyPlan().data.upgrade.limits.groups`, or drop the duplicate invitation | Konto shows a single invitation with live limits | Low | 20 min |

## 7. Completion Verdict
**⚠️ Gaps.** The implementation does solve the stated problem in code. Every requirement maps to working, tested code, and nothing gets around the server-side limits. The work is not "done" in the user's sense until A1–A3 are done: the migration applied, one real click-through, and a commit that includes the profile section it depends on. Once those pass, this is ✅ Ready.

### Evidence from this check
- Backend (from `src/backend`, `uv run --no-sync python -m pytest`): test_plans_migration, test_admin_plans_api, test_my_plan_api, test_group_cap, test_organization_stats, test_item_featured, test_user_scenes_api, test_authorization_matrix, test_module_boundaries, test_circles_router, test_app_settings_api, test_membership_definition_guard, test_domain_clock_guard → **293 passed, 0 failed** (100 s).
- Frontend (`npx vitest run`): AccountPlanSection, AccountView, AccountPointsView, groupLimit, GroupsViewLimit, MobileDrawer, Sidebar, OrganizationStatsPanel, PlansPage, planUsage, PublicOrganizationPage, SettingsPage → **12 files, 86 passed**.
- Live probe: `GET http://localhost:8080/api/plans/me`, `/api/admin/plans` and `/api/organizations/mine/stats` all return the generic 404. The dev DB `alembic_version` is `0121`.
