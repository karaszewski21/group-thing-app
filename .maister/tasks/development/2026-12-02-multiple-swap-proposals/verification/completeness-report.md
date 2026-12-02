# Completeness Report: Multiple swap proposals per listed item

## TL;DR
**Status: passed_with_issues.** All 75 plan steps, plus the 10 group headers, are checked (85/85 `[x]`, 0 unchecked). Spot checks found code for every task group. The code follows the applicable standards. The gaps are in the docs: `architecture.md` still says „seven bell kinds” are mailed (now eight, with `SWAP_WITHDRAWN`), and it never names the withdraw route `POST /api/swap-proposals/{id}/withdraw` or matrix row 88. `INDEX.md` has no 0121 entry and still says „7 mailed bell kinds”. Counts: 0 critical, 3 warning, 4 info. All 3 warnings can be fixed by editing the docs.

## Key Decisions
- The 3 logged UX deviations are treated as **info**, not gaps. They are recorded in `work-log.md` (Groups 8 and 9) and do not break any FR:
  - the withdraw dialog in „Moje rezerwacje” leaves out the offered item's name;
  - the owner has no chat button on the proposal list;
  - another viewer keeps the existing take buttons instead of a single „Zaproponuj zamianę”. Spec FR9 asks only that „the propose action stays active”.
- Unrelated uncommitted edits were ignored: `ScenePicker.tsx`, `SearchView.tsx`, `SceneLibraryView.tsx` and the other scenes files. The tsc error, eslint 40 and 6 vitest failures that `work-log.md` attributes to them are not counted against this task.
- `INDEX.md` drift is a warning, not info. `INDEX.md` says „Always update INDEX.md when … significantly changing documentation”, and earlier features (0113–0120) all have INDEX entries for their runbooks.

## Open Questions / Risks
- The `test_item_featured` lock test is timing-flaky (`work-log.md`, Group 2). It is not caused by this feature, but it may produce noise in CI.
- Full backend run: 2 failures, both known stale tests (owner_items nearest `location_name`, migration 0053 round trip). Group 4 first flagged the owner_items one as suspected pre-existing. The work log treats both as baseline, but neither is confirmed against HEAD in the log.
- The withdraw router calls `term_item_listings.withdraw_swap_proposal` directly, while accept and reject go through the `service.py` facade. The work log records this. Choose one style before more routes are added.

---

## 1. Plan Completion

**Status: complete.** 75/75 steps (85/85 checkboxes including the group headers), 100%.

| Group | Spot-check evidence |
|---|---|
| 1 Schema/0121 | `app/groups/models.py:79` `SwapProposalStatus.WITHDRAWN`; `:545` unique partial index; `app/notifications/models.py:63` `SWAP_WITHDRAWN`; `app/email/rules.py:41` KIND_RULES entry; `alembic/versions/0121_multiple_swap_proposals.py`: upgrade sets `lock_timeout`, replaces the view and creates the index; downgrade maps WITHDRAWN→REJECTED, deletes PENDING/SENDING mail and the bells, drops the index and restores `MATCHABLE_LISTINGS_0101` (spec §6, steps 1–6, in order). Tests: `tests/test_multiple_swap_proposals_migration.py` (4 tests, incl. the downgrade mapping) |
| 2 Write paths | `repository.py:807` `lock_item_listing_preferences` (`ORDER BY item_id FOR UPDATE`), `:1120` `count_pending_proposals_by_listing_item`, `:1191` `lock_pending_swap_proposals_for_listing_item` (`ORDER BY id`, `populate_existing`); `term_item_listings.py:1231` `_reject_pending_proposals`, `:340` auto-reject „właściciel nie wymienia już tej rzeczy”, `:1339` „rzecz trafiła do kogoś innego”, `:1051`/`:1065` FR1 409 copy; `mapped_transaction_conflicts` at 251/359/973/988/1281/1358/1405. Tests: `test_swap_proposal_unlist.py` (3, RED→GREEN in `tdd-green-gate.md`), `test_swap_proposal_concurrency.py` (6) |
| 3 Withdraw | `term_item_listings.py:1391` `withdraw_swap_proposal`; router `groups/router/term_item_listings.py:165`; `authorization_matrix.py:269` row 88 (`EDIT`, `mcp:edit`); `test_swap_proposal_withdraw.py` (7 tests: 403/404/409/race/after unlist/re-propose) |
| 4 List reads | `repository.py:1019` `with_pending_proposals`; no `with_pending_proposer`/`list_listing_item_ids_with_pending_proposal` left in `app/` (only a stale `.pyc` matches); `pending_proposals`/`proposed_by_me` in `wants/schemas.py:94-95`, events, pages, search |
| 5 /actions | New `app/groups/application/swap_offers.py`: batched `IN` lookups for legs, profile names, products and contexts; `count_queries` test at `tests/test_term_item_listings.py:2528` |
| 6 FE types | `api/itemActions.ts:73-77`, `api/termItemListings.ts:48,95` (`WITHDRAWN`, `withdrawSwapProposal`), groups/events/ownerItems/search/reservations/inventories/notifications updated; `useReservationSettlement.ts:34-35,124` (`withdraw`, both keys); `useItemTake.ts:34` filter |
| 7 Pills | `ItemTileBadges.tsx:73,102` (plural count pill, „Twoja propozycja”); props passed through `MatchCard`/`SuggestionCard`/`SimilarCard` (wants meta reuses the `ProductSearchResult` meta type) |
| 8 Item page | New `SwapProposalList.tsx` (footnote :84, reject dialog :94), `MyProposalCard.tsx` (hint :40, withdraw dialog :53); `itemActionsViewState.ts:55,136` `proposed` kind; `ItemPickupActions.tsx:49,120,126,398` (title, success lines, other-viewer hint) |
| 9 Moje rzeczy/rezerwacje | `MyItemsView.tsx:385,501` (aria-label, pill); the `getSwapProposalsForItem` `useEffect` was removed (diff: 18+/134−); `ReservedItemsView.tsx:131` Wycofaj `<button>` sits outside the card `Link`, `:153,157` dialog copy, `:76` success line; `PendingActionsHost.tsx:86,143,209` `openSwapProposals`/`onOpenProposals`/„Zobacz propozycje” |
| 10 Review | `work-log.md`: 5 gap tests added (≤10); full backend 2291 passed / 2 known stale; matcher 125 passed; mypy 15, ruff 31 (below the 34 baseline) |

