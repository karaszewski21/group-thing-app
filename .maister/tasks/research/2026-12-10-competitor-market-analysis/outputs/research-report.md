# Raport: czy istnieje aplikacja podobna do Gooo i w czym możemy wygrać

**Typ badania:** mieszane (analiza kodu, konkurencji i trendów) · **Data:** 2026-12-10 · **Wykonawca:** research-synthesizer (Maister)
**Materiał:** 15 plików z ustaleniami, około 220 unikalnych źródeł internetowych, kod aplikacji

## TL;DR
- **Nie ma aplikacji bardzo podobnej do Gooo, ani w Polsce, ani na świecie.** Najbliżsi konkurenci mają co najwyżej 6 z 10 podstawowych cech, a Gooo 9,5. Nikt nie łączy rzeczy (oddam / zamienię / za punkty) ze spotkaniami (grupy, cykliczne terminy, wydarzenia), tak żeby rzecz rezerwowało się „na spotkanie”.
- Najbliżej są: **Loopami** (Mediolan), **Buy Nothing** (USA), **The Swap Club** (Amsterdam, tylko offline), a w Polsce **grupy FB „Uwaga, Śmieciarka Jedzie”** oraz organizatorzy miejskich wymianek, którzy robią to samo ręcznie.
- Najmocniejsza przewaga to **narzędzie dla organizatorów regularnych wymian**: domów kultury, bibliotek, fundacji i gmin. Ministerstwo w 2025 r. zaleciło gminom „regularne giełdy wymiany” i wskazało pieniądze na nie.
- Największe ryzyka: **zimny start** (brak ludzi, więc brak rzeczy), **brak źródła przychodu** i **zbyt rozbudowany produkt na start**.
- Rekomendacja: wejść przez organizatorów wymianek w jednym mieście. Płacić powinny Organizacje i instytucje (gminy, NGO z grantów), a nie osoby prywatne.

## Key Decisions
- **Pozycjonowanie: „narzędzie do wymianek i spotkań, na których rzeczy zmieniają właściciela”, a nie „kolejne oddam za darmo”.** Z OLX i Facebookiem nie wygramy skalą, a tego połączenia nikt nie ma.
- **Pierwszy klient to organizator regularnych wymian (dom kultury, biblioteka, NGO, gmina).** Ma realny problem (ręczna koordynacja), rekomendację rządową i dostęp do grantów.
- **Płacą Organizacje i instytucje, nie użytkownicy.** Lekcja z Olio, Yerdle, Freegle i Meetup: darowa wymiana między ludźmi nie zarabia.
- **Punktów nigdy nie sprzedawać ani nie wymieniać na pieniądze.** Bunz i Listia straciły na tym zaufanie, a Geevowi zarzucano „płacenie za darmowe”.
- **Start w jednym mieście, gęstość ważniejsza od zasięgu.** Wszystkie udane serwisy oddawania są hiperlokalne, a polskie serwisy wymiany online upadały z braku płynności.

## Open Questions / Risks
- **Nie rozmawialiśmy z żadnym organizatorem ani z gminą.** Nie wiemy, czy zmienią Facebooka na nasze narzędzie i czy zapłacą. To najważniejszy następny krok.
- Nie wiadomo, czy abonament na oprogramowanie można sfinansować z grantów (NFOŚiGW/WFOŚiGW, konkursy miejskie). Od tego zależy model sprzedaży do gmin.
- „Brak konkurenta” znaczy tylko, że go nie znaleźliśmy. Loopami i Givore wyszły na jaw późno, więc mogą istnieć inne małe projekty lokalne.
- Konkurenci mogą domknąć lukę od swojej strony: platformy spotkań mogą dodać rzeczy (Heylo ma już „sklepy”), a aplikacje rzeczy mogą dodać wydarzenia (Trash Nothing ma listę wydarzeń).
- Produkt nie jest jeszcze gotowy do startu w komunikacji: strona o punktach mówi „Wkrótce”, choć funkcja działa, a strona główna nie wspomina Organizacji, punktów ani „Szukam”.

---

## Spis treści
1. Słowniczek
2. Streszczenie
3. Cel i zakres badania
4. Metoda
5. Odpowiedź wprost: czy istnieje podobna aplikacja?
6. Macierz funkcji D1–D14
7. Nasze potencjalne przewagi
8. Gdzie konkurencja jest lepsza
9. Rekomendacje: zimny start, monetyzacja, wejście na rynek, pozycjonowanie
10. Wnioski i poziom pewności
11. Załączniki: źródła, luki, metoda

---

