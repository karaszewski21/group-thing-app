# Spec Audit: Multiple swap proposals per listed item (pre-implementation)

## TL;DR
Verdict: **Mostly Compliant (pass-with-concerns)**. Critical 0, High 2, Medium 3, Low 7.
The spec covers FR1–FR10 and the binding Q&A, its numbering checks out (migration 0121 → down 0120, matrix row 88), and the confirm invariant holds.
Two things must change before planning. First, the shared offer builder is not constant in N as the spec describes it: the organization-prefix lookup runs once per distinct party. Second, the 0121 downgrade is not "harmless": old code fails when it loads `WITHDRAWN` or `SWAP_WITHDRAWN` values.
The lock-order section also claims more than it delivers. One new deadlock cycle exists (it is mapped to 409), and accept after an unlist answers 403.

## Key Decisions
- Graded as pre-implementation. Every claim was checked against `src/backend/app`, `alembic/versions`, `src/matcher` and `src/frontend/src`.
- A deadlock that `mapped_transaction_conflicts` turns into 409 is graded **Medium**, not High. The user's requirement is "409, never 500", and that still holds. What is wrong is the spec's claim that no path reverses the order.
- The downgrade defect is graded **High**, although this is a dev app. The spec says the downgrade is harmless, which is false, the fix costs about three SQL lines, and 0099 is the precedent.
- Stale test references and type fixtures are graded **Medium**. Typed fixtures with removed fields break `tsc`, and the spec requires that baselines do not grow.

## Open Questions / Risks
- When the listing preference is already gone, should accept and reject authorize against the item's owner and answer 409, as withdraw does? Today they answer 403.
- What happens when the proposer unlists the *offered* item, or switches it to GIFT, while it is in a pending proposal? This is a pre-existing gap and the spec does not cover it.
- The GET swap-proposals endpoint is kept but has no frontend caller. Is it kept on purpose for `mcp:read` clients?
- In a dev DB with old orphaned PROPOSED rows, the 0121 unique index can fail if one (listing, proposer) pair has more than one PROPOSED row. Orphans on GIFT/POINTS listings will also show a `pending_proposals` count. The user accepted "no legacy handling", but the runbook should include the duplicate pre-check query.

---

## Verified claims (no finding)
| Claim | Evidence |
|---|---|
| The latest revision is 0120. 0121 with `down_revision="0120"` is correct, and the revision ids are bare numbers | `alembic/versions/0120_user_scene_indexes.py:29-30` |
| The matrix maxes out at row 87, so 88 is next. Rows 62/63 are the template | `app/core/authorization_matrix.py:259-267, 301-302` |
| `KIND_RULES` has 7 entries, so the test becomes 8 | `app/email/rules.py:28-48`; `tests/test_email_rendering.py:52` |
| `WITHDRAWN` (9 chars) fits VARCHAR(20) and `SWAP_WITHDRAWN` (14) fits VARCHAR(30). Neither column has a CHECK | `groups/models.py:575-577`; `notifications/models.py:76-78`; no `ck_swap_proposals*` in `alembic/versions` |
| `CREATE OR REPLACE VIEW` is valid. Dropping the `swap_proposals` term from `greatest()` keeps the type (`timestamp`), and dropping the `WHERE NOT EXISTS` keeps the columns | `0101_want_similar.py:95-137` |
| The 0101 text already starts `CREATE OR REPLACE VIEW`, so a verbatim copy works for the downgrade | `0101_want_similar.py:96` |
| The matcher gates numerically on the revision (≥101), so 0121 passes | `src/matcher/matcher/db.py:20-30` |
| The wants parity test does not read proposals. The matcher tests seed `swap_proposals` but never assert on PROPOSED | `tests/test_wants_visibility_parity.py`; `src/matcher/tests/conftest.py:47` |
| `test_wants_migration.py:300-317` asserts the view's column list. 0121 keeps it unchanged | as cited |
| Every affected public read already sets personalised cache headers, so adding `proposed_by_me` leaks nothing into shared caches | `groups/router/circles.py:180,213,298`; `events/router.py:97`; `pages/router/*`; `search/router/search.py:88`; `groups/router/item_actions.py:29` |
| The frontend wants cards type `meta` as `ProductSearchResult["meta"]`, so adding the fields to both `ProductMeta` and `WantMatchMeta` is required, not redundant | `frontend/src/api/wants.ts:60,74,86` |
| `delete_event` runs inside `mapped_transaction_conflicts` | `events/service.py:270-277` |
| Item soft-delete is refused while a standing listing exists, so it cannot orphan proposals | `inventory/application/inventory_items.py:309-322` |
| `set_item_listing_preference` (plus `list_registered_item`, which only inserts) is the only writer of a listing mode | grep `.mode =` → `term_item_listings.py:287` |
| No query-key import cycle: `useMyReservations` and `useMyItemsPage` do not import `useReservationSettlement` | `hooks/useMyReservations.ts:1-5`; `hooks/useMyItemsPage.ts:1-9` |
| The design tokens `teal-soft`, `primary-soft`, `primary-fg` exist; `pluralPl(n, one, few, many)` exists | `app/globals.css:28,29,45`; `utils/plural.ts` |

