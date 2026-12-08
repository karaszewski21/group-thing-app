# Specification: Organizer identity display

## TL;DR
The rule is "organizujesz lub wystawiasz, więc jesteś organizacją; przychodzisz jako gość, więc jesteś osobą". Organization pages list only the Organization's own dates (`own_only=True`). The party items, meetings and new party groups reads return the Organization as `owner` when the person owns an active one, and the client then redirects `/<party-id>/…` to `/<org-slug>/…`. The profile `/<party-id>` redirects visitors only; the owner (`is_me`) stays. New `GET /api/public/parties/{id}/groups[/{group_id}/terms]` endpoints give people without an Organization working group pages built from the same blocks. Five listing name spots switch to the Organization name through batched lookups costing +0 to +2 constant statements per read. There is no schema change.

## Key Decisions
- **The Organization is always resolved live** through `get_own_organization` / `get_own_organizations_by_party_ids` (the OWNER membership with `valid_to IS NULL`). Nothing is cached or denormalised, so a suspended Organization falls back to the person immediately.
- **The redirect signal is `owner.slug !== null` on a party URL** (I1). Party items, meetings and groups return the Organization-first owner, the same as the item page's `owner_summary`. The profile keeps `owner` = person and uses its existing `organization` link. No new response fields are added, and the exact key sets stay the same.
- **When an Organization exists, the party items read skips the "nothing listed" 404** and returns the page with the Organization owner, so the client can redirect.
- **A party URL of an Organization owner is built exactly like the Organization's response,** with own dates only. The party variants keep attended dates only for a person without an Organization.
- **Redirects run on the client** (I3) as a `{ kind: "redirect"; to }` view state, rendered as the page skeleton plus `<Navigate to replace />`, keeping `?query`. They apply to every viewer on items, meetings and groups (I2). On `/<party-id>`, `is_me` is the one exception.
- **The person group pages reuse the Organization group endpoints' builders and the frontend blocks.** The response models `OrganizationGroupsResponse` / `OrganizationGroupTermsResponse` are reused unchanged; the party branch renders without `OrganizerThemeScope`, like the party items and meetings pages.
- **Name spots use the same batched Organization lookups that already feed their link prefixes.** `party_path_prefixes` (groups) and `list_party_slugs` (messaging) return the Organization name next to the prefix. Reserver names, guests, pledgers and chat senders stay persons.
- **No new authorization matrix row is needed.** The new routes are matched by the existing `GET ^/api/public/.*$` PUBLIC row and send the plain `PUBLIC_CACHE_CONTROL`.
- **The party group entry points live in `app/pages/application/organization_page.py`,** next to the shared builders, and their routes go in `app/pages/router/owner_pages.py` beside the other `/api/public/parties/…` routes. `organization_page.py` already imports `owner_pages`; keeping the dependency one-way (`organization_page → owner_pages`) avoids an import cycle.
- **A browse/mine lister without a profile is skipped,** the same way the public term path skips it (`term_item_listings.py:818`). `_build_listing_views` `continue`s when `pref.owner_party_id` is not in the batched names, so the read never raises a `KeyError` (500). Today's per-lister 404 goes away with the loop.
- **Old term and event links under a party prefix are not redirected.** `/<party-id>/event/<id>` and `/<party-id>/group/<gid>/term/<tid>` already show the Organization as the organizer, and the backend ignores that prefix segment.

## Open Questions / Risks
- Once the redirect is in place, a person's attended dates are no longer public anywhere for someone who owns an Organization. This is accepted and follows the rule.
- `ProfileNearest` on the owner's own profile can show an attended date, while its "Wszystkie spotkania" link hops to the Organization's own-only list (I6, accepted).
- Up to about 60 s of shared-cache delay (`s-maxage=60`) after someone founds an Organization before party URLs start redirecting anonymous visitors. This is accepted.
- The client redirect briefly shows the existing skeleton before the hop. There is no server redirect or SEO handling (out of scope).
- A `GroupsView` terms link to a PRIVATE group still 404s (existing gap, out of scope).
- The group routes' `not-found.tsx` copy must become owner-neutral, because a party URL can now 404 there too (decision below).
- For an Organization owner, the party group reads build the full page only so the client can redirect. The cost is constant, so this is accepted as wasted work.

## Goal
Show every organizer in public under one rule: organizing or listing appears as the Organization, attending as a guest appears as the person. A person's pages lead visitors to their Organization when one exists, and work for people without one.

