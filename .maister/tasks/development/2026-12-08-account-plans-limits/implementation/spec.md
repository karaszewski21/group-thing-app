# Specification: Account plans (Użytkownik / Organizacja Basic): per-plan limits and Organization statistics

## TL;DR
We add a seeded `plans` table with two free plans, USER and ORGANIZATION_BASIC. A new leaf module `app/plans` holds it, and admins edit the limits at `/admin/plans`. A person's plan is derived from owning an active Organization and is never stored.
The plan's limits replace the global `app_settings.max_featured_items` and `max_user_scenes` (migration 0122 drops them), and they also drive a new active-group cap. The cap runs in one locked transaction on `/api/groups/mine/new` and the creating branch of `/api/groups/mine`. The leaderless `POST /api/groups` becomes ADMIN-only.
The read-only `app/pages` module serves the new reads: `GET /api/plans/me` (the „Twój plan” section and the group-limit hint), `GET /api/organizations/mine/stats` (owner panel) and `GET /api/admin/organizations/{slug}/stats` (admin panel on the public Organization page). The stats are attendees, returning attendees, items given and items swapped, each all-time and for the last 30 days.

## Key Decisions
- **Plan derived, never stored**: ORGANIZATION_BASIC is decided by `organizations.service.get_own_organization(...) is not None`, otherwise USER. Founding an Organization switches the plan at once. Pro will be one more seeded row plus one more resolution rule.
- **Limits live in `plans`, one row per plan** (`max_active_groups`, `max_featured_items`, `max_user_scenes`) under CHECK ranges. Plan names are a code constant, because the resolution rule is code anyway.
- **`app/plans` is a leaf module.** It imports only `app.core`, `app.db` and itself, plus `app.organizations` from `infrastructure/organizations_acl.py`. Its consumers (`groups`, `scenes`, `pages`) reach it through their own `plans_acl.py`. It never reads groups or scenes, so there is no package cycle (the same rule as scenes vs settings and points vs inventory).
- **`app/pages` composes the account and stats reads.** It is already read-only, imported only by `main.py`, and reaches groups, scenes and organizations through ACLs. The plan usage and the stats need groups, scenes and plans together, and composing them in `app/plans` would create a groups↔plans cycle.
- **The stats SQL lives in `groups`** (`groups/application/organizer_stats.py`, exported by the `groups/service.py` facade). Groups owns terms, attendances and the membership rule. Events are reached via `groups/infrastructure/events_acl.py` and the hand-over counts via `inventory_bridge`, which wraps a new inventory read.
- **Admin stats surface = the public Organization page (`/<slug>`).** An ADMIN viewer who is not the owner gets the same stats panel there, fed by `GET /api/admin/organizations/{slug}/stats`.
  - Chosen as the smallest surface: there is no admin Organizations list today (checked `features/admin/*`, `app/admin/(shell)/*` and the backend `/api/admin/*` routers).
  - It costs no list endpoint, no admin page and no nav entry.
  - The slug is used because the public page knows only the slug.
- **Group cap = one transaction under the person-party lock.** `create_own_circle` and `create_additional_circle` flush everything (ORGANIZATION party, group, ORGANIZATOR role, leadership) and commit once inside `mapped_transaction_conflicts`.
  - The idempotent branch of `/mine` is re-checked under the lock, so it never hits the cap and two concurrent calls no longer create two groups.
  - That branch ends its transaction with `db.commit()`, not a rollback. Nothing was written, the commit releases the lock, and `expire_on_commit=False` keeps the returned group loaded. A rollback would expire it, and the router's `_group_response` would then fail with `MissingGreenlet` (audit H1).
  - Text moderation and the location check run before the lock.
- **`POST /api/groups` (leaderless create) becomes ADMIN-only** (user decision). It gets new matrix row 92, ahead of row 27, and the route dependency `require_any("ADMIN")`. Like admin `restore_group` and `assign_leadership`, it stays uncapped: these are true admin overrides and may exceed the limit.
- **Featured and scene messages stay as they are.** Only their limit source changes. Only the new group message names the plan, as in the mockup.
- **`GET /api/scenes` keeps `max_scenes`**, now valued from the caller's plan. The scene library keeps reading it from the same response as the list: one read, no fixture churn in the ~10 frontend fixtures carrying `max_scenes`, and the same number `/api/plans/me` reports.
- **The group 409 keeps the existing inline `role="alert"` in `GroupCreateView`** instead of the mockup's toast. That view is where the request runs, and the draft stays visible. The text is the same verbatim server message.
- **Stats definitions are as decided in Phase 2.** The owner (organizer/author) is excluded by `party_id <> owner`. Leadership is 1:N, so the owner is the only organizer of their own groups. Children (`child_count`) are never counted. RSVPs need an account (`public_view` RSVP), so every attendee is a person.
- **Migration 0122 has a plain, lossy downgrade.** It is demo code with no grandfathering.

## Open Questions / Risks
- **Onboarding regression risk**: group creation is refactored on the path every new organizer takes. ~55 backend test files call `/api/groups/mine*`. Any single-session test where one user creates more than 3 groups must raise the limit with the new `set_plan_limits` conftest helper. Race tests use the seeded default instead.
- **Default scene limit drops from 20 to 3 for plain users**: tests and demo accounts with more than 3 own scenes keep them (no grandfathering code is needed, because the cap only refuses new creates). They will see „Masz już N scen — to limit.”
- **Duplicate "found an Organization" invitations**: the uncommitted `AccountProfileSection` already shows an invitation card with the perk „Do 10 grup”, hard-coded. „Twój plan” adds the mockup's „Załóż organizację” CTA with live limits. If an admin changes the Basic group limit, the static perk can drift. It is left untouched here (working-tree file); flagged for the user.
- **Admin stats discoverability**: the admin must open the Organization's page (`/<slug>`). If a list is wanted later, `/admin/organizations` can reuse the same panel and route.
- **Old web against new backend**: the old `SettingsPage` sends the two removed keys, and `extra="forbid"` answers 400, so admin settings saves fail until web is deployed. The runbook deploys web right after the backend.
- **Stats follow current leadership**: a transferred group's history moves to its new leader, and deleted groups drop out. This is accepted, per decision "counted-meetings: A".
- **Accepted risk (user decision): a deleted past event drops out of the stats.** `reservations.event_id` is `ON DELETE SET NULL`, so the event's hand-overs leave the item counts. Its attendances leave the attendee counts with the event. Same treatment as deleted groups.
- **Leaderless create closed to non-admins**: `POST /api/groups` answers 403 for EDIT/`mcp:edit` callers after this change. The frontend never calls it (`api/groups.ts::createCircle` has no callers). Backend tests that call it as a non-admin must switch to admin headers (see Testing).

## Audit resolutions
Resolutions of `verification/spec-audit.md`, plus the user decisions.

