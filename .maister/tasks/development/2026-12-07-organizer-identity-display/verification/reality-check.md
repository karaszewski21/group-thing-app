# Reality Check: Organizer identity display

## TL;DR
- **Status: ⚠️ Issues Found. It can ship, with follow-ups.**
- Within the agreed scope, the rule "organizujesz lub wystawiasz, więc jesteś organizacją; przychodzisz jako gość, więc jesteś osobą" now holds:
  - Every entry path reaches the Organization, or a working person page when there is no Organization.
  - The owner's own profile is exempt from the redirect.
  - Ending the OWNER membership makes everything fall back to the person, because every lookup is live (`valid_to IS NULL`).
  - The five name spots N1–N5 use the Organization name.
- No critical or high gaps.
- One **medium** inconsistency is outside the five scoped spots:
  - The swap bell and e-mail texts (`SWAP_PROPOSED`, `SWAP_WITHDRAWN`) still name the proposer as a person.
  - For the same proposal, the proposal list (N5) now shows the Organization.
- How this was checked:
  - I traced the code and read the tests.
  - Test results come from `verification/test-suite-results.md`: backend 2325/2326, where the one failure is the stale migration-0053 test; frontend 26 failures, all in the 11 baseline files; 0 regressions.
  - Nothing was exercised live: only postgres runs locally, and neither the backend nor the web app is up.

## Key Decisions
- Test results were read, not re-run (`skip_test_execution: true`).
- Accepted trade-offs from the spec were not treated as gaps:
  - I2: the owner is also redirected on items, meetings and groups.
  - I4: a guest's name and avatar links reach the Organization through the redirects.
  - I5: chat sender names stay the person.
  - I6: the owner's own profile can show an attended nearest date.
  - I7: stored messages are unchanged.
  - Old `/<party-id>/event/…` and `/<party-id>/group/…/term/…` links are not redirected.
  - Up to 60 s of `s-maxage` delay before redirects start.
- Rule for the verdict: "everywhere it was scoped" means the entry paths and the five name spots in `requirements.md` and `spec.md`. Places outside that list where an owner's name still shows as a person are reported as follow-ups, not blockers.

## Open Questions / Risks
- **Swap notification texts.** `term_item_listings.py:1136` and `:1477` use `proposer_profile.display_name`. Should new swap bells and e-mails also name the Organization, like N3 does for „ustal szczegóły z …”? Not scoped. Recommend a small follow-up.
- **No live smoke test.**
  - The client redirects (`<Navigate replace>` from an effect, `useAppSearch`) are proven only in vitest, with the router mocked.
  - A 5-minute manual check in the running app is recommended before release. See the action plan.
- **Mixed working tree.** About 14 changed frontend files are unrelated owner-page editing work, not this task:
  - `EditableText.tsx` (252 lines), `DesignSheet.tsx`, `PhotoSlotButton.tsx`, `HeroBlock.tsx`, `AboutBlock.tsx`, `OrganizationPageView.tsx`, `OrganizationOwnerPage.tsx`, `ModalSheet.tsx`, `ProfileHero.tsx`, `ProfileOwnerPage.tsx`, `api/groups.ts`, `PublicOrganizationPage.test.tsx`.
  - A commit for this task must stage files selectively.

---

## 1. Existing verification state
| Source | State |
|---|---|
| `verification/spec-audit.md` | Pass with concerns (0 critical, 0 high, 3 medium, 9 low); all fixed in the spec revision |
| `verification/test-suite-results.md` | Backend 2325/2326 (pre-existing `test_migration0053_downgradeUpgrade_roundTrip`); frontend 2561/2587, 26 baseline failures in 11 untouched files; 0 regressions |
| `implementation/work-log.md` | 53/53 steps; ruff 31 (baseline 34), mypy 15 (=15), tsc 0; eslint 40 vs 39, with the extra finding outside this task's files |
| `implementation/visual-coverage.md` | 4/4 design items covered |

## 2. Entry paths traced end to end

