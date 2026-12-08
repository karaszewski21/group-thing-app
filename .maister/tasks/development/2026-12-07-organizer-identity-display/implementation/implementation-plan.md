# Implementation Plan: Organizer identity display

## TL;DR
8 task groups, 53 steps, about 41–51 focused tests. Four backend groups come first: (1) owner pages with own-only dates and an Organization-first owner, (2) new party group endpoints, which depend on 1, (3) name spots in groups, and (4) name spots in messaging. Groups 3 and 4 are independent of 1 and 2. Two frontend groups follow: (5) redirects on items, meetings and profile, and (6) person group pages with their redirects. They code against the binding spec contract and mock the API. (7) docs and comments, then (8) test review and the lint/type baseline check close the plan. Commit steps are left out (user decision).

## Key Decisions
- **Backend is split along module boundaries.** `app/pages` gets groups 1 and 2, `app/groups` gets group 3, and `app/messaging` gets group 4. Each group then owns a disjoint file set, and the `app/pages` boundary test stays the concern of groups 1 and 2 only.
- **Group 2 depends on group 1.** Group 1 adds the party-owner helper in `owner_pages.py` that the new party group builders in `organization_page.py` call. That keeps the dependency one-way (`organization_page → owner_pages`).
- **Frontend groups 5 and 6 do not depend on backend groups.** The endpoint paths and response types are fixed in the spec and reuse the existing types, and frontend tests mock `src/api/*`. End-to-end consistency is checked in group 8.
- **The frontend is split by page family.** Group 5 covers items, meetings and profile, whose view states only gain `redirect`. Group 6 covers the group pages, which also gain a party branch, new API functions and `OwnerRef` hooks. They share no files.
- **Comment fixes go to the group that already touches each file.** Group 7 only handles files no other group edits: `architecture.md`, `groups/schemas.py`, `slug_resolver.py` and `appHelpers.ts`.
- **The uncommitted work already done is kept.** That covers `public_view.py::organizer_display_name` and its test in `test_public_term.py`, plus the skeleton edits in `OwnerPageHeader.tsx`, `GroupTermsFrame.tsx`, `OwnerMeetingsSkeleton.tsx`, `OrganizationGroupsFrame.tsx` and `PartyProfileSkeleton.tsx`. Groups append to these files and never revert them. `OwnerPageHeaderSkeleton` is reused for the redirect states.

## Open Questions / Risks
- The total test count (~41–51) is above the usual 16–34. The spec's test list is binding, and the feature spans 3 backend modules and 5 pages. Each group stays within 2–8 tests.
- `test_public_term.py` already holds uncommitted changes (the `organizer_display_name` test). Group 3 must append, not overwrite.
- `invalidateSceneQueries.ts` and the retry resets in `*RouteStates.tsx` match on the key **prefix**. Group 6 must keep `ORGANIZATION_GROUPS_KEY` / `ORGANIZATION_GROUP_TERMS_KEY` as the first key element, or scene edits stop refreshing group pages.
- Known baselines (mypy 15, ruff 34, eslint 39, vitest 49 failures in 11 files) must not grow. Group 8 compares against them.
- Configuration rule for every executor: never print secret values. No `env`/`printenv`/`cat .env` dumps; check presence only.

## Overview
Total Steps: 53
Task Groups: 8
Expected Tests: ~41–51 (G1 6, G2 8, G3 8, G4 3, G5 8, G6 8, G7 0, G8 up to 10)

## Implementation Steps

### Task Group 1: Backend owner pages: own-only dates and Organization-first owner
**Dependencies:** None
**Files to Modify:** src/backend/app/pages/application/owner_pages.py, src/backend/tests/test_owner_meetings.py, src/backend/tests/test_owner_items_page.py
**Estimated Steps:** 7

