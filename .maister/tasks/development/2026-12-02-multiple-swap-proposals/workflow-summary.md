# Workflow Summary: multiple swap proposals per item

## TL;DR
Done (2026-12-02T18:20:03Z). Several accounts can each hold one pending SWAP proposal for the same item, and the owner picks one on the item page.
- Proposers can withdraw. Unlisting the item, or switching it away from SWAP, auto-rejects all pending proposals.
- Pending proposals no longer count as "reserved". Lists show "N propozycji zamiany", and "Moje rzeczy" shows "Masz N propozycji".
- Verification: passed with issues after one fix cycle; no critical issues.
- E2E: 10 scenarios, 8 pass and 2 pass with caveats.
- Nothing is committed.

## Key Decisions
- One PROPOSED proposal per (item, proposer): an app check plus the unique partial index from 0121.
- WITHDRAWN status; SWAP_WITHDRAWN bell and mail; withdraw route on matrix row 88.
- One lock order per path family. The item lock is FOR NO KEY UPDATE. Every write runs in mapped_transaction_conflicts, so a race answers 409.
- Owner bells for resolved proposals are marked read. Pending prompts are grouped per item.
- Dev only: no legacy-data handling; the matcher was reset.

## Open Questions / Risks
- Not checked in the browser: the term/event swap success sheet and the term-list pill, because no shared term existed.
- `delete_event` does not mark the owner's SWAP_PROPOSED bells read. Accepted, since prompts are grouped per item.
- The user's unrelated uncommitted edits block `next build` and fail 8 vitest tests: SceneLibraryView (`viewPath`, „‹ Konto” link), ScenePicker, SearchView.

## Phases
All 14 resolved. Phases 1–13 are done, including TDD red/green, mockups, spec audit and E2E; this summary is Phase 14.

## Tests
- Backend: 2296 passed, 2 known stale failures. Matcher: 125 passed. mypy 15 / ruff 31, both unchanged.
- Vitest: 28 baseline failures, plus 8 from the unrelated edits. MyItemsViewCategory now passes (20 earlier failures fixed).

## Follow-ups (not done)
- W3: the per-proposal statements in `_reject_pending_proposals` under locks could be batched.
- On the offered item, the owner sees „Zarezerwowana · przez Ciebie” instead of „Zaproponowana do zamiany” (this predates the feature).
- „Odrzuć” should get a red outline as in the mockup.
- Straight quotes in the SWAP_PROPOSED and SWAP_REJECTED bells (`term_item_listings.py:1118`, `:1404`).
- The „Moje rezerwacje” withdraw dialog has no offered item name: needs `offered_product_name` on MyReservationResponse.
- No owner chat button on the proposal list; no single „Zaproponuj zamianę” button.
- „odpowiedź Anna”: genitive case. `can_withdraw` is a constant.
- Proposals never expire after the term starts (out of scope). No rate limit on propose/withdraw.
- Candidate standards (await approval):
  - derive fixture lists from a tsc run;
  - test view rows via pg_get_viewdef;
  - one PERSONAL inventory per user in test helpers;
  - FOR NO KEY UPDATE for any row referenced by FKs from hot inserts (`inventory_items`).

## Dev environment changes made
- Dev DB migrated to 0121.
- Docker `backend` container stopped; a local uvicorn with the new code serves :8080.
- `next dev` running on :5173.
- Matcher: 7 ACTIVE wants re-flagged; the matcher was restarted.
- Images not rebuilt: `docker compose build backend web` before going back to the containers.
- Throwaway accounts e2e-swap-{owner,b,c}-1202a@example.com and their items remain in the dev DB.

## Deploy
Runbook 0121 in `.maister/docs/project/architecture.md`:
1. `pg_dump` first.
2. Backend before web.
3. No image-only rollback.
4. Lossy downgrade to 0120.
5. Matcher reset.

`git add` the new untracked files before building.