| ID | Finding | Change in this spec |
|----|---------|---------------------|
| H1 | The idempotent `/mine` branch rolled back and then returned an expired ORM object (`MissingGreenlet`) | That branch now ends with `db.commit()` (nothing written, lock released, `expire_on_commit=False` keeps state). Test: a repeat `/mine` at the cap asserts the body (`id`, `name`, `organizer_slug`). See Key Decisions, Group cap, `test_group_cap.py` |
| M1 | Statement counts were miscounted (`get_profile_by_principal` is 2 statements; `get_own_organization` is 1 or 2) | Pages reads use `find_party_id_by_principal` (1 statement) through `pages/infrastructure/users_acl.py`. Pins: `/api/plans/me` USER 6 / owner 7, owner stats 5, admin stats 4, `limits_for` USER 2 / owner 3. Each test's main assertion is "equal for 1 vs N rows" |
| M2 | Race tests could not change limits through the savepoint-bound helper | Race tests run at the seeded USER default of 3 on engine sessions, with committed-row cleanup in `finally`. The scene race reads `plans`. `set_plan_limits` is single-session only |
| M3 | Frontend tests rendering the changed views were missing from the update list | Added `AppPage.test.tsx` and `AccountPointsView.test.tsx` (`api/plans` mocks). `api/organizations` factories in organization-page tests gain the two stats functions; `PublicOrganizationPage.test.tsx` also mocks `api/plans` |
| L1 | The featured path read the plan too early | The plan is read only on the feature-new branch, where the settings limit is read today |
| L2 | `parsePlanLimit` departs from `validation.md` | The departure is kept and documented, with the `settingsForm.ts`/`pointsConfigForm.ts` precedent |
| L3 | The `Plan` model was missing standard items | Module `_enum_column` copy and business-key `__eq__`/`__hash__` on `code` |
| L4 | Hint position and nav icon were unspecified | Hint under the title row (with groups) or under the empty-state button. Nav icon is lucide `ClipboardList as PlansIcon` |
| L5 | `pluralPl` with nominative triples gives wrong forms | Genitive copy uses the backend's `m == 1` rule; `pluralPl` is not used for these phrases |
| L6 | Settings boundary test name and docstring | Test renamed to `test_settingsModule_importingModule_exactlyMain`; module docstring updated |
| L7 | The same-revision seed needed a stated reason | Justified with the 0113 precedent (`scalar_one()` reads, capped writes need both rows) |
| Q: badge | Was the owner-panel badge hard-coded? | Read from `useMyPlan().data.name`; omitted while loading or on error |
| User (a) | Leaderless create | `POST /api/groups` becomes ADMIN-only: matrix row 92 before row 27, router `require_any("ADMIN")`, test callers switched to admin headers, new 403 test, matrix order test |
| User (b) | Deleted past events | Accepted risk: their hand-overs (`event_id` SET NULL) and attendances drop out of the stats |

## Goal
Give every account a visible, admin-tunable free plan whose limits (active groups, featured items, own scenes) depend on whether the person owns an Organization. Give Organization owners, and admins, private statistics about the Organization's past meetings and hand-overs.

## User Stories
- As a **person (Użytkownik)**, I want to see my plan, my limits and how much of each I use, so that I know why I cannot add another group and that founding an Organization raises the limits.
- As an **Organization owner (Organizacja Basic)**, I want higher limits (10 groups, 5 featured items, 10 scenes) as soon as I found my Organization.
- As an **Organization owner**, I want private statistics (attendees, returning attendees, items given and swapped; all-time and last 30 days) on my Organization page, so that I can see my impact.
- As an **admin**, I want to edit each plan's limits without a deploy and see any Organization's statistics.
- As an **organizer at the group limit**, I want the „+ Dodaj grupę” action blocked with an explanation before I fill in the form, and a clear message if I hit the limit anyway.

## Core Requirements
1. **Plans table**: migration 0122 seeds `USER` (3/3/3) and `ORGANIZATION_BASIC` (10/5/10). CHECK ranges: groups 0–100, featured 0–20, scenes 0–100. `updated_at` is the optimistic token.
2. **Plan resolution**: a person party resolves to ORGANIZATION_BASIC iff it owns an active Organization, otherwise USER. The change takes effect on the next request after founding.
3. **Featured cap**: `set_item_featured` reads `max_featured_items` of the caller's plan. Order, messages, "0 = off", the re-feature skip and the PRIVATE counting are unchanged.
4. **Scene cap**: `create_my_scene` and `list_my_scenes` (`max_scenes`) read `max_user_scenes` of the caller's plan. Messages are unchanged.
5. **Group cap**: `POST /api/groups/mine/new` and the creating branch of `POST /api/groups/mine` refuse with 409 when the caller's active led groups ≥ the plan's `max_active_groups`.
   - Active led groups = `group_ids_for(party, organizer_only=True)`, which excludes deleted groups, so deleting a group frees a slot.
   - Limit 0 means group creation is off.
   - The check and the creation happen in one transaction under the person-party lock.
5a. **Leaderless create is ADMIN-only**: `POST /api/groups` requires ADMIN (new matrix row 92) and stays uncapped.
6. **App settings**: `max_featured_items` and `max_user_scenes` are removed from the `app_settings` table, model, schemas, service, admin UI and tests.
7. **Admin plans**: `GET`/`PUT /api/admin/plans` is ADMIN only and a full replace of both rows, with an `updated_at` compare → 409, StrictInt and Polish 400s. It is served by the `/admin/plans` page (nav „Plans”).
8. **My plan**: `GET /api/plans/me` returns plan, name, limits, usage and the upgrade offer, and drives „Twój plan” in Konto plus the group-limit hint on „Moje grupy”.
9. **Owner stats**: `GET /api/organizations/mine/stats` is owner-only by construction and returns 404 without an Organization. It shows as a panel on `OrganizationOwnerPage`, with an empty state.
10. **Admin stats**: `GET /api/admin/organizations/{slug}/stats` (ADMIN) returns the same payload, shown as the same panel on the public page for ADMIN viewers.
11. **Group-limit UI**: at the limit, „+ Dodaj grupę” (and the empty-state „+ Załóż grupę”) render `aria-disabled` with an `aria-describedby` hint. The server's 409 is shown verbatim.
12. **Docs**: `architecture.md` gets the plans/stats description and the 0122 runbook. `INDEX.md` is updated to match.

## Visual Design
Mockups in `analysis/design-context/` are binding inputs. The implementation-planner will attach `Visual References` to UI task groups.

| ID | Mockup | Implemented by | Key elements |
|----|--------|----------------|--------------|
| `screen:admin-plans` | `analysis/design-context/mockups/admin-plans-page.html` | `features/admin/PlansPage.tsx` at `/admin/plans`, nav „Plans” between „Points” and „Settings” (Sidebar + MobileDrawer), icon lucide `ClipboardList as PlansIcon` | See screen:admin-plans below |
| `screen:account-my-plan` | `analysis/design-context/mockups/account-twoj-plan.html` | `features/account/AccountPlanSection.tsx` in `AccountView` | See screen:account-my-plan below |
| `screen:org-owner-stats` | `analysis/design-context/mockups/org-owner-stats.html` | `features/organization-public/OrganizationStatsPanel.tsx` in `OrganizationOwnerPage` (owner) and `PublicOrganizationPage` (admin) | See screen:org-owner-stats below |
| `component:group-limit-notice` | `analysis/design-context/mockups/group-limit-notice.html` | `features/groups/GroupsView.tsx` header action and empty-state CTA; `GroupCreateView` alert | See component:group-limit-notice below |

**screen:admin-plans** (`/admin/plans`)
- Heading H1 „Plany kont”.
- Intro: „Limity dla każdego planu. 0 = funkcja wyłączona w tym planie. Zmiana działa od razu — istniejące grupy, sceny i wyróżnienia zostają.”
- A table with columns Limit | Użytkownik | Organizacja Basic. Each row label carries its range as a muted line:
  - „Aktywne grupy” (0–100)
  - „Wyróżnione rzeczy” (0–20)
  - „Własne sceny” (0–100)
