# TDD Green Gate

## TL;DR
`tests/test_swap_proposal_unlist.py` was RED in Phase 3 (a proposal stayed PROPOSED after unlist / SWAP→GIFT). It is now GREEN: 4 passed, 2026-12-02T15:13:39Z.

## Key Decisions
- Fix: `set_item_listing_preference` auto-rejects every PROPOSED proposal when leaving SWAP (Group 2).

## Open Questions / Risks
- None.

## Run
`uv run --no-sync python -m pytest tests/test_swap_proposal_unlist.py` (from src/backend) → 4 passed in 18.88s
- original: unlist and SWAP→GIFT (parametrized, 2 cases)
- added: SWAP→SWAP keeps the proposal; SWAP→POINTS rejects with the "właściciel nie wymienia już tej rzeczy" reason
