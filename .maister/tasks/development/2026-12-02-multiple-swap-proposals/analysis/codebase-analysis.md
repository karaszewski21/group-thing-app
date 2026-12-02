# Codebase Analysis Report

**Date**: 2026-12-02
**Task**: Multiple concurrent SWAP proposals per listed item
**Description**: Allow several accounts to send concurrent SWAP proposals for the same listed item so the owner chooses one. Today a pending proposal blocks every further take/proposal (rule R9 of task 2026-10-31-product-page-reservations-visibility-location).
**Analyzer**: codebase-analyzer skill (2 Explore agents: File Discovery + Code Analysis (backend), Context Discovery (frontend consumers + tests))

---

## TL;DR
R9 comes down to one guard, `_lock_takeable_preference` in `app/groups/application/term_item_listings.py` (lines 771-785). It is shared by `_take` and `_propose`. No DB constraint enforces one proposal per item, so N proposals need no schema change. Accept and the "auto-reject the rest" step already handle N. The work lies elsewhere:
(1) the derived "reserved/hidden" state that hangs off "any pending proposal" (browse, search, the matcher view, `/actions.available`, `ReservedByNames`);
(2) the owner sees only the oldest proposal on the product page;
(3) accept/reject/propose take no locks once several proposals are live at once;
(4) proposals become orphaned when the listing changes.
Overall: Moderate complexity, Medium-High risk.

## Key Decisions
- Relax the existing guard rather than redesign the model. `swap_proposals` already supports N rows per listing item (indexes 0077/0095/0099 are non-unique). Rationale: no migration is strictly needed.
- Add a per-proposer guard: one PROPOSED proposal per (listing item, proposer). Today the generic guard blocks this only by accident. Optionally back it with a unique partial index `(listing_item_id, proposer_party_id) WHERE status='PROPOSED'`. Rationale: it stops one account spamming the same listing.
- Serialise accept, reject and propose on the listing's `item_listing_preferences` row (FOR UPDATE), then re-check the balance and status. Wrap all three in `mapped_transaction_conflicts`. Rationale: two concurrent accepts can otherwise deadlock (500) or double-reserve the item. The lock order must stay compatible with `delete_event`: event, then proposals ORDER BY id.
- The owner's accept/reject surface has to become a list. Either `/actions` returns all pending proposals to the owner, or the product page sends the owner to the existing multi-offer list in "Moje rzeczy". The list already renders N offers.

## Open Questions / Risks
- **Product decision:** does an item with pending proposals still count as "reserved"? Today it is: hidden from browse and exchange sharing, `meta.reserved` in search, excluded from `matchable_listings`, `available=false` on `/actions`, and shown with a "Zarezerwowana" badge. To keep it open for more proposals, at least `/actions.available` and `_takeable_preferences` must change. Changing the matcher view needs a migration that recreates `matchable_listings` (0101), plus the wants parity tests.
- **Product decision:** should GIFT/POINTS takes stay blocked by pending proposals? This only matters after an owner switches the mode away from SWAP.
- **Product decision:** should proposers get a withdraw action? None exists today. It would need a new route, a new matrix row and a change to `cancel_transaction`, which refuses an unpaired SWAP leg.
- **Existing bug, worse with N:** clearing the listing mode deletes the preference while proposals are PROPOSED. Accept/reject then raise AccessDenied, the offered items stay IN_TRANSIT forever, and the proposals vanish from `/api/reservations/mine`. Fix: auto-reject pending proposals on unlist or mode change.
- PROPOSED proposals never expire. `term_end_scan` handles only ACCEPTED, and after the context starts only reject works.
- Notification volume: N SWAP_PROPOSED mails to the owner, and N-1 SWAP_REJECTED mails when one is accepted (all in the RESERVATIONS category).
- The same offered item can be offered against two listings at once (an existing race), and nothing checks whether the offered item itself has pending proposals against it.
- `list_swap_proposals_for_my_item` is N+1 (3 queries per proposal). That is tolerable at N=1 and grows linearly once N > 1.

