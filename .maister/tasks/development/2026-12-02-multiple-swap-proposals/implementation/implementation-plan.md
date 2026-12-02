# Implementation Plan: Multiple swap proposals per listed item

## TL;DR
10 task groups, 75 steps: 5 backend groups (schema/migration 0121 → proposal write paths and locks → withdraw → list read models → `/actions` and offer builder), 4 frontend groups (API types/hooks → shared tile pills and lists → item page → "Moje rzeczy"/"Moje rezerwacje"/PendingActionsHost), and a closing test review.
The backend chain is serial (groups 2-5 share `term_item_listings.py`, `repository.py` and `groups/schemas.py`). The frontend chain starts from the spec's §3 contract with no backend dependency, so it can run alongside the backend.
The RED test `tests/test_swap_proposal_unlist.py` turns green in Group 2 (auto-reject).

## Key Decisions
- **Frontend Group 6 depends on nothing.** Spec §3/§8 fixes the wire contract field by field, and the frontend tests mock the API, so the frontend chain does not wait for the backend. Group 10 checks both stacks together.
- **Type removals live with the code that reads them.** `ItemPartyReservationResponse`'s `proposal_id`/`can_accept`/`can_reject` are removed in Group 8, which owns `PartyReservationActions.tsx`. `getSwapProposalsForItem` is removed in Group 9, which owns `MyItemsView.tsx`. Each group therefore leaves `tsc` green for the files it touches.
- **Withdraw is its own group (3)** after the shared lock helpers of Group 2. This keeps each backend group's test set focused.
- **Read models are split in two:** the list reads (Group 4: `with_pending_proposals` across groups/events/pages/search/wants) and `/actions` with the batched offer builder (Group 5). Group 5 depends on Group 4 because `ReservedByNames.reservation` loses its proposer argument in Group 4.
- **Test counts follow the spec's audited test list.** Some groups carry more than 8 changed or added tests, because the spec names each of them. Exact key-set updates in existing test files are counted as edits, not new tests.
- **`architecture.md` is updated in Group 1**, including the 0121 runbook, the dev duplicate check and the dev matcher reset (§7) as operator notes. The matcher reset is not a code task.

## Open Questions / Risks
- `src/frontend/src/test/AppPage.test.tsx` already holds uncommitted, unrelated changes (git status). Group 9 must edit it in place and keep those changes.
- Most backend groups touch `term_item_listings.py`. The executor serializes them on that file, so there is little backend parallelism.
- Some exact key-set assertions in files the spec lists only as a group (`test_points_*`, `test_organizer_page*.py`) may need edits that no step names one by one. Groups 4 and 5 sweep them with a grep for the changed fields.
- Accepted deadlock risk (SWAP → POINTS save vs `delete_event`) ends in a 409. No dedicated test, per spec.
- Group 10's full-suite run compares against the known baselines (49 vitest failures in 11 files, 2 stale backend tests, mypy 15, ruff 34, eslint 39). Failures within those baselines are not regressions.

## Overview
Total Steps: 75
Task Groups: 10
Expected Tests: about 60-75 new or changed focused tests (spec-mandated list), plus exact key-set edits in about 20 existing backend files and typed-fixture edits in about 12 frontend files, plus up to 10 gap tests in Group 10.

## Implementation Steps

### Task Group 1: Schema, enums and migration 0121
**Dependencies:** None
**Files to Modify:** src/backend/app/groups/models.py, src/backend/app/notifications/models.py, src/backend/app/email/rules.py, src/backend/alembic/versions/0121_multiple_swap_proposals.py, src/backend/tests/test_multiple_swap_proposals_migration.py, src/backend/tests/test_email_rendering.py, .maister/docs/project/architecture.md
**Estimated Steps:** 8

- [x] 1.0 Complete the schema layer
  - [x] 1.1 Write focused tests (6)
    - New `tests/test_multiple_swap_proposals_migration.py`:
      - downgrade to 0120 → upgrade head round trip;
      - `uq_swap_proposals_listing_item_id_proposer_party_id_proposed` exists only at head;
      - two PROPOSED rows for the same (listing item, proposer) raise `IntegrityError` at head;
      - a listing with a PROPOSED proposal is in `matchable_listings` at head and not at 0120;
      - seed one WITHDRAWN proposal, one `SWAP_WITHDRAWN` notification and one PENDING `email_messages` row of that kind, downgrade to 0120, then assert the proposal is REJECTED and the bell and mail row are gone.
    - Restore head in `finally` (`alembic upgrade head` + `engine.dispose()`).
    - `test_email_rendering.py`: `len(KIND_RULES) == 8`.
  - [x] 1.2 Add `SwapProposalStatus.WITHDRAWN = "WITHDRAWN"` (no DDL, VARCHAR(20)) in `groups/models.py`
  - [x] 1.3 Add `NotificationKind.SWAP_WITHDRAWN` and update the kind docstring in `notifications/models.py`
  - [x] 1.4 Add the named unique partial index to `SwapProposal.__table_args__`
    - `Index("uq_swap_proposals_listing_item_id_proposer_party_id_proposed", "listing_item_id", "proposer_party_id", unique=True, postgresql_where=text("status = 'PROPOSED'"))`
  - [x] 1.5 Add the `KIND_RULES` entry in `email/rules.py`
    - `"SWAP_WITHDRAWN": KindRule(EmailCategory.RESERVATIONS, "Propozycja wymiany została wycofana", "Zobacz rzecz")`
  - [x] 1.6 Write `0121_multiple_swap_proposals.py` (revision "0121", down "0120")
    - upgrade: `SET LOCAL lock_timeout = '5s'`; `CREATE OR REPLACE VIEW matchable_listings` = the 0101 text without the `WHERE NOT EXISTS (… PROPOSED)` clause, and `changed_at = greatest(p.created_at, p.updated_at, i.updated_at, b.updated_at, e.updated_at)` (same columns, order and types); `op.create_index(...)` for the unique partial index (transactional, not CONCURRENTLY).
    - downgrade: lock_timeout; WITHDRAWN → REJECTED; delete PENDING/SENDING `email_messages` of kind `SWAP_WITHDRAWN`; delete `SWAP_WITHDRAWN` notifications; drop the index; restore the verbatim 0101 `MATCHABLE_LISTINGS` text copied into the file.
    - The docstring states the downgrade is unguarded, and that withdrawn proposals read as rejected afterwards.
  - [x] 1.7 Update `.maister/docs/project/architecture.md`
    - Update the `matchable_listings`, concurrency (lock order per path family) and `/actions` paragraphs.
    - Add a short 0121 runbook: backend before web; the one-line dev duplicate check before `alembic upgrade head` (dev wipe if it returns rows); an unguarded downgrade from the new image (WITHDRAWN → REJECTED, SWAP_WITHDRAWN bells and unsent mail deleted); no image-only rollback past 0121; the dev matcher reset from spec §7 as an operator note (presence-only config checks, never print env values).
  - [x] 1.8 Ensure schema tests pass
    - Run only `tests/test_multiple_swap_proposals_migration.py` and `tests/test_email_rendering.py` (`uv run --no-sync python -m pytest …` from `src/backend`).
    - Also run the migration-adjacent checks the spec requires: `tests/test_wants_visibility_parity.py`, `tests/test_swap_proposals_listing_index_migration.py`, `tests/test_wants_migration.py`, and the matcher suite in `src/matcher`.