### Confirm invariant ("no PROPOSED left at preference delete")
It holds, given the spec's propose guard. `confirm_transaction` (`term_item_listings.py:1368-1417`) deletes the preferences of the legs' items only:
- **Listing X of an accepted swap:** accept rejects every other PROPOSED row under the X preference lock, and the X balance then stays IN_TRANSIT, which blocks new proposals.
- **Offered item Y:**
  - Y is IN_TRANSIT from the moment of propose (`_confirm`, `reservation_transitions.py:57-66`), so nobody can propose for Y afterwards.
  - Proposals against Y that existed earlier are refused by FR1 bullet 4.
  - The propose-for-Y vs offer-Y race is serialized, because propose locks *both* preferences (spec §1 step 3).
- **GIFT/POINTS listing:** it has no proposals, because a mode change auto-rejects them and `set_item_listing_preference` is the only mode writer.

### Deadlock analysis (paths checked)
These pairs have no cycle:
- propose / accept / reject / withdraw / set_pref (prefs taken in `item_id` order, proposals `ORDER BY id`, balance and reservation writes last);
- take POINTS (pref → accounts) vs set_pref;
- confirm/cancel (reservations → accounts → items → prefs) vs every proposal path (disjoint reservation rows: paired vs unpaired legs);
- accept/withdraw/reject vs delete_event.

`create_reservation`, `_confirm` and `_cancel` take no `inventory_items` lock and write only balance and reservation rows (`reservations.py:36-84`, `reservation_transitions.py:57-81`). The single cycle found is M1 below.

---

## High

### H1. The offer builder and `/actions` are not constant in N as specified
- **Spec reference:** Reusable Components ("the per-distinct-party organization prefix … extracted into one shared helper for the swap-offer builder"). New Components ("constant number of statements"). §4 ("statement count stays constant in N"). Testing ("swap-proposals endpoint `count_queries` constant for 1 vs 3 proposals"). Success Criteria.
- **Evidence:**
  - `groups/application/my_reservations.py` `_build_responses` runs one `organizations_acl.get_own_organization(db, party_id)` per distinct owner party, in a `for` loop (`prefixes` block, around lines 143-148).
  - `groups/infrastructure/organizations_acl.py` has only `get_own_organization` (single) and no batched form.
  - `offered_item_path` needs the *offered item owner's* prefix, which is the proposer's. Three proposals from three accounts therefore mean three organization queries.
- **Category:** Incorrect assumption about existing code.
- **Impact:** The spec's own `count_queries` test (1 vs 3 proposals) fails, and `/actions` for an owner grows by one statement per distinct proposer.
- **Recommendation:**
  - Add a batched `get_own_organizations(db, party_ids) -> dict[party_id, Organization]` (one `IN` query) to `organizations_acl`, and use it in the shared helper. `my_reservations` gets the same fix as a side effect.
  - Make the `count_queries` test use distinct proposers.