## 1. Słowniczek (pojęcia użyte w raporcie)
- **Zimny start** – sytuacja nowej platformy, w której nie ma jeszcze ludzi ani rzeczy, więc nowy użytkownik nie widzi niczego ciekawego i odchodzi. To błędne koło.
- **Gęstość lokalna** – ile aktywnych osób i rzeczy jest w zasięgu spaceru lub krótkiego dojazdu. W oddawaniu rzeczy liczy się bardziej niż ogólna liczba użytkowników.
- **Efekt sieci** – im więcej osób używa serwisu, tym jest on cenniejszy dla każdej z nich. Daje dużą przewagę liderom (OLX, Facebook).
- **DAU** – liczba osób aktywnych w ciągu dnia (z ang. *daily active users*).
- **Monetyzacja** – sposób, w jaki produkt zarabia pieniądze.
- **Freemium** – podstawowa wersja za darmo, a lepsza (więcej funkcji lub limitów) płatna.
- **B2G / B2B** – sprzedaż do instytucji publicznych, np. gmin (*business-to-government*), albo do firm (*business-to-business*).
- **NGO** – organizacja pozarządowa (fundacja, stowarzyszenie).
- **Swap party / wymianka** – spotkanie, na które ludzie przynoszą niepotrzebne rzeczy (najczęściej ubrania) i wymieniają się nimi bez pieniędzy.
- **Kręgi, terminy, wydarzenia** (pojęcia z Gooo) – Krąg to grupa (np. zajęcia, klasa, sąsiedzi), termin to jedno z cyklicznych spotkań Kręgu, a wydarzenie to jednorazowe spotkanie, np. wymianka.
- **„Szukam”** – lista rzeczy, których ktoś szuka. Aplikacja sama powiadamia, gdy pojawi się pasująca oferta.
- **Dopasowanie semantyczne** – dopasowanie „po znaczeniu”, a nie tylko po słowach: „wózek dziecięcy” znajdzie też „spacerówkę”.
- **ROP / EPR** – rozszerzona odpowiedzialność producenta: producenci ubrań będą płacić za zbiórkę i ponowne użycie tekstyliów.
- **PSZOK** – punkt selektywnej zbiórki odpadów komunalnych w gminie.

## 2. Streszczenie
**Co badaliśmy:** czy ktoś ma już aplikację podobną do Gooo i gdzie możemy mieć przewagę.

**Jak:** najpierw z kodu ustaliliśmy, co Gooo naprawdę robi, bo nie ma dokumentu wizji. Potem porównaliśmy około 35 serwisów z Polski i świata na stałej liście 14 cech (D1–D14), przejrzeliśmy historie porażek oraz trendy i przepisy w UE i PL.

**Co wyszło:**
- Gooo łączy dwie rzeczy, które na rynku są zawsze osobno: **obieg rzeczy** (oddam, zamienię, za punkty, „Szukam”) i **spotkania** (grupy, cykliczne terminy z zapisami i obecnością, wydarzenia). Kluczowe jest to, że rzecz rezerwuje się na spotkanie i odbiera przy okazji. Tego nie robi nikt.
- Rynek oddawania jest ogromny, ale nie zarabia: w Polsce oddajemy rzeczy częściej, niż je sprzedajemy (CBOS 2021), ale całe pieniądze w „drugim obiegu” zarabiają serwisy sprzedażowe (Vinted, OLX).
- Organizatorzy wymianek w polskich miastach istnieją, działają regularnie i robią wszystko ręcznie na Facebooku. Rząd zaleca gminom takie wymiany i wskazuje na nie pieniądze.

**Główny wniosek:** Gooo jest unikalne jako całość. Największą szansę ma jako narzędzie dla organizatorów regularnych wymian i dla Organizacji, a nie jako konkurent OLX dla pojedynczych osób.

## 3. Cel i zakres badania
**Pytanie główne:** Czy na rynku istnieje aplikacja podobna do naszej? W czym możemy mieć przewagę, jeśli jest unikatowa?

**Pytania pomocnicze:**
1. Co Gooo faktycznie robi według kodu?
2. Kto w Polsce i na świecie rozwiązuje ten sam albo sąsiedni problem?
3. Kto jest najbliżej naszego połączenia „rzeczy + spotkania + Organizacje”?
4. Jakie trendy i przepisy tworzą popyt?
5. Jak zarabiają konkurenci?
6. W czym konkurencja jest lepsza?

**Poza zakresem:** wywiady z użytkownikami, szczegółowe finanse, ocena techniczna konkurencji.

