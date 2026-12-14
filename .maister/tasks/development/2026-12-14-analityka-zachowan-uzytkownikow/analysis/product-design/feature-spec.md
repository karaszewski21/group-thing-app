# Feature Spec: Analityka zachowań użytkowników (gooo.pl)

## TL;DR
In-app `app/analytics` module on the existing Postgres, delivered in 3 stages. E1: KPI dashboard `/admin/analytics` built only from existing domain tables, plus a `/privacy` page and the `ANALYTICS_ENABLED` flag. E2: cookieless page-view beacon (in-memory visit id) plus server-side login/signup/search, raw events kept 60 days. E3: `/groups/{id}/stats` for any group leader, and Organization page traffic. A 15-minute catch-up job rolls everything into one `analytics_daily` table, kept forever, Warsaw days, aggregates only.

## Key Decisions
- Three tables: `analytics_daily` (generic daily facts, plain `Base`, no FK on scope), `analytics_rollup_days` (done-day marker + `ROLLUP_VERSION`), `analytics_events` (raw, 60 days, no IP/UA, `party_id` without FK) — no migration per new metric; account deletion unaffected.
- Ingest `POST /api/analytics/events` is PUBLIC, always 204, fail-open, with an nginx zone (2 r/s, burst 20, 4 KB), a bot UA filter and a 200-per-visit cap; login/signup/search recorded after the response in a separate session.
- Funnels: activation per weekly signup cohort (30-day window, from existing data) and visit (same visit only, via `X-Visit-Id`); search phrases min 3 visits, no digit runs or `@`; sources under 3 folded into "inne".
- Pinned statement budgets: admin read 4, group stats 5, Organization stats 7/6 (+1), rollup constant per day; `/admin` redirects to `/admin/analytics`.
- Per-term organizer numbers count reservations and hand-overs (`reservations.term_id`); listings are not tied to meetings.

## Open Questions / Risks
- The privacy policy wording (administrator details, legal bases) needs the owner's sign-off; E2 does not start before it.
- An objection to statistics is handled manually in v1 (no in-app opt-out switch).
- Beacon counts are indicative (spoofable within rate limits).
- Visit-based numbers are slightly inflated by reloads and new tabs; cross-day anonymous attribution is impossible by design.
- First retention job in the project; the backfill runs about 6.5 h in the background on first enable.

---

## 1. Zakres, etapy i katalog wskaźników

### 1.1 Etapy

| Etap | Zawartość | Warunek startu |
|---|---|---|
| **E1: wskaźniki z istniejących danych** | moduł `app/analytics`, tabela `analytics_daily` i znacznik przeliczonych dni, zadanie przeliczające (tylko dane domenowe), `GET /api/admin/analytics`, strona `/admin/analytics` (kafelki, lejek aktywacji, rynek), strona `/privacy`, flaga `ANALYTICS_ENABLED` | brak |
| **E2: ruch, wyszukiwanie, aktywni** | tabela `analytics_events`, `POST /api/analytics/events`, `PageViewTracker`, zapis po stronie serwera (`login`, `signup`, `search`), kasowanie surowych danych po 60 dniach, sekcje panelu: ruch, źródła, wyszukiwanie, lejek wizyty, aktywni | polityka prywatności opublikowana (E1) |
| **E3: statystyki organizatora** | `GET /api/groups/{id}/stats`, strona `/groups/[id]/stats`, linki „Statystyki”, wyświetlenia i źródła na `/organization/stats` | wyświetlenia z przypisanym obiektem (E2) |

Każdy etap da się wdrożyć osobno. Gdy `ANALYTICS_ENABLED=false`, nic nie jest zbierane ani przeliczane, a panel pokazuje komunikat „Analityka wyłączona”.

### 1.2 Słowniczek
- **Dzień:** doba kalendarzowa w strefie Europe/Warsaw (`app.core.clock`). Wszystkie sumy dzienne są w czasie warszawskim, a surowe znaczniki czasu w naiwnym UTC, jak w całym projekcie.
- **Wizyta:** losowy identyfikator UUID generowany w pamięci strony przy pierwszym załadowaniu dokumentu. Kończy się przy pełnym przeładowaniu, zamknięciu karty albo w nowej karcie. Nic nie trafia do cookies ani storage.
- **Wejście:** pierwsze wyświetlenie strony w wizycie (`landing=true`).
- **Źródło:** domena strony odsyłającej (`document.referrer`, tylko host, bez `www.`), albo `utm_source`, jeśli jest w adresie wejścia. Bez obu wartości źródło to `bezposrednio`. Odesłania z własnej domeny i subdomen gooo nie są źródłem.
- **Aktywny użytkownik (dzień):** osoba zalogowana (`party_id`), która danego dnia miała co najmniej jedno wyświetlenie strony albo zdarzenie `login`. W E1, zanim są wyświetlenia, wskaźnik zastępczy to osoby z dowolnym zapisem domenowym tego dnia (rzecz, rezerwacja, zapis na spotkanie, wiadomość). Panel podpisuje go wtedy „aktywni (wg działań)”.
- **Przekazanie:** rezerwacja w statusie `FULFILLED`. Czas przekazania to `reservations.reserved_at` → `occurred_at` transakcji magazynowej powiązanej przez `inventory_entries.reservation_id`.

### 1.3 Katalog wskaźników

Kody wskaźników są stałymi w `app/analytics/domain/metrics.py` (rejestr i test, że każdy kod jest obsłużony przez przeliczenie i odczyt).

**Wzrost**
| Kod | Etykieta (PL) | Definicja | Źródło | Etap |
|---|---|---|---|---|
| `signups` | Rejestracje | nowe `user_profiles` z `account_user_id IS NOT NULL` (konta z loginem) | domena | E1 |
| `signups` × wymiar `method` | …e-mail / Google | `GOOGLE`, jeśli konto ma `user_identities` utworzone w ciągu 1 min od rejestracji, w przeciwnym razie `EMAIL` | domena | E1 |
| `email_verified` | Potwierdzone e-maile | `email_verified_at` w danym dniu | domena | E1 |
| `active_users` | Aktywni (dzień) | definicja z 1.2 | domena (E1) / zdarzenia (E2) | E1/E2 |
| `active_users_7d` | Aktywni (7 dni) | liczba różnych osób aktywnych w oknie 7 dni kończącym się danym dniem | j.w. | E1/E2 |
| `active_users_30d` | Aktywni (30 dni) | j.w., okno 30 dni | j.w. | E1/E2 |
| `visits` | Wizyty | liczba różnych `visit_id` z wejściem danego dnia | zdarzenia | E2 |
| `page_views` | Wyświetlenia | liczba zdarzeń `page_view` | zdarzenia | E2 |
| `returning_users_30d` | Powracający | aktywni danego dnia, którzy byli też aktywni w poprzednich 30 dniach (bez dnia bieżącego) | j.w. | E2 |

**Rynek wymian**
| Kod | Etykieta | Definicja | Etap |
|---|---|---|---|
| `items_added` | Dodane rzeczy | `inventory_items.added_at` w danym dniu | E1 |
| `items_listed` × `mode` | Wystawione | nowe wiersze `item_listing_preferences` (GIFT/SWAP/POINTS/LEND) | E1 |
| `reservations_created` × `type` | Rezerwacje | `reservations.reserved_at` w danym dniu (dla SWAP liczymy jedną wymianę, czyli pomijamy drugą nogę z `paired_reservation_id` wskazującym na wcześniejszą rezerwację) | E1 |
| `swap_proposals` | Propozycje wymiany | nowe `swap_proposals` | E1 |
| `handovers` × `type` | Przekazania | rezerwacje, które w danym dniu przeszły do `FULFILLED` (data transakcji magazynowej) | E1 |
| `reservations_cancelled` | Anulowane | rezerwacje `CANCELLED` (data `updated_at`, przybliżenie) | E1 |
| `handover_hours_p50` | Mediana czasu przekazania (h) | mediana godzin od rezerwacji do przekazania dla przekazań z danego dnia | E1 |

**Społeczność**
| Kod | Etykieta | Definicja | Etap |
|---|---|---|---|
| `rsvps` | Zapisy na spotkania | nowe `term_attendances` (bez wycofanych tego samego dnia) | E1 |
| `attended` | Obecni | `present_marked_at` w dniu spotkania | E1 |
| `event_signups` | Zapisy na wydarzenia | nowe `event_attendances` | E1 |
| `wants_created` | Nowe „Szukam” | nowe `wants` | E1 |

**Lejki**
| Kod | Kroki | Jednostka | Etap |
|---|---|---|---|
| `funnel_activation` | rejestracja → pierwsza dodana rzecz → pierwsza wystawiona → pierwsza rezerwacja jako biorący → pierwsze przekazanie (dowolna strona) | kohorta tygodnia rejestracji, każdy krok w ciągu 30 dni od rejestracji | E1 |
| `funnel_visit` | wejście → wyświetlenie strony rzeczy, spotkania lub wydarzenia → otwarcie rejestracji/logowania (`/login`) → rejestracja | wizyta (ta sama) | E2 |

