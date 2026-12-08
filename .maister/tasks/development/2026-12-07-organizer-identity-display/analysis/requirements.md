# Requirements

## TL;DR
Apply the rule "organizujesz lub wystawiasz, więc jesteś organizacją; przychodzisz jako gość, więc jesteś osobą" across public pages. Organization pages list only the Organization's own dates. A person's pages redirect to the Organization, except the owner's own profile. New person group pages cover people without an Organization. Five listing name spots switch to the Organization name. No new links or menu items, no schema change. The Phase 4 mockups are binding.

## Key Decisions
- The Organization name and slug are always resolved live (`get_own_organization`, the OWNER membership with `valid_to IS NULL`). When an Organization is suspended (a later feature), everything falls back to the person with no data migration.
- The person group pages reuse the Organization group building blocks. The backend reuses the Organization group queries, keyed by party.
- Redirects run on the client: a `{kind:"redirect"}` view state with `<Navigate replace>` that keeps the query string.

## Initial description
Unify the public presentation of an organizer according to the user's rule. Already done this session (uncommitted): `organizer_display_name` on the group term page and in „Moje zapisy” shows the Organization name, else the profile name (`app/groups/application/public_view.py`, test in `tests/test_public_term.py`).

## Q&A (all rounds)
Phase 1:
1. Person pages of someone with an active Organization: visitors are redirected; the owner keeps the profile editor at `/<party-id>`.
2. A guest with an Organization keeps the profile name; their item links lead to the Organization; no extra line under the name.
3. `/<party-id>/groups` and `/<party-id>/group/<id>/terms` are in scope.
4. These spots show the Organization name: Moje rezerwacje „od …”, the term lister, the item chat counterpart when it is the owner plus „ustal szczegóły z …”, and the swap proposer.

Phase 2:
- **C1:** new public reads `GET /api/public/parties/{id}/groups` and `GET /api/public/parties/{id}/groups/{group_id}/terms`.
- **I1:** party URLs return the Organization as owner; a non-null `owner.slug` means redirect. The check runs before the "nothing listed" 404.
- **I2:** items, meetings and groups redirect every viewer.
- **I3:** client-side redirect.
- **I4:** a guest's links reach the Organization through the redirects.
- **I5:** chat sender names stay the person.
- **I6:** the owner's own nearest date is unchanged.
- **I7:** stored messages are unchanged.

Phase 5:
- Entry points are only the existing links (organizer badge, „Zobacz wszystkie rzeczy”, participant list, Moje grupy, the full-term link, shared URLs). No new links or menu items.
- The person group pages reuse the same blocks as the Organization group pages.
- Visual assets: the Phase 4 mockups only.

## Visual assets
`analysis/design-context/INDEX.md`:
- `screen:person-groups`
- `screen:person-group-terms`
- `screen:redirect-states`
- `component:name-spots`

## Functional requirements
1. **Own dates on Organization pages.** `/api/public/organizers/{slug}/meetings` and the `nearest` field of `/api/public/organizers/{slug}/items` include only terms of groups the owner leads and events the owner authored (`own_only=True`), matching the Organization layout. The party variants keep attended dates.
2. **Redirect signal from the backend.**
   - `/api/public/parties/{id}/items`, `/api/public/parties/{id}/meetings` and the new party groups endpoints return `owner` as the Organization (name and slug) when the person owns an active one, else the person with `slug: null`.
   - Party items with nothing listed returns the Organization owner instead of 404 when an Organization exists.
3. **Client redirects.**
   - `/<party-id>/items`, `/<party-id>/meetings`, `/<party-id>/groups` and `/<party-id>/group/<id>/terms` redirect to the `/<org-slug>/…` equivalent when `owner.slug` is set, keeping `?query`.
   - `/<party-id>` redirects visitors when `organization` is set and `is_me` is false; the owner stays on the editor.
4. **Person group pages.** Shown for a person without an Organization, using the same blocks as the Organization group pages, with the person strip header („← Profil”). This also fixes the „Moje grupy” terms link (`GroupsView.tsx:33`) and the full-term link (`TermSignUp.tsx:85`) for organizers without an Organization. PUBLIC groups only; a PRIVATE group 404s as it does today.
5. **Name spots, when the owner or lister owns an active Organization:**
   - `my_reservations` `owner_name`
   - the term item list `lister_display_name` (public and browse)
   - `PersonalContext.owner_display_name`, used in „ustal szczegóły z …” for new messages only
   - the conversation `counterpart_name` when the counterpart is the item owner (inbox and thread)
   - `swap_offers` `proposer_display_name`
   
   Reserver names (`by_name`), guests, pledgers and chat senders stay the person.
6. **Comments and docs.** Correct `groups/schemas.py` `OwnerSummaryResponse`, `api/ownerItems.ts:127`, `utils/appHelpers.ts:275-277`, the `swap_offers.py:9` docstring, and the PartyProfilePage and resolvePartyProfileView docstrings. Update `architecture.md` for the owner pages and the new endpoints.

## Reusability opportunities
- Backend:
  - `owner_items.owner_summary` (Organization-first owner)
  - `organization_page.get_organization_groups` and `get_organization_group_terms` logic (`list_owner_public_groups`, `list_group_upcoming_terms`, scene columns)
  - `get_own_organizations_by_party_ids` (batched)
  - the `messaging` `list_party_slugs` Organization lookup
  - `swap_offers.party_path_prefixes`
- Frontend:
  - `itemPageViewState` redirect pattern
  - `OwnerPageHeader`
  - `OrganizationGroupsList` / `GroupListCard`
  - the group-terms blocks (`GroupTermsHero`, next-term card, later terms)
  - `OwnerPageHeaderSkeleton`
  - `useOwnerItems` / `useOwnerMeetings` hooks

## Scope boundaries
- **In scope:** the owner pages and the redirect signal, client redirects, person group pages, the five name spots, comment and doc fixes, tests.
- **Out of scope:**
  - a suspend-Organization feature
  - a server-side redirect / SEO
  - new links or menu items
  - chat sender names
  - backfilling stored messages
  - the PRIVATE group terms link 404
  - search group tile person fallback
  - admin screens

## Technical considerations
- Statement-count tests pin the party, swap-offer, reservation and inbox paths. Organization lookups must be batched (constant statements). The `app/pages` boundary test allows access to other modules only through its ACLs.
- Cache headers: party endpoints stay viewer-independent (public `s-maxage=60`) except the profile, which is already personalised (`is_me`).
- A frontend redirect to an Organization slug must not loop: the Organization URL resolves through the Organization branch, never back to a party.
- Tests to change on purpose:
  - backend: `test_owner_meetings.py:102`, `test_owner_items_page.py:161`, `test_party_profile.py:174`
  - frontend: `PartyProfilePage.test.tsx:314`, `partyProfileViewState.test.ts:48`, `OwnerMeetingsPage.test.tsx:150`, `OwnerItemsPage.test.tsx:264`
- Suspended-Organization fallback test: set `valid_to` with SQL.
- Never print secret values.