## User Stories
- As a visitor on `/<org-slug>/meetings` or `/<org-slug>/items`, I want to see only dates the Organization runs, so that I am not shown the founder's private plans as the Organization's.
- As a visitor following an old or shared `/<party-id>…` link of someone who owns an Organization, I want to land on the Organization's equivalent page, so that I see the organizer's real public face.
- As the owner of an Organization, I want to keep my own profile editor at `/<party-id>`, so that "Mój profil" still works and I can reach my Organization from it.
- As an organizer without an Organization, I want "Moje grupy" → terms and "Inne terminy grupy" to open working pages, so that my guests can find all my dates.
- As a taker, a chat partner or a swap owner, I want to see the Organization's name wherever the other side lists the item, so that the name matches the link I follow.

## Core Requirements

**R1. Own dates on Organization URLs.** `get_organization_owner_items` (its `nearest`) and `get_organization_owner_meetings` pass `own_only=True` to `list_owner_dates`. That means only terms of PUBLIC groups the owner leads and events the owner authored, matching `get_organization_layout`. Party URLs of a person without an Organization keep attended dates (`own_only=False`). A party URL of an Organization owner uses `own_only=True`, because it describes the Organization. The profile's `nearest` is unchanged (I6).

**R2. Organization-first owner on party reads.**
- `GET /api/public/parties/{party_id}/items` keeps its existing 404 rules: no profile (404), and nothing listed (404) for a person **without** an Organization. With an active Organization it returns 200, `owner = {party_id, display_name: organization.name, slug: organization.slug}`, even with nothing listed. The Organization lookup runs before the nothing-listed check.
- `GET /api/public/parties/{party_id}/meetings` uses the same owner rule, after `_account_profile`.
- The new party groups endpoints (R3) use the same owner rule.
- `GET /api/public/parties/{party_id}` is unchanged: `owner` stays the person (`person_summary`), and `organization {name, slug}` plus `is_me` drive the client redirect.

