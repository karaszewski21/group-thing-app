# Codebase Analysis Report

**Date**: 2026-12-07
**Task**: Organizer identity display — organizing or listing = the Organization, attending as a guest = the person
**Description**: Show an organizer in public under one rule: "organizujesz lub wystawiasz, więc jesteś organizacją; przychodzisz jako gość, więc jesteś osobą". The Organization's name and slug are looked up live through `get_own_organization`, so when the Organization is suspended the page falls back to the person. Scope: (1) `/<org-slug>/meetings` and the nearest date on `/<org-slug>/items` show only the owner's own meetings; (2) when a person has an active Organization, the person pages `/<party-id>`, `/<party-id>/items` and `/<party-id>/meetings` redirect to the Organization (a proposal the user still has to confirm); (3) an event author is shown under the Organization name, but "Pokaż więcej" links to `/<party-id>/items`, and guests stay persons. Already done, not committed: `organizer_display_name` on the group term page and on "Moje zapisy" (`public_view.py` + `tests/test_public_term.py`).
**Analyzer**: codebase-analyzer skill (3 Explore agents: File Discovery + Code Analysis (backend), File Discovery + Context Discovery (frontend), Context Discovery (tests))

---

## TL;DR
- Links already follow the rule: every public path uses `derive_party_slug`/`derive_organizer_slug`, which gives the live Organization slug, else the party id. The mismatches are in the **lists of dates** and in **display names**.
- (1) is a one-flag fix. `owner_pages.py` calls `list_owner_dates` with the default `own_only=False`, so Organization meetings and the nearest date also include dates the owner only attends. `organization_page.py` already passes `own_only=True`.
- (2) needs new backend data plus a redirect in the frontend. One trap: the person's own editing page (`ProfileOwnerPage`, reached from "Mój profil") exists only at `/<party-id>`. A blanket redirect would make it unreachable for anyone who owns an Organization.
- (3) works today: `events/page.py` shows the Organization name, `ParticipantItemsPreview` "Pokaż więcej" goes to `/${partyId}/items`, and attendees show their profile names. Once (2) is in place, that link redirects to the Organization unless (2) has exceptions.
- No schema change or migration. Roughly 6–10 backend functions, 4–6 frontend files, and about 8 tests that pin the current behaviour and must be rewritten on purpose.

## Key Decisions
- **Pass `own_only=True` in `owner_pages.py` for Organization URLs (do not change the default)**. The same flag already exists end to end (`list_upcoming_public_terms_for_party(own_only)`, `list_upcoming_events_for_parties(authored_only)`) and the organization layout uses it. Person URLs keep attended dates, which is guest behaviour and matches the rule.
- **Build the redirect from what the backend says, not from a guessed slug**. `/parties/{id}/items` and `/parties/{id}/meetings` carry no Organization info today, because `owner.slug` is always `None` from `person_summary`. The stale frontend comment in `api/ownerItems.ts:127` already describes this contract: "slug set on a party URL means an Organization owner: redirect". Filling `owner.slug` (or a new `organization` field) on party URLs makes that comment true.
- **Use the existing view-state redirect pattern** (`{kind:"redirect"}` + `<Navigate replace>`, as in `itemPageViewState.ts`) in `resolvePartyProfileView` and in the owner items/meetings pages. A server `redirect()` is possible only for `/<party-id>`, and only with a new `getPartyProfileOnServer` loader. It is optional.
- **Never redirect the owner's own profile (`is_me`)**. Keep `ProfileOwnerPage` reachable, or move its editing to another place in a separate task.
- **Point the event author's "Pokaż więcej" at the person page, not the Organization's items**. This is the user's explicit wish for (3), so the person page under (2) needs an exception or a different target. See Open Questions.

