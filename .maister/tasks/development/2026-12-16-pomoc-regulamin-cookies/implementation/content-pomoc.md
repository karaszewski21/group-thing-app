# Content: Pomoc (`/pomoc`)

## TL;DR
Binding copy for `HelpView`: 9 topics, 34 questions. Each topic is a CARD `<section id="…" aria-labelledby>` with `scroll-mt-20` (so a chip jump does not hide the heading under the sticky header) with an `h2` and one native `<details>`/`<summary>` per question, all closed except the first question of the page. A chip row ("Tematy") links to the topic anchors. The page is server-rendered with no client JS. `[E-MAIL]` is an owner placeholder.

## Key Decisions
- The answers describe today's behaviour, checked against the code and `architecture.md`: the item modes are "Oddam / Zamienię / Za punkty" (the app's labels, not the mockup's "Wymienię"), a gift or a points purchase is confirmed by the recipient and a swap by either side, and an account is deleted by e-mail because there is no in-app deletion.
- Button names are quoted only where they exist in the UI ("Rezerwuję", "Biorę udział", "Zapisz się", "Nie pamiętasz hasła?", "Załóż organizację", "Szukam rzeczy", "Zablokuj", "Zgłoś do administratora", "Wycofaj").
- Draft items are described as "not shown in search or on your page", not "visible only to you": any logged-in user can open a draft by its address (`item_visibility.py`), so the stronger claim would be false (spec audit M5).
- The privacy answers name all three cookie categories (necessary, Google maps, recently viewed items) in line with `content-cookies.md`.

---

## Page frame
- `h1`: **Pomoc**
- Lead: **Najczęstsze pytania o gooo. Nie ma tu odpowiedzi? Napisz: [E-MAIL]**
- `<nav aria-label="Tematy">`: chips (links) in this order → anchors: Konto `#konto`, Rzeczy `#rzeczy`, Rezerwacje i wymiany `#rezerwacje`, Punkty `#punkty`, Grupy i spotkania `#grupy`, Wydarzenia `#wydarzenia`, Organizacje `#organizacje`, Bezpieczeństwo `#bezpieczenstwo`, Prywatność `#prywatnosc`.
- Links inside answers use `Link` with the path constants named in brackets, e.g. "(→ `/regulamin`)" means a `Link` to `TERMS_OF_SERVICE_PATH` on the words before it.

## Konto (`#konto`)
**Jak założyć konto?**
Wybierz Konto → Załóż konto. Podaj e-mail i hasło albo zaloguj się przez Google. Zakładając konto, akceptujesz Regulamin (→ `/regulamin`).

**Jak potwierdzić adres e-mail?**
Po założeniu konta wyślemy Ci link. Kliknij go w ciągu 48 godzin. Jeśli link wygasł albo nie dotarł, na stronie Start wybierz „Wyślij link” i sprawdź też folder spam.

**Nie pamiętam hasła. Co zrobić?**
Na ekranie logowania wybierz „Nie pamiętasz hasła?” i podaj swój e-mail. Link do ustawienia nowego hasła działa przez godzinę. Tak samo ustawisz pierwsze hasło do konta założonego przez Google.

**Jak zmienić powiadomienia e-mail?**
Wejdź w Konto → Powiadomienia e-mail. Możesz wyłączyć wszystkie maile albo tylko wybrane rodzaje. W każdym mailu jest też link do wypisania się.

**Jak usunąć konto?**
Napisz na [E-MAIL] z adresu, na który masz konto. Usuniemy je razem z Twoimi danymi, z wyjątkiem tych, które musimy przechowywać z mocy prawa.

## Rzeczy (`#rzeczy`)
**Jak dodać rzecz?**
Kliknij „+” na dolnym pasku i wybierz rzecz. Dodaj zdjęcie, nazwę, kategorię, stan i miejsce odbioru, a potem wybierz, czy ją oddajesz, zamieniasz czy chcesz za nią punkty.

**Czym różni się „Oddam”, „Zamienię” i „Za punkty”?**
„Oddam” — oddajesz rzecz za darmo. „Zamienię” — inni proponują Ci swoje rzeczy, a Ty wybierasz jedną propozycję. „Za punkty” — ktoś bierze rzecz i płaci punktami zdobytymi w gooo. Pieniądze nigdy nie wchodzą w grę.

**Kto widzi moją rzecz?**
Rzecz publiczną widzą wszyscy, także osoby bez konta — w wyszukiwarce i na Twojej stronie. Rzecz prywatną widzą tylko osoby z Twoich prywatnych grup. Nieopublikowanej rzeczy nie pokazujemy w wyszukiwarce ani na Twojej stronie.

**Co pokazujemy o miejscu odbioru?**
Przy rzeczy inni widzą tylko miejscowość — dokładny adres widzisz tylko Ty. Miejsce spotkania i wydarzenia jest widoczne w całości, żeby uczestnicy wiedzieli, dokąd przyjść.

**Co daje „Wyróżnij”?**
Wyróżnione rzeczy są pokazywane na Twojej stronie i na spotkaniach przed innymi. Liczba wyróżnień zależy od Twojego planu (Konto → Mój plan).

**Jak działa „Szukam”?**
Kliknij „+” i wybierz „Szukam rzeczy”. Gdy ktoś doda pasującą rzecz, dostaniesz powiadomienie. Wpis jest ważny 90 dni i przedłuża się, gdy oglądasz znalezione rzeczy.

## Rezerwacje i wymiany (`#rezerwacje`)
**Jak zarezerwować rzecz?**
Na stronie rzeczy wybierz, gdzie ją odbierzesz (na spotkaniu, na wydarzeniu albo u właściciela, jeśli to możliwe), i kliknij „Rezerwuję”. Swoje rezerwacje znajdziesz w Konto → Zarezerwowane.