**Ruch i wyszukiwanie (E2)**
| Kod | Wymiar | Uwagi |
|---|---|---|
| `landings` | `source` | źródła wejść, poniżej 3 wizyt dziennie trafiają do `inne` dopiero przy odczycie (sumy trzymamy pełne) |
| `landings` | `utm_campaign` | tylko gdy podane |
| `page_views` | `route` | wzorzec trasy, np. `/[slug]/product/[id]`, nigdy konkretny adres |
| `searches` | — | liczba wyszukiwań z frazą (≥ 2 znaki) |
| `searches_zero` | — | wyszukiwania z wynikiem 0 |
| `search_phrase` | `phrase` | fraza po `fold_pl`. Zapisywana do sum tylko, gdy wpisało ją ≥ 3 różne wizyty w danym dniu, nie zawiera ciągu ≥ 3 cyfr ani `@` i ma ≤ 60 znaków |
| `search_phrase_zero` | `phrase` | j.w., tylko wyszukiwania bez wyników |

**Zakres organizatora (E3).** Te same tabele, z `scope_type` = `group` / `term` / `event` / `organization`:
`page_views`, `visits`, `landings × source` (dla wyświetleń stron danego obiektu), `rsvps`, `attended`, `reservations_created`, `handovers` (rezerwacje z `term_id` danego spotkania; wystawienia nie są powiązane ze spotkaniem).

### 1.4 Poza zakresem (świadomie)
Kliknięcia w interfejsie (otwarcie okna, porzucenie formularza), panel „Szukam” (dopasowania), punkty, wiadomości, skuteczność e-maili, eksport CSV, zgoda i trwały identyfikator, nagrania sesji, oś czasu konkretnej osoby, dane na żywo.

---

## 2. Model danych

### 2.1 Moduł
Nowy moduł `src/backend/app/analytics/`:
```
analytics/
  models.py            # 3 tabele poniżej
  schemas.py           # odpowiedzi API (Pydantic)
  domain/metrics.py    # rejestr kodów wskaźników, wymiarów, zakresów
  domain/privacy.py    # reguły fraz (min. 3, cyfry, @, długość), progi "inne"
  application/ingest.py     # przyjęcie zdarzeń z przeglądarki (E2)
  application/record.py     # record_event() dla zapisów serwerowych (E2)
  application/rollup.py     # przeliczanie dnia + kasowanie (E1/E2)
  application/reads.py      # odczyty admina i organizatora
  infrastructure/*_acl.py   # odczyt tabel innych modułów (Core table refs)
  router/admin.py, router/ingest.py, router/organizer.py
```
Moduł dopisujemy do `MODULES` w `tests/test_module_boundaries.py`. Moduły-producenci (`auth`, `users`, `search`) wołają `record_event` wyłącznie przez własny `infrastructure/analytics_acl.py`, z wpisem na liście dozwolonych importerów (wzorzec `_POINTS_IMPORTERS`).

### 2.2 Tabela `analytics_daily` (E1): sumy dzienne, trzymane na zawsze
| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | UUID PK | `gen_random_uuid()`, `pk_analytics_daily` |
| `day` | `DATE` NOT NULL | dzień warszawski |
| `metric` | `VARCHAR(48)` NOT NULL | kod z rejestru |
| `scope_type` | `VARCHAR(16)` NOT NULL | `site` / `organization` / `group` / `term` / `event` |
| `scope_id` | UUID NULL | NULL tylko dla `site` |
| `dimension` | `VARCHAR(24)` NOT NULL DEFAULT `''` | np. `source`, `route`, `phrase`, `mode`, `type`, `method`, `step`, `cohort` |
| `dim_value` | `VARCHAR(120)` NOT NULL DEFAULT `''` | wartość wymiaru, np. `facebook.com`, `GIFT` |
| `value` | `NUMERIC(14,2)` NOT NULL | liczba albo mediana (godziny) |
| `created_at` | `TIMESTAMP` NOT NULL | naiwne UTC |

Ograniczenia:
- `uq_analytics_daily_key` UNIQUE (`day`, `metric`, `scope_type`, `scope_id`, `dimension`, `dim_value`) **NULLS NOT DISTINCT** (PG 15+, mamy 18).
- `ck_analytics_daily_scope`: `(scope_type = 'site') = (scope_id IS NULL)`.
- `ck_analytics_daily_scope_type`: `scope_type IN (...)`.
- Indeks `ix_analytics_daily_scope_metric_day` (`scope_type`, `scope_id`, `metric`, `day`) do odczytów zakresu organizatora.

Brak `updated_at` i wersjonowania: wiersze dnia są kasowane i wstawiane od nowa w jednej transakcji, nigdy edytowane. To świadomy wyjątek od `BaseEntity`, model na zwykłym `Base`, opisany w docstringu jak inne wyjątki w `models.md`. Brak FK do `scope_id`: wiersze historyczne mają przetrwać skasowanie grupy, spotkania czy wydarzenia, więc to luźny wskaźnik.

**Kohorty lejka aktywacji:** `metric='funnel_activation'`, `day` = poniedziałek tygodnia rejestracji, `dimension='step'`, `dim_value` ∈ `signup`, `first_item`, `first_listing`, `first_reservation`, `first_handover`, a `value` = liczba osób z kohorty, które doszły do kroku w 30 dni.

**Lejek wizyty (E2):** `metric='funnel_visit'`, `day` = dzień, `dimension='step'`, `dim_value` ∈ `landing`, `content_view`, `auth_view`, `signup`.

**Szacunek rozmiaru:** około 40 wskaźników × (1 + wymiary) × 365 dni to mniej niż 100 tys. wierszy rocznie dla `site`. Zakresy organizatora dokładają około 10 wierszy na aktywną grupę lub spotkanie dziennie, i tylko w dni z ruchem.

### 2.3 Tabela `analytics_rollup_days` (E1): które dni są przeliczone
| Kolumna | Typ | Uwagi |
|---|---|---|
| `day` | `DATE` PK | `pk_analytics_rollup_days` |
| `computed_at` | `TIMESTAMP` NOT NULL | kiedy ostatnio przeliczono |
| `version` | `SMALLINT` NOT NULL | wersja logiki przeliczania (`ROLLUP_VERSION` w kodzie). Podbicie wersji przelicza od nowa dni, dla których surowe dane jeszcze istnieją |

### 2.4 Tabela `analytics_events` (E2): surowe zdarzenia, trzymane 60 dni
| Kolumna | Typ | Uwagi |
|---|---|---|
| `id` | UUID PK | `pk_analytics_events` |
| `occurred_at` | `TIMESTAMP` NOT NULL | naiwne UTC, czas serwera przy przyjęciu |
| `name` | `VARCHAR(16)` NOT NULL | `page_view` / `login` / `signup` / `search`. Ograniczenie `ck_analytics_events_name` |
| `visit_id` | UUID NULL | z przeglądarki (`X-Visit-Id`), NULL gdy brak |
| `party_id` | UUID NULL | zalogowany. **Bez FK**: usunięcie konta nie może być blokowane przez analitykę, a wiersze i tak znikają po 60 dniach |
| `route` | `VARCHAR(120)` NULL | wzorzec trasy (tylko `page_view`) |
| `entity_type` | `VARCHAR(16)` NULL | `item` / `term` / `group` / `event` / `organization` / `party` |
| `entity_id` | UUID NULL | razem z `entity_type` (`ck_analytics_events_entity`: oba albo żaden) |
| `landing` | `BOOLEAN` NOT NULL DEFAULT false | wejście |
| `source` | `VARCHAR(120)` NULL | tylko przy `landing` |
| `utm_source`, `utm_medium`, `utm_campaign` | `VARCHAR(80)` NULL | tylko przy `landing` |
| `props` | `JSONB` NULL | z listy dozwolonych pól: `search` → `{"phrase": str (≤ 60 znaków, surowa), "mode": "items"/"events", "total": int}`; `signup` i `login` → `{"method": "EMAIL"/"GOOGLE"}` |

Indeksy: `ix_analytics_events_occurred_at` (przeliczanie po dniu i kasowanie). Innych nie dajemy, bo przeliczanie czyta całe dni sekwencyjnie.

**Czego tabela nigdy nie zawiera:** adresu IP, user-agenta, pełnego adresu z parametrami, nazwy użytkownika, e-maila, tokenu. User-agent sprawdzamy tylko w pamięci przy przyjęciu zdarzenia, żeby odsiać boty, i nie zapisujemy go.

**Szacunek rozmiaru:** 1 000 osób × około 15 zdarzeń daje około 15 tys. wierszy dziennie i około 900 tys. przy 60 dniach. To około 200–300 MB z indeksem, czyli akceptowalnie dla limitu 512 MB RAM Postgresa, bo tabela jest czytana sekwencyjnie raz na dobę.