**Acceptance Criteria:**
- The 6 tests pass; the parity test, both older migration tests and the matcher suite stay green.
- `alembic upgrade head` → `downgrade 0120` → `upgrade head` works on a fresh test DB.
- The architecture runbook covers the four points from spec §6.

### Task Group 2: Proposal write paths, lock order and auto-reject
**Dependencies:** 1
**Files to Modify:** src/backend/app/groups/application/term_item_listings.py, src/backend/app/groups/infrastructure/repository.py, src/backend/tests/test_swap_proposal_unlist.py, src/backend/tests/test_swap_proposal_concurrency.py, src/backend/tests/test_reserved_listings.py, src/backend/tests/test_term_item_listings.py
**Estimated Steps:** 9

- [x] 2.0 Complete the proposal write paths
  - [x] 2.1 Write focused tests (10, spec-mandated)
    - `test_swap_proposal_unlist.py` (currently RED) must pass unchanged. Extend it: a SWAP → SWAP visibility change keeps the proposals; a SWAP → POINTS mode change rejects them.
    - New `tests/test_swap_proposal_concurrency.py`:
      - accept vs accept on two proposals of one item (monkeypatched lock race) → one 200, one 409; one ACCEPTED, the other REJECTED;
      - accept vs unlist race → 409 "Ta rzecz nie jest już wystawiona do zamiany";
      - sequential: unlist first, then the owner accepts and rejects from a stale list → both 409 with that message; a stranger → 403;
      - offered item with its own pending proposals → 409 "Rzecz, którą oferujesz, ma propozycje zamiany — najpierw je rozstrzygnij.";
      - duplicate-pair propose → 409 "Masz już propozycję zamiany za tę rzecz — wycofaj ją, aby zaproponować inną.".
    - `test_reserved_listings.py`: drop `_PENDING_PROPOSAL_MESSAGE`; `test_takeItem_pendingProposal_returns409` → `test_proposeSwap_secondAccount_succeedsBothPending`; `test_takeAndPropose_concurrent_secondReturns409` → `test_proposeSwap_sameProposerConcurrent_secondReturns409` (keep the monkeypatched-lock race).
    - `test_term_item_listings.py`: l.2298 → `test_proposeSwap_twoProposers_acceptAutoRejectsOther` (no monkeypatch); add "confirm after accept leaves 0 PROPOSED on both items".
  - [x] 2.2 Add repository lock and count helpers in `repository.py`
    - `lock_pending_swap_proposals_for_listing_item(db, item_id)`: PROPOSED rows, `FOR UPDATE ORDER BY id`, `populate_existing`.
    - `lock_item_listing_preferences(db, item_ids)`: several rows, `ORDER BY item_id`, `FOR UPDATE`.
    - `list_listing_item_ids_with_pending_proposal` → `count_pending_proposals_by_listing_item(db, ids) -> dict[UUID, int]` (one GROUP BY); update its callers.
  - [x] 2.3 Add `_reject_pending_proposals(db, proposals, product_name, reason)`
    - Extract it from `accept_swap_proposal`'s other-proposal loop (lines ~1214-1238).
    - In id order: `inventory_bridge.cancel_reservation(..., commit=False)` on the proposer's behalf → REJECTED → SWAP_REJECTED "Twoja propozycja zamiany za „{product}” została odrzucona — {reason}" via `clock.fit_notification_message`, `link_path = item_path(listing)`.
  - [x] 2.4 Rewrite propose (`propose_item_swap` → `_propose`) under `mapped_transaction_conflicts`
    - Keep the event `FOR SHARE` and unlocked pre-checks.
    - `lock_item_listing_preferences(db, [listing_item_id, offered_item_id])` replaces `_lock_takeable_preference`.
    - Under the lock: listing mode SWAP; listing balance AVAILABLE; no PROPOSED by the caller on the listing (one EXISTS); offered item passes `_require_own_available_personal_item` and is SWAP; offered item has no PROPOSED (`count_pending_proposals_by_listing_item`). Polish 409 copy from spec FR1.
    - Proposer leg, proposal insert and SWAP_PROPOSED stay as they are.
  - [x] 2.5 Simplify take: `_lock_takeable_preference` keeps the preference lock and AVAILABLE check and drops the proposal check and its message
  - [x] 2.6 Rewrite accept under `mapped_transaction_conflicts`
    - Unlocked read: 404; with a preference, 403 unless it is the caller's; without one, authorize against the listing item's owning inventory (`inventory_bridge.get_item` + `resolve_owning_inventory`): 403 for strangers, else 409 "Ta rzecz nie jest już wystawiona do zamiany".
    - Event `FOR SHARE` (`load_for_reservation(for_write=True)`) → `lock_item_listing_preference` (gone or not SWAP → 409) → `lock_pending_swap_proposals_for_listing_item` (target missing → 409 "Ta propozycja została już rozstrzygnięta") → balance AVAILABLE → `context.require_open()` → owner leg and pairing (unchanged) → `_reject_pending_proposals` on the others with "rzecz trafiła do kogoś innego".
    - Rewrite the stale comment at lines ~1217-1221.
  - [x] 2.7 Rewrite reject under `mapped_transaction_conflicts`
    - Same unlocked read and missing-preference fallback as accept → `lock_item_listing_preference` (gone → 409) → `_lock_pending_proposal` → release and notify (copy unchanged).
  - [x] 2.8 Auto-reject in `set_item_listing_preference`, and the confirm docstring
    - After `lock_item_listing_preference`, when `existing` is SWAP and `mode` is `None` or not SWAP: `lock_pending_swap_proposals_for_listing_item` + `_reject_pending_proposals(..., "właściciel nie wymienia już tej rzeczy")`, before the delete or mode rewrite, in the same commit. SWAP → SWAP leaves proposals alone.
    - The resulting order is owner account (POINTS only) → item → preference → proposals → proposer legs.
    - `confirm_transaction`: no code change; its docstring notes the "no pending proposals at confirm" invariant.
  - [x] 2.9 Ensure proposal-path tests pass
    - Run only `test_swap_proposal_unlist.py`, `test_swap_proposal_concurrency.py`, and the changed tests in `test_reserved_listings.py` and `test_term_item_listings.py` (`-k` on their names).
    - Regression: `test_event_reservation_delete.py` (accept/reject after a concurrent reject still 409).