- [x] 1.0 Complete owner pages layer (R1, R2, R7 owner_pages docstrings)
  - [x] 1.1 Write 6 focused tests (rewrite and add)
    - Rewrite `test_owner_meetings.py:102` `test_getPartyMeetings_organizationOwner_staysThePerson` into `…_isTheOrganization`. Assert `owner == {party_id, display_name: org name, slug: org slug}` (exact `OWNER_KEYS`).
    - Rewrite `test_owner_items_page.py:161`. The party URL of an Organization owner returns the Organization owner. Add: an Organization owner with nothing listed gets 200 with the Organization owner. A guest (no Organization) with nothing listed still gets 404. Check that the attended-nearest tests at `:222` and `:309` use a person **without** an Organization on the party URL.
    - Add (a): `/organizers/{slug}/meetings` and the `/organizers/{slug}/items` `nearest` exclude a foreign term the owner RSVPs to (`_rsvp`/RSVP helper) and a foreign event they attend (`test_event_page.py::_attend`). The same dates still appear on `/parties/{id}/meetings` for a person without an Organization.
    - Add (b): suspended fallback. Set the OWNER membership `valid_to` via SQL + `await db_session.commit()`; then party items and meetings return the person with `slug` null.
    - Keep or extend the existing `count_queries` tests relative (1 vs N rows), and never compare an Organization owner with a person without one.
    - Dates from `clock.local_now()`, categories via `leaf_category_ids` per test.
  - [x] 1.2 Thread `own_only: bool` through `get_owner_nearest`, `_build_page` and `_list_owner_meetings`, down to `list_owner_dates(own_only=)`
    - `get_organization_owner_items` / `get_organization_owner_meetings` pass `True`
    - `get_party_profile` keeps `False` (I6, its `nearest` is unchanged)
  - [x] 1.3 Add the party-owner helper (e.g. `party_owner_summary(db, profile) -> OwnerSummaryResponse`)
    - `organizations_acl.get_own_organization(profile.party_id)` → `{party_id, display_name: org.name, slug: org.slug}`, else `{party_id, display_name: profile name, slug: None}`
    - Reuse the rule of `groups/application/owner_items.py::owner_summary`, but do not import it (pages boundary). Use only the already-imported `organizations_acl`/`users_acl`/`groups_acl`.
    - Make it importable by `organization_page.py` (group 2). `owner_pages.py` must NOT import `organization_page`.
  - [x] 1.4 `get_party_owner_items`: profile (404) → Organization lookup → counts → 404 only if nothing is listed **and** there is no Organization → `_build_page(owner=helper result, own_only=owner.slug is not None)`
  - [x] 1.5 `get_party_owner_meetings`: `_account_profile` → helper → `_list_owner_meetings(own_only=owner.slug is not None)`
  - [x] 1.6 R7 comments: update the module docstring of `owner_pages.py` (party URLs answer with the Organization-first owner, own-only dates on Organization URLs) and the `person_summary` docstring (now used only by the profile)
  - [x] 1.7 Ensure the owner-pages tests pass
    - `uv run --no-sync python -m pytest tests/test_owner_meetings.py tests/test_owner_items_page.py tests/test_party_profile.py tests/test_module_boundaries.py` from `src/backend`
    - Run only these files, not the whole suite

**Acceptance Criteria:**
- The 6 new or rewritten tests pass, and `test_party_profile.py` (unchanged backend) plus the boundary test stay green.
- Organization URLs never list a date the owner only attends. Party URLs of a person without an Organization still do.
- Party items and meetings of an Organization owner return the Organization owner (200 even with nothing listed). Statement counts stay constant in row count (≤ +2).

---

### Task Group 2: Backend party group endpoints
**Dependencies:** 1
**Files to Modify:** src/backend/app/pages/application/organization_page.py, src/backend/app/pages/router/owner_pages.py, src/backend/app/pages/schemas.py, src/backend/tests/test_party_groups.py (new)
**Estimated Steps:** 7

- [x] 2.0 Complete the party group reads (R3, R7 pages schema and router docstrings)
  - [x] 2.1 Write 8 focused tests in new `tests/test_party_groups.py` (helpers imported from `tests/test_organizer_page.py`: `_organization_slug`, `_circle`, `_term`, `_in_days`)
    - A person without an Organization: `GET /api/public/parties/{id}/groups` returns PUBLIC non-deleted groups newest first, with `owner.slug` null and exact key sets (owner, card)
    - The person's group terms: exact key sets (`{owner, group, description, terms}`), term `path` == `/<party-id>/group/<gid>/term/<tid>`
    - A person with an Organization: `owner.slug` == org slug on both reads
    - 404 for an unknown party, an Organization's own party, and an account-less family member (parametrize)
    - Group terms 404 for a PRIVATE group and a foreign group; a malformed `group_id` gives 400
    - A person with no groups gets 200 with an empty `groups`
    - `Cache-Control == PUBLIC_CACHE_CONTROL` on both routes
    - `count_queries`: constant statements for 1 vs N groups and for 1 vs N terms (relative)
  - [x] 2.2 In `organization_page.py`, extract owner-keyed builders from `get_organization_groups` / `get_organization_group_terms`
    - They take an `OwnerSummaryResponse` and use `owner.slug or str(owner.party_id)` as the `term_path` prefix
    - The two Organization functions keep their signatures and behaviour (existing `test_organizer_page.py` tests stay green)
  - [x] 2.3 Add `get_party_groups(db, party_id, storage)` and `get_party_group_terms(db, party_id, group_id, storage)` in `organization_page.py`
    - `owner_pages._account_profile` (404) → the group 1 party-owner helper → shared builders
    - Group not among the party's PUBLIC non-deleted groups → `EntityNotFoundException` (404)
    - Reuse `groups_acl.list_owner_public_groups(group_id=)`, `list_group_upcoming_terms`, `_group_tile`, `ORGANIZATION_GROUPS_LIMIT`. No new queries or ACL imports.
  - [x] 2.4 In `router/owner_pages.py`, add `GET /api/public/parties/{party_id}/groups` (`response_model=OrganizationGroupsResponse`) and `GET /api/public/parties/{party_id}/groups/{group_id}/terms` (`OrganizationGroupTermsResponse`, `group_id: uuid.UUID`)
    - Set `Cache-Control: PUBLIC_CACHE_CONTROL` on success only
    - No new authorization matrix row (covered by `GET ^/api/public/.*$`)
  - [x] 2.5 R7: fix the garbled `get_party_owner_items` docstring in `router/owner_pages.py`. In `pages/schemas.py`, have the `OwnerMeetingsResponse`, `OrganizationGroupsResponse` and `OrganizationGroupTermsResponse` docstrings mention the party URLs and the Organization-first `owner`.
  - [x] 2.6 Confirm the cycle-free import direction (`organization_page → owner_pages` only) and the boundary guard
  - [x] 2.7 Ensure the party-groups tests pass
    - `uv run --no-sync python -m pytest tests/test_party_groups.py tests/test_organizer_page.py tests/test_module_boundaries.py tests/test_domain_clock_guard.py`