| Entry path | Link built from | Visitor sees (person **with** Organization) | Visitor sees (person **without**) | Owner sees | Verdict |
|---|---|---|---|---|---|
| Organizer badge, term page | `termViewModel.organizerPageSegment`: `organizer_slug` when `organization` is set, else the party id (PUBLIC circle) | `/<org-slug>`; badge text is the Organization name (`public_view._resolve_organizer` / `get_public_circle_view`) | `/<party-id>` profile | same | ✅ |
| Organizer, event page | `events/page.py` `author_slug` + `author_display_name` (Organization first) | `/<org-slug>` | `/<party-id>` | same | ✅ |
| „Zobacz wszystkie rzeczy” (item page) | `ItemOwner.tsx:28`: `/${owner.slug ?? owner.party_id}/items`, owner from `owner_summary` (Organization first) | `/<org-slug>/items` directly | `/<party-id>/items` | n/a (hidden on own view) | ✅ |
| Participant list „Pokaż więcej (N)” | `ParticipantItemsPreview.tsx:91`: `/${partyId}/items` | `/parties/{id}/items` returns `owner.slug` → `resolveOwnerItemsView` redirect → `/<org-slug>/items?…` (replace) | person items page (404 only if nothing listed, which cannot happen when N > limit) | owner also redirected (I2) | ✅ |
| „Moje grupy” → terms | `GroupsView.tsx:33`: `groupTermsPath(group.organizer_slug, id)` | `/<org-slug>/group/<gid>/terms` | **new** `/parties/{id}/groups/{gid}/terms` → person group page (was a 404) | same | ✅ (PRIVATE still 404s; out of scope) |
| Full term „Inne terminy grupy” | `TermSignUp.tsx:86`, same builder | Organization group page | new person group page | same | ✅ |
| Shared `/<party-id>` | `[slug]/page.tsx` → `PartyProfilePage` | `organization && !is_me` → redirect to `/<org-slug>?…` | profile | `is_me` → stays, `ProfileOwnerPage` + R8 card „Prowadzisz organizację {name}” / „Przejdź do strony organizacji” | ✅ |
| Shared `/<party-id>/items` | `OwnerItemsPage` party branch | redirect, query kept | person list; 404 if nothing listed | redirected (I2) | ✅ |
| Shared `/<party-id>/meetings` | `OwnerMeetingsPage` party branch | redirect to own-only Organization meetings | person meetings incl. attended dates | redirected | ✅ |
| Shared `/<party-id>/groups` | `OrganizationGroupsPage` `isPartyId` split → `getPartyGroups` | redirect → `/<org-slug>/groups` | person strip „← Profil”, `GroupListCard`s under `/<party-id>/group/…`, empty state „{name} nie ma teraz publicznych grup” | redirected | ✅ |
| Shared `/<party-id>/group/<gid>/terms` | `GroupTermsPage` split → `getPartyGroupTerms` | redirect → `/<org-slug>/group/<gid>/terms` | person page; term paths `/<party-id>/group/<gid>/term/<tid>`; PRIVATE/foreign 404, malformed id 400 → not-found | redirected | ✅ |

Loop safety:
- A redirect is produced only when `organization === null`, which means a party-id URL (`isPartyId`).
- An Organization URL never takes the redirect branch.

Query keeping: `useAppSearch()` returns `?…` or `""`, and the tests assert `?x=1` with `replace`.

## 3. Organization URLs show own dates only (R1)
- `get_organization_owner_items` / `_meetings` pass `own_only=True` (`owner_pages.py`).
- A party URL passes `own_only=owner.slug is not None`, so a person without an Organization keeps attended dates.
- The profile `nearest` is unchanged (I6, accepted).
- Covered by new tests in `test_owner_meetings.py` and `test_owner_items_page.py`. Per `test-suite-results.md`, the previously stale `test_getOwnerItems_nearest_privateCircleTermExcludedPublicTermWithPath` now passes.

## 4. Name spots (R6)

| # | Spot | Implementation | Person kept where required | Verdict |
|---|---|---|---|---|
| N1 | Moje rezerwacje „od …” | `my_reservations.py:180` `ref.organization_name or profile_name` via `party_public_refs` (same single statement as the prefixes) | n/a | ✅ |
| N2 | Term lister | Public path: `_organization_names` (+1 statement) and `.get(owner, person)`, guarded by `if row.owner_party_id in names.party_names`. Browse path: `list_profile_names_by_party_ids` + batched Organization lookup; a lister without a profile is skipped, no `KeyError` | Reservers (`load_reserved_by_names`) unchanged. On the term page, `buildAttendees` puts guardians first, so an RSVP'd guest stays the person; only a non-attending lister (e.g. the organizer) takes the Organization name | ✅ |
| N3 | „…ustal szczegóły z … na czacie” | `reservation_context.load_personal_context` Organization first | New messages only (I7) | ✅ |
| N4 | Chat „Rozmowa z: …” | `conversations._to_response` / `inbox._to_row`: Organization name **only** when the counterpart is `conversation.owner_party_id` | Asker side and `sender_name` stay the person | ✅ |
| N5 | Swap proposer in the list | `swap_offers.build_swap_offers` `organization_name or names[…]` | n/a | ✅ list; ⚠️ bell texts, see G1 |

Event attendees, guardians, pledgers and `by_name` stay persons; `test_event_page.py` was extended for an attendee who owns an Organization.

## 5. Suspended-Organization fallback
- Every path resolves live through `get_own_organization` / `get_own_organizations_by_party_ids`, both filtered on `OrganizationMembership.valid_to IS NULL`.
- `get_owner_party_id`, used by the Organization URLs, uses the same filter. A suspended Organization's slug URLs therefore 404 at the same moment party URLs stop redirecting, and no link can bounce between them.
- Tests that set `valid_to` by SQL:
  - `test_owner_items_page.py`
  - `test_public_term.py`
  - `test_party_groups.py::test_getPartyGroupsAndTerms_suspendedOwnership_personOwnerTermPathsUnderPartyId`
- Not directly tested:
  - party meetings (it shares `party_owner_summary`)
  - messaging N4, N1, N3 and N5 (each shares a batched lookup with the same filter)
