# Code Review Report

**Date**: 2026-12-08
**Path**: account-plans feature (migration 0122, `app/plans`, group cap in `groups/application/circles.py`, plan-limit consumers in groups/scenes, `app/pages` account reads, organizer/hand-over stats, matrix rows 89–92, frontend admin plans / Twój plan / group-limit notice / stats panel)
**Scope**: all (quality, security, performance, best practices)
**Status**: ⚠️ Issues Found (no critical issues)

## TL;DR
The feature is correct on its main risks. The group cap runs in one transaction under the person-Party `FOR NO KEY UPDATE` lock. The idempotent `/mine` branch commits rather than rolls back (audit H1). The admin PUT locks both plan rows in `code` order and compares `updated_at` under the `version_id_col` guard. Rows 89–92 are ordered correctly, and row 92 sits ahead of row 27. All three new reads are `private, no-store`. Migration 0122 round-trips with defaults that match 0113 and 0119.

There are no critical findings and 2 warnings:
- **Hand-over stats query**: it runs a correlated `EXISTS` per reservation over `inventory_entries.reservation_id`, which has no index. This grows as reservations × ledger entries, and `reservations.term_id` is also unindexed.
- **Admin stats wording**: the admin variant of the stats panel shows owner-addressed copy („po Twoim pierwszym spotkaniu”, „Twoje spotkania”) to an admin.

Everything else is informational.

## Key Decisions
- The plan is derived and never stored. `limits_for` reads the plan without locks, so an admin change applies to the next capped write. A cap check that runs while an admin PUT is in flight sees the old limit. This is acceptable and needs no lock.
- The group cap reuses `repository.lock_owner_party`, the same mutex as featuring. Scenes use `party_acl.lock_party` on the same row with the same mode. All capped writes therefore serialise on one person row with one lock mode, and they cannot deadlock against each other.
- The stats run as two statements whose cost does not change with the number of rows returned. Deleted groups and deleted events drop out of the stats (an accepted risk), and the spec explicitly defers new indexes. The performance warning below asks for a cheap query rewrite, or an index in a follow-up migration.

## Open Questions / Risks
- **Stats performance at scale (W1)**: acceptable on demo data. It becomes quadratic as the ledger grows, so measure before real traffic.
- **OAuth `mcp:read` exposure**: `GET /api/organizations/mine/stats` falls under row 49 (`READ`/`mcp:read`). An MCP client with `mcp:read` can read the owner's private statistics. The spec accepts this, but `/api/plans/me` deliberately excludes `mcp:*`, so the two reads are inconsistent. Confirm the stats exposure is intended.
- **Old web against new backend**: the runbook covers it (backend, then web immediately).

## Summary
- **Critical**: 0 issues
- **Warnings**: 2 issues
- **Info**: 12 issues

## Critical Issues
None.

## Warnings

### W1. Correlated EXISTS per reservation over an unindexed `inventory_entries.reservation_id`
- **Location**: `src/backend/app/inventory/application/hand_over_stats.py:42-71`
- **Category**: performance
- **Description**: `recent` is an `EXISTS (… WHERE inventory_entries.reservation_id = reservations.id AND occurred_at >= :since)`. It is used inside `count(*) FILTER (…)` in the select list, so PostgreSQL runs it as a per-row correlated SubPlan. It cannot be planned as a semi-join or hashed. `inventory_entries.reservation_id` has no index: only `account_id`, `transaction_id` and `(item_id, transaction_id)` are indexed. Every matching FULFILLED reservation therefore triggers a scan of `inventory_entries`. The `WHERE` also uses `term_id IN (…) OR event_id IN (…)` with no index on `reservations.term_id`, which forces a sequential scan of `reservations`. The owner stats panel loads on every visit to the owner page.
- **Recommendation**: make the window test uncorrelated so the planner can hash it once:
  ```python
  recent_ids = (
      select(InventoryEntry.reservation_id)
      .join_from(InventoryEntry, InventoryTransaction,
                 InventoryTransaction.id == InventoryEntry.transaction_id)
      .where(InventoryEntry.reservation_id.is_not(None),
             InventoryTransaction.occurred_at >= since)
  )
  recent = Reservation.id.in_(recent_ids)
  ```
  As a follow-up, consider a partial index `ix_inventory_entries_reservation_id WHERE reservation_id IS NOT NULL`, plus one on `reservations.term_id`. Re-pin the statement count after the change; it should be unchanged.
- **Fixable**: true (the rewrite); the indexes are a follow-up migration.

### W2. The admin stats panel addresses the admin as the owner
- **Location**: `src/frontend/src/features/organization-public/OrganizationStatsPanel.tsx:12-13, 50`
- **Category**: best_practices (UX copy)
- **Description**: with `audience="admin"`, the empty state still reads „Statystyki pojawią się po **Twoim** pierwszym spotkaniu.”. The footnote reads „osoby zapisane na **Twoje** spotkania … na **Twoich** spotkaniach”. An admin viewing someone else's Organization is told these are their own meetings. The spec only says "the empty state without the CTA", so the copy was never specified for admins.
- **Recommendation**: use third-person copy for `audience === "admin"`, for example „Statystyki pojawią się po pierwszym spotkaniu tej organizacji.” and „…na spotkania i wydarzenia organizacji…”. Confirm the wording with the user (Polish copy).
- **Fixable**: true

