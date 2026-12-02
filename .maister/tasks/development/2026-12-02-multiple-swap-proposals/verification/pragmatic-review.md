# Pragmatic Review: Multiple swap proposals per listed item

## TL;DR
- **Status: ✅ Appropriate.** The complexity matches the problem: concurrent writes on shared rows, which this project already handles with lock orders and `mapped_transaction_conflicts`.
- No Critical or High findings. 0 Medium, 4 Low, 2 Nit. All of them are small cleanups of about 5–25 lines each, and none blocks the release.
- The feature removes code as well as adding it. The per-proposal N+1 in `list_swap_proposals_for_my_item` and the per-owner organization loop in `my_reservations` are gone. The "Wybierz" list in "Moje rzeczy" shrank by 152 lines, and the dead `list_other_pending_swap_proposals_for_listing_item` and `list_listing_item_ids_with_pending_proposal` were removed.
- New code: 1 backend module (`swap_offers.py`, 138 LOC), 1 migration (150 LOC, about half of it a verbatim copy of the old view for the downgrade, which is the project's convention), and 2 small frontend components (105 + 64 LOC). No new dependencies, infrastructure or config.

## Key Decisions
- **Accepted as proportionate:**
  - The per-path-family lock order with deterministic race tests (6 concurrency tests). Proposals are a multi-writer resource, and the project standard maps `40P01`/`40001` to 409. Without the lock order, deadlocks would come back as 500s.
  - The unique partial index as a backstop to the app check.
- **Accepted:** `swap_offers.py` as a shared batched read used by `/actions`, the swap-proposals route and `my_reservations`. It removes two N+1s and is not a speculative abstraction, because it has three real callers.
- **Accepted:** keeping `GET /api/term-item-listings/{item_id}/swap-proposals` for MCP clients (matrix row 57) even though the frontend no longer calls it. Removing a published route is out of scope.
- **Accepted:** `proposed_by_me` and `pending_proposals` are threaded through events, pages, search and wants. FR7/FR9 require them, and they are correlated subqueries, so the statement budgets stay the same.
- **Not flagged:** the long lock-order docstrings. The project documents locking at this level elsewhere (points, featured items), and they are the only record of the order.

## Open Questions / Risks
- `ItemMyProposalResponse.can_withdraw` is always `true` (its docstring says "for now"). The spec asks for it (FR8), but it is a future-proofing flag under `minimal-implementation.md`. Should we keep it in the contract or drop it? See L1.
- The fallback in `withdraw_swap_proposal` for a missing preference is reachable only through pre-0121 orphan PROPOSED rows. The spec plans to wipe the dev DB if those exist. Keep the branch or drop it? See L2.

---

## 1. Executive Summary

| | |
|---|---|
| Project scale | Early stage / dev (data may be wiped; no production users yet), but a production-style codebase with strict concurrency and migration standards |
| Complexity of this change | Medium, about 1,230 net added lines across 122 files, mostly mechanical read-model field threading and test fixtures |
| Verdict | ✅ Appropriate |
| Findings | Critical 0 · High 0 · Medium 0 · Low 4 · Nit 2 |

## 2. Complexity Assessment
- **Problem:** turn a single-slot proposal (R9) into an N-proposer queue with accept-one / reject-rest, withdraw, and auto-reject when the item is unlisted. This is a real resource-contention problem: several writers act on one listing.
- **Indicators:**
  - No new infrastructure, dependencies, config or feature flags.
  - The 0121 migration is plain: a `CREATE OR REPLACE VIEW`, one partial index, and a downgrade that maps the new values back. That follows the 0099 precedent and the migrations standard.
  - On the backend, one new module with three callers, and five repository helpers that each have a caller.
  - On the frontend, two presentational components. The item-page state is a single new `proposed` view kind in the existing `resolve…View()` pattern, as the components standard asks.
- **Appropriateness:** the lock-order work is the most complex part, and it is needed. The previous code used an unlocked check followed by a lock, which is what let orphaned proposals happen (the TDD test `test_swap_proposal_unlist.py`). The rest is proportionate.

## 3. Key Issues Found

### Low

**L1. A constant flag in a response: `can_withdraw` is always true**
- Evidence:
  - `src/backend/app/groups/schemas.py:1123-1128` declares `ItemMyProposalResponse(SwapProposalOfferResponse)` with `can_withdraw: bool`. Its docstring says it is "constant `true` for now".
  - `src/backend/app/groups/application/item_actions.py:283` returns `ItemMyProposalResponse(**offer.model_dump(), can_withdraw=True)`.
  - `src/frontend/src/features/product/MyProposalCard.tsx:41` uses it as `{proposal.can_withdraw && (...)}`.
- Problem: the flag carries no information. It adds a subclass, a field, a frontend type field and a conditional, all of which can only take one value.
- Impact: small, but it is the kind of speculative field `minimal-implementation.md` warns against, and every fixture has to carry it.
- Recommendation: drop the field and the subclass, return `SwapProposalOfferResponse` as `my_proposal`, and always render the button. FR8 asks for the flag, so this needs a small spec amendment. Effort: about 15 min plus fixtures.

**L2. A fallback branch that only legacy data can reach in `withdraw_swap_proposal`**
- Evidence: `src/backend/app/groups/application/term_item_listings.py:1423-1428`. When the preference is `None`, the owner is resolved through `resolve_owning_inventory` and `get_profile_by_account_user_id`.
- Problem: under the new invariants, a missing preference means an unlist has already auto-rejected every PROPOSED row, so `_lock_pending_proposal` answers 409 before this branch runs. Only pre-0121 orphan rows can reach it, and the spec handles those with a dev DB wipe (Open Questions, "Dev data").
- Impact: about 5 lines of code, and one more path for readers to work through.
- Recommendation: either drop the branch (`owner_party_id = preference.owner_party_id` after a `None` → 409 guard), or keep it on purpose as protection for orphans and say so in one line. Effort: 10 min.

**L3. Reject duplicates `_reject_pending_proposals`**
- Evidence: `reject_swap_proposal` (`term_item_listings.py:1350+`) repeats the same steps as `_reject_pending_proposals` (`:1231`): cancel the proposer leg on the proposer's behalf, set REJECTED, send the SWAP_REJECTED bell. The only difference is the message suffix, and that it skips `clock.fit_notification_message`. That inconsistency was there before this change.
- Before:
  ```python
  proposer_profile = await get_profile_by_party(db, proposal.proposer_party_id)
  await inventory_bridge.cancel_reservation(...)
  proposal.status = SwapProposalStatus.REJECTED
  ... create_notification(..., message=f'Twoja propozycja ... została odrzucona', ...)
  ```
- After: give `_reject_pending_proposals` an optional `reason: str | None`, so that `None` means no "— …" suffix, and call it with `[proposal]`.
- Impact: about 20 fewer lines, one place for the rejection message, and the 500-character cap applied to every rejection. Effort: 15 min.

**L4. Two copies of the withdraw-confirm flow on the frontend**
- Evidence:
  - `src/frontend/src/features/product/MyProposalCard.tsx`: `confirming` state, a `ConfirmDeleteDialog`, and a throw-on-failure wrapper.
  - `src/frontend/src/features/items/ReservedItemsView.tsx`: the same pattern again, with `withdrawing`/`withdrawnName` state and a different body text.
- Problem: there are two entry points (both are FR9) with nearly identical dialog wiring, and their copy already differs. The "Moje rezerwacje" version omits the item name, which the work log notes as a gap in `MyReservationResponse`.
- Recommendation: leave it for now. Two copies is below the threshold for extracting a shared component. If a third entry point appears, extract a `WithdrawProposalDialog`. Effort: none now.

### Nit
- **N1.** The "end with a full stop unless the name already has one" helper exists twice: `sentenceEnd` in `features/product/blocks/ItemPickupActions.tsx:53`, and inline as `ownerName.endsWith(".") ? …` in `MyProposalCard.tsx`. Use one helper.
- **N2.** `PendingActionsHost.tsx:143`: `onOpenProposals={(swapAction) => openSwapProposals(swapAction)}` can be `onOpenProposals={openSwapProposals}`.

## 4. Developer Experience
- **Positive:**
  - Races are tested deterministically: the rival runs inside a monkeypatched lock call. That avoids timing-based flakes.
  - Every new message is a named constant (`NOT_LISTED_FOR_SWAP_MESSAGE`, `PROPOSAL_RESOLVED_MESSAGE`) that the tests reuse.
  - The item-page view state stays a single pure resolver.
- **Friction:**
  - The change touched about 20 frontend test fixtures that the plan did not list, because the new required fields broke fixtures in other tests. The work log suggests deriving fixture lists from a `tsc` run. That is a sensible standards addition, and the fixtures are fully typed per the testing standard.
  - New test files import helpers from `tests/test_term_item_listings.py` (`_register`, `_principal`, `_two_proposals`, …). That is allowed by the backend testing standard, but these helpers are now shared by 3 or more files, which is the standard's threshold for moving them to `tests/conftest.py`. It is not blocking.
- **Automation:** nothing intrusive was added.

## 5. Requirements Alignment
- FR1–FR12 map onto the code. I found no features outside the spec.
- No requirement inflation: proposal expiry, an owner warning before a mode change, and removing the unused index are all explicitly left out of scope.
- Known deviations, recorded by the implementer in the work log:
  - The withdraw dialog in "Moje rezerwacje" has no offered item name.
  - Other viewers keep the existing pickup flow instead of a single "Zaproponuj zamianę" button.
  - The owner has no chat button on the proposal list.
  - These are UX gaps, not over-engineering. The orchestrator should decide on them.

## 6. Context Consistency
- **Dead code removed:**
  - The old `with_pending_proposer`, `list_listing_item_ids_with_pending_proposal` and `list_other_pending_swap_proposals_for_listing_item` were replaced, and no callers are left.
  - `getSwapProposalsForItem` was removed from the frontend.
- **New helpers all have callers:**
  - `lock_item_listing_preferences`, `has_pending_proposal_by` and `count_pending_proposals_by_listing_item` are used by propose and by "Moje rzeczy".
  - `lock_pending_swap_proposals_for_listing_item` is used by accept and auto-reject.
  - `party_path_prefixes` and `load_contexts` are used by `swap_offers` and `my_reservations`.
  - `_require_available` is used by take, propose and accept.
- **One naming oddity (no action):** `party_path_prefixes` and `load_contexts` live in `swap_offers.py`, but `my_reservations` also uses them, so the module covers more than its name says. The module docstring says so.
- **Inconsistency:** rejection bells sometimes go through `fit_notification_message` and sometimes do not (see L3).
- **Unused parameters:** none found in the changed functions.

## 7. Recommended Simplifications (top 3)

| # | Action | Before → After | Impact | Effort |
|---|---|---|---|---|
| 1 | L3: route `reject_swap_proposal` through `_reject_pending_proposals(reason=None)` | 2 rejection code paths → 1 | about −20 LOC, consistent message cap | 15 min |
| 2 | L1: drop `can_withdraw` / `ItemMyProposalResponse` (needs a spec amendment) | subclass + flag + conditional → plain `SwapProposalOfferResponse` | about −10 LOC backend, −3 frontend, fixtures simpler | 15–30 min |
| 3 | L2: drop or document the withdraw owner fallback | 6-line branch → `None` guard | about −5 LOC, one fewer path | 10 min |

## 8. Summary Statistics

| Metric | Current | After simplifications |
|---|---|---|
| New backend modules | 1 (`swap_offers.py`) | 1 |
| New response classes | 1 (`ItemMyProposalResponse`) | 0 |
| Rejection code paths | 2 | 1 |
| New dependencies / infra | 0 | 0 |
| N+1 loops removed by this change | 2 | 2 |
| Approximate LOC saved | none | about 35 |

## 9. Conclusion
The implementation fits a small dev-stage app with this project's strict concurrency standards. Its complexity comes from the concurrency the spec requires, not from patterns adopted for their own sake, and it removes two N+1s and a block of UI along the way. No action is required before release. The optional cleanups (L1–L3, N1–N2) total under 1 hour. L1 needs the owner's agreement because it changes the response contract the spec defines.