---

## Summary

The one-proposal rule (R9) is enforced in exactly one application-level place. The data model, the auto-reject-on-accept path, the visibility, "my reservations", event deletion and the "Moje rzeczy" UI all already handle several proposals. The task is mostly about: (a) removing the guard and adding a per-proposer check, (b) making accept/reject/propose safe under concurrency, (c) deciding how "has a pending proposal" should affect the item's public state, and (d) showing the owner every proposal on the product page instead of only the oldest.

---

## Files Identified

### Primary Files

**src/backend/app/groups/application/term_item_listings.py** (1437 lines)
- `_lock_takeable_preference` (771-785): the R9 guard. Locks the preference FOR UPDATE, then requires AVAILABLE and no pending proposal, else 409 "Ktoś już zaproponował zamianę za tę rzecz".
- `_take` (829-915, guard use at ~860). SWAP-mode takes are always refused (866-871).
- `_propose` (978-1071, guard use at ~1003). `propose_item_swap` (938-944) is not wrapped in `mapped_transaction_conflicts`.
- `accept_swap_proposal` (1143-1247): unlocked reads, locks only its own proposal, auto-rejects the others (comment at 1217-1221 is stale). Does not lock the preference or re-check the mode.
- `reject_swap_proposal` (1250-1290): not wrapped in `mapped_transaction_conflicts`.
- `_takeable_preferences` (484-494) hides items with a pending proposal from browse. The public term listings badge is at 711-768.
- `set_item_listing_preference` (218-307) causes the orphaned-proposal bug. `confirm_transaction` deletes the preference (1405-1411).
- Docstrings at 774-776 and 985-990 describe R9.

**src/backend/app/groups/infrastructure/repository.py** (1450 lines)
- `with_pending_proposer` (1002-1019): correlated scalar subquery with LIMIT 1, returning the oldest proposer.
- `_is_reserved` (1022-1027), `list_listed_items_for_parties` (1030-1072), `_owner_listed_items` (1270-1292).
- `list_listing_item_ids_with_pending_proposal` (1088-1104): the input to the guard.
- `list_pending_swap_proposals_for_listing_item` (1107-1121, oldest first) and `list_other_pending_swap_proposals_for_listing_item` (1140-1149).
- `list_pending_swap_proposals_by_proposer` (1124-1137): INNER JOIN on the preference, so proposals vanish when it is deleted.
- `count_owner_listed_items_by_mode` (1295) and `count_owner_available_items_by_mode` (1307).

**src/backend/app/groups/application/item_actions.py** (307 lines)
- `available = listed and AVAILABLE and not proposals` (81-83) drives `personal_pickup_available` (117-128) and the frontend take/propose buttons.
- `proposals[0]` feeds the badge (94).
- `_party_reservation` (291-307) gives the owner only the oldest `proposal_id`.

**src/backend/app/groups/application/reserved_by.py** (111 lines)
- `ReservedByNames.reservation` (56-74) names one proposer, and `by_me` is "oldest proposer == viewer". This is wrong for other proposers.
- `load_reserved_by_names` is at 81-111.

**src/backend/app/groups/schemas.py** (1174 lines)
- `ReservedByResponse` (447-455), with a singular docstring.
- `ItemPartyReservationResponse` (1007-1022) has a single `proposal_id`.
- The `ItemActionsResponse` docstring (1025-1032) describes R9.

**src/frontend/src/features/product/itemActionsViewState.ts** (130 lines)
- `resolveItemActionsView` (77-130): any `party_reservation`/`reservation` gives `reserved` (108); `!available` gives `unavailable` (118).

**src/frontend/src/features/product/PartyReservationActions.tsx** (145 lines)
- Waiting hint (17-20), "Przyjmij zamianę" (86-95), "Odrzuć" (96-100) and the reject dialog (132-141). Handles a single proposal.