**Acceptance Criteria:**
- The 8 tests in `test_party_groups.py` pass, and the existing Organization group tests are unchanged and green.
- Both routes are PUBLIC with the plain public cache header and reuse the existing response models with no new fields.
- Statement budget: groups = profile 1 + Organization ≤2 + groups 1; group terms = profile 1 + Organization ≤2 + group 1 + terms 1 + places ≤1, constant in row count.

---

### Task Group 3: Backend name spots in groups (N1, N2, N3, N5)
**Dependencies:** None
**Files to Modify:** src/backend/app/groups/application/swap_offers.py, src/backend/app/groups/application/my_reservations.py, src/backend/app/groups/application/term_item_listings.py, src/backend/app/groups/application/reservation_context.py, src/backend/tests/test_my_reservations.py, src/backend/tests/test_public_term.py, src/backend/tests/test_term_item_listings.py, src/backend/tests/test_personal_pickup.py, src/backend/tests/test_event_page.py
**Visual References:**
- mockup: analysis/design-context/mockups/nazwy-wystawiasz-organizacja-go-osoba-przed-po.html
  element: component:name-spots
  locator: the before/after cards for „Moje rezerwacje — od …”, the term item list „wystawia …”, „ustal szczegóły z … na czacie”, the swap proposer, and the „Gość na liście uczestników” card
  acceptance: N1 `owner_name`, N2 `lister_display_name`, N3 `owner_display_name` and N5 `proposer_display_name` show the Organization name when the owner or lister has an active Organization, else the profile name. Reserver `by_name`, attendees, guardians, pledgers and `claimed_by_name` stay the person. Frontend components are unchanged.
**Estimated Steps:** 8

- [x] 3.0 Complete the groups name spots (R6 N1/N2/N3/N5)
  - [x] 3.1 Write 8 focused tests (the owner or lister founds an Organization in each)
    - N1 `test_my_reservations.py`: `owner_name` == Organization name; existing count test unchanged
    - N2 `test_public_term.py` (append, keep the uncommitted `organizer_display_name` test): `lister_display_name` == Organization name, while a logged-in viewer's `reservation.by_name` stays the person
    - N2 `test_term_item_listings.py`: the browse/mine list `lister_display_name` == Organization name
    - N2 `test_term_item_listings.py`: a lister without a profile is skipped, and the response is 200, never a 500
    - N3 `test_personal_pickup.py`: the take notification text „…ustal szczegóły z {org name} na czacie”
    - N5 `test_term_item_listings.py`: extend the `tilcq` test, where `proposers[0]` founds an Organization, so `proposer_display_name` == Organization name
    - Suspended fallback: after the OWNER membership `valid_to` is set by SQL, N1 and N2 show the profile name again
    - (e) `test_event_page.py`: an event attendee who owns an Organization keeps the profile name on the event page
  - [x] 3.2 `swap_offers.py`: turn `party_path_prefixes` into a batched `party_public_refs` returning `{party_id: (prefix, org_name | None)}` in one statement, as today. Update every caller. Fix the module docstring (`:9`): proposer names are Organization-first.
  - [x] 3.3 `build_swap_offers`: `proposer_display_name` = Organization name, else the profile name (N5). `my_reservations._build_responses`: `owner_name` = Organization name, else the profile name (N1). +0 statements.
  - [x] 3.4 `term_item_listings.list_public_term_item_listings`: one batched `organizations_acl.get_own_organizations_by_party_ids` over the listers (+1), overriding only the lister names. `load_reserved_by_names` is untouched.
  - [x] 3.5 `_resolve_lister_display_names`: replace the per-lister loop with `repository.list_profile_names_by_party_ids` + the batched Organization lookup (2 statements). `_build_listing_views` `continue`s when `pref.owner_party_id` is missing from the names (mirrors `:818`, never a `KeyError`). Leave `_resolve_item_display_info` / `_resolve_listing_status` as they are.
  - [x] 3.6 `reservation_context.load_personal_context`: `owner_display_name` = `organizations_acl.get_own_organization(owner_party_id).name`, else the profile name (N3; ≤ +2 on the PERSONAL take and propose paths)
  - [x] 3.7 Check that the statement-count tests hold: `test_reserved_listings.py:507` (public term +1, 1 vs 5 listings), plus the reservations and swap-offers counts unchanged and relative
  - [x] 3.8 Ensure the name-spot tests pass
    - `uv run --no-sync python -m pytest tests/test_my_reservations.py tests/test_public_term.py tests/test_term_item_listings.py tests/test_personal_pickup.py tests/test_event_page.py tests/test_reserved_listings.py`

