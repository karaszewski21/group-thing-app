# Reality Check: multiple swap proposals per item

## TL;DR
**Status: ⚠️ Issues Found. Functionally complete, and acceptable to ship to the dev app after the running backend is restarted and migrated.**

The user's problem is solved in code, end to end. Several accounts can propose a swap for the same item at the same time. The owner sees every offer on the item page, with the offered item's name linking to its page, and picks one. Accepting one auto-rejects the others, and the owner can also reject an offer. The proposer can withdraw, both on the item page and in "Moje rezerwacje". Unlisting the item, or switching it away from SWAP, auto-rejects every pending proposal. Tiles show the count, the "Moje rzeczy" tile links to the item page, and the bell and pending prompt also link to the item page.

Every write path takes the preference lock and re-checks state under it. A race ends in a 409, and tests drive those races through HTTP.

There are no critical gaps. Three issues remain:
- **Medium:** every proposal raises its own modal prompt for the owner. A prompt also stays unread after its proposal has been accepted, rejected, withdrawn or auto-rejected.
- **Operational:** the backend running on :8080 is stale. It has no withdraw route, so the feature has never been tried in the live app.
- **Not done:** no browser or e2e check was run, and no `visual-fidelity.md` exists.

## Key Decisions
- Ran with `skip_test_execution: true`. The full-suite numbers come from `implementation/work-log.md` (Group 10). I re-ran only the feature's targeted files, as allowed:
  - backend: `test_swap_proposal_unlist.py`, `test_swap_proposal_concurrency.py`, `test_swap_proposal_withdraw.py`, `test_multiple_swap_proposals_migration.py`: **21 passed**;
  - frontend: `itemActionsViewState`, `ItemDetailPage`, `ReservedItemsView`, `MyItemsView`, `PendingActionsHost`: **156 passed, 2 failed**. Both failures are known baselines: "Wróć on a directly opened page" and the PendingActionsHost GIFT confirm test.
- I did not create test data in the live dev database (read-only brief). The HTTP-level ASGI tests are the end-to-end evidence: they register real accounts, list items, propose, accept, reject, withdraw and unlist.
- The unrelated uncommitted edits (ScenePicker, SearchView, SceneLibraryView) were ignored, as the brief asked.
- Both High findings of the pre-implementation spec audit are fixed:
  - **H1 (offer builder not constant in N):** a batched `organizations_acl.get_own_organizations_by_party_ids` is now used in `swap_offers.py`. A `count_queries` test compares 1 against 3 distinct proposers.
  - **H2 (unsafe 0121 downgrade):** the downgrade now maps WITHDRAWN to REJECTED and deletes the SWAP_WITHDRAWN bells and their unsent mail. A test covers it.

## Open Questions / Risks
- **Prompt flood and stale prompts (Medium).** Should the owner get one "Propozycja zamiany" prompt per item instead of one per proposal? Should the server mark an owner's SWAP_PROPOSED bells read when their proposal is resolved? See G1.
- **Deploy order.** Run `alembic upgrade head` (0121), then restart the backend, then the web. Response shapes changed, so the backend must go first.
- **Accepted and out of scope:**
  - proposals never expire, so an offered item can stay IN_TRANSIT indefinitely;
  - a proposer may unlist their own *offered* item while it waits in a proposal;
  - the "Moje rezerwacje" withdraw dialog omits the offered item's name (a deviation from the mockup, noted in the work log).

---

## 1. Reality vs claims