**src/frontend/src/features/product/blocks/ItemPickupActions.tsx** (368 lines)
- Mounts `SwapProposeDialog` (80-90).
- `PickupBody` (119-171) and `TakenActions` (353-368), with the aria-disabled hint "Ktoś już zarezerwował tę rzecz…".

**src/frontend/src/features/items/MyItemsView.tsx** (673 lines)
- Already multi-offer: `swapProposals` (181-211), `handleAcceptSwapProposal` (213-244, `hadOtherOffers`), and `decisionFor` (293-372) with "Propozycje zamiany (N)", "Wybierz" and the footnote "Wybierz jedną — pozostałe odrzucimy automatycznie."
- There is no per-offer reject.
- `ItemSettingsSheet` (651-669) is locked only on the balance, so pending proposals do not lock a mode change.

### Related Files

Backend (under `src/backend/app/`):
- **wants/application/reads.py** (216-257): `reserved` comes from the oldest proposer. `proposed_by_me` uses EXISTS over all proposals and is already correct for N.
- **search/application/search.py** (292-349): `meta.reserved` and the sort order use `with_pending_proposer`.
- **events/page.py** (58-130; `swaps` count at 163-166), **groups/application/owner_items.py** (21-34) and **pages/application/owner_pages.py** (60) use `with_pending_proposer`. Their ACL re-exports are in the `events`, `pages`, `search` and `wants` `groups_acl.py` files and `groups/service.py:148,270`.
- **pages/application/organization_page.py** (64-82) uses `count_owner_available_items_by_mode`.
- **groups/application/exchange_summary.py** (171-195): shares only takeable items.
- **groups/infrastructure/visibility.py** (71-89): `_is_counterparty` lets any pending proposer see the item. Correct for N.
- **groups/application/my_reservations.py** (85-106): one row per proposal. Correct for N.
- **groups/application/event_reservations.py** (26, 45-158): event delete locks proposals ORDER BY id. Correct for N.
- **groups/application/term_end_scan.py** (166-290): handles ACCEPTED only.
- **inventory/application/item_privacy.py** (174-179) and **item_details.py** (73-101): PROPOSED_SWAP state of the offered item.
- **inventory/application/inventory_items.py** (226-246): item delete is blocked while a preference exists.
- **notifications/models.py** (42-60, 86-96) and **email/rules.py** (32-40): the SWAP_* kinds.
- **core/authorization_matrix.py**: rows 42, 57, 62 and 63, plus the comment at 260-265 (no blanket POST under `/api/swap-proposals`).
- **groups/router/item_reservations.py** (51-56) and **router/term_item_listings.py** (134-141): the routes.
- **alembic/versions/0101_want_similar.py** (95-137): `matchable_listings` excludes items with a PROPOSED swap.