## 4. Metoda
- **Profil produktu z kodu:** każda funkcja potwierdzona ścieżką w kodzie (`analysis/findings/product-feature-inventory.md`, `product-positioning-business-model.md`).
- **Konkurencja PL:** 3 pliki (bezpośredni, substytuty, narzędzia organizatorów).
- **Konkurencja globalna:** 5 plików (aplikacje darowe i wymiany, waluty i punkty, wydarzenia i społeczności, porażki, siatka porównawcza).
- **Trendy:** 5 plików (postawy konsumentów, finansowanie, rozmiar rynku, monetyzacja, regulacje).
- **Porównanie** na 14 wymiarach (D1–D14). Każda liczba z datą i źródłem.
- **Poprawka:** siatkę globalną zbudowano częściowo z opisu zadania, więc wiersz „Gooo” poprawiono według kodu (reputacja tylko częściowa, dopasowanie semantyczne niepotwierdzone w produkcji, plan Organizacji darmowy, brak przychodu).

## 5. Odpowiedź wprost: czy istnieje podobna aplikacja?

### NIE. Nie ma aplikacji bardzo podobnej do Gooo.
Pewność: **średnio-wysoka dla Polski, średnia dla świata.**

Najbliżsi konkurenci mają od 4 do 6 z 10 podstawowych cech (D1–D10), a Gooo 9,5. Nikt nie ma jednocześnie warstwy rzeczy i warstwy spotkań. Nikt nie pozwala zarezerwować konkretnej rzeczy na konkretne spotkanie, na które obie strony i tak przyjdą.

### Kto jest najbliżej

**W Polsce:**
| Podmiot | Czym jest | Co ma wspólnego z nami | Czego mu brakuje |
|---|---|---|---|
| Grupy FB „Uwaga, Śmieciarka Jedzie” (ok. 400 tys. osób, 216 grup, 130 liderów; dane Ashoka, data nieustalona) | sieć lokalnych grup oddawania z liderami | **struktura identyczna z naszymi Kręgami**: lokalne grupy, organizatorzy, wartości | narzędzi: brak rezerwacji, chaos komentarzy, brak spotkań i statystyk |
| Organizatorzy wymianek (SWAP Wrocław od 2013, Dolnośląska Biblioteka Publiczna, KCEK Kraków, warszawskie domy kultury i „dzielnie”) | cykliczne wymiany offline | **dokładnie nasze „wydarzenie z rzeczami”** | narzędzia: zapisy przez FB, nikt przed wydarzeniem nie wie, co będzie |
| oddam-za-darmo.pl | serwis i aplikacja „oddam / przyjmę / zamienię” z alertami | oddawanie, zamiana, prosta wersja „Szukam” | grup, spotkań, punktów, Organizacji |
| Swapie (2026) | aplikacja wymiany książek, gier i LEGO z dopasowaniami | rozbudowana wymiana i dopasowanie | jest wysyłkowa, z pieniędzmi, bez społeczności lokalnej |
| Po Sąsiedzku (2026, Warszawa) | aplikacja oddawania z kanałami dzielnicowymi | pozycjonowanie „lepiej niż grupy FB” | wymiany, spotkań, punktów |

**Na świecie:**
| Podmiot | Czym jest | Co ma wspólnego z nami | Czego mu brakuje |
|---|---|---|---|
| **Loopami** (Mediolan, pilotaż 2026, 227 aktywnych) | lokalne „pętle” z administratorami (dzielnica, blok, szkoła): oddaj, pożycz, wymień, prośby | **najbliższy odpowiednik naszych Kręgów** | spotkań cyklicznych, wydarzeń, Organizacji, modelu przychodu |
| **Buy Nothing** (USA, 13–14 mln) | oddawanie w społecznościach sąsiedzkich, prywatne kręgi w płatnej subskrypcji | kręgi + oddawanie + lokalność + freemium | wymian, punktów, spotkań, Organizacji |
| **The Swap Club** (Amsterdam) | cykliczne wymianki z punktami w portfelu QR | **najbliższy offline odpowiednik „terminy + punkty”** | aplikacji z rzeczami przed wydarzeniem, kręgów (używa Luma/Eventbrite) |
| Freecycle (11–12 mln) z „Friends Circles” | grupy miejskie i prywatne kręgi znajomych | kręgi + oddawanie | spotkań, wymian, punktów |
| Swapping Chain (Australia) | grupy + stacjonarne swap meety, opłata dla organizatora | koncepcja „grupy + wydarzenia wymiany + płaci organizator” | skali; strona w App Store zwraca 404, możliwe wycofanie |
| Givore (Walencja, >17 tys.) | oddawanie z mapą, alertami, punktami i poziomami | punkty i reputacja | spotkań, Organizacji, przychodu |
| Meetup / Heylo / Spond | platformy grup i spotkań | Kręgi, terminy, obecność, płatności | całej warstwy rzeczy |