**Acceptance Criteria:**
- The 8 tests pass, and the existing count tests stay equal (public term +1 pinned at `test_reserved_listings.py:507`).
- Lister names on browse/mine drop from N to 2 statements, and a profile-less lister is skipped with a 200.
- Reservers, attendees and pledgers stay persons, and each N spot matches its `acceptance` above.

---

### Task Group 4: Backend name spot in messaging (N4)
**Dependencies:** None
**Files to Modify:** src/backend/app/messaging/infrastructure/organizations_acl.py, src/backend/app/messaging/application/conversations.py, src/backend/app/messaging/application/inbox.py, src/backend/tests/test_item_conversations.py, src/backend/tests/test_conversation_inbox.py
**Visual References:**
- mockup: analysis/design-context/mockups/nazwy-wystawiasz-organizacja-go-osoba-przed-po.html
  element: component:name-spots
  locator: the „Rozmowa z: …” item chat header card (thread + inbox row)
  acceptance: `counterpart_name` = Organization name only when the counterpart is `conversation.owner_party_id`. The owner's view of an asker shows the asker's profile name even when the asker owns an Organization. `sender_name` and `LastMessage.sender_name` stay the person.
**Estimated Steps:** 5

- [x] 4.0 Complete the messaging name spot (R6 N4)
  - [x] 4.1 Write 3 focused tests
    - `test_item_conversations.py`: the asker's view `counterpart_name` == the owner's Organization name; the message `sender_name` stays the person
    - `test_item_conversations.py`: the owner's view `counterpart_name` == the asker's profile name although the asker owns an Organization
    - `test_conversation_inbox.py`: the inbox row `counterpart_name` == Organization name for the asker, and `last_message.sender_name` stays the person; the existing inbox count test stays equal
  - [x] 4.2 `messaging/infrastructure/organizations_acl.py::list_party_slugs` also returns each party's Organization name (one statement, as today). Update its callers' unpacking.
  - [x] 4.3 `conversations._to_response` and `inbox._load_labels`/`_to_row`: use the Organization name for `counterpart_name` only when the counterpart is `conversation.owner_party_id`, else the chat profile name. `sender_name` is untouched (+0 statements).
  - [x] 4.4 Check that the existing messaging tests around `list_party_slugs` (link prefixes) still pass
  - [x] 4.5 Ensure the messaging tests pass
    - `uv run --no-sync python -m pytest tests/test_item_conversations.py tests/test_conversation_inbox.py tests/test_event_conversations.py tests/test_group_term_conversations.py`

**Acceptance Criteria:**
- The 3 tests pass, and the inbox and conversation statement counts are unchanged.
- N4 matches its `acceptance` above. Event and group-term conversations are unaffected.

---

### Task Group 5: Frontend redirects on items, meetings and profile
**Dependencies:** None (codes against the spec contract; API mocked)
**Files to Modify:** src/frontend/src/features/items/ownerItemsViewState.ts, src/frontend/src/features/items/OwnerItemsPage.tsx, src/frontend/src/features/meetings/ownerMeetingsViewState.ts, src/frontend/src/features/meetings/OwnerMeetingsPage.tsx, src/frontend/src/features/profile-public/partyProfileViewState.ts, src/frontend/src/features/profile-public/PartyProfilePage.tsx, src/frontend/src/features/profile-public/blocks/ProfileOrganizerInvite.tsx, src/frontend/src/api/ownerItems.ts, src/frontend/src/test/ownerItemsViewState.test.ts, src/frontend/src/test/ownerMeetingsViewState.test.ts, src/frontend/src/test/partyProfileViewState.test.ts, src/frontend/src/test/OwnerItemsPage.test.tsx, src/frontend/src/test/OwnerMeetingsPage.test.tsx, src/frontend/src/test/PartyProfilePage.test.tsx
**Visual References:**
- mockup: analysis/design-context/mockups/przekierowanie-osoby-z-organizacj-i-wyj-tek-w-a-ciciela.html
  element: screen:redirect-states
  locator: the redirect frames for `/<party-id>`, `/<party-id>/items` and `/<party-id>/meetings` (skeleton while hopping), the Organization meetings frame (own dates only), and the owner frame (`ProfileOwnerPage` with the Organization card)
  acceptance: while redirecting, the page's existing skeleton (`OwnerItemsSkeleton`, `OwnerMeetingsSkeleton`, `PartyProfileSkeleton`) renders with `aria-busy` and „Wczytywanie…”, and no new UI. The hop uses `replace` and keeps `?query`. The owner on their own `/<party-id>` is never redirected and sees the heading „Prowadzisz organizację {name}” (no inner quotes), the body „Odwiedzający ten adres trafiają na stronę organizacji.” and the link „Przejdź do strony organizacji” → `/<slug>`. The invite to found an Organization (no Organization) is unchanged.
