# Gap Analysis: Organizer identity display

## TL;DR
Links already resolve Organization-else-person live, but four things do not follow the rule yet: Organization date lists include attended dates (no `own_only=True` in `owner_pages.py`), person URLs never redirect, `/<party-id>/groups` and group terms 404 for everyone, and five listing name spots use the profile name. No schema or migration. The profile redirect needs no backend change (`PartyProfileResponse` already carries `organization` + `is_me`). Items/meetings need the Organization slug on party responses, and the person-without-Organization group pages need new party endpoints or a link change. Risk medium, effort medium.

## Key Decisions
- Characteristics: modifies existing code (yes), involves data operations (read-only display data), UI heavy (redirects, view states, headers). No reproducible crash, but (1) is a real defect: Organization meetings and the items page nearest date contradict the Organization layout. No new entities or tables.
- Change type: modificative (public URL behaviour and display names change on purpose). Compatibility: moderate. No API removals; about 8 tests that pin current behaviour get rewritten deliberately.
- The `/<party-id>` redirect can be built from the existing response: `organization !== null && !is_me` → redirect to `/<organization.slug>`. Backend unchanged for the profile.
- "Suspended" today means only that the OWNER membership got `valid_to` set. No code path sets it (no suspend feature), so fallback tests must set it with SQL. Every lookup is already live (`get_own_organization`, `get_own_organizations_by_party_ids`), so nothing may be cached or denormalised.

## Open Questions / Risks
- Statement budgets: party items/meetings add one constant Organization lookup. The swap offers, Moje rezerwacje and inbox paths already run `get_own_organizations_by_party_ids` for the path prefixes, so names come at zero extra statements if the helper returns the Organization object (name + slug) instead of only the slug. The term item list (`term_item_listings.py:806`) and the personal reservation context (`reservation_context.py:286`) need +1 batched statement.
- The term listing's `party_names` (`reserved_by.py`) feeds the lister names. Reserver names (`by_name`) come from a separate dict and must stay person names (a taker is a guest). Do not switch `load_reserved_by_names` wholesale.
- Once the profile redirects visitors, a person's attended dates are no longer visible publicly anywhere except to the owner on their own profile. This follows the rule but is a visible change.
- `ProfileNearest.tsx:23` links the owner's nearest date to `/<party-id>/meetings`. For an Organization owner that redirects to the Organization meetings (own only), which may not contain the attended date shown as "nearest".
- `get_party_owner_items` returns 404 when nothing is listed. The Organization check must run before that, or an Organization owner with zero items gets a 404 instead of the redirect.
- `GroupsView.tsx:33` builds the terms link for PRIVATE groups too, and the Organization groups endpoint lists only PUBLIC groups, so a private group's link 404s even with an Organization. This is an existing gap that the redirect does not fix.
- Client redirects show the skeleton briefly, then `<Navigate replace>`. A server `redirect()` cannot honour `is_me` for `/<party-id>`, because the `api/server.ts` loaders are anonymous by standard.

## Summary
- **Risk Level**: Medium
- **Estimated Effort**: Medium (about 10 backend functions in 7 files, about 10 frontend files, and roughly 15 test changes and additions)
- **Detected Characteristics**: modifies_existing_code, involves_data_operations (read paths), ui_heavy

## Task Characteristics
- Has reproducible defect: no. The (1) leak is a behavioural gap, covered under Behavioral Changes.
- Modifies existing code: yes
- Creates new entities: no (at most new read endpoints for party groups, depending on decision C1)
- Involves data operations: yes, read and display only
- UI heavy: yes

## Gaps Identified

