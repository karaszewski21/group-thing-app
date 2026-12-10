# Konkurencja globalna: punkty, kredyty i waluty wewnętrzne

## TL;DR
- Waluty wewnętrzne w wymianie rzeczy występują w trzech odmianach: (1) **kredyty za oddane rzeczy w aplikacji** (Nuw, Swap Society, Listia, Yerdle, Swopster, Swapila, Fraded), (2) **tokeny/punkty na fizycznym wydarzeniu** (Global Fashion Exchange, The Swap Club Amsterdam, swap party na Luma), (3) **limit popytu** (Geev „banany”).
- Najbliżej naszych POINTS jest **The Swap Club (Amsterdam)**: cyfrowy portfel punktów z QR, punkty nadawane za przyniesione rzeczy na cyklicznych wydarzeniach, przechodzące na kolejne edycje — ale bez aplikacji z ofertami przed wydarzeniem.
- Historia ostrzega: waluta wymienialna/kryptowalutowa niszczy społeczność (Bunz BTZ 2018–2020, Listia XNK), a inflacja kredytów (Listia) i brak przychodu (Yerdle C2C) kończą się pivotem. Nasz model (punkty niewymienialne na pieniądze, emisja z reguł, HOLD/SALE, limity par) jest bezpieczniejszy.

## Key Decisions
- Porównanie z naszym modelem oparte na opisie z zadania i INDEX.md (punkty za oddawanie i frekwencję, oferty POINTS z ceną w widełkach, reputacja = suma GIVE_FREE); weryfikację w kodzie robi gatherer `product`.
- Tokeny kryptowalutowe traktowane jako antywzorzec, nie kierunek.

## Open Questions / Risks
- Aktualność Nuw (2023) i Swap Society (źródła 2022–2023) — nie potwierdzono działania w 2026.
- Ceny biletów The Swap Club nie znalezione.

---

### Porównanie modeli walut
| Podmiot | Jak się zdobywa | Na co się wydaje | Opłaty | Wymienialność na pieniądze | Status |
|---|---|---|---|---|---|
| Nuw (IE/UK) | wrzucenie rzeczy → moneta srebrna (fast fashion) lub złota (lepsze) | 1 moneta = 1 rzecz | ~0,99 EUR/1 USD opłaty serwisowej + wysyłka | nie | niezweryfikowany 2026 |
| Swap Society (USA, 2017) | wysłanie ubrań → wycena w „SwapCoin” | zamówienia z katalogu | subskrypcja 20–30 USD/mies. + 4,99–5,99 USD/zamówienie | nie | niezweryfikowany 2026 |
| The Swap Club (Amsterdam) | do 10 rzeczy oceniane na miejscu → punkty w portfelu z QR | „zakupy” na wydarzeniu; punkty nie wygasają | bilety (cena nieznana) | nie | aktywny (wydarzenia na Luma/Eventbrite) |
| Global Fashion Exchange | 1 przyjęta rzecz = 1 kredyt/bilet | 1 rzecz = 1 kredyt | duże wydarzenia darmowe, mniejsze płatne | nie | aktywny (300+ wydarzeń wg GFX) |
| Geev (FR) | banany odnawiają się co 9 h, limit rośnie z darami | prośba o rzecz | Geev Plus 9,99 EUR/mies., 3 banany 1,99 EUR | kupno tak, wypłata nie | aktywny |
| Listia (USA) | kredyty za oddane rzeczy | licytacje rzeczy innych | — | 2018: XNK/Ink (krypto), potem przejście na Props | zmieniony model |
| Yerdle (USA, 2013) | 250 kredytów startowych + za oddawanie | licytacje | — | nie | C2C porzucone, pivot B2B 2016 |
| Bunz (Kanada) | barter; BTZ za aktywność | sklepy partnerskie (2018–2019), dziś „uniwersalny przedmiot wymiany” | — | BTZ jako krypto 2018–2020 | upadająca (~200 DAU 06.2026) |
| Swopster / Swapila / Fraded | wystawienie rzeczy → Swopcoins/kredyty | rzeczy innych | wysyłka | nie | małe aplikacje App Store |
| **My (gooo.pl)** | GIFT oddane (reputacja), frekwencja na terminach, bonus za dopasowanie „Szukam” | oferty POINTS z ceną w widełkach wokół wartości rzeczy | brak | nie | w budowie |

### Szczegóły i źródła