- Six integer inputs: `type="text" inputMode="numeric" pattern="[0-9]*"`, raw string in state.
- Inline field error `role="alert"`, with `aria-invalid` and `aria-describedby`. The out-of-range copy is „Najwyżej {max}.”
- A 409 alert box shows the server message verbatim.
- „Zapisz”:
  - `aria-disabled="true"` plus the hint „Popraw błędy, aby zapisać.” while any field is invalid;
  - native `disabled` only while saving.
- Footer note: „Plan wynika z konta: osoba = Użytkownik, właściciel organizacji = Organizacja Basic. Oba plany są darmowe.”

**screen:account-my-plan** (Konto)
- A section labelled „Twój plan” (`SECTION_LABEL`, `aria-labelledby`) placed after `AccountProfileSection` and before the account `ListCard`. The current working tree is kept as is.
- The card contains:
  - an H3 with the plan name and a badge „Darmowy”;
  - three rows „Grupy”, „Wyróżnione rzeczy” and „Własne sceny”, each with the text „{usage} z {limit}” and an `aria-hidden` bar;
  - at or over the limit, a text badge „limit” and a full orange bar (text, not colour alone);
  - for a limit of 0, the muted text „wyłączone” and no bar.
- USER only: „Załóż organizację, aby mieć do {g} grup, {f} wyróżnień i {s} scen.” from the upgrade limits, plus a ghost link „Załóż organizację” → `/organization`.
- Hidden while loading or on error. The Konto page must not break on this section.

**screen:org-owner-stats** (owner page)
- Rendered before the page blocks, inside the theme: a line „Twoja strona organizacji · [plan name]” (lime badge), the section label „Statystyki” and a card.
- The badge text is `useMyPlan().data.name`, not a hard-coded string. It reads „Organizacja Basic” today and follows a future Pro plan. While the plan is loading or failed, the badge is omitted and the line still renders.
- Card contents:
  - „🔒 Widoczne tylko dla Ciebie”;
  - a real `<table>` with an empty corner header and column headers „Od początku” and „Ostatnie 30 dni” (right-aligned numbers);
  - rows „Uczestnicy”, „Powracający”, „Rzeczy oddane” and „Rzeczy wymienione”;
  - the footnote verbatim: „Uczestnicy = osoby zapisane na Twoje spotkania i wydarzenia, które już się odbyły (każda raz). Powracający = byli na 2+ spotkaniach. Rzeczy = przekazane na Twoich spotkaniach i wydarzeniach.”
- Empty state (`has_past_meetings` false): „Statystyki pojawią się po Twoim pierwszym spotkaniu.” plus a button-styled link „Dodaj spotkanie” → `viewPath("add/term")`.
- The ADMIN variant:
  - has no badge line;
  - replaces the lock line with „🔒 Widoczne dla właściciela i administratorów”;
  - shows the empty state without the CTA.

**component:group-limit-notice** („Moje grupy”)
- At the limit, the header „+ Dodaj grupę” Link (and the empty-state „+ Załóż grupę” Link) becomes a `<button type="button" aria-disabled="true" aria-describedby="group-limit-hint">` with the same look, disabled-styled. Its click handler is a guarded no-op.
- The hint paragraph `id="group-limit-hint"` reads:
  - USER: „Masz już {n} z {m} grup — to limit planu Użytkownik. Usuń grupę albo [załóż organizację].” The bracketed part links to `/organization`.
  - ORGANIZATION_BASIC: „Masz już {n} z {m} grup — to limit planu Organizacja Basic. Usuń grupę, aby dodać nową.”
  - Limit 0: „Zakładanie grup jest wyłączone w planie {name}.”
- Hint position (audit L4). Only one of the two actions renders, depending on `hasGroups`:
  - with groups, the hint is a full-width paragraph directly under the title row (the row holding „Moje grupy” and the disabled button), above the group grid;
  - in the empty state, the hint sits directly under the disabled „+ Załóż grupę” button, inside the empty-state section.
- A 409 that still happens (another tab) shows verbatim in `GroupCreateView`'s existing alert.

## Reusable Components

### Existing Code to Leverage
| What | Where | How it is reused |
|------|-------|------------------|
| Person lock `FOR NO KEY UPDATE` | `groups/infrastructure/repository.py::lock_owner_party` (L823); `scenes/infrastructure/party_acl.py::lock_party` | Group cap mutex (same lock as featured), scene cap unchanged |
| Cap pattern lock → limit → count → 409 | `groups/application/term_item_listings.py::set_item_featured` (L356–393), `scenes/service.py::create_my_scene` (L433–469) | Only the `limit` source changes; the group cap copies the shape |
| Active led groups rule | `groups/infrastructure/membership.py::group_ids_for(organizer_only=True)` | Group cap count, `/api/plans/me` usage, stats meeting set |
| Ownership resolution | `organizations/service.py::get_own_organization` (L93), `get_owner_party_id` (L138), `get_organization_by_slug` | Plan resolution, owner stats, admin stats by slug |
| Featured count | `repository.count_other_featured_preferences` (L831) | New sibling `count_featured_preferences(db, party_id)` (same predicate without the item exclusion) |
| Counted term attendance | `repository._counted_attendance` (L643) | Same rule, correlated to `terms.attendance_closed_at`, in the stats SQL |
| Optimistic admin full replace | `settings/service.py::update_settings`, `AppSettingsChangedException` message, `_validate_range` | Copied into `plans/service.py` (same 409 text) |
| `mapped_transaction_conflicts` | `app/db.py` | Group create, admin plans PUT |
| Personalised cache headers | `app/core/cache_headers.py::set_personalised_cache_headers` | `private, no-store` on all three new reads |
| Core-ref ACL and ACL-per-consumer pattern | `scenes/infrastructure/settings_acl.py`, `pages/infrastructure/*_acl.py` | `plans_acl.py` in groups, scenes and pages |
| Swap legs share context | `term_item_listings.py` L1334 (`context.reservation_kwargs()` on both legs) | Each FULFILLED SWAP reservation = one swapped item |
| Ledger hand-over time | `inventory_entries.reservation_id` → `inventory_transactions.occurred_at` (set `now` in `reservation_transitions.py` L236) | 30-day item window |
| Admin page with `updated_at` 409 | `features/admin/SettingsPage.tsx`, `settingsForm.ts::parseLimit`, `hooks/useAppSettings.ts`, `api/settings.ts`, `app/admin/(shell)/settings/page.tsx` | `PlansPage`, `plansForm.ts`, `useAdminPlans`, `api/plans.ts`, route file |
| Admin nav | `components/layout/Sidebar.tsx` L68–69, `MobileDrawer.tsx` L103 | New „Plans” entry |
| Account sections | `features/account/AccountView.tsx` (`SECTION_LABEL`), `AccountProfileSection.tsx` (uncommitted; card classes) | `AccountPlanSection` styling and placement |
| Plurals | `utils/plural.ts::pluralPl` | Group hint and upgrade sentence |
| Owner page shell | `OrganizationOwnerPage.tsx`, `OrganizationPageView.tsx`, `PublicOrganizationPage.tsx` | Panel insertion |
| Token-in-key query pattern | `hooks/useMyOrganization.ts` | `useMyPlan`, `useMyOrganizationStats` |
| Leaf query-key module | `hooks/myScenesKey.ts` | `hooks/myPlanKey.ts` |
| `aria-disabled` + hint | `features/scenes/SceneLibraryView.tsx` `DisabledNewScene` | Group-limit button |
| `count_queries(engine)` | backend tests | Statement-count pins |