### H2. The 0121 downgrade is not harmless: old code fails on `WITHDRAWN` and `SWAP_WITHDRAWN`
- **Spec reference:** §6 downgrade ("Unguarded. On a downgrade, rows with status WITHDRAWN stay; old code reads them as 'not PROPOSED', which is harmless.").
- **Evidence:**
  - Both columns are SQLAlchemy `Enum(native_enum=False)` via `_enum_column` (`groups/models.py:575-577`, `notifications/models.py:76-78`). On load, SQLAlchemy raises `LookupError` for a value outside the enum.
  - After `downgrade 0120`, the old image fails as follows:
    - `GET /api/notifications` returns 500 for every owner who holds a `SWAP_WITHDRAWN` bell;
    - `get_swap_proposal` / `lock_swap_proposal` on a withdrawn id returns 500 instead of 409;
    - unsent `email_messages` with `notification_kind='SWAP_WITHDRAWN'` hit `KeyError` in `rendering.py:70` (`KIND_RULES[kind]`).
  - Precedent: 0099's downgrade does `DELETE FROM notifications WHERE kind IN (...)` (`0099_wants.py:405`).
- **Category:** Incorrect assumption / Unimplementable as written (downgrade contract).
- **Recommendation:** In `downgrade()`, before the view and the index:
  1. `UPDATE swap_proposals SET status='REJECTED' WHERE status='WITHDRAWN'`;
  2. `DELETE FROM notifications WHERE kind='SWAP_WITHDRAWN'`;
  3. delete or expire the unsent `email_messages` rows of that kind.

  Then extend the migration test: seed one WITHDRAWN row plus one bell, downgrade, and assert they are gone or mapped. Rewrite the docstring and the runbook line.

## Medium

### M1. The lock order is stated as universal, but one new path reverses it (deadlock → 409)
- **Spec reference:** Key Decisions lock order ("2. owner point accounts … 6. reservation and balance rows … never reverses two of them"). §1 `set_item_listing_preference` ("Its existing order (owner accounts → item → preference) is kept"); `delete_event` "stays compatible".
- **Evidence:** the cycle between the two paths:

  | Step | `set_item_listing_preference` (SWAP → POINTS) | `delete_event(E)` |
  |---|---|---|
  | 1 | locks the owner O's PARTY account (`term_item_listings.py:242-246`, `points/application/purchases.py:76-82`) | takes the event `FOR UPDATE` |
  | 2 | locks item X, then the X preference | locks the event's proposals `FOR UPDATE ORDER BY id` (`event_reservations.py:45-60`) |
  | 3 | new: X's proposals `FOR UPDATE` | the event's reservations `FOR UPDATE` |
  | 4 | — | **the buyers' PARTY+HELD accounts** (`reservation_transitions.py:123-158`, `purchases.py:189-204`) |

  - If O is a POINTS buyer in event E, and X has a proposal in E's context, `set_pref` holds O's account and waits on the proposal row. `delete_event` holds the proposal and waits on O's account. Postgres raises 40P01, and both paths map it to a 409.
  - The spec's own order (accounts at step 2, reservations at step 6) also contradicts the settling paths' documented order: reservation → accounts (confirm `term_item_listings.py:1392-1396`; `_release` docstring `reservation_transitions.py:73-80`).
- **Category:** Contradictory, or incorrect claim.
- **Recommendation:** Rewrite the Key Decision.
  - State the order per path family. Proposal paths: event → prefs → proposals → legs. Settling paths: reservations → accounts → items → prefs.
  - List the one known `set_pref` (→POINTS) × `delete_event` cycle as an accepted, rare risk that is mapped to 409. A rough test is enough; no code change is needed.

