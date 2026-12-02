# Code Review Re-verification (W1, W2, G1)

**Date**: 2026-12-02
**Path**: fixes for `verification/code-review-report.md` W1/W2 and `verification/reality-check.md` G1
**Scope**: re-check of those fixes only (read-only)
**Status**: ✅ Clean. All three are resolved. One residual is accepted (delete_event), and there are 4 info notes.

## TL;DR
- **W1: resolved.** `get_item_for_update` now takes `FOR NO KEY UPDATE`. The only key on `inventory_items` is its PK `id`, and no caller changes it or hard-deletes the row. Two listing writers still exclude each other, and a reservation insert (FK `FOR KEY SHARE`) no longer waits. Cycles W1a and W1b are gone, and so is the older take-vs-set_pref cycle. A new test pins this behaviour.
- **W2: resolved.** `accept` calls `setAccepted(null)` before `run`. React batches it with the caller's `setAccepting(...)`, so a stale sheet never renders. A hook test covers it.
- **G1: resolved for accept, reject, withdraw, auto-reject and unlist.**
  - On the server, the owner's `SWAP_PROPOSED` bells are marked read in the same transaction, filtered by `proposal_id IN (resolved ids)`, so bells of still-pending proposals stay unread.
  - On the client, prompts are grouped by `link_path`: one prompt per item, and opening it marks every bell read.
  - The UPDATE runs last in each transaction and touches only `notifications` rows, so it adds no new lock-order edge.
  - Module boundaries are kept: `groups` goes through `notifications_bridge`.
  - `delete_event` is still not covered, which was accepted. Its leftover bells collapse into one prompt per item.
- No new critical issues and no new warnings.

## Key Decisions
- **`FOR NO KEY UPDATE` is enough for every caller.**
  - Postgres treats a column as a "key" only when a unique index can serve as an FK target. `inventory_items` has no unique index besides `pk_inventory_items`: the models' `__table_args__` hold plain indexes only, and 0004 creates its indexes with `unique=False`.
  - Callers and what they write while holding the lock:
    - `set_item_listing_preference` (`term_item_listings.py:260`): `listing_status` through `set_item_listing_status`, then inserts or deletes the preference row.
    - `set_item_featured` (`:368`): only the preference row.
    - confirm (`:1583`): deletes the preference, `listing_status`, then `fulfill_exchange` (inventory/owner-inventory pointers and balance, all non-key).
    - `inventory_items.update_item` (`:289`): `product_id`, `condition`, `points_value`, `location_id`.
  - None of them updates `id`. Soft delete is an UPDATE of `deleted_at`, made by `soft_delete_item`, which does not take this lock. If a key update were ever added, Postgres would upgrade the lock to `FOR UPDATE` on its own, so correctness does not rely on this audit staying true.
- **The serialization the code relies on is unchanged.**
  - `NO KEY UPDATE` still conflicts with itself, so set_pref, featured, confirm and the `update_item` product/condition change still run one at a time per item.
  - The listing paths serialize on the preference `FOR UPDATE` lock, not on the item lock. Example: take vs unlist meet on the preference row.
  - A reservation insert that runs while confirm holds the item no longer waits for it. That does not matter: take checks the balance status before inserting and relies on the preference lock plus `version_id_col`, not on the item lock.
- **Test check.** `test_getItemForUpdate_heldLock_reservationInsertDoesNotWait_secondLockDoes` (`tests/test_swap_proposal_concurrency.py:261`):
  - a session holds the lock;
  - a reservation insert must flush within 5 s;
  - a second `get_item_for_update` must still be blocked after 0.5 s and finish once the holder rolls back.

  This pins both halves of the contract.
- **G1 lock order.** `mark_swap_prompts_read` (`app/notifications/service.py:140`) runs after every row lock the path already holds (preference → proposals → legs → notification inserts). It updates only notification rows keyed by party + proposal. These rows are disjoint between proposals, and each proposal is already serialized by its own `FOR UPDATE`. The only other writers of these rows are `mark_read` and `mark_all_read`, single-statement transactions that hold no other lock.
- **G1 owner party.** The propose bell goes to `preference.owner_party_id` (`term_item_listings.py:1116`), and the mark-read calls target the same party:
  - accept and reject use `owner_profile.party_id`, checked by `is_listing_owner`;
  - unlist uses `existing.owner_party_id`;
  - withdraw uses `preference.owner_party_id`, or, with no preference, the owner of the item's owning inventory.