### 2.5 Migracje
- **E1:** jedna rewizja z `analytics_daily` i `analytics_rollup_days` (pierwszy wolny numer, dziś 0126). Brak blokad na istniejących tabelach. Downgrade usuwa obie tabele.
- **E2:** osobna rewizja z `analytics_events`. Downgrade usuwa ją bez strażnika, bo dane są tymczasowe.
- Obie mają test downgrade → upgrade head, zgodnie ze standardem migracji.
- Usunięcie konta (gdy powstanie) nie musi niczego robić z analityką: brak FK, `party_id` znika po 60 dniach, a sumy nie zawierają osób.

---

## 3. Zbieranie zdarzeń (E2)

### 3.1 Przeglądarka: `PageViewTracker`

**Pliki:**
- `src/frontend/src/features/analytics/visit.ts`: `getVisitId()` zwraca UUID z modułowej zmiennej, generowany leniwie przez `crypto.randomUUID()`. Nie korzysta ze storage ani cookies.
- `src/frontend/src/features/analytics/routeTemplate.ts`: czysta funkcja `classifyRoute(internalPath) → {route, entityType, entityId} | null`, testowana tabelą (`it.each`).
- `src/frontend/src/features/analytics/PageViewTracker.tsx`: komponent bez widoku (`return null`), montowany w `app/providers.tsx` obok `<NavigationTracker />`, wewnątrz `AuthProvider`.
- `src/frontend/src/api/analytics.ts`: `sendPageView(payload)`, wywołanie imperatywne. To ten sam udokumentowany wyjątek co Google nonce: nie jest zapytaniem TanStack, nie może być cache'owane ani ponawiane.

**Kiedy wysyłamy:**
- W `useEffect` zależnym od `usePathname()`. Zmiana samych parametrów adresu, np. filtrów wyszukiwarki, nie jest nowym wyświetleniem.
- Ścieżkę normalizujemy przez `internalPathname()` z `routing/subdomains.ts`, żeby `<slug>.gooo.pl/items` liczyło się jak `/<slug>/items`.
- Pomijamy ścieżki `/admin*` i `/plugins*`.
- Pomijamy, gdy `navigator.webdriver === true`.
- Pierwsze wysłane wyświetlenie w życiu modułu ma `landing=true`.

**Treść żądania** `POST /api/analytics/events` (`fetch` z `keepalive: true`, nagłówek `Authorization: Bearer`, jeśli jest sesja, oraz `X-Visit-Id`):
```json
{
  "name": "page_view",
  "visit_id": "uuid",
  "route": "/[slug]/group/[id]/term/[id]",
  "entity_type": "term",          // albo null
  "entity_id": "uuid",            // albo null
  "entity_slug": null,            // tylko dla organization
  "landing": true,
  "referrer": "https://m.facebook.com/...",   // tylko przy landing; serwer zostawia sam host
  "utm_source": "fb", "utm_medium": "post", "utm_campaign": "grudzien"  // tylko przy landing, gdy są w adresie
}
```
Błędy wysyłki są cicho ignorowane: bez ponowień, bez komunikatu i bez wpływu na stronę.

**`classifyRoute` mapuje trasy** z `src/app`:
| Ścieżka wewnętrzna | `route` | `entity` |
|---|---|---|
| `/` , `/home` | `/` | – |
| `/search` | `/search` | – |
| `/login` | `/login` | – |
| `/{slug}/product/{id}` | `/[slug]/product/[id]` | `item`, id |
| `/{slug}/group/{gid}/term/{tid}` | `/[slug]/group/[id]/term/[id]` | `term`, tid |
| `/{slug}/group/{gid}` (+ `/terms`) | `/[slug]/group/[id]` | `group`, gid |
| `/{slug}/event/{id}` | `/[slug]/event/[id]` | `event`, id |
| `/{slug}` (+ `/items`, `/meetings`, `/groups`) | `/[slug]`, `/[slug]/items`… | `organization` (gdy slug nie jest UUID) albo `party` (gdy jest UUID). `entity_id` dla organizacji uzupełnia serwer na podstawie slugu |
| pozostałe | segmenty z `RESERVED_SLUGS` zostają dosłownie, UUID-y zamieniane na `[id]`, pierwszy niezarezerwowany segment na `[slug]` | – |

Dla organizacji przeglądarka wysyła `entity_type: "organization"` i `entity_slug`, a serwer zamienia slug na id przez ACL organizacji. Nieznany slug oznacza `entity` = null.

### 3.2 Serwer: przyjęcie zdarzeń `POST /api/analytics/events`

- **Router:** `app/analytics/router/ingest.py`. Trasa **PUBLIC** z nowym wierszem macierzy (`(_methods("POST"), r"^/api/analytics/events$", "PUBLIC")`, z komentarzem uzasadniającym, że pomiar musi działać dla gości), umieszczonym przed wierszem `AUTHENTICATED`. Do testu macierzy dochodzi wpis na liście publicznych POST-ów.
- **Tożsamość:** opcjonalny principal z nagłówka Bearer (jak `OptionalPrincipal` na trasach publicznych). Nieważny lub wygasły token oznacza anonima, nigdy 401. `party_id` ustalamy przez `analytics/infrastructure/users_acl.py` (1 zapytanie).
- **Walidacja (Pydantic):** `name == "page_view"`. Poprawne UUID-y. `route` ≤ 120 znaków i pasuje do `^/[a-z0-9\[\]/_-]*$`. `entity_type` z listy; `entity_slug` ≤ 64 znaki i tylko przy `entity_type="organization"` (wtedy `entity_id` jest null i serwer ustala je po slugu). Pola UTM ≤ 80 znaków, bez znaków sterujących. `referrer` ≤ 500 znaków, z którego zostaje host bez `www.`, a host własnej domeny (`APP_PUBLIC_BASE_URL` i subdomeny) daje `source=null`. Źródło to `utm_source`, jeśli jest, w przeciwnym razie host. Błąd walidacji zwraca 400, jak w całym projekcie.
- **Odrzucanie botów, bez zapisu, odpowiedź 204:** user-agent pasujący do `BOT_UA_PATTERN` (`bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|python-requests|curl|wget`, bez rozróżniania wielkości liter) albo pusty. Limit 200 zdarzeń na `visit_id` w ciągu procesu: słownik w pamięci z czyszczeniem co godzinę, wzorzec `send_limiter`.
- **Zapis:** jeden `INSERT` w transakcji żądania. Każdy błąd bazy jest łapany: jeden `logger.warning("analytics ingest failed: %s", typ)` i 204. Odpowiedź jest zawsze **204 No Content** z `Cache-Control: no-store`. Gdy `ANALYTICS_ENABLED=false`, też 204 bez zapisu, żeby w konsoli przeglądarki nie było błędów.
- **nginx:** nowa strefa `analytics_events` w `src/frontend/nginx.conf` (`limit_req_zone $binary_remote_addr zone=analytics_events:10m rate=2r/s;`) i blok w `nginx/locations.conf` przed `location /api/`:
  ```
  location = /api/analytics/events {
      limit_req zone=analytics_events burst=20 nodelay;
      limit_req_status 429;
      limit_req_log_level info;
      error_page 429 @too_many_requests;
      client_max_body_size 4k;
      proxy_pass http://backend:8080;
  }
  ```
  Przeglądarka ignoruje 429.

### 3.3 Serwer: zdarzenia `login`, `signup`, `search`

**`record_event(name, *, party_id, visit_id, props)`** w `app/analytics/application/record.py`:
- Wołane przez producentów przez ich `infrastructure/analytics_acl.py`.
- Planuje zapis **po wysłaniu odpowiedzi** (`fastapi.BackgroundTasks`) we **własnej sesji** (`async_session_factory()`), z limitem 2 s (`SET LOCAL statement_timeout = '2s'`).
- Każdy wyjątek daje jeden `logger.warning` i nic więcej. Transakcja użytkownika jest już zatwierdzona i nie ma żadnego związku z zapisem analityki.
- Gdy flaga jest wyłączona, nic nie robi.
- `visit_id` producent bierze z nagłówka `X-Visit-Id`. Nieprawidłowy UUID daje `None`.

| Producent | Miejsce | Zdarzenie | `props` |
|---|---|---|---|
| `POST /api/auth/login` (`auth/router.py`) | po udanym zalogowaniu | `login` | `{"method": "EMAIL"}` |
| `POST /api/auth/google` | 200 (istniejące konto) | `login` | `{"method": "GOOGLE"}` |
| `POST /api/auth/google` | 201 (`created=true`) | `signup` | `{"method": "GOOGLE"}` |
| `POST /api/auth/register` (`users/router.py`) | po rejestracji | `signup` | `{"method": "EMAIL"}` |
| `GET /api/public/search` (`search/router/search.py`) | po udanym wyszukiwaniu, tylko gdy `q` po złożeniu ma ≥ 2 znaki i `page == 1` (bez dublowania przy przewijaniu stron wyników) | `search` | `{"phrase": q.strip()[:60], "mode": …, "total": wynik.total}` |

