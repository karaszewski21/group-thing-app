# Moje sceny — przewodnik dla użytkownika

*Ostatnia aktualizacja: 2 grudnia 2026 · Funkcja: „Sceny grupy, faza 3: biblioteka scen użytkownika”*

## TL;DR
- Każdy zalogowany użytkownik może teraz tworzyć **własne sceny** w **Konto → Moje sceny** (adres `/scenes`).
- Własną scenę wybierasz w edycji grupy i terminu, w sekcji **„Moje sceny”**, obok scen **„Systemowych”**. Zmiana sceny od razu zmienia wygląd każdej grupy i terminu, które z niej korzystają.
- Usunięcie sceny nie psuje grup: termin pokaże wtedy scenę grupy, a grupa scenę domyślną.
- Administrator może **zablokować** scenę z nieodpowiednim obrazem (`/admin/user-scenes`) i ustawia **limit scen** na osobę (`/admin/settings`, domyślnie 20).

## Key Decisions
- Sceny są **prywatne dla autora**. Inni widzą tylko efekt w grupie, terminie i w wyszukiwarce, a nie Twoje imię.
- Zdjęć w scenach **nie sprawdza automat**. Jedyną ochroną jest ręczna blokada przez administratora.
- Link „＋ Utwórz własną scenę” w formularzu **nie pyta o niezapisane zmiany**: wpisane dane formularza czekają na Ciebie po powrocie.
- Zablokowana scena wlicza się do limitu, a jej autor może ją tylko usunąć.

## Open Questions / Risks
- Przy pierwszym otwarciu nowej sceny na wąskim ekranie kreator czasem startuje przewinięty w dół. Wystarczy przewinąć w górę.
- Gdy w formularzu wybierzesz inną scenę zamiast swojej zablokowanej, wyszarzona zablokowana opcja przestaje reagować na kliknięcia bez komunikatu. Aby do niej wrócić, odśwież formularz.
- Na stronie `/admin/settings` pola i przycisk „Zapisz” wyglądają na nieostylowane. To wcześniejszy, znany problem i nie wpływa na działanie.

---