**Acceptance Criteria:**
- `test_swap_proposal_unlist.py` is green (FR6); the concurrency tests show one winner per race and no 500.
- Every proposal path follows the proposal-family lock order from spec Key Decisions; propose, accept and reject run inside `mapped_transaction_conflicts`.
- Take of a GIFT/POINTS item is unchanged.

### Task Group 3: Withdraw route and SWAP_WITHDRAWN notification
**Dependencies:** 2
**Files to Modify:** src/backend/app/groups/application/term_item_listings.py, src/backend/app/groups/router/term_item_listings.py, src/backend/app/core/authorization_matrix.py, src/backend/tests/test_swap_proposal_withdraw.py, src/backend/tests/test_authorization_matrix.py
**Estimated Steps:** 6

- [x] 3.0 Complete the withdraw feature
  - [x] 3.1 Write focused tests (7)
    - New `tests/test_swap_proposal_withdraw.py`:
      - the proposer withdraws → WITHDRAWN, offered item AVAILABLE, owner gets a `SWAP_WITHDRAWN` bell and an `email_messages` outbox row;
      - a non-proposer → 403; an unknown id → 404; an already resolved proposal → 409 "Ta propozycja została już rozstrzygnięta";
      - withdraw vs accept race (monkeypatched lock) → exactly one 409.
    - `test_authorization_matrix.py`: row 88 resolves to EDIT/`mcp:edit`, placed right after row 63.
  - [x] 3.2 Add `withdraw_swap_proposal(db, principal, proposal_id) -> SwapProposal` under `mapped_transaction_conflicts`
    - 404 unknown → 403 unless `proposal.proposer_party_id == caller.party_id` → `lock_item_listing_preference` (may be absent; carry on) → `_lock_pending_proposal` (409 when no longer PROPOSED) → `cancel_reservation(proposer_reservation_id, acting_user_id=caller.account_user_id, commit=False)` → WITHDRAWN.
  - [x] 3.3 Notify the owner
    - Owner party from the preference, else from the item's owning inventory.
    - SWAP_WITHDRAWN "Propozycja zamiany od „{proposer}” za „{product}” została wycofana" via `clock.fit_notification_message`, `link_path = item_path(listing_item_id)`. The mail goes through the existing `KIND_RULES` entry from Group 1.
  - [x] 3.4 Add the route `POST /api/swap-proposals/{proposal_id}/withdraw` (`response_model=SwapProposalResponse`, `EditPrincipal`) next to reject in `groups/router/term_item_listings.py`
  - [x] 3.5 Add matrix row 88 in `authorization_matrix.py`
    - `(_methods("POST"), r"^/api/swap-proposals/[^/]+/withdraw$", ("EDIT", "mcp:edit")),  # 88` right after row 63; extend the comment over rows 62-64.
  - [x] 3.6 Ensure withdraw tests pass
    - Run only `test_swap_proposal_withdraw.py` and `test_authorization_matrix.py`.

**Acceptance Criteria:**
- The 7 tests pass; withdraw releases the offered item and mails the owner through the outbox.
- 404 before 403; matrix order verified by test.

### Task Group 4: List read models (pending count and "proposed by me")
**Dependencies:** 2
**Files to Modify:** src/backend/app/groups/infrastructure/repository.py, src/backend/app/groups/application/reserved_by.py, src/backend/app/groups/service.py, src/backend/app/groups/application/exchange_summary.py, src/backend/app/groups/application/owner_items.py, src/backend/app/groups/application/term_item_listings.py, src/backend/app/groups/schemas.py, src/backend/app/events/page.py, src/backend/app/events/schemas.py, src/backend/app/events/infrastructure/groups_acl.py, src/backend/app/pages/application/owner_pages.py, src/backend/app/pages/schemas.py, src/backend/app/pages/infrastructure/groups_acl.py, src/backend/app/search/application/search.py, src/backend/app/search/schemas.py, src/backend/app/search/infrastructure/groups_acl.py, src/backend/app/wants/application/reads.py, src/backend/app/wants/schemas.py, src/backend/app/wants/infrastructure/groups_acl.py, src/backend/tests/test_reserved_listings.py, src/backend/tests/test_term_item_listings.py, src/backend/tests/test_exchange_summary.py, src/backend/tests/test_wants_matches_api.py, src/backend/tests/test_public_term.py, src/backend/tests/test_event_page.py, src/backend/tests/test_owner_items_page.py, src/backend/tests/test_organizer_page.py, src/backend/tests/test_organizer_page_queries.py, src/backend/tests/test_my_items_page.py, src/backend/tests/test_search_api.py, src/backend/tests/test_search_acceptance.py, src/backend/tests/test_wants_similar_api.py
**Estimated Steps:** 9