Frazy składamy (`fold_pl`) dopiero w SQL przy przeliczaniu (sekcja 4), tą samą funkcją bazy co wyszukiwarka i `categories.path_text`, więc nie potrzeba kopii w Pythonie ani testu parytetu.

**Frontend dokłada `X-Visit-Id`:** w `api/client.ts` do każdego żądania oraz w trzech bezpośrednich `fetch` w `auth/AuthContext.tsx` (login, rejestracja, Google). Dzięki temu rejestracja trafia do tej samej wizyty co wcześniejsze wyświetlenia, a lejek wizyty działa, mimo że po rejestracji strona przeładowuje się w całości.

### 3.4 Gwarancje
- Zapis analityki nigdy nie zmienia kodu odpowiedzi ani treści akcji użytkownika.
- Narzut na żądanie przyjęcia zdarzenia to 1–2 zapytania. Na login, rejestrację i wyszukiwanie dochodzi zero zapytań przed odpowiedzią.
- Wyszukiwarka nadal ma swój stały budżet zapytań (testy liczące zapytania się nie zmieniają, bo zapis jest po odpowiedzi i w osobnej sesji).

---

## 4. Przeliczanie, lejki i kasowanie starych danych

Korekty po weryfikacji kodu: wystawienie rzeczy (`item_listing_preferences`) nie jest powiązane ze spotkaniem, więc dla spotkania liczymy rzeczy zarezerwowane i przekazane (`reservations.term_id`), a nie „wystawione na spotkaniu”. Frazy wyszukiwania składamy `fold_pl()` w SQL.

### 4.1 Zadanie `_run_analytics_rollup`
- Rejestrowane w lifespan `main.py` obok innych: `add_job(_run_analytics_rollup, "interval", minutes=_ANALYTICS_ROLLUP_INTERVAL_MINUTES, max_instances=1)`, gdzie stała wynosi 15. Uruchamiane tylko przy `settings.analytics_enabled`.
- Opakowanie w standardowym wzorcu: własna sesja `async_session_factory()`, `DBAPIError` z `TRANSACTION_CONFLICTS` daje WARNING, inne błędy dają `logger.exception`, nigdy `raise`.
- Logika w `app/analytics/application/rollup.py::run_rollup(db, *, today)`. `today = clock.local_now().date()`. Funkcja jest testowana bezpośrednio, bez schedulera.

**Przebieg jednego uruchomienia:**
1. `SELECT pg_try_advisory_xact_lock(ANALYTICS_ROLLUP_LOCK)`. Gdy zwróci `false`, koniec, bo inna instancja już przelicza.
2. **Dni do zrobienia:** od `start_day` do `today - 1`, dla których brak wiersza w `analytics_rollup_days` albo `version < ROLLUP_VERSION`. `start_day` to data warszawska najstarszego `user_profiles.created_at`, co przy pierwszym uruchomieniu E1 daje backfill całej historii. Najstarsze najpierw, najwyżej **`MAX_DAYS_PER_RUN = 14`** dni na uruchomienie, więc backfill rozkłada się na kolejne kwadranse i nie blokuje bazy.
3. **Każdy dzień w osobnej transakcji** z `SET LOCAL statement_timeout = '30s'`:
   - `DELETE FROM analytics_daily WHERE day = :d AND metric = ANY(:computed)` dla wszystkich zakresów.
   - Seria `INSERT … SELECT` (jedna instrukcja na grupę wskaźników, liczba instrukcji stała i niezależna od liczby wierszy).
   - Upsert w `analytics_rollup_days(day, computed_at, version)`.
   - Commit.
   - `:computed` to wskaźniki domenowe zawsze, a wskaźniki ze zdarzeń **tylko gdy dzień jest w zasięgu surowych danych** (`d >= today - RAW_RETENTION_DAYS`). Dzięki temu przeliczenie starego dnia po zmianie wersji nie kasuje jego historycznych liczb ruchu.
4. **Lejek aktywacji:** po dniach, raz na uruchomienie, w osobnej transakcji przeliczamy kohorty z **ostatnich 6 tygodni** (`day` = poniedziałek, okno 30 dni jeszcze może się zmieniać). Starsze kohorty są zamrożone.
5. **Kasowanie surowych danych** (E2), w osobnych krótkich transakcjach:
   ```sql
   DELETE FROM analytics_events
   WHERE id IN (SELECT id FROM analytics_events
                WHERE occurred_at < :cutoff
                ORDER BY occurred_at LIMIT 5000
                FOR UPDATE SKIP LOCKED)
   ```
   Pętla do 20 partii na uruchomienie. `:cutoff` = początek warszawskiego dnia `today - 60` w UTC. Wzorzec: `media/service.py::sweep_superseded_media`.
6. Jedna linia logu, tylko gdy coś zrobiono:
   `analytics rollup: days=N cohorts=M purged=K ms=T`.

**Granice dnia:** dzień `d` to przedział UTC `[start, end)` obliczony z północy warszawskiej przez `app.core.clock`, z uwzględnieniem zmiany czasu. Wszystkie zapytania filtrują `occurred_at`, `created_at`, `reserved_at` itd. w tym przedziale.

### 4.2 Źródła wskaźników domenowych (ACL, Core table refs)
| ACL w `app/analytics/infrastructure/` | Tabele | Wskaźniki |
|---|---|---|
| `users_acl.py` | `user_profiles`, `user_identities` | `signups` (+`method`), `email_verified`, mapowanie username → party |
| `inventory_acl.py` | `inventory_items`, `reservations`, `inventory_transactions`, `inventory_entries`, `users` (user→party) | `items_added`, `reservations_created`, `reservations_cancelled`, `handovers`, `handover_hours_p50`, kroki lejka |
| `groups_acl.py` | `item_listing_preferences`, `swap_proposals`, `term_attendances`, `terms`, `groups` | `items_listed`, `swap_proposals`, `rsvps`, `attended`, mapowanie term → group |
| `events_acl.py` | `event_attendances` | `event_signups` |
| `wants_acl.py` | `wants` | `wants_created` |
| `messaging_acl.py` | `messages` | tylko do zastępczego „aktywni (wg działań)” |
| `organizations_acl.py` | `organizations` | slug → id, właściciel |

**Ważne szczegóły:**
- `reservations.reserved_by_user_id` i `giver_user_id` wskazują na `users.id`, a nie na party. Mapowanie na `party_id` idzie przez `user_profiles.account_user_id`.
- `handovers`: rezerwacja jest `FULFILLED`, a dzień to `inventory_transactions.occurred_at` transakcji połączonej przez `inventory_entries.reservation_id` (indeks z migracji 0123). Jedna wymiana SWAP to dwie nogi, więc liczymy wymianę raz: nogę bez `paired_reservation_id` albo tę z mniejszym `id`.
- `handover_hours_p50`: `percentile_cont(0.5)` z `(occurred_at - reserved_at)` w godzinach.

### 4.3 Wskaźniki ze zdarzeń (E2)
Wszystko w SQL nad `analytics_events` z danego dnia:
- `page_views` (site, oraz `× route`), `visits` (`COUNT(DISTINCT visit_id)` dla wierszy z `landing`).
- `landings × source` i `landings × utm_campaign`.
- `active_users`: `COUNT(DISTINCT party_id)` z `page_view` i `login`.
- `active_users_7d` i `_30d`: `COUNT(DISTINCT party_id)` w oknie kończącym się dniem `d`. Okno 30 dni mieści się w 60 dniach surowych danych.
- `returning_users_30d`: aktywni w `d`, którzy byli też aktywni w `[d-30, d-1]`.
- `searches`, `searches_zero`.
- `search_phrase` i `search_phrase_zero`: `fold_pl(props->>'phrase')`, grupowanie po frazie, `HAVING COUNT(DISTINCT visit_id) >= 3`, z odrzuceniem fraz z `~ '[0-9]{3}'` albo `@` albo dłuższych niż 60 znaków. Do sum trafia tylko 50 najczęstszych fraz dziennie w każdym z dwóch wskaźników.
- `funnel_visit`: dla wizyt z wejściem danego dnia liczymy wizyty, które miały: `landing` (wszystkie) → wyświetlenie z `entity_type IN ('item','term','event','group')` → wyświetlenie `route='/login'` → zdarzenie `signup` z tym samym `visit_id`. Kroki są „co najmniej raz w wizycie”, bez wymogu kolejności, co jest prostsze i wystarcza przy pojedynczych wizytach.

W E1, zanim istnieje tabela zdarzeń, `active_users*` liczymy zastępczo z zapisów domenowych:
- dodane rzeczy,
- rezerwacje (biorący i dający),
- zapisy na spotkania i wydarzenia,
- wiadomości (`messages`, autor),
- nowe „Szukam”.

Rodzaj źródła zapisujemy w wymiarze `dimension='basis'` z wartością `actions` albo `events`, a panel pokazuje właściwy podpis.