## 6. Macierz funkcji D1–D14 (Gooo vs 14 najważniejszych konkurentów)

Legenda: **T** = tak, **C** = częściowo, **N** = nie, **?** = nie zweryfikowano.

| Podmiot (rynek) | D1 Oddam | D2 Wymiana | D3 Punkty | D4 Reputacja | D5 Grupy zamknięte | D6 Spotkania cykliczne | D7 Wydarzenia z rzeczami | D8 Konto Organizacji | D9 „Szukam” | D10 Lokalność | D11 Zarabianie | D12 Kategorie | D13 Skala / status | D14 Kanał | Pokrycie* |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Gooo (PL)** | T | T (wiele propozycji) | T (niewymienialne) | C (licznik darów, bez ocen) | T | T (zapisy, obecność, płatne terminy) | **T (rezerwacja na spotkanie)** | T (strona, subdomena, statystyki) | T (słowa; znaczenie w przygotowaniu) | T (TERYT, promień) | C (plany bez opłat, brak przychodu) | wszystkie bez żywności | PL, przed startem | web | — |
| OLX „Oddam za darmo” (PL) | T | N | N | C | N | N | N | C | C | T | T (gdzie indziej) | wszystkie | >16 mln/mies. | web+app | 3,5 |
| oddam-za-darmo.pl (PL) | T | C | N | N | N | N | N | N | C | T | ? | wszystkie + żywność | PL, skala ? | web+app | 3 |
| Swapie (PL) | N | T | N (portfel PLN) | ? | N | N | N | N | T | N (kurier) | 1 zł za transakcję | hobby, kultura | PL, nowa | app | 2 |
| Po Sąsiedzku (PL) | T | N | N | N | C | N | N | N | N | T | brak | wszystkie | Warszawa, mała | app | 2,5 |
| Grupy FB „Uwaga, Śmieciarka Jedzie” (PL) | T | C | N | N | T | N | C | C | C | T | granty | wszystkie + żywność | ok. 400 tys. | Facebook | 5 |
| Vinted (PL/UE) | N | C? | N | T | N | N | N | C | C | N | prowizja kupującego | głównie odzież | 25 krajów, 1,1 mld EUR | app+web | 2,5 |
| Buy Nothing (USA+) | T | N | N | C | T (płatne) | N | N | N | C | T | subskrypcja | wszystkie | 13–14 mln | app+web+FB | 4 |
| Freecycle (globalnie) | T | N | N | N | T (Friends Circles) | N | N | N | C | T | darowizny | wszystkie | 11–12 mln | web+app | 3,5 |
| Trash Nothing (globalnie) | T | N | N | C | T | N | C (lista) | N | C | T | reklamy + wpłaty | wszystkie | tysiące grup | web+app | 4,5 |
| Geev (FR) | T | N | T (banany) | C | N | N | N | N | C | T | subskrypcja + mikropłatności | rzeczy + żywność | FR | app | 4 |
| Loopami (IT) | T | T | N | ? | T | N | N | C (szkoły, stowarzyszenia) | C | T | brak | wszystkie (+pożyczanie) | pilotaż, 227 aktywnych | ? | 5 |
| Givore (ES) | T | ? | T | T (poziomy) | ? | N | N | N | C | T | brak | ? | >17 tys. | ? | 4,5 |
| The Swap Club (NL) | N | T (przez punkty) | T | N | N | T | T (offline) | T | N | T | bilety | odzież, dziecięce | Amsterdam | Luma + QR | 6 |
| Swapping Chain (AU) | N | T | N | N | T | N | T | C | N | C | opłata od wymiany | wszystkie | ?, możliwe wycofanie | app | 4 |
| Spond / Fitssey / Meetup (warstwa spotkań) | N | N | N | N | T | T | C (bez rzeczy) | C–T | N | C | prowizja lub subskrypcja | — | duża | app+web | 3,5–4 |

\* Pokrycie = liczba podstawowych wymiarów D1–D10 oznaczonych „T” (C liczone jako 0,5, „?” jako 0). D11–D14 opisują model i skalę, więc ich nie liczono. Gooo ma 9,5/10, najbliższy konkurent (The Swap Club) 6/10.

**Jak to czytać:** nikt nie ma T w D1/D2 i jednocześnie w D6/D7. Kolumna D7 „wydarzenia z rezerwacją rzeczy” to wymiar, w którym nie znaleziono żadnego cyfrowego odpowiednika.

## 7. Nasze potencjalne przewagi

Skala ocen: **siła** (jak bardzo przyciąga klienta), **łatwość skopiowania** (jak szybko zrobi to konkurent), **ryzyko** (co może sprawić, że przewaga nie zadziała).

