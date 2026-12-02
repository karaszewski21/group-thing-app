# Gap Analysis: Multiple concurrent SWAP proposals per listed item

## TL;DR
One application guard enforces R9 (`_lock_takeable_preference`). The data model already allows N PROPOSED rows per listing. Accept already auto-rejects the rest. The user's clarifications turn this into a change of the item's derived state: "has a pending proposal" stops meaning "reserved". That flips about 8 backend read paths, the `matchable_listings` view (migration) and about 15 frontend surfaces to "available + N propozycji zamiany".
New capabilities: proposer withdraw, auto-reject on unlist or mode change, and the owner's proposal list on the item page. Accept, reject, propose, withdraw and the auto-reject paths need one shared lock order and `mapped_transaction_conflicts`.
Risk: medium-high. Effort: high.

## Key Decisions
- All five characteristics apply except a user-reported defect. The orphaned-proposal bug (preference cleared under PROPOSED rows) is a latent defect that clarification 3 fixes, so it is analysed as a defect too.
- Change type is **modificative**, compatibility **moderate**. Response shapes change on public endpoints (`reserved_by` no longer covers pending proposals). Web and backend must ship together, backend first.
- A per-proposer duplicate guard is needed regardless of choice. Today R9 blocks a second proposal from the same account only by accident.
- GIFT/POINTS takes against pending proposals are **moot**. Takes on a SWAP listing are always refused (`_take` 866-871), and clarification 3 auto-rejects proposals when the mode leaves SWAP. The only case left is legacy orphan data (see the decision `legacy-orphans`).
- A new status value `WITHDRAWN` needs no DB migration. `swap_proposals.status` is `_enum_column(native_enum=False)` with no CHECK, and no `ck_swap_proposals*` constraint exists in `alembic/versions`.

## Open Questions / Risks
- **Matcher back-fill:** items that already have pending proposals have an old `changed_at`. Once the view admits them, the window loop never re-reads them, so existing wants are not matched. The migration must bump them.
- **Offered item that has its own proposals:** the offered item must itself be a SWAP listing (`_propose` 1012-1019). Offering it moves it to IN_TRANSIT, so the proposals pending against it become un-acceptable ("Ta rzecz jest już zajęta") but stay PROPOSED.
- **Lock-order inconsistency:** `set_item_listing_preference` locks item → preference, `_lock_takeable_preference` (take/propose) locks preference → item balance, and accept locks only its own proposal. Concurrent accept vs mode change vs withdraw can deadlock. That is tolerable only if every path sits inside `mapped_transaction_conflicts` (409), and better if aligned.
- **Proposer names and privacy:** today every logged-in viewer sees the oldest proposer's name (`with_pending_proposer`). With N proposers, a count is the safer public label.
- **Data-fetching standard:** `MyItemsView.tsx` fetches proposals per SWAP item with `useEffect` + `Promise.all` (181-211). That breaks `standards/frontend/data-fetching.md`, and each call is itself N+1 on the backend (`list_swap_proposals_for_my_item`, 3 queries per proposal).

## Summary
- **Risk Level**: Medium-High. Concurrency on a reservation/ledger-adjacent path, public response-shape changes across ~8 consumers, and a matcher view migration.
- **Estimated Effort**: High.
- **Detected Characteristics**: modifies_existing_code, creates_new_entities (withdraw route + notification kind + owner proposal list), involves_data_operations, ui_heavy, has_reproducible_defect (latent orphan bug).

## Task Characteristics
- Has reproducible defect: yes (latent: unlisting or switching the mode leaves PROPOSED rows orphaned with IN_TRANSIT offered items)
- Modifies existing code: yes
- Creates new entities: yes (no new table; a new route, status value, notification kind and UI list)
- Involves data operations: yes (SwapProposal lifecycle)
- UI heavy: yes

## Gaps Identified

### Missing Features
- **Concurrent proposals.** `_lock_takeable_preference` (`term_item_listings.py:771-785`) refuses any proposal while one is PROPOSED. The propose path needs its own guard: AVAILABLE balance + mode SWAP + no PROPOSED row from the same proposer.
- **Proposer withdraw.** No route exists. `cancel_transaction` refuses an unpaired SWAP leg. Needed:
  - a `POST /api/swap-proposals/{id}/withdraw` route on a new matrix row (88, EDIT + mcp:edit, like rows 62/63);
  - a service that cancels the proposer leg and sets the status;
  - an owner notification;
  - a "Wycofaj" button on the item page (proposer view) and in "Moje rezerwacje" (`ReservedItemsView.tsx` / `my_reservations.py` rows).
