# Requirements — „Ostatnio oglądane” (recently viewed) carousel

## TL;DR
Karuzela ostatnio oglądanych rzeczy na stronie głównej, dla gościa i zalogowanego. Id (max 20, najnowsze pierwsze, bez duplikatów) w ciasteczku na całą domenę (90 dni, odnawiane), zapisywane przy otwarciu cudzej rzeczy. Nowy publiczny odczyt kart po id w `app/search` (karta `ProductResult`). Sekcja z „Wyczyść”, szkielet, ukryta gdy pusta; czyszczenie przy „Wyloguj”.

## Key Decisions
- Storage: cookie `Domain=<apex>` shared by gooo.pl and Organization subdomains (C1), Max-Age 90 days refreshed on each write; not HttpOnly (JS writes it), SameSite=Lax, Secure on https, Path=/.
- Endpoint: public GET under `/api/public/` in `app/search`, reusing `_items_select` + `_product_results`; repeated `ids` UUID query param (precedent `app/groups/router/terms.py:149`), ≤20; unknown/invisible ids skipped silently; request order kept.
- Placement: /home — sr-only h1 „Start”, carousel at the very top, „Ostatnio dodane” becomes h2; landing — under hero + location card, before „Ostatnio dodane rzeczy”.
- Recording: on product page `content` view, non-owner, not deleted, using `item.id` from the response.
- Reserved items shown as in search (same card).
- Clear only on explicit „Wyloguj”; missing ids are kept (cap 20 ages them out); „Wyczyść” clears at once; skeleton while loading.

## Open Questions / Risks
- Cookie (~0.8 KB) travels with every request to web/backend/nginx.
- /privacy unchanged by decision.

## Initial description
„Ostatnio oglądane” na stronie home — karuzela (jak OLX), dla gości i zalogowanych. Synchronizacja w bazie poza zakresem.

## Q&A
### Phase 1
- Wylogowanie → czyścić przy wylogowaniu.
- Miejsce → na samej górze.
- Własne rzeczy → nie, tylko cudze.
- /privacy → bez zmian.
### Phase 2
- C1 subdomeny → ciasteczko na całą domenę.
- I1 nagłówki → ukryty h1 „Start”.
- I2 gość → pod powitaniem i kartą lokalizacji.
- I3 wygaśnięcie sesji → czyścić tylko przy „Wyloguj”.
- I4 zniknięte id → zostawić, limit 20.
- I5 Wyczyść → od razu.
- I6 przeskok → szkielet podczas ładowania.
### Phase 5
- Kiedy zapis → przy poprawnym otwarciu cudzej rzeczy (nie: własna, usunięta, 404, wymaga logowania); klik karty otwiera stronę rzeczy.
- Ważność ciasteczka → 90 dni, odnawiane przy każdym zapisie.
- Zarezerwowane → pokazywać jak w wyszukiwarce.

## User journey
Gość lub zalogowany przegląda rzeczy (wyszukiwarka, strona organizacji na subdomenie, link) → wraca na stronę główną → widzi „Ostatnio oglądane” i jednym kliknięciem wraca do rzeczy. Bez nowego punktu wejścia w nawigacji.

## Functional requirements
1. Record view on product page (conditions above); dedupe, newest first, cap 20; cookie on apex domain, 90 days.
2. Public batch read returning `ProductResult` cards for given ids, visible to the viewer, listed only (R12), order kept, constant statement count, personalised cache headers, statement timeout → 503, 400 on bad ids.
3. Section „Ostatnio oglądane” (h2) with „Wyczyść”, scroll-snap strip of `SearchResultCard`, skeleton row while loading, hidden when no ids or no returned cards; no request when the list is empty.
4. /home sr-only h1 „Start”; panel items heading h2; update AppPage tests.
5. Clear on explicit logout (AuthContext.logout), on every host (domain cookie).
6. SSR-safe (no browser globals during render; landing is server-rendered).

## Reusability
Backend: `app/search/application/search.py::_items_select`, `_product_results`, `ProductResult` schema, `set_personalised_cache_headers`, `OptionalPrincipal`, `count_queries`. Frontend: `SearchResultCard`/`ItemCard`, `ProductSearchResult` type, HomeFeed `SECTION_TITLE`/`SECTION_LINK`, ScenePicker snap row, `auth/session.ts` cookie domain helper (how `auth_token` is set with the apex domain), `routing/subdomains.ts`, `hooks/useSearch.ts` template, `snoozeStore.ts`/`openSheets.ts` store patterns.

## Visual assets
analysis/design-context/INDEX.md (3 mockups, binding).

## Scope boundaries
In: above. Out: DB sync for logged-in users, /privacy changes, per-card ✕, confirmation dialog, pruning of missing ids, arrows on desktop.