### New Components Required
- **`app/plans` (models, schemas, service, router, `infrastructure/organizations_acl.py`)**: no plan concept exists, and `app.settings` cannot host it (scenes may not import settings; the settings row is a singleton).
- **`groups/infrastructure/plans_acl.py`, `scenes/infrastructure/plans_acl.py`, `pages/infrastructure/plans_acl.py`**: the boundary rule says one ACL per consumer.
- **`groups/application/organizer_stats.py`, `inventory` hand-over count read, `events_acl` past-attendance select**: nothing aggregates past participation or hand-overs today. The public `_stats` covers only the upcoming and current counts.
- **`pages/application/account_reads.py` + `pages/router/account.py`**: these compose the three new authenticated reads. The public layout read cannot carry owner-only data (it is cached and pinned by `FORBIDDEN_KEYS`).
- **Migration `0122_account_plans.py`**: new table and drop of the old columns.
- **Frontend**:
  - `api/plans.ts`, `hooks/myPlanKey.ts`, `hooks/useMyPlan.ts`, `hooks/useAdminPlans.ts`, `hooks/useOrganizationStats.ts`;
  - `features/admin/PlansPage.tsx` + `plansForm.ts`, `app/admin/(shell)/plans/page.tsx`;
  - `features/account/AccountPlanSection.tsx` + `planUsage.ts`;
  - `features/organization-public/OrganizationStatsPanel.tsx`;
  - `features/groups/groupLimit.ts`;
  - `api/organizations.ts` additions.

  These are new surfaces with no existing equivalent.

## Technical Approach

### Database: migration `0122_account_plans.py` (revises 0121)
- **Upgrade**:
  1. `SET LOCAL lock_timeout = '5s'`.
  2. `create_table("plans")`:
     - `id` UUID `gen_random_uuid()` (`pk_plans`);
     - `code` VARCHAR(30) NOT NULL;
     - `max_active_groups`, `max_featured_items`, `max_user_scenes` INTEGER NOT NULL;
     - `created_at`, `updated_at` TIMESTAMP NOT NULL;
     - `uq_plans_code` UNIQUE(code);
     - CHECKs `ck_plans_max_active_groups_range` (0–100), `ck_plans_max_featured_items_range` (0–20), `ck_plans_max_user_scenes_range` (0–100).
  3. Seed `('USER',3,3,3)` and `('ORGANIZATION_BASIC',10,5,10)` with the `_NOW_UTC` expression of 0113. The seed is in the same revision on purpose, following the 0113 precedent (audit L7): `limits_for` reads the row with `scalar_one()` and every capped write needs both rows. A schema-only revision would leave a window where every group, featured or scene write fails.
  4. Drop `ck_app_settings_max_featured_items_range` and `ck_app_settings_max_user_scenes_range`.
  5. Drop columns `app_settings.max_featured_items` and `max_user_scenes`.
- **Downgrade (plain, lossy)**:
  1. `lock_timeout`.
  2. Add `max_featured_items` INTEGER NOT NULL `server_default '3'` and then drop the default (as 0113), plus its CHECK.
  3. Add `max_user_scenes` INTEGER NOT NULL `server_default '20'` plus its CHECK (as 0119).
  4. Drop `plans` (constraints go with the table).
  5. The per-plan values are lost.
- **Model `app/plans/models.py::Plan(BaseEntity)`**:
  - `__tablename__ = "plans"`, CHECKs and `UniqueConstraint` declared as in the migration;
  - `code` is a string-backed `PlanCode` (StrEnum `USER`, `ORGANIZATION_BASIC`) via the module's own `_enum_column(PlanCode, 30)` copy, as in `groups/models.py:46` (audit L3);
  - business-key `__eq__`/`__hash__` on `code` (audit L3);
  - `PLAN_NAMES = {USER: "Użytkownik", ORGANIZATION_BASIC: "Organizacja Basic"}` and `PLAN_ORDER = (USER, ORGANIZATION_BASIC)` sit in the module.
- **`app/settings/models.py`** loses both columns and CHECKs. Its docstring is updated.

### Plans module (`app/plans/`)
- `service.py`:
  - `plan_code_for(db, person_party_id) -> PlanCode`: via `infrastructure/organizations_acl.get_own_organization`. That is 1 statement for a person without an Organization and 2 for an owner.
  - `limits_for(db, person_party_id) -> PlanLimits`: a frozen dataclass `code, name, groups, featured, scenes`. It is `plan_code_for` plus 1 select of the row, so **USER 2 / owner 3** statements, with no locks (audit M1).
  - `load_plans(db) -> list[Plan]`: ordered by `PLAN_ORDER`.
  - `update_plans(db, body) -> list[Plan]`.
  - `plans_response(plans)`.
  - `PlansChangedException(BusinessConflictException)` with „Ustawienia zostały zmienione w międzyczasie. Odśwież stronę.”
- `update_plans`:
  1. Validate before the transaction:
     - each `PlanCode` exactly once, else 400 „Podaj limity każdego planu dokładnie raz.”;
     - ranges, else 400 „{Label} w planie {Nazwa} musi być liczbą całkowitą od 0 do {max}.” The labels are „Aktywne grupy”, „Wyróżnione rzeczy” and „Własne sceny”.
  2. Inside `mapped_transaction_conflicts`: `SELECT … FROM plans ORDER BY code FOR UPDATE` (lock order: plans rows by code).
  3. Compare each row's `updated_at` with the body's. Any mismatch means rollback and 409.
  4. Assign and commit once, then refresh.
  5. Lowering a limit keeps existing data (docstring rule moved from settings).
- `schemas.py`:
  - `PlanResponse {plan: PlanCode, name: str, max_active_groups: int, max_featured_items: int, max_user_scenes: int, updated_at: datetime}`.
  - `PlansResponse {plans: list[PlanResponse]}`.
  - `PlanUpdate {plan: PlanCode, max_active_groups: StrictInt, max_featured_items: StrictInt, max_user_scenes: StrictInt, updated_at: datetime}` (extra=forbid).
  - `PlansUpdateRequest {plans: list[PlanUpdate]}` (extra=forbid).
- `router.py`: `APIRouter(prefix="/api/admin/plans")` with `GET ""` and `PUT ""` under `require_any("ADMIN")`. Mounted in `main.py`.

### Consumers of the plan limit
- **Groups**:
  - `groups/infrastructure/settings_acl.py` is **deleted**. It is replaced by `groups/infrastructure/plans_acl.py` exposing `limits_for(db, party_id)` (a thin re-export of `app.plans.service.limits_for` plus the `PlanLimits` type).
  - `set_item_featured` calls `plans_acl.limits_for(db, profile.party_id)` exactly where `settings_acl.max_featured_items` is read today: only on the feature-new branch (`featured and preference.featured_at is None`), still under the owner lock. It uses `.featured`. Unfeature, re-feature and the error paths gain no statements (audit L1).
  - Docstring lock order: owner Party → (plan reads, no locks) → item → preference.
- **Scenes**:
  - `scenes/infrastructure/settings_acl.py` drops `max_user_scenes` from its Core table ref and drops `read_max_user_scenes`.
  - New `scenes/infrastructure/plans_acl.py::max_user_scenes(db, party_id)`.
  - `create_my_scene`: lock_party → plan limit → count (unchanged). Its docstring says "plan limit".
  - `list_my_scenes`: `max_scenes` from the plan.
  - `scenes` still never imports `app.settings`.

