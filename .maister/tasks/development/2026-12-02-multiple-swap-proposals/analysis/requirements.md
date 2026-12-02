# Requirements: multiple swap proposals per item

## TL;DR
Several accounts may hold pending SWAP proposals for the same listed item at once, and the owner picks one on the item page.
- An item with pending proposals stays available and shows a count ("N propozycji zamiany").
- Proposers can withdraw.
- Unlisting the item, or switching it away from SWAP, auto-rejects every pending proposal.
- Every proposal write path shares one lock order and answers a race with a 409.

## Key Decisions
- R9 ("a pending proposal blocks the item") is replaced by: one PROPOSED proposal per (listing item, proposer), enforced by an app guard plus a unique partial index in 0121.
- "Pending proposal = reserved" is dropped everywhere. New API fields `pending_proposals: int` and `proposed_by_me: bool`; `reserved_by` describes real reservations only.
- New `WITHDRAWN` status and `SWAP_WITHDRAWN` notification (bell + e-mail).
- Dev app: no legacy-data handling, and the matcher is reset instead of backfilled.

## Open Questions / Risks
- Expiry of PROPOSED proposals after the term or event starts is out of scope (follow-up).
- Backend must be deployed before web, because response shapes change.

## Initial description
"Wiele kont może jednocześnie wysłać propozycję zamiany za tę samą rzecz, a właściciel wybiera jedną z nich." Original question: "czy mogę wysłać propozycję zamiany z kilku kont — żeby właściciel mógł sobie wybrać". The user chose version 1: several accounts each send one offer.

