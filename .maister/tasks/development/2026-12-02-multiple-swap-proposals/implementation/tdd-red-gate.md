# TDD Red Gate

## TL;DR
`tests/test_swap_proposal_unlist.py` reproduces the orphaned-proposal defect and FAILS as expected. The owner clears the listing mode, or switches it from SWAP to GIFT, while a swap proposal is pending. The proposal stays `PROPOSED` instead of `REJECTED`.

## Key Decisions
- One parametrized test (`new_mode` = `None` / `GIFT`). It checks three things: the proposal status, the offered item's balance back to AVAILABLE, and a `SWAP_REJECTED` notification for the proposer.
- The test reuses the stable helpers from `tests/test_term_item_listings.py` (`_swap_listing`, `_propose_in_term`, `_principal`, `_notifications`), which `backend-testing.md` allows.

## Test
`src/backend/tests/test_swap_proposal_unlist.py::test_setListingPreference_leavesSwapWithPendingProposal_rejectsAndReleasesOffered[None|GIFT]`

## Result (2026-12-02)
```
E       AssertionError: assert <SwapProposal...D: 'PROPOSED'> == <SwapProposal...D: 'REJECTED'>
2 failed in 17.27s
```
Both cases fail at the first assertion, and for the expected reason: `set_item_listing_preference` never resolves pending proposals. The fix lands in Phase 8, as auto-reject on unlist or mode change.