### Missing Features
- **Person-URL redirect.** `resolvePartyProfileView` (`features/profile-public/partyProfileViewState.ts`), `resolveOwnerItemsView` and `resolveOwnerMeetingsView` have no `{kind:"redirect"}`. The pattern exists in `features/product/itemPageViewState.ts:41`.
- **Organization slug on party items/meetings responses.** `person_summary` (`owner_pages.py:210`) always returns `slug=None`. The comment in `api/ownerItems.ts:127` already describes the missing contract.
- **Party group pages.** `/<party-id>/groups` calls `GET /api/public/organizations/{party-id}/groups`, and `/<party-id>/group/<gid>/terms` calls `.../groups/{gid}/terms`. `resolve_organization_owner` 404s both for every person, with or without an Organization. Both view states (`organizationGroupsViewState.ts`, `groupTermsViewState.ts`) also require a `PublicOrganizationResponse`. Broken links: `GroupsView.tsx:33`, `TermSignUp.tsx:86`.

### Incomplete Features
- **Organization dates.** `get_owner_nearest` (`owner_pages.py:192`) and `_list_owner_meetings` (`:332`) call `list_owner_dates` without `own_only`. `organization_page.py:142/153` passes `own_only=True`. The fix: an `own_only` parameter threaded from `get_organization_owner_items`/`get_organization_owner_meetings` (True). Party URLs keep False, though they become reachable only for a person without an Organization.
- **Listing names** (user decision 4). Currently the profile name; needed: Organization name else profile.
  - `my_reservations.py:113-178` `owner_name`. The `party_path_prefixes` lookup already fetches the Organizations.
  - `term_item_listings.py:597-606` `_resolve_lister_display_names` (N+1 per distinct lister on the panel list path) and `:806` `names.party_names` (public term).
  - `reservation_context.py:286-289` `PersonalContext.owner_display_name` → `term_item_listings.py:850` "ustal szczegóły z …". The notification text is persisted when written, so old bells keep the old name.
  - Messaging: `conversations.py:214-224` and `inbox.py:82-125`, `counterpart_name` when the counterpart is `conversation.owner_party_id`. `list_party_slugs` already loads the Organizations.
  - `swap_offers.py:102-130` `proposer_display_name`. `party_path_prefixes` is already loaded.

### Behavioral Changes Needed
- `/<org-slug>/meetings` and the `/<org-slug>/items` nearest date: from "led or attended" to "led or authored only".
- `/<party-id>`: visitors are redirected to `/<org-slug>`. The owner keeps `ProfileOwnerPage`.
- `/<party-id>/items`, `/meetings`, `/groups` and `/group/<gid>/terms` of an Organization owner go to the Organization equivalents.
- Stale docs to fix: `groups/schemas.py:607-611`, `api/ownerItems.ts:127`, `utils/appHelpers.ts:275-277` (`k-<hash>` exists only for Circles without an organizer; persons get their party id), `swap_offers.py:9`, and the `PartyProfilePage`/`resolvePartyProfileView` docstrings ("stays the person's page").

## User Journey Impact Assessment

| Dimension | Current | After | Assessment |
|---|---|---|---|
| Visitor reaches an organizer | Links already go to the Organization; a stale or shared `/<party-id>` link shows the person page with an Organization link | Every path lands on the Organization | ✅ |
| Visitor on `/<org-slug>/meetings` | Sees dates the owner only attends, shown as the Organization's | Only the Organization's own dates | ✅ (fixes a contradiction with the layout stats) |
| Owner ("Mój profil", `/profile`, `ProfileOrganizerInvite`) | `/<party-id>` editor | Unchanged (is_me exemption); the editor's "all items/meetings" links hop to the Organization | ⚠️ the nearest-date link may point at a list without that date |
| Organizer without an Organization: "Moje grupy" → terms, full term → "Inne terminy grupy" | 404 | Reachable (C1) | ✅ once decided |
| Guest who owns an Organization, on someone else's event/term | Profile name; "Pokaż więcej" → `/<party-id>/items` (person list); item links hop via the item page redirect | Profile name; links land on the Organization (via a redirect hop or a direct path, I2) | ✅ |
| Taker in Moje rezerwacje / chat / swap list | Profile name next to an Organization link | Organization name next to an Organization link | ✅ consistent |