## Informational

1. **Lock is held until the session closes on a 409**
   - **Location**: `src/backend/app/groups/application/circles.py:84-90`, `173-196`
   - **Description**: `_require_group_slot` raises `BusinessConflictException` with no `db.rollback()`. The person-Party lock is released only when `get_db` closes the session. That is correct, because nothing has been flushed yet, but it differs from `create_my_scene`, which rolls back before raising (`scenes/service.py`).
   - **Suggestion**: call `await db.rollback()` before raising, for symmetry and the shortest lock hold.
   - **Fixable**: true

2. **A repeat `/mine` now runs text moderation first**
   - **Location**: `src/backend/app/groups/application/circles.py:133-134`
   - **Description**: `check_text` now runs before the existing-circle re-check. A repeat onboarding call with a name that fails moderation now gets a 400 instead of the existing group, and every repeat call pays for the moderation call. This is documented in the work-log, not in the spec.
   - **Suggestion**: accept it and note the change in the docstring, or run a cheap unlocked `get_own_circle` before the text check, then re-check under the lock.
   - **Fixable**: true

3. **Stale `lock_owner_party` docstring**
   - **Location**: `src/backend/app/groups/infrastructure/repository.py:823-824`
   - **Description**: the docstring still says "Serialises one owner's featuring". It is now also the group-cap mutex.
   - **Suggestion**: update the docstring.
   - **Fixable**: true

4. **Lossy downgrade could have kept the USER values**
   - **Location**: `src/backend/alembic/versions/0122_account_plans.py:89-104`
   - **Description**: the downgrade restores the fixed defaults 3/20 and drops any limits the admin tuned. The spec accepts this. Seeding the restored columns from `plans WHERE code='USER'` would keep the admin's USER values at no extra cost.
   - **Suggestion**: optional; it can stay as specified.
   - **Fixable**: true

5. **Counted-attendance rule duplicated**
   - **Location**: `src/backend/app/groups/application/organizer_stats.py:64-73`
   - **Description**: the column form of `repository._counted_attendance` is duplicated here, as the work-log notes. The two forms can drift apart.
   - **Suggestion**: add a correlated-column variant beside `_counted_attendance` in `repository.py` (the closed-at column in place of a Python value) and use it from both places.
   - **Fixable**: true

6. **Admin stats request fires for an admin who owns the page**
   - **Location**: `src/frontend/src/features/organization-public/PublicOrganizationPage.tsx:28-29`
   - **Description**: `useAdminOrganizationStats(slug, isAdmin && owner === null)` runs while `useMyOrganization` is still pending. An admin who owns this Organization sends one admin stats request before the owner branch takes over. The result is harmless, only a wasted call.
   - **Suggestion**: also gate on `!myOrganization.loading`, or on the resolved owner state.
   - **Fixable**: true

7. **Plan hint stays stale after a group-create 409**
   - **Location**: `src/frontend/src/features/panel/AppDataContext.tsx:428`
   - **Description**: `[MY_PLAN_KEY]` is invalidated only on success. After a 409 (for example a group created in another tab), „Moje grupy” keeps showing the enabled button until the next mount refetch.
   - **Suggestion**: invalidate `MY_PLAN_KEY` in the `catch` as well.
   - **Fixable**: true

8. **Save status may not be announced**
   - **Location**: `src/frontend/src/features/admin/PlansPage.tsx:233-237`
   - **Description**: the „Zapisano plany.” `role="status"` element is mounted together with its text. Some screen readers do not announce live regions inserted with their content already in place.
   - **Suggestion**: keep an always-mounted `role="status"` container and change only its text.
   - **Fixable**: true

9. **Hard-coded colours on the admin page**
   - **Location**: `src/frontend/src/features/admin/PlansPage.tsx:18-27, 41-56, 201, 214, 234`
   - **Description**: the page uses hex colours and inline style objects rather than design tokens. It mirrors `SettingsPage`, so it is consistent with the admin area.
   - **Suggestion**: no change needed now; possibly a later standards pass.
   - **Fixable**: false

10. **Empty corner header cell**
    - **Location**: `src/frontend/src/features/organization-public/OrganizationStatsPanel.tsx:70`
    - **Description**: the corner cell is an empty `<th scope="col" />`. Some screen readers announce it as a blank header.
    - **Suggestion**: use `<td />`, or a `<th>` with sr-only text such as „Statystyka”.
    - **Fixable**: true

11. **Class-string constants duplicated**
    - **Location**: `SECTION_LABEL` / `FOCUS_RING` in `features/account/AccountPlanSection.tsx:5-6`, `features/organization-public/OrganizationStatsPanel.tsx:6-9` and `features/account/AccountView.tsx`
    - **Description**: the same class strings are copied into 3 or more files, as the work-log flags.
    - **Suggestion**: candidate for a shared `*.ts` style module (standards evolution).
    - **Fixable**: true

