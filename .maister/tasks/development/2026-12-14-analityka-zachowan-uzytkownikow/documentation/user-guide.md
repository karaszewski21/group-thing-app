# Statystyki w gooo — przewodnik

*Ostatnia aktualizacja: 14 grudnia 2026*

Ten przewodnik wyjaśnia prostym językiem, jakie statystyki pokazuje gooo, gdzie je znaleźć i jak je czytać. Jest podzielony według tego, kim jesteś:

1. [Administrator — „Analityka” w panelu admina](#1-administrator--analityka-w-panelu-admina)
2. [Prowadzący grupę — „Statystyki grupy”](#2-prowadzący-grupę--statystyki-grupy)
3. [Organizacja — sekcja „Twoja strona (90 dni)”](#3-organizacja--sekcja-twoja-strona-90-dni)
4. [Każdy użytkownik — strona „Prywatność”](#4-każdy-użytkownik--strona-prywatność)
5. [Najczęstsze pytania i problemy](#5-najczęstsze-pytania-i-problemy)

Kilka zasad wspólnych dla wszystkich statystyk:

- 📝 **Liczby są „do wczoraj”.** Statystyki przeliczamy w tle (co kwadrans), zawsze za pełne, zakończone dni. Dzisiejsze wizyty zobaczysz jutro.
- 📝 **Same liczby, bez osób.** Statystyki pokazują sumy — nigdy nie zobaczysz w nich, kto konkretnie oglądał stronę czy czego szukał.
- 📝 **Bez ciasteczek.** Do statystyk nie używamy plików cookie ani niczego nie zapisujemy na urządzeniu.

> Zrzuty ekranu w tym przewodniku pochodzą z wersji testowej, z wymyślonymi danymi (np. „Klub wymiany E2E…”). U Ciebie nazwy i liczby będą inne.

---

## 1. Administrator — „Analityka” w panelu admina

### Co to jest?

„Analityka” to codzienny „rzut oka” na zdrowie serwisu. W około minutę sprawdzisz, czy przybywa nowych osób, czy ludzie wystawiają i przekazują rzeczy, skąd przychodzą i czego szukają — oraz czy jest lepiej, czy gorzej niż w poprzednim okresie.

📝 **Kto to widzi:** tylko osoby z uprawnieniami administratora.

### Jak tam wejść

1. **Otwórz panel admina** — przycisk „Panel admina” u góry strony (albo adres `/admin`).

   Administrator trafia od razu na „Analitykę”, bo to pierwsza pozycja menu.

2. **W menu po lewej wybierz „Przegląd” → „Analityka”.**

   ![Menu panelu admina z sekcją „Przegląd” i stroną „Analityka”](screenshots/01-admin-analityka-menu-i-kafelki.png)

   ✅ **Co powinieneś zobaczyć:** tytuł „Analityka”, pod nim linijkę „Dane do … · przeliczone … · porównanie z …”, a niżej kafelki z liczbami.

### Wybór okresu: 7, 30 lub 90 dni

W prawym górnym rogu są trzy przyciski: **„7 dni”**, **„30 dni”** (domyślnie) i **„90 dni”**. Kliknij jeden z nich, a cała strona przeliczy się dla wybranego okresu.

Każda liczba jest porównywana z **poprzednim okresem tej samej długości**. Przykład: przy „30 dniach” porównujemy ostatnie 30 dni z 30 dniami tuż przed nimi. Daty porównania widać w linijce pod tytułem („porównanie z 15 paź – 13 lis”).

### Kafelki z najważniejszymi liczbami

Każdy kafelek pokazuje:

- **dużą liczbę** — wynik w wybranym okresie,
- **strzałkę z procentem** — o ile więcej (▲) lub mniej (▼) niż w poprzednim okresie,
- **„vs poprzednie N dni”** — z czym porównujemy,
- **mały wykres** — jak liczba zmieniała się dzień po dniu.

| Kafelek | Co znaczy |
|---|---|
| **Wizyty** | Ile razy ktoś wszedł do serwisu (jedna wizyta = jedno otwarcie serwisu w karcie przeglądarki). Ten kafelek pojawia się dopiero, gdy zbieramy wyświetlenia stron. |
| **Rejestracje** | Ile nowych kont założono. |
| **Aktywni (7 dni)** | Ile osób było aktywnych w ostatnich 7 dniach okresu. Gdy jeszcze nie ma danych o wyświetleniach stron, kafelek nazywa się **„Aktywni (7 dni, wg działań)”** — wtedy liczymy osoby, które coś zrobiły (dodały rzecz, zarezerwowały, zapisały się na spotkanie, napisały wiadomość itp.). |
| **Wystawione rzeczy** *(historia przybliżona)* | Ile rzeczy wystawiono do oddania, wymiany lub za punkty. „Przybliżona”, bo rzeczy już przekazane mogą nie być ujęte w starszych dniach. |
| **Rezerwacje** | Ile rezerwacji złożono. |
| **Przekazania** | Ile rzeczy faktycznie trafiło do nowych właścicieli. |
| **Mediana czasu przekazania** *(mniej = lepiej)* | Typowy czas (w godzinach) od rezerwacji do przekazania rzeczy. |
| **Anulowane rezerwacje** *(mniej = lepiej)* | Ile rezerwacji anulowano. |

#### Jak czytać strzałki i kolory

- **Zielony = lepiej, czerwony = gorzej.** Kolor mówi, czy zmiana jest dobra, a nie tylko czy liczba wzrosła.
- Przy kafelkach z dopiskiem **„(mniej = lepiej)”** spadek jest dobrą wiadomością. Dlatego np. „▼ 100,0%” przy „Anulowanych rezerwacjach” jest **zielone**, a „▲ 101,9%” przy „Medianie czasu przekazania” — **czerwone**.
- **„—” zamiast strzałki** oznacza, że nie da się policzyć zmiany, bo w poprzednim okresie było 0 (nie można policzyć procentu od zera).

![Widok 7 dni: zielone i czerwone strzałki, kafelki „mniej = lepiej”](screenshots/02-admin-analityka-7-dni-strzalki.png)

💡 **Wskazówka:** porównaj trzy okresy. Krótki (7 dni) pokazuje świeże zmiany, długi (90 dni) — trend, na który nie wpływa jeden nietypowy tydzień.

### Pasek „Liczymy historię”

Zaraz po włączeniu analityki serwis musi przeliczyć dane wstecz — od pierwszej rejestracji do wczoraj. Robi to po kawałku, w tle. W tym czasie zobaczysz pomarańczowy pasek:

![Pasek „Liczymy historię: 14 z 77 dni”](screenshots/03-admin-analityka-liczenie-historii.png)

„⏳ Liczymy historię: 14 z 77 dni. Starsze okresy uzupełnią się w ciągu kilku godzin.”

- Nic nie musisz robić — pasek sam zniknie, gdy historia będzie gotowa.
- Do tego czasu porównania z dawnymi okresami mogą pokazywać zera.

### Lejek aktywacji

Lejek pokazuje, **jak daleko dochodzą nowe osoby** w ciągu 30 dni od założenia konta:

Rejestracja → Pierwsza dodana rzecz → Pierwsza wystawiona → Pierwsza rezerwacja → Pierwsze przekazanie.

![Lejek aktywacji z tabelą tygodni rejestracji](screenshots/04-admin-lejek-aktywacji.png)

Jak go czytać:

- **Paski** liczą osoby zarejestrowane w ostatnich 4 pełnych tygodniach. Przy każdym pasku jest liczba osób i procent („22 · 28%”).
- **Strzałki między paskami** („↓ −59%”) mówią, ilu osób ubyło między krokami.
- **Krok, na którym odpada najwięcej osób**, jest wyróżniony kolorem i dopiskiem **„Najwięcej osób odpada tutaj”**. To najlepsze miejsce, by szukać usprawnień.
- **Tabela pod spodem** pokazuje to samo osobno dla każdego z 10 ostatnich tygodni rejestracji (np. „5–11 paź”). Procenty liczymy względem liczby rejestracji w danym tygodniu.
- Plakietka **„w toku”** oznacza, że od rejestracji tych osób nie minęło jeszcze 30 dni — ich liczby mogą jeszcze wzrosnąć.

💡 **Wskazówka:** po zmianie w serwisie (np. nowym ekranie dodawania rzeczy) porównuj tygodnie sprzed i po zmianie.

### Lejek wizyty

![Lejek wizyty: ostatnie i poprzednie 30 dni](screenshots/05-admin-lejek-wizyty.png)

Ten lejek patrzy na **pojedyncze wizyty**: ile wizyt w ogóle było („Wejścia”), w ilu ktoś obejrzał rzecz albo spotkanie, w ilu wszedł na logowanie lub rejestrację i w ilu założył konto. Lewa kolumna to bieżący okres, prawa — poprzedni.

- Każdy krok liczymy osobno („czy zdarzył się choć raz w tej wizycie”), dlatego **rejestracji bywa więcej niż wejść na logowanie** — np. ktoś zakłada konto przez Google albo w okienku na stronie, bez wchodzenia na stronę logowania.
- Wizyta z innego dnia nie łączy się z późniejszą rejestracją.

📝 Ta sekcja pojawia się dopiero, gdy zbieramy wyświetlenia stron.

### Rynek wymian

![Rynek wymian: wykres dzienny i tabela trybów](screenshots/06-admin-rynek-wymian.png)

- **Wykres** pokazuje dzień po dniu (ostatnie 15 dni okresu, a przy 7 dniach — wszystkie 7) trzy słupki: **Wystawione**, **Zarezerwowane** i **Przekazane**.
- **Tabela** dzieli wystawione i przekazane rzeczy na tryby: **Oddam**, **Wymienię** (przekazania liczone jako wymiany, np. „2 wymiany”) i **Za punkty**.

⚠️ „Wystawione” liczymy z aktualnych ofert — rzeczy już przekazane mogą nie być ujęte w starszych dniach.

### Najczęstsze wejścia i „Skąd przychodzą”

![Najczęstsze wejścia, źródła ruchu, kampanie i aktywni użytkownicy](screenshots/07-admin-wejscia-i-zrodla.png)

**Najczęstsze wejścia** — strony, od których ludzie **zaczynali** wizytę (np. „Strona organizacji”, „Strona główna”, „Spotkanie”, „Grupa”). Kolumna „Zmiana” porównuje z poprzednim okresem; **„nowe”** oznacza, że wcześniej takich wejść nie było.

**Skąd przychodzą** — źródła wizyt:

- **bezpośrednio** — ktoś wpisał adres, użył zakładki albo nie wiadomo, skąd przyszedł,
- **nazwa strony** (np. `facebook.com`) — ktoś kliknął link na tej stronie,
- **skrót z linku kampanii** (np. `fb`) — ktoś wszedł z linku oznaczonego nazwą źródła,
- **inne** — źródła z mniej niż 3 wizytami łączymy razem.

Pod tabelą znajdziesz:

- **Kampanie** — nazwy kampanii (z oznaczonych linków) i liczbę wizyt, np. „grudzien 3”.
- **Aktywnych użytkowników**: „Aktywni wczoraj: … · w 7 dni: … · w 30 dni: … · powracający: …”.

💡 **Wskazówka:** gdy wrzucasz link do serwisu na Facebooka albo do newslettera, oznacz go nazwą kampanii. Dzień później zobaczysz w tej sekcji, ile osób przyszło z tego posta.

📝 Ta sekcja pojawia się dopiero, gdy zbieramy wyświetlenia stron.

### Wyszukiwanie

![Wyszukiwanie: liczba wyszukiwań, odsetek bez wyników, najczęstsze frazy](screenshots/08-admin-wyszukiwanie.png)

- **Wyszukiwania** — ile razy ktoś czegoś szukał.
- **Bez wyników** — jaki odsetek wyszukiwań nic nie znalazł.
- **Najczęściej szukane** i **Szukane bez wyników** — najpopularniejsze frazy z liczbą wystąpień. Lista „bez wyników” podpowiada, **czego ludziom brakuje** w serwisie.

🔒 **Ochrona prywatności fraz:**

- fraza pojawia się na liście **dopiero, gdy wystąpi w co najmniej 3 różnych wizytach**,
- frazy z ciągami cyfr (np. numer telefonu) albo ze znakiem **„@”** (adres e-mail) **nigdy** nie są pokazywane.

Dlatego lista może być krótka albo pusta, choć wyszukiwań było sporo.

### Inne stany strony

**Brak danych** — zaraz po włączeniu analityki:

![„Pierwsze liczby pojawią się po pierwszym przeliczeniu (do 15 minut).”](screenshots/09-admin-brak-danych.png)

Poczekaj do 15 minut i odśwież stronę.

**Ruch jeszcze niezbierany** — dopóki serwis nie zebrał żadnych wyświetleń stron, zamiast sekcji o ruchu, źródłach i wyszukiwaniu zobaczysz zdanie: „Ruch, źródła wejść i wyszukiwanie pojawią się dzień po pierwszych zebranych wyświetleniach stron.” Pozostałe sekcje (kafelki, lejek aktywacji, rynek) działają normalnie.

**Analityka wyłączona:**

![„Analityka wyłączona — zbieranie i przeliczanie statystyk jest wyłączone na tym serwerze.”](screenshots/10-admin-analityka-wylaczona.png)

Ten komunikat oznacza, że na serwerze wyłączono zbieranie i liczenie statystyk. Włącza się je w ustawieniach serwera — poproś o to osobę, która zarządza serwerem.

---

## 2. Prowadzący grupę — „Statystyki grupy”

### Co to jest?

Każdy, kto prowadzi grupę (z organizacją albo bez), widzi statystyki swojej grupy. Odpowiadają na pytania:

- Ile osób **ogląda** moje spotkania?
- Ile się **zapisuje** i ile naprawdę **przychodzi**?
- Ile rzeczy **znalazło nowy dom**?
- **Skąd** przychodzą goście — czy moje ogłoszenia działają?

📝 **Kto to widzi:** tylko prowadzący daną grupę. Uczestnicy nie widzą ani przycisku, ani strony.

### Trzy sposoby, żeby wejść w statystyki

**Sposób 1: ze strony grupy.** Otwórz swoją grupę. Obok przycisku **„Edytuj”** jest przycisk **„📊 Statystyki”**.

![Strona grupy z przyciskiem „Statystyki” obok „Edytuj”](screenshots/11-grupa-przycisk-statystyki.png)

**Sposób 2: z listy „Moje grupy”.** Kliknij **„⋯”** przy nazwie grupy i wybierz **„📊 Statystyki”**.

![Menu „⋯” w „Moje grupy” z pozycją „Statystyki”](screenshots/12-moje-grupy-menu-statystyki.png)

**Sposób 3: z listy obecności spotkania.** Pod listą uczestników spotkania jest link **„📊 Statystyki tego spotkania →”**. Otwiera statystyki grupy i od razu **podświetla wiersz tego spotkania** w tabeli „Poprzednie spotkania”.

![Lista obecności z linkiem „Statystyki tego spotkania”](screenshots/13-lista-obecnosci-link-statystyki.png)

### Co zobaczysz na stronie statystyk

Pod tytułem jest dopisek **„dane do wczoraj”** — dzisiejsze wizyty pojawią się jutro. Strzałka „← nazwa grupy” u góry wraca do strony grupy.

#### Ostatnie spotkanie

![Ostatnie spotkanie: zapisy, obecni, przekazane rzeczy](screenshots/14-statystyki-grupy-ostatnie-spotkanie.png)

Karta „Ostatnie spotkanie” pokazuje:

- **obejrzało** — ile osób obejrzało stronę spotkania lub grupy (ten kafelek pojawia się tylko, gdy mamy dane o wyświetleniach; na zrzucie powyżej go nie ma, bo spotkanie odbyło się przed rozpoczęciem zbierania),
- **zapisało się** — ile osób zapisało się na spotkanie,
- **przyszło** — ile osób oznaczono jako obecne,
- **rzeczy znalazły dom** — ile rzeczy przekazano przy tym spotkaniu.

💡 **Podpowiedzi.** Pod kartą może się pojawić jedna wskazówka:

- „💡 Dużo osób ogląda, mało się zapisuje (…%). Może warto doprecyzować opis spotkania, np. co będzie można przynieść?” — gdy zapisuje się mniej niż 10% oglądających.
- „💡 Sporo zapisanych nie przychodzi (…% obecnych). Przypomnienie dzień wcześniej może pomóc.” — gdy przychodzi mniej niż połowa zapisanych. Ta wskazówka pojawia się dopiero **po zamknięciu listy obecności**, bo wcześniej obecność mogła jeszcze nie zostać odhaczona.

#### Liczba „Przyszło”: na żywo, a potem zamrożona

- **Dopóki lista obecności jest otwarta**, „Przyszło” pokazuje na bieżąco, ile osób zaznaczyłeś jako obecne. Odhaczasz kogoś — liczba od razu rośnie.
- **Po zamknięciu listy** liczba zostaje zamrożona i już się nie zmienia.

#### Ostatnie 90 dni, źródła i poprzednie spotkania

![Ostatnie 90 dni, „Skąd przychodzą goście” i tabela „Poprzednie spotkania” z podświetlonym wierszem](screenshots/15-statystyki-grupy-90-dni-i-spotkania.png)

**Ostatnie 90 dni:**

- **wyświetleń** — ile razy oglądano strony grupy i jej spotkań,
- **zapisów** — ile było zapisów na spotkania,
- **obecnych** — suma obecnych na spotkaniach, których lista obecności została zamknięta w ostatnich 90 dniach (spotkanie wlicza się tu w dniu zamknięcia listy),
- **powracających** — ile różnych osób przyszło ponownie, czyli były obecne także na którymś wcześniejszym spotkaniu tej grupy,
- **rzeczy znalazło nowy dom** — ile rzeczy przekazano na spotkaniach grupy.

**Skąd przychodzą goście** — strony, z których ktoś kliknął link do Twojej grupy lub spotkania (np. `facebook.com`). Pojedyncze wejścia łączymy w „inne”. Sekcja pojawia się, gdy są już jakieś dane o wejściach.

**Poprzednie spotkania** — tabela do 10 ostatnich spotkań: Data, Obejrzało, Zapisy, Przyszło, Przekazane.

- **„—”** w kolumnie „Obejrzało” oznacza, że spotkanie odbyło się, zanim zaczęliśmy liczyć wyświetlenia.
- „Przyszło” działa tak samo jak wyżej: na żywo przy otwartej liście, zamrożone po jej zamknięciu.
- Jeśli wszedłeś linkiem z listy obecności, wiersz tego spotkania jest **podświetlony** (na zrzucie: „4 gru”).

💡 **Wskazówka:** udostępniając link do spotkania na Facebooku czy w grupie sąsiedzkiej, po kilku dniach sprawdź „Skąd przychodzą goście”. Zobaczysz, który kanał naprawdę przyprowadza ludzi.

### Inne komunikaty na stronie statystyk

| Komunikat | Co znaczy |
|---|---|
| „Ta grupa nie miała jeszcze spotkań.” | Nie było jeszcze żadnego spotkania. Blok „Ostatnie 90 dni” i tak się pokaże. |
| „Statystyki liczymy raz na dobę. Wróć jutro.” | Statystyki nie zostały jeszcze policzone. Zajrzyj jutro. |
| „Statystyki widzi tylko prowadzący grupę.” | Nie prowadzisz tej grupy. Link prowadzi z powrotem do „Moje grupy”. |
| „Statystyki są chwilowo wyłączone.” | Statystyki zostały wyłączone na serwerze. Spróbuj później. |
| „Nie znaleziono tej strony.” | Grupa nie istnieje albo została usunięta. |

---

## 3. Organizacja — sekcja „Twoja strona (90 dni)”

### Co to jest?

Jeśli masz organizację, możesz sprawdzić, **ile osób odwiedza jej stronę** i **skąd przychodzą**.

### Jak tam wejść

1. **Otwórz „Konto”** w dolnym menu.
2. **Wybierz „Statystyki organizacji”.**

   Na górze są znane już kafelki (uczestnicy, powracający, rzeczy oddane i wymienione). Nowa sekcja **„Twoja strona (90 dni)”** jest pod nimi.

   ![Strona „Statystyki” organizacji z nową sekcją „Twoja strona (90 dni)”](screenshots/16-statystyki-organizacji-naglowek.png)

### Co pokazuje sekcja

![Sekcja „Twoja strona (90 dni)”: wyświetlenia, wizyty i źródła](screenshots/17-organizacja-twoja-strona.png)

- **wyświetlenia strony** — ile razy w ostatnich 90 dniach oglądano stronę Twojej organizacji,
- **wizyty** — w ilu różnych wizytach ktoś ją oglądał,
- **Skąd przychodzą odwiedzający** — strony, z których przyszli odwiedzający (np. `l.instagram.com` to kliknięcia z Instagrama), z liczbą wizyt.

📝 Sekcja jest ukryta, dopóki nie zbieramy wyświetleń stron (np. zaraz po włączeniu statystyk).

📝 Administrator serwisu widzi tę samą sekcję na publicznej stronie Twojej organizacji. Inni odwiedzający jej nie widzą.

---

## 4. Każdy użytkownik — strona „Prywatność”

### Gdzie ją znaleźć

- Na dole każdej strony serwisu jest link **„Prywatność”**.
- Przy zakładaniu konta, pod przyciskiem „Załóż konto”, jest zdanie: „Zakładając konto, potwierdzasz, że znasz naszą **Politykę prywatności**.” — z linkiem do tej strony.

![Link do polityki prywatności pod formularzem rejestracji](screenshots/20-rejestracja-link-prywatnosc.png)

Możesz też wpisać adres `/privacy`.

![Początek strony „Polityka prywatności”](screenshots/18-prywatnosc-poczatek.png)

### Co zbieramy do statystyk — w skrócie

- ❌ **Nie używamy plików cookie** do statystyk.
- ❌ **Nic nie zapisujemy na Twoim urządzeniu** na potrzeby statystyk.
- ❌ Statystyki **nie przechowują adresu IP ani informacji o przeglądarce**.
- ✅ Każde wyświetlenie strony trafia tylko do **naszego własnego serwera** — nigdy do firm zewnętrznych.
- ✅ Zapisujemy: **jakie strony oglądasz**, **z jakiej strony przyszedłeś(-aś)** (sama nazwa strony, np. `facebook.com`) i **parametry kampanii** z linku. Do tego dochodzi losowy **identyfikator wizyty**, który istnieje tylko w otwartej karcie przeglądarki — po jej zamknięciu znika.
- ✅ Jeśli jesteś zalogowany(-a), zapisujemy też **aktywność Twojego konta**.

### Wyszukiwania

- Wpisane frazy wyszukiwania przechowujemy **do 60 dni** razem z identyfikatorem wizyty. Można je więc powiązać z innymi stronami tej samej wizyty, a jeśli w tej wizycie byłeś(-aś) zalogowany(-a) — także z Twoim kontem.
- W statystykach fraza pojawia się dopiero, gdy wystąpi **w co najmniej 3 różnych wizytach**.
- Frazy z ciągami cyfr albo ze znakiem „@” są pomijane.

### Jak długo to trzymamy

- **Pojedyncze zapisy usuwamy po 60 dniach.**
- Zostają tylko **sumy** (np. „w poniedziałek było 120 wyświetleń”), w których nie ma żadnej osoby.

### Co widzą prowadzący grupy

Prowadzący widzą **tylko liczby** o swoich grupach i spotkaniach — nigdy nazwisk ani tego, kto konkretnie oglądał stronę.

### Jak się sprzeciwić

![Usługi zewnętrzne, Twoje prawa i sposób zgłoszenia sprzeciwu](screenshots/19-prywatnosc-uslugi-i-prawa.png)

Masz prawo do dostępu do swoich danych, ich sprostowania, usunięcia i wniesienia sprzeciwu.

**Sprzeciw zgłoś mailem** na adres podany na stronie „Prywatność” (sekcja „Twoje prawa”). Usuniemy wtedy **wszystkie pojedyncze zapisy z wizyt, w których korzystano z Twojego konta, łącznie z wyszukiwaniami**.

⚠️ W serwisie nie ma przycisku do wyłączenia statystyk — sprzeciw zgłaszasz mailem.

📝 Strona „Prywatność” zawiera też informacje o administratorze danych, danych konta, logach serwera i usługach zewnętrznych (Google, Mailgun, DigitalOcean Spaces, firma hostingowa).

---

## 5. Najczęstsze pytania i problemy

**Nie widzę dzisiejszych wizyt.**
To normalne. Statystyki obejmują dni do wczoraj. Dzisiejsze dane pojawią się jutro.

**Administrator: zamiast strzałki widzę „—”.**
W poprzednim okresie było 0, więc nie da się policzyć zmiany w procentach.

**Administrator: wzrost jest na czerwono. Czy to błąd?**
Nie. Przy kafelkach „(mniej = lepiej)” — np. czas przekazania i anulowane rezerwacje — wzrost to zła wiadomość, więc jest czerwony.

**Administrator: brakuje kafelka „Wizyty” i sekcji o ruchu.**
Serwis nie zebrał jeszcze wyświetleń stron w tym okresie. Pojawią się dzień po pierwszych zebranych wyświetleniach.

**Administrator: lista szukanych fraz jest pusta, choć wyszukiwań było dużo.**
Frazę pokazujemy dopiero, gdy wystąpi w co najmniej 3 różnych wizytach. Frazy z cyframi albo „@” nie pojawiają się nigdy. To celowa ochrona prywatności.

**Prowadzący: nie widzę przycisku „📊 Statystyki”.**
Przycisk widzą tylko prowadzący grupę. Jeśli jesteś uczestnikiem, poproś prowadzącego.

**Prowadzący: „Przyszło” różni się od tego, co pamiętam.**
Przy otwartej liście obecności liczba zmienia się na bieżąco. Po zamknięciu listy zostaje zamrożona.

**Prowadzący: „obecnych” w 90 dniach nie obejmuje ostatniego spotkania.**
Spotkanie wlicza się do „obecnych” dopiero w dniu, w którym zamknięto jego listę obecności.

**Prowadzący: w kolumnie „Obejrzało” jest „—”.**
To spotkanie odbyło się, zanim zaczęliśmy liczyć wyświetlenia stron.

**Organizacja: nie widzę sekcji „Twoja strona (90 dni)”.**
Sekcja pojawi się, gdy serwis zacznie zbierać wyświetlenia stron.