## Open Questions / Risks
- **delete_event (accepted residual).** `event_reservations.cancel_open_event_reservations` (`app/groups/application/event_reservations.py:107`) sets the proposals to REJECTED without calling `mark_swap_prompts_read`. The owner's `SWAP_PROPOSED` bells for that event stay unread. The frontend grouping limits this to one "Propozycja zamiany" prompt per item, which opens the item page with no pending offers. The fix, if wanted later, is one call with the rejected proposal ids, grouped by owner party (`p.listing_item_id`'s preference owner).
- **I1 (info): theoretical deadlock with "mark all read".**
  - An auto-reject of N ≥ 2 proposals runs one multi-row UPDATE on the owner's notifications. `mark_all_read` is another multi-row UPDATE on the same owner's rows. The two could lock overlapping rows in different scan orders.
  - It needs the owner to click "mark all read" at the moment they or the system resolve several proposals.
  - The settlement side maps `40P01` to a 409. `mark_all_read` is not wrapped and would 500 once, and a retry succeeds.
  - Very unlikely, so no action is needed. If ever, add `ORDER BY id` through a locked subselect, or accept it.
- **I2 (info): a snoozed prompt can come back early.**
  - `pendingActionKey` uses the newest bell's id. A new proposal on the same item makes a new key, which is arguably intended.
  - When the newest bell is marked read on the server (a withdraw), an older bell becomes the newest. The key changes and a prompt the user snoozed comes back early. Minor.
- **I3 (info): N read requests for one prompt.** Opening a grouped prompt sends N `markRead` POSTs, one per bell (`PendingActionsHost.tsx:84-85`). This is fine at today's N. A batch endpoint would only matter if proposals per item grow large; W3 notes they are uncapped.
- **I4 (info): spec drift.** `implementation/spec.md:30` still says withdrawn or auto-rejected bells "stay unread … left as is", and `:428` lists "Marking stale SWAP_PROPOSED bells read" as out of scope. Both are now false, so the spec should be updated. `architecture.md:222` is already up to date.

## Summary
- **Critical**: 0
- **Warnings**: 0
- **Info**: 4 (I1–I4), plus the accepted delete_event residual

## Findings per item

### W1: resolved
- **Evidence**:
  - `src/backend/app/inventory/infrastructure/repository.py:165-176` uses `.with_for_update(key_share=True)`, and its docstring explains why.
  - `inventory_items.get_item_for_update` (`app/inventory/application/inventory_items.py:121`) has a matching docstring.
  - The module docstring of `term_item_listings.py` (lines 21-28) states the lock order including `NO KEY UPDATE`.
  - `architecture.md:222` is updated.
  - The test is described above.
- **New issues**: none. `set_item_featured` already took Party `FOR NO KEY UPDATE`, then the item, then the preference. The weaker item lock changes nothing there.

### W2: resolved
- **Evidence**:
  - `src/frontend/src/hooks/useReservationSettlement.ts` `accept` calls `setAccepted(null)` before `run(...)`, and the result doc says "also while a new accept runs".
  - Consumer `ItemPickupActions.tsx:110-115` calls `setAccepting` in the same handler, so the two updates batch into one render.
  - Test: `src/frontend/src/test/useReservationSettlement.test.tsx:192` "a second accept clears the previous accepted proposal before its response arrives".
- **New issues**: none.

### G1: resolved, with the delete_event residual
- **Server**: `mark_swap_prompts_read` is called in:
  - `_reject_pending_proposals` (`term_item_listings.py:1268`), which covers accept's auto-reject and the unlist/mode-change path;
  - accept (`:1348`);
  - reject (`:1407`);
  - withdraw (`:1464`).

  Its filters are `party_id`, `kind = SWAP_PROPOSED`, `proposal_id IN (...)` and `read_at IS NULL`, so only the resolved proposals are marked read. The Core UPDATE follows the existing `mark_all_read` pattern. The `email_messages` outbox does not depend on `read_at`, so mail is unaffected.
- **Boundaries**: the call goes from `groups` to `groups/infrastructure/notifications_bridge.py:39`, which exports it in `__all__`, and on to `app.notifications.service`. There is no direct import of `app.notifications` from `groups/application`.
- **Client**:
  - `pendingActions.ts::swapBellsByItem`/`derivePendingActions` build one action per `link_path`, newest first, with `notificationIds`.
  - `PendingActionsHost.tsx:84` marks every id read.
  - The count line at `:188-190` shows only when there are 2 or more bells.
- **Tests**:
  - `tests/test_swap_proposal_prompts.py` (4 tests): reject leaves the other unread; accept plus auto-reject leaves none; withdraw leaves the other unread; unlist leaves none.
  - `src/test/pendingActions.test.ts:95` and `src/test/PendingActionsHost.test.tsx:170`.

## Prioritized Recommendations
1. Update `implementation/spec.md:30` and `:428` to the new bell behaviour (I4).
2. Optional: mark the owner's bells read in `cancel_open_event_reservations` as well, which would close the delete_event residual.
3. No action is needed for I1–I3.