## Open Questions / Risks
- **(2) and (3) conflict.** If `/<party-id>/items` always redirects an Organization owner, then the author's "Pokaż więcej" → `/<party-id>/items` from (3) lands on the Organization anyway. The user must choose one of three options: (a) accept that, (b) leave `/<party-id>/items` without a redirect, or (c) add a `?as=person` style exception.
- **The `is_me` trap.** `MyProfileRedirect` (`/profile`), the "Mój profil" link in `AccountView` and `ProfileOrganizerInvite` all lead to `/<party-id>`. Exempting `is_me` from the redirect is the simplest answer. It also means the owner sees a different page than visitors do.
- **Party items 404.** `get_party_owner_items` returns 404 when nothing is listed or the profile is missing. The redirect check has to come before that 404, or the Organization owner with no person-listed items gets a 404 instead of a redirect.
- **Suspended Organization fallback.** Every lookup must stay live (`get_own_organization` / `get_own_organizations_by_party_ids` / `organizations_acl.owned_organization`). No cached or denormalised slug, so a suspended Organization falls back to the person at once.
- **Ambiguous profile-name spots, which need a decision for each one:** `term_item_listings.py:806` / `597-639` (lister names on a term, which is "listing", so arguably the Organization); `my_reservations.py:113-178` (`owner_name` is the profile name while `item_path` uses the Organization prefix, a name/link mismatch); `swap_offers.py:102-130` (`proposer_display_name` is the profile name, but the docstring at line 9 says Organizations); `reservation_context.py:286-289` → `term_item_listings.py:850` ("ustal szczegóły z {owner_display_name}"); messaging `counterpart_name`/`sender_name` (profile name, `owner_slug` is the Organization). None of these are in the stated scope. They should go to the user as follow-ups rather than be changed silently.
- **Item page owner vs party items owner.** `owner_items.py:37 owner_summary` (Organization name + slug), used by `item_actions.py:149/152`, disagrees with `person_summary` on `/<party-id>/items`. Today this difference is deliberate, and redirect (2) removes it.
- **Broken party-id links outside the scope.** `GroupsView.tsx:33` and `TermSignUp.tsx:85-86` build `groupTermsPath(organizer_slug)`, and the group routes 404 for a party id. This happens only when the organizer has no Organization. Redirecting `/<party-id>/groups` would also fix it, but that is a scope decision.

---

## Summary