### 4.4 Lejek aktywacji (kohorty)
Kohorta to osoby z `signups` w tygodniu od poniedziałku do niedzieli (warszawskim). Dla każdej osoby sprawdzamy, czy w ciągu **30 dni od własnej rejestracji** doszła do kolejnego kroku:
| Krok | Warunek |
|---|---|
| `signup` | wszyscy z kohorty |
| `first_item` | ma `inventory_items` z `added_at` w oknie (właściciel = jej inwentarz osobisty) |
| `first_listing` | ma `item_listing_preferences` utworzone w oknie |
| `first_reservation` | ma `reservations` jako `reserved_by` w oknie (jako biorący) |
| `first_handover` | ma przekazanie (jako biorący albo dający) w oknie |

Kroki są niezależne: liczymy osoby, które spełniły dany warunek, a nie ścieżkę ściśle po kolei. Panel pokazuje procent względem `signup`. Kohorty tygodnia bieżącego i niepełnego okna mają w panelu dopisek „w toku”.

### 4.5 Zakresy organizatora (E3, to samo zadanie)
- Wyświetlenia z `entity_type` `term`, `group`, `event`, `organization` dają `page_views`, `visits` i `landings × source` dla `scope_type` równego temu typowi i `scope_id = entity_id`.
- Dodatkowo **wyświetlenia spotkania liczą się też do jego grupy** (`terms.circle_group_id`), żeby grupa widziała łączny ruch.
- Domenowe wskaźniki dla `scope_type='term'`:
  - `rsvps`,
  - `attended`,
  - `reservations_created` i `handovers` z `reservations.term_id`.
- Domenowe wskaźniki dla `scope_type='group'` to suma po spotkaniach grupy z danego dnia oraz `returning_attendees`: obecni, którzy byli obecni na wcześniejszym spotkaniu tej grupy.
- Dla `scope_type='event'`: `event_signups` i `handovers` z `reservations.event_id`.
- Zapisujemy tylko niezerowe wiersze.

### 4.6 Wydajność i odporność
- Stała liczba instrukcji na dzień, około 25 w E1 i około 40 w E2, przypięta testem z `count_queries`, niezależna od liczby wierszy.
- Przy 15 tys. zdarzeń dziennie dzień przelicza się w ułamku sekundy. Backfill roku historii domenowej to około 26 uruchomień po 14 dni, czyli około 6,5 godziny w tle.
- Restart w połowie jest bezpieczny: niedokończony dzień nie ma wiersza w `analytics_rollup_days`, więc zostanie przeliczony ponownie.
- Zmiana logiki wymaga podbicia `ROLLUP_VERSION`. Dni w zasięgu surowych danych przeliczają się w całości, starsze tylko w części domenowej.

---

## 5. Panel admina (E1, rozbudowywany w E2)

### 5.1 API `GET /api/admin/analytics?period=30`
- **Router:** `app/analytics/router/admin.py`, `prefix="/api/admin/analytics"`, `AdminPrincipal = Depends(require_any("ADMIN"))`. Nowy wiersz macierzy `(_methods("GET"), r"^/api/admin/analytics$", ("ADMIN",))` z kolejnym numerem, wśród innych wierszy `/api/admin`. Router dołączamy w `main.py` przed `system_router`.
- **Parametr:** `period` ∈ {7, 30, 90}, domyślnie 30. Inna wartość daje 400 „Okres musi wynosić 7, 30 albo 90 dni.”
- **Okres:** `to = wczoraj`, `from = to - period + 1`, a poprzedni okres to tyle samo dni bezpośrednio wcześniej.
- **Nagłówki:** `Cache-Control: private, no-store`.
- **Odczyt** w `application/reads.py::admin_overview`, ze wzorcem `account_reads._stats_time_limit`: `SET LOCAL statement_timeout = '5s'`, a `57014` daje 503 „Statystyki chwilowo niedostępne, spróbuj za chwilę.”
- **Budżet instrukcji: 4**, przypięty testem `count_queries` dla 1 i dla 3 dni danych:
  1. `SET LOCAL`,
  2. wiersze `analytics_daily` dla `scope_type='site'` z `day ∈ [prev_from, to]`,
  3. kohorty `funnel_activation` z ostatnich 8 tygodni,
  4. `max(computed_at)` i liczba dni w `analytics_rollup_days` (stan backfillu).

  Złożenie w odpowiedź robimy w Pythonie.

**Odpowiedź** (`schemas.py`, dokładny zestaw kluczy sprawdzany testem):
```json
{
  "enabled": true,
  "period": {"days": 30, "from": "2026-11-13", "to": "2026-12-12",
             "previous_from": "2026-10-14", "previous_to": "2026-11-12"},
  "computed_at": "2026-12-13T02:15:00",
  "backfill": {"done_days": 412, "total_days": 412},
  "active_basis": "events",
  "kpis": [
    {"code": "visits", "value": 8123, "previous": 7010, "delta_pct": 15.9,
     "better": "up", "series": [{"day": "2026-11-13", "value": 240}]}
  ],
  "funnel_activation": [
    {"week_start": "2026-11-02", "in_progress": false,
     "steps": {"signup": 41, "first_item": 19, "first_listing": 15,
               "first_reservation": 9, "first_handover": 6}}
  ],
  "funnel_visit": {"current": {"landing": 6120, "content_view": 3900, "auth_view": 410, "signup": 52},
                   "previous": {"landing": 5300, "content_view": 3300, "auth_view": 360, "signup": 41}},
  "market": {
    "series": [{"day": "2026-11-13", "listed": 30, "reserved": 12, "handovers": 9}],
    "by_mode": {"GIFT": {"listed": 410, "handovers": 150}, "SWAP": {"listed": 0, "handovers": 0}, "POINTS": {"listed": 0, "handovers": 0}}
  },
  "traffic": {
    "top_routes": [{"route": "/[slug]/product/[id]", "views": 3100, "previous": 2800}],
    "top_sources": [{"source": "facebook.com", "visits": 1900, "previous": 1500}],
    "campaigns": [{"campaign": "grudzien", "visits": 120}]
  },
  "search": {"total": 2210, "zero": 340,
             "top": [{"phrase": "wozek", "count": 41}],
             "top_zero": [{"phrase": "rower dzieciecy 20", "count": 9}]}
}
```

**Zasady składania odpowiedzi:**
- **KPI** (kolejność i etykiety w rejestrze `domain/metrics.py`): `visits`, `signups`, `active_users_7d`, `items_listed`, `reservations_created`, `handovers`, `handover_hours_p50`, `reservations_cancelled`.
- **Wartości:** wskaźniki-liczniki są sumą z okresu. `active_users_7d` i `_30d` to wartość z ostatniego dnia okresu. `handover_hours_p50` to średnia z dziennych median ważona liczbą przekazań.
- **Zmiana procentowa:** `delta_pct` = `null`, gdy `previous == 0`.
- **Kierunek „lepiej”:** `better` = `down` dla `handover_hours_p50` i `reservations_cancelled`.
- **Krótkie listy:** w `top_routes` i `campaigns` jest 10 pozycji, w `search.top` i `top_zero` 20 (sumy fraz z okresu). W `top_sources` jest 10 pozycji, a źródła z mniej niż 3 wizytami w okresie łączymy w `inne`.
- **Sekcje E2 przed wdrożeniem:** `funnel_visit`, `traffic` i `search` mają wartość `null`, dopóki nie ma tabeli zdarzeń. Panel wtedy ukrywa te sekcje.
- **Wyłączona analityka:** przy `ANALYTICS_ENABLED=false` odpowiedź to `{"enabled": false}` i reszta pól ma wartość `null`.

### 5.2 Ekran `/admin/analytics`

**Pliki:**
- `src/frontend/src/app/admin/(shell)/analytics/page.tsx`: jednolinijkowy `"use client"` z `<AnalyticsPage />`.
- `src/frontend/src/features/admin/AnalyticsPage.tsx`: strona w Chakrze, polskie teksty, stany: ładowanie, błąd, wyłączona, liczymy historię, dane.
- `src/frontend/src/api/analytics.ts`: `getAdminAnalytics(period)`.
- `src/frontend/src/hooks/useAdminAnalytics.ts`: klucz `ADMIN_ANALYTICS_KEY = ["admin-analytics"]` + `period`, zwraca `{data, loading, error, refetch}`.
- `src/frontend/src/features/analytics/charts/`: `Sparkline.tsx`, `ColumnChart.tsx`, `FunnelBars.tsx` (SVG/CSS, bez biblioteki).
- Nawigacja: `NavItem to="/admin/analytics" label="Analytics"` z ikoną `BarChart3` w `Sidebar.tsx` i `MobileDrawer.tsx`, jako pierwsza pozycja admina.
- **`/admin` przekierowuje na `/admin/analytics`** zamiast `/admin/products`, żeby poranny przegląd był pierwszą rzeczą po wejściu.

