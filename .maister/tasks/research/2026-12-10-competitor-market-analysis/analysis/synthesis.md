# Synteza: konkurencja i przewaga rynkowa Gooo (gooo.pl)

## TL;DR
- Nie ma aplikacji bardzo podobnej do naszej ani w Polsce, ani na świecie. Najbliżsi konkurenci mają co najwyżej 6 z 10 podstawowych cech (D1–D10), Gooo ma 9,5. Nikt nie łączy warstwy rzeczy (oddam / zamienię / za punkty, „Szukam”) z warstwą spotkań (Kręgi, terminy cykliczne, wydarzenia z rezerwacją rzeczy na spotkanie). Pewność: średnio-wysoka.
- Najbliżsi koncepcyjnie: Loopami (Mediolan), Buy Nothing, Freecycle Friends Circles, The Swap Club (Amsterdam, tylko offline), Swapping Chain (AU, prawdopodobnie wycofana), Givore (Walencja). W PL: grupy FB „Uwaga, Śmieciarka Jedzie” i organizatorzy wymianek offline, a z aplikacji oddam-za-darmo.pl, Swapie i Po Sąsiedzku.
- Najmocniejsza przewaga to narzędzie dla organizatorów regularnych wymian: zapisy, lista rzeczy uczestników, rezerwacja przed spotkaniem, statystyki. Tę lukę potwierdzają trzy niezależne źródła: kod, opisy pracy organizatorów w PL i za granicą oraz pismo MKiŚ z 13.01.2025 rekomendujące gminom „regularne giełdy wymiany”.
- Największe ryzyka: zimny start i gęstość lokalna (Bunz: ok. 1000 DAU na miasto jako minimum), brak modelu przychodu (darowe platformy się nie utrzymują) i duża złożoność produktu przed startem.

## Key Decisions
- Kod jest źródłem prawdy dla wiersza „Gooo”. Wiersz z `global-comparison-grid.md` poprawiono w czterech wymiarach (D4, D9, D11, D13/D14), patrz §2.2.
- Loopami i Givore (znalezione przez gatherera `trends`) dodano do zestawu konkurentów. Loopami to najbliższy znany odpowiednik naszych Kręgów.
- Za główne kanały przychodu uznano Organizacje i operatorów wymian finansowanych publicznie (gminy, NGO), a nie użytkowników indywidualnych ani reklamy. Zgadzają się co do tego `trends-monetization-models.md`, `global-failures-lessons.md` i `product-positioning-business-model.md`.

## Open Questions / Risks
- Zaprzestanie poszukiwań nie dowodzi braku konkurenta. Loopami i Givore wyszły dopiero z trzeciego gatherera, więc mogą istnieć inne małe, lokalne projekty.
- Nie ma wywiadów z organizatorami wymianek ani z gminami. Gotowość do zmiany narzędzia (dziś Facebook) i do płacenia nie jest zweryfikowana.
- Nie wiadomo, czy w programach NFOŚiGW/WFOŚiGW abonament na oprogramowanie jest kosztem kwalifikowanym. Od tego zależy model B2G.
- Stan produktu: najpewniej przed startem („demo code, no real data”). Copy nie zgadza się z kodem (`/about/points` mówi „Wkrótce”, a tryb POINTS działa), a dopasowanie SIMILAR czeka na bramkę jakości.

---

## 1. Pytanie badawcze
„Czy na rynku istnieje aplikacja podobna do naszej? W czym możemy mieć przewagę, jeśli jest unikatowa?”

Rynek główny: Polska. Tło i źródło wzorców: świat.

## 2. Analiza krzyżowa źródeł