### M2. Accept and reject after a completed unlist answer 403, not 409
- **Spec reference:** §1 accept step 1 ("preference (403 if it is missing or the caller is not its owner)") and §1 reject. Self-warning (b).
- **Evidence:**
  - Today `accept_swap_proposal` and `reject_swap_proposal` both 403 when the preference is missing (`term_item_listings.py:1156-1158, 1257-1259`).
  - After this change an unlist deletes the preference *and* rejects the proposals. An owner who acts from a stale list (the item page, or an e-mail link) then gets "access denied" for their own item.
  - Withdraw (§1 step 6) already falls back to the item's owning inventory, but accept and reject do not.
  - The concurrency test "accept vs unlist → 409" passes only when the unlocked read runs before the unlist commits.
- **Category:** Ambiguous / inconsistent error semantics.
- **Recommendation:** When the preference is missing, authorize accept and reject against the listing item's owning inventory, as withdraw does, then return 409 "Ta rzecz nie jest już wystawiona do zamiany" (or "Ta propozycja została już rozstrzygnięta"). Add a sequential test besides the race test.

### M3. The test-impact list misses semantic and typed-fixture breakages
- **Spec reference:** Implementation Guidance → tests to change.
- **Evidence (not listed, or listed only as "key-set" updates):**
  - `tests/test_item_visibility.py:426-427` asserts the proposer's `party_reservation.proposal_id` and `reservation.by_me is True`. Both change semantically: `party_reservation` becomes null, `reservation` becomes null, and `my_proposal` is new.
  - `tests/test_party_reservation_actions.py`: `_flags` is a 4-tuple that includes accept/reject (around line 125), used across the file, not only at l.129.
  - The frontend typed fixtures that still carry `can_accept`/`can_reject`/`proposal_id` will fail `tsc`: `src/test/ItemEditView.test.tsx:399`, `src/test/ssrSafety.test.tsx:510`.
  - The frontend `NotificationKind` parity test, `src/test/MyItemsViewCategory.test.tsx:527-545`, must go from 13 to 14 with `SWAP_WITHDRAWN`. The spec lists that file only for "fixture factories".
- **Category:** Missing requirement (test plan).
- **Recommendation:** Add these to the plan. The FR10 parity test needs an explicit step.

## Low

### L1. The 0121 index assumes no duplicate pairs; legacy orphans will show counts
The non-`CONCURRENTLY` index (§6) is justified by "R9 guaranteed at most one PROPOSED per listing". Proposals from before R9 (see the old comment at `term_item_listings.py:1217-1221`) may violate that in a dev DB. Orphaned PROPOSED rows on GIFT/POINTS listings, the bug this task fixes, will also show `pending_proposals > 0`. The user accepted "no legacy handling".
**Recommendation:** Add a read-only pre-check to the runbook: `SELECT listing_item_id, proposer_party_id, count(*) FROM swap_proposals WHERE status='PROPOSED' GROUP BY 1,2 HAVING count(*)>1`.

### L2. Owner pages: the wording leaves open whether the viewer is passed
§4 lists `owner_pages.py::listed_items(viewer_party_id=None)` under "Callers pass the viewer". `_list_owner_items` already has a `viewer_party_id` (`pages/application/owner_pages.py:80-91`) and must pass it, or `proposed_by_me` is always false on the owner, organization and profile pages. Only `organization_page.py:68` (counts) should pass none.
**Recommendation:** Say so explicitly.

### L3. Changing the offered item's mode during a pending proposal is not covered
`set_item_listing_preference` needs no AVAILABLE balance (`term_item_listings.py:230-231`). A proposer can unlist the offered item Y, or switch it to GIFT, while it is offered, and the proposal stays acceptable. This is pre-existing behaviour.
**Recommendation:** Clarify whether it is intended, or list it under Out of Scope.