- **Auto-reject on unlist or mode change.** `set_item_listing_preference` (218-307) deletes the preference (`mode is None`) or rewrites `existing.mode` with no look at proposals. Both branches need to reject every PROPOSED row, cancel the proposer legs and send SWAP_REJECTED, using a distinct message such as "właściciel wycofał rzecz z wymiany".
- **Owner proposal list on the item page.** `item_actions._party_reservation` (291-307) and `ItemPartyReservationResponse` (`schemas.py:1007-1022`) carry one `proposal_id`, the oldest. `/actions` must return to the owner a list of `{proposal_id, proposer_name, offered item {id, name, photo, condition, owner slug for the link}, context (term/event/personal), created_at}`, with accept/reject per entry.
  - The owner can open the offered item's page because the owner is `reserved_by_user_id` on the proposer leg, so `_is_counterparty` (`visibility.py:71-89`) admits PRIVATE offered items. Verified.
- **"Masz N propozycji" tile in "Moje rzeczy"**, linking to `itemPagePath`. This replaces the "Wybierz" list in `decisionFor` (`MyItemsView.tsx:293-372`) and `handleAcceptSwapProposal` (213-244).

### Incomplete Features
- **`ReservedByNames.by_me`** (`reserved_by.py:56-74`) is true only for the oldest proposer. It needs to become "viewer is any pending proposer". `wants/reads.py` `proposed_by_me` already does this with EXISTS.
- **Repository and service paths assume one proposal or a stable preference:**
  - `list_pending_swap_proposals_by_proposer` (`repository.py:1124-1137`) INNER JOINs the preference, so proposals vanish when it is deleted. The auto-reject removes the cause.
  - `accept_swap_proposal` (1143-1247) reads unlocked, locks only its own proposal, never locks the preference, never re-checks the mode, and is not wrapped in `mapped_transaction_conflicts`. The comment at 1217-1221 is stale.
  - `reject_swap_proposal` (1250-1290) and `propose_item_swap` (938-944) are not wrapped either.

### Behavioral Changes Needed (from "pending proposal = reserved" to "available, N propozycji")
| Surface | File | From | To |
|---|---|---|---|
| Browse takeable set | `term_item_listings.py:484-494` `_takeable_preferences` | hides items with PROPOSED | keeps them |
| Public term listings badge | `term_item_listings.py:711-768` | reserved-by proposer | count |
| `/actions.available` | `item_actions.py:81-83` | `not proposals` | balance + listed only; owner gets a list, proposer gets own entry + withdraw |
| Reserved-by label | `repository.with_pending_proposer` (1002-1019), `_is_reserved` (1022-1027) | oldest proposer name | `pending_proposals_count` (+ `proposed_by_me`); `reserved_by` only for real reservations |
| Search | `search/application/search.py:292-349` | `meta.reserved`, sorted as reserved | available, count in meta, normal sort |
| Wants reads | `wants/application/reads.py:216-257` | `reserved` from proposer | available + count |
| Event page / owner items / owner pages | `events/page.py:58-130,163-166`, `owner_items.py:21-34`, `owner_pages.py:60` | proposer label, `swaps` count | count label |
| Organizer counts | `repository.count_owner_available_items_by_mode` (1307), `organization_page.py:64-82` | excludes pending | counts as available SWAP |
| Exchange sharing | `exchange_summary.py:171-195` | not shared | shared |
| Matcher eligibility | view `matchable_listings` (0101:95-137) | `NOT EXISTS PROPOSED` | no proposal filter (new revision 0121) |
| Frontend view state | `itemActionsViewState.ts:77-130` | any `party_reservation` → `reserved` | owner-with-proposals / proposer-pending / open-for-propose states |
| Tile badges | `ItemTileBadges.tsx:21-24` + 6 consumers, `SearchResultCard.tsx`, `reservedCaption.ts`, `ItemStatus.tsx`, `ItemHeader.tsx` | "Zarezerwowana" | "N propozycji zamiany" |

## User Journey Impact Assessment