| # | Przewaga | Siła | Łatwość skopiowania | Ryzyko | Dowód |
|---|---|---|---|---|---|
| A1 | **Rzecz rezerwowana na spotkanie lub wydarzenie**, odbiór przy okazji, bez umawiania się i bez wysyłki | **Wysoka** | Średnia: to jedna funkcja, ale konkurent musi mieć obie warstwy | Średnie: działa tylko tam, gdzie spotkania naprawdę się odbywają | kod (konteksty TERM/EVENT); brak u wszystkich ok. 35 podmiotów |
| A2 | **Komplet narzędzi dla organizatora wymianki**: zapisy, lista rzeczy uczestników przed wydarzeniem, rezerwacje, obecność, statystyki | **Wysoka** | Średnia | Średnie: organizatorzy przyzwyczajeni do FB; gotowość do zmiany niezbadana | organizatorzy w PL i za granicą robią to ręcznie; pismo MKiŚ 13.01.2025 |
| A3 | **Organizacje jako pełnoprawne konto**: strona, subdomena `nazwa.gooo.pl`, kilka grup, statystyki wpływu | **Wysoka dla B2G/NGO** | Średnia | Średnie: statystyki liczą sztuki, a gminy myślą tonami | kod (`organizations/`, `plans/`, `organizer_stats.py`); w kategorii rzeczy tylko Olio (B2B) i Library of Things |
| A4 | **Spotkania cykliczne dają rytm powrotów** (problem Peerby: potrzeba raz w roku) | Średnia | Wysoka | Niskie | `global-failures-lessons.md` (Peerby) |
| A5 | **Mała sieć wystarcza**: jedna wymianka na 30–50 osób działa od pierwszego dnia, nie trzeba całego miasta | **Wysoka** (osłabia zimny start) | Niska: wynika z całego modelu, nie z jednej funkcji | Średnie: wniosek analityczny, nieprzetestowany | Bunz (ok. 1000 DAU na miasto) vs model wydarzenia |
| A6 | **Kręgi zamknięte + rodzina jako jednostka** (konta dzieci, brak punktów w obrębie rodziny) | Średnia | Wysoka (Buy Nothing, Freecycle, Loopami mają kręgi) | Niskie | `families/`, `groups/` |
| A7 | **Punkty za obecność i za dary**, niewymienialne, z limitami i „spalaniem” | Średnia | Wysoka | Średnie: inflacja punktów, złożoność, niespójne copy | brak punktów za frekwencję u konkurentów; lekcje Bunz/Listia |
| A8 | **„Szukam” po polsku**: odmiana słów i dopasowanie po znaczeniu | Średnia (rośnie z liczbą rzeczy) | Niska–średnia (technicznie trudne) | Średnie: przy małej liczbie ofert mało dopasowań; tryb semantyczny jeszcze niewłączony | `wants/`, `matcher/`; konkurenci mają tylko posty „szukam” lub alert na słowo |
| A9 | **Bez pieniędzy między ludźmi** (tylko dar, wymiana, punkty), więc atmosfera zaufania, a nie handlu | Średnia | Wysoka | Niskie | CBOS: 31% oddaje znajomym i sąsiadom, 6% sprzedaje |
| A10 | **Polska lokalność i moderacja**: słownik wszystkich miejscowości, promień w km, polski model moderacji, działa w przeglądarce bez instalacji | Niska–średnia (higiena) | Wysoka | Niskie | `locations/`, `moderation/` |
| A11 | **Sceny** (spotkanie pokazane jako miejsce, np. ognisko, gdzie widać, kto przyjdzie) | Niska–nieznana | Średnia | Niskie | `scenes/`; brak odpowiednika, brak dowodu, że ludzie tego chcą |

**Wniosek:** prawdziwą, trudną do skopiowania przewagą jest połączenie A1 + A2 + A3 + A5. Pozostałe punkty są miłe, ale łatwe do skopiowania albo zależne od skali.

## 8. Gdzie konkurencja jest lepsza