### 2.1 Ustalenia potwierdzone przez wiele źródeł (pewność wysoka)
| # | Ustalenie | Źródła |
|---|---|---|
| V1 | Nie znaleziono narzędzia, w którym rezerwuje się konkretną rzecz „na” termin lub wydarzenie z odbiorem na spotkaniu | `pl-events-and-community-tools.md`, `global-events-and-community-platforms.md`, `global-comparison-grid.md`, `pl-adjacent-substitutes.md` (organizatorzy robią to ręcznie, przez FB, papier lub QR) |
| V2 | Platformy grup i spotkań (Meetup, Heylo, Spond, Fitssey) nie mają warstwy rzeczy. Aplikacje rzeczy (Buy Nothing, Freecycle, Olio, OLX) nie mają spotkań cyklicznych | wszystkie pliki `global-*` i `pl-*` |
| V3 | Organizatorzy wymianek (miasta, biblioteki, NGO, domy kultury) działają dziś na Facebooku i plakatach, a reguły wydarzeń (limity sztuk, cykliczność, brak pieniędzy) odpowiadają naszym funkcjom | `pl-adjacent-substitutes.md`, `trends-consumer-attitudes-and-swap-events.md`, `trends-regulation-eu-pl.md` §1.5, `global-events-...` (przewodnik Vancouver) |
| V4 | Darowa wymiana C2C nie finansuje się z użytkowników. Pieniądze pochodzą od B2B, B2G lub organizatorów | `trends-monetization-models.md` (Olio ok. 30% kosztów z B2B), `global-failures-lessons.md` (Yerdle, Peerby), `global-gift-and-swap-apps.md` (Freegle, Trash Nothing) |
| V5 | Waluta wymienialna na pieniądze lub krypto niszczy zaufanie. Inflacja kredytów to znany problem | `global-points-and-currency-models.md` (Bunz, Listia, Geev), `global-failures-lessons.md` |
| V6 | Rząd (MKiŚ, 13.01.2025) rekomenduje gminom „regularne giełdy wymiany” i re-butiki oraz wskazuje źródła finansowania | `trends-regulation-eu-pl.md` 1.2, `trends-funding-routes.md` F1 (dokument pierwotny) |
| V7 | W PL dominuje darowy obieg rzeczy: 39% oddaje instytucjom, 31% rodzinie, znajomym i sąsiadom, tylko 6% sprzedaje (CBOS 2021, dane historyczne) | `trends-consumer-attitudes-...` 1.1 |
| V8 | Zimny start to główna przyczyna porażek. W PL serwisy wymiany online (bubbler, Wymieniarka, Gimmy) zniknęły, a Bunz wyznaczył próg ok. 1000 DAU na miasto | `pl-direct-competitors.md`, `global-failures-lessons.md` |

### 2.2 Sprzeczności i ich rozstrzygnięcie
| Sprzeczność | Rozstrzygnięcie |
|---|---|
| `global-comparison-grid.md` wpisuje nam D4 reputację = T | Kod: jest tylko licznik reputacji za dary, bez ocen i recenzji (`AboutPointsView.tsx`). Poprawka na **C (częściowo)** |
| Siatka globalna: D9 = T (leksykalne + semantyczne) | Leksykalne MATCH/SUGGESTION są w kodzie. SIMILAR (semantyczne) czeka na bramkę ≥ 300 par i tryb shadow, więc w produkcji jest niepewne. Poprawka na **T (leksykalne), semantyczne w przygotowaniu** |
| Siatka globalna: D11 = „plany Organizacji, link do płatności” | Kod: plan ORGANIZATION_BASIC nic nie kosztuje, nie ma operatora płatności, `PaymentMethod.PLATFORM` nigdy nie jest zapisywane. Poprawka: **C, infrastruktura pod monetyzację bez przychodu** |
| Siatka globalna: D13 „w budowie”, D14 „web” | Potwierdzone i doprecyzowane: przed startem, bez realnych danych. Sam web, bez PWA i bez powiadomień push |
| Product inventory: terminy „także dla gości bez pełnego konta”, a INDEX: udział w wydarzeniach tylko z kontem | Oba są prawdziwe: dotyczą różnych obiektów (termin Kręgu vs wydarzenie). Bez wpływu na porównanie |
| Copy `/about/points`: „Wkrótce wymienisz punkty”, a `ItemCreateView` oferuje tryb „Za punkty” | Funkcja istnieje w kodzie, copy jest nieaktualne. Do poprawy przed startem |
| Landing nie wspomina Organizacji, punktów ani „Szukam” | Pozycjonowanie komunikuje tylko część wartości. Patrz rekomendacje |
| Nextdoor WAU: 45,9 mln (IV kw. 2024, `trends`) vs 21,0 mln „platform WAU” (IV kw. 2025, `global`) | Prawdopodobnie zmiana definicji metryki, a nie spadek o połowę. Na wniosek (reklama lokalna nie daje rentowności) nie wpływa. Pewność niska co do trendu |
| Buy Nothing 13 vs 14 mln, Freegle 3,3 / 3,6 / 4,5 mln, Olio 5 / 7 / 10 mln | Różne daty i definicje (zarejestrowani vs aktywni). Podajemy przedziały |

### 2.3 Ocena pewności głównych ustaleń
| Ustalenie | Pewność |
|---|---|
| Profil produktu (co robi Gooo) | Wysoka. Ścieżki w kodzie |
| Brak bardzo podobnej aplikacji w PL | Średnio-wysoka. Szerokie wyszukiwanie po polsku, ale małe projekty mogą być niewidoczne |
| Brak bardzo podobnej aplikacji globalnie | Średnia. Loopami i Givore znalezione późno |
| Popyt instytucjonalny (gminy, NGO) | Średnio-wysoka co do istnienia praktyki i rekomendacji, niska co do gotowości do płacenia |
| Skala rynku darowego | Niska. Nikt jej nie mierzy, są tylko wskaźniki zastępcze |
| Lekcje z porażek | Średnio-wysoka. Wiele przypadków, przyczyny częściowo wywnioskowane |