| Dimension | Current | After | Assessment |
|---|---|---|---|
| Reachability (owner choosing) | Product page shows only the oldest proposal. "Moje rzeczy" → settings sheet → "Wybierz" list (accept only, no per-offer reject) | Product page list with links to offered items. "Moje rzeczy" tile "Masz N propozycji" → product page | ✅ one canonical place |
| Discoverability (owner) | 5/10 (list hidden in settings sheet) | 8/10 (tile badge + item page list) | +3 |
| Reachability (second proposer) | Blocked: "Ktoś już zaproponował…", item hidden from browse/search/matcher | Item visible with "N propozycji", propose button active | ✅ |
| Discoverability (withdraw) | none (1/10) | 7/10 (item page + "Moje rezerwacje") | +6 |
| Flow Integration | Unlisting silently orphans proposals | Unlisting auto-rejects and notifies | ✅ fixes dead end |
| Multi-persona | Owner, proposer, third party, anonymous | Anonymous/third party: count only. Proposer: own entry + withdraw. Owner: full list | ✅ if names stay owner-only (see decision) |

## Data Lifecycle Analysis

### Entity: SwapProposal (with N per listing)

| Operation | Backend | UI | Access | Status |
|---|---|---|---|---|
| CREATE | `POST /api/items/{id}/propose` (`_propose` 978-1071), blocked by R9 for the 2nd+ proposer | `SwapProposeDialog.tsx` | `ItemPickupActions.tsx:80-90`, hidden when `available=false` | ❌ for N (guard + `available`) |
| READ (owner) | `/actions` gives the oldest only; `GET /api/term-item-listings/{id}/swap-proposals` gives N (N+1 queries) | `PartyReservationActions.tsx` (single), `MyItemsView` list | product page (single); settings sheet | ⚠️ partial |
| READ (proposer) | `my_reservations.py:85-106` (vanishes if preference deleted) | `ReservedItemsView.tsx` | "Moje rezerwacje" | ✅ (⚠️ orphan case) |
| READ (public) | `with_pending_proposer` (oldest name) | badges on 6+ surfaces | browse/search/term/event | ❌ wrong semantics (reserved) |
| UPDATE accept | `POST /api/swap-proposals/{id}/accept` (row 62), unsafe under N concurrency | product page (oldest), "Moje rzeczy" "Wybierz" | ✅ | ⚠️ locking |
| UPDATE reject (owner) | row 63 | product page only (oldest), none in "Moje rzeczy" | partial | ⚠️ |
| DELETE / withdraw (proposer) | missing (`cancel_transaction` refuses an unpaired SWAP leg) | missing | missing | ❌ |
| System reject (unlist/mode change) | missing (orphans) | n/a | n/a | ❌ |
| Expiry | missing (term_end_scan handles ACCEPTED only) | n/a | n/a | ❌ (not requested) |

**Completeness**: ~55% for the N-proposal world.
**Orphaned Operations**:
- Proposal rows outlive their preference: the offered item stays IN_TRANSIT and accept/reject raise AccessDenied.
- The 2nd+ proposals are invisible to the owner on the product page.
- The proposer cannot withdraw.

Withdraw and the owner list are settled by the clarifications. Legacy orphans and expiry are open (below).
**Missing Touchpoints**:
- per-entry reject in the owner list;
- the withdraw entry in "Moje rezerwacje";
- the PendingActionsHost owner prompt (`pendingActions.ts:21-26,59-60`), which must agree with the new item-page list;
- `SwapAcceptSuccessSheet` reuse on the product page.

## Defect Analysis

### Reproduction Data (latent orphan bug, exists today, amplified by N)
- Steps:
  1. A lists item Y as SWAP.
  2. B proposes X for Y (X → IN_TRANSIT, proposal PROPOSED).
  3. A sets mode to none (or GIFT) via `PUT /api/item-listing-preferences/{Y}`.
- Expected: B's proposal rejected, X released, B notified.
- Actual: the preference is deleted (or its mode rewritten). The proposal stays PROPOSED. Accept/reject raise AccessDenied. X stays IN_TRANSIT indefinitely. The proposal disappears from B's `/api/reservations/mine` (INNER JOIN).

### Root Cause Hypothesis
`set_item_listing_preference` (`term_item_listings.py:257-264`, `273-279`) never consults `swap_proposals`. Proposal lifecycle is coupled to the preference only through reads.

