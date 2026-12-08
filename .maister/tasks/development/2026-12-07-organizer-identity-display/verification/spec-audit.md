# Spec Audit: Organizer identity display (pre-implementation)

## TL;DR
Verdict: **pass-with-concerns** (Mostly Compliant). The spec can be built against the current code. The redirect cannot loop, the new routes fit matrix row `GET ^/api/public/.*$` and the `app/pages` boundary, and every name spot has a working batched lookup path.
Counts: 0 critical, 0 high, 3 medium, 9 low.
The medium issues: a likely import cycle if the new party entry points go in `owner_pages.py`; a "constant statements" success criterion that the browse/mine listing path cannot meet; and a wrong claim that listers without a profile "are skipped as now". Each is a one-line spec fix.

## Key Decisions
- Import-cycle risk rated Medium, not High. Python tolerates a partly initialised `from . import x` cycle, but the spec places the code ambiguously, so a planner could create a fragile cycle.
- The browse/mine statement scope is rated Medium because a success criterion is literally unachievable as written, not because the design is wrong.
- The owner-profile redirect depending on `is_me` is rated Low. The auth layout effect reconciles the session before any child fetch, and the fetch reads the stored token itself.

## Open Questions / Risks
- Should `/<party-id>/event/<id>` and `/<party-id>/group/<gid>/term/<tid>` links of an Organization owner also hop to the slug? The spec redirects only items, meetings, groups and group terms. Today the backend never validates the term/event slug segment, so the old links keep working. Confirm this is intended.
- The new party group endpoints build a full page for an Organization owner only so the client can redirect. This is acceptable (constant statements), but it is wasted work.

---

## Verified claims (evidence)

| Claim | Result | Evidence |
|---|---|---|
| `list_owner_dates(own_only=)` exists; the Organization layout already uses `own_only=True` | OK | `app/pages/application/owner_pages.py:137-189`; `organization_page.py:142-155` |
| Organization items `nearest` and Organization meetings currently use attended dates (the bug R1 fixes) | OK | `owner_pages.py:196` (`list_owner_dates(db, party_id, 1)`), `:338` |
| Party items/meetings return `person_summary` today | OK | `owner_pages.py:280`, `:392` |
| Party items' "nothing listed" 404 comes before any Organization lookup | OK | `owner_pages.py:276-279` |
| `get_own_organization` already exported by the pages `organizations_acl` (no new ACL import) | OK | `app/pages/infrastructure/organizations_acl.py:13-19` |
| `list_owner_public_groups(group_id=)` and `list_group_upcoming_terms` exported by the pages `groups_acl` | OK | `app/pages/infrastructure/groups_acl.py:22,24` |
| Organization group builders hard-code the Organization slug in term paths | OK | `organization_page.py:221` (`term_path(organization.slug, …)`) |
| Matrix row covers the new routes, no new row | OK | `app/core/authorization_matrix.py:60` |
| No route collision with `/api/public/parties/{party_id}/groups…` | OK | the only parties routes are in `app/pages/router/owner_pages.py:49,69,96` |
| A redirect cannot loop | OK | UUID-shaped Organization slugs are reserved (`app/organizations/service.py:48-60`, test `test_owner_items_page.py:300`); `isPartyId` is a strict UUID regex (`routing/paths.ts:86-91`); `/[slug]/page.tsx` sends only UUIDs to `PartyProfilePage`; the Organization pages contain no redirect back to a party; party→org owner resolution (`get_own_organization`) and org→owner resolution (`get_owner_party_id`) read the same OWNER membership with `valid_to IS NULL` (`organizations/service.py:93-152`) |
| `is_me` exception and cache headers | OK | Profile route uses `set_personalised_cache_headers` (`router/owner_pages.py:81`); an anonymous response always has `is_me=false`, so the shared-cache copy can never carry the owner exception; `usePartyProfile` keys on the viewer (`hooks/usePartyProfile.ts:22-25`) |
| N1 `owner_name` and N5 `proposer_display_name` can reuse the existing batched Organization read at +0 | OK | `party_path_prefixes` → `get_own_organizations_by_party_ids` (`swap_offers.py:31-43`), called once in `build_swap_offers` (`:108`) and `my_reservations._build_responses` (`:139`) |
| N4 `counterpart_name` at +0 | OK | `list_party_slugs` already runs over `conversation.owner_party_id` (`messaging/application/conversations.py:214`, `inbox.py:89-91`) and is a single batched statement (`messaging/infrastructure/organizations_acl.py:18-28`); `counterpart` is `item_counterpart(conversation, me)` (`conversations.py:221`, `inbox.py:127`) |
| N2 public: listers resolved in one batched name read; reservers kept separate | OK | `load_reserved_by_names(extra_party_ids=…)` (`term_item_listings.py:796-798`, `reserved_by.py:76-104`) |
| N2 browse/mine: per-lister loop exists | OK | `_resolve_lister_display_names` loops `get_profile_by_party` (`term_item_listings.py:597-606`) |
| N3 source | OK | `load_personal_context` (`reservation_context.py:277-291`), text at `term_item_listings.py:850` |
| Frontend blocks already derive the prefix as `owner.slug ?? owner.party_id` | OK | `OrganizationGroupsList.tsx` (`const slug = owner.slug ?? owner.party_id`), `GroupTermsHero.tsx:56` |
| `OwnerPageHeader` person branch („← Profil”, round initials) exists | OK | `components/shared/OwnerPageHeader.tsx:120-135` |
| „Moje grupy” / „Inne terminy grupy” links use `organizer_slug` = Organization slug, else party id | OK | `GroupsView.tsx:33`, `TermSignUp.tsx:85-86`; `groups/domain/organizer_slug.py:23-42` |
| Redirect pattern exists (`{kind:"redirect"}` + `<Navigate replace>` + `useAppSearch`) | OK | `features/product/itemPageViewState.ts:9,41`, `ItemPage.tsx:9,22,39-40`; `routing/navigation.tsx:124,155` |
| Test lines to rewrite exist and assert today's behaviour | OK | `test_owner_meetings.py:102`, `test_owner_items_page.py:161` (asserts at `:180-183`), `test_party_profile.py:174`, `PartyProfilePage.test.tsx:314`, `partyProfileViewState.test.ts:48-51`, `OwnerMeetingsPage.test.tsx:150`, `OwnerItemsPage.test.tsx:264` |
| `:222` and `:309` use a person without an Organization on a party URL | OK | owners registered as GUEST with no `_organization_slug` (`test_owner_items_page.py:228,312`) |
| Test helpers named in the spec exist | OK | `test_organizer_page.py` (`_organization_slug`, `_circle`, `_term`, `_event`, `_in_days`), `test_event_page.py::_attend`, `test_term_item_listings.py` (`_register`, `_rsvp`, `_create_circle_and_term`); the `tilcq` test founds an Organization for `proposers[0]` (`test_term_item_listings.py:2502-2505`) |
| `organizationGroupsViewState.test.ts` is new | OK | absent from `src/test/` |
| Existing party-items cache-header test stays valid (an Organization owner still gets 200) | OK | `test_reserved_listings.py:413-440` |
| The statement-count tests that pin these paths are relative (1 vs N), not absolute | OK | `test_my_reservations.py:128-146`, `test_conversation_inbox.py:211-219`, `test_term_item_listings.py:2528-2541`, `test_reserved_listings.py:507-521` |