12. **Owner stats are readable with an MCP token**
    - **Location**: `src/backend/app/pages/router/account.py:37-46` (`ReadPrincipal` accepts `mcp:read`)
    - **Description**: this follows the spec (row 49), but it is inconsistent with `/api/plans/me` (row 90, login only). See Open Questions.
    - **Suggestion**: if the stats are meant to be login-only, add a row before row 49 for `^/api/organizations/mine/stats$` → `("READ",)` and use `LoginPrincipal`.
    - **Fixable**: true

## Verified correct (no finding)
- **Group-cap transaction** (`circles.py:122-198`):
  - The text, payment and location checks run before the lock.
  - The order is lock → re-check own circle → `_require_group_slot` → `_add_circle` (flush only; `create_party` flushes, `get_or_create_active_group_role` flushes) → leadership → one commit.
  - The idempotent branch commits and keeps `existing` loaded (`expire_on_commit=False`).
  - A refused create has flushed nothing, so no orphan party or group is left.
  - `count_active_led_groups` counts `select(Group.id)` from `group_ids_for(organizer_only=True)`, so it is distinct and covers live groups only.
- **Admin PUT** (`plans/service.py:133-153`):
  - Validation runs before the transaction.
  - It takes `FOR UPDATE` in `code` order, then compares the naive-UTC `updated_at`.
  - On a mismatch it rolls back, then returns 409.
  - A single commit inside `mapped_transaction_conflicts`; `version_id_col` adds a second optimistic guard.
  - An unchanged save writes nothing, and the tokens stay unchanged.
- **Plan resolution**: `plan_code_for` → `get_own_organization` (active OWNER membership). The statement counts match the pins (USER 6 / owner 7, owner stats 5, admin stats 4).
- **Stats SQL**:
  - Built with `join_from` (no comma FROM).
  - The owner is excluded on both the term and the event branch.
  - Withdrawn-after-close attendances are counted.
  - Meeting dates are compared with `clock.local_now()`, and the ledger window with `clock.local_to_utc(since)`; the DST test is present.
  - POINTS and non-FULFILLED reservations are excluded, and swap legs count as 2.
- **Authorization**:
  - Row 92 `^/api/groups$` is anchored and precedes row 27.
  - The router uses `ModerationPrincipal = require_any("ADMIN")`.
  - Rows 89–91 precede the catch-all.
  - Owner stats are owner-only by construction (404 without an Organization).
  - Admin stats are ADMIN-only on the server; the frontend `isAdmin` check is presentation only.
  - `set_personalised_cache_headers` is applied on all three reads.
- **Module boundaries**: `app.plans` imports only `app.core`, `app.db` and itself, and `app.organizations` from `infrastructure/`. `app.organizations` imports neither `groups` nor `scenes` nor `pages`, so there is no cycle.
- **Migration 0122**:
  - `lock_timeout` is set; names are explicit; the seed is in the same revision with the reason documented.
  - The downgrade runs in reverse order with defaults matching 0113 (3, default dropped) and 0119 (20).
  - The round-trip test restores head in `finally`.
- **Frontend data fetching**:
  - The token is in the key for personal reads; `myPlanKey.ts` is a leaf module.
  - Invalidations are awaited (add group, delete group, found Organization, admin save).
  - `extractProblemMessage` errors are passed through verbatim.
  - The app-shaped returns use stable empty fallbacks.
- **Frontend accessibility**:
  - The admin inputs are `type="text" inputMode="numeric" pattern="[0-9]*"`, with `aria-invalid`/`aria-describedby` and a `role="alert"` error.
  - Save is `aria-disabled` with a hint and a handler guard.
  - The group-limit button is `aria-disabled` with `aria-describedby="group-limit-hint"` and a no-op click.
  - Real `<table>`s with `th scope`.
  - The bar is `aria-hidden`, and the at-limit state has a text badge.

## Metrics
- Max function length (feature code): ~95 lines (`PlansEditor` component); backend max ~45 (`create_additional_circle`)
- Max nesting depth: 4 (JSX in `PlansEditor` table)
- Potential vulnerabilities: 0 (1 policy question: `mcp:read` on owner stats)
- N+1 query risks: 0. There is 1 per-row correlated subplan, in the hand-over stats (W1).
- Files analyzed: ~40 (backend ~22, frontend ~18; pre-existing `AccountProfileSection.tsx`, `EditableText.tsx` and the non-feature parts of `AccountView.tsx` excluded)

## Prioritized Recommendations
1. W1: rewrite `recent` in `hand_over_stats.py` as an uncorrelated `Reservation.id IN (…)`. Plan a reservation-id / term-id index follow-up before real data.
2. W2: give the admin variant of the stats panel third-person copy (confirm the Polish wording with the user).
3. Decide whether owner stats should accept `mcp:read` (Info 12).
4. Small hygiene items: rollback before the 409 in `_require_group_slot`, the `lock_owner_party` docstring, invalidating `MY_PLAN_KEY` on a create 409, and gating the admin-owner stats request.
