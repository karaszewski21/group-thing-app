# Code Review Report

**Date**: 2026-12-07
**Path**: task `2026-12-07-organizer-identity-display` (backend `app/pages`, `app/groups`, `app/messaging` changes; frontend owner-page view states, pages, hooks, API; new `tests/test_party_groups.py`, `src/test/organizationGroupsViewState.test.ts`)
**Scope**: all (quality, security, performance, best practices), with the requested focus areas
**Status**: ✅ Clean (no critical issues, no warnings; 7 informational notes)

## TL;DR

- The Organization-first owner rule is right and consistent. `party_owner_summary`, `_organization_link`, `get_own_organizations_by_party_ids` and the reverse `get_owner_party_id` all use the same predicate: an active OWNER membership with `valid_to IS NULL`. When ownership ends, party URLs go back to the person, the Organization URL returns 404, and nothing loops. The suspended-ownership fallback is tested for items, meetings and groups.
- The client redirects cannot loop and are not open redirects. They fire only when the view has no Organization read, which means a party-id URL. The target is a server-issued Organization slug, slugified and non-null, plus `useAppSearch()`, which is always `""` or `"?…"`.
- Cache headers are correct. The profile keeps `set_personalised_cache_headers`, so `is_me` (the owner exemption) only ever comes back under `private, no-store`. Anonymous shared-cache copies always have `is_me=false` and so redirect, which is correct. The new party group routes and party meetings carry no viewer data and send `PUBLIC_CACHE_CONTROL` on success only; 404s send no cache header, and tests assert both.
- 404 comes before redirect everywhere. The backend 404s (unknown party, party without an account, foreign or private or malformed group) are raised before any owner slug is returned, and every view state checks `notFound` first.
- There are no N+1 regressions. Every changed read adds a fixed +0 to +2 statements: the lister-name loop in `term_item_listings` was replaced by 2 batched statements, and there are statement-count tests for the new routes.
- Module boundaries hold. `app/pages` reaches organizations only through `infrastructure/organizations_acl.py`, and the boundary tests are green.

## Key Decisions

- I reviewed only this task's changes. The pre-existing skeleton work (`OwnerPageHeader.tsx`, frames) and the HeroBlock/DesignSheet in-place editing are excluded, as instructed.
- I graded findings against the spec. Behaviour the spec explicitly accepts is not reported as a defect: redirecting the owner on items, meetings and groups (I2); the ~60 s `s-maxage` delay; the wasted page build before a redirect; no server redirect or SEO handling; attended dates no longer public for Organization owners.
- I did not re-run the test suites. `verification/test-suite-results.md` reports backend 2325/2326 (1 pre-existing stale migration test) and frontend 26 failures, all on the 11-file baseline.

## Open Questions / Risks

- **`get_own_organization` uses `scalar_one_or_none()`.** The partial unique index allows one active membership per `from_role_id`, not per party. If a party ever had two OWNER roles, each with an active membership, every party items, meetings or groups page and the public circle view would return 500 (`MultipleResultsFound`). The reverse lookup `get_owner_party_id` explicitly tolerates duplicates ("earliest wins rather than a 500"), and the batched `get_own_organizations_by_party_ids` silently picks one. This is pre-existing, but this task puts the function on several more public paths. Is role creation guaranteed idempotent per party?
- **The person profile payload is still served publicly** (bio, media, dates the person attends) for a person who owns an Organization; only the client redirects. This matches the spec (R2/R4, the profile is public by design), but it contradicts the spec's statement that attended dates are "no longer public anywhere" for an Organization owner. The data is still in the `GET /api/public/parties/{id}` JSON, through `nearest` and the profile's dates. Confirm this is acceptable.

## Summary
- **Critical**: 0 issues
- **Warnings**: 0 issues
- **Info**: 7 issues

## Critical Issues

None.

## Warnings

None.

## Informational

### I-1: Attended dates are still in the public profile JSON for Organization owners
- **Location**: `src/backend/app/pages/application/owner_pages.py:347` (`get_party_profile` → `get_owner_nearest(db, party_id)` without `own_only`); profile dates
- **Description**: For a person who owns an Organization, visitors are redirected on the client. The API response still contains their dates in the not-own-only form, including dates they only attend, under a public `s-maxage=60` header for anonymous callers. The spec's risk note ("no longer public anywhere") holds only for the rendered UI.
- **Suggestion**: If the intent is "not public", pass `own_only=organization is not None` for non-`is_me` viewers. Otherwise, reword the spec and architecture risk note to "not shown".

### I-2: `get_own_organization` 500s on duplicate active OWNER roles, now on more public paths
- **Location**: `src/backend/app/organizations/service.py:97-107` (called from `owner_pages.party_owner_summary`, `_organization_link`, `public_view`, `reservation_context.load_personal_context`)
- **Description**: `scalar_one_or_none()` raises when a party has two active OWNER memberships through two roles. Uniqueness is enforced per role, not per party. This is pre-existing, but its reach grows with this task.
- **Suggestion**: Order by `created_at, id` with `limit(1)`, mirroring `get_owner_party_id`, or confirm a per-party guarantee.

### I-3: Pages application reaches into a private helper of another application module
- **Location**: `src/backend/app/pages/application/organization_page.py` (`_party_owner` → `owner_pages._account_profile`)
- **Description**: A cross-module call to a leading-underscore function, which the handoff design accepted. It works and stays inside `app/pages`, but the name says "private".
- **Suggestion**: Rename it to `account_profile` (public) when next touched.