## Spis treści
1. [Czym jest scena?](#czym-jest-scena)
2. [Dla kogo jest ta funkcja?](#dla-kogo-jest-ta-funkcja)
3. [Gdzie znaleźć „Moje sceny”](#gdzie-znaleźć-moje-sceny)
4. [Jak utworzyć nową scenę](#jak-utworzyć-nową-scenę)
5. [Kreator sceny: zakładki i zapisywanie](#kreator-sceny-zakładki-i-zapisywanie)
6. [Jak wybrać własną scenę dla grupy lub terminu](#jak-wybrać-własną-scenę-dla-grupy-lub-terminu)
7. [Jak usunąć scenę](#jak-usunąć-scenę)
8. [Limit scen](#limit-scen)
9. [Scena innego organizatora](#scena-innego-organizatora)
10. [Gdy administrator zablokuje Twoją scenę](#gdy-administrator-zablokuje-twoją-scenę)
11. [Dla administratora: sceny użytkowników](#dla-administratora-sceny-użytkowników)
12. [Dla administratora: limit scen](#dla-administratora-limit-scen)
13. [Na telefonie](#na-telefonie)
14. [Porady](#porady)
15. [Rozwiązywanie problemów](#rozwiązywanie-problemów)

---

## Czym jest scena?

**Scena** to obrazek, na którym widać miejsca uczestników spotkania, na przykład koc na trawie, stół albo ognisko. Uczestnicy „siadają” na kolejnych miejscach, gdy zapisują się na termin.

Scena ma:
- **układ miejsc**: ile osób mieści się na obrazku i gdzie siedzą;
- **tło**: zdjęcie albo kolor;
- **awatar**: mały obrazek pokazywany na kafelkach, np. w wyszukiwarce;
- **nazwę** i opcjonalną **rolę organizatora**, np. „gospodarz”.

Dotąd sceny przygotowywał tylko administrator (to sceny **„Systemowe”**). Teraz możesz też zrobić **własne** i używać ich we wszystkich swoich grupach i terminach.

💡 **Dobrze wiedzieć**: scena jest jedna, a może jej używać wiele grup. Gdy poprawisz scenę, zmiana pojawi się od razu wszędzie, gdzie jest wybrana. Nic nie trzeba kopiować.

## Dla kogo jest ta funkcja?

- **Organizatorzy grup**, którzy chcą, żeby ich spotkania wyglądały po swojemu, np. ze zdjęciem z prawdziwego miejsca spotkań.
- **Każdy zalogowany użytkownik**: scenę możesz przygotować zawczasu, zanim założysz grupę.
- **Administratorzy**, którzy pilnują, żeby obrazy w scenach były w porządku, i ustalają limit scen.

📝 **Wymagania**: musisz być zalogowany. Gość, który wejdzie na `/scenes`, trafi na stronę logowania, a po zalogowaniu wróci do scen.

---

## Gdzie znaleźć „Moje sceny”

1. **Otwórz „Konto”** w dolnym menu.

2. **Kliknij „Moje sceny”**. Pozycja znajduje się zaraz pod „Moje terminy”.

   ![Konto z pozycją „Moje sceny”](screenshots/03-account-moje-sceny-link.png)

   ✅ **Co zobaczysz**: stronę **„Sceny”** z dwiema częściami.
   - **Moje sceny**: Twoje sceny i licznik w rogu, np. „3 z 20” (masz 3, możesz mieć 20).
   - **Systemowe**: sceny od administratora, pogrupowane w kategorie (np. Podstawowe, Przyjęcia, Wyjazdy i plener). Tych scen nie edytujesz, ale możesz je wybrać w grupie.

   ![Strona „Sceny” bez własnych scen](screenshots/02-scenes-library-empty.png)

Gdy masz już sceny, każdy kafelek pokazuje obrazek, nazwę, liczbę miejsc i informację, gdzie scena jest używana, np. **„Używana: 1 grupa”**, **„Używana: 1 termin”** albo **„Nieużywana”**.

![Moje sceny z oznaczeniami użycia](screenshots/12-scenes-library-usage-tags.png)

---

## Jak utworzyć nową scenę

Własna scena przydaje się, gdy żadna scena systemowa nie pasuje do Twoich spotkań, np. gdy spotykacie się zawsze przy tym samym ognisku.

**Kroki**:

1. **Kliknij kafelek „＋ Nowa scena”** na stronie „Sceny”.

   Aplikacja od razu tworzy szkic o nazwie **„Nowa scena”** (12 miejsc, kategoria „Podstawowe”) i otwiera kreator.

2. **Ustaw nazwę i układ** w kreatorze (szczegóły w następnej części).

3. **Gotowe.** Nie ma przycisku „Zapisz”, bo zmiany zapisują się same.

💡 **Wskazówka**: jeśli wrócisz przyciskiem „Wstecz” w przeglądarce, trafisz na listę scen, a nie z powrotem do tworzenia. Drugi szkic nie powstanie.

---

## Kreator sceny: zakładki i zapisywanie

Na górze kreatora jest pasek z:
- linkiem **„‹ Sceny”** (powrót do listy),
- **nazwą sceny**,
- **stanem zapisu**: „Zapisywanie…”, **„Zapisano”** albo „Nie zapisano”,
- przyciskiem **„Usuń scenę”**.

Pod paskiem po lewej jest podgląd sceny, a po prawej ustawienia.

![Kreator sceny ze stanem „Zapisano”](screenshots/05-editor-desktop-autosaved.png)

### Dane sceny
- **Nazwa**: np. „Ognisko nad Wisłą”.
- **Kategoria**: np. Podstawowe.
- **Rola organizatora**: opcjonalna, np. „gospodarz”.

⚠️ Nazwa i rola są sprawdzane tak jak inne teksty w aplikacji. Nie mogą zawierać obraźliwych słów ani danych kontaktowych, np. numeru telefonu. W takim wypadku zapis się nie uda: zobaczysz „Nie zapisano” i przycisk **„Ponów”**. Popraw tekst i kliknij „Ponów”.

### Układ
- **Liczba osób** i **Reszta**: ile osób siedzi na scenie, a ile „obok” (reszta).
- **Rozmiar awatarów**: wielkość kółek z uczestnikami.
- **Miejsca ręcznie**: przeciągnij kółka tam, gdzie na zdjęciu są krzesła albo koce. Numer kółka to kolejność zajmowania miejsc.

### Tło
- **„Wgraj tło”**, a gdy tło już jest, **„Zmień tło”**: zdjęcie JPG, PNG lub WebP, do 15 MB.
- **Powiększenie**: dopasowanie zdjęcia do sceny.
- **„Ciemne tło”**: zaznacz, jeśli zdjęcie jest ciemne. Napisy na scenie będą wtedy jasne i czytelne.

![Kreator z wgranym tłem](screenshots/06-editor-background-avatar-uploaded.png)

### Awatar sceny
- **„Wgraj awatar”**: mały obrazek pokazywany na kafelkach, np. w wyszukiwarce.
- **„Użyj tła sceny”**: zamiast osobnego awatara kafelek pokaże fragment tła.

💡 Gdy scena nie ma ani tła, ani awatara, kafelki pokazują **awatar systemowy**, czyli obrazek ustawiony przez administratora. Mówi o tym podpowiedź w kreatorze: „Bez tła i awatara kafelki pokazują awatar systemowy.”

![Sekcja „Awatar sceny” z podpowiedzią o awatarze systemowym](screenshots/34-editor-avatar-section-hint.png)

### Gdy zapis się nie uda
Jeśli zapis trwa albo się nie udał, a Ty spróbujesz wyjść, zobaczysz pytanie **„Odrzucić zmiany?”**.
- **„Wróć do edycji”**: zostajesz w kreatorze i możesz poprawić zmiany.
- **„Wyjdź mimo to”**: wychodzisz, a niezapisane zmiany przepadają.

![Okno „Odrzucić zmiany?”](screenshots/07-editor-save-error-guard-dialog.png)

---

## Jak wybrać własną scenę dla grupy lub terminu

**Co jest potrzebne**: musisz być organizatorem grupy.

**Kroki**:

1. **Otwórz edycję grupy** (sekcja **„Scena spotkań”**) albo edycję lub dodawanie terminu (sekcja **„Wygląd spotkania”**).

2. **Wybierz scenę.** Lista ma kolejno:
   - pierwszą opcję: w grupie **„Domyślna scena (…)”**, w terminie **„Jak w grupie (…)”**;
   - **Moje sceny**: Twoje sceny;
   - link **„＋ Utwórz własną scenę”**;
   - **Systemowe · kategoria**: sceny administratora.

   ![Wybór sceny w grupie: Moje sceny i Systemowe](screenshots/09-group-picker-sections.png)

3. **Zapisz formularz** tak jak zwykle.

✅ **Co zobaczysz**: na stronie terminu uczestnicy (także niezalogowani) widzą Twoją scenę, a w wyszukiwarce kafelek grupy pokazuje jej awatar.

![Strona terminu z własną sceną](screenshots/13-term-page-anon-own-scene.png)

### „＋ Utwórz własną scenę” z formularza

Brakuje pasującej sceny? Kliknij **„＋ Utwórz własną scenę”**. Przejdziesz do kreatora i nie stracisz tego, co już wpisałeś w formularzu.

1. Kliknij link. Otworzy się kreator nowej sceny.
2. Przygotuj scenę.
3. Wróć przyciskiem „Wstecz” albo otwórz formularz ponownie.

✅ **Co zobaczysz**: formularz ma wpisane wcześniej dane (np. nazwę, opis, liczbę miejsc), a nowa scena czeka w „Moje sceny”, gotowa do wybrania.

![Formularz grupy po powrocie: dane zachowane, własna scena wybrana](screenshots/10-group-picker-draft-kept-own-selected.png)

![Edycja terminu po powrocie z kreatora](screenshots/11-term-picker-draft-kept.png)

![Dodawanie terminu po powrocie z kreatora](screenshots/33-add-term-draft-kept.png)

💡 **Wskazówka**: w terminie opcja „Jak w grupie (…)” oznacza, że termin używa sceny grupy. Wybierz inną scenę tylko wtedy, gdy ten jeden termin ma wyglądać inaczej.

---

## Jak usunąć scenę

1. **Otwórz scenę** z listy „Moje sceny”.
2. **Kliknij „Usuń scenę”** w prawym górnym rogu.
3. **Przeczytaj komunikat.** Aplikacja pokazuje, gdzie scena jest używana:
   - nieużywana: „Scena „…” nie jest nigdzie używana. Usunięcie jest nieodwracalne.”;
   - używana: „Scena „…” jest używana w 1 grupie i 1 terminie. Po usunięciu pokażą one scenę grupy albo scenę domyślną.”
4. **Kliknij „Usuń scenę”**, żeby potwierdzić, albo **„Anuluj”**.

![Usuwanie nieużywanej sceny](screenshots/08-delete-dialog-unused.png)

![Usuwanie sceny używanej w terminie](screenshots/22-delete-dialog-used-in-term.png)

**Co się stanie z grupami i terminami?** Nic się nie zepsuje:
- **termin**, który miał tę scenę, pokaże **scenę swojej grupy**;
- **grupa**, która miała tę scenę, pokaże **scenę domyślną** administratora.

![Termin po usunięciu sceny pokazuje scenę grupy](screenshots/23-term-falls-back-to-group-own-scene.png)

⚠️ **Uwaga**: usunięcie jest **nieodwracalne**. Dotyczy też grup, które prowadzi inny organizator, jeśli wybrał Twoją scenę jako bieżącą (patrz [Scena innego organizatora](#scena-innego-organizatora)).

---

## Limit scen

Każdy użytkownik może mieć ograniczoną liczbę własnych scen. Domyślnie jest to **20**, ale limit ustala administrator. Licznik „X z Y” widzisz przy nagłówku „Moje sceny”.

Gdy dojdziesz do limitu:
- zobaczysz komunikat, np. **„Masz już 1 scenę — to limit. Usuń nieużywaną scenę, żeby dodać nową.”**;
- kafelek „＋ Nowa scena” będzie nieaktywny.

![Osiągnięty limit scen](screenshots/27-library-limit-reached.png)

Jeśli mimo to wejdziesz w „＋ Utwórz własną scenę” z formularza, kreator pokaże ten sam komunikat i szkic nie powstanie.

![Kreator przy osiągniętym limicie](screenshots/28-scenes-new-at-limit-409.png)

Gdy administrator ustawi limit na 0, zobaczysz: **„Dodawanie własnych scen jest wyłączone.”** Twoje dotychczasowe sceny zostają i nadal możesz ich używać.

![Dodawanie scen wyłączone](screenshots/29-library-limit-zero.png)

💡 Zablokowane sceny też wliczają się do limitu. Usuń te, których nie potrzebujesz.

---

## Scena innego organizatora

Gdy grupę przejmuje inny organizator (albo prowadzicie ją na zmianę), w grupie może być wybrana scena, którą przygotował ktoś inny. W edycji grupy zobaczysz ją na górze sekcji „Moje sceny” z oznaczeniem **„Scena innego organizatora”** i notką:

> „Możesz ją zostawić albo wybrać inną. Nie możesz jej edytować ani użyć w innych grupach.”

![Scena innego organizatora w formularzu grupy](screenshots/15-coorganizer-foreign-scene-option.png)

Co możesz:
- ✅ zapisać grupę bez zmian, a scena zostanie;
- ✅ wybrać inną scenę (swoją albo systemową).

Czego nie możesz:
- ❌ edytować tej sceny;
- ❌ wybrać jej w innej grupie lub terminie.

---

## Gdy administrator zablokuje Twoją scenę

Administrator może zablokować scenę, np. gdy tło zawiera nieodpowiednie zdjęcie. Wtedy:

- na liście „Moje sceny” kafelek jest **wyszarzony** i ma oznaczenie **„Zablokowana przez administratora”**;

  ![Zablokowana scena na liście](screenshots/19-library-blocked-tile.png)

- po otwarciu sceny nie zobaczysz kreatora, tylko kartę z wyjaśnieniem: *„Ta scena nie jest pokazywana w grupach i terminach — w jej miejscu wyświetla się scena domyślna. Nie możesz jej wybrać w nowej grupie. Możesz ją usunąć.”*

  ![Karta zablokowanej sceny](screenshots/20-editor-blocked-card.png)

- **grupy i terminy**, które jej używały, pokazują zamiast niej scenę grupy albo scenę domyślną;
- jeśli grupa ma tę scenę już wybraną, w formularzu zobaczysz ją wyszarzoną. Możesz zapisać grupę bez zmian, ale nie wybierzesz tej sceny w nowym miejscu.

  ![Zablokowana scena w formularzu grupy](screenshots/21-picker-own-blocked-current.png)

**Co możesz zrobić?** Zablokowaną scenę możesz tylko **usunąć** („Usuń scenę”) i przygotować nową z innym obrazem. Jeśli uważasz, że blokada to pomyłka, skontaktuj się z administratorem.

![Usuwanie zablokowanej sceny używanej w grupie i terminie](screenshots/24-delete-blocked-scene-group-and-term.png)

---

## Dla administratora: sceny użytkowników

Panel administratora: **„User scenes”** w menu, zaraz po „Settings” (adres `/admin/user-scenes`). Ta część panelu jest po angielsku.

Zdjęć w scenach użytkowników **nie sprawdza automat**. Ta strona pozwala znaleźć i ukryć nieodpowiednie sceny.

![Lista scen użytkowników](screenshots/16-admin-user-scenes-list.png)

Na stronie:
- **filtry**: „All (n)”, „Active (n)” i „Blocked (n)”;
- kolumny: miniatura, nazwa sceny z rolą, właściciel, gdzie jest używana (np. „1 group”), data utworzenia, status (Active/Blocked) i akcja.

### Jak zablokować scenę
1. Kliknij **„Block”** przy scenie.
2. Przeczytaj potwierdzenie **„Block this scene?”**. Mówi ono, gdzie scena jest używana i że grupy pokażą scenę grupy albo domyślną.
3. Kliknij **„Block”**.

![Potwierdzenie blokady](screenshots/17-admin-block-confirm.png)

✅ **Co zobaczysz**: status **Blocked**, a liczniki filtrów się zmienią. Scena od razu znika ze wszystkich grup, terminów i kafelków. Właściciel widzi ją jako zablokowaną i nie może jej edytować ani wybrać w nowym miejscu.

![Lista po zablokowaniu](screenshots/18-admin-after-block.png)

### Jak odblokować
Kliknij **„Unblock”**. Działa od razu, bez potwierdzenia, a scena wraca tam, gdzie była wybrana.

💡 Blokada nie usuwa sceny ani jej plików. Usunąć scenę może tylko jej właściciel.

---

## Dla administratora: limit scen

Na stronie **`/admin/settings`** jest pole **„Limit scen na użytkownika”**:
- wartość od **0 do 100** (domyślnie 20);
- **0** wyłącza tworzenie nowych scen;
- obniżenie limitu **nie usuwa** istniejących scen. Użytkownicy powyżej limitu po prostu nie dodadzą nowych.

Przy błędnej wartości (np. 101) pojawi się czerwony komunikat, a „Zapisz” będzie nieaktywny.

![Błędna wartość limitu](screenshots/25-admin-settings-limit-invalid.png)

![Zapisany limit](screenshots/26-admin-settings-limit-saved.png)

📝 Sceną domyślną (tą, którą widzą grupy bez wybranej sceny) może być **tylko scena systemowa**. Sceny użytkowników nie pojawiają się w tym wyborze.

---

## Na telefonie

Wszystko działa także na telefonie:
- lista scen ma dwa kafelki w rzędzie;
- kreator dzieli ustawienia na zakładki **„Układ”**, **„Tło”**, **„Awatar”** i **„Dane”**.

![Moje sceny na telefonie](screenshots/30-mobile-scenes-library.png)

![Kreator na telefonie, zakładka „Dane”](screenshots/32-mobile-editor-dane-tab.png)

---

## Porady

- 💡 **Jedna scena, wiele grup.** Przygotuj scenę raz i wybieraj ją wszędzie. Poprawka zmieni wygląd we wszystkich miejscach naraz.
- 💡 **Nazywaj sceny opisowo**, np. „Ognisko na działce” zamiast „Nowa scena”. Łatwiej je potem znaleźć w formularzu.
- 💡 **Przed usunięciem sprawdź oznaczenie „Używana: …”** na kafelku.
- 💡 **Ciemne zdjęcie?** Zaznacz „Ciemne tło”, żeby napisy na scenie były czytelne.
- ❌ **Nie wpisuj w nazwie sceny telefonu ani e-maila.** Zapis zostanie odrzucony.

---

## Rozwiązywanie problemów

**„Nie zapisano” w kreatorze**
Najczęściej nazwa lub rola zawiera dane kontaktowe albo niedozwolone słowa. Popraw tekst i kliknij „Ponów”.

**„Masz już N scen — to limit…”**
Usuń nieużywaną scenę (oznaczenie „Nieużywana”) albo poproś administratora o wyższy limit.

**„Dodawanie własnych scen jest wyłączone.”**
Administrator ustawił limit na 0. Możesz dalej używać scen, które już masz, i scen systemowych.

**„Wybierz scenę systemową albo jedną ze swoich scen.” przy zapisie grupy lub terminu**
Wybrana scena została w międzyczasie usunięta, zablokowana albo należy do kogoś innego. Wybierz inną scenę i zapisz ponownie.

**„Ta scena jest zablokowana przez administratora.”**
Scenę zablokowano. Nie da się jej edytować, ale możesz ją usunąć (patrz [Gdy administrator zablokuje Twoją scenę](#gdy-administrator-zablokuje-twoją-scenę)).

**„Ktoś inny zmienił tę scenę. Odśwież stronę.”**
Scena była otwarta w innej karcie albo na innym urządzeniu. Odśwież stronę i wprowadź zmianę jeszcze raz.

**„Dodawanie zdjęć jest chwilowo niedostępne”**
Chwilowy problem z przechowywaniem zdjęć. Spróbuj później. Pozostałe ustawienia sceny zapisują się normalnie.

**Kreator na telefonie otworzył się przewinięty w dół**
Przewiń w górę, scena jest nad ustawieniami.

---

## Powiązane funkcje
- **Grupy i terminy**: wybór sceny w „Scena spotkań” (grupa) i „Wygląd spotkania” (termin).
- **Wyszukiwarka**: kafelki grup i terminów pokazują awatar wybranej sceny.
- **Panel administratora → Settings**: scena domyślna, awatar systemowy i limit scen.