- [x] 4.0 Complete the list read models
  - [x] 4.1 Write focused tests (5) and update exact key sets
    - `test_reserved_listings.py`: `test_reservedBy_…_pendingProposalLabelsProposer` → `…_pendingProposalNotReserved_countAndProposedByMe`.
    - `test_term_item_listings.py`: l.2396 → `test_browseListing_pendingProposal_staysListed`.
    - `test_exchange_summary.py` l.404 → `shares_item` true.
    - `test_wants_matches_api.py` l.207 → proposed items `reserved` false, `pending_proposals` and `proposed_by_me` as seeded.
    - `test_search_api.py`: a pending-proposal item is not `reserved`, carries the count and `proposed_by_me` for the proposer, false for anonymous.
    - Exact key-set updates (`pending_proposals`, `proposed_by_me`) in `test_public_term.py`, `test_event_page.py`, `test_owner_items_page.py`, `test_organizer_page*.py`, `test_my_items_page.py` (`pending_proposals` only), `test_search_api.py`, `test_search_acceptance.py`, `test_wants_similar_api.py`.
  - [x] 4.2 Replace `repository.with_pending_proposer` with `with_pending_proposals(listed_items, viewer_party_id: UUID | None = None)`
    - Correlated `count(*)` of PROPOSED as `pending_proposals`; correlated EXISTS (listing + proposer) as `proposed_by_me`, `false()` without a viewer; drop `proposer_party_id`.
    - `_is_reserved` = `balance_status != AVAILABLE`; `_takeable_preferences` drops the proposal filter; `count_owner_available_items_by_mode` follows `_is_reserved`.
    - `_owner_listed_items` and `list_listed_items_for_parties` select the two new columns.
  - [x] 4.3 Simplify `reserved_by.py`
    - `ReservedByNames.reservation(balance_status, reserved_by_user_id)` loses the proposer branch; `load_reserved_by_names` collects reserver ids only; update the module docstring and the `ReservedByResponse` docstrings (groups and events copies).
  - [x] 4.4 Rename the re-exports in `groups/service.py` and in the `events`, `pages`, `search`, `wants` `infrastructure/groups_acl.py`
  - [x] 4.5 Term and owner lists
    - `list_public_term_item_listings` passes `viewer_party_id`; `PublicItemListingResponse` gains `pending_proposals: int`, `proposed_by_me: bool`.
    - `pages/application/owner_pages.py`: `listed_items(viewer_party_id: UUID | None = None)`; `_list_owner_items` passes its own `viewer_party_id`; `OwnerItemCardResponse` gains both fields. `organization_page.py:68` keeps calling without a viewer (counts only).
    - `exchange_summary.py` and `owner_items.py` follow the new reserved rule.
  - [x] 4.6 Event page: `events/page.py::_listed_items_by_party` selects the new columns with `viewer_party_id`; `EventParticipantItemResponse` gains both fields
  - [x] 4.7 Search and wants
    - `search._matching_select` passes `viewer`; `ProductMeta` gains both fields; `reserved` = balance only, keeping its sort position.
    - `wants/reads._cards_select` passes `caller.party_id` and replaces its own EXISTS with the column; `WantMatchMeta` gains both fields; the card-level `proposed_by_me` stays.
  - [x] 4.8 "Moje rzeczy": `_my_inventory_item_responses` uses one batched `count_pending_proposals_by_listing_item` for the page's item ids; `MyInventoryItemResponse` gains `pending_proposals: int`
  - [x] 4.9 Ensure list-read tests pass
    - Run only the test files listed in 4.1 (changed tests by `-k`, key-set files whole).
    - Grep `src/backend/tests` for `proposer_party_id` in listing responses and `with_pending_proposer` to catch leftovers.

**Acceptance Criteria:**
- Pending proposals never make an item reserved or hidden in browse, exchange summary, search, wants, organizer counts or term/event/owner lists.
- Every listed response carries `pending_proposals` and, where the viewer is known, `proposed_by_me`; statement counts unchanged (existing `count_queries` tests stay green).

### Task Group 5: `/actions`, swap offer builder and "Moje rezerwacje" read
**Dependencies:** 3, 4
**Files to Modify:** src/backend/app/groups/application/swap_offers.py, src/backend/app/groups/application/item_actions.py, src/backend/app/groups/application/my_reservations.py, src/backend/app/groups/application/term_item_listings.py, src/backend/app/groups/infrastructure/organizations_acl.py, src/backend/app/groups/schemas.py, src/backend/tests/test_item_actions.py, src/backend/tests/test_party_reservation_actions.py, src/backend/tests/test_item_visibility.py, src/backend/tests/test_my_reservations.py, src/backend/tests/test_reserved_listings.py, src/backend/tests/test_term_item_listings.py, src/backend/tests/test_term_item_listings_router.py, src/backend/tests/test_personal_pickup.py, src/backend/tests/test_points_*.py
**Estimated Steps:** 9

- [x] 5.0 Complete `/actions` and the offer builder
  - [x] 5.1 Write focused tests (7) and update exact key sets
    - `test_term_item_listings.py`: the swap-proposals endpoint and the owner's `/actions` have constant `count_queries` for 1 vs 3 proposals from 3 distinct proposer accounts (one owns an Organization), with the new fields.
    - `test_reserved_listings.py`: `test_getItemActions_pendingProposal_unavailableWithReservation` → `…_availableWithCount`.
    - `test_party_reservation_actions.py`: `FLAGS` (l.32) and `_flags` (l.46) shrink to `(can_confirm, can_cancel)`, so all 9 `_flags(...)` assertions change; the pending-proposal test (l.129) → owner `proposals` + proposer `my_proposal.can_withdraw`, `party_reservation` null.
    - `test_item_visibility.py` l.426-427: the proposer's `party_reservation` and `reservation` are null; assert `my_proposal.id == proposal["id"]`.
    - `test_my_reservations.py`: PROPOSED rows carry `proposal_id`; `test_listMyReservations_queryCountDoesNotGrowWithRows` `== one + 2` → `== one`.
    - Exact key-set updates in `test_item_actions.py`, `test_item_visibility.py`, `test_my_reservations.py`, `test_term_item_listings_router.py`, `test_personal_pickup.py`, `test_points_*` (`party_reservation` fields).
  - [x] 5.2 Add the batched organization lookup
    - `groups/infrastructure/organizations_acl.py` gains `get_own_organizations_by_party_ids`, a thin wrapper over `organizations/service.py::get_own_organizations_by_party_ids` (as the events and messaging ACLs do).
  - [x] 5.3 Extract the shared batched lookups from `my_reservations._build_responses`
    - Reservations, chat term refs, group names, events, profile names, item products as one helper; replace its per-party `get_own_organization` loop (~l.143-148) with the batched ACL call feeding `derive_party_slug`.
    - PROPOSED rows set `proposal_id`; `MyReservationResponse` gains `proposal_id: uuid.UUID | None`.
  - [x] 5.4 New `groups/application/swap_offers.py`
    - Builds `SwapProposalOfferResponse` rows for N proposals in a constant number of statements (every lookup one batched `IN`, organization prefixes included).
    - New fields `offered_item_path`, `context_kind` (TERM/EVENT/PERSONAL), `context_name`, `occurs_at` (naive Warsaw).
  - [x] 5.5 Update response schemas in `groups/schemas.py`
    - `ItemActionsResponse` gains `pending_proposals: int`, `proposals: list[SwapProposalOfferResponse]`, `my_proposal: ItemMyProposalResponse | None`; fix the `available` description.
    - New `ItemMyProposalResponse` = offer fields + `can_withdraw: bool` (docstring: constant `true` for now; the route re-checks).
    - `ItemPartyReservationResponse`: remove `proposal_id`, `can_accept`, `can_reject`; `reservation_id` non-nullable.
  - [x] 5.6 Rewrite `item_actions.py`
    - `available` loses `not proposals`; proposals from the unlocked `list_pending_swap_proposals_for_listing_item` (oldest first); `pending_proposals = len(proposals)`; the owner gets `proposals` via `swap_offers`; a viewer among the proposers gets `my_proposal`; `_party_reservation` keeps only the leg branch; `names.reservation` without a proposer.
  - [x] 5.7 Switch `GET /api/term-item-listings/{item_id}/swap-proposals` to `swap_offers` (route and matrix row 57 unchanged; removes its N+1)
  - [x] 5.8 Sweep the remaining `party_reservation` key-set assertions (grep `can_accept`, `can_reject`, `proposal_id` in `src/backend/tests`)
  - [x] 5.9 Ensure `/actions` tests pass
    - Run only the files and tests listed in 5.1.
    - Regression: `test_handover_copy_api.py`.