**Estimated Steps:** 8

- [x] 5.0 Complete the items, meetings and profile redirects (R4, R8, R7 frontend comments)
  - [x] 5.1 Write 8 focused tests (`it.each` rows counted as one test per file)
    - `ownerItemsViewState.test.ts`: rows for a party URL with `owner.slug` → `{kind:"redirect", to:"/<slug>/items?event=e9"}`, a party URL with slug null → content, an Organization URL → never redirect, and 404/error still winning before redirect
    - `ownerMeetingsViewState.test.ts`: the same rows for `/<slug>/meetings?x=1`
    - `partyProfileViewState.test.ts:48`: rewrite „Organization owner keeps their profile” into two rows. `is_me` keeps the content; a visitor gets `{kind:"redirect", to:"/akademia-orlik?…"}`
    - `OwnerItemsPage.test.tsx` (keep the `:264` slug-null case): a party URL with `owner.slug` ends at `/<slug>/items?event=e9` via `replace` (`getTestLocation`); an Organization URL never redirects
    - `OwnerMeetingsPage.test.tsx` (keep the `:150` case): a party URL redirects to `/<slug>/meetings?x=1`; an Organization URL never redirects
    - `PartyProfilePage.test.tsx:314`: the owner stays and sees the R8 heading, body and link
    - `PartyProfilePage.test.tsx`: a visitor ends at `/akademia-orlik?…`
    - `PartyProfilePage.test.tsx`: the owner (`is_me: true`, `organization` set) is never redirected (`getTestRouter().calls` does not grow)
    - Fully typed fixtures, no `as` casts. `vi.mock` factories with `vi.resetAllMocks()` in `beforeEach`.
  - [x] 5.2 `ownerItemsViewState.ts` / `ownerMeetingsViewState.ts`: add `{ kind: "redirect"; to: string }` and a `search: string` input. Order: notFound and error as today → redirect (`organization === null` party URL and `data.owner.slug !== null`) → content.
  - [x] 5.3 `partyProfileViewState.ts`: add `search` and the `redirect` kind (`data.organization && !data.is_me` → `"/" + slug + search`) after notFound/error, before content. Update the docstring: visitors are redirected to an owned Organization, and the owner keeps the editor.
  - [x] 5.4 `OwnerItemsPage.tsx` / `OwnerMeetingsPage.tsx`: pass `useAppSearch()`. `case "redirect"`: the existing skeleton followed by `<Navigate to={view.to} replace />` from `routing/navigation.tsx` (the `ItemPage.tsx` pattern).
  - [x] 5.5 `PartyProfilePage.tsx`: pass `useAppSearch()`, add `case "redirect"` → `PartyProfileSkeleton` + `<Navigate replace>`, and keep `useMyProfile` enabled only for `is_me` content. Update the docstring.
  - [x] 5.6 `ProfileOrganizerInvite.tsx`: the R8 copy when `organization` is set, with the link through the routing facade `Link`
  - [x] 5.7 `api/ownerItems.ts:127`: the comment becomes true. Document the Organization-first `owner` on `OwnerItemsPageResponse.owner` (party URLs return the Organization when the person owns one, which is the redirect signal).
  - [x] 5.8 Ensure the group's tests pass
    - `npx vitest run src/test/ownerItemsViewState.test.ts src/test/ownerMeetingsViewState.test.ts src/test/partyProfileViewState.test.ts src/test/OwnerItemsPage.test.tsx src/test/OwnerMeetingsPage.test.tsx src/test/PartyProfilePage.test.tsx src/test/ssrSafety.test.tsx` from `src/frontend`
    - `npx eslint` on the changed files

**Acceptance Criteria:**
- The 8 tests pass, and the `ssrSafety` test stays green (`Navigate` runs in an effect).
- Redirects only start from party-id URLs (no loops), use `replace` and keep the query.
- The implementation matches each `acceptance` criterion of `screen:redirect-states` declared above.

---

