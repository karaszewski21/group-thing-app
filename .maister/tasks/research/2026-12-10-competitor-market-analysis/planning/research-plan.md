# Plan badawczy: konkurencja i przewaga rynkowa (gooo.pl)

## TL;DR
Badanie mieszane: najpierw profil własnego produktu z kodu i dokumentacji, potem desk research konkurencji (PL jako rynek główny, świat jako tło) i trendów rynkowo-regulacyjnych. Zbieranie równolegle przez 4 gatherery: `product`, `pl`, `global`, `trends`. Synteza buduje macierz funkcji (nasza aplikacja vs ≥10 konkurentów), odpowiedź tak/nie na pytanie „czy istnieje bardzo podobna aplikacja” oraz listę przewag z oceną siły i ryzyka.

## Key Decisions
- Typ badania: mixed (technical profiling + literature/market) — porównanie bez rzetelnego profilu własnego produktu byłoby zgadywaniem; brak dokumentu wizji w `.maister/docs/project/`.
- 4 gatherery, nie 5 — konkurencja PL i globalna rozdzielone (różne źródła, język zapytań), trendy osobno; oddzielny gatherer „monetyzacja” zbędny, bo modele biznesowe zbiera każdy gatherer zewnętrzny przy swoich konkurentach, a trendy dają przekrój.
- Profil produktu z kodu traktowany jako „stan faktyczny”, a nie deklaracje — funkcje potwierdzane modułem/ścieżką, bo architecture.md jest gęsty i może opisywać rzeczy niewdrożone.
- Porównanie na stałej liście wymiarów (macierz funkcji, sekcja „Framework analizy”) — każdy gatherer zewnętrzny wypełnia te same kolumny, co ułatwia syntezę.
- Wcześniejsze badanie `2026-09-22-business-model-fit-recurring-groups` użyte jako źródło kontekstu o docelowych scenariuszach (zajęcia, rodzina, drużyna) — nie powtarzamy go.

## Open Questions / Risks
- Liczby użytkowników, finansowanie i status (aktywna/zamknięta) aplikacji z artykułów mogą być nieaktualne — każda liczba ma mieć datę i źródło; dane sprzed 2023 oznaczane jako „historyczne”.
- Grupy FB („Oddam za darmo”, „Uwaga śmieciarka jedzie”) mają słabo udokumentowaną skalę — dopuszczalne szacunki z mediów, oznaczone jako niepewne.
- Część nazw z briefu może nie istnieć lub być mylona (np. „Swapchain”, „Hapi”, „Swopped”) — gatherer ma to zweryfikować i jawnie odnotować „nie znaleziono”, zamiast dopasowywać na siłę.
- Ryzyko nakładania się `pl` i `global` przy Vinted/Olio/Trash Nothing — rozstrzygnięcie w sekcji Gathering Strategy (reguła podziału).

---

## 1. Przegląd badania

**Pytanie główne**: Czy na rynku istnieje aplikacja podobna do naszej? W czym możemy mieć przewagę, jeśli jest unikatowa?

**Pytania pomocnicze**
1. Co nasza aplikacja faktycznie robi (funkcje, role użytkowników, model biznesowy) według kodu?
2. Jakie aplikacje/usługi w Polsce rozwiązują ten sam lub sąsiedni problem (oddawanie, wymiana, wydarzenia wymiany, społeczności lokalne)?
3. Jakie wzorce istnieją globalnie (gift economy, punktowe giełdy, swap party, biblioteki rzeczy, aplikacje sąsiedzkie, platformy wydarzeń)?
4. Która aplikacja jest najbliższa naszej kombinacji funkcji — i czy ktoś łączy „rzeczy + spotkania/grupy + organizacje”?
5. Jakie trendy i regulacje (UE/PL) tworzą popyt lub szansę dla tej kategorii?
6. Jak konkurenci zarabiają i co to mówi o naszych planach kont / płatnych terminach / punktach?
7. W czym konkurencja jest wyraźnie lepsza (luki, efekt sieci, skala)?