## 3. Wzorce i tematy

| Wzorzec | Opis | Dowód | Występowanie |
|---|---|---|---|
| P1 Rozdział dwóch światów | Aplikacje rzeczy nie mają spotkań, a aplikacje spotkań nie mają rzeczy | V2 | Wszystkie z ok. 35 opisanych podmiotów |
| P2 „Uciekamy z Facebooka” | Nowe PL aplikacje (Po Sąsiedzku, Swapie) pozycjonują się jako lepsze niż grupy FB | `pl-direct-competitors.md` | Powszechny, czyli mało wyróżniający argument |
| P3 Ręczna obsługa swap party | Limity, tokeny, QR i kredyty prowadzone na papierze lub w osobnych narzędziach (GFX, The Swap Club, Vancouver toolkit, polskie wymianki) | `global-events-...`, `global-points-...`, `trends-consumer-...` | Globalnie i w PL |
| P4 Pivot do B2B/B2G | Darowe C2C przechodzą na model, w którym płacą firmy lub gminy (Olio, Yerdle, Library of Things, Freegle) | V4 | Wysokie |
| P5 Hiperlokalność jako warunek życia | Grupa = miasto lub dzielnica. Gęstość decyduje o płynności | Freecycle, Trash Nothing, Po Sąsiedzku, Bunz | Powszechne |
| P6 Waluty wewnętrzne: ostrożnie | Udane: niewymienialne i ograniczone (Geev, Swap Club). Nieudane: wymienialne lub krypto (Bunz, Listia) | V5 | Średnie |
| P7 Freemium „prywatnych kręgów” | Prywatne społeczności jako funkcja płatna (Buy Nothing), plany per liczba grup (Meetup) | `global-gift-...`, `trends-monetization-...` | Średnie |
| P8 Płaci organizator, nie uczestnik | Meetup (subskrypcja), Spond i Heylo (prowizja od płatności) | `global-events-...` | Ustalony model w warstwie spotkań |

## 4. Kluczowe wnioski (insights)

1. **Wartość Gooo tkwi w połączeniu, a nie w żadnej pojedynczej funkcji.** Każdy element z osobna ma konkurenta: GIFT (OLX, Buy Nothing), SWAP (Swapie, Vinted), punkty (Geev, Givore), kręgi (Loopami, Freecycle Friends Circles), terminy (Fitssey, Spond, Meetup). Unikalne jest dopiero połączenie: rzecz rezerwowana na spotkanie, na które obie strony i tak przychodzą. Pewność: średnio-wysoka.
2. **Model „spotkanie jako miejsce przekazania” częściowo omija zimny start.** Marketplace potrzebuje gęstości całego miasta (Bunz: ok. 1000 DAU). Pojedyncza wymianka na 30–50 osób daje wartość od razu, bo uczestnicy są w jednym miejscu i czasie. Atomową jednostką sieci jest więc Krąg lub wydarzenie, a nie miasto. To wniosek analityczny z V8, P3 i P5, nieprzetestowany na użytkownikach. Pewność: średnia.
3. **Najbardziej przekonujący klient istnieje już dziś i ma budżet: operator regularnych wymian** (dom kultury, biblioteka, NGO prowadzące „dzielnię”, centrum edukacji klimatycznej). Ma rekomendację rządową (V6), źródła finansowania (konkursy miejskie, budżety obywatelskie, WFOŚiGW) i realny ból (ręczna koordynacja). Pewność: średnia, bo brakuje wywiadów.
4. **Punkty to atut wizerunkowy, a nie źródło przychodu.** Nasz model (niewymienialne, z kontem BURN, z limitami) jest zgodny z lekcjami Bunz, Listia i Geev. Punktów nie wolno sprzedawać. Punkty za frekwencję są rzadkie, ale łatwe do skopiowania. Pewność: średnio-wysoka.
5. **Produkt jest szeroki, a komunikat wąski.** Landing mówi „oddawaj i zamieniaj z okolicy”, czyli dokładnie to, co OLX i FB robią w ogromnej skali. Mocne strony (wymianki, Organizacje, statystyki) są w komunikacji niewidoczne. Pewność: wysoka (kod).
6. **Brak natywnej aplikacji to słabość, ale web bez instalacji pasuje do jednorazowych uczestników wydarzeń** (argument Heylo). Brak powiadomień push osłabia jednak „Szukam” i przypomnienia. Pewność: średnia.
7. **Gminie trzeba pokazać tony i koszty, a nie GMV.** Ponowne użycie nie wlicza się do poziomów recyklingu (MKiŚ), więc argumentem jest mniejszy strumień do PSZOK (Wrocław: 290 t do lipca 2025 vs 55 t w całym 2024), edukacja i więzi. Statystyki Organizacji liczą sztuki, nie wagę. To luka do weryfikacji.