| Claim (requirement) | Reality | Evidence |
|---|---|---|
| FR1: 2+ accounts can propose for the same item | ✅ Works | `_propose` (`term_item_listings.py:1009-1119`) no longer refuses when other proposals exist. It refuses a second proposal by the same proposer: app check `has_pending_proposal_by`, plus the unique partial index in 0121. It also refuses an offered item that has proposals of its own. Tests: `test_reserved_listings.py::test_proposeSwap_secondAccount_succeedsBothPending`, `test_proposeSwap_sameProposerConcurrent_secondReturns409`, `test_swap_proposal_concurrency.py::test_proposeSwap_samePairAgainWithOtherItem_returns409` and `…offeredItemHasPendingProposals_returns409`; `test_multiple_swap_proposals_migration.py::test_uniqueIndex_twoProposedForSamePair_rejected` |
| FR3: accepting one auto-rejects the rest; concurrent decisions give one winner and 409 for the others | ✅ Works | `accept_swap_proposal` locks the preference, then every PROPOSED proposal in id order, re-checks the chosen one and rejects the rest with "rzecz trafiła do kogoś innego". Tests: `test_proposeSwap_twoProposers_acceptAutoRejectsOther`, `test_acceptSwapProposal_concurrentAcceptOfRival_oneWinsOtherReturns409`, `test_rejectAndAccept_rivalAutoRejectedByAcceptFromStaleList_returns409Resolved` |
| FR4: reject | ✅ Works | `reject_swap_proposal` runs under the same lock. When the item is no longer listed, an owner acting on a stale list gets a 409 and a stranger gets a 403 (`test_acceptAndReject_afterUnlistFromStaleList_owner409StrangerForbidden`) |
| FR5: withdraw (new route, WITHDRAWN, offered item released, SWAP_WITHDRAWN bell + mail) | ✅ Works in code | `withdraw_swap_proposal` (`:1391-1442`), route `POST /api/swap-proposals/{id}/withdraw`, matrix row 88, mail rule `SWAP_WITHDRAWN` (RESERVATIONS). Seven tests in `test_swap_proposal_withdraw.py` (403, 404, 409 after a resolve, after an unlist and on an accept race, and withdraw then re-propose) |
| FR6: unlist or mode change auto-rejects | ✅ Works (the TDD red test is now green) | `_reject_proposals_on_leaving_swap` runs inside `set_item_listing_preference` for a clear, GIFT or POINTS, but not for SWAP→SWAP. Tests: `test_setListingPreference_leavesSwapWithPendingProposal_rejectsAndReleasesOffered`, `…swapToPoints…`, `…swapToSwapVisibilityChange_keepsPendingProposal` |
| FR7: an item with proposals counts as available everywhere; `pending_proposals` / `proposed_by_me` added | ✅ Works | Migration 0121 drops the PROPOSED filter from the view (`test_matchableListings_listingWithPendingProposal_stillMatchable`); browse test `test_browseListing_pendingProposal_staysListed`; `/actions` test `test_getItemActions_pendingProposal_availableWithCount`; anonymous reads show the count only (`test_publicReads_anonymousWithPendingProposal_countOnlyNoProposerData`) |
| FR8: `/actions` lists every offer to the owner and the own offer to the proposer | ✅ Works | `swap_offers.build_swap_offers` makes a constant number of statements (`test_swapOffers_oneVsThreeDistinctProposers_constantStatementsWithOfferFields`) |
| FR9: owner list with links to offered items, Przyjmij / Odrzuć, success sheet | ✅ Works | `SwapProposalList.tsx`: `OfferedItemLink` goes to `offered_item_path`; reject opens `ConfirmDeleteDialog`; the footnote appears for N > 1. `ItemPickupActions.tsx` opens `SwapAcceptSuccessSheet` |
| FR9: proposer card with Wycofaj | ✅ Works | `MyProposalCard.tsx` (confirm dialog that stays open on an error); view kind `proposed` in `itemActionsViewState.ts:136` |
| FR9: tiles show "N propozycji zamiany" and "Twoja propozycja" | ✅ Works | `ItemTileBadges.tsx:44,102`; `ItemHeader.tsx:24` |
| FR9: "Moje rzeczy" pill links to the item page; the "Wybierz" list is removed | ✅ Works | `MyItemsView.tsx:370-501`: stretched `Link` to `itemPagePath`, aria label "…masz N propozycji zamiany", pill "Masz N propozycji"; `getSwapProposalsForItem` removed |
| FR9: withdraw in "Moje rezerwacje" | ✅ Works (minor copy gap) | `ReservedItemsView.tsx:92-160`. The dialog body leaves out the offered item's name, because `MyReservationResponse` has no such field |
| FR9: bell / PendingActionsHost link to the item page | ✅ Works | The SWAP_PROPOSED `link_path` is `item_path(listing_item_id)`. `openSwapProposals` navigates to `linkPath` (`PendingActionsHost.tsx:86-89`) |
| FR10: SWAP_WITHDRAWN kind on both stacks | ✅ Works | `notifications/models.py`, `email/rules.py:41`, `api/notifications.ts:11` |
| Migration 0121 is reversible | ✅ Works | `test_migration0121_downgradeUpgrade_roundTrip`, `…downgrade_mapsWithdrawnAndDeletesItsBellAndUnsentMail` |

## 2. Critical gaps
None.

## 3. Quality gaps

### G1 (Medium): one modal prompt per proposal, and stale prompts after resolution
- **Claim:** "the bell / PendingActionsHost prompt now links to the owner's item page".
- **Reality:** the link works, but the queue is now N times larger and never cleans itself up:
  - `derivePendingActions` (`components/layout/pending/pendingActions.ts:55-76`) turns *every* unread SWAP_PROPOSED notification into its own modal prompt, and there is no dedupe by item;
  - nothing on the server marks those notifications read when their proposal is accepted, rejected, withdrawn or auto-rejected. `notifications.proposal_id` is stored but never used to close the prompt.