### I-4: The items route uses a different profile gate from the meetings and groups routes
- **Location**: `src/backend/app/pages/application/owner_pages.py:301` (`get_party_owner_items` uses `users_acl.get_profile_by_party`); compare `_account_profile` used by meetings and groups
- **Description**: For a family member without an account who has listed items, `/<party-id>/items` answers 200 while meetings and groups answer 404. This is pre-existing and not a redirect issue, because such a party never owns an Organization, but the 404 rules for the party routes are not uniform.
- **Suggestion**: Consider `_account_profile` for items too, in a follow-up (behaviour change; check the existing tests).

### I-5: The personal pickup context loads the owner profile even when the Organization name wins
- **Location**: `src/backend/app/groups/application/reservation_context.py:287-291`
- **Description**: `get_profile_by_party` runs unconditionally, then `get_own_organization` (2 statements). When the owner has an Organization, the profile read is unused apart from its implicit 404. That is +2 constant statements on the take path: small and bounded.
- **Suggestion**: Optional: look up the Organization first and read the profile only in the fallback, as `public_view` now does.

### I-6: The messaging ACL function name no longer matches what it returns
- **Location**: `src/backend/app/messaging/infrastructure/organizations_acl.py:24` (`list_party_slugs` → `dict[UUID, PartyLabel]`)
- **Description**: It now returns the slug plus the Organization name. The groups side renamed its twin to `party_public_refs`, but messaging kept the old name (the work log says this was deliberate).
- **Suggestion**: Rename it to `list_party_labels` when convenient. `PartyLabel` (messaging) and `PartyRef` (groups) are parallel structures, which is acceptable under the per-module ACL rule.

### I-7: The public term listing still reads the person name eagerly as the fallback
- **Location**: `src/backend/app/groups/application/term_item_listings.py:822-824` (`organization_names.get(owner, names.party_names[owner])`)
- **Description**: The default argument is evaluated even when an Organization name exists, so a lister with an Organization but no profile entry would still `KeyError`. This matches the previous behaviour (no regression), and `_build_listing_views` now skips profile-less listers.
- **Suggestion**: Optional: `organization_names.get(owner) or names.party_names[owner]`, or skip as `_build_listing_views` does.

## Focus-area verification (no findings)

| Area | Result |
|---|---|
| Organization-first resolution | `party_owner_summary` is Organization name + slug when an active OWNER membership exists, else `person_summary`. `own_only` is threaded exactly when `owner.slug is not None`. Organization URLs always use `own_only=True` (items nearest, meetings, layouts lines 144/155). |
| Fallback when OWNER ends | `valid_to` set → `get_own_organization` returns None → person owner, all dates. The Organization slug URL → `get_owner_party_id` None → 404. Both directions agree. Tested (`test_getPartyGroupsAndTerms_suspendedOwnership_…`, plus G1 items/meetings tests). |
| Redirect loops | A redirect needs `organization === null` (a party-id URL by `isPartyId`). Organization URLs never redirect. A UUID-shaped Organization slug would 404 as a party, not loop. |
| Open redirect | Targets are `/${slug}/items|meetings`, `organizationGroupsPath(slug)`, `groupTermsPath(slug, groupId)` and `/${organization.slug}`. The slug is server-generated (`slugify`, `NOT NULL UNIQUE`), `search` is `""` or `"?…"` (`routing/navigation.tsx:155`), and `groupId` was already validated as a UUID by the backend before a slug is returned. |
| Cache headers | Party items/profile: `set_personalised_cache_headers` (unchanged). Party meetings and the new party groups/terms: `PUBLIC_CACHE_CONTROL` on success only, none on 404 (tested). `is_me` exists only in private responses. |
| 404 before redirect | Backend: `_account_profile` / `get_profile_by_party` and the group-ownership check run before the owner is returned. Frontend: `notFound` is checked first in all five view states. Party items: an Organization owner gets 200 even with nothing listed (spec R2); a person without an Organization keeps the 404. |
| PUBLIC route authorization | The two new routes are `GET /api/public/parties/{id}/groups[/{gid}/terms]` and match the existing `GET ^/api/public/` PUBLIC row; no new matrix row is needed. Path params are typed `uuid.UUID` (malformed → 400, tested). |
| Statement counts / N+1 | Party items/meetings/groups: +2 constant (Organization lookup). The lister-name loop became 2 batched statements. Public listings: +1. Reservations/swap offers/inbox: +0 (same batched lookup, richer row). `_to_response`: −1 when the owner has an Organization. `count_queries` tests exist for both new routes. The pre-existing per-preference `_resolve_listing_status` loop in `_build_listing_views` is untouched. |
| Module boundaries | `app/pages` → `organizations_acl` / `users_acl` / `groups_acl` only. Groups and messaging use their own `organizations_acl`. Boundary tests are green per the work log. |
| Frontend query keys | `[ORGANIZATION_GROUPS_KEY, owner]` and `[ORGANIZATION_GROUP_TERMS_KEY, owner, groupId]` keep the prefix first, so the prefix resets in `*RouteStates.tsx` and `invalidateSceneQueries` still match. |

## Metrics
- Max function length (changed code): ~45 lines (`term_item_listings.list_public_term_item_listings`, pre-existing size)
- Max nesting depth: 3 levels
- Potential vulnerabilities: 0 (no open redirect, no auth gap, no personalised data under a shared cache)
- N+1 query risks: 0 introduced (1 removed)

## Prioritized Recommendations
1. Decide on I-1: either pass `own_only` for visitors on the profile of an Organization owner, or reword the "no longer public" risk note.
2. Harden `get_own_organization` against duplicate active OWNER roles (I-2), since it now backs several more public pages.
3. Optional tidy-ups: make `_account_profile` public (I-3), make the items 404 gate uniform (I-4), order the lookups in the personal context (I-5), rename the messaging ACL function (I-6), use a lazy fallback in the public listing (I-7).
