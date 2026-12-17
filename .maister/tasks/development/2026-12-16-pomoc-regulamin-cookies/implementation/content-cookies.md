# Content: Polityka cookies (`/cookies`)

## TL;DR
Binding copy for `CookiePolicyView`. 9 numbered CARD sections (`h2` "N. Tytuł"), each `scroll-mt-20`. Section 1 is the client card `CookieSettingsCard`, which shows the live choice for both optional categories and opens the shared settings sheet. Sections 3, 4 and 5 are tables built from the real inventory (`codebase-analysis.md` plus the `recently_viewed` cookie of the parallel carousel task, which ships in the same release). `[E-MAIL]` and `[DATA OSTATNIEJ ZMIANY]` are owner placeholders.

## Key Decisions
- Three consent categories, matching the settings sheet: Niezbędne (no consent asked), Mapy i treści zewnętrzne (Google), Funkcjonalne (ostatnio oglądane rzeczy). Both optional categories are off until the visitor turns them on.
- `recently_viewed` is described as a real, present cookie. This is true only because the runbook ships this task and the carousel task (`2026-12-16-ostatnio-ogladane-karuzela`) in the same release (spec Key Decisions).
- Statistics are described as cookieless and storage-free, matching `/privacy` section 3 and the `PageViewTracker` tests.
- Google sign-in is not gated (user decision), and the copy says honestly that the Google script loads as soon as a login or registration screen, or the login sheet on meeting and event pages, is shown, not only after a click (spec audit M4).
- The `auth_token` lifetime is stated as "najdłużej 1 godzinę", the default `JWT_EXPIRATION_MS` (3 600 000 ms). The runbook checks that production uses the default; if not, this cell changes.

---

## Page frame
- `h1`: **Polityka cookies**
- Lead: **Co zapisujemy na Twoim urządzeniu i po co.**
- Each section: `<section id="cookies-N" aria-labelledby="cookies-N-title" className="… scroll-mt-20">`.
- Tables: `<table>` with `<caption className="sr-only">`, header cells `<th scope="col">`, names in `<code>`. On a phone the table sits in an `overflow-x-auto` wrapper.

## 1. Twoje ustawienia (`CookieSettingsCard`, client)
- Two lines, values bold, from `useCookieConsent()` (without a decision both read "wyłączone"):
  - **Mapy Google: {włączone | wyłączone}.**
  - **Ostatnio oglądane rzeczy: {włączone | wyłączone}.**
- Extra line, only while undecided: **Nie wybrano jeszcze ustawień.**
- Button (BTN primary, `min-h-11`, `aria-haspopup="dialog"`): **Ustawienia plików cookie**. It opens `CookieSettingsSheet`.
- Line under it: **Ustawienia zmienisz też w Konto → Informacje.**

## 2. Czym są pliki cookie?
Pliki cookie to małe pliki, które strona zapisuje w Twojej przeglądarce. Podobnie działa pamięć przeglądarki (localStorage i sessionStorage). Używamy ich do tego, żeby gooo działało i pamiętało Twoje ustawienia, a za Twoją zgodą także do zapamiętania ostatnio oglądanych rzeczy. Nie używamy plików cookie reklamowych ani do statystyk.

## 3. Niezbędne pliki cookie
Lead: **Bez nich gooo nie działa, dlatego nie pytamy o nie o zgodę.**

| Nazwa | Po co | Ważność |
|---|---|---|
| `auth_token` | Utrzymuje Twoje zalogowanie | do wylogowania, najdłużej 1 godzinę (potem zalogujesz się ponownie) |
| `aj_google_nonce` | Zabezpiecza logowanie przez Google | 10 minut |
| `gooo_consent` | Pamięta Twój wybór w ustawieniach plików cookie | 12 miesięcy |

Footnote: **Pliki `auth_token` i `gooo_consent` działają w całej domenie gooo.pl, także na stronach Organizacji (np. nazwa.gooo.pl).**

## 4. Funkcjonalne pliki cookie (za Twoją zgodą)
Lead: **Zapisujemy je tylko wtedy, gdy włączysz kategorię „Funkcjonalne” w ustawieniach plików cookie.**

| Nazwa | Po co | Ważność |
|---|---|---|
| `recently_viewed` | Pamięta do 20 ostatnio oglądanych rzeczy (ich numery), żeby pokazać je na stronie Start w „Ostatnio oglądane” | 90 dni od ostatnio oglądanej rzeczy |