- **Impact, by example:**
  - Three proposals on one item mean three sequential "Propozycja zamiany" sheets.
  - After the owner accepts one on the item page, the other two sheets still pop up for proposals that were auto-rejected. One of them may even name a person who withdrew.
  - Withdraw followed by a re-propose gives two prompts for the same item.
- **Why it matters now:** under R9 there was at most one pending proposal per item, so this was rare. The feature itself makes it common.
- **Fix options:**
  - Dedupe SWAP_PROPOSED prompts by `link_path` on the client, and mark them all read when one is opened.
  - On the server, mark the owner's SWAP_PROPOSED notifications for a proposal read when that proposal leaves PROPOSED.

### G2 (Low): the withdraw dialog in "Moje rezerwacje" omits the offered item's name
The mockup asks for "Twoja rzecz „{offered}” znów będzie dostępna…". The implementation shows "Twoja rzecz znów będzie dostępna…" (`ReservedItemsView.tsx:154`). The fix is to add `offered_product_name` to `MyReservationResponse`.

### G3 (Low): mockup deviations recorded by Group 8
- The owner has no chat button on the proposal list.
- Other viewers reach the swap picker through the existing "Odbiorę osobiście" / "Wybieram termin" flow, not through a dedicated "Zaproponuj zamianę" button.
- The withdraw button uses the ghost style, while the mockup shows a danger outline.

None of these blocks the user's goal.

### G4 (Low): polish genitive in the proposer hint
"Czekasz na odpowiedź {ownerName}." puts the display name in the nominative case, for example "odpowiedź Anna" instead of "odpowiedź Anny". It matches the approved mockup, and names cannot be declined automatically.

## 4. Integration
- **Lock order.** Every path in the table takes its locks in this order:

  | Path | Locks, in order |
  |---|---|
  | propose | both preferences, in `item_id` order |
  | accept | event FOR SHARE → preference → proposals by id |
  | reject | preference → proposal |
  | withdraw | event FOR SHARE (event legs only) → preference → proposal |
  | set_pref | item → preference → proposals |

  Propose takes no `inventory_items` lock, so it cannot form a cycle with set_pref. Every path runs inside `mapped_transaction_conflicts`, so a deadlock becomes a 409, never a 500.
- **Event delete.** `_LIVE_PROPOSAL_STATUSES = (PROPOSED, ACCEPTED)` leaves out WITHDRAWN, which is correct.
- **Term-end scan.** It reads ACCEPTED proposals only, so neither N pending proposals nor WITHDRAWN rows change its behaviour.
- **Matcher.** Its suite passed (125, per the work log). The gate on revision ≥ 101 is still satisfied.
- **Running environment (operational).** The live backend on :8080 is stale. Its `/openapi.json` lists only `/accept` and `/reject`, and `POST …/withdraw` returns 405. The dev database has very likely not been migrated to 0121 either. The live app therefore cannot show this feature yet. This is not a code defect, but nobody has seen the feature work outside tests.

## 5. Functional completeness
About **95%** of the user's intent is delivered. Every requested flow works and is covered by HTTP-level tests and component tests. The remaining 5% is G1 (prompt hygiene, which the feature makes common) and an end-to-end check in a real browser, which has not been done.

## 6. Pragmatic action plan

| # | Task | Success criteria | Priority | Effort |
|---|---|---|---|---|
| 1 | Restart the dev backend on the new code after `alembic upgrade head` (0121); rebuild or restart the web | `/openapi.json` lists `/api/swap-proposals/{id}/withdraw`, and `alembic_version` = 0121 | High | 10 min |
| 2 | Manual smoke test in the browser with 3 accounts: A lists X as SWAP; B and C propose; A opens the item page, follows an offered-item link, accepts B; C gets SWAP_REJECTED; then D proposes and withdraws from "Moje rezerwacje"; A unlists with a pending proposal | Every step behaves as in FR1–FR9 | High | 30 min |
| 3 | Fix G1: dedupe SWAP_PROPOSED prompts per item, and/or mark the owner's SWAP_PROPOSED bells read when the proposal leaves PROPOSED | 3 proposals give one prompt; no prompt remains after accept, reject or withdraw | Medium | 1–2 h |
| 4 | G2: add `offered_product_name` to `MyReservationResponse` and use it in the withdraw dialog | The dialog copy matches the mockup | Low | 30 min |

## 7. Completion verdict
**⚠️ Complete with gaps.** The feature does what the user asked for, end to end in code and tests, with correct locking and 409s on races. Before calling it done for the user, deploy it to the running dev stack (action 1) and smoke test it in the browser (action 2). G1 should be fixed soon, because multiple proposals turn a rare prompt annoyance into a routine one.