**Acceptance Criteria:**
- The owner's `/actions` lists every PROPOSED proposal oldest first with working item paths; a proposer sees `my_proposal`; everyone sees `pending_proposals`.
- `count_queries` is constant in N with distinct proposers for `/actions` and the swap-proposals endpoint; "Moje rezerwacje" no longer grows per distinct owner.

### Task Group 6: Frontend API types and hooks
**Dependencies:** None
**Files to Modify:** src/frontend/src/api/itemActions.ts, src/frontend/src/api/termItemListings.ts, src/frontend/src/api/groups.ts, src/frontend/src/api/events.ts, src/frontend/src/api/ownerItems.ts, src/frontend/src/api/search.ts, src/frontend/src/api/wants.ts, src/frontend/src/api/reservations.ts, src/frontend/src/api/inventories.ts, src/frontend/src/api/notifications.ts, src/frontend/src/hooks/useReservationSettlement.ts, src/frontend/src/features/product/useItemTake.ts, src/frontend/src/test/useReservationSettlement.test.tsx, src/frontend/src/test/useItemTake.test.tsx, src/frontend/src/test/MyItemsViewCategory.test.tsx, src/frontend/src/test/myItemsPageMock.ts, src/frontend/src/test/ItemEditView.test.tsx, src/frontend/src/test/ssrSafety.test.tsx, src/frontend/src/test/ParticipantItemsPreview.test.tsx, src/frontend/src/test/OwnerItemsPage.test.tsx, src/frontend/src/test/SearchView.test.tsx, src/frontend/src/test/termViewModel.test.ts, src/frontend/src/test/ItemStatusCard.test.tsx, src/frontend/src/test/SwapAcceptSuccessSheet.test.tsx, src/frontend/src/test/NotificationBell.test.tsx, src/frontend/src/test/WantedListView.test.tsx
**Estimated Steps:** 7

- [x] 6.0 Complete the frontend data layer
  - [x] 6.1 Write focused tests (4)
    - `useReservationSettlement.test.tsx` (~l.116): `withdraw(proposalId)` calls `withdrawSwapProposal` and awaits invalidation of the reservation keys incl. `MY_RESERVATIONS_KEY` and `MY_ITEMS_PAGE_KEY`; `accept` exposes the last `AcceptedSwapProposalResponse`.
    - `useItemTake.test.tsx` (l.135, 170): `fetchMySwapItems` excludes items with `pending_proposals > 0`.
    - `MyItemsViewCategory.test.tsx` (l.527-545): the `NotificationKind` parity list gains `"SWAP_WITHDRAWN"`, `toHaveLength(14)`.
  - [x] 6.2 Mirror §3 in `api/itemActions.ts`: `pending_proposals`, `proposals: SwapProposalOfferResponse[]`, `my_proposal: ItemMyProposalResponse | null`; fix the `available` doc comment (the `ItemPartyReservationResponse` field removal is Group 8)
  - [x] 6.3 `api/termItemListings.ts`: extend `SwapProposalOfferResponse` (`offered_item_path`, `context_kind`, `context_name`, `occurs_at`); add `withdrawSwapProposal(id)` (`POST /swap-proposals/{id}/withdraw`); add WITHDRAWN to the status union (`getSwapProposalsForItem` removal is Group 9)
  - [x] 6.4 Other types
    - `pending_proposals` + `proposed_by_me` in `api/groups.ts` (`PublicItemListingResponse`), `api/events.ts`, `api/ownerItems.ts`, `api/search.ts` meta, `api/wants.ts` match meta.
    - `proposal_id: string | null` in `api/reservations.ts`; `pending_proposals` in `api/inventories.ts` (`MyInventoryItemResponse`); `SWAP_WITHDRAWN` in `api/notifications.ts`.
  - [x] 6.5 Hooks
    - `useReservationSettlement.ts`: add `withdraw`; `accept` stores the last `AcceptedSwapProposalResponse`; add `MY_RESERVATIONS_KEY` and `MY_ITEMS_PAGE_KEY` to `RESERVATION_STATE_KEYS`.
    - `useItemTake.ts::fetchMySwapItems` filters on `pending_proposals`.
  - [x] 6.6 Typed fixtures (no `as` casts) gain the new fields
    - `ItemActionsResponse` fixtures in `ItemEditView.test.tsx` (~l.399) and `ssrSafety.test.tsx` (~l.510): `pending_proposals: 0`, `proposals: []`, `my_proposal: null`.
    - `myItemsPageMock.ts`, `ParticipantItemsPreview.test.tsx`, `OwnerItemsPage.test.tsx`, `SearchView.test.tsx`, `termViewModel.test.ts`, `ItemStatusCard.test.tsx`, `SwapAcceptSuccessSheet.test.tsx`, `NotificationBell.test.tsx`, `WantedListView.test.tsx` (wants meta) as `tsc` requires.
  - [x] 6.7 Ensure data-layer tests pass
    - `npx vitest run` on the three test files from 6.1; `npm run typecheck` shows no new errors outside files owned by Groups 8-9.

**Acceptance Criteria:**
- The 4 tests pass; every type mirrors spec §3; no `useEffect` fetching added.