## Q&A (all rounds)
### Phase 1
1. Visibility: items with proposals stay listed as available with "N propozycji" (browse, search, "Szukam"; matcher view migration).
2. Withdraw: yes, "Wycofaj".
3. Unlist or mode change: auto-reject all pending proposals.
4. Owner choice (user's words): the item page shows the owner a list whose entries link to the offered items, "żebyh sobie przejrzal co to jest - nie na samych nazwach". The "Moje rzeczy" tile shows "Masz N propozycji" and links to the owner's item page.
### Phase 2
5. One proposal per proposer per item, as a guard plus a unique index.
6. Single lock order on every proposal action; 409 on conflict, not 500.
7. Orphan legacy data: "to jest apka dev mozna wywalić i od nowa".
8. Public label: count only. Proposer names are visible to the owner only; a proposer sees "Twoja propozycja".
9. Withdrawn status: WITHDRAWN.
10. Withdraw notification to the owner: bell + e-mail.
11. E-mail volume: one mail per event (unchanged).
12. Offering an item that has its own pending proposals: refused with a 409.
13. Expiry: out of scope.
14. Matcher: "mozesz zrobić reset matcher i zaczą od nowa". New view only, no backfill.
15. "Moje rzeczy" count comes from a `pending_proposals` field in the list response; the per-item fetch is removed.
16. Item-page entry (user's words): "nazwa rzeczy - podlinkowany do danej rzeczy, oraz 2 przycski przyjmj/odrzuć". The owner clicks through to see photos and description.
17. The "Wybierz" list in the "Moje rzeczy" settings sheet is removed.
18. API: new fields `pending_proposals` / `proposed_by_me`.
### Phase 5
19. The proposer sees their pending proposal with "Wycofaj" both on the item page and in "Moje rezerwacje".
20. Reuse: `ConfirmDeleteDialog`, `SwapAcceptSuccessSheet` (after accept on the item page), `ItemTileBadges`, and the existing swap-proposals endpoint with its N+1 removed.
21. The bell / `PendingActionsHost` "Propozycja zamiany" prompt now links to the owner's item page instead of "Moje rzeczy".

## Similar features identified
- `accept_swap_proposal` already auto-rejects the other pending proposals, with "— rzecz trafiła do kogoś innego".
- `list_swap_proposals_for_my_item` + `GET /api/term-item-listings/{item_id}/swap-proposals` already list every offer.
- `wants/application/reads.py` `proposed_by_me` EXISTS: a pattern already correct for N proposals.
- `event_reservations.cancel_open_event_reservations` rejects N proposals under the event → proposals ORDER BY id lock: the template for auto-reject.
- `reject_swap_proposal`: the template for withdraw (cancel the proposer leg as the proposer).
- `MyItemsView` / `SwapAcceptSuccessSheet`: the accept success UX to reuse on the item page.

## Visual assets
Binding mockups are listed in `analysis/design-context/INDEX.md` (7 screens, approved by the user at the Phase 4 gate).

## Functional requirements
FR1. Propose: allowed while other proposals are pending. Refused (409) when:
- the caller already has a PROPOSED proposal for this item;
- the offered item itself has pending proposals;
- the item is not SWAP-listed, or its balance is not AVAILABLE.

FR2. Takes (GIFT/POINTS): unchanged. A SWAP-type take is still refused.

FR3. Accept: the owner accepts one proposal. Every other PROPOSED proposal of the item is auto-rejected: each proposer leg is released and SWAP_REJECTED is sent. Concurrent accepts or rejects end in exactly one success and a 409 for the others.

FR4. Reject: the owner rejects one proposal (unchanged behaviour, now under the shared lock).

FR5. Withdraw: the proposer withdraws their own PROPOSED proposal.
- New route `POST /api/swap-proposals/{id}/withdraw`, with a new authorization matrix row.
- Status becomes WITHDRAWN and the offered item is released.
- SWAP_WITHDRAWN goes to the owner (bell + e-mail).
- Allowed on the item page and in "Moje rezerwacje".

FR6. Unlist or mode change away from SWAP: `set_item_listing_preference` auto-rejects every PROPOSED proposal of the item (release + SWAP_REJECTED) in the same transaction. This is the TDD red test. The listing preference row is also deleted at confirm; whether pending proposals can still exist at that point is for the spec to resolve.

FR7. Read model: an item with pending proposals counts as available (not reserved) everywhere: browse/`_takeable_preferences`, exchange summary, search `meta.reserved`, organizer available counts, `/actions.available`, and the `matchable_listings` view (0121). Item responses gain `pending_proposals` and `proposed_by_me`. `reserved_by` is set only for real reservations.

FR8. `/actions` for the owner returns every pending proposal: id, proposer name, offered item id and name, and context. For a proposer it returns their own proposal with `can_withdraw`.

FR9. UI:
- Item page, owner: the proposal list (linked offered-item name, who/where, Przyjmij, Odrzuć with ConfirmDeleteDialog, footnote). Accepting opens SwapAcceptSuccessSheet.
- Item page, proposer: "Twoja propozycja" with Wycofaj (confirmation).
- Item page, other viewers: still available, with the count pill and the propose action.
- Tiles: a "N propozycji zamiany" pill, plus "Twoja propozycja" for the proposer.
- "Moje rzeczy" tile: "Masz N propozycji" linking to the item page; the "Wybierz" list is removed.
- "Moje rezerwacje": Wycofaj.
- PendingActionsHost: link to the item page.

FR10. Notifications: new kind SWAP_WITHDRAWN (owner, mailed in the RESERVATIONS category). Frontend NotificationKind parity.

## Scope boundaries
- In scope: everything above, plus updating the existing tests that encode R9 and the TDD test `tests/test_swap_proposal_unlist.py` going green.
- Out of scope:
  - proposal expiry;
  - an e-mail digest;
  - legacy-data scripts;
  - matcher backfill (a dev reset instead);
  - one person offering several items in one proposal (version 2).

## Technical considerations
- Lock order on every proposal write path: event FOR SHARE → item → listing preference FOR UPDATE → proposals ORDER BY id. State is re-checked under the lock, and each path is wrapped in `mapped_transaction_conflicts`. Today `set_item_listing_preference` locks the item before the preference, while take/propose lock the preference first; the spec must pick one order.
- Migration 0121:
  - recreate `matchable_listings` without the PROPOSED filter, and without the `swap_proposals` term in `changed_at`;
  - add the unique partial index `(listing_item_id, proposer_party_id) WHERE status='PROPOSED'`;
  - the downgrade restores both.
  - The wants parity tests and the matcher suite apply.
- WITHDRAWN fits the VARCHAR(20) column. No CHECK, so no migration is needed for it. Event delete's `_LIVE_PROPOSAL_STATUSES` must not include it.
- Authorization matrix: a withdraw row (EDIT, no `mcp:*` or `mcp:edit` as for accept/reject), plus `tests/test_authorization_matrix.py`.
- Standards: frontend view state in `itemActionsViewState.ts` (table tests); TanStack hooks for the proposals list; `ConfirmDeleteDialog`; exact key-set response assertions in backend tests.