### Task Group 6: Frontend person group pages
**Dependencies:** None (codes against the spec contract; API mocked)
**Files to Modify:** src/frontend/src/api/organizations.ts, src/frontend/src/hooks/useOrganizationGroups.ts, src/frontend/src/hooks/useOrganizationGroupTerms.ts, src/frontend/src/features/organization-groups/organizationGroupsViewState.ts, src/frontend/src/features/organization-groups/OrganizationGroupsPage.tsx, src/frontend/src/features/organization-groups/OrganizationGroupsRouteStates.tsx, src/frontend/src/features/organization-groups/OrganizationGroupsContext.ts, src/frontend/src/features/group-terms/groupTermsViewState.ts, src/frontend/src/features/group-terms/GroupTermsPage.tsx, src/frontend/src/features/group-terms/GroupTermsRouteStates.tsx, src/frontend/src/features/group-terms/GroupTermsContext.ts, src/frontend/src/features/scenes/invalidateSceneQueries.ts, src/frontend/src/test/organizationGroupsViewState.test.ts (new), src/frontend/src/test/groupTermsViewState.test.ts, src/frontend/src/test/OrganizationGroupsPage.test.tsx, src/frontend/src/test/GroupTermsPage.test.tsx, src/frontend/src/test/useOrganizationHooks.test.tsx
**Visual References:**
- mockup: analysis/design-context/mockups/grupy-osoby-bez-organizacji-id-osoby-groups.html
  element: screen:person-groups
  locator: the whole phone frame: person strip, the „Grupy” title + count, the group card list, and the empty-state frame
  acceptance: `OwnerPageHeader` person branch (round avatar initials, name, „← Profil” → `/<party-id>`). `OrganizationGroupsHeader` title „Grupy” with the count. `GroupListCard`s link to `/<party-id>/group/<id>/terms`. The empty state reads „{name} nie ma teraz publicznych grup”. No `OrganizerThemeScope` on the party branch.
- mockup: analysis/design-context/mockups/terminy-grupy-osoby-bez-organizacji-id-osoby-group-id-terms.html
  element: screen:person-group-terms
  locator: the whole phone frame: person strip, hero with „← Wszystkie grupy”, the 4:5 scene, the „Grupa” badge and the next-term card, then the „Kolejne terminy” list
  acceptance: the person strip as above; `GroupTermsHero` has „← Wszystkie grupy” → `/<party-id>/groups`, the 4:5 scene, the „Grupa” badge and the next-term card; `GroupTermsList` is titled „Kolejne terminy” and its term links are `/<party-id>/group/<gid>/term/<tid>`. No theme scope.
- mockup: analysis/design-context/mockups/przekierowanie-osoby-z-organizacj-i-wyj-tek-w-a-ciciela.html
  element: screen:redirect-states
  locator: the redirect frames for `/<party-id>/groups` and `/<party-id>/group/<gid>/terms`
  acceptance: `OrganizationGroupsSkeleton` / `GroupTermsSkeleton` (reusing `OwnerPageHeaderSkeleton`) render with `aria-busy` while `<Navigate replace>` hops to `organizationGroupsPath(slug)` / `groupTermsPath(slug, groupId)` with `?query` kept. `OrganizationGroupsNotFound` reads „Ta strona nie istnieje albo nie jest publiczna.”, and `GroupTermsNotFound` keeps its copy.
**Estimated Steps:** 9