**Układ od góry:**
1. **Nagłówek:** „Analityka” plus przełącznik okresu `7 dni | 30 dni | 90 dni` (radiogroup) i dopisek „Dane do {to}, przeliczone {computed_at}”. Podczas backfillu widać baner „Liczymy historię: {done} z {total} dni”.
2. **Kafelki KPI** (siatka 2 kolumny na telefonie, 4 na komputerze). Każdy ma etykietę, wartość, strzałkę ▲/▼ z procentem i zielony lub czerwony kolor zależny od `better`, małą linię trendu (`Sparkline`) i podpis „vs poprzednie {N} dni”. Pod „Aktywni” jest dopisek „wg działań”, gdy `active_basis = actions`.
3. **Lejek aktywacji:** paski poziome (`FunnelBars`) dla sumy 4 ostatnich pełnych kohort, z procentem przejścia między krokami. Krok z największym spadkiem jest wyróżniony („Najwięcej osób odpada tutaj”). Pod spodem jest tabela 8 kohort tygodniowych z procentami, a kohorty „w toku” są oznaczone.
4. **Lejek wizyty (E2):** paski: wejścia → treść → logowanie lub rejestracja → rejestracja, bieżący okres obok poprzedniego, z podpisem „liczone w ramach jednej wizyty”.
5. **Rynek:** słupki dzienne (`ColumnChart`: wystawione, zarezerwowane, przekazane) oraz mała tabela według trybu (oddam, wymienię, za punkty): wystawione i przekazane.
6. **Ruch (E2):** dwie tabele obok siebie: „Najczęstsze wejścia” (trasa w ludzkiej nazwie, np. „Strona rzeczy”, z mapy w `metrics.ts`, plus wyświetlenia i zmiana) i „Skąd przychodzą” (źródło, wizyty, zmiana, z poziomym paskiem w komórce). Pod nimi kampanie UTM, jeśli są.
7. **Wyszukiwanie (E2):** liczba wyszukiwań, procent bez wyników, oraz dwie listy: „Najczęściej szukane” i „Szukane bez wyników”. Pod listami jest uwaga „pokazujemy frazy wpisane przez co najmniej 3 osoby”.

**Dostępność:** każdy wykres to `<figure>` z `<figcaption>`. Dane wykresu są też w ukrytej wizualnie tabeli (`sr-only`), a sam SVG ma `aria-hidden`. Kolory spełniają kontrast 4.5:1, a strzałki mają tekst dla czytników („wzrost o 15,9%”). Liczby i daty formatujemy po polsku przez `utils/dayjs.ts` i `Intl.NumberFormat('pl-PL')`.

**Testy frontu:**
- `AnalyticsPage.test.tsx`: stany (ładowanie, błąd, wyłączona, backfill, dane, brak sekcji E2), zmiana okresu, wyróżnienie najsłabszego kroku, kierunek koloru dla `better=down`.
- Testy wykresów: renderowanie i tabela zastępcza.
- Typowane fabryki danych bez rzutowania `as`.

---

## 6. Statystyki organizatora (E3)

### 6.1 API `GET /api/groups/{group_id}/stats`
- **Router:** `app/analytics/router/organizer.py`. Wymaga zalogowania: nowy wiersz macierzy `(_methods("GET"), r"^/api/groups/[^/]+/stats$", "READ")` z kolejnym numerem, umieszczony **przed** ogólnymi wierszami `/api/groups`. Do testu macierzy dochodzą przypadki regresji dla wierszy, przed którymi stoi.
- **Kolejność sprawdzeń** (zasada „404 przed 403”):
  1. Grupa nie istnieje albo jest miękko usunięta: 404 „Nie znaleziono grupy.”
  2. Wołający nie jest aktywnym prowadzącym: 403 „Statystyki widzi tylko prowadzący grupę.” Sprawdzamy przez `holds_active_leadership` z `groups/infrastructure/membership.py`, udostępnione przez `analytics/infrastructure/groups_acl.py`, czyli jedną definicję przywództwa w całym projekcie.
- **Nagłówki:** `Cache-Control: private, no-store`. Limit czasu 5 s, a `57014` daje 503, jak w sekcji 5.
- **Budżet instrukcji: 5**, przypięty testem:
  1. `SET LOCAL`,
  2. grupa razem ze sprawdzeniem przywództwa,
  3. ostatnie 10 minionych spotkań grupy (`terms` z `occurs_on < teraz`, malejąco),
  4. wiersze `analytics_daily` dla `scope_type='group' AND scope_id=:g` oraz `scope_type='term' AND scope_id = ANY(:terms)` (ostatnie 90 dni i cała historia per spotkanie),
  5. suma całej historii grupy (`SUM` po `scope_type='group'`).

**Odpowiedź:**
```json
{
  "enabled": true,
  "group": {"id": "uuid", "name": "Wymiana na Żoliborzu"},
  "computed_at": "2026-12-13T02:15:00",
  "terms": [
    {"term_id": "uuid", "occurs_on": "2026-12-06T11:00:00", "title": "Grudniowa wymiana",
     "views": 214, "visits": 160, "rsvps": 31, "attended": 22,
     "reserved": 18, "handovers": 14}
  ],
  "last_90_days": {"views": 820, "visits": 610, "rsvps": 88, "attended": 61,
                   "returning_attendees": 19, "handovers": 40},
  "all_time": {"views": 2400, "rsvps": 260, "attended": 190, "handovers": 130},
  "sources_90d": [{"source": "facebook.com", "visits": 300},
                  {"source": "bezposrednio", "visits": 210},
                  {"source": "inne", "visits": 12}]
}
```

**Zasady:**
- `views` i `visits` spotkania to suma ze wszystkich dni, nie tylko z dnia spotkania, bo ludzie oglądają ogłoszenie wcześniej.
- `returning_attendees` to suma dziennego wskaźnika grupy z sekcji 4.5.
- `sources_90d` zawiera najwyżej 6 pozycji, a źródła z mniej niż 3 wizytami łączymy w `inne`.
- Odpowiedź nie zawiera żadnych imion ani identyfikatorów osób. Lista uczestników istnieje osobno i nie jest częścią statystyk.
- Przed E2 pola `views`, `visits` i `sources_90d` mają wartość `null`, a ekran je ukrywa.

### 6.2 Ekran `/groups/[groupId]/stats`
- **Trasa:** `src/frontend/src/app/(public)/(panel)/groups/[groupId]/stats/page.tsx`, czyli cienka strona z widokiem z `features/groups/GroupStatsView.tsx`. Strona jest chroniona: prefiks w `PROTECTED_PREFIXES`, jeśli `/groups` jeszcze tam nie jest.
- **Dane:** `api/groups.ts::getGroupStats(id)`, hook `hooks/useGroupStats.ts` z kluczem `GROUP_STATS_KEY` + id.
- **Wygląd** (Tailwind, jak `OrganizationStatsView`, najpierw telefon):
  1. Nagłówek „Statystyki: {nazwa grupy}” i dopisek „Dane do wczoraj”.
  2. **Ostatnie spotkanie:** karta z lejkiem w czterech liczbach: „Obejrzało {views} · Zapisało się {rsvps} · Przyszło {attended} · Rzeczy znalazły dom: {handovers}”. Do tego jedno zdanie podpowiedzi liczone w przeglądarce:
     - zapisało się mniej niż 10% oglądających: „Dużo osób ogląda, mało się zapisuje. Może warto doprecyzować opis spotkania?”,
     - przyszło mniej niż 50% zapisanych: „Sporo zapisanych nie przychodzi. Przypomnienie dzień wcześniej może pomóc.”
  3. **Ostatnie 90 dni:** kafelki „Wyświetlenia”, „Zapisy”, „Obecni”, „Powracający”, „Przekazane rzeczy”.
  4. **Skąd przychodzą goście:** prosta lista z paskami, np. „facebook.com 300”, „bezpośrednio 210”, „inne 12”, z podpisem „Źródło to strona, z której ktoś kliknął link do Twojej grupy lub spotkania.”
  5. **Poprzednie spotkania:** tabela do 10 wierszy (data, obejrzało, zapisało się, przyszło, przekazane).
  6. **Stany:** ładowanie, 403 i 404 (strona błędu), wyłączona analityka, brak danych („Statystyki liczymy raz na dobę. Wróć jutro.”).
- **Wejścia do strony:** link „📊 Statystyki” na ekranie zarządzania grupą (widok prowadzącego) oraz na liście uczestników spotkania `(panel)/terms/[termId]/attendees`, który prowadzi do statystyk grupy z przewinięciem do tego spotkania (`#term-{id}`).

### 6.3 Organizacja: rozbudowa `/organization/stats`
- `GET /api/organizations/mine/stats` (wiersz 49) i `GET /api/admin/organizations/{slug}/stats` (wiersz 91) dostają nowe pole:
  ```json
  "traffic": {"page_views_90d": 1300, "visits_90d": 980,
              "sources_90d": [{"source": "facebook.com", "visits": 400}]}
  ```
  Dane pochodzą z `analytics_daily` dla `scope_type='organization'`, czyli wyświetleń strony organizacji i jej podstron z sekcji 3.1.