### Group cap (`groups/application/circles.py`)
- Split `create_circle` into a private `_add_circle(db, name, description) -> Group`:
  - `create_party(ORGANIZATION)` (flush), `Group` add + flush;
  - no text check and no commit.
- Public `create_circle` (POST `/api/groups`, uncapped) keeps its service behaviour: text checks → `_add_circle` → commit → refresh. Its router dependency changes from `EditPrincipal` to `require_any("ADMIN")`, matching new matrix row 92.
- New `_require_group_slot(db, party_id)`:
  - `limits = await plans_acl.limits_for(...)`, then `count = await repository.count_active_led_groups(db, party_id)`. The count is `select count() from group_ids_for(party_id, organizer_only=True).subquery()`.
  - If `limits.groups == 0`: 409 „Zakładanie grup jest wyłączone w planie {name}.”
  - If `count >= limits.groups`: 409 `group_limit_message(count, limits.groups, name)` = „Masz już {n} z {m} {grupy if m == 1 else grup} — to limit planu {name}.”
- `create_own_circle(...)`:
  1. Text checks (name, description) before any lock.
  2. Then `async with mapped_transaction_conflicts(db)`:
     - `lock_owner_party`;
     - `existing = get_own_circle(...)` (re-check under the lock). If present, `await db.commit()` and return it, with no cap. Never roll back here: a rollback expires `existing`, and the router's `GroupResponse.model_validate(group)` would raise `MissingGreenlet` (audit H1). The commit writes nothing and releases the lock;
     - otherwise `_require_group_slot` → `_add_circle` → ORGANIZATOR role (`get_or_create_active_group_role`, flush) → `Leadership` → **one** commit.
- `create_additional_circle(...)`:
  1. Payment and location checks and text checks before the lock.
  2. Then the same transaction: lock → `_require_group_slot` → `_add_circle` → defaults → role → leadership → one commit → refresh.
- **Lock order**: person Party (`FOR NO KEY UPDATE`) → reads (own circle, organization membership, plan row, led-group count) → inserts. On a 409 the whole transaction rolls back, so no orphan ORGANIZATION party or group is left.
- Admin `restore_group`, `assign_leadership` and the now ADMIN-only `POST /api/groups` are not capped and may exceed the limit.

### Account and stats reads (`app/pages`)
- New `pages/infrastructure/plans_acl.py` re-exports `limits_for`, `load_plans`, `PlanCode`, `PLAN_NAMES`.
- `pages/infrastructure/groups_acl.py` adds `count_active_led_groups`, `count_featured_preferences` and `organizer_stats`, all via the `groups/service.py` facade.
- `pages/infrastructure/scenes_acl.py` adds `count_own_scenes` (new `scenes/service.py` function: count of `scene_templates` with `owner_party_id = party`, blocked ones included).
- `pages/infrastructure/users_acl.py` adds `find_party_id_by_principal` (`users/service.py:110`, 1 statement). A `None` result is a 404 `EntityNotFoundException("UserProfile", …)`, the same outcome as `get_profile_by_principal` (audit M1).
- `pages/application/account_reads.py` provides `my_plan(db, principal)`, `my_organization_stats(db, principal)` and `organization_stats_for_admin(db, slug)`.
- `pages/router/account.py` is included by `pages/router/__init__.py` (docstring updated).

**`GET /api/plans/me`** (matrix row 90: READ, no `mcp:*`). 200 body:
```
{ "plan": "USER", "name": "Użytkownik",
  "limits": {"groups": 3, "featured": 3, "scenes": 3},
  "usage":  {"groups": 2, "featured": 1, "scenes": 0},
  "upgrade": {"plan": "ORGANIZATION_BASIC", "name": "Organizacja Basic",
              "limits": {"groups": 10, "featured": 5, "scenes": 10}} }
```
- `upgrade` is `null` for ORGANIZATION_BASIC.
- Usage definitions:
  - groups = active led live groups;
  - featured = own featured preferences, PRIVATE included;
  - scenes = own scenes, blocked included. These are the cap predicates, so usage can exceed the limit.
- Schemas in `pages/schemas.py`: `PlanQuotaResponse {groups, featured, scenes}`, `PlanUpgradeResponse {plan, name, limits}`, `MyPlanResponse {plan, name, limits, usage, upgrade}`.
- Statements: party id 1, plan code (USER 1 / owner 2), both plan rows 1, three counts 3. That is **USER 6 / ORGANIZATION_BASIC 7**, constant in rows.
- Responses: `private, no-store` via `set_personalised_cache_headers`; 401 anonymous.

**`GET /api/organizations/mine/stats`** (existing row 49: READ/`mcp:read`). The caller's own Organization via `get_own_organization`; 404 `EntityNotFoundException("Organization", party_id)` when there is none. The ownership is implicit, so no 403 path exists. 200 body `OrganizationOwnerStatsResponse`:
```
{ "has_past_meetings": true,
  "attendees":     {"all_time": 146, "last_30_days": 38},
  "returning":     {"all_time": 52,  "last_30_days": 21},
  "items_given":   {"all_time": 310, "last_30_days": 64},
  "items_swapped": {"all_time": 88,  "last_30_days": 12} }
```
- Schemas: `StatPairResponse {all_time:int, last_30_days:int}` and `OrganizationOwnerStatsResponse` as shown.
- Cache: `private, no-store`.
- Statements: party id 1 + organization 2 + attendees 1 + items 1 = **5**, constant in rows. The 404 path costs 2.

**`GET /api/admin/organizations/{slug}/stats`** (new row 91: ADMIN). Behaviour:
- `get_organization_by_slug` → 404 when unknown;
- `get_owner_party_id` → `None` means an all-zero payload with `has_past_meetings: false`;
- the same stats function.

Statements: **4**. Cache: `private, no-store`.

### Stats SQL (`groups/application/organizer_stats.py::organizer_stats(db, owner_party_id) -> OrganizerStats`)
- Clock and windows:
  - `now = clock.local_now()` and `since_local = now - 30 days` for the meeting dates `terms.occurs_on` and `events.starts_at` (naive Warsaw);
  - `since_utc = datetime.utcnow() - 30 days` for `inventory_transactions.occurred_at` (naive UTC audit).
- **Meetings**:
  - `led = group_ids_for(owner, organizer_only=True)` (live groups only);
  - term meetings = `terms` with `circle_group_id IN led`; past means `occurs_on <= now`;
  - event meetings = `events.author_party_id = owner AND starts_at <= now`, via the new `events_acl.past_authored_event_attendances_select(owner, now)`.
- **Statement 1 (attendees)**: a `UNION ALL` of `(party_id, meeting_id, met_on)` rows:
  - term rows `term_attendances ⋈ terms`, counted rule `withdrawn_at IS NULL OR (terms.attendance_closed_at IS NOT NULL AND withdrawn_at > terms.attendance_closed_at)`;
  - event rows `event_attendances ⋈ events`, `withdrawn_at IS NULL`;
  - both filtered `party_id <> owner`.

  That union is grouped by `party_id` into `meetings = count(DISTINCT meeting_id)` and `recent = bool_or(met_on > since_local)`. The outer select returns:
  - `attendees_all = count(*)`;
  - `attendees_30 = count(*) FILTER (recent)`;
  - `returning_all = count(*) FILTER (meetings >= 2)`;
  - `returning_30 = count(*) FILTER (recent AND meetings >= 2)`, i.e. met in the window and attended another meeting of the owner (any time);
  - `has_past_meetings = EXISTS(past term of led) OR EXISTS(past authored event)`, as scalar subqueries in the same select.

  `child_count` is ignored. Build it with `join_from`/`.join` (FROM-linter rule).