| Luka | Kto jest lepszy | Waga | Uwagi |
|---|---|---|---|
| **Skala i efekt sieci** | OLX (>16 mln/mies.), FB, Buy Nothing, Freecycle | Krytyczna | Nie da się tego nadrobić wprost. Trzeba grać w niszy, w której skala nie decyduje (wydarzenia) |
| **Brak aplikacji mobilnej, PWA i powiadomień push** | prawie wszyscy (Po Sąsiedzku, Swapie, Olio, Spond) | Wysoka | Bez push słabnie „Szukam” i przypomnienia o terminach. Plus: uczestnik wydarzenia nie musi nic instalować |
| **Brak płatności w aplikacji** | Fitssey, Spond, Heylo, Eventbrite | Średnia | Płatne terminy to dziś tylko link zewnętrzny i ręczne „zapłacone”. Brak prowizji |
| **Brak ocen, recenzji i weryfikacji** | Vinted, Allegro, OLX | Średnia | Jest tylko licznik reputacji za dary |
| **Brak wypożyczania** | Freecycle Friends Circles, Loopami, biblioteki rzeczy | Niska–średnia | Funkcja była w kodzie i została wycofana |
| **Brak żywności** | Too Good To Go (ok. 4–4,5 mln w PL), Foodsi, jadłodzielnie | Niska | Świadoma decyzja, rynek zajęty |
| **Brak wysyłki** | Vinted, Allegro Lokalnie, Swapie | Niska | Świadomie poza modelem. Odbiór na spotkaniu to nasza zaleta |
| **Brak mostu do Facebooka** (import, publikacja) | Buy Nothing (aplikacja + grupy FB), Trash Nothing (agregator grup) | Średnia | Oba rozwiązują zimny start, korzystając z istniejących społeczności |
| **Sprawiedliwy przydział rzeczy** („kto pierwszy” vs losowanie lub czekanie) | Buy Nothing (tryb Simmer/Flash), Geev (banany) | Niska | Pomysł na później |
| **Złożoność produktu** (ok. 62 strony, punkty, sceny, plany) | proste aplikacje (Po Sąsiedzku, oddam-za-darmo.pl) | Wysoka | Nowy użytkownik może się zgubić. Trzeba ukryć część funkcji na starcie |
| **Brak modelu przychodu** | Vinted, Meetup, Spond | Wysoka | Plan Organizacji jest darmowy, nie ma operatora płatności |

## 9. Rekomendacje

### 9.1 Zimny start i gęstość: lekcje z porażek
**Co mówią porażki:**
- **Bunz (Kanada):** spadek do mniej niż 200 aktywnych dziennie. Właściciel ocenia, że do przeżycia potrzeba ok. 1000 aktywnych dziennie w jednym mieście, a do samowystarczalności ok. 10 000. Społeczność z Facebooka nie przeniosła się sama do aplikacji, a waluta „krypto” zniszczyła zaufanie.
- **Polskie serwisy wymiany online** (bubbler.pl, Wymieniarka, Mojeciuchy, Gimmy) zniknęły. Wymiana 1:1 bez lokalnej społeczności ma problem: rzadko się zdarza, że ja chcę twoją rzecz, a ty moją.
- **Peerby (NL):** pożyczanie wiertarki raz w roku to za rzadka potrzeba, żeby ludzie wracali.
- **Olio, Freegle, Nextdoor:** nawet przy milionach użytkowników presja finansowa (restrukturyzacje, spadki).
- **Yerdle, Swap.com:** darmowa wymiana nie zarabia, a magazyn i wysyłka są drogie.

**Co z tego wynika dla Gooo:**
1. **Atomową jednostką ma być wydarzenie lub Krąg, nie miasto.** Wymianka na 40 osób daje wartość od razu, bez czekania na tysiące użytkowników.
2. **Jedno miasto na start** (najwięcej aktywnych organizatorów: Wrocław lub Warszawa). Rozszerzać się dopiero, gdy wydarzenia odbywają się regularnie.
3. **Wchodzić przez istniejące społeczności,** a nie budować od zera: organizatorów wymianek, liderów lokalnych grup „Uwaga, Śmieciarka Jedzie”, szkoły i przedszkola (rodzice), domy kultury.
4. **Most do Facebooka:** link do wydarzenia Gooo w poście FB („zobacz, co będzie, i zarezerwuj”), zamiast prosić ludzi o porzucenie grup.
5. **Mierzyć gęstość:** liczbę wydarzeń w miesiącu, rzeczy na wydarzenie i odsetek zarezerwowanych rzeczy, które zostały odebrane.

### 9.2 Monetyzacja: kto płaci