- [x] 6.0 Complete the person group pages (R3 client, R4 group redirects, R5, R9, R7 organizations.ts comments)
  - [x] 6.1 Write 8 focused tests
    - New `organizationGroupsViewState.test.ts` (`it.each`): loading, 404, error, party content, party redirect with the query, Organization content, and a failed refresh keeping content
    - `groupTermsViewState.test.ts`: add rows for party content, party redirect to `groupTermsPath(slug, groupId) + search`, and an Organization URL never redirecting
    - `OrganizationGroupsPage.test.tsx`: a party URL calls `getPartyGroups`, renders the person strip „← Profil”, and links cards under `/<party-id>/group/<gid>/terms`
    - `OrganizationGroupsPage.test.tsx`: a party URL whose `owner.slug` is set ends at `/<slug>/groups?…` via `replace`; the party 404 shows „Ta strona nie istnieje albo nie jest publiczna.”
    - `GroupTermsPage.test.tsx`: a party URL calls `getPartyGroupTerms`, renders the person strip and „← Wszystkie grupy” → `/<party-id>/groups`
    - `GroupTermsPage.test.tsx`: a party URL with an Organization redirects to `/<slug>/group/<gid>/terms?…`
    - `useOrganizationHooks.test.tsx`: the hooks take an `OwnerRef`; keys start with `ORGANIZATION_GROUPS_KEY` / `ORGANIZATION_GROUP_TERMS_KEY`, and the fetcher branches on `owner.kind`
    - `vi.mock("../api/organizations")` factories with the new functions; fully typed fixtures with no `as` casts; `createQueryWrapper()`
  - [x] 6.2 `api/organizations.ts`: add `getPartyGroups(partyId)` → `GET /public/parties/{id}/groups` and `getPartyGroupTerms(partyId, groupId)` → `…/groups/{gid}/terms`, returning the existing types (path segments encoded as in the sibling functions). R7: fix `:150` to point at `app.pages.schemas.OrganizationGroupTermsResponse`, and drop "of the Organization" from both group-read comments.
  - [x] 6.3 `hooks/useOrganizationGroups.ts` / `useOrganizationGroupTerms.ts`: accept `OwnerRef` (from `hooks/useOwnerItems.ts`). Keys become `[ORGANIZATION_GROUPS_KEY, owner]` / `[ORGANIZATION_GROUP_TERMS_KEY, owner, groupId]`, with the prefix constant first; the returned shape is unchanged. Check that `invalidateSceneQueries.ts` and the `*RouteStates.tsx` retry resets still match on the prefix (adjust only if they relied on the slug position).
  - [x] 6.4 `organizationGroupsViewState.ts` / `groupTermsViewState.ts`: the `organization` read becomes `Read | null` (null on party URLs), `content.organization` becomes nullable, and `search` (plus `groupId` for terms) inputs are added. Order: notFound → redirect (data loaded, party URL, `page.owner.slug`) → content → error → loading.
  - [x] 6.5 `OrganizationGroupsPage.tsx` / `GroupTermsPage.tsx`: split on `isPartyId(slug)` like `OwnerItemsPage`. The party branch skips `usePublicOrganization`, builds the `OwnerRef` party variant, and renders the frame without `OrganizerThemeScope`. `case "redirect"` renders the skeleton + `<Navigate to={view.to} replace />`.
  - [x] 6.6 `*Context.ts` and frames: let a nullable `organization` flow through. Blocks already derive the prefix from `owner.slug ?? owner.party_id`, so verify `OwnerPageHeader` takes its person branch when `organization` is null. Keep the uncommitted skeleton changes in the frames.
  - [x] 6.7 `OrganizationGroupsRouteStates.tsx`: R9 copy „Ta strona nie istnieje albo nie jest publiczna.” and owner-aware retry resets. `GroupTermsRouteStates.tsx`: owner-aware retry reset; its copy is unchanged.
  - [x] 6.8 Leave the route files `app/(public)/[slug]/groups/page.tsx` and `group/[groupId]/terms/page.tsx` unchanged. Confirm `GroupsView.tsx:33` and `TermSignUp.tsx:86` links now resolve, with no edit to those files.
  - [x] 6.9 Ensure the group's tests pass
    - `npx vitest run src/test/organizationGroupsViewState.test.ts src/test/groupTermsViewState.test.ts src/test/OrganizationGroupsPage.test.tsx src/test/GroupTermsPage.test.tsx src/test/useOrganizationHooks.test.tsx src/test/ssrSafety.test.tsx`
    - `npx eslint` on the changed files

**Acceptance Criteria:**
- The 8 tests pass, and the existing Organization group page tests stay green.
- Person group pages render for a person without an Organization and redirect for one with an Organization.
- Key prefixes are unchanged, so scene invalidation still refreshes group pages.
- The implementation matches each `acceptance` criterion of `screen:person-groups`, `screen:person-group-terms` and the group frames of `screen:redirect-states`.

---

### Task Group 7: Documentation and remaining comments
**Dependencies:** 1, 2, 3, 4, 5, 6
**Files to Modify:** .maister/docs/project/architecture.md, src/backend/app/groups/schemas.py, src/backend/app/groups/infrastructure/slug_resolver.py, src/frontend/src/utils/appHelpers.ts
**Estimated Steps:** 5

- [x] 7.0 Complete documentation (R7 remainder)
  - [x] 7.1 No new tests (comment and doc changes only). Note the files' existing tests to re-run: `src/test/appHelpers.test.ts` and `tests/test_module_boundaries.py`.
  - [x] 7.2 `groups/schemas.py` `OwnerSummaryResponse.display_name` comment: "Organization name and slug when the owner has an active one, else the profile name and no slug. The person profile's `owner` is always the person."
  - [x] 7.3 `slug_resolver.py:20-23` `resolve_organizer_slug` docstring and `appHelpers.ts:275-277` comment: the Organization slug, else the organizer's party id; `k-<hash>` only for a Circle without an organizer
  - [x] 7.4 `architecture.md`: update the Owner items (≈208), Owner meetings (≈210, incl. the stale "party mode redirects" note), Profile appearance (≈143) and pages Routes (≈245) bullets. Cover own-only dates on Organization URLs, the Organization-first `owner` on party URLs and its client redirect (the owner exception on `/<party-id>`), the two new party group routes (PUBLIC, plain cache), and the five name spots. No secrets or env values.
  - [x] 7.5 Re-run `npx vitest run src/test/appHelpers.test.ts` and `uv run --no-sync python -m pytest tests/test_module_boundaries.py`