**R3. New public party group reads** (in `app/pages`, PUBLIC, plain `PUBLIC_CACHE_CONTROL`, not personalised):
- `GET /api/public/parties/{party_id}/groups` → `OrganizationGroupsResponse {owner, groups[]}`. It returns every PUBLIC, non-deleted group the party leads, newest first, at most `ORGANIZATION_GROUPS_LIMIT`, each `OrganizationGroupCardResponse` (tile + description). It 404s under `_account_profile` (unknown party, a family member without an account, an Organization's own party). A person with no groups gets 200 with an empty list.
- `GET /api/public/parties/{party_id}/groups/{group_id}/terms` → `OrganizationGroupTermsResponse {owner, group, description, terms[]}`. It 404s under `_account_profile`, and when the group is not one of the party's PUBLIC, non-deleted groups (PRIVATE → 404, as today). A malformed id gives 400 (FastAPI UUID). Each term `path` uses the owner's prefix (`owner.slug ?? party_id`).
- The owner rule from R2 applies, so a person with an Organization gets `owner.slug` set (the redirect signal).

**R4. Client redirects** (every viewer, `?query` kept, `replace`):
- `/<party-id>/items` → `/<owner.slug>/items`, `/<party-id>/meetings` → `/<owner.slug>/meetings`, `/<party-id>/groups` → `/<owner.slug>/groups`, `/<party-id>/group/<gid>/terms` → `/<owner.slug>/group/<gid>/terms`, whenever the party read returns `owner.slug !== null`.
- `/<party-id>` → `/<organization.slug>` when `organization !== null && !is_me`. The owner stays on `ProfileOwnerPage`.
- A redirect happens only from a party-id URL, so an Organization URL can never redirect, and the redirects cannot loop.

**R5. Person group pages.** `/<party-id>/groups` and `/<party-id>/group/<gid>/terms` render for a person without an Organization with the existing blocks: `OrganizationGroupsHeader`/`OrganizationGroupsList` (`GroupListCard`), and `GroupTermsHeader`/`GroupTermsHero`/`GroupTermsList`. The header is `OwnerPageHeader`'s person branch (round avatar initials, "← Profil" to `/<party-id>`). This fixes the „Moje grupy” terms link (`features/groups/GroupsView.tsx:33`) and „Inne terminy grupy” (`features/terms/blocks/TermSignUp.tsx:86`) for organizers without an Organization.

**R6. Name spots** show the Organization name, else the profile name, when the owner or lister owns an active Organization:

| # | Spot | Field / text | Backend source |
|---|---|---|---|
| N1 | Moje rezerwacje „od …” | `MyReservationResponse.owner_name` | `groups/application/my_reservations.py::_build_responses` |
| N2 | Term item list „wystawia …” (public term + browse/mine lists) | `lister_display_name` | `term_item_listings.py::list_public_term_item_listings` (≈ line 756–820) and `_resolve_lister_display_names`/`_build_listing_views` (≈ 597–640) |
| N3 | „…ustal szczegóły z … na czacie” after a personal take | `PersonalContext.owner_display_name` | `reservation_context.py::load_personal_context` (≈ 278–290), used at `term_item_listings.py:850` |
| N4 | Item chat „Rozmowa z: …” (thread + inbox) | `counterpart_name` **only when the counterpart is `conversation.owner_party_id`** | `messaging/application/conversations.py::_to_response`, `messaging/application/inbox.py::_load_labels`/`_to_row` |
| N5 | Swap proposer | `SwapProposalOfferResponse.proposer_display_name` | `groups/application/swap_offers.py::build_swap_offers` |

These stay the person: `ReservedByResponse.by_name` (reservers), the event and term attendees and guardians, pledgers, `claimed_by_name`, `LastMessage.sender_name` and message `sender_name`, and `counterpart_name` when the counterpart is the asker. Notification texts already stored are not changed (I7).

**R7. Comment and doc fixes:**
- `app/groups/schemas.py` `OwnerSummaryResponse.display_name` comment: "Organization name and slug when the owner has an active one, else the profile name and no slug. The person profile's `owner` is always the person."
- `app/pages/application/owner_pages.py`: the module docstring, and `person_summary` (now used only by the profile).
- `app/pages/schemas.py`: `OwnerMeetingsResponse`, `OrganizationGroupsResponse` and `OrganizationGroupTermsResponse` docstrings mention the party URLs.
- `app/pages/router/owner_pages.py`: fix the garbled `get_party_owner_items` docstring ("matched by the PUBLIC row `GET ^/api/public/` PUBLIC row").
- `src/frontend/src/api/ownerItems.ts:127`: the comment becomes true. Also document it on `OwnerItemsPageResponse.owner` and the new party group reads.
- `src/frontend/src/utils/appHelpers.ts:275-277`: `organizer_slug` is the Organization slug, else the organizer's party id; `k-<hash>` only for a Circle without an organizer.
- `app/groups/infrastructure/slug_resolver.py:20-23` (`resolve_organizer_slug` docstring): the same wrong "otherwise a stable hash" claim; it becomes "the Organization slug, else the organizer's party id; a hash only for a Circle without an organizer".
- `src/frontend/src/api/organizations.ts:150`: the type lives in `app.pages.schemas.OrganizationGroupTermsResponse`, not `app.groups.schemas`. Both group-read comments in that file drop "of the Organization", because the types now also serve party URLs.
- `app/groups/application/swap_offers.py:9` docstring: proposer names are Organization-first.
- `PartyProfilePage.tsx` and `resolvePartyProfileView` docstrings: visitors are redirected to an owned Organization; the owner keeps the editor.
- `.maister/docs/project/architecture.md`: the Owner items (≈ line 208), Owner meetings (≈ 210, incl. the stale "party mode redirects" note), Profile appearance (≈ 143) and pages Routes (≈ 245) bullets: own-only dates on Organization URLs, Organization-first `owner` on party URLs and its client redirect, the two new party group routes, and the five name spots.

**R8. Owner card copy on the own profile.** When `is_me` and `organization` are set, `ProfileOrganizerInvite` shows the mockup copy:
- heading: „Prowadzisz organizację {name}” (the name without inner quotes, as in the binding mockup `przekierowanie-…html`)
- body: „Odwiedzający ten adres trafiają na stronę organizacji.”
- link: „Przejdź do strony organizacji” → `/<slug>`

The invite to found an Organization, shown when there is none, is unchanged.

**R9. Neutral not-found copy** on the group routes, because party URLs can now 404 there:
- `OrganizationGroupsNotFound` changes from „Ta organizacja nie istnieje.” to „Ta strona nie istnieje albo nie jest publiczna.”
- `GroupTermsNotFound` stays „Ta grupa nie istnieje albo nie jest publiczna.”

## Visual Design
The mockups in `analysis/design-context/` are binding inputs. The implementation-planner will attach `Visual References` to the UI task groups. Fidelity: phone-first HTML on the app tokens (`src/frontend/src/app/globals.css`); headings in Bricolage Grotesque (`font-serif`), body in Figtree.

| ID | Mockup | Maps to |
|---|---|---|
| `screen:person-groups` | `analysis/design-context/mockups/grupy-osoby-bez-organizacji-id-osoby-groups.html` | `/<party-id>/groups`: `OwnerPageHeader` person branch (round initials, name, „← Profil”), `OrganizationGroupsHeader` title „Grupy” + count, `OrganizationGroupsList` → `GroupListCard` linking `/<party-id>/group/<id>/terms`, empty state „{name} nie ma teraz publicznych grup” |
| `screen:person-group-terms` | `analysis/design-context/mockups/terminy-grupy-osoby-bez-organizacji-id-osoby-group-id-terms.html` | `/<party-id>/group/<id>/terms`: person strip, `GroupTermsHero` („← Wszystkie grupy” → `/<party-id>/groups`, 4:5 scene, „Grupa” badge, next-term card), `GroupTermsList` („Kolejne terminy”) |
| `screen:redirect-states` | `analysis/design-context/mockups/przekierowanie-osoby-z-organizacj-i-wyj-tek-w-a-ciciela.html` | The redirect: the sub-page's existing skeleton (`OwnerItemsSkeleton`, `OwnerMeetingsSkeleton`, `OrganizationGroupsSkeleton`, `GroupTermsSkeleton`, `PartyProfileSkeleton`) + `<Navigate replace>`, with no new UI. The Organization meetings show own dates only. The owner on `/<party-id>` sees `ProfileOwnerPage` with the R8 card (`ProfileOrganizerInvite`). |
| `component:name-spots` | `analysis/design-context/mockups/nazwy-wystawiasz-organizacja-go-osoba-przed-po.html` | N1–N5 before and after. The attendee list on someone else's term stays the person, and its „Pokaż więcej” → `/<party-id>/items` reaches the Organization through R4. Frontend components are unchanged; the names come from the backend. |

## Reusable Components

### Existing Code to Leverage
**Backend**
- `app/pages/application/owner_pages.py`: `list_owner_dates(own_only=)`, `_account_profile`, `get_owner_nearest`, `_list_owner_meetings`, `_build_page`, `person_summary`.
- `app/pages/application/organization_page.py`: `get_organization_groups`, `get_organization_group_terms`, `_group_tile`. These get split into owner-keyed builders shared by the org and party entry points.
- `app/pages/infrastructure/organizations_acl.py`: `get_own_organization`, already exported. No new ACL import is needed.
- `app/pages/infrastructure/groups_acl.py`: `list_owner_public_groups(group_id=)`, `list_group_upcoming_terms`, already exported.
- `app/pages/domain/links.py::term_path`, `app/pages/domain/page_content.py` limits.
- `app/groups/application/owner_items.py::owner_summary`, the reference Organization-first rule. `app/pages` cannot import it (boundary), so pages applies the same rule through its own `organizations_acl`.
- `app/organizations/service.py::get_own_organizations_by_party_ids`, the batched lookup behind `swap_offers.party_path_prefixes` and `messaging/infrastructure/organizations_acl.list_party_slugs`.
- `app/groups/infrastructure/organizations_acl.py::get_own_organization(s_by_party_ids)`, for N2 and N3.
- `app/groups/infrastructure/repository.py::list_profile_names_by_party_ids`, which replaces the per-lister loop in `_resolve_lister_display_names`.
- `app/core/cache_headers.py::PUBLIC_CACHE_CONTROL`, `set_personalised_cache_headers`.
- Tests: `tests/conftest.py::count_queries`, `freeze_local_now`; helpers in `tests/test_organizer_page.py` (`_organization_slug`, `_circle`, `_term`, `_event`, `_in_days`), `tests/test_event_page.py::_attend`, `tests/test_term_item_listings.py` (`_register`, `_rsvp`, `_create_circle_and_term`).

**Frontend**
- `features/product/itemPageViewState.ts` + `ItemPage.tsx`: the `{kind:"redirect"}` + `<Navigate replace>` + `useAppSearch()` pattern.
- `routing/navigation.tsx`: `Navigate`, `useAppSearch`. `routing/paths.ts`: `isPartyId`, `organizationGroupsPath`, `groupTermsPath`.
- `features/items/OwnerItemsPage.tsx` / `features/meetings/OwnerMeetingsPage.tsx`: the `isPartyId` split with `organization={null}` and no theme on party URLs. The group pages copy this.
- `hooks/useOwnerItems.ts::OwnerRef`, `hooks/useOwnerMeetings.ts` (an `OwnerRef`-keyed read).
- `components/shared/OwnerPageHeader.tsx` (`OwnerPageHeader` person branch, `OwnerPageHeaderSkeleton`, `OwnerPageTitleSkeleton`).
- `features/organization-groups/blocks/*`, `features/group-terms/blocks/*`. These already derive the prefix as `owner.slug ?? owner.party_id`, so they work for a person unchanged.
- `features/profile-public/blocks/ProfileOrganizerInvite.tsx` (R8 copy only).

### New Components Required
- **Two party entry points in `app/pages/application/organization_page.py`** (`get_party_groups`, `get_party_group_terms`, next to the shared builders) and two routes in `app/pages/router/owner_pages.py`. They are needed because the Organization routes resolve by slug and 404 for every party id. They are thin wrappers over the shared builders, not new queries.
- **A pages helper for the Organization-first party owner,** replacing `person_summary` on items, meetings and groups. `owner_items.owner_summary` sits behind the groups facade, which `app/pages` must not import outside its ACLs.
- **Two frontend API functions** (`getPartyGroups`, `getPartyGroupTerms` in `src/api/organizations.ts`) and an `OwnerRef` parameter for `useOrganizationGroups`/`useOrganizationGroupTerms`, keeping the key prefixes so `invalidateSceneQueries` and the retry resets still match.
- **A `redirect` kind** in five existing view states (`partyProfileViewState.ts`, `ownerItemsViewState.ts`, `ownerMeetingsViewState.ts`, `organizationGroupsViewState.ts`, `groupTermsViewState.ts`). No new view-state modules.

## Technical Approach

### Backend: `app/pages`
- `owner_pages.py`:
  - Thread `own_only` through `get_owner_nearest`, `_build_page` and `_list_owner_meetings`. Organization entry points pass `True`. Party entry points pass `owner.slug is not None`. `get_party_profile` keeps `False` (I6).
  - Add the party-owner helper: profile → `organizations_acl.get_own_organization(party_id)` → `OwnerSummaryResponse` (Organization name and slug, else the profile name and `None`).
  - `get_party_owner_items`: profile (404) → Organization lookup → counts → 404 only if there is nothing listed **and** no Organization → `_build_page`.
  - `get_party_owner_meetings`: `_account_profile` → helper → meetings.
  - `owner_pages.py` must not import `organization_page` (no cycle).
- `organization_page.py`:
  - Extract owner-keyed builders from `get_organization_groups` / `get_organization_group_terms`. They take an `OwnerSummaryResponse` and use `owner.slug or str(owner.party_id)` as the term-path prefix. The two existing Organization functions keep their signatures and behaviour.
  - New `get_party_groups(db, party_id, storage)` and `get_party_group_terms(db, party_id, group_id, storage)` in this module: `owner_pages._account_profile` → the `owner_pages` party-owner helper → shared builders. The dependency stays one-way, `organization_page → owner_pages`, which already exists (`organization_page.py:59`).
- `router/owner_pages.py`: add `GET /api/public/parties/{party_id}/groups` (`response_model=OrganizationGroupsResponse`) and `GET /api/public/parties/{party_id}/groups/{group_id}/terms` (`OrganizationGroupTermsResponse`, `group_id: uuid.UUID`), calling `organization_page.get_party_groups` / `get_party_group_terms`. Both set `Cache-Control: PUBLIC_CACHE_CONTROL` on success only. They are PUBLIC through the existing `GET ^/api/public/.*$` row in `app/core/authorization_matrix.py` (no new row). Party items and the profile keep `set_personalised_cache_headers`, because they depend on the viewer (reserver names, `is_me`); party meetings keep `PUBLIC_CACHE_CONTROL`. The new Organization-first `owner` does not depend on the viewer, so no route changes its cache policy.
- Boundary: only `organizations_acl`, `users_acl` and `groups_acl` (already imported) are used. `tests/test_module_boundaries.py` must stay green.

### Backend: groups and messaging (names)
- `swap_offers.py`: `party_path_prefixes` becomes a batched read that returns each party's prefix **and** its Organization name, or `None` (one statement, as today). Suggested name: `party_public_refs`. Callers:
  - `build_swap_offers`: `proposer_display_name` = Organization name, else the profile name (N5).
  - `my_reservations._build_responses`: `owner_name` = Organization name, else the profile name (N1).
- `term_item_listings.py`:
  - `list_public_term_item_listings`: one batched `organizations_acl.get_own_organizations_by_party_ids` over the listers (+1 statement). It overrides only the lister names. Do **not** change `load_reserved_by_names`, because the reservers stay persons.
  - `_resolve_lister_display_names`: replace the per-lister loop with `repository.list_profile_names_by_party_ids` + the batched Organization lookup (2 statements total for the lister names, down from N). Today a missing profile raises a 404 inside the loop (`get_profile_by_party`, `users/service.py:166-172`), and `_build_listing_views` indexes `lister_names[pref.owner_party_id]` (`:639`). Decision: `_build_listing_views` skips (`continue`) a preference whose lister is not in the batched names, mirroring the public path (`:818`). It must never raise a `KeyError` (500). The other per-row reads on this path (`_resolve_item_display_info`, `:570-594`; `_resolve_listing_status`, `:626`) are unchanged and out of scope.
- `reservation_context.load_personal_context`: `owner_display_name` = `organizations_acl.get_own_organization(owner_party_id).name`, else the profile name (N3). It is reached through `load_requested_context` for both take and propose (`reservation_context.py:299-300`), so the cost lands on both PERSONAL write paths: at most +2 statements (1 when there is no Organization; the second may come from the identity map).
- `messaging/infrastructure/organizations_acl.py`: `list_party_slugs` also returns each party's Organization name (one statement, as today). In `conversations._to_response` and `inbox._to_row`, `counterpart_name` uses that Organization name **only when the counterpart is `conversation.owner_party_id`**. Otherwise it is the chat profile name. `sender_name` is untouched (N4, +0 statements).

### Statement budgets
Every "+2" for the Organization lookup is an upper bound: `get_own_organization` is the membership read, then `db.get(Organization, …)` (`organizations/service.py:79,110`), so it is 1 statement without an Organization and the second may come from the identity map. Count tests are therefore relative (1 vs N rows), never absolute, and never compare an Organization owner with a person without one.

| Read | Change |
|---|---|
| `/parties/{id}/items`, `/parties/{id}/meetings` | ≤ +2 (membership, then the Organization) |
| `/parties/{id}/groups` | profile 1 + Organization ≤2 + groups 1 |
| `/parties/{id}/groups/{gid}/terms` | profile 1 + Organization ≤2 + group 1 + terms 1 + places ≤1 |
| `/organizers/{slug}/items`, `/meetings` | unchanged (the flag only narrows SQL) |
| public term listings | +1 (pinned by `tests/test_reserved_listings.py:507`, 1 vs 5 listings; `test_public_term.py` has no `count_queries`) |
| browse/mine term listings, lister-name part only | 1 + N profiles → 2; the rest of that path keeps its per-item reads and is not constant |
| `/api/reservations/mine`, swap offers, inbox, conversation | +0 |
| PERSONAL take and propose | ≤ +2 (write paths) |

These reads must stay constant in row count: party items, meetings and groups (incl. group terms); public term listings; `/api/reservations/mine`; swap offers; inbox; conversation.

### Frontend
- `src/api/organizations.ts`: `getPartyGroups(partyId)` → `GET /public/parties/{id}/groups`, `getPartyGroupTerms(partyId, groupId)` → `…/groups/{gid}/terms`, returning the existing types.
- `hooks/useOrganizationGroups.ts` / `hooks/useOrganizationGroupTerms.ts`: accept `OwnerRef` (from `hooks/useOwnerItems.ts`). Keys become `[ORGANIZATION_GROUPS_KEY, owner]` / `[ORGANIZATION_GROUP_TERMS_KEY, owner, groupId]`, and the fetcher branches on `owner.kind`. The returned shape is unchanged.
- View states, each a pure `resolve…View()` with a `search: string` input, `it.each` table-tested. "First match wins", with the redirect inserted per module so each keeps its current order:
  - items, meetings and profile views: notFound and error as today → **redirect** → content.
  - groups views (`organizationGroupsViewState.ts`, `groupTermsViewState.ts`, where data already wins over error): notFound → **redirect** (data loaded) → content → error → loading.
  - `partyProfileViewState.ts`: `data.organization && !data.is_me` → `{kind:"redirect", to: "/" + slug + search}`.
  - `ownerItemsViewState.ts` / `ownerMeetingsViewState.ts`: `organization === null` (party URL) and `owner.slug !== null` → redirect to `/<slug>/items|meetings` + search.
  - `organizationGroupsViewState.ts` / `groupTermsViewState.ts`: the `organization` read becomes `Read | null` (null on party URLs, as in the items view state). `content.organization` becomes nullable. Party URL + `page.owner.slug` → redirect to `organizationGroupsPath(slug)` / `groupTermsPath(slug, groupId)` + search. `groupTermsViewState` takes `groupId`.
- Pages:
  - `OrganizationGroupsPage.tsx` / `GroupTermsPage.tsx` split on `isPartyId(slug)` like `OwnerItemsPage`. The party branch skips `usePublicOrganization` and renders the frame without `OrganizerThemeScope`.
  - All five pages render `case "redirect"` as their skeleton followed by `<Navigate to={view.to} replace />` from the routing facade.
  - The route files (`app/(public)/[slug]/groups/page.tsx`, `group/[groupId]/terms/page.tsx`) are unchanged.
- `PartyProfilePage.tsx`: pass `useAppSearch()`. `useMyProfile` stays enabled only for `is_me` content.
- `ProfileOrganizerInvite.tsx`: R8 copy. `OrganizationGroupsRouteStates.tsx`: R9 copy.
- Untouched: `ProfileNearest.tsx:23`, `ParticipantItemsPreview.tsx`, the event and term view models, `GroupsView.tsx`, `TermSignUp.tsx`. Their links start working through R3, R4 and R5.

## Implementation Guidance

### Testing Approach
- 2–8 focused tests per implementation step group. Verification runs only the new and changed tests, not the whole suite. The backend uses `uv run --no-sync python -m pytest tests/<file>.py` from `src/backend`; the frontend uses `npx vitest run <files>`.
- Backend: integration tests over HTTP with exact key-set assertions (`OWNER_KEYS`, the group and term key sets reused), `count_queries` for every new or changed read, dates from `clock.local_now()`, and categories via `leaf_category_ids` per test.
- **Rewrite on purpose:**
  - `tests/test_owner_meetings.py:102` `test_getPartyMeetings_organizationOwner_staysThePerson` → the owner is the Organization `{party_id, display_name: org name, slug}`.
  - `tests/test_owner_items_page.py:161`: the party URL of an Organization owner returns the Organization owner. An Organization owner with nothing listed gets 200 with the Organization owner, not 404. A guest with nothing listed still gets 404. Check that `:222`/`:309` (attended nearest) use a person **without** an Organization on a party URL.
  - `tests/test_party_profile.py:174`: the backend is unchanged, so keep the assertions (rename only if wanted).
- **Add (backend):**
  - (a) Organization meetings and the items `nearest` exclude a foreign term the owner RSVPs to and a foreign event they attend. The same dates still appear on the party URL of a person without an Organization (`test_owner_meetings.py`, `test_owner_items_page.py`).
  - (b) Suspended fallback: set the OWNER membership's `valid_to` by SQL → party items and meetings return the person (`slug` null), and the name spots fall back.
  - (c) New `tests/test_party_groups.py`:
    - a person without an Organization: groups newest first, the owner with `slug` null, term `path` `/<party-id>/group/<gid>/term/<tid>`
    - with an Organization: `owner.slug` set
    - unknown party, an Organization's own party and an account-less family member: 404
    - a PRIVATE or foreign group's terms: 404; a malformed id: 400
    - `Cache-Control == PUBLIC_CACHE_CONTROL`
    - exact key sets
    - constant statements for 1 vs N groups and 1 vs N terms
  - (d) Name spots, with the owner or lister founding an Organization:
    - N1 `owner_name` (`test_my_reservations.py`)
    - N2 public term `lister_display_name` = Organization name, while a logged-in viewer's `reservation.by_name` stays the person (`test_public_term.py`), plus the browse list (`test_term_item_listings.py`), including a lister without a profile being skipped with a 200 (no 500)
    - N3 the take notification text „…ustal szczegóły z … na czacie” names the Organization (`tests/test_personal_pickup.py`, which already asserts that text)
    - N4 `counterpart_name` = Organization name for the asker's view, and the profile name for the owner's view even when the asker owns an Organization; `sender_name` stays the person (`test_item_conversations.py`, `test_conversation_inbox.py`)
    - N5 `proposer_display_name` (extend the `tilcq` test in `test_term_item_listings.py`, where `proposers[0]` already founds an Organization)
    - The existing statement-count tests for reservations, inbox and swap offers stay equal; the public term +1 is pinned by `tests/test_reserved_listings.py:507` (1 vs 5 listings). All count tests stay relative (1 vs N).
  - (e) An event attendee who owns an Organization keeps the profile name on the event page (`test_event_page.py`).
- **Rewrite on purpose (frontend):**
  - `src/test/partyProfileViewState.test.ts:48`: „Organization owner keeps their profile” becomes two rows: `is_me` keeps the content, and a visitor gets a redirect with the query.
  - `src/test/PartyProfilePage.test.tsx:314`: the owner stays and sees the R8 copy and link. Add: a visitor ends at `/akademia-orlik?…` (`getTestLocation`). Add: the owner (`is_me: true`, `organization` set) is never redirected from their own profile — `getTestRouter().calls` does not grow.
  - `src/test/OwnerItemsPage.test.tsx:264` and `src/test/OwnerMeetingsPage.test.tsx:150`: keep the slug-null cases. Add: a party URL with `owner.slug` redirects to `/<slug>/items?event=e9` / `/<slug>/meetings?x=1` via `replace` (a neutral query; the items filter is component state, not a URL param, so no URL-filter work), and an Organization URL never redirects.
- **Add (frontend):**
  - `it.each` rows in `ownerItemsViewState.test.ts`, `ownerMeetingsViewState.test.ts` and `groupTermsViewState.test.ts`, and a new `organizationGroupsViewState.test.ts` (loading, 404, error, party content, party redirect, Organization content, a failed refresh keeping content).
  - `OrganizationGroupsPage.test.tsx` / `GroupTermsPage.test.tsx`: a party URL calls `getPartyGroups`/`getPartyGroupTerms`, renders the person strip „← Profil” and links cards under `/<party-id>/…`; a party URL with an Organization redirects. Mock the new API functions with `vi.mock` factories and fully typed fixtures without `as` casts.

### Standards Compliance
- `standards/backend/api.md`: plural REST paths mirroring the Organization routes; responses built in the application layer.
- `standards/backend/security.md`: PUBLIC via the matrix row `GET ^/api/public/.*$`, no new row; the cache headers per route as above, written only on success.
- `standards/backend/queries.md`: batched `IN` lookups, constant statement counts, no N+1 (the lister loop is removed).
- `standards/backend/models.md`: cross-context access only through `infrastructure/*_acl.py`; the `app/pages` boundary (`tests/test_module_boundaries.py`).
- `standards/backend/time.md`: `clock.local_now()` in the shared builders, which are already guarded for `app/pages`.
- `standards/testing/backend-testing.md`: exact key sets, `count_queries`, 2–8 tests per feature, the `test_<operation>_<scenario>_<expected>` naming.
- `standards/frontend/components.md`: thin route files; discriminated view state in `*ViewState.ts` with `it.each`; router access only through `src/routing/navigation.tsx`; no browser globals during render (`Navigate` runs in an effect).
- `standards/frontend/data-fetching.md`: hooks in `src/hooks` wrapping `src/api`; array keys with the resource prefix constant first; the viewer kept out of the keys for unpersonalised reads.
- `standards/frontend/accessibility.md`: reused blocks keep their headings and focus rings; the redirect skeleton keeps `aria-busy` and „Wczytywanie…”.
- `standards/frontend/frontend-testing.md`: `renderWithRoute`, `getTestLocation`/`getTestRouter().calls`, typed fixtures, `createQueryWrapper()`.
- `standards/global/minimal-implementation.md`: reuse response models and builders; no new fields, modules or stubs.

## Out of Scope
- A suspend-Organization feature (only its fallback is tested, through SQL).
- Server-side redirects and SEO handling of the person URLs.
- New links, menu items or entry points.
- Chat sender names and message bubbles.
- Backfilling stored notification or message texts.
- The PRIVATE-group terms link 404 from `GroupsView`.
- The search group tile's person fallback (`search.py:870-876`).
- Admin screens.
- Profile `nearest` changes (I6), and adding Organization info to participant payloads (I4).
- `k-<hash>` group terms URLs of Circles without an organizer.
- Redirecting old `/<party-id>/event/<id>` and `/<party-id>/group/<gid>/term/<tid>` links of a person who owns an Organization (user decision). The page content already shows the Organization as the organizer, and the backend ignores that prefix segment, so these links keep working as they are.
- The other per-item reads on the browse/mine term listings path (`_resolve_item_display_info`, `_resolve_listing_status`).

## Success Criteria
- `/<org-slug>/meetings` and the `/<org-slug>/items` nearest date never include a date the owner only attends. Party URLs of people without an Organization still do.
- Every `/<party-id>`, `/items`, `/meetings`, `/groups` and `/group/<gid>/terms` URL of a person with an active Organization ends on the Organization's equivalent with the query string kept. The owner's own `/<party-id>` stays on the editor with the R8 card.
- `/<party-id>/groups` and `/<party-id>/group/<gid>/terms` render for a person without an Organization, and the „Moje grupy” and „Inne terminy grupy” links no longer 404 for PUBLIC groups.
- N1–N5 show the Organization name when the owner or lister has one. Reservers, guests and chat senders stay persons.
- Party items, meetings, groups and group terms, public term listings, reservations, swap offers, inbox and conversation stay constant in row count, within the budget table's deltas (relative 1-vs-N tests). On browse/mine term listings only the lister-name part drops from N to 2; the rest of that path is unchanged. A browse/mine lister without a profile is skipped, never a 500. The boundary, clock and existing statement-count tests pass.
- Ending the OWNER membership (`valid_to`) makes every spot and redirect fall back to the person with no data change.
- The changed and new backend and frontend tests pass, along with ruff, mypy, eslint and `tsc` with no new findings over the baseline.

## Revision history
- 2026-12-07, after `verification/spec-audit.md` (user: "fix everything"):
  - M1: `get_party_groups` / `get_party_group_terms` placed in `organization_page.py` (one-way dependency on `owner_pages`); routes in `router/owner_pages.py`.
  - M2: the constant-statements criterion scoped to named reads; browse/mine only the lister-name part; public term +1 pinned by `tests/test_reserved_listings.py:507`.
  - M3: a browse/mine lister without a profile is skipped like the public path (`:818`), never a `KeyError`/500; test added.
  - L1 view-state order per module; L2 R8 heading without inner quotes (mockup); L3 TL;DR cost "+0 to +2"; L4 viewer-dependence wording; L5 `list_public_term_item_listings`; L6 N3 test in `tests/test_personal_pickup.py`; L7 N3 cost on PERSONAL take and propose; L8 "+2" as an upper bound, relative count tests; L9 `slug_resolver.py:20-23` and `api/organizations.ts:150` added to R7; L10 owner never redirected from their own profile (test); L11 neutral `?event=e9` query in the items redirect test.
  - User decision: old `/<party-id>/event/<id>` and `/<party-id>/group/<gid>/term/<tid>` links are not redirected (Out of Scope, Key Decisions).