### Task Group 7: Tile pills and list cards
**Dependencies:** 6
**Files to Modify:** src/frontend/src/components/shared/ItemTileBadges.tsx, src/frontend/src/components/shared/ItemCard.tsx, src/frontend/src/components/shared/ParticipantItemsPreview.tsx, src/frontend/src/features/terms/termViewModel.ts, src/frontend/src/features/events/eventViewModel.ts, src/frontend/src/features/items/blocks/OwnerItemsList.tsx, src/frontend/src/features/organization-public/blocks/RecentItemsBlock.tsx, src/frontend/src/features/profile-public/blocks/ProfileItems.tsx, src/frontend/src/features/search/SearchResultCard.tsx, src/frontend/src/features/wanted/MatchCard.tsx, src/frontend/src/features/wanted/SuggestionCard.tsx, src/frontend/src/features/wanted/SimilarCard.tsx, src/frontend/src/features/wanted/reservedCaption.ts, src/frontend/src/test/ItemTileBadges.test.tsx, src/frontend/src/test/ItemCard.test.tsx, src/frontend/src/test/reservedCaption.test.ts, src/frontend/src/test/ParticipantItemsPreview.test.tsx, src/frontend/src/test/termViewModel.test.ts
**Visual References:**
- mockup: analysis/design-context/mockups/listy-etykieta-n-propozycji-zamiany.html
  element: screen:list-badges
  locator: `#mockup-content`, lines 228-231 (three `.it` rows)
  acceptance: count pill "3 propozycje zamiany" after the mode pill; "Twoja propozycja" pill before the count pill; a real reservation still reads "Zarezerwowana · przez X"; a tile with only proposals is not dimmed
- mockup: analysis/design-context/mockups/listy-etykieta-n-propozycji-zamiany.html
  element: component:proposals-count-pill
  locator: `span.pill.props` on lines 229-230
  acceptance: `bg-teal-soft text-ink`; text `${n} ${pluralPl(n,"propozycja zamiany","propozycje zamiany","propozycji zamiany")}` (1/2/5 forms); hidden when n = 0
- mockup: analysis/design-context/mockups/listy-etykieta-n-propozycji-zamiany.html
  element: component:proposed-by-me-pill
  locator: `span.pill.mine` on line 230
  acceptance: `bg-primary-soft text-primary-fg`, text "Twoja propozycja", rendered before the count pill, `{" "}` separators outside hidden spans
**Estimated Steps:** 6

- [x] 7.0 Complete the tile pills
  - [x] 7.1 Write focused tests (6)
    - `ItemTileBadges.test.tsx`: plural forms for 1/2/5; "Twoja propozycja" rendered before the count pill; no pill at 0.
    - `ItemCard.test.tsx`: not dimmed with proposals only; dimmed when reserved.
    - `reservedCaption.test.ts`: the "Twoja propozycja" branch is gone.
  - [x] 7.2 `ItemTileBadges`: props `pendingProposals = 0`, `proposedByMe = false`, rendered after the reserved pill with `{" "}` separators
  - [x] 7.3 `ItemCard`: same props; dim only when reserved; render the badges row when reserved or when there are pills
  - [x] 7.4 Pass the props through `ParticipantItemsPreview.tsx` (+ `termViewModel.ts`, `eventViewModel.ts`), `OwnerItemsList.tsx`, `RecentItemsBlock.tsx`, `ProfileItems.tsx`, `SearchResultCard.tsx`, `MatchCard`/`SuggestionCard`/`SimilarCard`
  - [x] 7.5 `reservedCaption.ts`: drop the "Twoja propozycja" branch (the pill covers it)
  - [x] 7.6 Ensure pill tests pass
    - `npx vitest run` on `ItemTileBadges.test.tsx`, `ItemCard.test.tsx`, `reservedCaption.test.ts`, `ParticipantItemsPreview.test.tsx`, `termViewModel.test.ts`.

**Acceptance Criteria:**
- The 6 tests pass.
- Implementation matches each `acceptance` criterion declared above.

### Task Group 8: Item page — owner list, proposer card, other-viewer hint
**Dependencies:** 6, 7
**Files to Modify:** src/frontend/src/features/product/itemActionsViewState.ts, src/frontend/src/features/product/blocks/ItemPickupActions.tsx, src/frontend/src/features/product/blocks/ItemHeader.tsx, src/frontend/src/features/product/SwapProposalList.tsx, src/frontend/src/features/product/MyProposalCard.tsx, src/frontend/src/features/product/PartyReservationActions.tsx, src/frontend/src/api/itemActions.ts, src/frontend/src/test/itemActionsViewState.test.ts, src/frontend/src/test/ItemDetailPage.test.tsx, src/frontend/src/test/ItemEditView.test.tsx, src/frontend/src/test/ssrSafety.test.tsx
**Visual References:**
- mockup: analysis/design-context/mockups/strona-rzeczy-w-a-ciciel-lista-propozycji.html
  element: screen:owner-proposal-list
  locator: `.card.owner-list`, lines 230-239 (header pills, three `.row` entries, footnote, chat button)
  acceptance: heading "Propozycje zamiany (N)"; each entry = offered item name as facade `Link` to `offered_item_path`, then "{proposer} · {context}" with context "termin 14 grudnia, {circle}" / "wydarzenie 14 grudnia, {event}" / "odbiór osobisty"; buttons **Przyjmij** (primary) then **Odrzuć** (ghost); footnote "Przyjmij jedną — pozostałe odrzucimy automatycznie i powiadomimy te osoby." only when N > 1; accept opens `SwapAcceptSuccessSheet` (`hadOtherOffers` = N > 1) or shows `PERSONAL_SWAP_ACCEPTED_MESSAGE`; chat button stays
- mockup: analysis/design-context/mockups/odrzucenie-propozycji-potwierdzenie.html
  element: screen:reject-confirm
  locator: `.dialog`, lines 228-230
  acceptance: `ConfirmDeleteDialog` title "Odrzucić propozycję zamiany?"; body "{proposer} proponuje „{offered}”. Osoba proponująca zamianę dostanie powiadomienie, a jej rzecz się odblokuje."; Anuluj / **Odrzuć**, busy "Odrzucanie…", fallback error "Nie udało się odrzucić propozycji"; after success the entry disappears and a `role="status"` line "Odrzucono propozycję od {proposer}." shows
- mockup: analysis/design-context/mockups/strona-rzeczy-osoba-proponuj-ca-wycofaj.html
  element: screen:proposer-withdraw
  locator: header pills line 230, `.card.mine-card` lines 231-235
  acceptance: header pills "Twoja propozycja" then "N propozycji zamiany"; card title "Twoja propozycja"; label "Oferujesz", offered item linked, " · {context}"; hint "Czekasz na odpowiedź {owner}. Możesz napisać na czacie."; button **Wycofaj propozycję**; chat button stays
