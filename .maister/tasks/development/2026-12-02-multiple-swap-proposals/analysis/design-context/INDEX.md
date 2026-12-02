# Design Context Index

## TL;DR
Seven HTML mockups:
- the owner's proposal list on the item page, with its reject confirmation;
- the proposer's "Wycofaj", with its confirmation;
- another viewer still able to propose;
- the "Masz N propozycji" tile in "Moje rzeczy";
- the "N propozycji zamiany" list pill.

| ID | Type | Source | Description |
|----|------|--------|-------------|
| screen:owner-proposal-list | screen | analysis/design-context/mockups/strona-rzeczy-w-a-ciciel-lista-propozycji.html | Item page, owner: "Propozycje zamiany (N)". Each entry is the offered item's name linked to its page, plus who/where, Przyjmij and Odrzuć, and the auto-reject footnote |
| screen:reject-confirm | screen | analysis/design-context/mockups/odrzucenie-propozycji-potwierdzenie.html | ConfirmDeleteDialog "Odrzucić propozycję zamiany?" |
| screen:proposer-withdraw | screen | analysis/design-context/mockups/strona-rzeczy-osoba-proponuj-ca-wycofaj.html | Item page, proposer: "Twoja propozycja", the offered item linked, "Czekasz na odpowiedź …", "Wycofaj propozycję" |
| screen:withdraw-confirm | screen | analysis/design-context/mockups/wycofanie-propozycji-potwierdzenie.html | ConfirmDeleteDialog "Wycofać propozycję zamiany?" |
| screen:other-viewer-available | screen | analysis/design-context/mockups/widok-innej-osoby-rzecz-dost-pna-z-propozycjami.html | Item page, other viewer: still available, the "2 propozycje zamiany" pill, active "Zaproponuj zamianę" |
| screen:my-items-tile | screen | analysis/design-context/mockups/moje-rzeczy-kafel-masz-n-propozycji.html | "Moje rzeczy" tiles: the "Masz N propozycji" pill linking to the owner's item page |
| screen:list-badges | screen | analysis/design-context/mockups/listy-etykieta-n-propozycji-zamiany.html | List cards (search/term/owner): the "N propozycji zamiany" pill and "Twoja propozycja"; a real reservation stays "Zarezerwowana · przez X" |
| component:proposals-count-pill | component | analysis/design-context/mockups/listy-etykieta-n-propozycji-zamiany.html | Teal-soft count pill in ItemTileBadges (replaces the reserver pill for proposals) |
| component:proposed-by-me-pill | component | analysis/design-context/mockups/listy-etykieta-n-propozycji-zamiany.html | Primary-soft "Twoja propozycja" pill |