The links on the public site already follow "Organization when it exists, else the person". This task changes two things: which dates appear on Organization pages (only the owner's own dates, through `own_only=True`), and whether a person page of an Organization owner redirects to the Organization. That second change needs one new piece of data on the party responses and a frontend redirect state. Item (3), the event author, works today and only needs regression tests plus a decision on how it interacts with the redirect.

---

## Files Identified

### Primary Files

**src/backend/app/pages/application/owner_pages.py** (394 lines)
- `list_owner_dates` 137 (`own_only=False` default), `get_owner_nearest` 192 (no `own_only`, used by `_build_page` 240 for both organizer and party items, and by `get_party_profile`), `_organization_link` 200, `person_summary` 210 (slug always `None`), `get_organization_owner_items` 249, `get_party_owner_items` 265 (404 rule), `get_party_profile` 294, `_list_owner_meetings` 332 (`own_only=False`), `get_organization_owner_meetings` 372, `get_party_owner_meetings` 385.
- This is where (1) is fixed and where the redirect data for (2) comes from.

**src/backend/app/pages/application/organization_page.py** (225 lines)
- `get_organization_layout` 127 passes `own_only=True` at lines 142/153. It is the reference behaviour and the only caller that passes the flag today.

**src/backend/app/events/page.py** (229 lines)
- 170-178, 212: `author_display_name` = Organization name, else profile name, else "Użytkownik"; `participant[0]` the same. 185-195: attendees use profile names. This already satisfies (3).

**src/backend/app/groups/application/public_view.py** (483 lines, modified, not committed)
- `_resolve_organizer` 59 / `get_public_circle_view` 199: Organization name first (already done). Guardians 333-342 and `claimed_by_name` use profile names, which is correct for attendees.

**src/backend/app/groups/schemas.py**
- 607-611: the `OwnerSummaryResponse` docstring says `display_name` is the Organization name "when there is one", which is false for `person_summary`. Fix it together with (2).

**src/frontend/src/features/profile-public/partyProfileViewState.ts** (38 lines) and **PartyProfilePage.tsx** (51 lines)
- `resolvePartyProfileView` has no redirect kind (its comment says "An Organization owner keeps their own profile"). This is the natural place for `{kind:"redirect"}`. `is_me` → `ProfileOwnerPage`.

**src/frontend/src/features/... OwnerItemsPage.tsx (24-32), OwnerMeetingsPage.tsx (149-157)**
- These pages split organization and party URLs. The redirect for `/<party-id>/items` and `/<party-id>/meetings` goes here.

**src/frontend/src/api/ownerItems.ts**
- `OwnerItemsPageResponse.owner {party_id, display_name, slug|null}`, `PartyProfileResponse.organization {name, slug}|null`, and the stale comment at :127 describing the intended redirect contract.

### Related Files

**src/backend/app/groups/domain/organizer_slug.py** (23-42): `derive_party_slug`/`derive_organizer_slug`, the single slug rule.
**src/backend/app/organizations/service.py**: `get_own_organization` 93, `get_own_organizations_by_party_ids` 113 (batched), `get_owner_party_id` 133.
**src/backend/app/search/infrastructure/organizations_acl.py:38**: `owned_organization` (LATERAL, earliest Organization wins).
**src/backend/app/groups/infrastructure/repository.py**: `list_upcoming_public_terms_for_party` 1402 (`own_only`), `count_owner_public_terms` 1306.
**src/backend/app/groups/infrastructure/events_acl.py**: `list_upcoming_events_for_parties` 126 (`authored_only`), `count_upcoming_authored_events` 181, `author_slugs` 205.
**src/backend/app/groups/infrastructure/slug_resolver.py:40**: `resolve_organizer_slugs`.
**src/backend/app/groups/application/owner_items.py** (45 lines): `owner_summary` (Organization-first) for the item page owner.
**src/backend/app/groups/application/item_links.py:19**: `item_path` with the Organization prefix.
**src/backend/app/search/application/search.py**: 835-861 term/event subtitle (OK); 870-876 the group tile subtitle shows only the Organization name, with no person fallback (minor gap).
**src/frontend/src/app/(public)/[slug]/page.tsx** (21 lines): `isPartyId` → `PartyProfilePage`, else `PublicOrganizationPage`. No redirect.
**src/frontend/src/api/server.ts** (44 lines): `serverGet` loaders. There is no party profile loader (one is needed only for a server-side redirect).
**src/frontend/src/features/.../ParticipantItemsPreview.tsx**: `:39 itemPagePath(partyId)`, `:93` "Pokaż więcej" → `/${partyId}/items`.
**src/frontend/src/features/.../eventViewModel.ts** 21-29, 43-46; **termViewModel.ts** 39-55, 76-79: Organization slug else party id for the organizer chip (correct).
**ProfileNearest.tsx:23** (hard-coded `/${owner.party_id}/meetings`), **ProfileItems.tsx:58**, **ProfileOrganizerInvite.tsx:39-55**, **MyProfileRedirect.tsx:11**, **AccountView.tsx:46, 80-118**, **OwnerPageHeader.tsx:120-136** (modified, not committed), **OwnerItemsPickup.tsx:15**, **OwnerItemsList.tsx:51**, **ItemOwner.tsx**, **ItemPage.tsx + itemPageViewState.ts** (the existing redirect pattern), **routing/navigation.tsx:124-129** (`Navigate`).
**src/frontend/src/utils/appHelpers.ts:275-277**: stale comment about `organizer_slug`.

---

## Current Functionality

### Key Components/Functions

- **derive_party_slug / derive_organizer_slug**: the live Organization slug, else the party id. Every public link uses it.
- **list_owner_dates(party_id, limit, own_only=False)**: upcoming PUBLIC-circle terms the party leads **or RSVPs to**, plus events it authored **or attends**. With `own_only=True` only the led or authored ones.
- **get_owner_nearest**: the first of `list_owner_dates` with no `own_only`. It is used on both `/<org-slug>/items` and `/<party-id>/items` and on the party profile.
- **_list_owner_meetings**: the same with `own_only=False`, for both the Organization and party meetings endpoints.
- **person_summary**: profile name, `slug=None`, used on party URLs even when the person owns an Organization.
- **owner_summary**: Organization name + slug, else the profile. Used on the item page.
- **resolvePartyProfileView**: returns not-found / owner / visitor views. It has no redirect.

### Data Flow

Organization URL `/<org-slug>/items` → frontend `OwnerItemsPage` → `GET /api/public/organizers/{slug}/items` → `resolve_organization_owner` (slug → owner party) → `_build_page` → `get_owner_nearest(party)`. Because `own_only` is False, the nearest date can be a term or event the owner only attends. `/<org-slug>/meetings` → `get_organization_owner_meetings` → `_list_owner_meetings(own_only=False)` has the same leak. Party URL `/<party-id>` → `GET /api/public/parties/{id}` → `get_party_profile` → `person_summary` + `organization {name, slug}`. The frontend renders the person page with an "Organization" link and never redirects.

---

## Dependencies

### Imports (What This Depends On)
- `organizations/service.py` (live Organization lookup, single and batched), the `groups_acl` functions (terms/events with the own flags), `locations_acl`, `clock.local_now()`.

### Consumers (What Depends On This)
- **Frontend OwnerItemsPage / OwnerMeetingsPage / PartyProfilePage / ProfileNearest**: render the owner, the nearest date and the meetings.
- **organization_page.py**: shares the groups/events functions (already own-only).
- **Event page, term page, search tiles**: rely on the same slug rule.

**Consumer Count**: about 8 frontend files, 3 backend modules
**Impact Scope**: Medium. Public pages only, no write paths and no schema, but URL behaviour (redirects) is visible to every visitor and to SEO.

---

## Test Coverage

### Test Files
- **tests/test_owner_meetings.py**: :42 Organization meetings, terms and events merged, PRIVATE excluded; :85 person without an Organization; **:102 `test_getPartyMeetings_organizationOwner_staysThePerson`** (pins no redirect data); :116 statement count; :139 tiles. Attended meetings are not covered.
- **tests/test_owner_items_page.py**: OWNER_KEYS/NEAREST_KEYS; **:161** party URL of an Organization owner → slug `None`, not the Organization name; **:222 `test_getOwnerItems_nearest_earliestOfAttendedTermAndEvent`** and **:309 `..._attendedEventUntilWithdrawn`** (pin attended dates in nearest; check whether they use the party or the Organization URL, and keep them on the party URL); :283 statement count.
- **tests/test_party_profile.py**: **:174 `..._organizationOwner_staysThePersonWithOrganizationLink`**; :151/:164 nearest from an authored event / led circle; :59 child 404 also on /meetings.
- **tests/test_organizer_page.py**: :214 own-only stats (the reference). Helpers `_organization_slug` :49, `_circle` :57, `_term` :69, `_listed_items` :100, `_in_days` :122, `_event` :135.
- **tests/test_event_page.py**: :312 author with an Organization → Organization name/slug, participant[0] the Organization name; :524 author without an Organization. Helpers `_attend` :107, `_register_with_party` :82.
- **tests/test_public_term.py**: :462 new organizer display name test (not committed); `_create_organization` :386.
- **tests/test_item_actions.py**: OWNER_KEYS. The owner's Organization name/slug is not asserted.
- **Frontend**: `OwnerMeetingsPage.test.tsx:150`, `OwnerItemsPage.test.tsx:264`, `PartyProfilePage.test.tsx:314`, `partyProfileViewState.test.ts:48` (all pin "no redirect"); `ItemDetailPage.test.tsx:1547/1565` (the item redirect pattern); `EventPage.test.tsx:248, :189`; `ParticipantItemsPreview.test.tsx:75`; `TermPage.test.tsx:327`; `ssrSafety.test.tsx:418`; `proxy.test.ts:45`.
- **Helpers**: `test_term_item_listings.py` `_register` :118, `_rsvp` :160, `_create_circle_and_term` :126; event attend `POST /api/events/{id}/attendances` json={} → 201, withdraw 204; conftest `count_queries` :115, `freeze_local_now` :152, `create_location` :210.

### Coverage Assessment
- **Test count**: about 25 relevant backend tests and about 10 frontend tests.
- **Gaps**: attended meetings on the meetings endpoints; Organization meetings vs the Organization layout (no test pins the difference); profile nearest from attended dates; the item actions owner naming; no frontend redirect tests for party pages.
- **Tests that must change on purpose**: test_owner_meetings :102, test_owner_items_page :161 (plus possibly :222/:309), test_party_profile :174, PartyProfilePage.test :314, partyProfileViewState.test :48, OwnerMeetingsPage.test :150, OwnerItemsPage.test :264.

---

## Coding Patterns

### Naming Conventions
- **Components**: PascalCase feature components in `src/features/<domain>/`, with pure `resolve…View()` in `*ViewState.ts`.
- **Functions**: snake_case services (`get_party_owner_items`), `_private` helpers; `own_only`/`authored_only` keyword-only flags.
- **Files**: `tests/test_<feature>.py`, `src/test/<Page>.test.tsx`.

### Architecture Patterns
- **Style**: functional service modules. `app/pages` is read-only and reaches other modules only through `infrastructure/*_acl.py` (boundary test `tests/test_module_boundaries.py`).
- **State Management**: TanStack Query hooks; the redirect is a view-state kind rendered as `<Navigate replace>`.
- **Constraints**: fixed statement counts (`count_queries` tests), so the extra Organization lookup on party URLs must be batched or folded into the existing reads; exact key-set assertions in response tests; `set_personalised_cache_headers` on personalised public routes.

---

## Complexity Assessment

| Factor | Value | Level |
|--------|-------|-------|
| File Size | owner_pages.py 394, others < 500 | Low-Med |
| Dependencies | ~5 ACL/service imports | Medium |
| Consumers | ~8 frontend files + 3 backend modules | High |
| Test Coverage | ~35 tests, several pin current behaviour | Medium (good, but needs rewrites) |

### Overall: Moderate

Part (1) is simple. Part (2) touches backend response data, frontend redirects in 2–3 views and the `is_me` exception, and needs the decision on how it interacts with (3). Part (3) is verification only.

---

## Key Findings

### Strengths
- One slug rule everywhere, with live lookups (a suspended Organization falls back correctly).
- `own_only` already exists end to end, and the Organization layout proves it works.
- An established client-side redirect pattern (`itemPageViewState`) and a server-side `redirect()` pattern (`product/page.tsx`, `appearance/page.tsx`).

### Concerns
- Organization meetings and the nearest date include dates the owner only attends, which contradicts the Organization layout stats on the same Organization.
- `person_summary` hides the Organization on party URLs, so the frontend cannot redirect without new data.
- Misleading docs: the `OwnerSummaryResponse` docstring, the `ownerItems.ts:127` comment, the `appHelpers.ts:275` comment, and the `swap_offers.py:9` docstring.
- Name/link mismatches in "Moje rezerwacje", swap proposals and messaging (profile name next to an Organization link).

### Opportunities
- Redirecting `/<party-id>/groups` and group terms would also fix the broken `groupTermsPath(party id)` links in `GroupsView.tsx:33` and `TermSignUp.tsx:85`.
- Group tile subtitle person fallback in search (`search.py:870-876`).

---

## Impact Assessment

- **Primary changes**: `owner_pages.py` (`own_only=True` for Organization URLs in `_build_page`/`_list_owner_meetings`; Organization info on party responses), `groups/schemas.py` (docstring/field), `partyProfileViewState.ts`, `PartyProfilePage.tsx`, `OwnerItemsPage.tsx`, `OwnerMeetingsPage.tsx`, `api/ownerItems.ts`.
- **Related changes**: `ProfileNearest.tsx`, `ProfileOrganizerInvite.tsx`, `AccountView.tsx`/`MyProfileRedirect.tsx` (only if `is_me` handling changes), `ParticipantItemsPreview.tsx` (only if (3) needs a different target after (2)), optionally `[slug]/page.tsx` + `api/server.ts` for a server-side redirect.
- **Test updates**: rewrite the ~8 pinning tests listed above. Add backend tests for Organization meetings/nearest excluding attended dates and party URL Organization data, keeping the statement counts. Add frontend view-state table rows for the redirect (incl. `is_me` and a suspended Organization), and redirect render tests.

### Risk Level: Medium

Read-only and with no migration, but the redirect changes public URL behaviour, can make the owner's profile editing unreachable, and conflicts with (3) unless decided first. Statement-count tests limit how the extra Organization lookup is added.

---

## Recommendations

**Modifying existing code:**
1. **(1) Organization's own meetings only.** Thread `own_only` through `get_owner_nearest` and `_list_owner_meetings`. Pass `True` from the Organization entry points (`get_organization_owner_items`, `get_organization_owner_meetings`). Keep `False` for party URLs, the guest view. Add tests: an owner who RSVPs to a foreign term or attends a foreign event does not see it on `/organizers/{slug}/meetings` or as the nearest date on `/organizers/{slug}/items`, but still sees it on the party URLs.
2. **(2) Redirect data.** On `/parties/{id}`, `/parties/{id}/items` and `/parties/{id}/meetings` return the live Organization slug (fill `owner.slug` or add `organization`), looked up with `get_own_organization` within the existing statement budget. Do it before the "nothing listed" 404 in `get_party_owner_items`. Otherwise a 404 hides the redirect.
3. **(2) Frontend.** Add `{kind:"redirect", to}` to `resolvePartyProfileView` (skipped when `is_me`) and the same check in `OwnerItemsPage`/`OwnerMeetingsPage` for party URLs. Render `<Navigate replace>` and keep the search parameters, as `ItemPage` does. Server-side `redirect()` for `/<party-id>` is optional (it needs `getPartyProfileOnServer`). Prefer the client route first, to match the items/meetings pages.
4. **(3)** Add no code until the redirect conflict is decided. Add a regression test that an attendee's name on the event page stays the profile name even when the attendee owns an Organization (not covered today).
5. Fix the misleading docstrings/comments listed under Concerns in the same change.
6. Do not touch the ambiguous profile-name spots (listings on terms, reservations, swap proposals, messaging) without a decision from the user. List them as follow-ups.

---

## Next Steps

Invoke the gap analysis with this report. First present the user with the decisions, in Polish: (a) the (2)/(3) "Pokaż więcej" conflict, (b) the `is_me` exception for the owner's profile, (c) whether `/<party-id>/groups` is in scope, and (d) which ambiguous profile-name spots, if any, join this task.