- mockup: analysis/design-context/mockups/wycofanie-propozycji-potwierdzenie.html
  element: screen:withdraw-confirm
  locator: `.dialog`, lines 228-230
  acceptance: `ConfirmDeleteDialog` title "Wycofać propozycję zamiany?"; body "Twoja rzecz „{offered}” znów będzie dostępna. {owner} dostanie powiadomienie."; Anuluj / **Wycofaj**, busy "Wycofywanie…", fallback "Nie udało się wycofać propozycji"; after success the view resolves to `choose` with a `role="status"` line "Wycofano propozycję zamiany." above it
- mockup: analysis/design-context/mockups/widok-innej-osoby-rzecz-dost-pna-z-propozycjami.html
  element: screen:other-viewer-available
  locator: header pills line 230, actions lines 231-233
  acceptance: count pill "2 propozycje zamiany" in the header; hint "Dostępna · inni też zaproponowali zamianę — właściciel wybierze jedną." only when `pendingProposals > 0`; "Zaproponuj zamianę" stays active
- mockup: analysis/design-context/mockups/listy-etykieta-n-propozycji-zamiany.html
  element: component:proposals-count-pill
  locator: `span.pill.props` (reused in `ItemHeader`)
  acceptance: the header reuses `ItemTileBadges` with `pendingProposals` and `proposedByMe`, no second pill implementation
**Estimated Steps:** 9

- [x] 8.0 Complete the item page
  - [x] 8.1 Write focused tests (8)
    - `itemActionsViewState.test.ts`: `it.each` rows for own+proposals, `proposed`, choose with count, anonymous with count, stale/refresh-error; `reserved` only from a real reservation or `party_reservation`.
    - `ItemDetailPage.test.tsx` (update l.541, 728, 823, 1202, 1248-1260, 1280, 1320, 1344): owner list links and actions; accept → success sheet; reject dialog + success line; proposer withdraw dialog + success line; other-viewer hint.
  - [x] 8.2 `api/itemActions.ts`: remove `proposal_id`, `can_accept`, `can_reject` from `ItemPartyReservationResponse`, `reservation_id: string`; update the `party_reservation` fixtures in `ItemEditView.test.tsx` and `ssrSafety.test.tsx`
  - [x] 8.3 `itemActionsViewState.ts`
    - `own` gains `proposals`; new kind `proposed` `{owner, myProposal, pendingProposals, location}` resolved after the reserved check and before `unavailable`; `choose` and `anonymous` gain `pendingProposals`.
  - [x] 8.4 New `features/product/SwapProposalList.tsx` (component-only module)
    - Entries, Przyjmij/Odrzuć, footnote, reject `ConfirmDeleteDialog`, `SwapAcceptSuccessSheet` / personal message, reject success line; uses `useReservationSettlement` callbacks passed as props from the page, not a second subscription.
  - [x] 8.5 New `features/product/MyProposalCard.tsx`
    - Card with "Oferujesz", linked offered item, context, `waitingHint` copy and `HINT`/`PRIMARY_ACTION`/`GHOST_ACTION` styles from `PartyReservationActions`; withdraw `ConfirmDeleteDialog`; success line.
  - [x] 8.6 `ItemPickupActions.tsx`
    - Own branch renders `SwapProposalList` when `proposals.length > 0` (and `PartyReservationActions` when there is a leg); `proposed` branch renders `MyProposalCard`; `TITLES` gains `proposed: "Twoja propozycja"` and the own-with-proposals heading "Propozycje zamiany (N)"; `ChooseActions` shows the other-viewer hint.
  - [x] 8.7 `PartyReservationActions.tsx`: remove the accept/reject buttons, the reject dialog and the proposal branch of `waitingHint`
  - [x] 8.8 `ItemHeader.tsx`: pass `pendingProposals` and `proposedByMe` to `ItemTileBadges`
  - [x] 8.9 Ensure item-page tests pass
    - `npx vitest run` on `itemActionsViewState.test.ts`, `ItemDetailPage.test.tsx`, `ItemEditView.test.tsx`, `ssrSafety.test.tsx`.

**Acceptance Criteria:**
- The 8 tests pass; the page only `switch`es over `view.kind`.
- Implementation matches each `acceptance` criterion declared above.

### Task Group 9: "Moje rzeczy" tile, "Moje rezerwacje" withdraw, pending-actions link
**Dependencies:** 6
**Files to Modify:** src/frontend/src/features/items/MyItemsView.tsx, src/frontend/src/features/items/ReservedItemsView.tsx, src/frontend/src/components/layout/pending/pendingActions.ts, src/frontend/src/components/layout/pending/PendingActionsHost.tsx, src/frontend/src/api/termItemListings.ts, src/frontend/src/test/MyItemsView.test.tsx, src/frontend/src/test/AppPage.test.tsx, src/frontend/src/test/ReservedItemsView.test.tsx, src/frontend/src/test/PendingActionsHost.test.tsx, src/frontend/src/test/pendingActions.test.ts
**Visual References:**
- mockup: analysis/design-context/mockups/moje-rzeczy-kafel-masz-n-propozycji.html
  element: screen:my-items-tile
  locator: `.grid`, lines 228-232 (`.over` pill on tiles 1 and 3)
  acceptance: pill "Masz 1 propozycję / 3 propozycje / 5 propozycji" (`pluralPl`) on the tile photo only when `pending_proposals > 0`; the tile's stretched link goes to the item page and its `aria-label` becomes `Zobacz rzecz ${product_name}, masz ${n} ${pluralPl(n,"propozycję zamiany","propozycje zamiany","propozycji zamiany")}`; no "Wybierz" list on the tile
- mockup: analysis/design-context/mockups/wycofanie-propozycji-potwierdzenie.html
  element: screen:withdraw-confirm
  locator: `.dialog`, lines 228-230 (same dialog, opened from "Moje rezerwacje")
  acceptance: **Wycofaj** button outside the card `Link` on rows with `proposal_id`; same dialog copy and busy/fallback text as on the item page; after success the list refetches through hook invalidation and a `role="status"` line "Wycofano propozycję zamiany za „{listing product name}”." sits above the list
**Estimated Steps:** 7