- **Statement 2 (items)**: implemented in `app/inventory` as `count_fulfilled_hand_overs(db, *, term_ids, event_ids, since)`, exposed through `inventory_bridge`. `term_ids` = the unexecuted select of led-group term ids; `event_ids` = the owner's authored event ids.
  - Rows: `reservations` with `status = FULFILLED`, `reservation_type IN (GIFT, SWAP)` and `(term_id IN term_ids OR event_id IN event_ids)`. POINTS is excluded.
  - Returns `gift_all`, `swap_all`, and the same two `FILTER (WHERE EXISTS (SELECT 1 FROM inventory_entries e JOIN inventory_transactions t ON t.id = e.transaction_id WHERE e.reservation_id = reservations.id AND t.occurred_at >= since))`.
  - Each reservation is one item, so a swap counts its two legs as 2.
- No new indexes in this task. Demo-scale data; a follow-up measurement is listed in the risks.

### Authorization matrix (`core/authorization_matrix.py`)
New rows appended after row 81 and before the catch-all, in this order:
- `89: (GET, PUT) ^/api/admin/plans$ → ("ADMIN",)`
- `90: (GET) ^/api/plans/me$ → ("READ",)`
- `91: (GET) ^/api/admin/organizations/[^/]+/stats$ → ("ADMIN",)`

Comments name `app.plans` and `app.pages`. `GET /api/organizations/mine/stats` is already row 49. Row 83's comment drops "featured-items limit". Rows 83–87 are untouched.

Row 92 (user decision) is `(POST) ^/api/groups$ → ("ADMIN",)`. It cannot go at the end, because evaluation is first-match-wins: it must precede row 27, the blanket `POST ^/api/groups(/.*)?$` EDIT row. It is inserted right after `POST ^/api/groups/[^/]+/restore$` (ADMIN), the existing admin carve-out ahead of rows 26–27, with a comment naming the leaderless create. The pattern is anchored, so `/api/groups/mine`, `/mine/new`, `/join-code/redeem` and the other POST sub-paths still reach their own rows or row 27. Rows 83–87 and the tail are unaffected by it.

### Module boundaries (`tests/test_module_boundaries.py`)
- `_SETTINGS_IMPORTERS = {"main.py"}` (the groups settings ACL is gone). The scenes-never-imports-settings check stays.
- Rename `test_settingsModule_importingModule_exactlyMainAndGroupsAcl` to `test_settingsModule_importingModule_exactlyMain`. Update the module docstring (lines 1–14) to describe the `app.plans` rules (audit L6).
- New `_PLANS_IMPORTERS = {"main.py", "groups/infrastructure/plans_acl.py", "scenes/infrastructure/plans_acl.py", "pages/infrastructure/plans_acl.py"}`.
- Plans code outside `infrastructure/` imports only `app.core`, `app.db`, `app.plans`. `plans/infrastructure` may import `app.organizations`.
- `app.plans` never imports `app.groups`, `app.scenes`, `app.pages`, `app.settings`.
- The `pages` rules are unchanged; the new pages code uses only ACLs.

### Frontend
- **`api/plans.ts`**:
  - types `PlanCode = "USER" | "ORGANIZATION_BASIC"`, `PlanQuota {groups; featured; scenes}`, `MyPlanResponse`, `PlanUpgrade`, `AdminPlan`, `AdminPlansResponse`, `AdminPlanUpdate`, `AdminPlansUpdateRequest` (exactly the server keys);
  - `getMyPlan()` → `/plans/me`, `getAdminPlans()`, `updateAdminPlans(request)`.
- **`api/organizations.ts`**: `StatPair`, `OrganizationOwnerStats`, `getMyOrganizationStats()` → `/organizations/mine/stats`, `getAdminOrganizationStats(slug)`.
- **Hooks**:
  - `hooks/myPlanKey.ts` (`MY_PLAN_KEY = "my-plan"`);
  - `hooks/useMyPlan.ts` (key `[MY_PLAN_KEY, token]`, `enabled: token !== null`, app-shaped return);
  - `hooks/useAdminPlans.ts` (key `["admin-plans"]`, `update` awaiting invalidation of `admin-plans` and `my-plan`, `extractProblemMessage` passthrough);
  - `hooks/useOrganizationStats.ts`:
    - `useMyOrganizationStats(enabled)`, key `["organization-stats","mine",token]`;
    - `useAdminOrganizationStats(slug, enabled)`, key `["organization-stats","admin",slug,token]`.
- **Invalidation of `[MY_PLAN_KEY]`**:
  - after `handleAddGroup` succeeds (`AppDataContext`);
  - after a group delete (`GroupsView`);
  - after founding an Organization (`useCreateMyOrganization`);
  - after the admin plans save.

  Other places rely on `staleTime: 0` refetch on mount.
- **Admin**:
  - `features/admin/plansForm.ts`: `parsePlanLimit(raw, max)` → value or „Wpisz liczbę całkowitą.” / „Najwyżej {max}.”, plus `PLAN_LIMIT_MAX = {groups:100, featured:20, scenes:100}`. This departs from `global/validation.md`'s `null`/number/`undefined` parser, and the departure is deliberate. It follows the admin-form precedent of `settingsForm.ts` (which it replaces) and `pointsConfigForm.ts`, both of which return a value or a Polish error for an inline per-field message (audit L2).
  - `features/admin/PlansPage.tsx`: modelled on `SettingsPage`; PUT body is both rows with their `updated_at`.
  - `app/admin/(shell)/plans/page.tsx`: thin route.
  - Sidebar and MobileDrawer: „Plans” entry (ADMIN only) between „Points” and „Settings”, `icon={PlansIcon}` with `ClipboardList as PlansIcon` imported from `lucide-react` next to the existing `Coins`/`Settings` imports (audit L4).
- **Settings**:
  - `features/admin/SettingsPage.tsx` loses „Limit wyróżnionych rzeczy” and „Limit scen na użytkownika” plus their state.
  - `features/admin/settingsForm.ts` is deleted (its only contents were those parsers; `parseLimit` logic moves into `plansForm.ts`).
  - `api/settings.ts` types lose both keys.
- **Account**:
  - `features/account/planUsage.ts` (pure):
    - `planRow(label, usage, limit) → {text, atLimit, disabled, percent}`;
    - `upgradeSentence(limits) → string | null`, which skips 0 parts and returns null when all are 0;
    - Polish genitives, never nominative triples (audit L5). Use the backend's `m == 1` rule (singular genitive for exactly 1, plural genitive otherwise), so `pluralPl` is not used for these phrases:
      - „grupy” vs „grup”;
      - „wyróżnienia” vs „wyróżnień”;
      - „sceny” vs „scen”.

      The same rule applies in `groupLimit.ts`: „z 1 grupy”, „z 3 grup”, „z 22 grup”.
  - `features/account/AccountPlanSection.tsx` uses `useMyPlan`.
  - `AccountView.tsx` renders `<AccountPlanSection />` after `<AccountProfileSection />`. The working tree's other edits are kept.