Discoverability is unchanged: no new UI controls, only targets and names change. Personas: visitor (anonymous and logged in), owner, guest, and an organizer without an Organization are all covered above.

## Data Lifecycle Analysis

### Entity: Organization identity (derived, read-only)

| Operation | Backend | UI | Access | Status |
|---|---|---|---|---|
| CREATE (founding) | `create_own_organization`, OWNER membership `valid_to NULL` | `/organization` founding | AccountView | ✅ unchanged |
| READ (live name/slug) | `get_own_organization` / `get_own_organizations_by_party_ids` / `owned_organization` | link builders everywhere; names in 5 spots missing | public pages | ⚠️ the 5 name spots and the party responses are gaps |
| UPDATE (rename/slug) | existing | existing | existing | ✅ live lookups pick it up; persisted notification text does not, which is accepted |
| "Suspend" (membership closed) | no code path sets `valid_to` | none | none | ✅ fallback is automatic through the live lookups; a manual SQL test is needed |

- **Founded later**: the next read of any party URL redirects (the profile and items party routes use `set_personalised_cache_headers`, and the meetings party route uses plain `PUBLIC_CACHE_CONTROL`, so there is up to about 60 s of delay through shared caches; an Organization-only redirect hint needs no new personalisation). Older person URLs in notifications or chats now hop to the Organization.
- **Suspended later**: `/<org-slug>` 404s (`resolve_organization_owner` finds no owner). Party URLs stop redirecting and show the person again. Names fall back to the profile. Links rendered earlier with the Organization slug 404. This is existing behaviour, not in scope.
- **Completeness**: 100% for the scoped operations. No orphaned operations; this task adds no CRUD surface.

## Issues Requiring Decisions

### Critical (Must Decide Before Proceeding)
1. **C1: What `/<party-id>/groups` and `/<party-id>/group/<gid>/terms` show for a person without an Organization.** Today both 404 for every person. The group pages are built around `PublicOrganizationResponse`, with its header, logo and palette.
   - Options: (A) New public party endpoints `GET /api/public/parties/{id}/groups` and `.../groups/{gid}/terms`, reusing `list_owner_public_groups`/`list_group_upcoming_terms` with `_account_profile` 404 rules. They return the Organization slug for the redirect. Frontend: a person variant of both frames (profile name and palette). (B) Same URLs, but the frontend redirects a person without an Organization to `/<party-id>/meetings`, which needs no new endpoints but drops the group framing. (C) Leave the routes and change the two links: GroupsView shows no terms link and TermSignUp shows no "Inne terminy grupy" for a person without an Organization.
   - Recommendation: A. It mirrors the existing items/meetings party variants, the redirect data comes from the same response, and both links keep working. B or C if effort must stay minimal.

### Important (Should Decide)
1. **I1: How party items/meetings responses tell the frontend to redirect.**
   - Options: (A) Use `owner_summary` (Organization-first name + slug) on party URLs too, so `owner.slug !== null` on a party URL = redirect. This matches the `ownerItems.ts:127` comment and the `OwnerSummaryResponse` docstring, and `person_summary` stays only for an Organization-less person. (B) Add a separate `organization: {name, slug} | null` field as on `PartyProfileResponse`. That changes the exact key sets in tests.
   - Default: A. +1 constant statement, computed before the "nothing listed" 404.
2. **I2: Who is redirected on items/meetings/groups.** The profile exempts `is_me`; these endpoints do not return `is_me`.
   - Options: (A) Redirect everyone including the owner, since the items and meetings are the Organization's. (B) Add `is_me` and exempt the owner.
   - Default: A. No viewer dependency, so the anonymous cache header stays valid and no new personalisation is needed.
