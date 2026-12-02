# Specification: Multiple swap proposals per listed item

## TL;DR
Several accounts can each hold one pending SWAP proposal for the same listed item, and the owner picks one on the item page (replaces R9). A pending proposal no longer means "reserved": everyone sees the item as available with "N propozycji zamiany".
Proposers can withdraw (WITHDRAWN, bell + mail SWAP_WITHDRAWN). Unlisting or leaving SWAP auto-rejects every pending proposal (fixes the orphan bug, `test_swap_proposal_unlist.py`).
Proposal writes follow a lock order per path family, and every race ends in a 409. The offer builder batches all lookups, so `/actions` stays constant in N.
Migration 0121 recreates `matchable_listings` and adds a unique partial index; its downgrade maps WITHDRAWN → REJECTED and deletes SWAP_WITHDRAWN bells and unsent mail.

## Key Decisions
- **Lock order, stated per path family** (a path skips steps it does not need and never reverses two within its family):
  - *Proposal paths* (propose, accept, reject, withdraw): event `FOR SHARE` → `item_listing_preferences` `FOR UPDATE` (several in `item_id` order) → the listing's `swap_proposals` `FOR UPDATE ORDER BY id` → the legs' reservation and balance rows. They take no point account and no `inventory_items` lock.
  - *Listing-mode path* (`set_item_listing_preference`): owner PARTY account (only when the item becomes POINTS) → item `FOR UPDATE` → preference → **new:** the listing's proposals `ORDER BY id` → the proposer legs' reservation and balance rows.
  - *Settling paths* (confirm, cancel, `delete_event`'s release): reservation rows → point accounts → items → preferences, as today (`term_item_listings.py:1392-1396`, `reservation_transitions.py:73-80`). `delete_event` takes event `FOR UPDATE` → proposals `ORDER BY id` → reservations → buyers' accounts.
  - No proposal path waits on a preference while holding a proposal lock. Proposal and settling paths touch disjoint reservation rows (unpaired vs paired legs).
  - **Accepted risk, one known cycle:** a SWAP → POINTS save on item X (holds owner O's PARTY account, then waits on X's proposals) vs `delete_event(E)` (holds X's proposal in E's context, then waits on O's account because O is a POINTS buyer in E). Postgres raises 40P01, and both paths run inside `mapped_transaction_conflicts`, so one side gets a 409 and can retry. It needs one account to be a POINTS buyer in the very event being deleted while switching an item with a proposal in that event to POINTS, so it is rare; no code change and no dedicated test.
- **One PROPOSED per (listing item, proposer):** enforced by an app check under the preference lock, with the unique partial index `uq_swap_proposals_listing_item_id_proposer_party_id_proposed` (0121) as a backstop.
- **Owner list in `/actions`:** `ItemActionsResponse` gains `pending_proposals`, `proposals` (owner only) and `my_proposal` (proposer only, with `can_withdraw`). `party_reservation` keeps only real reservation legs and loses `proposal_id`/`can_accept`/`can_reject`.
- **The existing `GET /api/term-item-listings/{item_id}/swap-proposals` stays** (matrix row 57) and shares the new batched read, which removes its N+1. The frontend no longer calls it: the item page reads `/actions`, and the per-item fetch in "Moje rzeczy" is removed. Why it stays: row 57 grants it `("READ", "mcp:read")`, so it is the owner's proposal list for MCP/OAuth clients, which do not read the browser-shaped `/actions`; removing a published API is not part of this task. Only the unused frontend client function is deleted.
- **Offer builder is constant in N:** `swap_offers.py` resolves the offered items' owner prefixes with one batched organization lookup. `groups/infrastructure/organizations_acl.py` gains `get_own_organizations_by_party_ids`, a thin wrapper over the existing `app/organizations/service.py::get_own_organizations_by_party_ids` (one `IN` statement, already used by the events and messaging ACLs). `my_reservations._build_responses` switches to it too, which removes its per-party loop.
- **Accept/reject after the listing is gone answer 409, not 403:** when the preference is missing, the owner check falls back to the listing item's owning inventory (as withdraw does). The owner gets 409 "Ta rzecz nie jest już wystawiona do zamiany"; anyone else still gets 403.
- **0121 downgrade maps new values back:** WITHDRAWN rows become REJECTED, and SWAP_WITHDRAWN bells and their unsent mail are deleted, because old code cannot load those enum values (precedent: `0099_wants.py` downgrade).
- **List reads:** `repository.with_pending_proposer` is replaced by `with_pending_proposals(listed, viewer_party_id)`, which adds the correlated columns `pending_proposals` (count) and `proposed_by_me` (EXISTS). The number of statements stays the same.
- **Confirm leaves no pending proposals behind, so `confirm_transaction` is unchanged.** This holds by invariant: accept auto-rejects the rest under the preference lock, an IN_TRANSIT listing refuses new proposals, an offered item cannot carry proposals (FR1 409), and non-SWAP listings have none because of auto-reject. A regression test pins this.
- **Take path:** `_lock_takeable_preference` drops its proposal check (GIFT/POINTS listings cannot carry PROPOSED rows). Propose gets its own guard.
- **Matcher:** 0121 drops the PROPOSED filter and the `swap_proposals` term in `changed_at`. Nothing is backfilled; in dev, re-flag the wants instead (see Technical Approach §7).

## Open Questions / Risks
- Response shapes change on public endpoints (`/actions`, search, wants, owner, event and term reads). Deploy the backend before web. Old web clients see `reservation: null` on items with pending proposals.
- Expiry of PROPOSED proposals stays out of scope. Offered items stay IN_TRANSIT until accept, reject, withdraw or auto-reject.
- When a proposal leaves PROPOSED (accept, reject, withdraw, auto-reject on accept or unlist), the owner's `SWAP_PROPOSED` bell for it is marked read in the same transaction (`notifications.mark_swap_prompts_read`, added after verification G1). `delete_event` does not mark them; the pending-actions prompt groups unread SWAP_PROPOSED bells by item, so at most one prompt per item remains.
- The owner gets no warning in "Moje rzeczy" before a mode change auto-rejects proposals (no mockup asked for one). Possible follow-up.
- The 0099 index `ix_swap_proposals_listing_item_id (listing_item_id, updated_at)` is no longer read by the view. It stays, because removing it is not part of this task.
- Accepted deadlock: SWAP → POINTS save vs `delete_event` of an event where the owner is a POINTS buyer (see Key Decisions). Ends in a 409, never a 500.
- Existing, accepted: a proposer may unlist the *offered* item, or switch it to GIFT/POINTS, while it waits in a pending proposal. Nothing breaks: the offered item stays IN_TRANSIT, so nobody else can take it, and confirm deletes whatever preference is left (`term_item_listings.py:1406-1408`). Refusing the change would add a new block on the proposer's own item for no consistency gain, so it is left as is (Out of Scope).
- Dev data: legacy PROPOSED rows from before R9 can break the 0121 unique index, and orphaned PROPOSED rows on GIFT/POINTS listings show a `pending_proposals` count. This is a dev app whose data may be wiped, so the only step is a one-line duplicate check before upgrading (§6), with a dev DB wipe if it returns rows. No runbook and no repair script.
- Polish grammar: the withdraw dialog body uses "Twoja rzecz „X” znów będzie dostępna" instead of the mockup's "„X” znów będzie dostępny", because product names have no known gender.

## Goal
Let several people offer a swap for one listed item at the same time, and let the owner see every offer on the item page and choose one. Proposal state must stay consistent: no orphaned proposals, no deadlocks returned as 500, one winner per race.

## User Stories
- As a **swapper**, I want to propose a swap for an item even when others already have, so that I still have a chance to get it.
- As an **item owner**, I want to see every offer on my item's page, open each offered item to look at its photos and description, and accept one or reject any, so that I choose the best swap.
- As a **proposer**, I want to withdraw my pending offer from the item page or "Moje rezerwacje", so that my offered item becomes available again.
- As an **owner**, I want my pending offers rejected automatically, and the proposers told, when I unlist the item or change its mode, so that nobody waits forever.
- As **any viewer**, I want to see "N propozycji zamiany" (and "Twoja propozycja" for my own) on tiles and the item page, so that I know the item is still open.

## Core Requirements
1. **Propose (FR1).**
   - Allowed while other proposals are pending.
   - Refused with a 409 when:
     - the item is not SWAP-listed ("Ten sposób wzięcia rzeczy nie został zaoferowany");
     - its balance is not AVAILABLE ("Ta rzecz jest już zajęta");
     - the caller already has a PROPOSED proposal on it ("Masz już propozycję zamiany za tę rzecz — wycofaj ją, aby zaproponować inną.");
     - the offered item itself has PROPOSED proposals against it ("Rzecz, którą oferujesz, ma propozycje zamiany — najpierw je rozstrzygnij.").
   - Existing checks stay as they are: own item, offered item own, PERSONAL, AVAILABLE and SWAP-listed, eligibility, context open.
2. **Take (FR2).** GIFT/POINTS behaviour is unchanged. A SWAP take is still refused with the existing message.
3. **Accept (FR3).**
   - The owner accepts one proposal.
   - Under the lock, every other PROPOSED proposal of the item is rejected: release the proposer leg, set REJECTED, send SWAP_REJECTED with "— rzecz trafiła do kogoś innego".
   - Concurrent accept/accept, accept/reject, accept/withdraw and accept/unlist: exactly one wins, the others get a 409.
   - Once the item is unlisted (preference gone), the owner gets 409 "Ta rzecz nie jest już wystawiona do zamiany", not 403.
4. **Reject (FR4).** Behaviour is unchanged, now under the shared lock and the conflict mapping, with the same 409 for the owner once the item is unlisted.
5. **Withdraw (FR5).**
   - New route `POST /api/swap-proposals/{id}/withdraw`, matrix row 88.
   - Only the proposer may withdraw (403 otherwise; 404 for an unknown id).
   - Only a PROPOSED proposal can be withdrawn (409 "Ta propozycja została już rozstrzygnięta").
   - Effect: status becomes WITHDRAWN, the offered item is released, and the owner gets SWAP_WITHDRAWN (bell + e-mail).
6. **Auto-reject on unlist or mode change (FR6).**
   - Applies when `set_item_listing_preference` clears the mode, or changes it from SWAP to GIFT or POINTS.
   - Every PROPOSED proposal of the item is rejected in the same transaction: release, REJECTED, SWAP_REJECTED with "— właściciel nie wymienia już tej rzeczy".
   - A SWAP → SWAP save (visibility change only) leaves the proposals alone.
   - Effect on the TDD test: `tests/test_swap_proposal_unlist.py` passes.
7. **Read model (FR7).**
   - Pending proposals never make an item reserved or hidden anywhere: browse, exchange summary, search, wants, organizer counts, `/actions.available` and `matchable_listings`.
   - `reservation`/`reserved` reflect the balance only.
   - Every item response listed in §3 gains `pending_proposals` and, where the viewer is known, `proposed_by_me`.
8. **`/actions` (FR8).**
   - The owner gets every PROPOSED proposal, oldest first: id, proposer name, the offered item's id, name and path, and the context.
   - A proposer gets their own proposal with `can_withdraw`.
   - Everyone gets `pending_proposals`.
9. **UI (FR9).** The item page has three variants: owner list, proposer card, and a hint for other viewers. Tiles get pills. The "Moje rzeczy" tile gets "Masz N propozycji" and its "Wybierz" list is removed. "Moje rezerwacje" gets Wycofaj. PendingActionsHost links to the item page.
10. **Notifications (FR10).** New kind `SWAP_WITHDRAWN`, sent to the owner and mailed in RESERVATIONS. The frontend `NotificationKind` union gets the same value.
11. **Schema (0121).** The unique partial index and the recreated view, both with a downgrade and a migration test.
12. **Swap-proposals endpoint.** It keeps its route and response shape plus the new fields (see §3), built by the batched read with no N+1.

## Visual Design
The mockups in `analysis/design-context/` are binding inputs. The implementation planner will attach `Visual References` to UI task groups. Fidelity: HTML mockups on the app's Tailwind tokens (`src/frontend/src/app/globals.css`).

| Screen ID | Mockup | Components to change | Key UI elements |
|---|---|---|---|
| `screen:owner-proposal-list` | `mockups/strona-rzeczy-w-a-ciciel-lista-propozycji.html` | new `features/product/SwapProposalList.tsx`; `blocks/ItemPickupActions.tsx` (own branch); `itemActionsViewState.ts` | Heading "Propozycje zamiany (N)". Each entry: the offered item's name as a `Link` to `offered_item_path`, then "{proposer} · {context}", where context is "termin 14 grudnia, {circle}", "wydarzenie 14 grudnia, {event}" or "odbiór osobisty". Buttons **Przyjmij** (primary) and **Odrzuć** (ghost). For N>1, the footnote "Przyjmij jedną — pozostałe odrzucimy automatycznie i powiadomimy te osoby." Accepting opens `SwapAcceptSuccessSheet`, or shows `PERSONAL_SWAP_ACCEPTED_MESSAGE` for a personal swap |
| `screen:reject-confirm` | `mockups/odrzucenie-propozycji-potwierdzenie.html` | `SwapProposalList.tsx` via `ConfirmDeleteDialog` | Title "Odrzucić propozycję zamiany?"; body "{proposer} proponuje „{offered}”. Osoba proponująca zamianę dostanie powiadomienie, a jej rzecz się odblokuje."; buttons Anuluj / **Odrzuć** (busy "Odrzucanie…", fallback "Nie udało się odrzucić propozycji") |
| `screen:proposer-withdraw` | `mockups/strona-rzeczy-osoba-proponuj-ca-wycofaj.html` | new `features/product/MyProposalCard.tsx`; `ItemPickupActions.tsx` (new `proposed` branch); `ItemHeader.tsx` | Header pills "Twoja propozycja" and "N propozycji zamiany". Card "Twoja propozycja": label "Oferujesz", the offered item linked, " · {context}". Hint "Czekasz na odpowiedź {owner}. Możesz napisać na czacie." Button **Wycofaj propozycję**. The chat button stays |
| `screen:withdraw-confirm` | `mockups/wycofanie-propozycji-potwierdzenie.html` | `MyProposalCard.tsx`, `ReservedItemsView.tsx` via `ConfirmDeleteDialog` | Title "Wycofać propozycję zamiany?"; body "Twoja rzecz „{offered}” znów będzie dostępna. {owner} dostanie powiadomienie."; buttons Anuluj / **Wycofaj** (busy "Wycofywanie…", fallback "Nie udało się wycofać propozycji") |
| `screen:other-viewer-available` | `mockups/widok-innej-osoby-rzecz-dost-pna-z-propozycjami.html` | `ItemPickupActions.tsx` `ChooseActions`; `ItemHeader.tsx` | Count pill in the header. Hint "Dostępna · inni też zaproponowali zamianę — właściciel wybierze jedną." when `pendingProposals > 0`. The propose action stays active |
| `screen:my-items-tile` | `mockups/moje-rzeczy-kafel-masz-n-propozycji.html` | `features/items/MyItemsView.tsx` | Pill "Masz 1 propozycję / 3 propozycje / 5 propozycji" (`pluralPl`) on the tile photo. The tile's stretched link goes to the item page and its `aria-label` gains ", masz N propozycję/propozycje/propozycji zamiany" (exact forms in §8). The `decisionFor` proposals branch and the "Wybierz" list are removed |
| `screen:list-badges` | `mockups/listy-etykieta-n-propozycji-zamiany.html` | `components/shared/ItemTileBadges.tsx`, `ItemCard.tsx`, `ParticipantItemsPreview.tsx`, `features/search/SearchResultCard.tsx`, `features/wanted/*Card.tsx` + `reservedCaption.ts` | Count pill "N propozycji zamiany" and pill "Twoja propozycja". A real reservation still shows "Zarezerwowana · przez X". A tile with proposals is **not** dimmed |
| `component:proposals-count-pill` | same | `ItemTileBadges` | `bg-teal-soft text-ink`, text `${n} ${pluralPl(n,"propozycja zamiany","propozycje zamiany","propozycji zamiany")}` |
| `component:proposed-by-me-pill` | same | `ItemTileBadges` | `bg-primary-soft text-primary-fg`, "Twoja propozycja", rendered before the count pill |

## Reusable Components

### Existing Code to Leverage
**Backend** (paths under `src/backend/app/`):
- `groups/application/term_item_listings.py`:
  - `accept_swap_proposal`'s other-proposal loop (lines 1214-1238) becomes the shared helper `_reject_pending_proposals(db, proposals, product_name, reason)`, used by accept and by `set_item_listing_preference`;
  - `reject_swap_proposal` is the template for withdraw: release the proposer leg on the proposer's behalf with `inventory_bridge.cancel_reservation(..., commit=False)`;
  - `_require_own_available_personal_item` and `_lock_pending_proposal` are reused.
- `groups/infrastructure/repository.py`:
  - `lock_item_listing_preference` is reused;
  - `list_pending_swap_proposals_for_listing_item` becomes the base of the new lock and offer reads;
  - `list_listing_item_ids_with_pending_proposal` becomes `count_pending_proposals_by_listing_item(db, ids) -> dict[UUID, int]` (one GROUP BY).
- `db.py::mapped_transaction_conflicts` wraps propose, accept, reject and withdraw; `set_item_listing_preference` and take already use it.
- `groups/application/event_reservations.py` keeps its proposals `ORDER BY id FOR UPDATE` pattern, and its `_LIVE_PROPOSAL_STATUSES` stays PROPOSED/ACCEPTED without WITHDRAWN.
- `groups/application/my_reservations.py::_build_responses`: its batched lookups (`list_reservations_by_ids`, `list_chat_term_refs`, `list_group_names`, `events_acl.get_events_by_ids`, `list_profile_names_by_party_ids`, `list_item_products`) are extracted into one shared helper for the swap-offer builder. Its per-distinct-party organization prefix loop (`for party_id in …: get_own_organization`, around lines 143-148) is replaced by one call to the batched `organizations_acl.get_own_organizations_by_party_ids` (see Key Decisions), feeding `derive_party_slug`.
- `organizations/service.py::get_own_organizations_by_party_ids` (line 113): the existing one-statement batched lookup, already re-exported by `events/infrastructure/organizations_acl.py` and `messaging/infrastructure/organizations_acl.py`; the groups ACL re-exports it the same way.
- `wants/application/reads.py` (lines 231-239): its `proposed_by_me` EXISTS is the pattern for `with_pending_proposals`.
- `groups/application/reservation_context.py`: `load_requested_context` (event `FOR SHARE`) and `load_for_reservation(for_write=True)`.
- `email/rules.py::KIND_RULES` and the generic `notification.*.j2` templates: adding a mailed kind needs one entry.
- `core/authorization_matrix.py` rows 62/63 serve as the template for row 88.
- `alembic/versions/0101_want_similar.py`: its `MATCHABLE_LISTINGS` text is the base of 0121's view and is copied verbatim into the downgrade.

**Frontend** (paths under `src/frontend/src/`):
- `components/shared/ConfirmDeleteDialog.tsx` for reject and withdraw.
- `features/items/SwapAcceptSuccessSheet.tsx` (`AcceptedSwap`) after accept on the item page. `api/termItemListings.ts` provides `isPersonalSwapAccept` and `PERSONAL_SWAP_ACCEPTED_MESSAGE`.
- `hooks/useReservationSettlement.ts`: add `withdraw`. `accept` also exposes the `AcceptedSwapProposalResponse`.
- `components/shared/ItemTileBadges.tsx` and `ItemCard.tsx` get the new pills.
- `utils/plural.ts::pluralPl`.
- `features/product/itemActionsViewState.ts` keeps its `resolveItemActionsView` table-tested pattern.
- `features/product/PartyReservationActions.tsx` keeps its `HINT`, `PRIMARY_ACTION` and `GHOST_ACTION` styles, and `waitingHint` copy reused by `MyProposalCard`.
- `features/product/useItemTake.ts::fetchMySwapItems` filters on the new `pending_proposals`.

### New Components Required
- **Backend `groups/application/swap_offers.py`** builds `SwapProposalOfferResponse` rows for N proposals in a constant number of statements, whatever the number of distinct proposers (every lookup, the organization prefixes included, is one batched `IN` statement). It is shared by `/actions` (owner list and `my_proposal`) and the GET swap-proposals endpoint. Why new: the endpoint today loops 3 queries per proposal, and `/actions` needs the same rows. One builder avoids two copies.
- **`withdraw_swap_proposal` service plus route.** Why new: no proposer-side release exists, and `cancel_transaction` deliberately refuses an unpaired SWAP leg.
- **Repository `lock_pending_swap_proposals_for_listing_item(db, item_id)`** (`FOR UPDATE ORDER BY id`, `populate_existing`) and **`lock_item_listing_preferences(db, item_ids)`** (several rows, `ORDER BY item_id`, `FOR UPDATE`). Why new: these lock steps 4-5 had no batched form.
- **Migration `0121_multiple_swap_proposals.py`.**
- **Frontend `SwapProposalList.tsx` and `MyProposalCard.tsx`** (`features/product/`). Why new: the mockups need a list with per-entry links and actions, and a proposer card. `PartyReservationActions` stays for real reservations only.
- **`withdrawSwapProposal()`** in `api/termItemListings.ts`.

## Technical Approach

### 1. Lock order and write paths (`term_item_listings.py`)
Every path below runs inside `async with mapped_transaction_conflicts(db)`, re-checks state after locking and commits once.
- **propose** (`propose_item_swap` → `_propose`):
  1. Event `FOR SHARE` (already taken by `load_requested_context`).
  2. Unlocked pre-checks as today.
  3. `lock_item_listing_preferences(db, [listing_item_id, offered_item_id])` locks both preferences in `item_id` order. It replaces `_lock_takeable_preference`.
  4. Under the lock:
     - the listing preference exists and its mode is SWAP;
     - the listing balance is AVAILABLE;
     - the caller has no PROPOSED proposal on the listing (one EXISTS);
     - the offered item passes `_require_own_available_personal_item` and its preference mode is SWAP;
     - the offered item has no PROPOSED proposals (`count_pending_proposals_by_listing_item`).
  5. Create and confirm the proposer leg, insert the proposal, send SWAP_PROPOSED (unchanged).
- **take** (`_take`): `_lock_takeable_preference` keeps the preference lock and the AVAILABLE check, and drops the proposal check and its message. Nothing else changes.
- **accept** (`accept_swap_proposal`):
  1. Unlocked read of the proposal (404) and the preference. If the preference exists, 403 unless the caller owns it. If it is missing, authorize against the listing item's owning inventory (`inventory_bridge.get_item` + `resolve_owning_inventory`, as withdraw does): 403 unless the caller owns the item, else 409 "Ta rzecz nie jest już wystawiona do zamiany".
  2. Event `FOR SHARE` via `load_for_reservation(for_write=True)`.
  3. `lock_item_listing_preference`. If the row is gone or its mode is not SWAP: 409 "Ta rzecz nie jest już wystawiona do zamiany".
  4. `lock_pending_swap_proposals_for_listing_item`. If the target is not among the locked rows: 409 "Ta propozycja została już rozstrzygnięta".
  5. Listing balance AVAILABLE, else "Ta rzecz jest już zajęta".
  6. `context.require_open()`, then create the owner leg and pair the legs (unchanged).
  7. `_reject_pending_proposals` over the other locked rows, with reason "rzecz trafiła do kogoś innego".

  The stale comment at lines 1217-1221 is rewritten.
- **reject**: unlocked read (404; 403/409 with the same missing-preference fallback as accept step 1) → `lock_item_listing_preference` (gone: 409 "Ta rzecz nie jest już wystawiona do zamiany") → `_lock_pending_proposal` → release and notify (unchanged copy).
- **withdraw** (new `withdraw_swap_proposal(db, principal, proposal_id) -> SwapProposal`):
  1. 404 for an unknown id. 403 unless `proposal.proposer_party_id == caller.party_id`.
  2. `lock_item_listing_preference` (it may be absent for legacy rows; carry on).
  3. `_lock_pending_proposal` (409 when it is no longer PROPOSED).
  4. `cancel_reservation(proposer_reservation_id, acting_user_id=caller.account_user_id, commit=False)`.
  5. Set status WITHDRAWN.
  6. Notify the owner of the listing (party from the preference, or else from the item's owning inventory): SWAP_WITHDRAWN, message "Propozycja zamiany od „{proposer}” za „{product}” została wycofana", `link_path = item_path(listing_item_id)`.
- **set_item_listing_preference**: after `lock_item_listing_preference`, when `existing` is SWAP and `mode` is `None` or not SWAP, call `lock_pending_swap_proposals_for_listing_item` and `_reject_pending_proposals` with reason "właściciel nie wymienia już tej rzeczy". This runs before the delete or the mode rewrite, in the same commit. Its order becomes owner account (POINTS only) → item → preference → proposals → proposer legs (the listing-mode family in Key Decisions).
- **`_reject_pending_proposals(db, proposals, product_name, reason)`**: for each proposal, in id order:
  1. `cancel_reservation` on the proposer's behalf;
  2. set REJECTED;
  3. send SWAP_REJECTED "Twoja propozycja zamiany za „{product}” została odrzucona — {reason}", `link_path = item_path(listing)`.

  The messages go through `clock.fit_notification_message`.
- **`delete_event`**: unchanged. It takes event `FOR UPDATE` → proposals `ORDER BY id` → reservations → buyers' PARTY+HELD accounts. Against the proposal paths it is compatible: they take the event first, `delete_event` never takes a preference, and proposal locks are always in ascending id order. Against a SWAP → POINTS `set_item_listing_preference` it has the one accepted cycle from Key Decisions, mapped to 409.
- **confirm_transaction**: no code change (see Key Decisions). Its docstring notes the invariant.

### 2. Models and enums
- `SwapProposalStatus.WITHDRAWN = "WITHDRAWN"` (VARCHAR(20), no CHECK, so no DDL).
- `NotificationKind.SWAP_WITHDRAWN` (VARCHAR(30)); update the kind docstring.
- `SwapProposal.__table_args__` gains `Index("uq_swap_proposals_listing_item_id_proposer_party_id_proposed", "listing_item_id", "proposer_party_id", unique=True, postgresql_where=text("status = 'PROPOSED'"))`.
- `email/rules.py`: `"SWAP_WITHDRAWN": KindRule(EmailCategory.RESERVATIONS, "Propozycja wymiany została wycofana", "Zobacz rzecz")`.

### 3. Response shapes (backend `schemas.py` files, mirrored in frontend `api/*.ts`)
- `ItemActionsResponse`:
  - `available`: listed and AVAILABLE (no proposal term);
  - `reservation`: real reservations only;
  - **new** `pending_proposals: int`;
  - **new** `proposals: list[SwapProposalOfferResponse]`: the owner's list, oldest first, `[]` for anyone else;
  - **new** `my_proposal: ItemMyProposalResponse | None`.
- `ItemMyProposalResponse` = `SwapProposalOfferResponse` fields + `can_withdraw: bool`. It is always `true` today, because `my_proposal` exists only for PROPOSED rows; it is kept because FR8 asks for it, and the docstring says it is constant for now (the route re-checks).
- `SwapProposalOfferResponse` (shared with the GET endpoint):
  - existing `id, proposer_party_id, proposer_display_name, offered_item_id, offered_product_name, created_at`;
  - **new** `offered_item_path: str`;
  - **new** `context_kind: Literal["TERM","EVENT","PERSONAL"]`;
  - **new** `context_name: str | None`;
  - **new** `occurs_at: datetime | None` (naive Warsaw, as in `MyReservationResponse`).
- `ItemPartyReservationResponse`: **remove** `proposal_id`, `can_accept`, `can_reject`, because proposals left this object. Built only from an open reservation leg, so `reservation_id` becomes non-nullable (`uuid.UUID` in `groups/schemas.py`, `string` in `api/itemActions.ts`).
- `PublicItemListingResponse` (term), `EventParticipantItemResponse` (event), `OwnerItemCardResponse` (owner, organization and profile items): **add** `pending_proposals: int` and `proposed_by_me: bool` (false for anonymous).
- `search ProductMeta` and `wants WantMatchMeta`: **add** `pending_proposals: int` and `proposed_by_me: bool`. `reserved` is the balance only. `reserved_until` is unchanged. The wants card-level `proposed_by_me` stays as is (same column).
- `MyInventoryItemResponse` ("Moje rzeczy" list and page): **add** `pending_proposals: int`.
- `MyReservationResponse`: **add** `proposal_id: uuid.UUID | None`, set exactly on PROPOSED rows.
- `SwapProposalResponse.status` gains WITHDRAWN (frontend union too).
- `ReservedByResponse` (groups and events copies): fields unchanged; the docstring drops "proposer".

### 4. Read-path changes
- `repository.with_pending_proposer` → `with_pending_proposals(listed_items, viewer_party_id: UUID | None = None)`:
  - adds `pending_proposals` (correlated `count(*)` of PROPOSED, served by `ix_swap_proposals_listing_item_id_proposed`);
  - adds `proposed_by_me` (correlated EXISTS on listing and proposer, served by the new unique index; `false()` when the viewer is `None`);
  - drops `proposer_party_id`.
- `_is_reserved` = `balance_status != AVAILABLE`.
- `_owner_listed_items`, `list_listed_items_for_parties` and `events/page.py::_listed_items_by_party` select the two new columns instead of `proposer_party_id`.
- `reserved_by.py`: `ReservedByNames.reservation(balance_status, reserved_by_user_id)` loses the proposer branch. `load_reserved_by_names` collects reserver ids only. Update the module docstring.
- Rename the re-exports in `groups/service.py` and in `events`, `pages`, `search` and `wants` `infrastructure/groups_acl.py`.
- Callers pass the viewer:
  - `list_public_term_item_listings` (`viewer_party_id`);
  - `events/page.py` (`viewer_party_id`);
  - `pages/application/owner_pages.py`: `listed_items(viewer_party_id: UUID | None = None)`; `_list_owner_items` (lines 80-91) passes its own `viewer_party_id` argument, so `proposed_by_me` is right on the owner, organization and profile item lists;
  - `search._matching_select` (`viewer`);
  - `wants/reads._cards_select` (`caller.party_id`; its own EXISTS is replaced by the column).
- `organization_page.py:68` calls `owner_pages.listed_items()` only for counts and passes no viewer.
- Search order: `reserved` (balance only) keeps its sort position, so pending items rank as available.
- `_takeable_preferences`: drops the proposal filter (AVAILABLE only), which fixes browse and the exchange summary.
- `count_owner_available_items_by_mode` follows `_is_reserved`.
- `item_actions.py`:
  - `available` loses `not proposals`;
  - `proposals` comes from the unlocked `list_pending_swap_proposals_for_listing_item` (oldest first);
  - `pending_proposals = len(proposals)`;
  - the owner (`is_listing_owner`) gets `proposals` via `swap_offers`;
  - a viewer found among the proposers gets `my_proposal`;
  - `_party_reservation` keeps only the leg branch;
  - `names.reservation` is called without a proposer.

  The statement count stays constant in N, also with N distinct proposers, because `swap_offers` uses the batched organization lookup.
- `_my_inventory_item_responses`: one batched `count_pending_proposals_by_listing_item` for the page's item ids.
- `my_reservations.py`: PROPOSED rows carry `proposal_id`.

### 5. Router and authorization
- `groups/router/term_item_listings.py`: `@router.post("/api/swap-proposals/{proposal_id}/withdraw", response_model=SwapProposalResponse)` with `EditPrincipal`, next to reject.
- `core/authorization_matrix.py`: `(_methods("POST"), r"^/api/swap-proposals/[^/]+/withdraw$", ("EDIT", "mcp:edit")),  # 88`, placed right after row 63. Extend the comment over rows 62-64.

### 6. Migration `0121_multiple_swap_proposals.py` (revision `"0121"`, down `"0120"`)
- `upgrade()`:
  1. `SET LOCAL lock_timeout = '5s'`.
  2. `CREATE OR REPLACE VIEW matchable_listings`: the 0101 text without the `WHERE NOT EXISTS (… PROPOSED)` clause, with `changed_at = greatest(p.created_at, p.updated_at, i.updated_at, b.updated_at, e.updated_at)`. The column list, order and types are unchanged, so `OR REPLACE` is valid.
  3. `op.create_index("uq_swap_proposals_listing_item_id_proposer_party_id_proposed", "swap_proposals", ["listing_item_id","proposer_party_id"], unique=True, postgresql_where=sa.text("status = 'PROPOSED'"))`.

  The index is transactional, not CONCURRENTLY, because `swap_proposals` is small. R9 kept at most one PROPOSED per listing, but rows from before R9 may break that in a dev DB, hence the dev check below.
- **Dev pre-check (one line, not a runbook):** before `alembic upgrade head`, run `SELECT listing_item_id, proposer_party_id, count(*) FROM swap_proposals WHERE status = 'PROPOSED' GROUP BY 1, 2 HAVING count(*) > 1;`. If it returns rows, wipe the dev data (the user accepted that dev data may be wiped); no repair script.
- `downgrade()`:
  1. `SET LOCAL lock_timeout = '5s'`;
  2. `UPDATE swap_proposals SET status = 'REJECTED' WHERE status = 'WITHDRAWN'` (the proposer leg was already released by withdraw, so REJECTED is the old code's equivalent);
  3. `DELETE FROM email_messages WHERE notification_kind = 'SWAP_WITHDRAWN' AND status IN ('PENDING', 'SENDING')` (old code has no `KIND_RULES` entry and would raise `KeyError` when rendering them; sent rows are history and stay, as `notification_kind` is a plain string);
  4. `DELETE FROM notifications WHERE kind = 'SWAP_WITHDRAWN'` (precedent: `0099_wants.py` downgrade, line ~405; `email_messages.notification_id` has no FK);
  5. drop the index;
  6. `CREATE OR REPLACE VIEW` with the verbatim 0101 `MATCHABLE_LISTINGS` text copied into the file.

  Unguarded but no longer lossy in a way old code trips on: both columns are `Enum(native_enum=False)`, and SQLAlchemy raises `LookupError` on an unknown value, so steps 2-4 leave only values the 0120 code knows. The docstring states this and that withdrawn proposals read as rejected afterwards.
- Test `tests/test_multiple_swap_proposals_migration.py`:
  - downgrade to 0120 → upgrade head round trip;
  - the index exists only at head;
  - two PROPOSED rows for the same pair raise `IntegrityError` at head;
  - a listing with a PROPOSED proposal appears in `matchable_listings` at head and not at 0120;
  - seed one WITHDRAWN proposal, one SWAP_WITHDRAWN notification and one PENDING `email_messages` row of that kind at head, downgrade to 0120, and assert the proposal is REJECTED and the bell and the mail row are gone.

  Restore head in `finally`, as the standard requires.
- Run the matcher suite (`src/matcher`) and `tests/test_wants_visibility_parity.py`.
- `architecture.md`: update the `matchable_listings`, concurrency and `/actions` paragraphs, and add a short 0121 runbook. The runbook covers: backend before web; the dev duplicate check above; an unguarded downgrade from the new image that turns WITHDRAWN into REJECTED and deletes SWAP_WITHDRAWN bells and unsent mail; no image-only rollback past 0121.

### 7. Dev matcher reset (instead of a backfill; dev only, never for production)
After `alembic upgrade head`:
1. `docker compose stop matcher`.
2. In psql: `UPDATE wants SET match_requested_at = now(), similar_requested_at = now() WHERE status = 'ACTIVE';`. The triggers NOTIFY, and the request loop re-runs a full match per want, so it reaches items that already have pending proposals.
3. `docker compose up -d matcher`.
4. Check the `window run:` log line.

Run only presence checks on configuration and print no env values (secrets rule).

### 8. Frontend
- `api/itemActions.ts`:
  - mirror §3 (`pending_proposals`, `proposals: SwapProposalOfferResponse[]`, `my_proposal`);
  - remove the three `ItemPartyReservationResponse` fields and make its `reservation_id` a non-nullable `string`;
  - fix the `available` doc comment.
- `api/termItemListings.ts`:
  - extend `SwapProposalOfferResponse`;
  - add `withdrawSwapProposal(id)` (`POST /swap-proposals/{id}/withdraw`);
  - add WITHDRAWN to the status union;
  - remove `getSwapProposalsForItem`, which no longer has a caller.
- Type updates:
  - `api/groups.ts` (`PublicItemListingResponse`), `api/events.ts`, `api/ownerItems.ts`: `pending_proposals`, `proposed_by_me`;
  - `api/search.ts` meta: `pending_proposals`, `proposed_by_me`;
  - `api/reservations.ts`: `MyReservationResponse.proposal_id`;
  - the "Moje rzeczy" item type: `pending_proposals`;
  - `api/notifications.ts`: `SWAP_WITHDRAWN`.
- `itemActionsViewState.ts`:
  - `own` gains `proposals`;
  - new kind `proposed` `{owner, myProposal, pendingProposals, location}`, resolved after the reserved check and before `unavailable`;
  - `choose` and `anonymous` gain `pendingProposals`;
  - the `reserved` kind now comes only from a real reservation or `party_reservation`.
- `ItemPickupActions.tsx`:
  - the own branch renders `SwapProposalList` when `proposals.length > 0` (and `PartyReservationActions` when there is a leg);
  - the `proposed` branch renders `MyProposalCard`;
  - `TITLES` gains `proposed: "Twoja propozycja"` and the own-with-proposals heading "Propozycje zamiany (N)";
  - `ChooseActions` shows the other-viewer hint.
- `PartyReservationActions.tsx`: remove the accept/reject buttons, the reject dialog and the proposal branch of `waitingHint`.
- `useReservationSettlement.ts`:
  - add `withdraw(proposalId)`;
  - `accept` stores the last `AcceptedSwapProposalResponse` so `SwapProposalList` can open `SwapAcceptSuccessSheet` (`myItemName` = item name, `offeredName` from the entry, `hadOtherOffers` = N > 1);
  - add `MY_RESERVATIONS_KEY` and `MY_ITEMS_PAGE_KEY` to `RESERVATION_STATE_KEYS`.
- `ItemTileBadges`: props `pendingProposals = 0` and `proposedByMe = false`, rendered after the reserved pill with the `{" "}` separators.
- `ItemCard`: the same props. Dim only when reserved. Render the badges row when reserved or when there are pills.
- Pass the new props through `ItemHeader.tsx`, `ParticipantItemsPreview.tsx` (+ `termViewModel.ts`, `eventViewModel.ts`), `OwnerItemsList.tsx`, `RecentItemsBlock.tsx`, `ProfileItems.tsx`, `SearchResultCard.tsx`, `MatchCard`/`SuggestionCard`/`SimilarCard`.
- `features/wanted/reservedCaption.ts` drops the "Twoja propozycja" branch, which the pill now covers.
- `MyItemsView.tsx`:
  - remove `swapProposals` and its `useEffect`, `handleAcceptSwapProposal`, `acceptedSwap`/`personalSwapAccepted` and their sheet/status, and the `decisionFor` proposals branch;
  - add the "Masz N propozycji" pill and extend the tile link's `aria-label` (line ~499, today `Zobacz rzecz ${product_name}`): when `pending_proposals > 0` it becomes `Zobacz rzecz ${product_name}, masz ${n} ${pluralPl(n, "propozycję zamiany", "propozycje zamiany", "propozycji zamiany")}`, i.e. "…, masz 1 propozycję zamiany" / "…, masz 3 propozycje zamiany" / "…, masz 5 propozycji zamiany". The visible pill keeps the short form "Masz 1 propozycję / 3 propozycje / 5 propozycji".
- `useItemTake.fetchMySwapItems` excludes items with `pending_proposals > 0`.
- `ReservedItemsView.tsx`: for rows with `proposal_id`, a **Wycofaj** button sits *outside* the card `Link`, opens the withdraw `ConfirmDeleteDialog`, and refetches via the hook invalidation.
- **Success feedback** (a `role="status"` line in the `PartyReservationActions.tsx:108` style, `text-primary-fg`):
  - after withdraw on the item page: "Wycofano propozycję zamiany." (the view then resolves to `choose`, and the line is shown above it);
  - after withdraw in "Moje rezerwacje": "Wycofano propozycję zamiany za „{listing product name}”." (the row itself disappears after the refetch, so the line sits above the list);
  - after reject on the item page: "Odrzucono propozycję od {proposer}." (the entry disappears from `SwapProposalList`).
  - Accept keeps its existing feedback (`SwapAcceptSuccessSheet` or `PERSONAL_SWAP_ACCEPTED_MESSAGE`).
- `pendingActions.ts` / `PendingActionsHost.tsx`:
  - the SWAP_PROPOSED button "Zobacz propozycje" navigates to `action.linkPath ?? "/items"`;
  - rename `openSwapProposalsOnMyItems` → `openSwapProposals`, and the `NotificationActionSheet` prop `onOpenMyItems` → `onOpenProposals` (`PendingActionsHost.tsx:143, 170, 178, 208`);
  - rewrite the `PendingSwapAction` doc comment (`pendingActions.ts:16-20`): it links to the item page, where the owner sees every pending offer and picks one, instead of "Moje rzeczy"/`MyItemsView`.

## Implementation Guidance

### Testing Approach
- Write 2-8 focused tests per implementation step group. Test verification runs only the new and changed tests, not the entire suite, except for the matcher suite and the wants parity test after 0121.
- **Backend tests to change** (`src/backend/tests/`):
  - `test_reserved_listings.py`:
    - drop `_PENDING_PROPOSAL_MESSAGE`;
    - `test_takeItem_pendingProposal_returns409` → `test_proposeSwap_secondAccount_succeedsBothPending`;
    - `test_takeAndPropose_concurrent_secondReturns409` → `test_proposeSwap_sameProposerConcurrent_secondReturns409` (keep the monkeypatched-lock race);
    - `test_reservedBy_…_pendingProposalLabelsProposer` → `…_pendingProposalNotReserved_countAndProposedByMe`;
    - `test_getItemActions_pendingProposal_unavailableWithReservation` → `…_availableWithCount`.
  - `test_term_item_listings.py`:
    - l.2298 → `test_proposeSwap_twoProposers_acceptAutoRejectsOther` (no monkeypatch);
    - l.2396 → `test_browseListing_pendingProposal_staysListed`.
  - `test_party_reservation_actions.py`: `FLAGS` (line 32) and `_flags` (line 46) shrink from the 4-tuple `(can_confirm, can_cancel, can_accept, can_reject)` to `(can_confirm, can_cancel)`, so all 9 `_flags(...)` assertions in the file change; the pending-proposal test (l.129) → owner `proposals` + proposer `my_proposal.can_withdraw`, `party_reservation` null.
  - `test_item_visibility.py` l.426-427: the proposer's `party_reservation` becomes null and `reservation` becomes null (a proposal is no longer a reservation); assert `my_proposal.id == proposal["id"]` instead.
  - `test_exchange_summary.py` l.404 → `shares_item` true.
  - `test_wants_matches_api.py` l.207 → proposed items `reserved` false, `pending_proposals` and `proposed_by_me` as seeded.
  - `test_my_reservations.py` `test_listMyReservations_queryCountDoesNotGrowWithRows` (line ~144): `== one + 2  # one organization lookup per distinct owner` becomes `== one`, because the prefix lookup is batched (H1 side effect).
  - `test_email_rendering.py` → `len(KIND_RULES) == 8`.
  - `test_authorization_matrix.py` → row 88 resolution (EDIT) and placement after 63.
  - Exact key-set updates in:
    - `test_item_actions.py`
    - `test_item_visibility.py`
    - `test_event_page.py`
    - `test_public_term.py`
    - `test_owner_items_page.py`
    - `test_organizer_page*.py`
    - `test_my_items_page.py`
    - `test_my_reservations.py`
    - `test_search_api.py`
    - `test_search_acceptance.py`
    - `test_wants_similar_api.py`
    - `test_personal_pickup.py`
    - `test_points_*` (party_reservation fields)
    - `test_term_item_listings_router.py`
  - `test_swap_proposal_unlist.py` must go green.
  - Run unchanged, as regression checks: `test_event_reservation_delete.py` (accept/reject after a concurrent reject still 409), `test_swap_proposals_listing_index_migration.py` and `test_wants_migration.py` (their downgrade chains now pass through 0121), `test_handover_copy_api.py`.
- **Backend tests to add:**
  - `tests/test_swap_proposal_withdraw.py`:
    - proposer withdraws → WITHDRAWN, offered item AVAILABLE, owner SWAP_WITHDRAWN + an e-mail outbox row;
    - non-proposer 403, unknown 404, already resolved 409;
    - withdraw vs accept race → one 409.
  - `tests/test_swap_proposal_concurrency.py`:
    - accept vs accept on two proposals of one item → one 200, one 409, one ACCEPTED, the other REJECTED;
    - accept vs unlist (race) → 409 "Ta rzecz nie jest już wystawiona do zamiany";
    - sequential: unlist first, then the owner accepts and rejects from a stale list → both 409 with that message; a stranger → 403;
    - offered item with its own pending proposals → 409;
    - duplicate-pair insert blocked by the index.
  - Extend `test_swap_proposal_unlist.py`: SWAP → SWAP visibility change keeps proposals; POINTS mode change rejects them.
  - `test_term_item_listings.py`:
    - swap-proposals endpoint and the owner's `/actions`: `count_queries` constant for 1 vs 3 proposals from 3 **distinct** proposer accounts (one of them owning an Organization, so the prefix lookup is exercised), with the new fields;
    - confirm after accept leaves 0 PROPOSED on both items.
  - `tests/test_multiple_swap_proposals_migration.py` (§6).
- **Frontend tests to change** (`src/frontend/src/test/`):
  - `itemActionsViewState.test.ts`: `it.each` rows for own+proposals, proposed, choose with count, anonymous with count, stale/refresh-error.
  - `ItemDetailPage.test.tsx`: lines 541, 728, 823, 1202, 1248-1260, 1280, 1320, 1344. Owner list links and actions, accept → success sheet, reject dialog, proposer withdraw, other-viewer hint.
  - `ItemTileBadges.test.tsx`: plural forms 1/2/5 and the "Twoja propozycja" pill.
  - `ItemCard.test.tsx`: not dimmed with proposals.
  - `MyItemsView.test.tsx`: drop `getSwapProposalsForItem` from the `vi.mock` factory (line 42) and every `vi.mocked(termItemListingsApi.getSwapProposalsForItem)` (lines 121, 279, 294), and remove the accept/success-sheet tests from line ~248 on (that flow moved to the item page); `AppPage.test.tsx`: drop `getSwapProposalsForItem: vi.fn()` from the mock (line 211) and remove the "Wybierz"/accept tests (about 2622-2720, incl. line 2687), add the tile pill and the extended `aria-label`; `myItemsPageMock.ts` (`pending_proposals`). Otherwise `vi.mocked(...)` on the deleted function fails `tsc`.
  - `ItemEditView.test.tsx` (around line 399) and `ssrSafety.test.tsx` (around line 510, `satisfies ItemActionsResponse`): the typed `party_reservation` fixtures drop `proposal_id`, `can_accept` and `can_reject`, and the `ItemActionsResponse` fixtures gain `pending_proposals: 0`, `proposals: []` and `my_proposal: null`, or `tsc` fails.
  - `MyItemsViewCategory.test.tsx` (lines 527-545): the `NotificationKind` parity list gains `"SWAP_WITHDRAWN"` and `toHaveLength(13)` becomes `toHaveLength(14)` (FR10's explicit parity step).
  - `ReservedItemsView.test.tsx`: Wycofaj with confirm.
  - `PendingActionsHost.test.tsx` (160): navigates to `link_path`.
  - `useReservationSettlement.test.tsx` (116): withdraw invalidates the keys.
  - `useItemTake.test.tsx` (135, 170): the offered list excludes items with pending proposals.
  - `PendingActionsHost.test.tsx` (lines 144-165): the button name changes from "Zobacz w Moje rzeczy" to "Zobacz propozycje", the navigation target from `/items` to the item's `link_path`, and the "Moje rzeczy" comment is rewritten (the prop rename itself is internal).
  - Item page success lines: withdraw ("Wycofano propozycję zamiany.") and reject ("Odrzucono propozycję od {proposer}.") in `ItemDetailPage.test.tsx`; the "Moje rezerwacje" withdraw line in `ReservedItemsView.test.tsx`.
  - `ParticipantItemsPreview.test.tsx`, `OwnerItemsPage.test.tsx`, `SearchView.test.tsx`, `reservedCaption.test.ts`, `termViewModel.test.ts`, `ItemStatusCard.test.tsx`, `MyItemsViewCategory.test.tsx`, `SwapAcceptSuccessSheet.test.tsx`, `NotificationBell.test.tsx`: typed fixture factories gain the new fields, with no `as` casts.

### Standards Compliance
- `standards/backend/queries.md`: a documented lock order per path family, `FOR UPDATE ORDER BY id`, the count and EXISTS as correlated columns so statement budgets stay the same, batched `IN` lookups (organizations included) in the offer builder, `count_queries` with distinct proposers.
- `standards/global/error-handling.md`: `mapped_transaction_conflicts` on every new or changed write; Polish 409s.
- `standards/backend/models.md`: string-backed enum values, a named partial unique index.
- `standards/backend/migrations.md`: `lock_timeout`, a reversible downgrade that maps WITHDRAWN back, deletes SWAP_WITHDRAWN bells and unsent mail, and restores the 0101 view verbatim, a downgrade-then-upgrade test that checks the mapping, `uq_` naming.
- `standards/backend/security.md`: matrix row 88 with tests, 404 before 403.
- `standards/backend/api.md`: plural resources; storage-free responses.
- `standards/testing/backend-testing.md`: exact key sets; flat test files; deterministic races via monkeypatched locks.
- `standards/frontend/components.md`: view state in `resolveItemActionsView`; component-only modules; routing via the facade `Link`.
- `standards/frontend/accessibility.md`: `ConfirmDeleteDialog` with Polish labels; `sr-only` spacing; buttons outside links.
- `standards/frontend/data-fetching.md`: no `useEffect` fetching (the "Moje rzeczy" per-item fetch is removed); mutations await prefix invalidation.
- `standards/testing/frontend-testing.md`: explicit vitest imports; typed fixtures.
- `standards/global/minimal-implementation.md`: delete the unused `getSwapProposalsForItem` client, the "Wybierz" UI and dead `ItemPartyReservationResponse` fields.

## Out of Scope
- Expiry of PROPOSED proposals after the term or event starts.
- An e-mail digest or coalescing.
- One proposer offering several items in one proposal (version 2).
- Legacy-data scripts.
- A matcher backfill (dev reset instead).
- A warning in "Moje rzeczy" before a mode change auto-rejects proposals.
- Marking stale SWAP_PROPOSED bells read after `delete_event` (other resolutions mark them read).
- Dropping the 0099 `ix_swap_proposals_listing_item_id` index.
- `BrowseTermItemListingResponse` fields.
- Blocking the proposer from unlisting, or changing the mode of, an item they offer in a pending proposal (existing behaviour, accepted; see Open Questions / Risks).
- Fixing the SWAP → POINTS vs `delete_event` lock cycle (accepted, ends in 409).
- Removing `GET /api/term-item-listings/{item_id}/swap-proposals` (kept for `mcp:read` clients).

## Success Criteria
- Two accounts propose for one item, and both proposals are PROPOSED. The owner's `/actions.proposals` lists both with working item links. Accepting one leaves exactly one ACCEPTED and rejects and notifies the other.
- A second proposal by the same account for the same item gets a 409. A direct duplicate insert is rejected by the 0121 index.
- `test_swap_proposal_unlist.py` passes, and so do the new withdraw, concurrency and migration tests. No race returns a 500.
- Search, wants, term, event, owner and "Moje rzeczy" responses show `pending_proposals`/`proposed_by_me`. Items with pending proposals are not `reserved`, and they appear in `matchable_listings`.
- Statement counts of the list reads, the swap-proposals endpoint and the owner's `/actions` are constant in N, also with N distinct proposers (`count_queries`); "Moje rezerwacje" no longer grows by one statement per distinct owner.
- After unlisting, the owner's accept or reject answers 409, not 403.
- Downgrading 0121 leaves no WITHDRAWN status, no SWAP_WITHDRAWN bell and no unsent SWAP_WITHDRAWN mail.
- The UI matches the 7 mockups, with the success lines and the tile `aria-label` from §8. The ruff, mypy, eslint and `tsc` baselines do not grow.

## Audit resolution
Resolves `verification/spec-audit.md`.

| ID | Change in this spec |
|---|---|
| H1 | Batched `organizations_acl.get_own_organizations_by_party_ids` (wraps the existing `organizations/service.py:113`) used by `swap_offers` and `my_reservations`; `count_queries` tests use 3 distinct proposers; `test_my_reservations.py` `one + 2` → `one` (Key Decisions, Reusable Components, §4, tests) |
| H2 | 0121 downgrade: WITHDRAWN → REJECTED, delete SWAP_WITHDRAWN notifications and their PENDING/SENDING `email_messages`; migration test seeds and checks them; runbook line rewritten (§6) |
| M1 | Lock order rewritten per path family (proposal, listing-mode, settling); accounts-vs-reservations contradiction removed; SWAP → POINTS vs `delete_event` recorded as an accepted 409 risk (Key Decisions, §1, Risks, Out of Scope) |
| M2 | Accept/reject fall back to the item's owning inventory when the preference is gone and answer 409; sequential test added (FR3/FR4, §1, tests) |
| M3 | Added `test_item_visibility.py:426-427`, the `FLAGS`/`_flags` 4-tuple, `test_my_reservations.py` count, `ItemEditView.test.tsx`/`ssrSafety.test.tsx` typed fixtures, `MyItemsViewCategory.test.tsx` parity 13 → 14, `MyItemsView.test.tsx`/`AppPage.test.tsx` mock removals, `PendingActionsHost.test.tsx` label, regression runs (tests) |
| L1 | One-line dev duplicate check before upgrade, dev wipe if it returns rows; no runbook (§6, Risks) |
| L2 | `_list_owner_items` passes its `viewer_party_id`; only `organization_page.py:68` passes none (§4) |
| L3 | Kept as existing, accepted behaviour with the reason (offered item stays IN_TRANSIT; confirm tolerates a missing preference) (Risks, Out of Scope) |
| L4 | `ItemPartyReservationResponse.reservation_id` non-nullable on both stacks; `can_withdraw` kept and documented as constant `true` (§3, §8) |
| L5 | Reason recorded: row 57 `mcp:read` surface for MCP/OAuth clients (Key Decisions, Out of Scope) |
| L6 | Success lines for withdraw (item page, "Moje rezerwacje") and reject; exact tile `aria-label` with plural forms (§8) |
| L7 | `onOpenMyItems` → `onOpenProposals`; `pendingActions.ts:16-20` doc comment rewritten (§8) |