Text under the table:
- Bez Twojej zgody tego pliku nie zapisujemy, a lista „Ostatnio oglądane” się nie pojawia.
- Gdy wycofasz zgodę, od razu usuwamy ten plik z Twojej przeglądarki. Listę wyczyścisz też przyciskiem „Wyczyść” na stronie Start, a znika ona po wylogowaniu.
- Lista jest zapisana tylko w Twojej przeglądarce. Żeby pokazać karuzelę, przeglądarka pobiera z gooo dane tych rzeczy. Nie zapisujemy tej listy na naszym serwerze.
- Plik działa w całej domenie gooo.pl, także na stronach Organizacji.

## 5. Pamięć przeglądarki
Lead: **Zapisujemy tu ustawienia wygody. Nie trafiają one do nikogo poza Tobą.**

| Nazwa | Po co | Jak długo |
|---|---|---|
| `auth_token` | Kopia zalogowania dla aplikacji i dodatków | do wylogowania albo wygaśnięcia sesji |
| `pendingActionSnooze:…` | Odłożone przypomnienia „do zrobienia” | do usunięcia danych przeglądarki |
| `hint_…_dismissed:…` | Ukryte podpowiedzi na stronie Start | do usunięcia danych przeglądarki |
| `home.radius`, `home.location.declined` | Promień i wybór lokalizacji na stronie Start | do usunięcia danych przeglądarki |
| `search.lastLocality` | Ostatnio wybrana miejscowość w wyszukiwarce | do usunięcia danych przeglądarki |
| `search-scroll` | Powrót do tego samego miejsca na liście wyników | do zamknięcia karty |
| `pendingJoinCode:…` | Kod dołączenia do grupy na czas logowania | do zamknięcia karty, najwyżej 1 godzina |

## 6. Usługi Google
- **Mapy Google** przy rzeczach, terminach i wydarzeniach pokazujemy **tylko za Twoją zgodą** (kategoria „Mapy i treści zewnętrzne”) albo gdy klikniesz „Pokaż mapę”. Po wczytaniu mapy Google może zapisać własne pliki cookie i otrzymuje Twój adres IP.
- **Formularz miejsca** (dodawanie i edycja adresu) korzysta z Map Google dopiero wtedy, gdy zaczniesz wpisywać adres albo klikniesz „Wskaż na mapie”. Bez zgody na mapy ani zapisana pinezka, ani wybrany z podpowiedzi adres nie otwierają mapy same.
- **Logowanie przez Google**: na ekranie logowania i rejestracji (także w okienku logowania na stronach spotkań i wydarzeń) wyświetlamy przycisk Google. Wczytuje on skrypt Google, gdy tylko ten ekran się pojawi, jeszcze zanim klikniesz przycisk. Google może przy tym zapisać własne pliki cookie i otrzymuje Twój adres IP.
- **Czcionki** serwujemy z naszego serwera — przy ich wczytywaniu nic nie trafia do Google.

Last line: **Jak Google przetwarza dane, opisuje polityka prywatności Google: policies.google.com/privacy.** The address is an external `<a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">` with an `sr-only` "(nowa karta)".

## 7. Statystyki
Statystyki odwiedzin zbieramy bez plików cookie i bez zapisywania czegokolwiek na Twoim urządzeniu. Szczegóły opisuje Polityka prywatności (→ `/privacy`).

## 8. Jak zmienić zgodę i usunąć pliki cookie?
- Zgodę zmienisz albo wycofasz w każdej chwili przyciskiem w punkcie 1 albo w Konto → Informacje → Ustawienia plików cookie. Wycofanie zgody na mapy od razu ukrywa mapy Google. Wycofanie zgody na funkcjonalne pliki cookie od razu usuwa plik `recently_viewed`.
- Pliki cookie, które Google zapisało wcześniej, usuniesz w ustawieniach przeglądarki:
  - **Chrome**: Ustawienia → Prywatność i bezpieczeństwo → Pliki cookie i inne dane witryn → Wyświetl wszystkie dane i uprawnienia witryn → wyszukaj „google” → Usuń.
  - **Firefox**: Ustawienia → Prywatność i bezpieczeństwo → Ciasteczka i dane witryn → Zarządzaj danymi → wyszukaj „google” → Usuń zaznaczone.
  - **Safari**: Ustawienia → Prywatność → Zarządzaj danymi witryn → wyszukaj „google” → Usuń.
  - **Edge**: Ustawienia → Pliki cookie i uprawnienia witryn → Zarządzaj plikami cookie i danymi witryn → Zobacz wszystkie pliki cookie i dane witryn → wyszukaj „google” → Usuń.
- Możesz też usunąć wszystkie dane gooo w przeglądarce. Wylogujesz się wtedy, a okno zgody pojawi się ponownie.

## 9. Kontakt i zmiany
Pytania o pliki cookie wyślij na [E-MAIL]. Data ostatniej zmiany: [DATA OSTATNIEJ ZMIANY]

## Placeholders in this page
`[E-MAIL]`, `[DATA OSTATNIEJ ZMIANY]`.