Frontend (under `src/frontend/src/`):
- **api/**: `itemReservations.ts:36`; `termItemListings.ts` (47-107); `groups.ts:186-191`, `events.ts:45` and `ownerItems.ts:18` (`ReservedByResponse`); `itemActions.ts` (38-66); `notifications.ts` (8-31); `wants.ts` (63-88).
- **hooks/**: `useReservationSettlement.ts` (102-105), `useItemActions.ts`, `useMyReservations`, `useNotifications`. **features/product/useItemTake.ts** (32, 110-127).
- **features/product/SwapProposeDialog.tsx**, **features/product/blocks/ItemStatus.tsx** (45, 70-71, 106-110, 233-240) and **ItemHeader.tsx** (21, 37).
- **features/items/ItemSettingsSheet.tsx** (MODE_HINT), **SwapAcceptSuccessSheet.tsx:64** and **ReservedItemsView.tsx:21**.
- **components/layout/pending/pendingActions.ts** (21-26, 59-60) and **PendingActionsHost.tsx**: already multi-offer.
- **components/shared/ItemTileBadges.tsx** (21-24) via `ItemCard.tsx:113`. Consumers: `OwnerItemsList.tsx:57`, `RecentItemsBlock.tsx:38` and `ProfileItems.tsx:64`; `ParticipantItemsPreview.tsx` (39, 49), `termViewModel.ts:27` and `eventViewModel.ts:13`; `SearchResultCard.tsx` (9-13); `features/wanted/reservedCaption.ts`.

---

## Current Functionality

### Key Components/Functions

- **`_lock_takeable_preference`**: the single R9 enforcement point. It runs under the preference row lock, so it already serialises concurrent take and propose.
- **`_propose`**: creates the proposer's leg (a reservation on the offered item, confirmed as IN_TRANSIT), inserts a PROPOSED `SwapProposal` and sends SWAP_PROPOSED to the owner.
- **`accept_swap_proposal`**: reserves the listing item, pairs the legs and marks the proposal ACCEPTED. It then cancels every other proposer leg (REJECTED + SWAP_REJECTED "…rzecz trafiła do kogoś innego"). This N-handling exists from before R9.
- **`reject_swap_proposal`**: cancels one proposer leg.
- **`with_pending_proposer`**: the oldest pending proposer, used for the "reserved by" label everywhere.
- **`item_actions`**: builds `/actions` v2. The owner's `party_reservation` points at the oldest proposal.

### Data Flow

1. The proposer posts to `POST /api/items/{id}/propose`. `_propose` locks the preference, checks for no pending proposal (R9), creates the offered-item reservation and inserts the proposal.
2. The listing item's balance stays AVAILABLE. Its "reserved" state is derived from the existence of a PROPOSED row. That derivation hides the item from browse, exchange sharing and the matcher, sets `available=false` in `/actions` and labels the item in search and on owner, term and event pages.
3. The owner accepts either from "Moje rzeczy" (`GET /api/term-item-listings/{item_id}/swap-proposals`, which already returns N) or from the product page (only the oldest `proposal_id`). Accepting reserves the listing item and auto-rejects the rest.

---

## Dependencies

### Imports (What This Depends On)
- The `SwapProposal` model and the groups repository selects.
- `reservation_transitions` (create/confirm/_cancel).
- `load_for_reservation` (event FOR SHARE).
- Notifications and the email outbox.
- `app/db.py::mapped_transaction_conflicts`.

### Consumers (What Depends On This)
- **search/application/search.py**: `meta.reserved` and the sort order.
- **wants/application/reads.py**: the `reserved` and `proposed_by_me` flags.
- **events/page.py**, **owner_items.py**, **owner_pages.py**: the reserved-by label.
- **pages/application/organization_page.py**: the available counts.
- **exchange_summary.py**: shared items.
- **matcher** (`matchable_listings` view): listing eligibility.
- **Frontend**: the product page view state, badges on 6+ list surfaces, "Moje rzeczy" and the pending-actions host.

**Consumer Count**: about 8 backend modules and about 15 frontend files.
**Impact Scope**: High if the "reserved" semantics change. Low to Medium if only the guard, the owner surface and the locking change.

---

## Test Coverage

### Test Files

**Backend tests that must change:**
- `tests/test_reserved_listings.py`:
  - `_PENDING_PROPOSAL_MESSAGE` (l.40)
  - `test_takeItem_pendingProposal_returns409` (l.127)
  - `test_takeAndPropose_concurrent_secondReturns409` (l.162)
  - `test_reservedBy_offeredItem_labelsListingOwner_pendingProposalLabelsProposer` (l.332)
  - `test_getItemActions_pendingProposal_unavailableWithReservation` (l.498)
- `tests/test_term_item_listings.py`:
  - `test_proposeSwap_competingProposal_raisesConflict_preDeployRivalAutoRejectedOnAccept` (l.2298; monkeypatches the guard, so it becomes the natural N-proposal test)
  - `test_browseListing_pendingProposal_hiddenAndOwnViewExposesNoProposer` (l.2396)
- `tests/test_party_reservation_actions.py::test_partyReservation_pendingProposal_ownerCanAcceptReject_proposerNone` (l.129)
- `tests/test_exchange_summary.py::test_pendingSwapProposal_offerNoLongerTakeable_sharesItemFalseAndNoOffer` (l.404)

**Backend tests likely unaffected:**
- `test_wants_matches_api.py` (l.207, already seeds two proposals)
- The propose/accept/reject lifecycle tests in `test_term_item_listings(_router).py`
- `test_item_visibility`, `test_visible_to`, `test_my_reservations`, `test_item_details`
- `test_event_item_reservations`, `test_event_reservation_delete`
- `test_personal_pickup`, `test_handover_copy_api`

**Frontend tests:**
- `ItemDetailPage.test.tsx` (541, 728, 823, 1202, 1248-1260, 1280, 1320, 1344)
- `itemActionsViewState.test.ts` (110-274)
- `MyItemsView.test.tsx` (248)
- `AppPage.test.tsx` (2622)
- `ItemTileBadges.test.tsx` (36, 60-69)
- `ParticipantItemsPreview.test.tsx:82`
- `OwnerItemsPage.test.tsx:221`
- `ItemStatusCard.test.tsx` (67, 91)
- `SearchView.test.tsx:279`
- `PendingActionsHost.test.tsx:160`
- `useItemTake.test.tsx` (135, 170)
- `useReservationSettlement.test.tsx:116`
- `MyItemsViewCategory.test.tsx`, `reservedCaption.test.ts`, `SwapAcceptSuccessSheet.test.tsx`

### Coverage Assessment
- **Test count**: about 9 backend tests to rewrite and about 15 frontend test files touched. The lifecycle coverage is broad.
- **Gaps**:
  - No tests for organizer counts or search `reserved` with a pending proposal.
  - No concurrency tests for two accepts on one item, or for accept vs propose.
  - No tests for orphaned proposals after an unlist or mode change.
  - No per-proposer duplicate test.

---

## Coding Patterns

### Naming Conventions
- **Components**: PascalCase feature components in `src/features/<domain>/`. View state lives in pure `resolve…View()` functions in `*ViewState.ts`.
- **Functions**: snake_case service functions. Private helpers start with `_` (`_propose`, `_lock_takeable_preference`).
- **Files**: flat `tests/test_<feature>.py` with `test_<operation>_<scenario>_<expected>` names.

### Architecture Patterns
- **Style**: application-service functions over SQLAlchemy async, with cross-context access through `infrastructure/*_acl.py`. User-facing writes wrap deadlocks in `mapped_transaction_conflicts`, and Polish 409 messages.
- **State Management**: TanStack Query hooks. Mutations invalidate by resource prefix.

---

## Complexity Assessment

| Factor | Value | Level |
|--------|-------|-------|
| File Size | 1437 + 1450 lines (core files) | High |
| Dependencies | reservations, notifications, email, ACLs, db | Medium |
| Consumers | ~8 backend modules, ~15 frontend files | High |
| Test Coverage | broad lifecycle, no concurrency/N tests | Medium |

### Overall: Moderate

The core change (the guard) is tiny. The complexity lies in the concurrency hardening and in how far the "reserved" semantics change. If the item stays "reserved" while proposals are pending, apart from accepting further proposals, the surface shrinks to the backend guard, locking, `/actions` for the owner and the product-page UI.

---

## Key Findings

### Strengths
- R9 is enforced in exactly one place, under a row lock.
- Auto-reject on accept, the "Moje rzeczy" list, `my_reservations`, visibility, event delete and `proposed_by_me` in wants already handle N.
- No schema change is required.

### Concerns
- Accept, reject and propose lack a shared lock and the conflict mapping. With N live proposals, concurrent accepts can deadlock (500) or double-reserve the item.
- Orphaned proposals after an unlist or mode change (existing bug, amplified by N).
- `ReservedByNames.by_me` and the owner's `party_reservation` assume a single proposer.
- PROPOSED proposals never expire. There is no withdraw for proposers.
- The notification and mail fan-out grows with N.

### Opportunities
- Turn the monkeypatched pre-deploy rival test (l.2298) into the main N-proposal test.
- Reuse the "Moje rzeczy" `decisionFor` list pattern on the product page for the owner.
- Fix the N+1 in `list_swap_proposals_for_my_item` while touching it.

---

## Impact Assessment

- **Primary changes**:
  - `term_item_listings.py`: guard, locks, conflict mapping, per-proposer check, auto-reject on unlist or mode change.
  - `item_actions.py`: `available` and the owner's proposals list.
  - `schemas.py`: `ItemPartyReservationResponse`/`ItemActionsResponse`.
  - `reserved_by.py`: `by_me` over all proposers.
  - `repository.py`, possibly `with_pending_proposer`/`_takeable_preferences`.
- **Related changes**:
  - `itemActionsViewState.ts`, `PartyReservationActions.tsx`, `ItemPickupActions.tsx`, `api/itemActions.ts`, and possibly `MyItemsView.tsx` (per-offer reject) and `ItemSettingsSheet.tsx`.
  - If the reserved semantics change: search, wants reads, organization counts, exchange summary and a `matchable_listings` migration.
- **Test updates**: about 9 backend tests rewritten plus new concurrency, per-proposer and orphan tests. Frontend view-state table and ItemDetailPage tests.

### Risk Level: Medium-High

Concurrency in a reservation and ledger-adjacent path, a wide set of consumers of the derived "reserved" state, and an existing data-integrity bug (orphaned IN_TRANSIT legs) that N makes more likely.

---

## Recommendations

**Modifying existing code:**

1. **Guard**: in `_lock_takeable_preference`, separate the take path from the propose path.
   - Propose: refuse only if the same proposer already has a PROPOSED proposal on this item (Polish 409), and keep the AVAILABLE check.
   - Take: keep the decision explicit. Recommended: keep blocking GIFT/POINTS takes while proposals are pending.
   - Optionally add a unique partial index `(listing_item_id, proposer_party_id) WHERE status='PROPOSED'` as a backstop, in its own migration with a downgrade-then-upgrade test.
2. **Locking**: at the start of `accept_swap_proposal` and `reject_swap_proposal`, lock the listing preference FOR UPDATE after `load_for_reservation`. Then lock the proposals ORDER BY id, to match `delete_event`. Re-read the status and balance under the lock, and load the "others" set under the same lock. Wrap propose, accept and reject in `mapped_transaction_conflicts`.
3. **Orphans**: in `set_item_listing_preference` (mode cleared or leaving SWAP) and in the preference delete inside `confirm_transaction`, auto-reject pending proposals: cancel the proposer legs, set REJECTED and notify.
4. **Owner surface**: extend `/actions` so the owner receives every pending proposal (a list of `{proposal_id, proposer_name, offered item}`), or link to "Moje rzeczy". Proposers keep their own entry. Fix `ReservedByNames.by_me` to "viewer is any pending proposer". Use EXISTS, as `wants/reads.py` does, so the statement budgets stay unchanged.
5. **`available` for non-owners**: if more proposals are allowed, a non-party viewer on a SWAP item with pending proposals must still get the propose action. Split `available` (pickup/take) from a new propose-availability flag, or base `available` on balance only for SWAP. Mirror this in `resolveItemActionsView`.
6. **Keep the "reserved" display and the browse/matcher exclusion unchanged** unless the product owner decides otherwise. That avoids the 0101 view migration and the search/wants churn.
7. **Tests**:
   - Rewrite the R9 tests into N-proposal tests: two proposers succeed, a duplicate proposer gets 409, accept auto-rejects the rest.
   - Add concurrency tests: two accepts give one success and one 409, and accept vs propose.
   - Add orphan tests after unlist or mode change.
   - Add frontend view-state rows for the owner with several proposals and a non-party viewer proposing while others are pending.

---

## Next Steps

Invoke the gap-analyzer. Then resolve the open product decisions with the user (in Polish):
- the reserved/browse/matcher semantics,
- GIFT/POINTS takes while proposals are pending,
- proposer withdraw,
- the owner surface on the product page,
- auto-reject on mode change,
- notification fan-out.
