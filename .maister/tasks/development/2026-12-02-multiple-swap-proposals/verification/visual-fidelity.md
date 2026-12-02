# Visual Fidelity Report

**Mode**: Report-only (does NOT gate completion)
**Comparison**: LLM-judged structural match (not pixel-perfect)
**Source**: analysis/design-context/INDEX.md
**Captured**: verification/screenshots/ (app at 430 px mobile width; mockups rendered to `screenshots/mockup-*.png`)

## TL;DR
The implementation follows the mockups structurally: same sections, same copy and same pill tokens. 7 screens were compared:
- 3 match;
- 4 have minor deviations, and 3 of those were already logged by the implementer;
- none show substantive drift.

The only deviation not logged before is the neutral (not danger-toned) „Odrzuć” on the owner list. The two pill components match, including the token colours.

## Key Decisions
- The mockups use a wide desktop frame; the app was captured at a 430 px mobile width. Layout was judged by order and grouping, not by width.
- Deviations the implementer logged in `implementation/work-log.md` are marked ⚠, not ✗.

## Open Questions / Risks
- **„Zaproponuj zamianę” button.** The other viewer gets the existing „Odbiorę osobiście” / „Wybieram termin” pair instead of one „Zaproponuj zamianę” button (logged). Design should confirm this is acceptable.
- **„Odrzuć” colour.** The owner-list „Odrzuć” is neutral ghost while the mockup draws a danger outline. Design should confirm which one is intended.

## Summary
- Total screens compared: 7 (plus 2 components)
- Match (✓): 3
- Minor deviation (⚠): 4
- Substantive drift (✗): 0

## Per-Screen Comparison

### screen:owner-proposal-list (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/strona-rzeczy-w-a-ciciel-lista-propozycji.html (`screenshots/mockup-strona-rzeczy-w-a-ciciel-lista-propozycji.png`)
- Screenshot: verification/screenshots/13-a-owner-proposal-list.png
- **Matches the mockup:**
  - Layout: pills under the photo („Chcę się zamienić”, „2 propozycje zamiany”), then the card „Propozycje zamiany (N)”.
  - Field order: offered item name (underlined link) → „{proposer} · {context}” → Przyjmij (filled primary) / Odrzuć; footnote under the list for N>1, hidden for N=1 (`screenshots/17-a-after-reject.png`).
- **Deviations:**
  - „Odrzuć” is a neutral ghost button; the mockup has a red/danger outline (new, Cosmetic).
  - The owner has no „Napisz na czacie” button under the list (logged known deviation).
- Recommendation: decide on the danger tone; nothing blocking.

### screen:reject-confirm (✓ Match)
- Mockup: analysis/design-context/mockups/odrzucenie-propozycji-potwierdzenie.html (`screenshots/mockup-odrzucenie-propozycji-potwierdzenie.png`)
- Screenshot: verification/screenshots/16-a-reject-confirm-dialog.png
- Title, body („E2E Swap C 1202A proponuje „Książka E2E C 1202a”. Osoba proponująca zamianę dostanie powiadomienie, a jej rzecz się odblokuje.”) and Anuluj / danger Odrzuć all match. The dialog is centred and the buttons are full width on mobile.

### screen:proposer-withdraw (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/strona-rzeczy-osoba-proponuj-ca-wycofaj.html (`screenshots/mockup-strona-rzeczy-osoba-proponuj-ca-wycofaj.png`)
- Screenshot: verification/screenshots/07-c-proposer-card-2-proposals.png
- **Matches the mockup:**
  - Header pills: „Chcę się zamienić”, „Twoja propozycja”, „2 propozycje zamiany”.
  - Card „Twoja propozycja”: „Oferujesz {linked item} · odbiór osobisty”, the hint „Czekasz na odpowiedź … Możesz napisać na czacie.”, then „Wycofaj propozycję”.
  - The chat button stays below the card.
- **Deviation:** „Wycofaj propozycję” is a neutral ghost button instead of the mockup's red outline (logged known deviation).

### screen:withdraw-confirm (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/wycofanie-propozycji-potwierdzenie.html (`screenshots/mockup-wycofanie-propozycji-potwierdzenie.png`)
- Screenshots: verification/screenshots/24-c-item-page-withdraw-confirm.png (item page), verification/screenshots/21-c-withdraw-confirm-dialog.png („Moje rezerwacje”)
- **Item page: matches.** Body „Twoja rzecz „Książka E2E C 1202a” znów będzie dostępna. E2E Swap Owner 1202A dostanie powiadomienie.”
- **„Moje rezerwacje”: deviation.** The body omits the offered item's name („Twoja rzecz znów będzie dostępna. …”); this is a logged known deviation.

### screen:other-viewer-available (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/widok-innej-osoby-rzecz-dost-pna-z-propozycjami.html (`screenshots/mockup-widok-innej-osoby-rzecz-dost-pna-z-propozycjami.png`)
- Screenshot: verification/screenshots/06-c-other-viewer-1-proposal.png
- **Matches the mockup:**
  - Count pill „1 propozycja zamiany” in the header; the item stays „Dostępna”.
  - Hint „Dostępna · inni też zaproponowali zamianę — właściciel wybierze jedną.”
  - The actions stay active.
- **Deviation:** the existing „Odbiorę osobiście” / „Wybieram termin” flow replaces the single „Zaproponuj zamianę” button (logged known deviation).

### screen:my-items-tile (✓ Match)
- Mockup: analysis/design-context/mockups/moje-rzeczy-kafel-masz-n-propozycji.html (`screenshots/mockup-moje-rzeczy-kafel-masz-n-propozycji.png`)
- Screenshot: verification/screenshots/15-a-my-items-tile-pill.png
- The orange pill „Masz 2 propozycje” sits at the bottom-left of the tile photo and links to the item page. The tile `aria-label` reads „…, masz 2 propozycje zamiany”, and the settings sheet no longer lists proposals.
- The extra „›” chevron on the pill is a negligible difference.

### screen:list-badges (✓ Match)
- Mockup: analysis/design-context/mockups/listy-etykieta-n-propozycji-zamiany.html (`screenshots/mockup-listy-etykieta-n-propozycji-zamiany.png`)
- Screenshots: verification/screenshots/27-b-search-pills.png, verification/screenshots/26-b-owner-items-list-pills.png, verification/screenshots/26-anon-owner-items-list-pills.png
- **Pills match the mockup:**
  - „Twoja propozycja” (primary-soft) comes before „2 propozycje zamiany” (teal-soft).
  - Anonymous viewers see the count pill only.
  - The tile is not dimmed.
- The search results use the app's existing tile grid, not the mockup's row list. That is the existing card layout, so the pills sit under the title.
- A real reservation keeps „Zarezerwowana · przez X” (`screenshots/30-a-item-after-accept.png`).

### component:proposals-count-pill / component:proposed-by-me-pill (✓ Match)
- Same token colours and copy as the mockup, also reused in the item header (`screenshots/05-b-proposer-card.png`).