**Jak zaproponować zamianę?**
Na stronie rzeczy w trybie „Zamienię” wybierz swoją rzecz, którą proponujesz. Właściciel może dostać kilka propozycji i wybiera jedną — pozostałe zostaną odrzucone. Swoją propozycję możesz wycofać („Wycofaj”), dopóki nie zostanie przyjęta.

**Kto potwierdza przekazanie rzeczy?**
Gdy rzecz jest oddana za darmo albo za punkty — odbiorca. Wymianę może potwierdzić każda ze stron. Potwierdzaj dopiero wtedy, gdy rzecz naprawdę zmieniła właściciela.

**Jak anulować rezerwację?**
Otwórz rezerwację na stronie rzeczy albo w Konto → Zarezerwowane i anuluj ją. Rzecz znowu będzie dostępna, a zablokowane punkty wrócą do Ciebie.

## Punkty (`#punkty`)
**Za co dostaję punkty?**
Za oddanie rzeczy za darmo, za wymianę, za oddanie komuś rzeczy z jego listy „Szukam” i za obecność na spotkaniu, którą potwierdził organizator. Szczegóły: Punkty i reputacja (→ `/about/points`).

**Na co mogę wydać punkty?**
Na rzeczy w trybie „Za punkty”. Przy rezerwacji punkty są zablokowane, a po potwierdzeniu odbioru przechodzą do właściciela rzeczy.

**Czy punkty są pieniędzmi?**
Nie. Punktów nie można kupić, wypłacić ani wymienić na gotówkę.

**Czym jest reputacja?**
Reputacja rośnie, gdy oddajesz rzeczy za darmo. Pokazuje, że dzielisz się z innymi. Saldo, reputację i historię zobaczysz w Konto, klikając kafelki punktów.

## Grupy i spotkania (`#grupy`)
**Jak dołączyć do grupy?**
Grupę publiczną znajdziesz w wyszukiwarce albo na stronie organizatora. Do grupy prywatnej dołączysz przez link z kodem od organizatora.

**Jak zapisać się na spotkanie?**
Na stronie terminu kliknij „Zapisz się”. Jeśli nie możesz przyjść, wypisz się — miejsce zwolni się dla innych.

**Jak założyć własną grupę?**
Wejdź w Konto → Moje grupy i dodaj grupę. Liczba grup zależy od Twojego planu (Konto → Mój plan).

**Spotkanie jest płatne. Jak zapłacić?**
gooo nie przyjmuje płatności. Opłatę rozliczasz z organizatorem — zwykle przez link do płatności na stronie terminu. Organizator zaznacza w gooo, kto zapłacił.

## Wydarzenia (`#wydarzenia`)
**Jak wziąć udział w wydarzeniu?**
Na stronie wydarzenia kliknij „Biorę udział”. Potrzebujesz konta. W każdej chwili możesz zrezygnować.

**Czy mogę odebrać rzecz na wydarzeniu?**
Tak. Rzeczy uczestników są widoczne na stronie wydarzenia. Rezerwować je możesz do jego rozpoczęcia, a potwierdzić przekazanie — od rozpoczęcia.

**Jak dodać wydarzenie?**
Kliknij „+” na dolnym pasku i wybierz „Wydarzenie”. Możesz dodać baner, opis, datę i miejsce.

## Organizacje (`#organizacje`)
**Czym jest Organizacja?**
To strona stowarzyszenia, klubu, biblioteki czy firmy w gooo — z własnym adresem (np. nazwa.gooo.pl), wyglądem, grupami i wydarzeniami. Organizacja ma wyższe limity niż zwykłe konto.

**Jak założyć Organizację?**
W zakładce Konto wybierz „Załóż organizację”. Podaj nazwę — z niej powstanie adres strony.

## Bezpieczeństwo (`#bezpieczenstwo`)
**Jak bezpiecznie przekazać rzecz?**
Umawiaj się w miejscach publicznych, najlepiej na spotkaniach grup. Obejrzyj rzecz przed potwierdzeniem odbioru. Nigdy nie płać nikomu z góry — w gooo nie ma płatności.

**Ktoś pisze do mnie natarczywie. Co zrobić?**
W rozmowie wybierz „Zablokuj” — ta osoba nie napisze już do Ciebie. Możesz też wybrać „Zgłoś do administratora” i wskazać powód.

**Jak zgłosić niedozwoloną rzecz albo treść?**
Napisz na [E-MAIL] i podaj adres strony oraz opis problemu. Sprawdzimy zgłoszenie i odpowiemy. Zasady opisuje Regulamin (→ `/regulamin`).

## Prywatność (`#prywatnosc`)
**Jakie dane o mnie przechowujecie?**
Dane konta, Twoje rzeczy, grupy, spotkania i wiadomości. Szczegóły: Polityka prywatności (→ `/privacy`).

**Do czego służą pliki cookie?**
Niezbędne pliki cookie służą do logowania i zapamiętania Twojego wyboru. Tylko za Twoją zgodą pokazujemy mapy Google i zapamiętujemy ostatnio oglądane rzeczy, żeby pokazać je na stronie Start. Szczegóły: Polityka cookies (→ `/cookies`).

**Jak zmienić zgodę na mapy Google albo ostatnio oglądane rzeczy?**
Wejdź w Konto → Informacje → Ustawienia plików cookie. To samo zrobisz na stronie Polityka cookies (→ `/cookies`). Gdy wycofasz zgodę na ostatnio oglądane rzeczy, od razu usuwamy ich listę z Twojej przeglądarki.

## Placeholders in this page
`[E-MAIL]`.