| Płatnik | Za co | Ocena | Uzasadnienie |
|---|---|---|---|
| **Organizacje** (fundacje, domy kultury, kluby, szkoły, firmy) | płatny plan: więcej grup, wyróżnień, statystyki, subdomena, raporty | **Tak, główny** | model Meetup (płaci organizator). Infrastruktura już jest w kodzie (plany). Ceny raczej niskie, bo Meetup też obniża |
| **Gminy i NGO z grantów** (B2G) | usługa dla operatora wymian: cyfrowa „witryna” re-butiku lub dzielni, zapisy na giełdy, raport „ile rzeczy nie trafiło do PSZOK” | **Tak, z ryzykiem** | rekomendacja MKiŚ, programy NFOŚiGW/FEnIKS, „Edukacja ekologiczna w regionach” (min. 30% dla NGO), konkursy miejskie, budżety obywatelskie. Ryzyka: kwalifikowalność kosztów niepewna, gminy często odsyłają do darmowych aplikacji |
| **Organizatorzy płatnych zajęć** | prowizja od płatności w aplikacji (gdy powstanie) | Później | model Spond i Heylo. Wymaga operatora płatności. Dziś jest tylko link zewnętrzny, więc zero przychodu |
| **Marki odzieżowe (CSR)** | sponsorowanie wymianek, przekazywanie nadwyżek | Spekulacyjne | zakaz niszczenia niesprzedanej odzieży od 19.07.2026 (duże firmy). Brak dowodu, że ten rynek działa w PL |
| **Organizacje odzysku ROP** (od 2028) | finansowanie ponownego użycia | Przyszłość, niepewne | kształt polskiej ustawy nieznany. Warto śledzić projekt |
| Osoby prywatne (subskrypcja) | dodatki | **Nie** | Olio: marginalne. Użytkownicy darowi nie płacą |
| Reklamy lokalne | — | **Nie** | Nextdoor przy dziesiątkach milionów użytkowników wciąż ma stratę |
| Sprzedaż punktów | — | **Nigdy** | zarzuty „płacenia za darmowe” (Geev), utrata zaufania (Bunz, Listia) |
| Granty dla samej platformy | start i pilotaże | Uzupełniająco | LIFE (UE) za duży: tylko jako partner w konsorcjum |

**Argument dla gminy:** mówić językiem kosztów i ton, nie sprzedaży. Przykład: we Wrocławiu do lipca 2025 zebrano 290 t tekstyliów wobec 55 t w całym 2024. Ponowne użycie nie wlicza się do poziomów recyklingu, więc korzyścią jest mniej odpadów, edukacja i więzi sąsiedzkie. Warto dodać do statystyk Organizacji szacunek wagi (dziś liczone są sztuki).

### 9.3 Wejście na rynek (go-to-market)
| Krok | Co | Priorytet | Wysiłek |
|---|---|---|---|
| 1 | **10–15 rozmów** z organizatorami wymianek (DBP Wrocław, KCEK Kraków, warszawskie domy kultury i operatorzy dzielni, Mamy Moc, liderzy „Uwaga, Śmieciarka Jedzie”) i 2–3 urzędnikami ds. odpadów. Sprawdzić ból, gotowość do zmiany i budżet | Krytyczny | Niski |
| 2 | **Pilotaż: 3–5 organizatorów w jednym mieście**, za darmo, z naszą pomocą przy pierwszych wydarzeniach | Wysoki | Średni |
| 3 | **Uproszczona ścieżka uczestnika:** z linku do wydarzenia wejść, zobaczyć rzeczy, zarezerwować, przyjść. Punkty, sceny i „Szukam” pokazywać później | Wysoki | Średni |
| 4 | **Pakiet dla gminy lub NGO:** opis usługi i raport wpływu do wniosku grantowego (konkurs miejski, WFOŚiGW, budżet obywatelski) | Średni | Niski–średni |
| 5 | Drugi filar: **Kręgi szkolne i rodzinne** (przedszkole, klasa, drużyna), wymiana ubrań i zabawek dziecięcych | Średni | Niski |
| 6 | Ekspansja do kolejnego miasta dopiero po regularnych wydarzeniach w pierwszym | Później | — |

### 9.4 Pozycjonowanie
- **Nie:** „Oddawaj i zamieniaj rzeczy z okolicy”. To komunikat OLX, Facebooka, Po Sąsiedzku i oddam-za-darmo.pl, a oni mają skalę.
- **Tak, dla organizatorów:** „Zorganizuj wymiankę bez chaosu na Facebooku: zapisy, lista rzeczy, rezerwacje i statystyki dla grantodawcy, w jednym miejscu”.
- **Tak, dla uczestników:** „Zobacz przed wymianką, co przyniosą inni, i zarezerwuj. Odbierzesz na miejscu”.
- **Tak, dla rodziców i grup:** „Twoja klasa, drużyna czy zajęcia: spotkania i rzeczy, które krążą między rodzinami”.
- **Motyw finansowy przed ekologią:** 91,5% Polaków wskazuje cenę jako kluczowy czynnik przy ubraniach (badanie sponsorowane, pewność średnia). Ekologia jako wartość dodana.
- **Do poprawy przed startem:** strona `/about/points` („Wkrótce”, choć tryb „Za punkty” działa) i strona główna (brak Organizacji, wymianek, „Szukam”; brak zapowiadanej sekcji dla organizatorów).