- [x] 9.0 Complete the list and prompt changes
  - [x] 9.1 Write focused tests (6)
    - `ReservedItemsView.test.tsx`: Wycofaj opens the confirm dialog, calls withdraw, shows the success line.
    - `AppPage.test.tsx`: tile pill and extended `aria-label` (1/3/5 forms); remove the "Wybierz"/accept tests (about l.2622-2720, incl. l.2687) and `getSwapProposalsForItem: vi.fn()` (l.211). Keep the file's existing uncommitted, unrelated edits.
    - `MyItemsView.test.tsx`: drop `getSwapProposalsForItem` from the `vi.mock` factory (l.42) and every `vi.mocked(...)` use (l.121, 279, 294); remove the accept/success-sheet tests from ~l.248.
    - `PendingActionsHost.test.tsx` (l.144-165): button "Zobacz propozycje" navigates to the item's `link_path`; rewrite the "Moje rzeczy" comment.
  - [x] 9.2 `MyItemsView.tsx`
    - Remove `swapProposals` and its `useEffect`, `handleAcceptSwapProposal`, `acceptedSwap`/`personalSwapAccepted` with their sheet and status, and the `decisionFor` proposals branch.
    - Add the "Masz N propozycji" pill and the extended tile-link `aria-label` (~l.499).
  - [x] 9.3 Remove `getSwapProposalsForItem` from `api/termItemListings.ts` (no caller left)
  - [x] 9.4 `ReservedItemsView.tsx`: Wycofaj button outside the card `Link` for rows with `proposal_id`, `ConfirmDeleteDialog`, success line above the list
  - [x] 9.5 `pendingActions.ts`: rename `openSwapProposalsOnMyItems` → `openSwapProposals`, navigating to `action.linkPath ?? "/items"`; rewrite the `PendingSwapAction` doc comment (l.16-20)
  - [x] 9.6 `PendingActionsHost.tsx`: button "Zobacz propozycje"; `NotificationActionSheet` prop `onOpenMyItems` → `onOpenProposals` (l.143, 170, 178, 208)
  - [x] 9.7 Ensure these tests pass
    - `npx vitest run` on `ReservedItemsView.test.tsx`, `AppPage.test.tsx`, `MyItemsView.test.tsx`, `PendingActionsHost.test.tsx`, `pendingActions.test.ts`.

**Acceptance Criteria:**
- The 6 tests pass; no per-item proposal fetch remains in "Moje rzeczy".
- Implementation matches each `acceptance` criterion declared above.

### Task Group 10: Test Review & Gap Analysis
**Dependencies:** 1, 2, 3, 4, 5, 6, 7, 8, 9
**Files to Modify:** src/backend/tests/test_swap_proposal_*.py, src/backend/tests/test_term_item_listings.py, src/frontend/src/test/*.test.ts, src/frontend/src/test/*.test.tsx

- [x] 10.0 Review and fill critical gaps
  - [x] 10.1 Review the tests from Groups 1-9 against spec FR1-FR12 and the Success Criteria
  - [x] 10.2 Analyze gaps for this feature only (e.g. SWAP_WITHDRAWN rendering in the bell, reject after accept from a stale list, `proposed_by_me` false for anonymous on every list)
  - [x] 10.3 Write up to 10 additional strategic tests
  - [x] 10.4 Run the feature tests on both stacks
    - Backend: every test file named in Groups 1-5 plus the regression files `test_event_reservation_delete.py`, `test_swap_proposals_listing_index_migration.py`, `test_wants_migration.py`, `test_handover_copy_api.py`, `test_wants_visibility_parity.py`, and the matcher suite.
    - Frontend: every test file named in Groups 6-9.
  - [x] 10.5 Run the full suites and static checks against the baselines
    - `uv run --no-sync python -m pytest`, `… -m mypy app`, `… -m ruff check` from `src/backend`; `npx vitest run`, `npm run typecheck`, `npx eslint .` from `src/frontend`.
    - Baselines: mypy 15, ruff 34, eslint 39, 49 vitest failures in 11 files, 2 stale backend tests. No growth; `tsc` clean.

**Acceptance Criteria:**
- All feature tests pass; no more than 10 additional tests added.
- Full suites and static checks show no regressions beyond the baselines.

## Execution Order

1. Group 1: Schema, enums and migration 0121 (8 steps)
2. Group 2: Proposal write paths, lock order and auto-reject (9 steps, depends on 1)
3. Group 3: Withdraw route and SWAP_WITHDRAWN notification (6 steps, depends on 2)
4. Group 4: List read models (9 steps, depends on 2)
5. Group 5: `/actions`, swap offer builder and "Moje rezerwacje" read (9 steps, depends on 3, 4)
6. Group 6: Frontend API types and hooks (7 steps, no dependencies)
7. Group 7: Tile pills and list cards (6 steps, depends on 6)
8. Group 8: Item page (9 steps, depends on 6, 7)
9. Group 9: "Moje rzeczy", "Moje rezerwacje", pending-actions link (7 steps, depends on 6)
10. Group 10: Test Review & Gap Analysis (5 steps, depends on all)

## Standards Compliance

Follow standards from `.maister/docs/standards/`:
- global/ — error-handling (`mapped_transaction_conflicts`, Polish 409s), minimal-implementation (delete `getSwapProposalsForItem`, the "Wybierz" UI and dead fields), commenting, coding-style.
- backend/ — queries.md (lock order per path family, `FOR UPDATE ORDER BY id`, correlated count/EXISTS columns, batched `IN` lookups), models.md (string-backed enums, named partial unique index), migrations.md (`lock_timeout`, reversible downgrade with value mapping, downgrade-then-upgrade test, `uq_` naming), security.md (matrix row 88, 404 before 403), api.md.
- frontend/ — components.md (view state in `resolveItemActionsView`, component-only modules, routing facade `Link`), accessibility.md (`ConfirmDeleteDialog`, buttons outside links, `sr-only` spacing), data-fetching.md (no `useEffect` fetching, awaited prefix invalidation, callbacks passed as props).
- testing/ — backend-testing.md (exact key sets, flat files, monkeypatched lock races, `count_queries`, migration tests restoring head), frontend-testing.md (explicit vitest imports, typed fixtures without casts, `it.each` view-state tables).

## Notes

- Test-Driven: each group starts with its focused tests.
- Run incrementally: only the group's tests after each group; the full suites run once in Group 10.
- Mark progress: check off steps as completed.
- Reuse first: `ConfirmDeleteDialog`, `SwapAcceptSuccessSheet`, `pluralPl`, `reject_swap_proposal` as the withdraw template, the batched organization lookup.
- No commit steps: the user revoked checkpoint commits; work stays uncommitted.
- Secrets: configuration checks are presence-only; never print env values.
- Dev matcher reset (spec §7) and the dev duplicate check (spec §6) are operator notes in the runbook, not code tasks.
