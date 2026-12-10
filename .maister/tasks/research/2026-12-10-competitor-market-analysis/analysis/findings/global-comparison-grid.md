# Konkurencja globalna: macierz D1–D14 i najbliżsi konkurenci

## TL;DR
- Nie znaleziono globalnej aplikacji, która łączy wszystkie nasze elementy: Kręgi + cykliczne terminy z frekwencją + wydarzenia z rezerwacją rzeczy + GIFT/SWAP/POINTS + dopasowanie „Szukam” + konta Organizacji.
- Najbliżsi (częściowe pokrycie): **Buy Nothing** (prywatne kręgi + oddawanie, freemium), **The Swap Club Amsterdam** (cykliczne wydarzenia + portfel punktów, offline), **Swapping Chain** (grupy + swap meety + opłata organizatora, mała skala), **Freecycle Friends Circles**, oraz **Heylo/Spond/Meetup** dla warstwy grup i terminów.
- Odpowiedź na pytanie „czy jest bardzo podobna aplikacja” (rynek globalny): **nie** — są aplikacje pokrywające 3–5 z 14 wymiarów, żadna nie łączy warstwy rzeczy z warstwą spotkań.

## Key Decisions
- Wiersz „My” wpisany na podstawie opisu zadania i INDEX.md; synteza powinna go zweryfikować z plikami `product-*`.
- Oznaczenia: T = tak, C = częściowo, N = nie, ? = nie zweryfikowano.

## Open Questions / Risks
- Oceny „częściowo” są uproszczeniem; szczegóły i źródła w plikach `global-gift-and-swap-apps.md`, `global-points-and-currency-models.md`, `global-events-and-community-platforms.md`.

---