## 10. Wnioski i poziom pewności

| Wniosek | Pewność |
|---|---|
| Nie ma aplikacji bardzo podobnej do Gooo w Polsce | Średnio-wysoka |
| Nie ma aplikacji bardzo podobnej do Gooo na świecie | Średnia |
| Najbliżsi: Loopami, Buy Nothing, The Swap Club, Swapping Chain; w PL grupy FB UŚJ i organizatorzy wymianek | Średnia |
| Najmocniejsza przewaga: rezerwacja rzeczy na spotkanie + narzędzie dla organizatorów + konto Organizacji | Średnio-wysoka |
| Organizatorzy wymian i gminy to realny segment z budżetem | Średnia (brak wywiadów) |
| Płacić będą Organizacje i instytucje, nie osoby | Średnio-wysoka |
| Model „wydarzenie jako atomowa sieć” łagodzi zimny start | Średnia (wniosek, nieprzetestowany) |
| Profil produktu (co Gooo robi) | Wysoka |

**Ogólny poziom pewności raportu: ŚREDNI.** Dane o konkurencji i przepisach są dobre i mają źródła, ale brakuje rozmów z klientami, a rynek darowy nie ma twardych liczb.

## 11. Załączniki

### 11.1 Źródła (pliki z ustaleniami; pełne URL-e w plikach)
- Produkt: `analysis/findings/product-feature-inventory.md`, `product-positioning-business-model.md`
- Polska: `pl-direct-competitors.md`, `pl-adjacent-substitutes.md`, `pl-events-and-community-tools.md`
- Świat: `global-gift-and-swap-apps.md`, `global-points-and-currency-models.md`, `global-events-and-community-platforms.md`, `global-failures-lessons.md`, `global-comparison-grid.md`
- Trendy: `trends-market-size.md`, `trends-regulation-eu-pl.md`, `trends-monetization-models.md`, `trends-funding-routes.md`, `trends-consumer-attitudes-and-swap-events.md`
- Kluczowe źródła pierwotne: pismo MKiŚ DGO-OK.055.6.2025.IR z 13.01.2025 (gov.pl); CBOS „Korzystanie z rzeczy używanych” (2021); OLX/UEP (26.02.2026); dyrektywa (UE) 2025/1892; ESPR art. 25; sprawozdania Nextdoor (SEC); Vinted newsroom; Olio community update (02.2026); Bunz (newswire.ca, betakit 2026).
- Analiza krzyżowa: `analysis/synthesis.md`.

### 11.2 Najważniejsze liczby rynkowe
- Re-commerce w PL: 9,5 mld zł w 2024 r., +15% r/r, ok. 7% handlu, mniej więcej połowa średniej europejskiej (OLX/UEP, sponsor zainteresowany).
- Odzież używana online w PL: >3 mld EUR w 2029 r. (OC&C, 2025).
- Odzież second-hand w Europie: 15,9 mld EUR (2024) → 26 mld EUR (2030) (KPMG/FMC).
- W UE ponownie używa się tylko ok. 1,7 kg tekstyliów na osobę rocznie, około 10% konsumpcji (EEA).
- Wartości obiegu bezgotówkowego (oddam, wymienię) nikt nie mierzy.

### 11.3 Luki i niepewności
- Brak wywiadów z organizatorami, gminami i rodzicami.
- Nie zweryfikowano: obecności Trash Nothing w PL, statusu Nuw, Peerby i Swapping Chain w 2026, nazw z briefu („Zamieniam”, „Wymieniacz”, „Dobrze Oddane”, „Podaj Dalej”, „Swapsity”, „Hapi”), funkcji wymiany na Vinted, szczegółów Givore i Loopami.
- Kwalifikowalność abonamentu w grantach nieznana. Nabór NFOŚiGW „Racjonalna gospodarka odpadami” na działania „miękkie” niepotwierdzony.
- Dane CBOS z 2021 r. Liczby „Uwaga, Śmieciarka Jedzie” bez daty.
- Liczby użytkowników konkurentów różnią się między źródłami (podano przedziały).
- Stan produkcyjny dopasowania semantycznego (SIMILAR) i data startu Gooo nieznane.

### 11.4 Metoda w szczegółach
Badanie mieszane w 5 fazach: (1) profil produktu z kodu, (2) konkurencja PL, (3) konkurencja globalna, (4) trendy i regulacje, równolegle przez 4 zespoły zbierające dane, (5) synteza. Wspólny szablon opisu konkurenta i stała siatka D1–D14. Wiersz „Gooo” oparty na ścieżkach w kodzie.