**Nuw** — moneta za wrzuconą rzecz, srebrna/złota wg jakości; 1 moneta za rzecz + opłata (Image.ie, https://www.image.ie/style/clothes-swapping-app-nuw-provides-perfect-sustainable-fashion-platform-215404; Limerick Post 04.2023: https://limerickpost.ie/2023/04/10/aisling-finds-a-nuw-way-to-shop). Wniosek: dwustopniowa wycena (srebro/złoto) to uproszczona wersja naszych widełek ceny z `size_class` × stan.

**Swap Society** — subskrypcja 20–30 USD/mies. (Axios, 19.06.2023: https://www.axios.com/2023/06/19/clothing-swaps-united-states), SwapCoin nadawany przez firmę po wycenie, opłata 4,99–5,99 USD za zamówienie (https://www.thecooldown.com/green-business/swap-society-clothing-online-trade-reward/); także wydarzenia stacjonarne. Model scentralizowany (firma jako magazyn) — kosztowny logistycznie.

**The Swap Club (Amsterdam)** — „digital wallet point system”: punkty za przyniesione ubrania, rzeczy dziecięce i inne; ocena na miejscu; punkty w portfelu przez osobisty QR; niewykorzystane punkty przechodzą na kolejne wydarzenia, które odbywają się „6 razy w miesiącu” / „2–3 razy w miesiącu”; limity miejsc (np. 20) i do 10 rzeczy na osobę; edycje tematyczne (Kids, Office, Holiday) (https://cosh.eco/en/stores/amsterdam/the-swap-club; https://luma.com/theswap-1z16; https://www.eventbrite.cl/o/the-swap-club-amsterdam-82398488963; dostęp 2026-12-10). **Najbliższy wzorzec naszych cyklicznych terminów + punktów**, ale bez rezerwacji rzeczy online przed spotkaniem i bez kręgów.

**Global Fashion Exchange** — Swap Shop: każda przyjęta rzecz = kredyt; rzeczy zniszczone nieprzyjmowane; resztki oddawane na cele charytatywne; duże wydarzenia darmowe, małe pokrywają koszty; zestaw „zrób to sam” i program ambasadorów (https://fashionabc.org/global-fashion-exchange-overview; https://www.globalfashionxchange.org/cfln). Liczba wydarzeń: „300+” vs „40+” w różnych wersjach strony — niepewne.

**Geev** — https://www.clubic.com/telecharger-fiche434730-geev.html; https://apps.apple.com/FR/app/id1165633060. Waluta jako hamulec nadużyć (jedna osoba nie zabiera wszystkiego) — analogicznie działa nasz limit par i saldo.

**Listia** — kredyty za oddawanie; 2018 przejście na blockchain (Ink Protocol, XNK, ICO ~15 mln USD), potem rezygnacja z XNK na rzecz Props (https://www.coindesk.com/listia-raised-15m-with-its-xnk-ico-now-its-ditching-the-token-for-props; https://en.wikipedia.org/wiki/Listia). Skargi na „szalejącą inflację” kredytów i niemożność ich sprzedaży (https://www.smartcustomer.com/faq/listia.com/...). Lekcja: emisja bez ujścia = inflacja; nasz ledger z kontem EMISSION, BURN i limitami powinien mieć monitorowany bilans emisji vs spalania.

**Yerdle** — 250 kredytów startowych, więcej za oddawanie (https://www.trendhunter.com/trends/yerdle); pivot 2016 na white-label recommerce dla marek (Patagonia, REI, Eileen Fisher), rebranding na Trove (https://dealroom.co/companies/yerdle/; https://trellis.net/article/how-yerdle-helps-patagonia-rei-and-eileen-fisher-do-recommerce/).

**Bunz / BTZ** — patrz `global-failures-lessons.md`.

**Inne aplikacje kredytowe** — Swopster (Swopcoins, https://apps.apple.com/app/id1009245555), Swapila (kredyty zamiast cen, https://apps.apple.com/us/app/id6752911380), Fraded (kredyty od razu po wystawieniu, https://apps.apple.com/am/app/fraded/id6470936969). Wszystkie wysyłkowe, odzieżowe, bez społeczności.

### Wnioski dla nas
1. Punkty za **frekwencję** na spotkaniach nie występują u żadnego znalezionego konkurenta — to rzadki element (u konkurentów punkty są tylko za rzeczy).
2. Punkty za **oddawanie** + **reputacja** jako suma darów — występuje pośrednio (Geev, Listia, Yerdle), zwykle bez podziału na „reputację” i „saldo”.
3. Rozdział: punkty niewymienialne, bez krypto, bez kupowania punktów — zgodny z lekcjami Bunz/Listia; Geev pokazuje, że **sprzedaż waluty** budzi zarzuty „płacenia za darmowe”.
4. Model „punkty na wydarzeniu” (GFX, Swap Club) jest popularny offline, ale prowadzony ręcznie (QR, wolontariusze oceniają) — nasza aplikacja może być narzędziem dla takich organizatorów.