---

## Critical Issues
None.

## Important Gaps

### M1. Where the party group entry points go can create an import cycle
**Spec reference:** "New Components Required": "Two party entry points in `app/pages` (`get_party_groups`, `get_party_group_terms`)". Technical Approach › `owner_pages.py`: "New `get_party_groups(…)` and `get_party_group_terms(…)`: `_account_profile` → helper → shared builders". The builders themselves are extracted in `organization_page.py`.
**Evidence:** `organization_page.py:59` already has `from . import owner_pages`. Putting the party entry points in `owner_pages.py` forces `owner_pages` to import `organization_page` (or its builders), which closes a cycle.
**Category:** Ambiguous / risk. **Severity:** Medium. The spec places the code ambiguously, and the obvious reading gives a cycle that works only by accident of import order.
**Fix:** State that `get_party_groups` / `get_party_group_terms` live in `organization_page.py` next to the shared builders. They call `owner_pages._account_profile` and the new party-owner helper, which keeps the one-way `organization_page → owner_pages` dependency. The routes may stay in `router/owner_pages.py` or move to `router/organization_page.py`; say which.

### M2. "Statement counts stay constant in row count" cannot hold for the browse/mine listings
**Spec reference:** budget table row "browse/mine term listings | 1 + N profiles → 2"; Success Criteria "Statement counts stay constant in row count, and the deltas match the budget table."
**Evidence:** `_build_listing_views` keeps per-row loops outside the lister names: `_resolve_item_display_info` loops per item (`term_item_listings.py:570-594`), and `_resolve_listing_status` runs per preference (`:626`).
**Category:** Incorrect claim / ambiguous scope. **Severity:** Medium. An implementer may try to remove unrelated N+1 loops, or fail verification.
**Fix:** Scope the criterion to "the lister-name part of browse/mine drops from N to 2; the rest of that path is unchanged and not constant". Name the reads that must stay constant: party items, meetings and groups; public term listings; reservations; swap offers; inbox; conversation. For the public term +1, point at `test_reserved_listings.py:507` (1 vs 5 listings) as the pinning test, because `test_public_term.py` has no `count_queries`.

### M3. "Listers without a profile are skipped, as now" is false
**Spec reference:** Technical Approach › `term_item_listings.py`: "`_resolve_lister_display_names`: replace the per-lister loop … Listers without a profile are skipped, as now with `party_names`."
**Evidence:** Today `get_profile_by_party` raises `EntityNotFoundException` (404) for a missing profile (`users/service.py:166-172`, called at `term_item_listings.py:604`). `_build_listing_views` indexes `lister_names[pref.owner_party_id]` (`:639`), so a skipped lister would raise `KeyError` (500). Only the public path skips (`:818`, `if row.owner_party_id in names.party_names`).
**Category:** Incorrect assumption about existing code. **Severity:** Medium. Following the spec literally turns a 404 into a 500.
**Fix:** Specify the behaviour: in `_build_listing_views`, `continue` when `pref.owner_party_id not in lister_names`, mirroring the public path. Or keep the 404 explicitly. Add the case to the browse test if skipping is chosen.

