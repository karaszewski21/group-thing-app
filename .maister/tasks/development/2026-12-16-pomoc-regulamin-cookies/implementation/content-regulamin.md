# Content: Regulamin (`/regulamin`)

## TL;DR
Binding copy for `TermsOfServiceView`. 14 numbered sections, each a CARD `<section aria-labelledby>` with an `h2` "N. Tytuł" and numbered paragraphs "N.M." as `<p>` (lists as `<ul>`). Bracketed fields are owner placeholders, kept verbatim. Draft text, not legal advice: a lawyer reviews it before launch (runbook step).

## Key Decisions
- gooo is described as a free service with no payments inside it; points are not money; paid meetings are settled by the organiser outside gooo (confirmed by the user in Phase 5).
- Lending is not described (the mockup's "pożyczania" is dropped): the user-confirmed scope is giving away, swapping and taking for points.
- The DSA notice-and-action and appeal paths, and a complaints (reklamacje) procedure, are included because gooo hosts user content.
- The draft's former 6.5 ("Administrator może cofnąć Punkty i Reputację…") is removed after the spec audit (L8): the points ledger is append-only and `post_points` never debits a person's account, so the promise had no mechanism. The former 6.6 is now 6.5.

## Open Questions / Risks
- Minimum age (16) and the 14-day complaint and change-notice periods are drafted values for the lawyer to confirm.
- There is no anti-abuse clause for points gained through sham hand-overs. If the owner wants one, it needs a correction mechanism in the points module first (a separate task), then a clause the lawyer words.

---

## Page frame
- `h1`: **Regulamin**
- Lead (`text-ink-soft`): **Zasady korzystania z gooo. Obowiązuje od [DATA WEJŚCIA W ŻYCIE].**
- Table of contents: a CARD `<nav aria-label="Spis treści">` with a bold "Spis treści" and an `<ol>` of 14 links to `#regulamin-1` … `#regulamin-14` (titles below).
- Each section: `<section id="regulamin-N" aria-labelledby="regulamin-N-title" className="… scroll-mt-20">` with `<h2 id="regulamin-N-title">`. `scroll-mt-20` keeps the heading below the sticky `PublicLayout` header after a table-of-contents jump.
- Internal links use `Link` from `routing/navigation`: Polityka prywatności → `PRIVACY_PATH`, Polityka cookies → `COOKIES_PATH`, Pomoc → `HELP_PATH`.

## 1. Postanowienia ogólne
1.1. Serwis gooo (dalej „gooo” albo „Serwis”) prowadzi [NAZWA ADMINISTRATORA], [ADRES], NIP [NIP], e-mail: [E-MAIL] (dalej „Administrator”).

1.2. gooo pomaga ludziom oddawać sobie rzeczy za darmo, wymieniać się nimi i brać je za punkty, a grupom i Organizacjom — organizować spotkania i wydarzenia.

1.3. Korzystanie z gooo jest bezpłatne. W Serwisie nie ma płatności: nie kupujesz w nim niczego za pieniądze i nie płacisz Administratorowi.

1.4. Regulamin jest regulaminem świadczenia usług drogą elektroniczną. Określa zasady korzystania z gooo, prawa i obowiązki użytkowników i Administratora oraz tryb reklamacji.

1.5. Do korzystania z gooo potrzebujesz urządzenia z dostępem do internetu i aktualnej przeglądarki z włączoną obsługą JavaScriptu i plików cookie. Do założenia konta potrzebujesz adresu e-mail albo konta Google.

1.6. Każdy może przeglądać publiczne strony gooo bez konta. Pozostałe funkcje wymagają konta.

## 2. Definicje
2.1. Pojęcia użyte w Regulaminie:
- **Użytkownik** — osoba, która korzysta z gooo, z kontem albo bez niego.
- **Konto** — indywidualne konto Użytkownika w gooo.
- **Rzecz** — przedmiot, który Użytkownik dodał do gooo.
- **Ogłoszenie** — Rzecz udostępniona innym w jednym z trybów: „Oddam”, „Zamienię” albo „Za punkty”.
- **Rezerwacja** — zgłoszenie chęci odebrania Rzeczy albo przyjęta propozycja zamiany.
- **Punkty** — wewnętrzne jednostki gooo przyznawane za aktywność, opisane w pkt 6.
- **Reputacja** — wskaźnik, który rośnie, gdy oddajesz rzeczy za darmo.
- **Grupa** — społeczność Użytkowników prowadzona przez organizatora.
- **Termin** — spotkanie Grupy w określonym dniu i miejscu.
- **Wydarzenie** — jednorazowe spotkanie ogłoszone w gooo przez osobę albo Organizację.
- **Organizacja** — profil podmiotu (np. stowarzyszenia, klubu, firmy) założony w gooo przez Użytkownika.
- **Szukam** — lista rzeczy, których Użytkownik szuka.

## 3. Konto
3.1. Konto może założyć osoba, która ukończyła 16 lat.

3.2. Konto zakładasz, podając adres e-mail i hasło albo logując się przez Google. Zakładając Konto, akceptujesz Regulamin. Umowa o świadczenie usług zostaje zawarta z chwilą założenia Konta, na czas nieoznaczony.

3.3. Podawaj prawdziwe dane. Nie udostępniaj nikomu swojego hasła. Jedna osoba może mieć jedno Konto.

3.4. Możesz w każdej chwili przestać korzystać z gooo i poprosić o usunięcie Konta, pisząc na [E-MAIL]. Usuniemy Konto w ciągu [TERMIN USUNIĘCIA KONTA].

3.5. Administrator może zawiesić albo usunąć Konto, które narusza Regulamin lub prawo. O decyzji i jej powodach informujemy Użytkownika, chyba że zabrania tego prawo. Od decyzji możesz się odwołać w trybie z pkt 12.

## 4. Rzeczy i ogłoszenia
4.1. Możesz dodawać tylko rzeczy, które należą do Ciebie albo którymi możesz rozporządzać.

4.2. Opis i zdjęcia Rzeczy muszą być prawdziwe i pokazywać jej rzeczywisty stan. Zdjęcia muszą być Twoje albo musisz mieć prawo ich użyć.

4.3. Ogłoszenie ma jeden z trybów:
- **Oddam** — oddajesz Rzecz za darmo;
- **Zamienię** — oddajesz Rzecz w zamian za inną Rzecz;
- **Za punkty** — oddajesz Rzecz w zamian za Punkty.

4.4. Ogłoszenie publiczne widzą wszyscy, także osoby bez Konta. Ogłoszenie prywatne widzą tylko członkowie Twoich prywatnych Grup.

4.5. W „Szukam” możesz zapisać rzeczy, których szukasz. gooo powiadomi Cię, gdy ktoś doda pasującą Rzecz. Wpis wygasa po czasie podanym przy wpisie.

4.6. Administrator może ukryć albo usunąć Ogłoszenie lub zdjęcie, które narusza Regulamin lub prawo (pkt 10).

## 5. Rezerwacje, wymiany i przekazanie
5.1. Rzecz w trybie „Oddam” albo „Za punkty” rezerwujesz na stronie Rzeczy. Na Rzecz w trybie „Zamienię” składasz propozycję zamiany, a właściciel wybiera jedną z propozycji.

5.2. Rzecz odbierasz na Terminie, na Wydarzeniu albo w miejscu wskazanym przez właściciela — zależnie od tego, co właściciel udostępnił.

5.3. Po przekazaniu Rzeczy potwierdź to w gooo. Rzecz oddaną za darmo albo za Punkty potwierdza odbiorca; wymianę może potwierdzić każda ze stron.

5.4. Rezerwację można anulować, dopóki nie zostanie potwierdzona. Propozycję zamiany możesz wycofać, dopóki właściciel jej nie przyjmie.

5.5. Przekazanie Rzeczy to umowa między Użytkownikami. Administrator nie jest jej stroną i nie odpowiada za stan, jakość ani legalność Rzeczy. Za zgodność Rzeczy z opisem odpowiada Użytkownik, który ją oddaje.

5.6. Na spotkanie w sprawie Rzeczy umawiaj się w bezpiecznym, publicznym miejscu. Nigdy nie płać nikomu z góry: w gooo nie ma płatności.

## 6. Punkty i reputacja
6.1. Punkty dostajesz m.in. za oddanie Rzeczy za darmo, za wymianę, za oddanie Rzeczy z listy „Szukam” odbiorcy i za obecność na Terminie, którą potwierdził organizator. Aktualne zasady opisuje strona „Punkty i reputacja” (`/about/points`).

6.2. Punkty możesz wydać tylko w gooo — na Rzeczy w trybie „Za punkty”. Gdy rezerwujesz taką Rzecz, Punkty są zablokowane, a po potwierdzeniu odbioru przechodzą do właściciela. Anulowanie Rezerwacji odblokowuje Punkty.

6.3. **Punkty nie są pieniędzmi** ani środkiem płatniczym. Nie można ich kupić, wymienić na gotówkę ani wypłacić.

6.4. Liczba Punktów przyznawanych za jedną parę osób jest ograniczona. Między członkami jednego domu (rodziny) Punkty nie są przyznawane.

6.5. Administrator może zmienić zasady przyznawania Punktów. O zmianach informuje na stronie „Punkty i reputacja”.

## 7. Grupy, terminy i wydarzenia
7.1. Grupę zakłada i prowadzi organizator. Organizator odpowiada za swoją Grupę, jej opis oraz za Terminy i Wydarzenia, które ogłasza.

7.2. Na Termin albo Wydarzenie zapisujesz się w gooo. Jeśli nie możesz przyjść, wypisz się.

7.3. Organizator może potwierdzić obecność uczestników Terminu. Za potwierdzoną obecność możesz dostać Punkty.

7.4. Termin może być płatny. Opłatę rozliczasz bezpośrednio z organizatorem, poza gooo — np. przez link do płatności podany przez organizatora. Administrator nie pośredniczy w płatnościach i nie odpowiada za nie.

7.5. Spotkania odbywają się na odpowiedzialność organizatora i uczestników. Administrator nie jest organizatorem spotkań, chyba że wyraźnie to zaznaczono.

## 8. Organizacje
8.1. Użytkownik może założyć Organizację, jeśli jest uprawniony do działania w jej imieniu.

8.2. Organizacja dostaje własną stronę w gooo, także pod adresem w subdomenie (np. nazwa.gooo.pl). Administrator może odmówić nazwy albo adresu, które wprowadzają w błąd lub naruszają prawa innych.

8.3. Limity (np. liczba Grup i wyróżnionych Rzeczy) zależą od planu Konta. Aktualny plan i limity widzisz w Konto → Mój plan. Plany są bezpłatne.

## 9. Wiadomości i zgłoszenia
9.1. Wiadomości służą do ustaleń związanych z Rzeczami, Terminami i Wydarzeniami. Nie wysyłaj spamu, reklam ani natarczywych wiadomości.

9.2. Możesz zablokować osobę — nie napisze wtedy do Ciebie w rozmowie jeden na jeden.

9.3. Rozmowę możesz zgłosić Administratorowi (natarczywe wiadomości, bot albo konto automatyczne, spam lub oszustwo). Administrator może zablokować możliwość pisania wiadomości osobie, która narusza Regulamin.

9.4. Treść niezgodną z prawem (także Ogłoszenie, zdjęcie, opis Grupy) zgłoś na [E-MAIL]. W zgłoszeniu podaj adres strony, opis problemu i — jeśli możesz — swoje dane kontaktowe. Rozpatrujemy zgłoszenia bez zbędnej zwłoki i informujemy o decyzji.

9.5. Punkt kontaktowy dla Użytkowników i organów: [E-MAIL]. Kontaktujemy się po polsku.

## 10. Zakazane treści i rzeczy
10.1. W gooo nie wolno publikować treści, które:
- są niezgodne z prawem albo naruszają prawa innych osób (np. prawa autorskie, dobra osobiste);
- zawierają przemoc, nienawiść, dyskryminację albo treści seksualne;
- wprowadzają w błąd albo służą oszustwu;
- zawierają dane kontaktowe innych osób bez ich zgody;
- są reklamą lub spamem.

10.2. W gooo nie wolno oddawać, wymieniać ani oferować za Punkty:
- broni, amunicji i materiałów wybuchowych;
- narkotyków, dopalaczy i leków;
- alkoholu, wyrobów tytoniowych i papierosów elektronicznych;
- żywych zwierząt;
- podróbek i rzeczy kradzionych;
- dokumentów, kart płatniczych i danych osobowych;
- substancji niebezpiecznych oraz produktów wycofanych z obrotu;
- rzeczy, których obrót jest zakazany lub wymaga zezwolenia.

10.3. Administrator może usunąć takie treści i Rzeczy oraz zawiesić Konto (pkt 3.5).

## 11. Odpowiedzialność
11.1. Administrator dba o to, żeby gooo działało, ale może robić przerwy techniczne. O dłuższych przerwach informujemy z wyprzedzeniem, jeśli to możliwe.

11.2. Administrator nie odpowiada za treści dodane przez Użytkowników, za Rzeczy, za przebieg spotkań ani za rozliczenia między Użytkownikami. Odpowiada za usunięcie treści niezgodnej z prawem po jej zgłoszeniu, na zasadach z przepisów.

11.3. Użytkownik odpowiada za treści, które dodaje, i za swoje działania w gooo.

11.4. Postanowienia Regulaminu nie ograniczają praw konsumenta, które przysługują mu z mocy prawa.

## 12. Reklamacje
12.1. Reklamację dotyczącą działania gooo albo decyzji Administratora (np. usunięcia treści, zawieszenia Konta) zgłoś na [E-MAIL] albo listownie na [ADRES].

12.2. Podaj adres e-mail Konta, opis problemu i to, czego oczekujesz.

12.3. Odpowiemy w ciągu 14 dni od otrzymania reklamacji, na adres e-mail, z którego ją wysłano.

12.4. Konsument może skorzystać z pozasądowych sposobów rozwiązywania sporów, np. z pomocy miejskiego lub powiatowego rzecznika konsumentów albo Inspekcji Handlowej.

## 13. Dane osobowe i cookies
13.1. Zasady przetwarzania danych osobowych opisuje [Polityka prywatności](PRIVACY_PATH).

13.2. Pliki cookie i pamięć przeglądarki opisuje [Polityka cookies](COOKIES_PATH). Ustawienia plików cookie zmienisz w Konto → Informacje.

## 14. Zmiany Regulaminu
14.1. Administrator może zmienić Regulamin z ważnych powodów, np. zmiany prawa albo funkcji gooo.

14.2. O zmianie informujemy co najmniej 14 dni wcześniej — w gooo i e-mailem. Jeśli nie zgadzasz się ze zmianą, możesz przed jej wejściem w życie poprosić o usunięcie Konta.

14.3. W sprawach nieuregulowanych stosuje się prawo polskie, z zachowaniem praw konsumenta wynikających z prawa jego kraju.

14.4. Regulamin obowiązuje od [DATA WEJŚCIA W ŻYCIE].

## Placeholders in this page
`[NAZWA ADMINISTRATORA]`, `[ADRES]`, `[NIP]`, `[E-MAIL]`, `[TERMIN USUNIĘCIA KONTA]`, `[DATA WEJŚCIA W ŻYCIE]`.
