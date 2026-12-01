# Sceny grup – przewodnik dla administratorów, organizatorów i uczestników

*Ostatnia aktualizacja: 30 listopada 2026 · Sceny grup, etap 1*

## TL;DR
- **Scena** to obrazek miejsca spotkania (np. ognisko, stół, boisko) z zaznaczonymi miejscami. Na stronie spotkania siedzą na niej osoby, które się zapisały.
- **Administrator** tworzy sceny w module „Sceny” i w „Settings” ustawia **domyślną scenę** oraz **domyślny awatar spotkania**.
- **Organizator** wybiera scenę dla całej grupy („Wygląd grupy”). Dla jednego spotkania może wybrać inną („Wygląd spotkania”).
- **Uczestnik** widzi scenę na stronie spotkania. W wyszukiwarce spotkania, grupy i organizacje mają teraz postać pionowych kafelków z obrazkiem.
- ⚠️ Dopóki administrator nie ustawi domyślnej sceny, grupy bez własnej sceny **nie pokazują żadnej sceny**.

## Key Decisions
- Przewodnik używa wyłącznie zrzutów ekranu z testów E2E. Pokrywały one każdy opisany krok, więc nowych zrzutów nie robiono. Na zrzutach widać testowe nazwy („Ognisko E2E”, „Stół E2E”, „Grupa Sceny E2E”) i proste obrazki testowe w miejsce prawdziwych zdjęć.
- Pomarańczowy znaczek „1 Insight” w lewym dolnym rogu zrzutów pochodzi z narzędzia programistycznego. Użytkownicy go nie zobaczą.
- Nazwy w menu administratora („Settings”, „Plugins”, „Groups”) zostawiono po angielsku, bo tak wyglądają w aplikacji.

## Open Questions / Risks
- **Odświeżenie strony w edytorze sceny** (klawisz F5) wraca do listy scen, a nie do edytowanej sceny. Zmiany są zapisane, wystarczy znów kliknąć scenę.
- **Boczne menu na komputerze** nie podświetla pozycji „Sceny”, gdy moduł jest otwarty. Podświetlona jest pozycja „Plugins”.
- **Przyciski w „Settings”** („Zapisz”, „Wgraj nowy”, „Usuń…”) wyglądają jak zwykły tekst, ale da się je kliknąć.
- **Po wdrożeniu żadna grupa nie ma sceny.** Stare układy (krąg, boisko, stół) znikają, a organizatorzy nie dostają o tym powiadomienia. Najlepiej, żeby administrator od razu przygotował i ustawił domyślną scenę.
- Edytor jest długi, a jego ramka ma własny pasek przewijania. Czasem trzeba przewinąć wewnątrz ramki, a nie całą stronę.

---