- **Groups**:
  - `features/groups/groupLimit.ts`: `groupLimitMessage(count, max, planName)`, mirroring the backend copy.
  - `GroupsView.tsx` reads `useMyPlan()`. When `usage.groups >= limits.groups`, the header action and the empty-state CTA become aria-disabled buttons plus the hint. While loading or on error, the normal links render; the server 409 remains the guard.
- **Organization page**:
  - `OrganizationPageView` gains an optional `beforePage?: ReactNode`, rendered inside `PageFrame` before `LayoutRenderer`.
  - `OrganizationStatsPanel({ audience: "owner" | "admin", stats, loading, error })` renders the table, the empty state and the variants. On error it renders a short muted „Nie udało się wczytać statystyk.” and never breaks the page.
  - `OrganizationOwnerPage` passes `beforePage={<panel audience="owner" …/>}` fed by `useMyOrganizationStats`, with the badge's plan name from `useMyPlan`.
  - `PublicOrganizationPage`'s visitor branch passes the admin panel only when `useAuth().permissions.includes("ADMIN")`, fed by `useAdminOrganizationStats(slug, isAdmin)`. Anonymous and SSR render as today; the panel is client-side only and no server read changes.

## Implementation Guidance

### Testing Approach
- 2–8 focused tests per implementation step group. Test verification runs only the new and updated tests, not the entire suite. The test-suite runner handles the full suite at verification.
- Backend (pytest, real PostgreSQL, `test_<operation>_<scenario>_<expected>` naming):
  - **New `tests/conftest.py` helper** `set_plan_limits(db_session, plan, *, groups=None, featured=None, scenes=None)` (UPDATE plus commit on `db_session`).
    - It is **for single-session tests only**. The commit lands in the `db_session` savepoint, which the outer test transaction rolls back, so sessions opened on the engine never see it (audit M2).
    - Used by the featured, scenes and group-cap single-session tests, and by any existing test where one user creates more than 3 groups.
  - **Race tests** (audit M2) follow the existing `tests/test_user_scenes_api.py:276-310` pattern: own `AsyncSession(engine)` connections and committed rows. They change no limits and rely on the seeded USER default of 3:
    - groups: seed 2 led groups for one user through an engine session, then race two `/mine/new` creates for the 3rd → exactly one 201, one 409;
    - every committed row (users, parties, groups, roles, leaderships) is deleted in `finally`, leaves-first;
    - the existing scene race test reads its limit with `SELECT max_user_scenes FROM plans WHERE code = 'USER'` instead of the dropped `app_settings` column.
  - **`test_plans_migration.py`**:
    - `downgrade 0121` restores the `app_settings` columns (3/20) and CHECKs and drops `plans`;
    - `upgrade head` reseeds 3/3/3 and 10/5/10;
    - out-of-range insert violates the CHECK;
    - `upgrade head` + `engine.dispose()` in `finally`.
  - **`test_admin_plans_api.py`**:
    - GET exact key set and order;
    - 403 for a non-admin;
    - PUT round trip;
    - stale `updated_at` → 409 text;
    - out-of-range → 400 with the plan label;
    - missing or duplicate plan → 400;
    - `"3"` (non-StrictInt) → 400;
    - a lowered limit keeps existing featured marks and refuses a new one.
  - **`test_my_plan_api.py`**:
    - person → USER with upgrade;
    - after `POST /api/organizations/mine` → ORGANIZATION_BASIC, upgrade null, 10/5/10;
    - usage excludes deleted groups and includes PRIVATE featured and blocked scenes;
    - 401 anonymous; `Cache-Control: private, no-store`;
    - statement count: the main assertion is equal counts for 1 vs 4 groups; the absolute pins are per plan, **USER 6 / ORGANIZATION_BASIC 7** (audit M1).
  - **`test_group_cap.py`**:
    - `/mine/new` at USER cap → 409 exact text „Masz już 3 z 3 grup — to limit planu Użytkownik.”;
    - Organization owner creates a 4th;
    - limit 0 text;
    - delete frees a slot;
    - **`/mine` at the cap returns the existing group**: 200/201 with a body whose `id`, `name` and `organizer_slug` equal the existing group's, which proves the commit path, not a rollback (audit H1). Its creating branch is capped (limit 0);
    - `POST /api/groups` as ADMIN is uncapped; admin restore is uncapped;
    - the race test as above;
    - a refused create leaves no new ORGANIZATION party or group.
  - **`test_organization_stats.py`**:
    - 404 without an Organization; exact key set; `private, no-store`;
    - attendees deduplicated across term and event, owner excluded, withdrawn excluded (withdrawn after close counted), future meetings and other leaders' or deleted groups excluded, `child_count` ignored;
    - returning all-time and 30-day rule;
    - GIFT vs SWAP split (a swap = 2), POINTS and non-FULFILLED excluded, 30-day window by `occurred_at`;
    - constant statement count (equal for 1 vs 3 meetings; pinned at 5);
    - admin route 200 / 403 non-admin / 404 unknown slug (pinned at 4).
  - **Updated**:
    - `test_item_featured.py` and `test_user_scenes_api.py`:
      - single-session limits via `set_plan_limits`; the race tests as above;
      - add "Organization owner gets the Basic limit";
      - absolute statement counts re-pinned per plan (the featured path gains reads only on the feature-new branch; the scene paths gain USER 2 / owner 3).
    - `test_app_settings_api.py`: key set without the two limits; limit tests removed (moved).
    - `test_featured_items_migration.py`, `test_user_scene_migration.py`, `test_scene_migrations.py`: CHECK-at-head assertions adjusted, since the columns no longer exist at head.
    - `test_group_scenes.py`, `test_scene_templates_api.py`: only if they touch the removed columns.
    - `test_module_boundaries.py`:
      - plans importers and allowed packages;
      - settings importers `{"main.py"}`;
      - the renamed settings test and the updated docstring.
    - `test_authorization_matrix.py`:
      - rows 89–91 order and `resolve_requirement` cases;
      - `test_matrix_emailRows_orderedAfterRows73And69` tail asserts rows 89–91 and then the catch-all;
      - new: row 92 sits before row 27 and resolves `POST /api/groups` → ADMIN, while `POST /api/groups/mine` and `/mine/new` still resolve to EDIT/`mcp:edit`;
      - update any existing `POST /api/groups` → EDIT parametrized case.
    - **Leaderless-create callers** (user decision; grep `"/api/groups"` in POST calls across `tests/`):
      - `test_groups_moderation.py::test_listGroupsForModeration_circleWithNoLeadership_organizerFieldsAreNone` creates the leaderless circle with admin headers (`_grant_admin_and_relogin`);
      - `test_group_description.py` keeps `CREATE_PATHS` but sends admin headers for `"/api/groups"` (or moves that path to an admin-header helper);
      - new: `POST /api/groups` as an EDIT user → 403 (in `test_circles_router.py`).