**Typ**: mixed — technical (profil produktu) + literature/market (konkurencja, trendy).

**Zakres**: PL rynek główny, świat jako tło i źródło wzorców. Poza zakresem: szczegółowa analiza finansowa, wywiady z użytkownikami, ocena techniczna kodu konkurencji.

## 2. Metodologia

**Podejście główne**
- Faza wewnętrzna: analiza kodu i dokumentacji (Glob/Grep/Read) → profil produktu z inwentarzem funkcji potwierdzonych w kodzie.
- Fazy zewnętrzne: desk research (WebSearch/WebFetch) — strony produktów, sklepy z aplikacjami (opisy, liczby pobrań/ocen), artykuły prasowe i branżowe (PL: Spider's Web, Business Insider PL, Rzeczpospolita, Wyborcza, MamStartup, Brief; global: TechCrunch, Guardian, Sifted), raporty rynkowe (ThredUp Resale Report, EEA, Komisja Europejska, GUS/KOBiZE, GIOŚ), Wikipedia jako punkt startowy.
- Każdy konkurent opisany w jednolitym szablonie (sekcja 5).

**Strategie awaryjne**
- Brak danych liczbowych → wskaźniki zastępcze: oceny i liczby recenzji w Google Play / App Store, liczba członków największych grup FB, liczba miast/oddziałów.
- Nazwa z briefu nie istnieje / niejednoznaczna → zapis „nie zweryfikowano”, poszukać najbliższego odpowiednika.
- Strona niedostępna dla automatów → artykuł prasowy, archiwum (web.archive.org), wpis w Crunchbase/Dealroom (tylko dane publiczne).

**Zasady prywatności**: w zapytaniach do zewnętrznych usług nie używać nazwy właściciela projektu ani danych osobowych; nazwa „gooo.pl” tylko do sprawdzenia kolizji nazw/domen, jeśli w ogóle.

## 3. Framework analizy

**Profil produktu (techniczny)**: identyfikacja komponentów (moduły → funkcje użytkownika), role (osoba, rodzina, Organizacja, organizator Kręgu, admin), przepływy (wystawienie → rezerwacja → przekazanie → potwierdzenie), sygnały modelu biznesowego (plany, płatne terminy, punkty, wyróżnienia, subdomeny).

**Wymiary porównania (wspólne dla wszystkich gathererów zewnętrznych)**
| Wymiar | Opis |
|---|---|
| D1 Oddawanie za darmo (GIFT) | publiczne ogłoszenia „oddam” |
| D2 Wymiana 1:1 (SWAP) | propozycje wymiany rzecz za rzecz |
| D3 Waluta wewnętrzna / punkty | kredyty, punkty, żetony |
| D4 Reputacja / gamifikacja | oceny, odznaki, punkty reputacji |
| D5 Grupy / społeczności zamknięte | kręgi, grupy sąsiedzkie, prywatne grupy |
| D6 Spotkania cykliczne / terminy | wydarzenia z zapisami, frekwencja |
| D7 Wydarzenia jednorazowe (swap party) | z rezerwacją rzeczy przed wydarzeniem |
| D8 Organizacje jako konto | strony organizacji, subdomeny, statystyki |
| D9 „Szukam” / dopasowanie | listy życzeń, alerty, dopasowanie semantyczne |
| D10 Lokalność | promień, mapa, miejscowości |
| D11 Płatności / monetyzacja | prowizje, subskrypcje, płatne wydarzenia, reklamy |
| D12 Kategorie rzeczy | wszystkie / tylko odzież / tylko żywność |
| D13 Rynek i skala | kraje, użytkownicy, status (aktywna/zamknięta) |
| D14 Kanał | aplikacja mobilna / web / FB |

**Analiza przewag**: dla każdej kandydującej przewagi — siła (wysoka/średnia/niska), łatwość skopiowania przez konkurenta, ryzyko (efekt sieci, zimny start, regulacje), dowód (funkcja w kodzie + brak u konkurentów).

**Analiza luk**: gdzie konkurencja jest lepsza (skala, aplikacja mobilna, wysyłka, płatności, zaufanie/weryfikacja, moderacja).

## 4. Fazy badania

| # | Faza | Co ustalić | Jak potwierdzić |
|---|---|---|---|
| 1 | Profil produktu | Inwentarz funkcji, role, model biznesowy, pozycjonowanie (copy landing page) | Ścieżka modułu/pliku dla każdej funkcji; architecture.md tylko jako wskazówka |
| 2 | Konkurencja PL | ≥8 podmiotów PL (bezpośrednich i sąsiednich) w szablonie | ≥1 źródło URL na podmiot, data dostępu |
| 3 | Konkurencja globalna | ≥10 podmiotów globalnych, w tym zamknięte (lekcje z porażek) | ≥1 źródło URL; status aktywny/zamknięty z datą |
| 4 | Trendy i regulacje | Rozmiar rynku second-hand PL/UE, ESPR, zakaz niszczenia, EPR tekstyliów, selektywna zbiórka tekstyliów w PL od 2025, trend swap party, modele monetyzacji | Źródła pierwotne (EUR-Lex, gov.pl, EEA, raporty) dla regulacji |
| 5 | Synteza | Macierz D1–D14, najbliższy konkurent, przewagi z oceną, luki, rekomendacje pozycjonowania | Każda teza z odniesieniem do findings |

Fazy 1–4 równolegle (gatherery), faza 5 sekwencyjnie po nich.

## 5. Gathering Strategy

### Instances: 4

| # | Category ID | Focus Area | Tools | Output Prefix |
|---|------------|------------|-------|---------------|
| 1 | codebase-product-profile | Co aplikacja faktycznie robi: funkcje, role, model biznesowy, pozycjonowanie | Glob, Grep, Read | product |
| 2 | external-competitors-pl | Konkurencja i substytuty na rynku polskim | WebSearch, WebFetch | pl |
| 3 | external-competitors-global | Konkurencja globalna, wzorce i porażki | WebSearch, WebFetch | global |
| 4 | external-market-trends | Trendy, rozmiar rynku, regulacje UE/PL, modele monetyzacji | WebSearch, WebFetch | trends |

**Reguła podziału PL/global**: firmy globalne działające w PL (Vinted, Olio, Trash Nothing, FB Marketplace) — gatherer `pl` opisuje ich obecność i skalę **w Polsce**, gatherer `global` model produktu i skalę globalną. Nie duplikować opisu funkcji.

### 1. codebase-product-profile (prefix `product`)
**Cel**: stan faktyczny produktu jako baza porównania (wypełnić D1–D14 dla „nas”).
**Źródła**
- Moduły backendu `src/backend/app/`: `groups` (Kręgi, terminy, frekwencja, płatne terminy, wymiany), `events`, `inventory` (rzeczy, rezerwacje, ledger), `wants` + `src/matcher` (Szukam, MATCH/SUGGESTION/SIMILAR), `points` (punkty, reputacja, oferty POINTS), `scenes`, `plans`, `organizations`, `search`, `pages`, `media`, `email`, `families`, `messaging`, `moderation`, `locations`, `category`.
- Routery jako lista funkcji: `src/backend/app/*/router.py`; macierz uprawnień `src/backend/app/core/authorization_matrix.py`.
- Frontend `src/frontend/src/features/*` (zwłaszcza `landing/LandingPage.tsx` — copy „Rzeczy i spotkania w jednym miejscu”, `home`, `points/AboutPointsView.tsx`, `wanted`, `meetings`, `events`, `owner-page`, `scenes`), trasy `src/frontend/src/app/`.
- Dokumentacja: `.maister/docs/project/architecture.md` (skimować pod kątem funkcji), `tech-stack.md`, `README.md`, `CHANGELOG.md`, `docs/feature-sceny-grupy.md`, `docs/system-wypozyczalni-inventory-accounting.md`.
- Kontekst biznesowy: `.maister/tasks/research/2026-09-22-business-model-fit-recurring-groups/outputs/research-report.md`; nazwy zadań w `.maister/tasks/development/` jako oś czasu rozwoju.
**Wyjście**: `product-feature-inventory.md` (funkcja → moduł/plik → dla kogo), `product-business-model.md` (plany USER/ORGANIZATION_BASIC, płatne terminy z linkiem zewnętrznym, punkty, wyróżnienia, subdomeny), `product-positioning.md` (grupa docelowa, copy, wyróżniki, ograniczenia: brak aplikacji mobilnej natywnej?, brak wysyłki?, brak płatności w platformie).
**Uwaga**: nie czytać ani nie wypisywać `.env` (sekrety).

### 2. external-competitors-pl (prefix `pl`)
**Cel**: ≥8 podmiotów w PL w szablonie D1–D14 + skala w PL.
**Podmioty**: OLX („Oddam za darmo”), Allegro Lokalnie, Vinted (PL), grupy FB „Oddam za darmo [miasto]”, „Uwaga śmieciarka jedzie”, „Wymiana/Zamienię”; Olio w PL, Trash Nothing w PL; Too Good To Go, Foodsi, jadłodzielnie / Foodsharing Polska (sąsiednie); szafiarskie wymianki / swap party (organizatorzy, np. miejskie, fundacje, „Ciuchowymiany”); biblioteki rzeczy (np. Warszawa, Kraków, Gdańsk, Wrocław); polskie startupy wymiany/oddawania (np. „Oddam za darmo” aplikacje, „Zamieniam”, „Wymieniacz”, „Dobrze Oddane”, „Podaj Dalej”) — zweryfikować, które istnieją; aplikacje sąsiedzkie (np. Nextdoor-like, „Sąsiedzi”, FB Groups osiedlowe); platformy zapisów na zajęcia/wydarzenia (Eventbrite PL, Facebook Events, Meetup, polskie systemy zapisów np. „Zapisy.pl”-typu) jako komponent spotkań.
**Zapytania (przykłady)**: „aplikacja oddam za darmo”, „aplikacja do wymiany rzeczy Polska”, „wymiana ubrań aplikacja”, „swap party Warszawa 2025”, „szafiarska wymianka organizator”, „biblioteka rzeczy Polska”, „jadłodzielnia mapa”, „OLX oddam za darmo statystyki”, „Allegro Lokalnie liczba użytkowników”, „Vinted Polska liczba użytkowników 2025”, „startup wymiana rzeczy MamStartup”, „grupa oddam za darmo członków”.
**Wyjście**: `pl-direct-competitors.md`, `pl-adjacent-substitutes.md` (FB, jedzenie, biblioteki rzeczy, swap party offline), `pl-events-and-community-tools.md`.

### 3. external-competitors-global (prefix `global`)
**Cel**: ≥10 podmiotów globalnych + lekcje z zamkniętych.
**Podmioty**: Freecycle, Trash Nothing, Buy Nothing Project/app, Olio, Nextdoor, Facebook Marketplace/Groups, Vinted, Depop, Swapsity, Swap.com (historyczny), Yerdle (B2B resale), Nuw (swap ubrań, Irlandia), Swopped, Vinokilo (eventy z wagą), Swap-shops / „Kleiderkreisel” (historia Vinted), Library of Things (UK), Peerby (wypożyczanie, NL), Gumtree Freebies, Meetup/Eventbrite (komponent wydarzeń), Bunz (Kanada, waluta wewnętrzna), Swishing/Global Fashion Exchange (swap events), Too Good To Go (model monetyzacji lokalnej). Zweryfikować „Swapchain”, „Hapi”, „Nifty Thrifty”.
**Zapytania (przykłady)**: „Buy Nothing app gift economy features”, „Olio app users 2025 business model”, „Trash Nothing points”, „swap app credits points clothing”, „Bunz trading zone currency BTZ”, „Nuw clothing swap app”, „Peerby shut down”, „Yerdle pivot”, „Swap.com closed”, „community swap event platform”, „clothing swap event ticketing app”, „Library of Things business model”.
**Wyjście**: `global-gift-and-swap-apps.md`, `global-points-and-currency-models.md`, `global-events-and-community-platforms.md`, `global-failures-lessons.md`.

### 4. external-market-trends (prefix `trends`)
**Cel**: kontekst popytu i regulacji, modele monetyzacji kategorii.
**Tematy i zapytania**: rozmiar rynku second-hand PL/UE („rynek second hand Polska 2025 raport”, „ThredUp resale report 2025”, „Vinted annual report 2024”); ESPR i zakaz niszczenia niesprzedanej odzieży (EUR-Lex, Rozporządzenie (UE) 2024/1781); rewizja dyrektywy odpadowej — EPR tekstyliów (2025); obowiązkowa selektywna zbiórka tekstyliów w PL od 1.01.2025 (gov.pl, ustawa o odpadach); ROP w PL; strategia UE dla zrównoważonych tekstyliów; trend swap party/clothing swap; postawy konsumentów PL wobec używanych rzeczy (CBOS, ARC Rynek i Opinia, Deloitte); modele monetyzacji (prowizje, ochrona kupującego, subskrypcje premium Olio/Nextdoor, reklamy lokalne, B2B dla gmin/organizacji, płatne wydarzenia); finansowanie gmin/NGO na edukację ekologiczną i gospodarkę o obiegu zamkniętym (NFOŚiGW, programy UE) jako potencjalny kanał B2G.
**Wyjście**: `trends-market-size.md`, `trends-regulation-eu-pl.md`, `trends-monetization-models.md`.

### Rationale
Podział wynika z typów źródeł i rynków: kod (1), web PL po polsku (2), web global po angielsku (3), raporty/regulacje (4). Monetyzacja nie dostała osobnego gatherera — zbierana przy konkurentach (2, 3) i w przekroju (4). Więcej instancji dałoby nakładanie się tych samych firm.

## 6. Szablon opisu konkurenta (obowiązkowy w `pl` i `global`)
```
### <Nazwa>
- URL / kraj / rynek: …
- Status i skala (z datą i źródłem): …
- Co robi (2–3 zdania): …
- D1–D14: tak/nie/częściowo (krótko)
- Model biznesowy: …
- Podobieństwo do nas: wysokie/średnie/niskie + dlaczego
- Czego się nauczyć / co robią lepiej: …
- Źródła: [URL, data dostępu]
```

## 7. Kryteria sukcesu
1. ≥10 realnych konkurentów (łącznie PL + global) z opisem, rynkiem, podobieństwem i cytowanymi źródłami.
2. Macierz funkcji D1–D14: nasza aplikacja vs konkurencja, wiersz „nasza” oparty na ścieżkach w kodzie.
3. Jednoznaczna odpowiedź: czy istnieje aplikacja bardzo podobna (tak/nie, która, w jakim stopniu).
4. Lista przewag z oceną siły, kopiowalności i ryzyka + lista luk, gdzie konkurencja jest lepsza.
5. Rekomendacje pozycjonowania (grupa docelowa, komunikat, pierwszy rynek/nisza).
6. Każda liczba z datą i źródłem; zweryfikowane lub jawnie odrzucone nazwy z briefu.

## 8. Oczekiwane wyniki
- `analysis/findings/{product,pl,global,trends}-*.md`
- `analysis/synthesis.md` — macierz, najbliżsi konkurenci, przewagi/luki
- `outputs/research-report.md` — raport po polsku z rekomendacjami pozycjonowania
