# Code Review Report

**Date**: 2026-12-02
**Path**: multiple-swap-proposals feature (backend `app/groups/**`, `alembic/versions/0121_multiple_swap_proposals.py`, `core/authorization_matrix.py`; frontend `features/product/*`, `features/items/*`, `components/shared/ItemTileBadges.tsx`, `hooks/useReservationSettlement.ts`)
**Scope**: all (focus: concurrency, authorization, N+1, proposer-identity leaks)
**Status**: ⚠️ Issues Found

## TL;DR
- No critical issues. Authorization is right: owner-only list, proposer-only withdraw, 404 before 403, and the 409 fallback after an unlist all work. Proposer identity does not leak to non-owners. Read paths are constant in N.
- One real concurrency gap, W1. Two of the paths the spec says take "no `inventory_items` lock" do lock it implicitly. Accept and propose INSERT a `reservations` row, and its FK to `inventory_items` takes `FOR KEY SHARE`. `set_item_listing_preference` locks the item with plain `FOR UPDATE`, so two new deadlock cycles exist: accept(X) vs. unlist or mode change of X, and propose(…, offered O) vs. the proposer's own save on O. Both end in 40P01 → 409 through `mapped_transaction_conflicts`, never a 500. But they are not among the documented accepted risks. A one-line fix (`FOR NO KEY UPDATE`) removes them.
- The rest is minor. A stale accept sheet can show in the frontend (W2). The write path has an unbounded per-proposal loop. The docs miss withdraw in the lock-order docstring. The withdraw dialog in "Moje rezerwacje" lacks the offered name (already known).

## Key Decisions
- The lock order was checked path by path against the code:
  - propose: event SHARE → both preferences in `item_id` order → legs;
  - accept: event SHARE → preference → proposals `ORDER BY id` → legs;
  - reject and withdraw: preference → proposal;
  - set_pref: item → preference → proposals → legs;
  - `delete_event`: event UPDATE → proposals `ORDER BY id` → reservations → accounts.

  Explicit row locks are consistent; the only cycles come from the implicit FK `KEY SHARE` (W1).
- Locking both preferences in propose is what serializes propose against accept/propose on the offered item. It prevents the IN_TRANSIT/pending-proposal races, so it is the correct design. It also creates cycle W1b.
- A cross-context accept auto-rejects proposals that belong to another event without taking that event's `FOR SHARE`. This is safe: `delete_event` re-filters statuses under its proposal lock, skips terminal reservations (`cancel_reservations_without_commit`) and notifies only the rows it cancelled.
- The offered-item link is not a 404 for the owner. The owner is `reserved_by_user_id` on the proposer leg, so `_is_counterparty` grants access even to a PRIVATE offered item.
- Matrix row 88 is placed after row 63, uses `("EDIT","mcp:edit")` and is covered by tests.

## Open Questions / Risks
- W1 deadlocks: should they be fixed (`FOR NO KEY UPDATE` on the item lock), or documented as accepted next to the SWAP→POINTS vs `delete_event` cycle? The pre-existing take(X) vs set_pref(X) cycle has the same root cause.
- The unique index `uq_swap_proposals_…_proposed` is a backstop only. If the app check were ever bypassed, `IntegrityError` (23505) is not mapped by `mapped_transaction_conflicts` and would surface as a 500.
- No cap on pending proposals per listing. `_reject_pending_proposals` costs about 6–8 statements per proposal inside the owner's locks.
- Downgrade to 0120 can leave several PROPOSED rows per listing, which the old code's R9 assumption never produced. The old accept auto-rejects the others, so this is tolerable. It is not called out in the runbook.

## Summary
- **Critical**: 0 issues
- **Warnings**: 3 issues
- **Info**: 8 issues

## Critical Issues
None.

## Warnings

### W1. Undocumented deadlock cycles through the implicit FK `KEY SHARE` on `inventory_items`
- **Location**:
  - `src/backend/app/groups/application/term_item_listings.py:258`: `set_item_listing_preference` → `inventory_bridge.get_item_for_update`, i.e. `inventory/infrastructure/repository.py:~172`, plain `.with_for_update()`;
  - `term_item_listings.py:1258+` (accept: `create_reservation` for the owner leg on X while holding preference X);
  - `term_item_listings.py:1009+` (propose: `lock_item_listing_preferences([X, O])`, then `create_reservation` on O).
- **Description**: `reservations.item_id` has an FK to `inventory_items` (`fk_reservations_item_id_inventory_items`), so every reservation INSERT takes `FOR KEY SHARE` on the item row. Plain `FOR UPDATE` conflicts with `KEY SHARE`. This gives two cycles:
  - **a)** accept(X) holds preference X and waits for KEY SHARE on item X. Meanwhile the owner's unlist or mode change on X holds item X `FOR UPDATE` and waits for preference X. This is new: the old accept did not lock the preference.
  - **b)** propose(listing X, offered O) holds preference O and waits for KEY SHARE on item O. Meanwhile the proposer's own `set_item_listing_preference(O)` holds item O and waits for preference O. This is new: propose did not lock preference O before.

  Both are inside `mapped_transaction_conflicts`, so one side gets a 409. The spec's Key Decisions say proposal paths "take … no `inventory_items` lock" and list only one accepted cycle, so the documentation is inaccurate. The test "accept vs unlist (race)" exercises only the serialized order, not this cycle.