- Odczyt idzie przez nowy `app/pages/infrastructure/analytics_acl.py`. Moduł `pages` ma już wzorzec ACL-i, a lista dozwolonych importerów `app.analytics` dostaje `pages`.
- **Budżet instrukcji rośnie o 1:** właściciel z 6 do 7, admin z 5 do 6. Aktualizujemy przypięte stałe w `tests/test_organization_stats.py`.
- **UI:** w `OrganizationStatsView.tsx` i `OrganizationStatsPanel.tsx` dochodzi sekcja „Twoja strona (90 dni)” z dwoma kafelkami i listą źródeł. Przed E2 albo gdy `traffic` ma wartość `null`, sekcja jest ukryta.

### 6.4 Testy
- **Backend `tests/test_group_stats.py`:**
  - 404 dla nieznanej i usuniętej grupy,
  - 403 dla członka bez przywództwa i obcego,
  - 200 dla prowadzącego,
  - dokładny zestaw kluczy,
  - grupowanie źródeł w `inne`,
  - budżet 5 instrukcji dla grup z 1 i z 3 spotkaniami,
  - brak danych innej grupy w odpowiedzi (izolacja zakresu).
- **Frontend `GroupStatsView.test.tsx`:** stany, podpowiedzi przy niskiej konwersji, ukrycie sekcji ruchu przed E2, link z listy uczestników.

---

## 7. Prywatność, bezpieczeństwo i wdrożenie

### 7.1 Strona `/privacy` (E1, przed zbieraniem czegokolwiek w E2)

**Pliki i miejsce w serwisie:**
- **Trasa:** `src/frontend/src/app/(public)/privacy/page.tsx`. Strona serwerowa i statyczna, z `generateMetadata` (tytuł „Polityka prywatności – gooo”).
- **Slug `privacy`** dopisujemy jako zarezerwowany w `routing/reservedSlugs.ts` i w `app/organizations/slugs.py` `RESERVED_SLUGS`. Test parytetu obu list przechodzi.
- **Przed wdrożeniem** sprawdzamy, czy jakaś organizacja nie zajęła już slugu `privacy`: `SELECT slug FROM organizations WHERE lower(slug) = 'privacy'` musi zwrócić 0 wierszy.
- **Link** „Prywatność” trafia do stopki publicznego układu oraz do formularza rejestracji: „Zakładając konto akceptujesz… [Polityka prywatności]”.

**Treść do zatwierdzenia przez właściciela.** To szkic merytoryczny, nie porada prawna:
1. Kto jest administratorem danych i jak się z nim skontaktować (do uzupełnienia przez właściciela).
2. Jakie dane konta przetwarzamy: e-mail, nazwa, treści, rezerwacje i wiadomości. Cel to świadczenie usługi (art. 6 ust. 1 lit. b RODO).
3. **Statystyki korzystania z serwisu:**
   - Nie używamy cookies analitycznych.
   - Nie zapisujemy niczego na urządzeniu w celach statystycznych.
   - Nie zapisujemy adresu IP ani informacji o przeglądarce.
   - Zapisujemy, które strony serwisu zostały wyświetlone, z jakiej strony ktoś przyszedł (sama domena) i parametry kampanii z linku.
   - Dla osób zalogowanych zapisujemy też, że to konkretne konto było aktywne.
   - Pojedyncze zapisy usuwamy po 60 dniach. Na stałe zostają wyłącznie liczby zbiorcze, bez możliwości wskazania osoby.
   - Podstawa: prawnie uzasadniony interes, czyli rozwój i utrzymanie serwisu (art. 6 ust. 1 lit. f).
4. **Wyszukiwanie:** frazy wpisane w wyszukiwarkę zapisujemy bez powiązania z kontem. W statystykach pojawiają się tylko frazy wpisane przez co najmniej 3 osoby, a frazy z ciągami cyfr albo znakiem @ są pomijane.
5. **Organizatorzy** widzą liczby dotyczące swoich grup i spotkań, nigdy dane konkretnych osób z tych statystyk.
6. Usługi zewnętrzne: Google (logowanie, mapy, czcionki), Mailgun (e-mail), DigitalOcean Spaces (zdjęcia).
7. Prawa osoby: dostęp, sprostowanie, usunięcie, sprzeciw wobec statystyk. Sprzeciw można zgłosić mailem, a zalogowane konto zostanie wtedy pominięte w zbieraniu. Mechanizm: lista `party_id` w ustawieniach, poza zakresem pierwszej wersji, obsługiwane ręcznie.
8. Data ostatniej zmiany.

Pełne brzmienie prawne zatwierdza właściciel. Do czasu zatwierdzenia **E2 nie startuje**, bo `ANALYTICS_ENABLED` pozostaje `false` na produkcji.

### 7.2 Konfiguracja
| Zmienna | Domyślnie | Gdzie |
|---|---|---|
| `ANALYTICS_ENABLED` | `false` | `app/config.py` (`analytics_enabled: bool = False`), `docker-compose.yml`, `deploy/docker-compose.prod.yml`, `deploy/env.prod.example` |

- Przy starcie aplikacji jedna linia logu: `analytics: enabled=true|false`.
- Flaga wyłącza naraz: przyjmowanie zdarzeń (odpowiedź 204 bez zapisu), `record_event`, zadanie przeliczające i odczyty (`{"enabled": false}`).
- Interwały i progi są stałymi w kodzie, nie ustawieniami, zgodnie z zasadą minimalizmu: `RAW_RETENTION_DAYS=60`, `MAX_DAYS_PER_RUN=14`, `MIN_DISTINCT_FOR_PHRASE=3`, `MIN_VISITS_FOR_SOURCE=3`, `PER_VISIT_EVENT_CAP=200`.
- Frontend nie potrzebuje żadnej zmiennej, bo tracker zawsze wysyła, a backend decyduje.

### 7.3 Bezpieczeństwo, podsumowanie
| Ryzyko | Zabezpieczenie |
|---|---|
| Zaśmiecanie licznika fałszywymi zdarzeniami | nginx `limit_req` 2 r/s z burst 20 na IP, ciało ≤ 4 KB, filtr user-agentów botów, limit 200 zdarzeń na wizytę, ścisła walidacja pól. Liczby traktujemy jako orientacyjne, nie audytowane |
| Wyciek danych osobowych do sum | sumy nie mają kolumny osoby. Frazy: próg 3 różnych wizyt, odrzucanie cyfr i `@`, limit długości. Źródła poniżej 3 trafiają do `inne` przy odczycie |
| Organizator widzi cudze dane | każde zapytanie filtruje `scope_id` po grupach, którymi wołający aktywnie kieruje. Test izolacji |
| Token lub dane w logach | beacon nie ma parametrów w adresie. Format `token_safe` nginx loguje `$uri` bez zapytania. `X-Visit-Id` nie jest logowany |
| CSRF na publicznym POST | trasa nie zmienia żadnych danych użytkownika, a tożsamość pochodzi tylko z nagłówka Bearer, nigdy z cookie (zasada już obecna w projekcie) |
| Spowolnienie serwisu | zapisy serwerowe po odpowiedzi i w osobnej sesji, beacon `keepalive` bez czekania, przeliczanie w małych transakcjach z limitem czasu |

**Nowe wiersze macierzy:**
1. `POST ^/api/analytics/events$` jako PUBLIC.
2. `GET ^/api/admin/analytics$` jako ADMIN.
3. `GET ^/api/groups/[^/]+/stats$` jako READ.

Każdy dostaje numer w kolejności dodania, pozycję według tematu i testy `resolve_requirement`.

### 7.4 Wdrożenie (dopisujemy runbook do `architecture.md`)

**E1:**
1. `pg_dump` (robi to `deploy/remote-deploy.sh`).
2. Zapytanie o kolizję slugu `privacy`.
3. Wdrożenie backendu i weba razem. Migracja dodaje dwie nowe tabele bez blokad na istniejących.
4. Najpierw `ANALYTICS_ENABLED=false`, sprawdzenie zdrowia aplikacji, potem `true` i `up -d backend`.
5. Obserwacja logu `analytics rollup: days=14 …` co 15 minut aż do końca backfillu.
6. Weryfikacja: `SELECT count(*) FROM analytics_rollup_days` powinno być równe liczbie dni od pierwszej rejestracji do wczoraj.

**E2:** dopiero po zatwierdzeniu polityki prywatności.
1. `pg_dump`.
2. Wdrożenie backendu, weba i nginx (nowy obraz frontend z nową strefą i blokiem `location`).
3. Smoke test: `curl -s -o /dev/null -w '%{http_code}' -X POST https://gooo.pl/api/analytics/events -H 'Content-Type: application/json' -d '{}'` daje `400`, a poprawne ciało daje `204`.
4. Następnego dnia sprawdzenie, że panel pokazuje sekcje ruchu.

**E3:** wdrożenie backendu i weba, bez migracji.