## Spis treści
1. [Czym są sceny?](#czym-są-sceny)
2. [Kto z czego korzysta?](#kto-z-czego-korzysta)
3. [Część 1 – Administrator](#część-1--administrator)
4. [Część 2 – Organizator](#część-2--organizator)
5. [Część 3 – Uczestnicy i odwiedzający](#część-3--uczestnicy-i-odwiedzający)
6. [Skąd się bierze scena i obrazek kafelka?](#skąd-się-bierze-scena-i-obrazek-kafelka)
7. [Rozwiązywanie problemów](#rozwiązywanie-problemów)

---

## Czym są sceny?

Scena to **obrazek miejsca spotkania** w pionowym formacie (jak zdjęcie z telefonu: 4 na 5). Na obrazku zaznaczono **miejsca**, czyli kółka, w których „siadają” osoby zapisane na spotkanie. Przykłady:

- ognisko z kocami dookoła,
- stół z krzesłami,
- boisko z ławką.

Sceny zastępują dawne, sztywne układy grupy (krąg, boisko, stół). Teraz administrator może sam przygotować dowolną liczbę scen z własnymi obrazkami, bez pomocy programisty.

Każda scena ma też **awatar**, czyli mały obrazek. Pokazuje się on na kafelkach w wyszukiwarce i na stronie organizacji.

## Kto z czego korzysta?

| Kto | Co robi | Gdzie |
|---|---|---|
| **Administrator** | Tworzy i publikuje sceny, ustawia scenę domyślną i awatar domyślny | Panel admina → „Sceny” i „Settings” |
| **Organizator grupy** | Wybiera scenę grupy albo inną scenę dla jednego spotkania | Edycja grupy, formularz spotkania |
| **Uczestnik i gość** | Ogląda, kto przychodzi, i przegląda kafelki w wyszukiwarce | Strona spotkania, wyszukiwarka |

---

## Część 1 – Administrator

📝 **Co jest potrzebne:** konto z uprawnieniami administratora.

### 1.1. Jak otworzyć moduł „Sceny”

**Na komputerze:** w panelu admina kliknij **„Sceny”** w lewym menu (ikona z maskami teatralnymi, między „Settings” a „Plugins”).

![Lista scen – jeszcze pusta](screenshots/01-admin-plugin-list-empty.png)

**Na telefonie:**

1. Dotknij przycisku menu w panelu admina.
2. Przewiń do sekcji **„PLUGINY”**.
3. Dotknij **„Sceny”**. Menu zamknie się samo, a lista scen się otworzy.

![Menu na telefonie z sekcją „Pluginy”](screenshots/13-mobile-drawer-pluginy.png)

✅ **Co zobaczysz:** nagłówek „Sceny”, przycisk **„＋ Nowy szablon”** i podpowiedź „Kliknij szablon, żeby go edytować. Domyślną scenę wybiera się w Settings.”. Gdy nie ma jeszcze żadnej sceny, pojawi się napis „Nie ma jeszcze żadnej sceny.”.

### 1.2. Jak utworzyć nową scenę

1. **Kliknij „＋ Nowy szablon”.**

   Od razu powstaje szkic o nazwie „Nowy szablon” z 12 miejscami w kole i otwiera się edytor.

   ![Edytor nowej sceny](screenshots/02-editor-new-draft.png)

2. **Uzupełnij podstawowe dane w górnej części:**

   - **Nazwa** – np. „Ognisko w lesie” (do 80 znaków).
   - **Kategoria** – grupuje sceny na listach: Podstawowe, Sport, Przyjęcia, Szkoła, Miejsca publiczne, Święta, Wyjazdy i plener.
   - **Rola organizatora** – podpis, który pojawi się po najechaniu na organizatora, np. „prowadzący” albo „gospodarz” (do 40 znaków, można zostawić puste).
   - **Kolejność** – liczba od 0 do 999. Mniejsza liczba = scena wyżej w swojej kategorii.
   - **Ciemne tło** – zaznacz, jeśli obrazek jest ciemny. Puste miejsca dostaną wtedy jasną obwódkę i będą lepiej widoczne.

   💡 **Wskazówka:** nie musisz niczego zapisywać ręcznie. Każda zmiana zapisuje się sama (zobacz [1.4](#14-autozapis-cofnij-odśwież-i-ponów)).

### 1.3. Edytor sceny krok po kroku

#### Tło (obrazek)

1. Kliknij **„Wgraj tło”** i wybierz zdjęcie JPG, PNG lub WebP (do 15 MB).
2. Obrazek pojawi się na scenie.

⚠️ **Uwaga:** wgranie nowego tła zeruje kadrowanie, czyli ustawienia powiększenia i przesunięcia.

#### Układ miejsc: „Liczba osób” i „Reszta”

W sekcji **„1 Układ miejsc”** ustawiasz, ilu osobom scena ma odpowiadać:

- **Liczba osób** (od 1 do 100) – ile osób zwykle przychodzi na takie spotkanie.
- **Reszta** – ile z nich nie dostanie własnego kółka, tylko trafi do licznika **„+N”** w rogu sceny (ciemne kółko z plusem).

Pod suwakami widać podsumowanie, np. *„13 miejsc na scenie + reszta 3 = 16 osób”*.

#### Suwaki

- **Rozmiar awatarów** (od 2,0 do 8,0) – wielkość kółek na scenie.
- **Miejsca ↔ reszta** – przesuń w prawo, a dojdzie kółko na scenie (ubędzie jedno z reszty). Przesuń w lewo, a kółko zniknie i trafi do reszty. **Liczba osób się nie zmienia.** Na scenie zawsze zostaje co najmniej jedno miejsce.

![Edytor: układ miejsc i ostrzeżenie o nachodzeniu](screenshots/03-editor-overlap-warning.png)

#### Przesuwanie miejsc myszką lub palcem

Na scenie są trzy rodzaje punktów:

- **★ pomarańczowa gwiazdka** – organizator,
- **kółka z numerami** – miejsca. Numer to kolejność zapełniania: osoba zapisana pierwsza siada na miejscu 1,
- **ciemne kółko „+”** – miejsce na licznik reszty („+N”).

Przeciągnij punkt tam, gdzie na zdjęciu są np. krzesła, maty albo koce. Zapis nastąpi, gdy puścisz przycisk myszy.

Przyciski pod sekcją **„4 Miejsca ręcznie”**:

- **„+ Dodaj miejsce”** – dodaje kółko w najwolniejszym miejscu sceny,
- **„Usuń zaznaczone”** – usuwa zaznaczone kółko,
- **„Cofnij”** – cofa ostatnią zmianę.

✅ **Co zobaczysz:** gdy dwa kółka nachodzą na siebie, pod sceną pojawi się ostrzeżenie, np. *„Nachodzą na siebie: 2 i 3”*. Odsuń je, żeby na stronie spotkania osoby się nie zasłaniały.

#### Przesuwanie miejsc klawiaturą

1. Przejdź do punktu klawiszem **Tab** i zaznacz go klawiszem **Enter** albo **spacją**.
2. **Strzałki** przesuwają punkt o mały krok, a **Shift + strzałka** o większy (5 razy dalej).
3. **Delete** albo **Backspace** usuwa zaznaczone miejsce.

❌ Organizatora (★) i punktu reszty („+”) nie da się usunąć. Nie da się też usunąć ostatniego miejsca na scenie.

#### Kadrowanie tła

W sekcji **„3 Dopasowanie”** (aktywnej po wgraniu tła) ustawisz:

- **Powiększenie** (100–250%),
- **Poziomo** i **Pionowo** – przesunięcie obrazka.

Możesz też po prostu **przeciągnąć obrazek** na scenie. Chodzi o to, żeby ważna część zdjęcia (np. ławka) wypadła pod kółkami.

![Kadrowanie tła: powiększenie 135%](screenshots/05-editor-background-fit.png)

#### Awatar sceny

Na dole edytora jest sekcja **„Awatar”**. To obrazek pokazywany na kafelkach w wyszukiwarce i na kartach grup. Widać go w trzech podglądach: kafelek spotkania, karta grupy i pełny kafelek z nazwą.

- Domyślnie awatarem jest **tło sceny w obecnym kadrze**.
- **„Wgraj inny awatar”** – wgrywa osobny obrazek (zapisuje się od razu).
- **„Użyj tła sceny”** – usuwa osobny awatar i wraca do tła.
- Gdy scena nie ma ani tła, ani awatara, kafelki pokażą znak Gooo.

![Sekcja „Awatar” z wgranym obrazkiem](screenshots/06-editor-avatar-uploaded.png)

#### Podgląd

Kliknij **„Podgląd”** nad sceną. Kółka wypełnią się przykładowymi rodzinami (literami), a w rogu pojawi się „+N”. Suwakiem **„Zapisanych w podglądzie”** sprawdzisz, jak scena wygląda przy różnej liczbie zapisanych osób. Wróć przyciskiem **„Edycja”**.

![Podgląd z przykładowymi rodzinami](screenshots/04-editor-preview.png)

### 1.4. Autozapis, „Cofnij”, „Odśwież” i „Ponów”

Edytor **zapisuje zmiany sam**. Status widać w prawym górnym rogu edytora:

- **„Zapisywanie…”** – zmiana właśnie się zapisuje,
- **„Zapisano”** – wszystko jest bezpieczne.

**Cofnij:** przycisk „Cofnij” albo **Ctrl+Z** cofa ostatnie zmiany (do 20 kroków). Cofnięcie też zapisuje się samo.

**Gdy coś pójdzie nie tak:**

- **„Nie udało się zapisać” + przycisk „Ponów”** – np. zerwało się połączenie. Twoje zmiany zostają na ekranie. Kliknij **„Ponów”**, gdy internet wróci.

  ![Błąd zapisu z przyciskiem „Ponów”](screenshots/10-editor-save-error-retry.png)

- **„Ktoś inny zmienił tę scenę. Odśwież stronę.” + przycisk „Odśwież”** – ktoś (np. inny administrator) zmienił tę samą scenę w tym samym czasie. Kliknij **„Odśwież”**, żeby wczytać aktualną wersję, i wprowadź swoje zmiany jeszcze raz.

  ![Konflikt: ktoś inny zmienił scenę](screenshots/08-editor-conflict-409.png)

⚠️ **Gdy próbujesz wyjść, a zapis trwa albo się nie udał**, aplikacja zapyta: **„Odrzucić zmiany?”**.

- **„Wróć do edycji”** – zostajesz i możesz kliknąć „Ponów”.
- **„Odrzuć”** – wychodzisz, a niezapisane zmiany przepadają.

![Okno „Odrzucić zmiany?”](screenshots/09-guard-dialog.png)

💡 **Wskazówka:** odświeżenie strony (F5) w edytorze wraca do listy scen. Twoje zapisane zmiany są bezpieczne, kliknij scenę ponownie.

### 1.5. Publikowanie sceny

Nowa scena jest **szkicem**: organizatorzy jej nie widzą.

1. W edytorze zaznacz pole **„Opublikowany”**.
2. Wróć do listy linkiem **„← Sceny”**.

✅ **Co zobaczysz:** na liście przy scenie pojawi się zielona etykieta **„Opublikowany”** (szkice mają etykietę „Szkic”). Od teraz organizatorzy mogą ją wybrać.

![Lista z opublikowanymi scenami](screenshots/07-plugin-list-published.png)

⚠️ **Wycofanie publikacji:** gdy odznaczysz „Opublikowany”, organizatorzy nie wybiorą już tej sceny. Grupy i spotkania, które już ją mają, **nadal ją pokazują**, dopóki organizator nie wybierze innej.

### 1.6. Ustawienia: „Domyślna scena” i „Domyślny awatar spotkania”

Otwórz **„Settings”** w menu panelu admina.

![Ustawienia: domyślna scena i awatar spotkania](screenshots/11-settings-avatar-uploaded-draft-kept.png)

#### Domyślna scena

Ta scena pokazuje się **w każdej grupie i każdym spotkaniu, które nie mają własnej sceny**.

1. W polu **„Domyślna scena”** wybierz jedną z opublikowanych scen albo **„Brak”**.
2. Kliknij **„Zapisz”** pod polem.

✅ Na liście scen przy wybranej scenie pojawi się etykieta **„Domyślna”**.

![Etykieta „Domyślna” na liście scen](screenshots/12-plugin-list-default-marker.png)

⚠️ **Ważne:** dopóki wybrane jest **„Brak”**, grupy bez własnej sceny **nie mają sceny na stronie spotkania**, a ich kafelki pokazują awatar systemowy (patrz niżej). Zaraz po wdrożeniu tej funkcji tak właśnie jest we wszystkich grupach. Warto więc szybko przygotować jedną dobrą scenę, opublikować ją i ustawić jako domyślną.

💡 Scena ustawiona jako domyślna nie może zostać wycofana. W edytorze pole „Opublikowany” jest wtedy wyłączone z podpowiedzią „To domyślna scena. Najpierw wybierz inną w ustawieniach.”.

#### Domyślny awatar spotkania

To obrazek zastępczy dla kafelków spotkań i grup, które **nie mają sceny z obrazkiem**.

- **„Wgraj nowy”** – wybierz obrazek JPG, PNG lub WebP do 15 MB, najlepiej pionowy (4:5). Zapisuje się od razu, a obok widać podgląd i miniaturę.
- **„Usuń (wróć do koloru marki)”** – usuwa obrazek od razu, bez pytania. Kafelki pokażą wtedy zielone tło z pierwszą literą nazwy grupy.

![Awatar usunięty – kolor marki z literą](screenshots/26-settings-avatar-deleted.png)

💡 Wgranie awatara nie kasuje niezapisanych zmian w innych polach ustawień, ale te pola i tak trzeba zapisać przyciskiem **„Zapisz”**.

---

## Część 2 – Organizator

📝 **Co jest potrzebne:** musisz być organizatorem grupy. Wybierać możesz tylko sceny opublikowane przez administratora.

### 2.1. Wygląd grupy – scena dla całej grupy

Scena grupy pokazuje się na stronach **wszystkich jej spotkań** (chyba że spotkanie ma własną scenę) i na kafelkach grupy w wyszukiwarce.

1. **Otwórz edycję grupy** (np. ikona ołówka „Edytuj grupę” przy grupie).

   Sekcja **„Wygląd grupy”** jest tylko w edycji istniejącej grupy. Przy zakładaniu nowej grupy jej nie ma, więc scenę wybierasz po założeniu grupy.

2. **Wybierz scenę w sekcji „Wygląd grupy”.**

   Pierwsza opcja zależy od ustawień administratora:

   - **„Domyślna scena (nazwa)”** – grupa użyje sceny wybranej przez administratora. Jeśli administrator ją zmieni, zmieni się też u Ciebie.
   - **„Bez sceny”** – pojawia się, gdy administrator nie ustawił sceny domyślnej. Na stronie spotkania nie będzie sceny, a kafelki pokażą awatar systemowy.

   ![Wygląd grupy – opcja „Bez sceny”](screenshots/21-group-picker-bez-sceny.png)

   Niżej są wszystkie opublikowane sceny, pogrupowane w kategorie (np. „PODSTAWOWE”, „PRZYJĘCIA”). Pod nazwą widać liczbę miejsc.

   ![Wybrana scena „Stół E2E”](screenshots/15-group-scene-picker.png)

   💡 Możesz używać klawiatury: strzałki przechodzą między scenami i od razu je wybierają.

3. **Kliknij „Zapisz”** na dole formularza.

✅ **Co zobaczysz:** wybrana scena ma zieloną ramkę i ptaszek. Po zapisaniu pojawi się na stronach spotkań grupy.

**A co, jeśli moja scena ma szary kolor i napis „niedostępny – wycofany przez admina”?**
Administrator wycofał tę scenę. Twoja grupa **nadal ją pokazuje** i możesz ją zostawić. Jeśli jednak wybierzesz inną, do wycofanej nie da się już wrócić (do czasu anulowania formularza).

![Wycofana scena pokazana na szaro](screenshots/23-group-picker-unpublished-current.png)

### 2.2. Wygląd spotkania – inna scena dla jednego spotkania

Przykład: grupa zwykle spotyka się przy stole, ale letnie spotkanie odbywa się przy ognisku. Możesz zmienić scenę **tylko dla tego jednego spotkania**, bez zmiany grupy.

Sekcja **„Wygląd spotkania”** jest w formularzu dodawania i edycji spotkania (terminu).

1. **Otwórz formularz spotkania** i przewiń do **„Wygląd spotkania”**.

2. **Zostaw „Jak w grupie” albo wybierz inną scenę.** Pierwsza opcja, „Jak w grupie”, oznacza: użyj tej samej sceny co grupa. Jej opis podpowiada, co to w praktyce znaczy:

   | Napis | Znaczenie |
   |---|---|
   | „Jak w grupie (nazwa sceny)” | Grupa ma własną scenę. Gdy zmienisz scenę grupy, zmieni się też to spotkanie. |
   | „Jak w grupie (Domyślna scena: nazwa)” | Grupa nie ma własnej sceny, więc działa domyślna scena administratora. |
   | „Jak w grupie (brak sceny)” | Ani grupa, ani administrator nie mają sceny. |

   Aby użyć innej sceny, kliknij ją na liście poniżej. Pojawi się informacja **„Ten termin ma inną scenę niż grupa.”**

   ![Wygląd spotkania – wybrana inna scena niż w grupie](screenshots/16-term-scene-picker-override.png)

3. **Zapisz spotkanie.**

✅ **Efekt:** to spotkanie pokazuje wybraną scenę, a pozostałe spotkania grupy nadal tę z grupy. Aby wrócić do sceny grupy, wybierz ponownie **„Jak w grupie”**.

### 2.3. Podpowiedź „Dodaj scenę grupy”

Jeśli na stronie spotkania nie ma żadnej sceny, jako organizator zobaczysz kartę **„Dodaj scenę grupy”**. Widzisz ją tylko Ty, uczestnicy jej nie widzą.

![Podpowiedź „Dodaj scenę grupy” dla organizatora](screenshots/20-term-page-organizer-no-scene-hint.png)

Kliknij **„Wybierz scenę”**, a przejdziesz prosto do edycji grupy, do sekcji „Wygląd grupy”.

---

## Część 3 – Uczestnicy i odwiedzający

### 3.1. Strona spotkania – „Kto przychodzi”

Gdy spotkanie ma scenę, na górze strony widać sekcję **„Kto przychodzi”**:

- Osoby zapisane siedzą w kółkach na scenie.
- **Ty siedzisz zawsze na scenie** (jeśli się zapisałeś), nawet gdy zapisałeś się późno.
- Dalej siadają rodziny, które coś udostępniają albo przynoszą na zajęcia. Kolorowe znaczki wyjaśnia legenda pod sceną.
- Gdy osób jest więcej niż miejsc, w rogu pojawia się **„+N”**. Kliknij je, a strona przewinie się do pełnej listy zapisanych.
- Najedź na organizatora, żeby zobaczyć jego rolę (np. „gospodarz”).

![Scena na stronie spotkania – uczestnik siedzi, reszta w „+1”](screenshots/18-term-page-participant-viewer-first-plusN.png)

Gdy nikt się jeszcze nie zapisał, scena pokazuje puste, półprzezroczyste miejsca i napis **„Nikt się jeszcze nie zapisał”**.

![Pusta scena przed zapisami](screenshots/17-term-page-organizer-scene-empty.png)

Gdy spotkanie nie ma sceny, sekcji „Kto przychodzi” po prostu nie ma. Lista zapisanych jest jak zawsze niżej na stronie.

![Strona spotkania bez sceny](screenshots/22-term-page-participant-no-scene.png)

### 3.2. Wyszukiwarka – kafelki

W wyszukiwarce, w zakładce **„Spotkania”**, wyniki mają postać pionowych kafelków ułożonych w siatkę: 2 kolumny na telefonie, 3 na tablecie, 4 na komputerze. Kliknięcie kafelka otwiera stronę.

![Cztery rodzaje kafelków](screenshots/32-search-four-tile-kinds.png)

| Kafelek | Co pokazuje |
|---|---|
| **Spotkanie** | Awatar sceny, datę w rogu (np. „SOB 12 GRU”), tytuł, godzinę i miejsce. Może mieć też „+N pkt” za obecność i znaczek „W Twoich grupach”. |
| **Wydarzenie** | Baner wydarzenia u góry, a pod nim biały pasek z napisem „Wydarzenie”, tytułem, godziną i miejscem. |
| **Grupa** | Awatar sceny grupy, nazwę, organizatora i najbliższy termin („Najbliżej: …”). |
| **Organizacja** | Zdjęcie w tle (albo kolorowe tło), logo (albo inicjały) i nazwę. |

![Siatka kafelków na telefonie](screenshots/24-search-grid-375.png)

Pionowe miniatury scen widać też na **stronie organizacji**, na kartach jej grup.

![Karty grup na stronie organizacji](screenshots/30-organization-page-group-cards.png)

---

## Skąd się bierze scena i obrazek kafelka?

**Która scena pokaże się na stronie spotkania?** Aplikacja sprawdza po kolei i bierze pierwszą znalezioną:

1. scena wybrana dla **tego spotkania**,
2. scena wybrana dla **grupy**,
3. **domyślna scena** administratora,
4. brak sceny (sekcja „Kto przychodzi” się nie pokazuje).

**Jaki obrazek pokaże się na kafelku spotkania lub grupy?** Również pierwszy dostępny:

1. awatar wgrany do sceny,
2. tło sceny,
3. **domyślny awatar spotkania** z ustawień,
4. zielone tło z pierwszą literą nazwy.

---

## Rozwiązywanie problemów

| Problem | Rozwiązanie |
|---|---|
| Nie widzę „Sceny” w menu admina | Moduł widzą tylko administratorzy (i osoby zarządzające pluginami). Na telefonie szukaj sekcji „PLUGINY” w menu. |
| Organizator nie widzi mojej nowej sceny | Scena jest szkicem. Zaznacz „Opublikowany” w edytorze. |
| Nie mogę odznaczyć „Opublikowany” | To scena domyślna. Najpierw w „Settings” wybierz inną scenę domyślną (albo „Brak”) i zapisz. |
| W „Settings” nie widzę sceny na liście domyślnych | Do wyboru są tylko sceny opublikowane. |
| „Nie udało się zapisać” | Sprawdź internet i kliknij „Ponów”. Nie zamykaj strony, dopóki nie zobaczysz „Zapisano”. |
| „Ktoś inny zmienił tę scenę. Odśwież stronę.” | Kliknij „Odśwież” i nanieś swoje zmiany ponownie. |
| Nie mogę usunąć ostatniego kółka, gwiazdki albo „+” | Tak ma być: scena zawsze ma organizatora, punkt reszty i co najmniej jedno miejsce. |
| Wgranie obrazka nie działa | Obrazek musi być w formacie JPG, PNG lub WebP i mieć do 15 MB. |
| Po odświeżeniu (F5) edytor wrócił do listy | Zmiany są zapisane. Kliknij scenę na liście, żeby edytować dalej. |
| Moja grupa nagle nie ma sceny ani układu | Stare układy (krąg, boisko, stół) zostały zastąpione scenami. Wybierz scenę w „Wygląd grupy” albo poproś administratora o ustawienie sceny domyślnej. |
| Komunikat „Wybierz opublikowaną scenę.” | Wybrana scena została w międzyczasie wycofana. Wybierz inną. |
| Uczestnicy nie widzą podpowiedzi „Dodaj scenę grupy” | To normalne, bo podpowiedź widzi tylko organizator. |

---

## Powiązane funkcje
- **Wyróżnione rzeczy** – limit ustawiany w tym samym miejscu, w „Settings”.
- **Punkty za obecność** – oznaczenie „+N pkt” na kafelkach spotkań.
- **Strona organizacji** – karty grup z miniaturą sceny.
