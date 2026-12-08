## TL;DR
- Zasada jest prosta: **organizujesz albo wystawiasz rzeczy, więc widać Twoją organizację. Przychodzisz na cudze spotkanie jako gość, więc widać Ciebie** (imię z profilu).
- Jeśli prowadzisz organizację, ktoś, kto otworzy adres Twojego profilu, Twoich rzeczy, spotkań albo grup, trafi od razu na odpowiednią stronę organizacji. Ty na swoim profilu zostajesz i widzisz kartę „Prowadzisz organizację …”.
- Strony organizacji („Spotkania”, „Najbliższa okazja do odbioru”) pokazują tylko terminy samej organizacji, bez spotkań, na które chodzisz jako gość.
- Osoby bez organizacji mają teraz działające strony „Grupy” i „terminy grupy”.

## Key Decisions
- Przewodnik jest dla organizatorów i gości, którzy nie są osobami technicznymi. Nie pokazuje adresów API ani kodu.
- Zrzuty ekranu pochodzą z testów w przeglądarce (widok telefonu, konta testowe z prefiksem „E2E”). Nie robiliśmy nowych zrzutów.
- Miejsca, w których zmieniła się nazwa (lista rzeczy na terminie, nagłówek czatu, propozycje zamiany), opisujemy tylko słowami, bo nie było ich na zrzutach z testów. Zrzut ma tylko „Moje rezerwacje”.

## Open Questions / Risks
- Zrzuty pochodzą z wersji deweloperskiej. W lewym dolnym rogu widać pomarańczową plakietkę „1 Insight”. Użytkownicy jej nie zobaczą.
- Po założeniu organizacji może minąć do około minuty, zanim stare adresy osoby zaczną przenosić niezalogowanych gości na stronę organizacji.
- Stare linki do pojedynczego wydarzenia albo terminu (z numerem osoby w adresie) nie przenoszą na adres organizacji. Mimo to działają i pokazują organizację jako organizatora.

---

# Kto jest widoczny: Ty czy Twoja organizacja?

*Ostatnia aktualizacja: 8 grudnia 2026*

## Spis treści

