# Profil produktu: pozycjonowanie, użytkownicy, model biznesowy i wyróżniki

## TL;DR
Copy produktu brzmi „Rzeczy i spotkania w jednym miejscu”. Produkt ma trzy grupy użytkowników: osoby i rodziny, organizatorów grup i zajęć oraz Organizacje. Zarabiania jeszcze nie ma: nie działa żaden operator płatności, plan Organizacji zakłada się za darmo, a płatne terminy przekierowują na zewnętrzny link bez prowizji. Sygnałami przyszłej monetyzacji są plany z limitami, wyróżnienia i statystyki. Typowe aplikacje „oddam” i marketplace’y nie mają takiego zestawu: rzeczy przekazywane przy okazji cyklicznych spotkań, rodzina jako jednostka i Organizacje z subdomenami, do tego polskie dopasowanie semantyczne „Szukam” i punkty za obecność. Główne słabości to brak aplikacji mobilnej, brak wysyłki i płatności w platformie oraz zimny start.

## Key Decisions
- Jako model biznesowy opisano stan faktyczny kodu, nie zamiary. Zamiary widać tylko w sygnałach: `PaymentMethod.PLATFORM` istnieje, ale nic go nie zapisuje, a karta „Załóż organizację” zachęca do większego planu.
- Za grupę docelową przyjęto to, co mówi kod i wcześniejsze badanie scenariuszy (zajęcia muzyczne, rodzina, klasa nauczyciela, drużyna trenera). Nie ma osobnego dokumentu wizji.

## Open Questions / Risks
- Plan ORGANIZATION_BASIC dostaje się automatycznie po założeniu Organizacji, co zajmuje „minutę” i nic nie kosztuje (`AccountPlanView.tsx`). Płatnego progu nie ma, więc model przychodu nie istnieje.
- Copy landingu mówi o „rzeczach z okolicy” i „zajęciach”, ale nie wspomina Organizacji, punktów ani „Szukam”. Komentarz w `LandingPage.tsx` zapowiada „the invitation for organizers”, a w JSX tej sekcji nie ma.
- Punkty nie mają wartości pieniężnej ani wymiany na nagrody spoza platformy. Ich atrakcyjność zależy od podaży rzeczy „za punkty”.

---

## 1. Pozycjonowanie (copy)

**Źródło**: `src/frontend/src/features/landing/LandingPage.tsx`
- H1: „**Rzeczy i spotkania w jednym miejscu**”
- Lead: „Oddawaj i zamieniaj rzeczy z okolicy. Zapisuj się na zajęcia i umawiaj, kto co przyniesie.”
- Kafle: „**Oddam** – Za darmo – komuś przyda się bardziej.” i „**Zamienię** – Na coś, czego potrzebujesz teraz.”
- CTA: „Załóż konto” i „Mam już konto”. Niezalogowany widzi od razu feed rzeczy i spotkań z okolicy (`HomeFeed`).

**Punkty** (`src/frontend/src/features/points/AboutPointsView.tsx`): „Nagradzamy dzielenie się rzeczami i przychodzenie na spotkania.” oraz „Punkty to nagroda za to, że rzeczy krążą dalej, zamiast leżeć w szafie.” Reputacja „rośnie tylko wtedy, gdy oddajesz coś za darmo”.

**Marka**: Gooo, domena `gooo.pl` (`.env.example:111`; CHANGELOG „maile z Gooo”).

Copy ma wydźwięk obiegu zamkniętego i społeczności, nie handlu. Słów „sprzedaj”, „kup” i „cena” nie ma.

## 2. Użytkownicy docelowi

| Segment | Co dostaje | Dowód |
|---|---|---|
| Osoba / sąsiad | oddawanie, wymiana, „Szukam”, punkty, wyszukiwanie w promieniu | `inventory/`, `wants/`, `search/` |
| Rodzina (rodzic z dziećmi) | rodzina jako jednostka zapisów i scen (jedno miejsce w scenie na rodzinę), konta dzieci pod opiekunem | `families/models.py`; `docs/feature-sceny-grupy.md` §1 („po jednej rodzinie na miejsce”) |
| Organizator grupy i zajęć (nauczyciel muzyki, trener, prowadzący klasę, organizator ogniska) | Krąg z terminami, zapisy gości, frekwencja, płatności przez link, „kto co przyniesie”, scena | `.maister/tasks/research/2026-09-22-business-model-fit-recurring-groups/outputs/research-report.md` (scenariusze 1–4); `groups/models.py` |
| Organizacja (szkoła, klub, fundacja, firma) | strona z subdomeną, motyw, galeria, wiele grup (10), statystyki wpływu | `organizations/`, `plans/`, `organization/stats` |
| Organizator swap party / wydarzenia | wydarzenie z listą uczestników i podglądem ich rzeczy, rezerwacja przed wydarzeniem, odbiór na miejscu | `app/events/` |

## 3. Model biznesowy: sygnały w kodzie