## Minor Discrepancies

### L1. The view-state order wording conflicts with two existing view states
"First match wins: the 404 and error rules as today → redirect → content". In `organizationGroupsViewState.ts` and `groupTermsViewState.ts`, data wins over error (notFound → content → error → loading), so "error before redirect" is not today's order there. **Fix:** state it per module. For the items, meetings and profile views: notFound/error as today, then redirect. For the groups views: notFound → redirect (data loaded) → content → error → loading.

### L2. R8 heading quoting differs from the binding mockup
Spec: „Prowadzisz organizację „{name}””. Mockup `przekierowanie-…html`: "Prowadzisz organizację Rodzinny Grajdołek" (no inner quotes). **Fix:** pick one. The mockup is declared binding.

### L3. TL;DR understates the statement cost
"batched lookups that are already loaded or add one constant statement" is inaccurate: N3 adds +2, and browse adds a constant 2. **Fix:** say "+0 to +2 constant statements".

### L4. Self-contradicting cache sentence
Technical Approach › router: "None of these responses depends on the viewer." Party items and the profile *do* depend on the viewer (reserver names, `is_me`), which is why they use `set_personalised_cache_headers` (`router/owner_pages.py:65,81`). **Fix:** say "the new Organization-first `owner` does not depend on the viewer".

### L5. Wrong function name in the N2 row
`term_item_listings.py::list_public_term_listings` should be `list_public_term_item_listings` (`term_item_listings.py:756`).

### L6. N3 test location unspecified
"(d) N3 the take notification text names the Organization" names no file. `tests/test_personal_pickup.py` already asserts the „ustal szczegóły z” text. **Fix:** name it.

### L7. N3 cost also lands on the PERSONAL propose path
`load_personal_context` is reached through `load_requested_context` for both take and propose (`reservation_context.py:299-300`). The budget table says "personal take +2" only. **Fix:** say take/propose (PERSONAL). Alternatively, resolve the Organization name only where the take message is built.

### L8. The "+2" Organization lookup is an upper bound
`get_own_organization` is the membership read, then `db.get(Organization, …)` (`organizations/service.py:79,110`). That is 1 statement when there is no Organization, and the second may be served by the identity map. **Fix:** note that the count tests must be relative (1 vs N), never absolute, and must not compare an Organization owner against a person without one.

### L9. Stale docs next to the ones R7 fixes
- `app/groups/infrastructure/slug_resolver.py:20-23` (`resolve_organizer_slug`) still says "otherwise a stable hash". This is the same wrong claim R7 fixes in `utils/appHelpers.ts:275-277`.
- `src/frontend/src/api/organizations.ts:150` says `app.groups.schemas.OrganizationGroupTermsResponse`; it lives in `app.pages.schemas`. Both comments in that file also say "of the Organization", which is no longer true for party URLs.

**Fix:** add both to R7.

### L10. The owner-profile redirect relies on a fresh `is_me`
A `replace` redirect is hard for the owner to undo. `usePartyProfile` keys on `useAuth().username` (`hooks/usePartyProfile.ts:22-25`). `AuthProvider` reconciles the session in a layout effect before child fetches (`auth/AuthContext.tsx:95-100`), and the API client reads the stored token at fetch time, so in practice the risk is low. **Fix:** add one `PartyProfilePage.test.tsx` row: the owner (`is_me: true`, `organization` set) never sees `getTestRouter().calls` grow. The spec already keeps the owner on the page, so this only pins it.

### L11. The items redirect test example implies a URL filter that does not exist
"`/<slug>/items?mode…`": the items filter is component state (`OwnerItemsPage.tsx`, `useState<OwnerItemsFilter>("ALL")`), not a query param. **Fix:** use a neutral query (e.g. `?event=e9`, as in `OwnerItemsPage.test.tsx:268`) so nobody adds URL-filter work.

### L12. R5 PRIVATE note
The person group pages exclude PRIVATE groups through `list_owner_public_groups`, which is consistent. No change is needed; this is listed only for completeness.

## Clarification Needed
1. M1: which module and router file should hold `get_party_groups` / `get_party_group_terms`?
2. M3: when a lister's profile is missing on the browse/mine path, should the row be skipped or should the read 404 as today?
3. L2: should the R8 heading quote the Organization name?
4. Open question above: should term and event links under a party prefix also redirect? The spec scope says no; confirm.

## Extra Features
None. The spec adds no response fields, modules or entry points beyond the requirements (`requirements.md` FR1–FR6 and the three approved additions, R1, R8 and R9, are all covered).

## Recommendations
1. Amend the spec for M1–M3 (three one-line edits), then hand it to planning.
2. Fold L1, L3–L7, L9 and L11 into the spec text. They are wording or reference fixes.
3. Keep the test plan as written, plus the `is_me` no-redirect row (L10) and a pointer to `test_reserved_listings.py:507` for the public term +1.