**Acceptance Criteria:**
- Every R7 item is done, either here or in the group that owns the file (1, 2, 3, 5, 6).
- `architecture.md` describes the new routes and owner semantics accurately, and the re-run tests stay green.

---

### Task Group 8: Test Review & Gap Analysis
**Dependencies:** 1, 2, 3, 4, 5, 6, 7
**Files to Modify:** src/backend/tests/test_party_groups.py, src/backend/tests/test_owner_items_page.py, src/backend/tests/test_owner_meetings.py, src/backend/tests/test_term_item_listings.py, src/frontend/src/test/OrganizationGroupsPage.test.tsx, src/frontend/src/test/GroupTermsPage.test.tsx (only if gaps are found)
**Estimated Steps:** 4

- [x] 8.0 Review and fill critical gaps
  - [x] 8.1 Review the ~41 tests from groups 1–6 against the spec's success criteria (own-only dates, every redirect with the query kept, the owner exception, person group pages, N1–N5, suspended fallback, constant statement counts, the skipped profile-less lister)
  - [x] 8.2 Analyze gaps for THIS feature only (e.g. a meetings or group-terms suspended fallback on the party groups read, the N3 propose path, the frontend/backend contract of the new routes)
  - [x] 8.3 Write up to 10 additional strategic tests where gaps exist
  - [x] 8.4 Run feature-specific tests and the quality baselines
    - Backend from `src/backend`: `uv run --no-sync python -m pytest` on every test file touched in groups 1–4 plus `tests/test_reserved_listings.py tests/test_organizer_page.py tests/test_module_boundaries.py tests/test_domain_clock_guard.py`. Then `uv run --no-sync python -m ruff check app tests` (≤ 34) and `uv run --no-sync python -m mypy app` (≤ 15).
    - Frontend from `src/frontend`: `npx vitest run` on every test file touched in groups 5–6 plus `src/test/ssrSafety.test.tsx src/test/appHelpers.test.ts`. Then `npm run typecheck` (no new errors) and `npx eslint src` (≤ 39).
    - Never print secret values while checking configuration (presence checks only).

**Acceptance Criteria:**
- All feature tests pass (~41–51 in total), with no more than 10 added here.
- ruff, mypy, eslint and `tsc` show no new findings over the baselines, and the vitest pre-existing failures do not grow.

## Execution Order

1. Group 1: Backend owner pages (7 steps)
2. Group 2: Backend party group endpoints (7 steps, depends on 1)
3. Group 3: Backend name spots in groups (8 steps, no dependencies)
4. Group 4: Backend name spot in messaging (5 steps, no dependencies)
5. Group 5: Frontend redirects on items, meetings and profile (8 steps, no dependencies)
6. Group 6: Frontend person group pages (9 steps, no dependencies)
7. Group 7: Documentation and remaining comments (5 steps, depends on 1–6)
8. Group 8: Test Review & Gap Analysis (4 steps, depends on 1–7)

## Standards Compliance

Follow standards from `.maister/docs/standards/`:
- global/: minimal-implementation (reuse models and builders, no new fields or stubs), commenting, coding-style, error-handling
- backend/: api.md (plural paths, responses built in the application layer), security.md (PUBLIC via `GET ^/api/public/.*$`, cache headers on success only), queries.md (batched `IN`, constant statement counts), models.md (cross-context only via `infrastructure/*_acl.py`, the `app/pages` boundary), time.md (`clock.local_now()`)
- frontend/: components.md (discriminated `resolve…View()` in `*ViewState.ts`, `it.each`, router only via `src/routing/navigation.tsx`, server-safe render), data-fetching.md (hooks in `src/hooks`, prefix-first array keys, viewer kept out of keys), accessibility.md (skeleton `aria-busy` + „Wczytywanie…”, headings kept)
- testing/: backend-testing.md (exact key sets, `count_queries` relative, `leaf_category_ids`, `test_<operation>_<scenario>_<expected>`), frontend-testing.md (`renderWithRoute`, `getTestLocation`/`getTestRouter().calls`, typed fixtures, `createQueryWrapper()`, explicit vitest imports)

## Notes

- Test-driven: each group starts with its 2–8 tests.
- Run incrementally: after each group, run only that group's new and changed tests.
- Mark progress: check off steps as they are completed.
- Reuse first: `list_owner_dates(own_only=)`, `_account_profile`, the Organization group builders, `get_own_organization(s_by_party_ids)`, `list_profile_names_by_party_ids`, the `ItemPage` redirect pattern, and `OwnerPageHeader` with its skeletons.
- No commit, push or PR steps (user decision). Leave the work uncommitted.
- Secrets: never print secret values (no `env`/`printenv`/`cat .env` dumps). Subagents touching configuration must repeat this rule.