- **Risk**: an occasional 409 plus a deadlock-detector delay of about 1 s on two tabs of the same user. No data corruption.
- **Recommendation**: lock the item with `FOR NO KEY UPDATE` (`.with_for_update(key_share=True)`) in `get_item_for_update`. It only changes `listing_status`/`location_id`, never the key. This follows the same rule `standards/backend/queries.md` already gives for `parties`, and also removes the pre-existing take vs set_pref cycle. Otherwise, add both cycles to the spec's accepted risks and the module docstring. **fixable: true**

### W2. Stale accept success sheet in `ItemPickupActions`
- **Location**:
  - `src/frontend/src/features/product/blocks/ItemPickupActions.tsx` (`accepted = accepting !== null ? settlement.accepted : null`);
  - `src/frontend/src/hooks/useReservationSettlement.ts` (`accept`).
- **Description**: `settlement.accepted` is never reset. A second accept on the same page shows the previous response's sheet as soon as `accepting` is set, before the new request resolves. For a personal swap, `PERSONAL_SWAP_ACCEPTED_MESSAGE` shows the same way. This can happen after a cancelled exchange gets new offers.
- **Recommendation**: call `setAccepted(null)` at the start of `accept`, or render the sheet only when the accepted proposal's id equals the offer being accepted. **fixable: true**

### W3. Unbounded per-proposal statements inside the owner's locks
- **Location**: `term_item_listings.py:1231` (`_reject_pending_proposals`)
- **Description**: For each proposal it runs `get_profile_by_party`, then `cancel_reservation`: `get_reservation`, `get_item`, inventory, balance and UPDATE. Then it inserts a notification and the e-mail outbox row, and recomputes `item_path(db, listing_item_id)`, which is identical for every row. All of this runs while accept or set_pref holds the preference lock, and for set_pref the item lock too. N is not capped.
- **Recommendation**: hoist `item_path` and the profiles (one batched `list_profile_names_by_party_ids`-style lookup) out of the loop. Optionally cap pending proposals per listing. **fixable: true**

## Informational
1. **Lock-order docstring omits withdraw**: `term_item_listings.py:21-26` lists "propose, accept, reject". Withdraw follows the same order, and only for event legs does it take the event `FOR SHARE` (`:1391+`). Add it.
2. **IntegrityError not mapped**: if the duplicate-pair backstop index fires (`0121`, `models.py` `uq_swap_proposals_…`), the client gets a 500, not a 409. Unreachable today because `has_pending_proposal_by` runs under the preference lock. Consider mapping 23505 on this index to the Polish duplicate message.
3. **`build_swap_offers` KeyError risk**: `swap_offers.py` indexes `names[...]` and `products[...]` directly, so a missing profile or product row would raise a 500 on `/actions` for the owner. Use `.get` with a fallback label, as `event_reservations` does with `'rzeczy'`.
4. **Router bypasses the `service` facade**: `groups/router/term_item_listings.py` imports `application.term_item_listings.withdraw_swap_proposal` directly while sibling routes use `service.*`. This is a consistency issue only.
5. **Reject message quotes**: `reject_swap_proposal` keeps `„{product.name}"` (straight closing quote) and skips `clock.fit_notification_message`, unlike the new withdraw and auto-reject messages. Pre-existing, left unchanged by the spec.
6. **Withdraw dialog in "Moje rezerwacje"**: the body omits the offered item's name (`ReservedItemsView.tsx`) because `MyReservationResponse` has none; this deviates from the `screen:withdraw-confirm` mockup. Already noted in the work-log. A follow-up could add `offered_product_name` to `MyReservationResponse`.
7. **Pending-proposal count is public**: `pending_proposals` reaches anonymous viewers on `/actions`, search, wants and the owner, event and term lists. This is intended by FR7/FR8 and carries no identity. `proposed_by_me` is viewer-scoped, and the routes that compute it already set the personalised cache headers. No identity leak was found:
   - the proposer branch was removed from `ReservedByNames`;
   - `proposals` is returned only when `is_listing_owner`;
   - `my_proposal` is returned only for the viewer's own row;
   - the GET swap-proposals route is owner-gated.
8. **Proposals that outlive a visibility change**: a SWAP→SWAP visibility change (PUBLIC→PRIVATE) keeps proposals from proposers who no longer share a circle. They keep counterparty visibility. Accepted by the spec (FR6); listed for awareness.

## Metrics
- Max function length: about 95 lines (`set_item_listing_preference`, pre-existing); the new `accept_swap_proposal` is about 90 lines
- Max nesting depth: 3 levels
- Potential vulnerabilities: 0 (authorization: withdraw 404→403→409; accept/reject 404→403→409 with the inventory-owner fallback; row 88 EDIT/mcp:edit)
- N+1 query risks: 0 on reads (`build_swap_offers`, `with_pending_proposals`, `count_pending_proposals_by_listing_item`, the `my_reservations` organization batch); 1 write-side per-proposal loop (W3)
- Deadlock cycles: 1 documented (SWAP→POINTS vs `delete_event`), 2 undocumented (W1a/b), plus 1 pre-existing (take vs set_pref); all map to 409

## Prioritized Recommendations
1. W1: switch `get_item_for_update` to `FOR NO KEY UPDATE`, or document both cycles as accepted 409s in the spec, the module docstring and `architecture.md`.
2. W2: reset `accepted` at the start of each accept.
3. W3: batch the profile lookups and hoist `item_path` in `_reject_pending_proposals`.
4. Info 2 and 3: harden against a unique-index 23505 and against missing lookup rows in `build_swap_offers`.
5. Info 1: add withdraw to the lock-order docstring.