### L4. Small shape loose ends
- After the change `ItemPartyReservationResponse.reservation_id` is always set. The spec does not say whether the type becomes non-nullable (backend and `api/itemActions.ts`).
- `ItemMyProposalResponse.can_withdraw` is always true, because `my_proposal` exists only for PROPOSED rows. FR8 asks for it, so keep it, but document that it is constant today.

### L5. The GET swap-proposals endpoint is kept with no frontend caller
Self-warning (a). It is defensible as an `mcp:read` surface (row 57 `("READ","mcp:read")`, `authorization_matrix.py:256`), but it sits in tension with `minimal-implementation.md`. Q20 assumed the item page would call it.
**Recommendation:** Record the reason (MCP or OAuth consumers) in the spec.

### L6. UI copy gaps
- No success feedback (toast or status text) is specified after withdraw on the item page or in "Moje rezerwacje", or after reject on the item page.
- The "Moje rzeczy" tile `aria-label` suffix is written with an ellipsis (", masz N propozycji…"). Give the exact Polish string and its plural forms.

### L7. Rename leftovers
`PendingActionsHost` passes `onOpenMyItems` to `NotificationActionSheet` (`PendingActionsHost.tsx:143`). The spec renames only `openSwapProposalsOnMyItems`. Rename the prop and the "Moje rzeczy" doc comment in `pendingActions.ts:16-20` as well.

---

## Requirements coverage
| Req | Covered | Notes |
|---|---|---|
| FR1 propose rules + 409 copy | Yes | Locking both preferences in `item_id` order closes the offer-X vs propose-for-X race |
| FR2 takes unchanged | Yes | The proposal check is dropped from `_lock_takeable_preference` |
| FR3 accept + auto-reject, races | Yes | See M2 for sequential accept-after-unlist |
| FR4 reject | Yes | M2 |
| FR5 withdraw route, row 88, bell + mail | Yes | Withdraw takes no event lock; this is fine, it creates nothing in a context |
| FR6 auto-reject on unlist or mode change | Yes | The TDD test `test_swap_proposal_unlist.py` matches §1 |
| FR6 "confirm residue" question | Resolved | The invariant holds (see above) |
| FR7 read model | Yes | `_takeable_preferences`, `_is_reserved`, search, wants, events, pages, view |
| FR8 `/actions` | Yes | H1 for the statement count |
| FR9 UI | Yes | 7 mockups mapped; L6 |
| FR10 notification parity | Partly | The test step is missing (M3) |
| Schema 0121 | Yes | H2 for the downgrade |

## Standards compliance
- `migrations.md`:
  - `lock_timeout`, the reversible view and the round-trip test are present.
  - The downgrade is incomplete (H2).
  - A non-concurrent index is acceptable for a small table, but the runbook should include the pre-check (L1).
- `queries.md`: correlated columns keep the statement budgets of the list reads, but not of the offer builder (H1).
- `error-handling.md`: every new or changed write sits inside `mapped_transaction_conflicts`, so deadlocks become 409 (M1).
- `security.md`: row 88 with `("EDIT","mcp:edit")` matches rows 62/63, and 404 comes before 403.
- `backend-testing.md`: exact key sets, deterministic races and the restore-head-in-`finally` rule are all present.
- `frontend` standards: view state in `resolveItemActionsView`, `ConfirmDeleteDialog`, and buttons outside links are all present. No new query-key cycle.

## Recommendations (ordered)
1. H1: add a batched organization-by-party lookup and use it in the shared offer helper. Make the `count_queries` test use distinct proposers.
2. H2: map `WITHDRAWN` → `REJECTED`, delete `SWAP_WITHDRAWN` notifications and their pending mail in the 0121 downgrade, and test it.
3. M2: fall back to the item's owner when the preference is missing in accept and reject, and return 409.
4. M1: rewrite the lock-order Key Decision per path family and record the one accepted cycle.
5. M3: add the missing test and fixture updates, including the 13→14 NotificationKind parity test.
6. L1–L7: runbook pre-check, explicit viewer passing, scope notes, copy and renames.