Missing steps: none. Spot-check issues: none.

## 2. Standards Compliance

**Status: mostly_compliant.** 20 standards checked, 16 applicable, 16 followed in code. The compliance gaps are in the docs (see §3).

| Standard | Applies? | Reasoning / evidence |
|---|---|---|
| global/error-handling.md | ✅ Yes, followed | Propose/accept/reject/withdraw/unlist run inside `mapped_transaction_conflicts` (40P01/40001 → 409); Polish 409s |
| global/validation.md | ✅ Yes, followed | Server re-checks every state under the lock; there are no new numeric inputs |
| global/conventions.md | ✅ Yes, see §3 | Docs updated, but with gaps (§3) |
| global/coding-style.md | ✅ Yes, followed | ruff 31 (below the 34 baseline), descriptive names |
| global/commenting.md | ✅ Yes, followed | Docstrings explain the lock order and invariants; no change-log comments found (`models.py:543` names „migration 0121” as the index's origin, which is acceptable) |
| global/minimal-implementation.md | ✅ Yes, followed | `getSwapProposalsForItem`, the „Wybierz” UI and `can_accept`/`can_reject`/`proposal_id` were removed; `can_withdraw` kept as the spec asks (L4) |
| backend/api.md | ✅ Yes, followed | Plural `/api/swap-proposals/{id}/withdraw`; `SwapProposalResponse.model_validate` in the router mirrors the existing reject route (no storage URLs involved) |
| backend/models.md | ✅ Yes, followed | String-backed enum value; named `uq_` partial index in `__table_args__` |
| backend/queries.md | ✅ Yes, followed | `FOR UPDATE ORDER BY id`/`item_id`; correlated count/EXISTS columns; batched `IN` in `swap_offers.py`; statement count pinned by a test |
| backend/jooq.md | ❌ No | Neither filter-DSL query service was touched |
| backend/migrations.md | ✅ Yes, followed | `lock_timeout`, reversible downgrade with value mapping, round-trip and downgrade tests restoring head, runbook in `architecture.md` |
| backend/security.md | ✅ Yes, followed | Matrix row 88 after row 63, test in `test_authorization_matrix.py`; 404 before 403 (`test_withdrawSwapProposal_unknownId_returns404`, `…notTheProposer_returns403`) |
| backend/plugin-auth.md | ❌ No | No plugin changes |
| backend/time.md | ✅ Yes, followed | Notification text via `clock.fit_notification_message`; `occurs_at` naive Warsaw |
| frontend/css.md | ✅ Yes, followed | Tailwind tokens (`bg-teal-soft`, `bg-primary-soft`, `text-danger`) |
| frontend/components.md | ✅ Yes, followed | `SwapProposalList.tsx` and `MyProposalCard.tsx` export only components (`ProposalContext`, `OfferedItemLink` are components); `Link` from the routing facade; the new `proposed` kind is in `resolveItemActionsView` |
| frontend/accessibility.md | ✅ Yes, followed | `ConfirmDeleteDialog` with Polish labels; Wycofaj outside the `Link` with `aria-label` and `aria-haspopup`; `role="status"` success lines |
| frontend/responsive.md | ⚠️ Marginal | Reuses existing tile and card layouts; no new layout primitives |
| frontend/data-fetching.md | ✅ Yes, followed | The `useEffect` fetch was removed from `MyItemsView`; `withdraw` awaits invalidation of `MY_RESERVATIONS_KEY`/`MY_ITEMS_PAGE_KEY`; settlement callbacks are passed as props (`SwapProposalList` props `onAccept`/`onReject`) |
| testing/backend-testing.md | ✅ Yes, followed | Flat `tests/test_swap_proposal_*.py`, `test_<op>_<scenario>_<expected>` camelCase names, `count_queries`, migration tests restore head |
| testing/frontend-testing.md | ✅ Yes, followed | Typed fixtures extended (no casts, per the work log); `it.each` view-state rows (Group 8) |

## 3. Documentation Completeness

**Status: adequate.**

- `implementation-plan.md`: intact; every step `[x]`.
- `work-log.md`: dated entries for the start, each of the 10 groups and completion. Each entry lists standards, tests and files. Deviations are logged.
- TDD gates: `tdd-red-gate.md` → `tdd-green-gate.md` (4 passed).
- `visual-coverage.md`: all 9 screen/component IDs covered.
- Spec alignment: FR1–FR12 each map to code (§1). Spec §6 migration steps match the file exactly. Spec §7 dev matcher reset is runbook step 6, with presence-only config checks.
- `architecture.md` 0121 runbook (l.1166–1175): covers backend before web, the dev duplicate check, no image-only rollback, the unguarded downgrade from the new image, and the matcher reset. The `matchable_listings` (l.320), concurrency/lock-order (l.221–222), `/actions` (l.226) and reserved-items (l.232) paragraphs are updated.

Gaps:
1. **warning**: `architecture.md:561` still says „Only seven bell kinds are mailed (`KIND_RULES`)” and lists them without `SWAP_WITHDRAWN`. The code now has 8 (`email/rules.py:41`; `test_email_rendering.py` asserts `len(KIND_RULES) == 8`).
2. **warning**: `architecture.md` never names the new route `POST /api/swap-proposals/{id}/withdraw`, matrix row 88 or the `SWAP_WITHDRAWN` bell (recipient, copy, mail category), outside the runbook's passing mention of „the withdraw route”. Other matrix rows are documented by number (e.g. l.552, 569, 610).
3. **warning**: `.maister/docs/INDEX.md` has no mention of 0121, the multiple-proposal model, the withdraw route or row 88. It still says „7 mailed bell kinds in `rules.KIND_RULES`”.
4. **info**: the 3 accepted UX deviations (see Key Decisions) should be carried into the final verification report as known follow-ups.

## Issues

| # | Source | Severity | Description | Location | Fixable | Suggestion |
|---|---|---|---|---|---|---|
| 1 | documentation | warning | Mailed bell kinds still „seven”, `SWAP_WITHDRAWN` missing | `.maister/docs/project/architecture.md:561` | yes | Change to „eight” and add `SWAP_WITHDRAWN` (RESERVATIONS) |
| 2 | documentation | warning | Withdraw route, matrix row 88 and the `SWAP_WITHDRAWN` bell not documented | `architecture.md` (swap/proposal section near l.216–232) | yes | Add one bullet: route, row 88 EDIT/`mcp:edit`, 404→403→409 order, bell to the owner and its mail |
| 3 | documentation | warning | INDEX.md not updated for 0121 | `.maister/docs/INDEX.md` (Architecture summary) | yes | Add a short 0121 clause (several PROPOSED per listing, unique partial index, withdraw row 88, auto-reject on unlist, runbook) and fix „7 mailed” → 8 |
| 4 | plan_completion | info | Withdraw dialog in „Moje rezerwacje” omits the offered item name | `features/items/ReservedItemsView.tsx` | no (needs `offered_product_name` on `MyReservationResponse`) | Follow-up task |
| 5 | plan_completion | info | Owner has no chat button on the proposal list | `features/product/blocks/ItemPickupActions.tsx` | no (UX decision) | Follow-up task |
| 6 | plan_completion | info | Other viewer keeps take buttons instead of a single „Zaproponuj zamianę” | `ItemPickupActions.tsx` `ChooseActions` | no (UX decision) | Follow-up task |
| 7 | standards | info | Withdraw route bypasses the `service.py` facade, unlike accept/reject | `groups/router/term_item_listings.py:169` | yes | Add a `service.withdraw_swap_proposal` re-export, or accept the direct call |