3. **I3: Client or server redirect.**
   - Options: (A) Client `{kind:"redirect"}` view states with `<Navigate replace>`, as `itemPageViewState` does. (B) Server `redirect()` for items/meetings/groups through new anonymous `api/server.ts` loaders, with the client only for `/<party-id>` (is_me).
   - Default: A everywhere. One pattern, no new server loaders, SSR-safe because `Navigate` runs in an effect. Accept a brief skeleton.
4. **I4: Guest links on event and term pages** (decision 2: links lead to the Organization).
   - Options: (A) Keep `/<party-id>/items` and `itemPagePath(partyId, …)` and rely on the redirect hops. (B) Add a `slug`/items path to `EventParticipantResponse` and the term participant responses (one batched `get_own_organizations_by_party_ids`).
   - Default: A. Zero backend change, and the item page already redirects. B if the double hop is unwanted.
5. **I5: Message sender names inside an item chat.** Inbox last-message `sender_name` and message bubbles; the decision covered only "Rozmowa z" and the take message.
   - Options: keep the profile name, or use the Organization name when the sender is the item owner.
   - Default: keep the profile name. A person writes the message, and it keeps the scope tight.
6. **I6: The owner's own profile nearest-date link** (`ProfileNearest.tsx:23`).
   - Options: keep `/<party-id>/meetings`, which hops to the Organization's own-only list; or, for the owner with an Organization, hide the "all meetings" link or show the nearest own date only.
   - Default: keep it. The mismatch is visible only to the owner.
7. **I7: Already-persisted notification texts ("ustal szczegóły z …").**
   - Options: leave them, or backfill.
   - Default: leave them. Only new texts use the Organization name, so there is no data migration.

## Recommendations
- Backend `app/pages`: an `own_only` keyword in `get_owner_nearest`/`_build_page`/`_list_owner_meetings`, True from the Organization entry points. The party variants use `owner_summary`-like logic through `organizations_acl` (the boundary test allows only the ACLs). If C1=A, add the two party group endpoints in `app/pages` with `PUBLIC_CACHE_CONTROL`.
- Groups/messaging: change `party_path_prefixes` (or a sibling) to return the Organization object, so the name and prefix come from one statement. Replace the per-lister loop in `_resolve_lister_display_names` with one batched profile and Organization read. In messaging, derive the counterpart's Organization name from the existing `list_party_slugs` lookup only when `counterpart == owner_party_id`.
- Frontend: a redirect kind in the three view states (plus the group view states for C1), table-tested with `it.each` rows for: Organization present, `is_me`, Organization absent, suspended (organization null), and a 404 before or after.
- Tests to rewrite on purpose: `test_owner_meetings.py:102`, `test_owner_items_page.py:161` (plus a check that `:222`/`:309` still use party URLs of persons without an Organization), `test_party_profile.py:174` (backend unchanged; the assertion may stay), `PartyProfilePage.test.tsx:314`, `partyProfileViewState.test.ts:48`, `OwnerMeetingsPage.test.tsx:150`, `OwnerItemsPage.test.tsx:264`. Tests to add: an Organization owner attending a foreign term/event does not appear on the Organization meetings/nearest but does appear on the profile; the suspended fallback via SQL `valid_to`; the five name spots; an attendee who owns an Organization keeps the profile name on the event page; statement counts unchanged for the swap/reservations/inbox paths.
- Fix the stale docstrings and comments in the same change.

## Risk Assessment
- **Complexity Risk**: Medium. The concepts are simple, but they are spread over pages, groups and messaging plus about 10 frontend files.
- **Integration Risk**: Medium. The module boundaries (`app/pages` and messaging only via ACLs), the exact key-set tests and the statement-count tests constrain where the lookups go.
- **Regression Risk**: Medium. Redirect loops are impossible (a redirect happens only from party id to Organization slug). The main risks are the owner losing the editor (guarded by `is_me`) and reserver names switching by accident (`reserved_by.py`).