- Low risk, because the filter lives in one function in `organizations/service.py`.

## 6. Person group pages (R3/R5)
- Backend:
  - `organization_page._owner_groups` / `_owner_group_terms` are shared by the Organization and party entry points.
  - The term-path prefix is `owner.slug or str(owner.party_id)`.
  - Party reads 404 through `_account_profile` (unknown party, account-less family member, an Organization's own party).
  - Routes send `PUBLIC_CACHE_CONTROL` and are matched by the existing `GET ^/api/public/.*$` row.
  - 9 tests in `test_party_groups.py`, including 1-vs-N statement counts and exact key sets.
- Frontend:
  - `useOrganizationGroups` / `useOrganizationGroupTerms` take an `OwnerRef`, keeping the key prefixes.
  - The party branch renders without `OrganizerThemeScope`.
  - The not-found copy is neutral: „Ta strona nie istnieje albo nie jest publiczna.”
- Mockup deviations noted in the work log:
  - the shared `OwnerPageHeader` shows two initials where the mockup shows one
  - the next-term button copy differs
  - both are cosmetic and come from reused shared components

## 7. Gaps

| ID | Severity | Claim | Reality / evidence | Impact |
|---|---|---|---|---|
| G1 | Medium | "Swap proposer shows the Organization" (N5) | Only the proposal list does. The bell and e-mail texts still name the person: `term_item_listings.py:1136` (`„{proposer_profile.display_name}" proponuje zamianę za: …`) and `:1477` (`Propozycja zamiany od „{proposer_profile.display_name}” … została wycofana`) | The owner receives „Jan Kowalski proponuje zamianę”, opens the item and sees the proposal from „Akademia Orlik”. Not one of the five scoped spots, but it is the same proposal under two names |
| G2 | Low | "Redirects work for every viewer" | Proven by unit and component tests with a mocked router; not run in a real browser or Next runtime in this verification | `useSearchParams` and `Navigate` in an effect follow the existing `ItemPage` redirect pattern, so the risk is low |
| G3 | Low | "Fallback tested" | Party meetings and the messaging/N1/N3/N5 fallbacks have no `valid_to` test of their own (the work log lists messaging as an optional follow-up) | Shared single-filter lookup; a regression is unlikely |
| G4 | Low (process) | Clean change set | About 14 unrelated owner-page-editing frontend files are modified in the same working tree | Risk of committing unrelated work under this task |
| G5 | Info | — | An Organization slug shaped like a UUID would be read as a party id (`isPartyId`). This is not new; slug generation from names makes it practically impossible | None |

No functionality gap blocks deployment. No integration issue was found:
- The API paths in `api/organizations.ts:145,177` match the new routes.
- The `app/pages` boundary and clock-guard tests pass.
- The cache policy is unchanged on the existing routes.

## 8. Functional completeness
- Entry paths: 11/11 ✅
- R1 own-only dates ✅, R2 owner signal ✅, R3 endpoints ✅, R4 redirects ✅, R5 person group pages ✅, R6 N1–N5 ✅, R7 docs (per the work log) ✅, R8 owner card ✅, R9 not-found copy ✅
- Estimated **~95 %** of the intended outcome. The remainder is G1, which is outside the scoped list but visible to users of the same feature.

## 9. Pragmatic action plan

| # | Task | Success criterion | Priority | Effort |
|---|---|---|---|---|
| 1 | Manual smoke in the running app, as a visitor and as the owner, with a person who owns an Organization: open `/<party-id>`, `/items?x=1`, `/meetings`, `/groups` and `/group/<gid>/terms`. Then, with a person without one, open the „Moje grupy” terms link | Every visitor URL ends on the `/<org-slug>/…` equivalent with `?x=1` kept, and the back button does not return to the party URL. The owner stays on `/<party-id>` with the „Prowadzisz organizację …” card. The person group pages render | High (before release) | 10–15 min |
| 2 | Decide G1. If yes, use the Organization name (live lookup, falling back to the profile) in the `SWAP_PROPOSED` and `SWAP_WITHDRAWN` texts for new notifications only, with tests in the swap-proposal suites | New bells and e-mails name the Organization; stored ones are unchanged | Medium (follow-up task) | 1 h |
| 3 | Stage only this task's files when committing (G4); leave the owner-page-editing files for their own commit | `git diff --cached --stat` lists only the files from the work log and the task folder | Medium | 10 min |
| 4 | Optional: add `valid_to` fallback tests for party meetings and the N4 chat name (G3) | Both return the person after the membership ends | Low | 30 min |

## 10. Completion verdict
**⚠️ Complete with minor gaps.**
- What was asked for now holds end to end in code and tests:
  - Organization pages show only their own dates.
  - Every scoped person URL leads visitors to the Organization, and the owner keeps their own profile.
  - People without an Organization get working group pages.
  - The five name spots use the Organization name.
  - Everything falls back to the person when the Organization ends.
- Before release:
  - Run the manual smoke test (action 1).
  - Decide whether the swap notification texts (G1) should follow the rule too.