| Sygnał | Stan | Dowód |
|---|---|---|
| Plany kont USER i ORGANIZATION_BASIC | USER: 3 grupy, 3 wyróżnienia, 3 sceny. ORGANIZATION_BASIC: 10 / 5 / 10. Plan wynika z faktu posiadania Organizacji, nikt go nie kupuje | `src/backend/alembic/versions/*0122*` (linia 16: „USER 3/3/3, ORGANIZATION_BASIC 10/5/10”); `src/backend/app/pages/schemas.py:241-256` (`PlanUpgradeResponse`) |
| Karta „Potrzebujesz więcej grup? Załóż organizację”: tabela Teraz vs Organizacja (strona organizacji, statystyki) | zachęta do większego planu, **bez ceny** („Zajmie to minutę”) | `src/frontend/src/features/account/AccountPlanView.tsx:200-255` |
| Płatne terminy | cena (`Numeric(10,2)`), link `https://` do zewnętrznej płatności, status PAID zaznaczany ręcznie. `PLATFORM` zarezerwowane, „never written” | `src/backend/app/groups/models.py:104-116`; INDEX.md (0106) |
| Operator płatności (Stripe, PayU, Przelewy24) | **brak**: grep nie znalazł żadnego w `src/backend/app` ani `src/frontend/src` | — |
| Wyróżnione rzeczy | limit z planu, przyszły produkt premium | INDEX.md (0113–0114, 0122) |
| Punkty (BURN account, HOLD/SALE) | wewnętrzna waluta z kontem spalania (sink) i ograniczeniami cen. Obecnie bez związku z pieniędzmi | INDEX.md (0109); `src/backend/app/points/` |
| Statystyki Organizacji (uczestnicy, powracający, rzeczy oddane i wymienione) | gotowe dane do raportowania wpływu, np. dla NGO, gmin i grantów | `src/frontend/src/app/(public)/(panel)/organization/stats/page.tsx` |
| Reklamy | brak | — |

Wniosek: produkt ma infrastrukturę pod freemium dla Organizacji (limity, statystyki, subdomena, wyróżnienia) i pod prowizję od płatnych zajęć (`PLATFORM`), ale nie pobiera dziś żadnych pieniędzy.

## 4. Czym różnimy się od typowej aplikacji „oddam” i od marketplace’u

1. **Rzeczy przekazywane przy okazji spotkań.** Rezerwację zawiera się w kontekście terminu lub wydarzenia, a rzecz przechodzi z rąk do rąk na spotkaniu, na które obie strony i tak idą. Listing jest widoczny w terminie, w którym właściciel uczestniczy (`groups/application/term_item_listings.py:1-14`). Typowe aplikacje „oddam” umawiają osobny odbiór.
2. **Spotkania cykliczne jako rdzeń.** Kręgi, terminy, RSVP gości, frekwencja, „kto co przyniesie” (`NeededItem`/`Pledge`), płatne zajęcia. To bliżej narzędzia do zajęć (Meetup, systemy zapisów) niż aplikacji ogłoszeniowej.
3. **Rodzina jako jednostka.** Konta dzieci, opiekun, główny kontakt, brak punktów w obrębie rodziny, jedno miejsce w scenie na rodzinę (`families/`, `docs/feature-sceny-grupy.md`).
4. **Punkty za obecność, nie tylko za rzeczy.** Organizator zaznacza obecność, a punkty przychodzą po zamknięciu listy, z limitem miesięcznym (`AboutPointsView.tsx`). Reputacja liczy tylko dary.
5. **„Szukam” z polskim NLP.** Stemming i stop-lista w SQL, trigramy, a do tego embeddingi `mmlw-roberta-base` w osobnym serwisie `matcher` (`src/matcher/`, `src/backend/app/embeddings/`). Typowe serwisy mają alert na słowo kluczowe.
6. **Organizacje jako pełnoprawni wystawcy.** Subdomena, motyw, statystyki wpływu, wiele grup (`organizations/`, `plans/`).
7. **Sceny.** Termin pokazany jako miejsce (ognisko, boisko), na którym widać, kto przyjdzie (`app/scenes/`). To element emocjonalny i społeczny, niespotykany w ogłoszeniach.
8. **Polska lokalność „od kodu”.** Słownik TERYT z kodami pocztowymi i współrzędnymi, promień w km, polska moderacja Bielik-Guard (`locations/`, `moderation/onnx_models.py`).
9. **Bez pieniędzy między użytkownikami.** Nie ma sprzedaży za złotówki: tylko dar, wymiana i punkty. Wyjątkiem jest opłata za zajęcia przez link zewnętrzny.

## 5. Ograniczenia i luki (do porównania z konkurencją)

| Luka | Dowód |
|---|---|
| Brak natywnej aplikacji mobilnej i PWA (tylko responsywny web) | `src/frontend/public/` (brak manifestu) |
| Brak wysyłki: tylko odbiór osobisty, na terminie lub na wydarzeniu | konteksty PERSONAL/TERM/EVENT (INDEX.md) |
| Brak płatności w platformie i ochrony kupującego | `PaymentMethod.PLATFORM` nieużywane (`groups/models.py:104-109`) |
| Brak ocen i recenzji między użytkownikami (jest tylko licznik reputacji) | `AboutPointsView.tsx`; brak modułu ocen w `src/backend/app/` |
| Brak wypożyczania (biblioteka rzeczy), choć wcześniej było w kodzie | `inventory/models.py:64-67` |
| Brak żywności (jadłodzielnie, Olio, Too Good To Go) | kategorie z drzewa Vinted |
| Wysoka złożoność produktu (≈ 60 stron, punkty, sceny, plany) przy zimnym starcie i braku użytkowników | `src/frontend/src/app/**/page.tsx` (62 trasy według INDEX.md) |
| Rynek wyłącznie polski (TERYT, copy, modele NLP) | `locations/`, `embeddings/` |