### Regression Risk Areas
- `delete_event` lock order (event → proposals ORDER BY id, `event_reservations.py:45-158`).
- `confirm_transaction` preference delete (1405-1411).
- POINTS `_points_price` / owner-account lock order in the same function.
- `update_item` `on_revalued` hook.
- `test_reserved_listings.py` (5 tests).
- `test_term_item_listings.py` l.2298/l.2396.
- `test_party_reservation_actions.py` l.129.
- `test_exchange_summary.py` l.404.
- The wants parity test (`tests/test_wants_visibility_parity.py`) and the matcher suite (`src/matcher`).

## Issues Requiring Decisions

### Critical (Must Decide Before Proceeding)
1. **Per-proposer duplicate rule** (`dup-guard`). Today R9 blocks a second proposal from the same account only by accident.
   - Options:
     - A: one PROPOSED proposal per (listing, proposer), app guard + unique partial index `(listing_item_id, proposer_party_id) WHERE status='PROPOSED'` in revision 0121;
     - B: app guard only;
     - C: allow several (different offered items).
   - Recommendation: A. The index is the backstop against the same race that R9's lock covered. The migration exists anyway for the view.
2. **Lock order and conflict mapping for propose/accept/reject/withdraw/auto-reject** (`locking`).
   - Options:
     - A: every path takes `load_for_reservation` (event FOR SHARE) → item → preference FOR UPDATE → proposals ORDER BY id, all inside `mapped_transaction_conflicts`, re-checking status/balance/mode under the lock;
     - B: only wrap in `mapped_transaction_conflicts` and rely on 409 on deadlock.
   - Recommendation: A. Concurrent accepts can otherwise double-reserve, not just deadlock. Withdraw racing accept must yield exactly one winner.
3. **Legacy orphaned proposals at deploy** (`legacy-orphans`). PROPOSED rows whose listing has no preference or a non-SWAP mode may already exist. Once R9 is gone they would also let GIFT/POINTS takes through on such items.
   - Options:
     - A: pre-deploy guard count in the runbook + a one-off backend script calling the new auto-reject service (releases legs through the ledger);
     - B: a SQL data migration (cannot release ledger legs safely);
     - C: keep a take-side guard "no PROPOSED row" for non-SWAP modes forever.
   - Recommendation: A, plus keep C cheaply (it is one EXISTS already in place) as defense in depth.

### Important (Should Decide)
1. **Public label content** (`public-label`).
   - Options:
     - A: count only ("N propozycji zamiany") for everyone, names owner-only, the proposer sees "Twoja propozycja";
     - B: keep the oldest proposer's name + count for logged-in viewers.
   - Default: A.
   - Rationale: N names would leak who is trading. A replaces `with_pending_proposer` by a correlated count + EXISTS, so statement budgets stay the same.
2. **API shape** (`api-shape`).
   - Options:
     - A: new `pending_proposals: int` (+ `proposed_by_me: bool`) next to `reserved_by`, with `reserved_by` only for real reservations;
     - B: overload `ReservedByResponse`.
   - Default: A.
   - Rationale: it keeps "reserved" meaning reserved, and typed fixture factories catch the drift.
3. **Withdraw status value** (`withdraw-status`).
   - Options: A: new `WITHDRAWN` (no DB migration, frontend union + `my_reservations` copy); B: reuse `REJECTED`.
   - Default: A.
   - Rationale: history and "Moje rezerwacje" should not say "odrzucona" for the proposer's own act.
4. **Withdraw notification** (`withdraw-notify`).
   - Options: A: new `SWAP_WITHDRAWN` kind, bell only (not in `email/rules.py` `KIND_RULES`); B: new kind and mailed; C: no notification.
   - Default: A.
   - Rationale: the clarification requires the owner to be notified, and a bell avoids extra mail volume.
5. **Notification volume** (`notify-volume`). The owner gets N SWAP_PROPOSED mails. The N-1 auto-rejected proposers get one SWAP_REJECTED mail each.
   - Options: A: keep per-event mail (the existing email cap and quiet hours apply); B: coalesce SWAP_PROPOSED per item per day (idempotency key like `want_match:<want>:<day>`).
   - Default: A.
   - Rationale: each mail is a distinct decision or recipient, and B adds outbox logic.