1. [O co chodzi?](#o-co-chodzi)
2. [Kogo to dotyczy?](#kogo-to-dotyczy)
3. [Jedna zasada w skrócie](#jedna-zasada-w-skrócie)
4. [Gdy prowadzisz organizację](#gdy-prowadzisz-organizację)
5. [Gdy nie masz organizacji: Twoje grupy i terminy](#gdy-nie-masz-organizacji-twoje-grupy-i-terminy)
6. [Gdzie teraz widać nazwę organizacji](#gdzie-teraz-widać-nazwę-organizacji)
7. [Wskazówki](#wskazówki)
8. [Co jeśli…? (rozwiązywanie problemów)](#co-jeśli-rozwiązywanie-problemów)

---

## O co chodzi?

Wiele osób w aplikacji ma dwie „twarze”:

- **Siebie**: osobę z imieniem i zdjęciem na profilu.
- **Swoją organizację**, na przykład „Akademia Orlik” albo „Klub Planszówek z Nowej Dęby”, jeśli ją założyły.

Wcześniej te dwie twarze czasem się myliły. Na stronie organizacji pojawiały się na przykład spotkania, na które jej założyciel szedł prywatnie jako gość. Teraz aplikacja trzyma się jednej, prostej zasady, więc goście zawsze wiedzą, z kim mają do czynienia.

---

## Kogo to dotyczy?

| Kim jesteś | Co się dla Ciebie zmienia |
|---|---|
| 🏢 **Prowadzisz organizację** | Goście, którzy otworzą Twój osobisty adres, trafią na stronę organizacji. Na stronie organizacji widać tylko jej własne terminy. |
| 👤 **Organizujesz spotkania bez organizacji** | Twoje strony „Grupy” i terminy grup działają. Możesz je wysyłać gościom. |
| 🙋 **Jesteś gościem albo rezerwujesz rzeczy** | Przy rzeczach i spotkaniach widzisz nazwę organizacji, która je wystawia, a w czatach i na listach gości dalej widzisz zwykłe imiona. |

---

## Jedna zasada w skrócie

> **Organizujesz albo wystawiasz, więc widać organizację.**
> **Przychodzisz jako gość, więc widać Ciebie.**

Przykład: Anna prowadzi organizację „Akademia Orlik”.

- Gdy Anna **wystawia rower do oddania**, inni widzą „od Akademia Orlik”.
- Gdy Anna **organizuje spotkanie**, organizatorem jest „Akademia Orlik”.
- Gdy Anna **zapisuje się jako gość** na cudze wydarzenie, na liście uczestników widać po prostu „Anna”.
- Gdy Anna **pisze na czacie**, przy jej wiadomościach widać „Anna”.

💡 **Wskazówka**: nie musisz niczego ustawiać. Aplikacja sama sprawdza, czy prowadzisz organizację, i dobiera właściwą nazwę.

---

## Gdy prowadzisz organizację

### Goście trafiają na stronę organizacji

Ktoś mógł zapisać stary link do Twojego osobistego profilu albo dostać go od znajomego. Gdy go otworzy, aplikacja **sama przeniesie go na stronę Twojej organizacji**.

Działa to dla wszystkich Twoich osobistych adresów:

| Gość otwiera Twój osobisty… | …i trafia na stronę organizacji |
|---|---|
| profil | stronę główną organizacji |
| listę rzeczy | „Rzeczy” organizacji |
| listę spotkań | „Spotkania” organizacji |
| listę grup | „Grupy” organizacji |
| terminy jednej grupy | terminy tej samej grupy na stronie organizacji |

![Gość, który otworzył osobisty profil, widzi stronę organizacji](screenshots/03-anon-profile-redirected-to-org.png)

✅ **Co zobaczy gość**: przez chwilę stronę „Wczytywanie…”, a potem stronę organizacji z jej nazwą, grupami i najbliższymi spotkaniami.

💡 **Wskazówka**: przycisk „Wstecz” w przeglądarce nie wraca na stary adres, tylko na stronę, którą gość oglądał wcześniej. Nie utknie więc w pętli.

### Ty zostajesz na swoim profilu

Jest jeden wyjątek: **Ty sam**. Gdy w menu wybierzesz „Mój profil”, zostajesz na swoim osobistym profilu i możesz go dalej edytować: zmienić design, dodać baner, zdjęcia do galerii albo kilka słów o sobie.

Na dole profilu zobaczysz kartę:

> **Prowadzisz organizację {nazwa}**
> Odwiedzający ten adres trafiają na stronę organizacji.
> **[Przejdź do strony organizacji]**

![Właściciel na swoim profilu z kartą „Prowadzisz organizację…”](screenshots/09-owner-profile-stays-with-org-card.png)

**Jak przejść na stronę organizacji**:

1. **Otwórz swój profil.** Wybierz „Konto”, a potem „Mój profil”.
2. **Przewiń na sam dół.** Znajdziesz tam kartę „Prowadzisz organizację …”.
3. **Kliknij „Przejdź do strony organizacji”.** Zobaczysz swoją organizację tak, jak widzą ją goście.

⚠️ **Ważne**: karta przypomina, że **goście nie widzą Twojego osobistego profilu**. To, co ustawisz na profilu, zobaczysz tylko Ty. Jeśli chcesz coś pokazać gościom, zmień to na stronie organizacji.

💡 **Wskazówka**: przeniesienie dotyczy tylko profilu. Gdy sam otworzysz swoje osobiste „Spotkania” albo „Rzeczy”, też trafisz na wersję organizacji.

### Na stronie organizacji widać tylko jej własne terminy

Strona „Spotkania” organizacji i pole „Najbliższa okazja do odbioru” pokazują teraz **tylko**:

- terminy grup, które prowadzi organizacja,
- wydarzenia, które organizacja sama stworzyła.

**Nie pokazują** spotkań, na które idziesz prywatnie jako gość. Twoje prywatne plany zostają prywatne, a goście nie myślą, że organizujesz coś, co organizuje ktoś inny.

![Strona „Spotkania” organizacji z jej dwoma własnymi terminami](screenshots/05-anon-meetings-redirected-own-dates-only.png)

✅ **Co powinieneś zobaczyć**: na zrzucie organizacja ma dokładnie 2 zaplanowane spotkania: spotkanie grupy i własne wydarzenie. Wydarzenie innej osoby, na które zapisał się założyciel, się tu nie pojawia.

![Strona „Rzeczy” organizacji: najbliższa okazja do odbioru to jej własne wydarzenie](screenshots/11-org-e-items-nearest-own-only.png)

✅ **Co powinieneś zobaczyć**: w polu „Najbliższa okazja do odbioru” jest najbliższe **własne** wydarzenie organizacji (tu 28 grudnia), a nie wcześniejsze cudze wydarzenie, na które idzie założyciel.

---

## Gdy nie masz organizacji: Twoje grupy i terminy

Jeśli organizujesz spotkania **bez zakładania organizacji**, masz teraz działające strony z Twoimi grupami. Wcześniej linki „Moje grupy” → terminy i „Inne terminy grupy” prowadziły do strony błędu. Teraz otwierają poprawne strony.

### Jak zobaczyć swoje grupy

1. **Otwórz listę swoich grup.** W „Moje grupy” kliknij link do terminów grupy. Możesz też otworzyć stronę „Grupy” z Twojego profilu.

   Na górze widać pasek z Twoim imieniem i linkiem „← Profil”. Niżej jest napis „Grupy” z liczbą grup i karty grup.

   ![Strona „Grupy” osoby bez organizacji](screenshots/01-person-a-groups.png)

   ✅ **Co powinieneś zobaczyć**: każda karta pokazuje nazwę grupy, najbliższy termin (np. „Najbliższy: Wt 15 gru, 10:35”) i liczbę terminów.

2. **Kliknij kartę grupy.** Otworzy się strona tej grupy z najbliższym terminem.

   ![Strona terminów grupy osoby bez organizacji](screenshots/02-person-a-group-terms.png)

   ✅ **Co powinieneś zobaczyć**:
   - link „← Wszystkie grupy”, który wraca do listy grup,
   - obraz sceny grupy i plakietkę „Grupa”,
   - kartę „Najbliższy termin” z przyciskiem „Zobacz i zapisz się →”,
   - listę „Kolejne terminy”, jeśli grupa ma ich więcej.

💡 **Wskazówka**: możesz skopiować adres tej strony i wysłać go gościom, na przykład na Messengerze albo WhatsAppie. Zobaczą wszystkie Twoje publiczne terminy w jednym miejscu.

### Gdy nie masz jeszcze żadnej grupy

Strona „Grupy” wtedy też działa. Zobaczysz „0 grup” i krótki komunikat.

![Pusta strona „Grupy”](screenshots/13-person-groups-empty-state.png)

✅ **Co powinieneś zobaczyć**: „{Twoje imię} nie ma teraz publicznych grup”.

📝 **Uwaga**: na tej stronie widać tylko grupy **publiczne**. Grupy prywatne się na niej nie pokazują.

---

## Gdzie teraz widać nazwę organizacji

Jeśli osoba, która wystawia rzecz albo jest jej właścicielem, prowadzi organizację, w tych miejscach zobaczysz **nazwę organizacji** zamiast imienia:

| Miejsce | Co widzisz |
|---|---|
| **Moje rezerwacje** | „od {nazwa organizacji}” przy zarezerwowanej rzeczy |
| **Lista rzeczy na terminie** | kto wystawia daną rzecz |
| **Komunikat po rezerwacji z odbiorem osobistym** | „…ustal szczegóły z {nazwa organizacji} na czacie” |
| **Czat o rzeczy** | nagłówek „Rozmowa z: {nazwa organizacji}”, gdy rozmawiasz z właścicielem rzeczy |
| **Propozycje zamiany** | nazwa osoby, która proponuje zamianę |

![„Moje rezerwacje”: rzecz „od E2E Org B 722501”](screenshots/12-moje-rezerwacje-owner-org-name.png)

✅ **Co powinieneś zobaczyć**: na zrzucie zarezerwowany rower jest „od E2E Org B 722501”, czyli od organizacji, a nie od jej założyciela.

### Gdzie dalej widać imię osoby

W tych miejscach chodzi o **człowieka**, więc nic się nie zmienia:

- 🙋 **listy uczestników** spotkań i wydarzeń (goście),
- 📦 kto **zarezerwował** rzecz (np. „Zarezerwowana · przez Jan”),
- 💬 **autor wiadomości** na czacie,
- 💬 nagłówek czatu u **właściciela rzeczy**: widzi imię osoby, która pyta, nawet jeśli ta osoba sama ma organizację.

💡 **Wskazówka**: powiadomienia, które przyszły **przed** tą zmianą, zostają takie, jakie były. Nowe powiadomienia już pokazują nazwę według nowej zasady.

---

## Wskazówki

- ✅ **Udostępniaj adres organizacji.** Jeśli masz organizację, wysyłaj gościom jej adres. Stare osobiste linki też zadziałają, ale adres organizacji jest krótszy i ładniejszy.
- ✅ **Bez organizacji też możesz się dzielić.** Wysyłaj gościom link do strony „Grupy” albo do terminów konkretnej grupy.
- 💡 **Twój osobisty profil jest dla Ciebie.** Gdy prowadzisz organizację, goście go nie zobaczą. Rzeczy, które chcesz pokazać innym, opisuj na stronie organizacji.
- 💡 **Chodzisz na cudze spotkania?** Spokojnie. Nie pojawią się one na stronie Twojej organizacji, a na liście gości będziesz widoczny pod swoim imieniem.

---

## Co jeśli…? (rozwiązywanie problemów)

### Otwieram link do profilu znajomego, a widzę stronę jakiejś organizacji

To nie błąd. Znajomy prowadzi tę organizację, więc aplikacja pokazuje Ci jego stronę „publiczną”. Wszystkie jego spotkania i rzeczy znajdziesz właśnie tam.

### Prowadzę organizację, ale goście dalej widzą mój osobisty profil

Zaraz po założeniu organizacji przeniesienie może zacząć działać dopiero po **około minucie**. Poczekaj chwilę i poproś gościa, żeby odświeżył stronę.

### Na stronie mojej organizacji brakuje spotkania, na które się zapisałem

Tak ma być. Strona organizacji pokazuje tylko spotkania, które **organizacja prowadzi**. Spotkania, na które idziesz jako gość, znajdziesz na stronach tych spotkań i u ich organizatorów, a nie na stronie swojej organizacji.

### Widzę komunikat „Ta strona nie istnieje albo nie jest publiczna.”

![Komunikat „Nie znaleziono strony”](screenshots/14-party-groups-not-found.png)

Może to oznaczać, że:

- link jest niepełny albo ma literówkę,
- konto, do którego prowadzi link, nie istnieje,
- strona nie jest publiczna.

Jeśli zamiast tego widzisz „Ta grupa nie istnieje albo nie jest publiczna.”, grupa jest **prywatna**, została usunięta albo należy do innej osoby. Poproś organizatora o aktualny link.

### Mam organizację, ale chcę zmienić coś na swoim osobistym profilu

Możesz to zrobić jak dawniej: „Konto” → „Mój profil”. Ty zostajesz na swoim profilu i możesz go edytować. Pamiętaj tylko, że goście go nie zobaczą.

---

## Powiązane funkcje

- **Strona organizacji i „Zmień design”**: wygląd strony, którą widzą goście.
- **Moje grupy**: zarządzanie grupami i terminami.
- **Moje rezerwacje**: rzeczy, które zarezerwowałeś u innych.