| Podmiot | D1 GIFT | D2 SWAP | D3 Punkty | D4 Reputacja | D5 Grupy | D6 Terminy cykliczne | D7 Wydarzenia | D8 Organizacje | D9 Szukam | D10 Lokalność | D11 Monetyzacja | D12 Kategorie | D13 Skala/status | D14 Kanał | Podobieństwo |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **My (gooo.pl)** | T | T | T (niewymienialne) | T | T (Kręgi) | T (frekwencja, płatne terminy) | T (rezerwacja rzeczy) | T (subdomeny, statystyki, plany) | T (lexical + semantyczne) | T (TERYT, promień) | plany Organizacji, link do płatności | wszystkie | PL, w budowie | web | — |
| Buy Nothing | T | N | N | C | T (prywatne w subskrypcji) | N | N | N | C (Ask) | T | subskrypcja | wszystkie | 13–14 mln, aktywna | app+web+FB | średnio-wysokie |
| Freecycle | T | N | N | N | T (+Friends Circles) | N | N | N | C (Wanted) | T | darowizny | wszystkie | ~11–12 mln | web+app | średnie |
| Freegle | T | N | N | N | T | N | N | C (B2G) | C | T | darowizny, gminy | wszystkie | UK, 3,3–4,5 mln | web+app | niskie-średnie |
| Trash Nothing | T | N | N | C | T | N | C (lista wydarzeń) | N | C (Requests) | T | reklamy+wpłaty | wszystkie | globalnie | web+app | średnie |
| Olio | T | N | N | C | N | N | N | C (B2B) | T (Wanted) | T | subskrypcja+B2B | żywność+rzeczy | 5–10 mln, restrukturyzacja | app | niskie-średnie |
| Geev | T | N | T (banany) | C | N | N | N | N | C | T | subskrypcja+mikropłatności | rzeczy+żywność | FR | app | średnie (D3) |
| Nextdoor | T | N | N | N | T | N | C | C (firmy) | N | T | reklamy | wszystkie | 21 mln WAU | app+web | niskie |
| FB Marketplace/Groups | T | C | N | N | T | N | T (bez rezerwacji) | C (strony) | N | T | reklamy | wszystkie | ~1,1 mld (szac.) | FB | substytut |
| Gumtree Freebies | T | N | N | N | N | N | N | N | N | T | ogłoszenia | wszystkie | UK | web+app | niskie |
| Vinted | N | C (?) | N | T (oceny) | N | N | N | C (Pro) | N | N (wysyłka) | prowizja kupującego | odzież+ | 25 krajów, 1,1 mld EUR | app+web | niskie |
| Depop | N | N | N | T | N | N | N | N | N | N | prowizja | odzież | 7 mln kupujących | app | niskie |
| Nuw | N | T (monety) | T | N | N | N | N | N | N | C | opłata za wymianę | odzież | IE/UK, ? | app | niskie-średnie |
| Communitique | N | T | N | T (score, ranking) | C | N | N | N | N | T | brak | odzież | USA, mała | iOS | niskie-średnie |
| Swapping Chain | N | T | N | N | T | N | T (swap meet) | C (organizator grupy) | N | C | opłata za wymianę dla organizatora | wszystkie | AU, ? (404) | app | średnie-wysokie (koncepcja) |
| The Swap Club (AMS) | N | T (przez punkty) | T (portfel QR) | N | N | T (2–6/mies.) | T | T (organizator) | N | T (Amsterdam) | bilety | odzież, dziecięce | lokalnie, aktywna | Luma/Eventbrite + QR | średnio-wysokie (offline) |
| Global Fashion Exchange | N | T (kredyty) | T | N | N | N | T | T | N | C | darmowe/bilety | odzież | 300+ wydarzeń (dekl.) | offline | średnie |
| Swap Society | N | T | T (SwapCoin) | N | N | N | C | N | N | N (wysyłka) | subskrypcja + opłata | odzież | USA, ? | web | niskie |
| Library of Things | N | N | N | N | N | N | C | T (gminy) | N | T | wypożyczenie + B2G | narzędzia | 17–20+ lok. Londyn | web+kioski | niskie |
| Peerby | N | N | N | C | N | N | N | N | N | T | wynajem | narzędzia | NL, ? | app | niskie |
| Meetup | N | N | N | N | T | T | T | C (Pro) | N | T | subskrypcja organizatora | — | globalnie | app+web | średnie (warstwa spotkań) |
| Heylo | N | N | N | N | T | T | T | C | N | C | prowizja + plany | — | USA | app+web+e-mail | średnie (warstwa spotkań) |
| Spond | N | N | N | N | T | T (frekwencja) | T | C (Spond Club) | N | N | prowizja od płatności + marki | — | 1,4 mln/mies. UK | app | średnie (warstwa spotkań) |
| Eventbrite / Luma | N | N | N | N | N | C | T | C | N | C | prowizja od biletów | — | globalnie | web+app | niskie |
| Poshmark Parties | N | N | N | T | N | T (4×/dzień, wirtualne) | T (wirtualne) | N | N | N | prowizja | odzież+ | USA | app | niskie (wzorzec) |

### Wymiary, w których nie znaleziono globalnego odpowiednika
- **Rezerwacja konkretnej rzeczy „na” termin lub wydarzenie** (odbiór na spotkaniu) — brak; organizatorzy swap party robią to na papierze/QR.
- **Punkty za frekwencję** na spotkaniach — brak.
- **Semantyczne dopasowanie „Szukam” do ofert** — konkurenci mają co najwyżej posty Wanted/Ask bez automatycznego dopasowania (nie znaleziono dowodu na dopasowanie u Olio/Buy Nothing/Freecycle).
- **Konto Organizacji ze stroną, subdomeną i statystykami przekazań** — występuje tylko w platformach wydarzeń (bez rzeczy) lub B2B (Library of Things, Olio FWH).

### Gdzie globalna konkurencja jest lepsza
- Skala i efekt sieci (Buy Nothing, Freecycle, FB).
- Natywne aplikacje mobilne (prawie wszyscy).
- Płatności w platformie (Heylo, Spond, Eventbrite) vs nasz zewnętrzny link do płatności.
- Hybryda z FB (Buy Nothing) ułatwiająca start.
- Model wolontariuszy-moderatorów (Freecycle, Freegle) skalujący moderację tanio.