## 5. Relacje i zależności (mapa konkurencji)

```
                 WARSTWA RZECZY (D1–D4, D9)
                          ▲
   OLX / Vinted / Swapie  │  Buy Nothing / Freecycle / Olio / Geev / Givore
   (sprzedaż, wysyłka)    │  (oddawanie, lokalnie)
                          │           Loopami (kręgi + oddaj/pożycz/wymień)
                          │
                          │                    ★ GOOO
                          │       (rzeczy rezerwowane na termin/wydarzenie,
                          │        Kręgi, Organizacje, punkty, Szukam)
                          │
   Grupy FB „Uwaga Śmieciarka Jedzie” ── substytut „ręczny” obu warstw
                          │
                          │  The Swap Club / GFX / wymianki miejskie (offline, ręcznie)
                          │  Swapping Chain (grupy + swap meety, mała skala)
                          └───────────────────────────────────────────►
                                     WARSTWA SPOTKAŃ (D5–D8)
                     Meetup / Heylo / Spond / Fitssey / Luma / Eventbrite
```

Zależności ryzyka: (a) platformy spotkań mogą dodać „sklep” lub listę rzeczy (Heylo „Stores”), (b) Trash Nothing ma już listę wydarzeń, (c) Buy Nothing ma prywatne społeczności. Każdy z nich może domknąć lukę od swojej strony.

## 6. Luki i niepewności
- Nie ma badań z użytkownikami (organizatorami, gminami, rodzicami). To największa luka dla rekomendacji GTM.
- Nikt nie mierzy wartości ani wolumenu bezgotówkowego obiegu w PL.
- Nie zweryfikowano: obecności Trash Nothing w PL, statusu Nuw, Peerby i Swapping Chain w 2026, nazw z briefu („Zamieniam”, „Wymieniacz”, „Dobrze Oddane”, „Podaj Dalej”, „Swapsity”, „Hapi”), funkcji wymiany na Vinted ani kwalifikowalności abonamentu w grantach.
- Szczegóły funkcji Givore (D2, D5, D14) i Loopami (D14) nieznane.
- Dane CBOS pochodzą z 2021 r., czyli sprzed boomu Vinted.

## 7. Synteza według frameworku (mixed: technical + literature + requirements)

**Stan obecny (produkt):** pełna funkcjonalność dwóch warstw, wysoka złożoność (ok. 62 trasy), brak przychodu, brak użytkowników, sam web.

**Najlepsze praktyki z rynku:** hiperlokalność i liderzy lokalni (UŚJ, Freecycle), płaci organizator (Meetup, Spond), B2G z językiem kosztów odpadów (Freegle), waluta niewymienialna z ujściem (Geev, Swap Club), hybryda z istniejącym kanałem FB (Buy Nothing), tryb sprawiedliwego przydziału (Buy Nothing Simmer/Flash).

**Kompromisy:**
| Opcja | Za | Przeciw |
|---|---|---|
| Wejście przez konsumentów („lepsze OLX/FB”) | duży rynek | konkurencja z ogromną skalą, zimny start w każdym mieście, argument „uciekamy z FB” zajęty |
| Wejście przez organizatorów wymian i Organizacje | istniejący ból, budżety publiczne, atomowa sieć = wydarzenie | mały rynek bezpośredni, długie cykle decyzji w gminach, niepewna kwalifikowalność kosztów |
| Wejście przez zajęcia cykliczne (szkoły, kluby, rodzice) | rytm spotkań, rodzina | silna konkurencja Fitssey i Spond w warstwie płatności i frekwencji |

**Dopasowanie:** najlepiej pasuje opcja 2, z opcją 3 jako drugim filarem (Kręgi szkolne i rodzinne), a ruch konsumencki jako efekt uboczny wydarzeń.

## 8. Wnioski
**Główne:**
1. Bardzo podobnej aplikacji nie ma (PL: pewność średnio-wysoka, globalnie: średnia).
2. Najmocniejsza przewaga: rzeczy rezerwowane na spotkanie plus narzędzie dla organizatorów regularnych wymian. Jest kopiowalna funkcjonalnie, ale trudna do skopiowania przez gracza, który nie ma obu warstw.
3. Pieniądze w tej niszy płacą organizacje i instytucje, nie osoby.

**Dodatkowe:**
- Punkty i „Szukam” to wyróżniki drugiego planu, których wartość rośnie dopiero z podażą.
- Komunikację trzeba przestawić z „oddawaj i zamieniaj” na „wymianki i spotkania, na których rzeczy zmieniają właściciela”.
- Przed startem należy uprościć ścieżkę wejścia i poprawić niespójne copy.

**Rekomendacje:** w `outputs/research-report.md` §9.
