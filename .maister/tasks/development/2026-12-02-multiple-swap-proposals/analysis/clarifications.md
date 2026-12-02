# Clarifications (Phase 1)

## TL;DR
Items with pending proposals stay visible and offerable, shown as "N propozycji zamiany". Proposers can withdraw. Unlisting the item or changing its mode auto-rejects pending proposals. The owner chooses on the item page, from a list that links to each offered item. The "Moje rzeczy" tile shows "Masz N propozycji" and links to the owner's item page.

## Key Decisions
- Visibility: an item with pending proposals stays on browse, search and "Szukam" matches as available, labelled "N propozycji zamiany". The matcher view `matchable_listings` must be recreated by a migration.
- Withdraw: the proposer gets a "Wycofaj" action on the item page and in "Moje rezerwacje". Their offered item is released and the owner is notified.
- Unlist or mode change: every pending proposal is auto-rejected, each offered item is released, and each proposer is notified.
- Owner choice: the item page shows the owner a list of every proposal. Each entry links to the offered item's page, so the owner looks at the item, not just its name. The "Moje rzeczy" tile shows "Masz N propozycji". Clicking it opens the owner's item page, not the old "Wybierz" list in the settings sheet.

## Open Questions / Risks
- Assumed: accept/reject buttons sit on each entry of the item-page list. Confirm in Phase 5.
- Assumed: the "Wybierz" offer list in the "Moje rzeczy" settings sheet is replaced by the link to the item page. Confirm in Phase 5.

## Q&A (user answers, Polish, 2026-12-02)
1. Visibility of an item that already has a proposal → "Widoczna, „N propozycji” (Rekomendowane)".
2. Proposer withdraw → "Tak, przycisk „Wycofaj” (Rekomendowane)".
3. Unlist / mode change with pending proposals → "Odrzuć wszystkie automatycznie (Rekomendowane)".
4. Where the owner chooses → own answer (verbatim): "Strona rzeczy - wlascicel widze propzycje liste - lista ma linki do rzeczy propnowachych - żebyh sobie przejrzal co to jest - nie na samych nazwach. Moje rzeczy - na kaflu masz „Masz N propozycji" i jak klik to linkuje to rzczy wlasicila".