6. **Offering an item that itself has pending proposals** (`offered-has-proposals`). Offering it moves it to IN_TRANSIT, which strands the proposals against it.
   - Options:
     - A: refuse with a Polish 409 ("Ta rzecz ma propozycje zamiany — najpierw je rozstrzygnij");
     - B: allow, and its proposals stay PROPOSED but un-acceptable until released;
     - C: allow and auto-reject them.
   - Default: A.
   - Rationale: no hidden side effects and no stuck rows. One EXISTS check under the existing lock.
7. **Expiry of PROPOSED proposals** (`expiry`). Today they never expire. After a term/event starts only reject works.
   - Options: A: out of scope, withdraw + owner reject suffice; B: auto-reject PROPOSED rows of TERM/EVENT contexts at `starts_at` (+grace) in the existing end-of-term scan.
   - Default: A.
   - Rationale: not requested. With N it means N offered items locked, so B is a sensible follow-up.
8. **Matcher back-fill and `changed_at`** (`matcher-backfill`).
   - Options:
     - A: revision 0121 recreates the view without the PROPOSED filter, drops the `swap_proposals` term from `changed_at`, and bumps `item_listing_preferences.updated_at` for items with PROPOSED rows so the window re-reads them;
     - B: recreate the view only (existing pending items never matched until edited).
   - Default: A.
   - Rationale: proposal churn no longer changes eligibility, so it should not trigger re-scans. Runbook: `pg_dump`, run the matcher suite, exact-reverse downgrade restoring the 0101 view.
9. **"Moje rzeczy" count source** (`my-items-count`).
   - Options: A: add `pending_proposals` to the `useMyItemsPage` list response and delete the per-item `useEffect` fetch; B: keep the per-item fetch for the count.
   - Default: A.
   - Rationale: data-fetching standard, removes N requests × N+1 queries.
10. **What happens to `GET /api/term-item-listings/{id}/swap-proposals` and the "Wybierz" accept in "Moje rzeczy"** (`old-owner-list`).
    - Options: A: remove the list UI, keep the endpoint only if the item page reuses it (fix its N+1); B: keep both surfaces.
    - Default: A (clarification 4 assumption, confirm in Phase 5).
11. **Per-entry UI on the item page** (`owner-list-ui`).
    - Options: A: each entry shows the offered item's photo/name/condition/context with "Zobacz" link, "Przyjmij" and "Odrzuć" (ConfirmDeleteDialog), and accept reuses `SwapAcceptSuccessSheet`; B: link-only list with the decision on a separate screen.
    - Default: A (clarification 4 assumption).

## Recommendations
- Split `_lock_takeable_preference` into the take guard (unchanged, incl. the legacy-orphan EXISTS) and a propose guard (AVAILABLE, SWAP, per-proposer, offered item without own pending proposals).
- Introduce one helper `_reject_pending_proposals(db, listing_item_id, reason)` used by accept (others), unlist/mode change, and the legacy cleanup script.
- Move the "reserved" derivation to one repository helper returning `(reserved_by, pending_proposals, proposed_by_me)` and reuse it across the search/wants/events/pages/groups ACLs. Search sort order: pending items no longer sorted as reserved.
- Frontend: extend `resolveItemActionsView` with `owner-proposals`, `proposer-pending` and `open` states (table tests incl. stale rows). Replace `PartyReservationActions` with a list component. Add a `withdrawSwapProposal` mutation invalidating the item-actions, reservations, my-items and notifications prefixes.
- Tests:
  - rewrite the 9 listed backend tests;
  - add two-proposer success, duplicate 409, concurrent double accept (one 409), withdraw vs accept, unlist/mode-change auto-reject, an offered item with own proposals 409, and a migration downgrade/upgrade test for 0121;
  - update the ~15 frontend test files.

## Risk Assessment
- **Complexity Risk**: Medium. Small core changes, many consumers.
- **Integration Risk**: High. Public response shapes on search, wants, events, owner pages and term listings, plus the matcher view shared with `src/matcher`. Backend + web + matcher-suite run together.
- **Regression Risk**: Medium-High. Lock order next to `delete_event`, POINTS listing locks and `confirm_transaction`. Ledger legs released on new paths (withdraw, auto-reject).