- Frontend (Vitest + Testing Library, files in `src/test/`, typed fixtures, `createQueryWrapper()`; every test that renders a query-backed component mocks its api module with a factory):
  - New:
    - `planUsage.test.ts` (`it.each` rows: under, at, over, limit 0; upgrade sentence genitives incl. exactly 1, and zero parts);
    - `AccountPlanSection.test.tsx` (USER with CTA → `/organization`, at-limit badge text, „wyłączone”, ORGANIZATION_BASIC without CTA, hidden while loading or on error);
    - `PlansPage.test.tsx` (6 inputs, „Najwyżej 20.” with `aria-invalid`, Save `aria-disabled` + hint, exact PUT body, 409 verbatim);
    - `OrganizationStatsPanel.test.tsx` (table headers, plan-name badge, empty state link to `/add/term`, admin variant text);
    - `GroupsViewLimit.test.tsx` (aria-disabled + describedby hint in both positions with the `/organization` link for USER; normal link under the limit and while loading);
    - `groupLimit.test.ts` (copy parity with the backend strings, `m == 1` genitive).
  - Updated (audit M3):
    - `SettingsPage.test.tsx`: fields gone, PUT body without limits.
    - `AccountView.test.tsx`: add a `vi.mock("../api/plans", …)` factory.
    - `AccountPointsView.test.tsx`: renders `AccountView`, so it adds a `vi.mock("../api/plans", …)` factory with `getMyPlan` resolved.
    - `AppPage.test.tsx`:
      - renders `/groups` (GroupsView → `useMyPlan`), so it adds a `vi.mock("../api/plans", …)` factory with a USER plan under the limit in `beforeEach`;
      - extends its `api/organizations` factory (line 182) with `getMyOrganizationStats` and `getAdminOrganizationStats`.
    - `PublicOrganizationPage.test.tsx`:
      - extends the `api/organizations` factory with `getMyOrganizationStats` and `getAdminOrganizationStats`;
      - adds a `vi.mock("../api/plans", …)` factory (the owner page reads `useMyPlan` for the badge);
      - tests: admin viewer sees the panel, visitor does not, owner sees the plan-name badge.
    - Every other test file that renders `PublicOrganizationPage`/`OrganizationOwnerPage` or mocks `api/organizations` with a factory gets the same two functions added. Check with `grep -l 'vi.mock("../api/organizations"' src/test`.
    - `Sidebar.test.tsx` and `MobileDrawer.test.tsx`: „Plans” for ADMIN.
    - Delete the `settingsForm` tests if present.
  - `ssrSafety.test.tsx` gets no new case: all new UI is client-only.
- Commands: `uv run --no-sync python -m pytest|mypy|ruff` from `src/backend`, and `npm run typecheck` / `npx vitest run <files>` from `src/frontend`. Baselines are in memory: mypy 15, ruff 34, eslint 39; pre-existing vitest failures are not regressions.

### Standards Compliance
- `backend/models.md`:
  - `BaseEntity` with UUID PK and `updated_at` token;
  - string-backed enum;
  - named `pk_`/`uq_`/`ck_` constraints;
  - cross-context access only through `infrastructure/<other>_acl.py`, batched and narrow.
- `backend/migrations.md`:
  - reversible downgrade in reverse order;
  - `SET LOCAL lock_timeout`;
  - explicit names;
  - runbook in `architecture.md`;
  - downgrade-then-upgrade test.
- `backend/queries.md`:
  - party lock `FOR NO KEY UPDATE`;
  - constant statement counts pinned with `count_queries`;
  - `join_from` (no comma FROM);
  - membership defined once (`group_ids_for`; `tests/test_membership_definition_guard.py` must stay green).
- `backend/security.md`:
  - `Depends(require_any(...))` per route;
  - matrix rows appended and tested;
  - personalised responses `private, no-store`.
- `backend/api.md`: plural resources, response models built in the service layer.
- `global/error-handling.md`: typed `BusinessConflictException` 409s, `mapped_transaction_conflicts` for `40P01`/`40001`, Polish copy.
- `global/validation.md`: server ranges plus client text inputs `inputMode="numeric"` with inline `role="alert"`, submit blocked while invalid.
- `backend/time.md`: `clock.local_now()` for meeting windows (guarded paths `app/groups/application`, `app/pages`), naive UTC for ledger time.
- `frontend/components.md`:
  - thin route file;
  - feature code in `src/features/`;
  - pure helpers in `*.ts`;
  - routing via the `routing/navigation` facade.
- `frontend/accessibility.md`: `aria-disabled` + `aria-describedby` + handler guard; real `<table>` with headers; text badges, not colour alone; `aria-labelledby` sections.
- `frontend/data-fetching.md`:
  - hooks wrap `api/*.ts`;
  - array keys with a prefix;
  - token in the key for personal reads;
  - leaf key module `myPlanKey.ts`;
  - awaited invalidation;
  - `extractProblemMessage` verbatim.
- `testing/backend-testing.md` and `testing/frontend-testing.md`: naming, exact key sets, typed fixtures, 2–8 tests per group.
- `global/minimal-implementation.md`: no Pro row, no stored plan, no admin organizations list, no new indexes.

### Documentation
- **`architecture.md`**: new "Account plans and Organization statistics" paragraph covering:
  - the `plans` table, resolution rule, consumers and boundaries;
  - the group-cap lock order;
  - the three reads, the stats definitions, matrix rows 89–91, and row 92 (`POST /api/groups` ADMIN-only);
  - the accepted risk that deleted groups and deleted past events drop out of the stats;
  - the `app_settings` description updated (no limits).
- **0122 runbook** in `architecture.md`:
  1. `pg_dump` first.
  2. Backend, then web immediately; the old web's settings save fails with 400 in between.
  3. No image-only rollback past 0122 (old code reads the dropped columns).
  4. Rollback: stop backend, then run `docker compose run --rm --no-deps backend alembic downgrade 0121` from the new image, then deploy the old images.
  5. The downgrade is unguarded and lossy (per-plan limits lost, `app_settings` back to 3/20).
  6. Verify: `SELECT code, max_active_groups, max_featured_items, max_user_scenes FROM plans`.
- **`INDEX.md`**: Architecture summary gains the plans/stats sentence and the 0122 runbook. The App settings text drops `max_featured_items`/`max_user_scenes` (on `/admin/settings`). Matrix rows 89–92 are mentioned, including the leaderless group create now being ADMIN-only.

## Out of Scope
- Pro plan, payments, PLATFORM payment method, 5% commission, billing, plan choice or admin assignment of a plan to a party.
- An admin Organizations list (`/admin/organizations`). Custom domain or subdomain, „powered by”, co-organizer teams.
- Grandfathering logic, guarded downgrade, new indexes for stats.
- Stats on the public (cached) layout read. Event presence marking. Children counts.
- Changing the featured or scene 409 texts. Gating other „Dodaj grupę” entry points (Start, `/add`, GhostBlock) beyond the server 409.
- Editing `AccountProfileSection`'s static perks.

## Success Criteria
- A person sees „Użytkownik 3/3/3” with live usage in Konto. After founding an Organization the next read shows „Organizacja Basic 10/5/10”, and caps change accordingly with no restart.
- An admin changes any limit at `/admin/plans`. The next cap check uses it. A stale save gets the 409 text; out-of-range input gets inline and server 400s.
- A 4th group for a USER is refused with „Masz już 3 z 3 grup — to limit planu Użytkownik.” and leaves no partial rows. Concurrent creates never exceed the cap. Deleting a group frees a slot.
- The owner's stats match the definitions on seeded data. Statement counts are constant in rows: 5 for owner stats, 4 for admin stats, and 6 (USER) / 7 (ORGANIZATION_BASIC) for `/api/plans/me`. Responses are `private, no-store`, and non-owners and non-admins cannot obtain another Organization's numbers.
- `POST /api/groups` answers 403 to non-admins and 201 to ADMIN, uncapped. A repeat `POST /api/groups/mine` returns the caller's existing group with a full body (no 500).
- `alembic downgrade 0121` then `upgrade head` round-trips. Boundary, matrix and membership-guard tests are green. No new mypy, ruff or eslint findings over the baseline.