**Wycofanie:**
- Każdy etap wyłączamy flagą `ANALYTICS_ENABLED=false`, bez wycofywania obrazów.
- Downgrade migracji E2 usuwa surowe zdarzenia (stratnie, bez strażnika).
- Downgrade E1 usuwa sumy (stratnie). Zgodnie z praktyką projektu wykonujemy go z nowego obrazu.
- Wycofanie samego obrazu do wersji sprzed migracji nie jest możliwe, bo stary obraz nie zna nowej rewizji.

**Pamięć serwera:** nie ma nowego kontenera. Postgres zyskuje około 300 MB na dysku przy pełnych 60 dniach zdarzeń. RAM się nie zmienia.

### 7.5 Dokumentacja projektu
- `architecture.md`: opis modułu `app/analytics`, granic, zadania i runbooków E1–E3.
- `INDEX.md`: dopisek w sekcji architektury.
- `tech-stack.md`: zmienna `ANALYTICS_ENABLED`.
- `standards/frontend/data-fetching.md`: drugi udokumentowany wyjątek imperatywny (`sendPageView`).
- `standards/backend/models.md`: wyjątek `analytics_daily` i `analytics_events` na zwykłym `Base`.

---

## 8. Kryteria akceptacji i testy

### 8.1 Kryteria akceptacji, według etapów

**E1: wskaźniki z istniejących danych**
1. Po wdrożeniu z `ANALYTICS_ENABLED=true`, w ciągu kilku godzin `analytics_rollup_days` obejmuje każdy dzień od pierwszej rejestracji do wczoraj, a log pokazuje postęp `analytics rollup: days=…`.
2. `/admin/analytics` (tylko ADMIN, a `/admin` tam przekierowuje) pokazuje dla 7, 30 i 90 dni 8 kafelków z wartością, porównaniem do poprzedniego okresu, kolorem zgodnym z kierunkiem „lepiej” i linią trendu.
3. Liczby zgadzają się z bazą: dla dnia testowego `signups`, `items_added`, `reservations_created`, `handovers` i `rsvps` są równe ręcznym zapytaniom SQL. Wymiana SWAP liczy się raz.
4. Lejek aktywacji pokazuje 8 tygodniowych kohort z procentami. Najsłabszy krok jest wyróżniony, a kohorty w toku oznaczone.
5. Zamiast „Aktywnych” panel pokazuje „aktywni (wg działań)”, dopóki E2 nie działa.
6. `/privacy` jest dostępna, zalinkowana ze stopki i z rejestracji, a slug `privacy` jest zarezerwowany na obu stosach.
7. Z `ANALYTICS_ENABLED=false` panel pokazuje „Analityka wyłączona”, a zadanie tylko kasuje surowe zdarzenia starsze niż 60 dni.
8. Ponowne przeliczenie dnia daje identyczne wiersze (idempotencja). Przerwanie w połowie dnia nie zostawia połówkowych danych.

**E2: ruch, wyszukiwanie, aktywni**
9. Przejście po stronach w przeglądarce zapisuje po jednym `page_view` na zmianę ścieżki. Zmiana samych filtrów nie zapisuje nowego wyświetlenia. Ścieżki `/admin*` nie są zapisywane.
10. Wejście z linku `?utm_source=fb&utm_campaign=x` albo z facebook.com daje następnego dnia źródło `fb` (albo `facebook.com`) i kampanię `x` w panelu.
11. Na urządzeniu nie ma nowych cookies ani wpisów w storage, co sprawdzamy w DevTools po kilku przejściach.
12. Logowanie e-mailem i przez Google, rejestracja i wyszukiwanie zapisują swoje zdarzenia. Gdy baza analityki rzuca błąd, wszystkie te akcje nadal kończą się sukcesem dla użytkownika.
13. Fraza wpisana przez 3 różne wizyty pojawia się w „Najczęściej szukane”, a wpisana przez 2 nie. Fraza z „123” albo „@” nigdy się nie pojawia.
14. Rejestracja w tej samej wizycie co wcześniejsze wyświetlenia zalicza się do kroku `signup` lejka wizyty.
15. Zdarzenia starsze niż 60 dni znikają, a sumy dzienne z tych dni zostają.
16. Żądanie z user-agentem bota albo ponad 200 zdarzeń na wizytę nie jest zapisywane. Ponad 2 żądania na sekundę z jednego IP daje 429 z nginx.

**E3: statystyki organizatora**
17. Prowadzący grupę (także bez Organizacji) widzi link „📊 Statystyki” i stronę `/groups/{id}/stats` z ostatnim spotkaniem (obejrzało, zapisało się, przyszło, rzeczy przekazane), sumami z 90 dni, źródłami i tabelą 10 spotkań.
18. Członek bez przywództwa dostaje 403, a nieistniejąca lub usunięta grupa 404. Odpowiedź nie zawiera danych innych grup ani żadnych osób.
19. Wyświetlenia strony spotkania liczą się do spotkania i do jego grupy. Źródła z mniej niż 3 wizytami są łączone w „inne”.
20. Właściciel Organizacji widzi na `/organization/stats` sekcję „Twoja strona (90 dni)”, a admin widzi ją na stronie Organizacji.

**Niefunkcjonalne**
21. Budżety instrukcji są przypięte testami: panel admina 4, statystyki grupy 5, statystyki Organizacji 7 dla właściciela i 6 dla admina, przeliczanie dnia ze stałą liczbą instrukcji.
22. Budżet instrukcji wyszukiwarki, logowania i rejestracji przed odpowiedzią się nie zmienia, bo istniejące testy liczące zapytania przechodzą bez zmian.
23. `mypy`, `ruff`, `eslint` i `tsc` nie dodają nowych błędów ponad obecny stan, a wszystkie testy przechodzą.

### 8.2 Plan testów

**Backend (pytest, prawdziwy Postgres z testcontainers):**
| Plik | Co sprawdza |
|---|---|
| `test_analytics_rollup.py` | wskaźniki domenowe dnia vs ręczne SQL; SWAP liczony raz; granica dnia warszawskiego przy zmianie czasu; idempotencja; nadrabianie po przerwie; `MAX_DAYS_PER_RUN`; `ROLLUP_VERSION` nie kasuje ruchu poza zasięgiem surowych danych; stała liczba instrukcji na dzień (1 vs 3 razy więcej wierszy); `freeze_local_now` |
| `test_analytics_funnels.py` | kohorta z oknem 30 dni; kohorty „w toku”; lejek wizyty z rejestracją w tej samej wizycie |
| `test_analytics_ingest.py` | 204 dla poprawnego; 400 dla złych pól; boty i limit na wizytę bez zapisu; nieważny token daje anonima, nie 401; źródło z referrera i UTM, własna domena daje null; organizacja po slugu; wyłączona flaga daje 204 bez zapisu; błąd bazy daje 204 i jeden warning |
| `test_analytics_record.py` | login, rejestracja (e-mail i Google), wyszukiwanie zapisują zdarzenie po odpowiedzi; awaria zapisu nie zmienia odpowiedzi; `page>1` i `q<2` nie zapisują; budżety zapytań producentów bez zmian |
| `test_analytics_privacy.py` | próg 3 dla fraz; odrzucanie cyfr i `@`; brak kolumn osoby w `analytics_daily`; kasowanie po 60 dniach zostawia sumy |
| `test_admin_analytics.py` | 403 dla nie-admina; dokładne klucze; okresy i porównanie; `better`; `inne`; sekcje E2 `null` przed E2; 503 przy `57014`; budżet 4 |
| `test_group_stats.py` | z sekcji 6.4 |
| `test_organization_stats.py` | aktualizacja budżetów i nowe pole `traffic` |
| `test_authorization_matrix.py` | trzy nowe wiersze i regresje |
| `test_module_boundaries.py` | `analytics` w `MODULES`, lista dozwolonych importerów (`auth`, `users`, `search`, `pages`) |
| `test_analytics_migration.py` | downgrade → upgrade head dla obu rewizji |

**Frontend (Vitest + Testing Library):**
| Plik | Co sprawdza |
|---|---|
| `routeTemplate.test.ts` | `it.each` dla każdej trasy z tabeli 3.1, UUID → `[id]`, zarezerwowane slugi, subdomeny |
| `PageViewTracker.test.tsx` | jedno wysłanie na zmianę ścieżki, brak przy zmianie samych parametrów, `landing` tylko raz, `/admin` pomijane, `webdriver` pomijane, błąd sieci nie rzuca, brak zapisu do storage i cookies |
| `client.test.ts` | nagłówek `X-Visit-Id` w żądaniach i w `AuthContext` |
| `AnalyticsPage.test.tsx`, `charts/*.test.tsx` | z sekcji 5.2 |
| `GroupStatsView.test.tsx`, `OrganizationStatsView.test.tsx` | z sekcji 6 |
| `reservedSlugs.test.ts` | `privacy` na obu listach |
| `ssrSafety.test.tsx` | tracker nie dotyka `window` podczas renderu serwerowego |

**Ręcznie, po każdym etapie na środowisku testowym:** przejście kryteriów akceptacji 1–20 według listy oraz weryfikacja w DevTools: brak cookies i storage, żądania `keepalive`, 204.
