# Specification: „Ostatnio oglądane” — recently viewed carousel on the home page

## TL;DR
The product page records each successfully opened item of someone else in a domain-wide cookie `recently_viewed` (≤20 UUIDs, newest first, no duplicates, 90 days, renewed on every write). Guests and logged-in users then see an „Ostatnio oglądane” carousel at the top of the home feed.
A new public read `GET /api/public/items?ids=…` in `app/search` returns the existing `ProductResult` cards for those ids. It reuses the search item select, so visibility, listed-only (R12) and guest redaction are already handled, and it keeps the request order.
Frontend: a cookie store read through `useSyncExternalStore`, a query hook, and `RecentlyViewedSection` (h2, „Wyczyść”, a scroll-snap strip of `SearchResultCard`, a skeleton row). `/home` gets an sr-only h1 „Start”. The list is cleared only by an explicit „Wyloguj”. No database, no migration.

## Key Decisions
- **Storage is a cookie, not localStorage.** It is set with `Domain=<apex>` when subdomains are on, so `gooo.pl` and `<slug>.gooo.pl` share one list (C1). Otherwise it is host-only, through the same rule as `auth_token` (`sharedCookieDomain()` in `lib/documentCookie.ts`, written via `writeDocumentCookie`/`expireDocumentCookie`, name `RECENTLY_VIEWED_COOKIE`). It is written and read only with functional cookie consent (`hasFunctionalConsent()`), and the store re-reads on `subscribeConsent`. Attributes: `Path=/`, `SameSite=Lax`, `Max-Age=7776000` (90 days), `Secure` on https, not HttpOnly. The value is the ids joined by `.`, about 0.75 KB at most. The backend never reads it.
- **Endpoint path `GET /api/public/items`** with repeated `ids` (`?ids=a&ids=b`), 1–20 values. It is a collection read beside `/api/public/items/{id}/details|actions`, so the paths do not clash. The matrix row `GET ^/api/public/.*$` is already PUBLIC, so only the matrix test gets a new case.
- **Response is a bare JSON array of `ProductResult`** (`response_model=list[ProductResult]`). The caller already holds the ids, and there is no paging, total or second mode, so a wrapper adds nothing. The repeated-param precedent `GET /api/needed-items` (`app/groups/router/terms.py:149`) also returns a bare list.
- **Unknown, invisible, draft, given-away or unlisted ids are skipped silently.** The response follows the request order after dedupe (first occurrence wins). The server dedupes too.
- **The viewer's own listed items are shown when they are in the list.** They are never recorded, but a list built before login may hold them, and showing them is harmless.
- **The read lives in `app/search`** as a public service function wrapping `_items_select` + `_product_results`. The router does not import private helpers. It is not `can_view_item`, which admits drafts and works one id at a time, and not `search()`, which brings `q` validation, analytics and paging.
- **A fetch error hides the section silently.** It is a secondary convenience block, so there is no alert. The 503 timeout is not retried, as in `useSearch`.
- **The sr-only h1 „Start” is rendered by `HomeView`.** The `lead` prop of `HomeFeedSection` is removed, because its only caller was the panel. Every feed section heading becomes an h2.
- **Store location `features/home/recentlyViewedStore.ts`.** `auth/AuthContext.tsx` imports it for logout, the same way it already imports `features/analytics/visit`.

## Open Questions / Risks
- **The cookie travels with every request** (web, backend, nginx), up to ~0.75 KB plus `auth_token`. This is far below the nginx/uvicorn header limits. Accepted.
- **Cross-tab and cross-subdomain freshness.** Cookies fire no `storage` event. The store re-reads the cookie on window `focus` and `visibilitychange`, and on every render through the raw-string snapshot comparison. Another open tab shows a new view after it regains focus.
- **Layout shift on the SSR landing page and on `/home`.** The section cannot render on the server (the server snapshot is empty), so it appears after hydration. The same one-step shift applies to `/home`: its route skeleton `HomeFeedSkeleton` (`app/(public)/(panel)/home/loading.tsx`, `features/home/HomeSkeleton.tsx`) stays unchanged and has no carousel placeholder. Accepted (I6). The skeleton row keeps the shift to a single step.
- **I3 revised at verification:** the list is cleared on „Wyloguj” and on every session end (expireSession, 401, expired token at boot). `/privacy` is unchanged by decision.
- **Stale ids are not pruned** (I4). The 20-id cap ages them out.

## Goal
Let any visitor return in one tap from the home page to the items they recently opened, including Organization items opened on `<slug>.gooo.pl`, without any server-side storage.

## User Stories
- As a guest browsing items (search, an Organization subdomain, a shared link), I want to see the items I opened at the top of the home page, so that I can go back to one without searching again.
- As a logged-in user, I want the same carousel at the very top of Start, so that items I was considering are one tap away.
- As a user on a shared device, I want „Wyloguj” and „Wyczyść” to remove the list, so that the next person does not see what I looked at.

## Core Requirements
1. **Recording (R1).** On the product page (`features/product/ItemPage.tsx`), when the view is `content`, `item.is_owner` is false and `item.deleted_at` is null, record `item.id` from the response, not the URL. Do it in an effect, never during render. Nothing is recorded for `loading`, `redirect`, `loginRequired`, `notFound` or `error`, for one's own items, or for deleted items.
2. **List rules (R2).** A new id moves to the front, duplicates are removed and the list is cut to 20. Every write renews the cookie's 90-day Max-Age. On read, only strings matching the UUID pattern are kept, deduplicated and cut to 20. Garbage gives an empty list.
3. **Domain-wide cookie (R3).** It uses the same domain rule as `auth_token`: `Domain=<apex>` with subdomains on, host-only otherwise. When writing with a domain, a host-only copy is expired first so it cannot shadow the shared one (as `setSession` does). Clearing expires the host-only cookie and the domain cookie (shared domain, or the parsed apex as in `clearSession`).
   - **Duplicate entries on read (L4).** A host-only and a domain `recently_viewed` cookie can both be sent to a host (after subdomains were toggled). The store mirrors `auth/session.ts` (`readCookieTokens` L70–76 + `sharedCookieWinner`): it reads every entry; with subdomains on and more than one entry, it expires the host-only copy and reads again, so the shared cookie is the one left; it then takes the first remaining entry. That cleanup runs outside render — when the subscription starts, on the `focus`/`visibilitychange` re-read and before every write — never inside `getSnapshot`. `recordView` and `clearRecentlyViewed` always remove the host-only copy (expire it first when a domain is in use), so the next write settles any duplicate.
4. **SSR-safe store (R4).** It uses `useSyncExternalStore` with `getServerSnapshot` returning a module-level empty array. `getSnapshot` returns a cached array that changes only when the raw cookie value changes. Listeners are notified on record and clear, and on window `focus`/`visibilitychange`. No `document`/`window` access at module load or during the server render.
5. **Batch card read (R5).** `GET /api/public/items?ids=<uuid>&ids=…`:
   - 1–20 values, else 400. A missing or invalid UUID is also a 400 (`RequestValidationError` → 400).
   - Dedupe preserving first occurrence.
   - The viewer is resolved from `OptionalPrincipal` via `users_acl`; a principal without a profile counts as a guest.
   - Cards come from `_items_select(None, viewer, VisibilityScope.ALL, SearchFilters(), None, page_columns=True)` restricted to `item_id IN ids`, then `_product_results(..., guest=viewer is None)`, reordered to the request order in Python.
   - The read runs under `SET LOCAL statement_timeout` (`STATEMENT_TIMEOUT`); `57014` → 503 with a Polish message.
   - `set_personalised_cache_headers(response, principal)` is called after success.
   - No analytics event.
   - The statement count does not grow with the number of ids: it is constant for a given viewer kind (guest or logged-in) and storage presence whenever at least one card is returned (at most 5 statements; fewer when nothing matches, because the organization and photo lookups return early on an empty set and the photo lookup is skipped without storage).
6. **Section (R6).** `RecentlyViewedSection` is a `<section aria-labelledby>` with an h2 „Ostatnio oglądane” and a „Wyczyść” `<button type="button">` styled like `SECTION_LINK` plus a `min-h-10` tap target (the look is unchanged), which clears at once with no dialog. The cards sit in a horizontal scroll-snap `<ul aria-label="Ostatnio oglądane">` of `SearchResultCard`, with vertical padding on the strip (`pt-1 pb-2`, as `ScenePicker.tsx:351`) so the cards' focus rings are not clipped by the overflow. A clicked card opens the item page through the card's own link.
7. **Section states (R7).**
   - No ids: nothing is rendered and no request is made.
   - Ids and the request pending: the heading, „Wyczyść” and a skeleton row with one tile per stored id, at most 6 (`min(ids.length, 6)`; `aria-hidden`, section `aria-busy`).
   - Results: the strip.
   - An empty result or an error: nothing is rendered.
   - Reserved items are shown as in search, with the same card and badge.
8. **Placement (R8).**
   - Logged-in `/home` (`HomeFeed panel`): first in the feed, before „Ostatnio dodane”. The `VerifyEmailBanner` (`HomeView.tsx:61-69`) stays above the carousel, since the carousel is inside `HomeFeed`.
   - Guest landing (`HomeFeed top={heroRow}`): after the hero and location row, before „Ostatnio dodane rzeczy”.
   - The bare `HomeFeed` (no `top`): after the location card, before the items.
   - The order is the same on both pages: [top/location] → [Ostatnio oglądane] → [items] → [afterItems] → [events].
9. **Headings on `/home` (R9).** An sr-only h1 „Start” comes first in `HomeView` (before the `VerifyEmailBanner`). „Ostatnio oglądane”, „Ostatnio dodane” and „Spotkania” are h2. Update `test/AppPage.test.tsx` L789, L819 and L3142 (level 1 → 2) and assert the h1 „Start” once.
10. **Clear on logout (R10).** `AuthContext.logout` clears the list before navigating to `/login`, on whatever host it runs. It is not cleared in `resetAuth`/`expireSession`, in `auth/session.ts::clearSession` (which runs on guest boot and on a 401), or on session expiry.

## Visual Design
Mockups in `analysis/design-context/` are binding inputs. The implementation-planner will attach `Visual References` to the UI task groups.

| ID | Mockup | Key elements |
|----|--------|--------------|
| `screen:home-panel-recently-viewed` | `analysis/design-context/mockups/start-zalogowanego-karuzela-na-g-rze-telefon-i-komputer.html` | `/home`, phone 390 px + desktop. sr-only h1 „Start”, then the carousel, then „Ostatnio dodane” (h2) with the location/offer chips underneath, then „Spotkania”. |
| `screen:landing-recently-viewed` | `analysis/design-context/mockups/strona-go-cia-karuzela-pod-powitaniem-i-kart-lokalizacji.html` | Guest `/`: hero („Rzeczy i spotkania w jednym miejscu”) + location card, then the carousel, then „Ostatnio dodane rzeczy”, then meetings. |
| `screen:recently-viewed-loading` | `analysis/design-context/mockups/stan-adowania-szkielet-kart.html` | The heading and „Wyczyść” are visible. An `aria-hidden` row of card skeletons (photo, two lines), one per stored id, at most 6 (the mockup shows the 6-id case). Only when ids exist; no section at all for an empty list. |
| `component:recently-viewed-section` | `analysis/design-context/mockups/start-zalogowanego-karuzela-na-g-rze-telefon-i-komputer.html` | Header row: h2 left, „Wyczyść” right (14 px, weight 800, `text-primary-fg`). Strip: `flex snap-x snap-mandatory overflow-x-auto pt-1 pb-2`, hidden scrollbar. Phone: gap 12 px, cells 150 px, full-bleed (`-mx-4 px-4`, the next card peeks in). Desktop: gap 16 px, cells 184 px, no bleed. Cards are unchanged `SearchResultCard` → `ItemCard`. |

- Fidelity: high. It uses the real Tailwind tokens (`app/globals.css`), `SECTION_TITLE`/`SECTION_LINK` and the `ItemCard` markup.
- The full-bleed strip mirrors the existing panel chip toolbar in `HomeFeed.tsx` (`-mx-4 … px-4 … md:mx-0 md:px-0`), with `scroll-px-4 md:scroll-px-0` so snapping respects the padding.
- No desktop arrows and no per-card ✕ (out of scope).

## Reusable Components

### Existing Code to Leverage
| What | Where | How it is used |
|------|-------|----------------|
| Item select with visibility + listed-only join + card columns | `src/backend/app/search/application/search.py::_items_select` (L275) | Called with `query=None`, `ALL`, empty `SearchFilters()`, `origin=None`, `page_columns=True`, plus `.where(ItemListingPreference.item_id.in_(ids))` |
| Card builder (2 batched lookups, guest redaction of `reserved_until`) | `search.py::_product_results` (L362) | Called with `guest=viewer is None`; its return annotation narrowed from `list[SearchResult]` to `list[ProductResult]` (the body already builds only `ProductResult`), so `items_by_ids` returns `list[ProductResult]` without a mypy error |
| Timeout + viewer + 503 template | `search.py::search` (L966), constants `STATEMENT_TIMEOUT`, `QUERY_CANCELED` (L102–103) | The same structure in the new wrapper |
| `ProductResult`, `ProductMeta` | `src/backend/app/search/schemas.py` | The response element; no new schema |
| Personalised cache headers | `src/backend/app/core/cache_headers.py::set_personalised_cache_headers` | After success |
| `OptionalPrincipal` | `app.core.auth_deps` (usage in `app/search/router/search.py`) | Route dependency |
| Repeated UUID query param | `app/groups/router/terms.py:149` | `Annotated[list[uuid.UUID], Query(min_length=1, max_length=20)]` |
| PUBLIC matrix row | `app/core/authorization_matrix.py` L60 | No change |
| Test helpers | `tests/test_search_api.py` (`RESULT_KEYS`, `META_KEYS`), `tests/conftest.py::count_queries`, `leaf_category_ids`; `_register`/`_auth` (`tests/test_term_item_listings.py`), `_listed_items` (`tests/test_event_item_reservations.py`), `_add_member` (`tests/test_membership_characterisation.py`) | Seeding and exact key sets |
| Card UI | `src/frontend/src/features/search/SearchResultCard.tsx` → `components/shared/ItemCard.tsx` | Rendered as is in fixed-width cells (`h-full`) |
| `ProductSearchResult` type | `src/frontend/src/api/search.ts` (L41) | Imported as a type only |
| Item tile skeleton | `src/frontend/src/features/search/SearchSkeleton.tsx::ItemTileSkeleton` | Exported and reused in the skeleton row |
| Section title/link classes | `features/home/HomeFeed.tsx` `SECTION_TITLE`, `SECTION_LINK` (L23–24) | Moved to a small `.ts` module shared by both components |
| Cookie domain rule | `src/frontend/src/auth/session.ts::sharedCookieDomain` (private) + `parsePublicHost(...).cookieDomain` | reused from `lib/documentCookie.ts` (consent task); no export from `auth/session.ts` |
| Hook template | `src/frontend/src/hooks/useSearch.ts` (viewer in key, 503 no-retry, `shouldRetry`, `extractProblemMessage`, stable empty fallback) | `useRecentlyViewedItems` |
| Viewer derivation | `HomeFeedSection` (`token ? username : null`) | Same in the section |
| View-state pattern | `features/home/homeFeedViewState.ts` + `test/homeFeedViewState.test.ts` | New `resolveRecentlyViewedView` added beside the existing resolvers |
| `useSyncExternalStore` store pattern | `components/shared/openSheets.ts`, `components/layout/pending/snoozeStore.ts` | Subscribe/snapshot structure and validation style |
| `api.get` client | `src/frontend/src/api/client.ts` | Repeated query params built with `URLSearchParams.append` |

### New Components Required
| New | Why existing code cannot be reused |
|-----|------------------------------------|
| `search.py::items_by_ids(db, principal, ids, storage) -> list[ProductResult]` (public wrapper) | `search()` brings `q` validation, analytics and paging. The router must not import private helpers. |
| `app/search/router/items.py` with `GET /api/public/items`; `router/__init__.py` combines both routers into the exported `router` | `main.py` imports a single `router` from `app.search.router`. No route takes a list of item ids. |
| `src/frontend/src/features/home/recentlyViewedStore.ts` (`recordView`, `clearRecentlyViewed`, `useRecentlyViewedIds`) | No cookie-backed store exists, and the existing localStorage stores are per origin (C1). |
| `src/frontend/src/api/recentlyViewed.ts` (`getItemsByIds(ids)`) | `api/search.ts` is factory-mocked in 5 test files, which would break. |
| `src/frontend/src/hooks/useRecentlyViewedItems.ts` | No hook reads cards by id. |
| `src/frontend/src/features/home/RecentlyViewedSection.tsx` | No horizontal item carousel exists. `SearchResultsSkeleton` is a grid. |
| `src/frontend/src/features/home/homeFeedClasses.ts` (`SECTION_TITLE`, `SECTION_LINK`) | Component modules may export only components (ESLint `react-refresh/only-export-components`). |

## Technical Approach

**Backend (`app/search`, read-only, no migration, no new ACL)**
- `items_by_ids` does the following, in order:
  1. Dedupe the ids, preserving first occurrence.
  2. `SET LOCAL statement_timeout`.
  3. Resolve the viewer through `users_acl.find_party_id_by_principal`; a principal without a party counts as a guest.
  4. Run one select: `_items_select(...)` plus the id filter. Its `ORDER BY` is irrelevant, because the result is reordered.
  5. Build the cards with `_product_results`.
  6. Sort by each id's position in the deduped request.
- On `DBAPIError` with sqlstate `57014` it raises `ServiceUnavailableException` with its own Polish message, for example „Nie udało się teraz wczytać ostatnio oglądanych rzeczy.”, not the search's „zawęzić zapytanie”. Other database errors propagate.
- Expected statements: SET LOCAL, an optional viewer lookup, the select, organization slugs, photos. For the same viewer kind and storage presence, the count is the same for 1 and 20 returned cards; it is lower when nothing matches (the lookups return early) or without storage (no photo lookup).
- **Typing (M3).** `_product_results` is annotated `-> list[ProductResult]` instead of `list[SearchResult]`. `search_items` passes it to `SearchPage(items=…)`; the backend runs mypy with the `pydantic.mypy` plugin and the default `init_typed = false`, so constructor arguments are not checked against `list[SearchResult]` and the call still type-checks. The implementer confirms with `uv run python -m mypy app/search` (no new findings against the baseline); if that ever fails, `search_items` widens the value at the call site, never the wrapper's return type.
- The route sits in `router/items.py` with `ids`, `OptionalPrincipal`, `Response`, `DbSession` and `Storage`, and calls `set_personalised_cache_headers` after success. The docstring states that the route is PUBLIC through the `GET ^/api/public/.*$` row.
- Module boundaries are unchanged: `app.search` is still imported only by `main.py`, it uses only its existing ACLs, and `router/__init__.py` still exports `router`.

**Frontend data flow**
1. **Product page.** `ItemPage` computes `recordId`: `view.item.id` when `view.kind === "content"`, the item is not the viewer's own and it is not deleted; otherwise null. An effect keyed on `recordId`, placed before the `switch`, calls `recordView(recordId)`.
2. **Store.** `recordView` and `clearRecentlyViewed` write the cookie (R2/R3), then notify the listeners. `useRecentlyViewedIds()` (`useSyncExternalStore`) returns `string[]`.
3. **Section.** `RecentlyViewedSection` reads the ids and calls `useRecentlyViewedItems(ids, viewer)`: key `[RECENTLY_VIEWED_KEY, { ids, viewer }]`, `enabled: ids.length > 0`, no retry on 503, `placeholderData` keeping the previous data only for the same viewer. It returns `{ data, loading, error, refetch }` with a stable empty fallback.
4. **View state.** `resolveRecentlyViewedView({ ids, data, loading, error })` → `hidden | loading | results`. The section `switch`es over `view.kind`. The checks run in this fixed order (M1), because a disabled query is `pending` and `placeholderData` can still hold the previous cards after „Wyczyść”:
   1. `ids.length === 0` → `hidden` (whatever `loading` or `data` say);
   2. `error` → `hidden` (even over placeholder data);
   3. `data.length > 0` → `results`;
   4. `loading` → `loading` (skeleton with `min(ids.length, 6)` tiles);
   5. otherwise (an empty result) → `hidden`.
5. **Clear.** „Wyczyść” calls `clearRecentlyViewed()`. The ids become empty, the query is disabled and the section disappears. `AuthContext.logout` calls `clearRecentlyViewed()` right after `resetAuth()`.

**Files modified:**
- `features/home/HomeFeed.tsx` (insert the section; import the classes; drop `lead`)
- `features/panel/HomeView.tsx` (sr-only h1)
- `features/product/ItemPage.tsx` (record effect)
- `auth/AuthContext.tsx` (logout clear)
- `lib/documentCookie.ts` + `features/consent/consentStore.ts` (from the consent task; no change to `auth/session.ts`)
- `features/search/SearchSkeleton.tsx` (export `ItemTileSkeleton`)
- `src/backend/app/search/application/search.py` (`_product_results` return annotation narrowed to `list[ProductResult]`; new `items_by_ids`)
- `features/home/homeFeedViewState.ts` (new resolver)
- `.maister/docs/project/architecture.md` (one entry for the route and the cookie)

## Implementation Guidance

### Testing Approach
- Write 2–8 focused tests per implementation step group. Test verification runs only the new and updated tests, not the entire suite.
- **Backend:** new `tests/test_recently_viewed_items.py` (plus one parametrized path in `tests/test_authorization_matrix.py::test_resolveRequirement_itemsPageReadRoutes_resolveToPublic`):
  - The response follows the request order, a repeated id comes back once, and the key sets are exact (`RESULT_KEYS`/`META_KEYS["product"]`).
  - Unknown ids, a DRAFT item, a given-away/unlisted item and a soft-deleted item are skipped (R12).
  - Visibility: a guest gets no PRIVATE item, while a member sharing a live private group does. The counterparty case is visible to the logged-in party.
  - A guest gets `reserved_until` null on a reserved item; the logged-in viewer gets it.
  - 400 for no `ids`, an invalid UUID, and 21 ids.
  - Cache headers: `private, no-store` with a token, and `public, max-age=0, s-maxage=60` for a guest, with `Vary: Authorization, Cookie`.
  - The `count_queries` statement count is equal for 1 visible id and N visible ids, with the same viewer and the same storage override (every requested id resolves to a card).
- **Frontend (Vitest, `src/test/`):**
  - `recentlyViewedStore.test.ts`:
    - record order, dedupe, cap 20;
    - garbage and invalid UUIDs dropped;
    - cookie attributes (`Path=/`, `SameSite=Lax`, Max-Age 7776000, Domain when subdomains are on);
    - clear;
    - stable snapshot identity;
    - a re-read on `focus`;
    - two `recently_viewed` entries (host-only + domain) with subdomains on: the host-only copy is expired and the shared list is read; a write leaves a single entry.
  - `useRecentlyViewedItems.test.tsx`: disabled with no ids (no call), viewer in the key, ids passed as repeated params.
  - `RecentlyViewedSection.test.tsx`: hidden with no ids, skeleton while pending (one tile per id, at most 6), cards in order, hidden on an empty result or an error, „Wyczyść” removes it.
  - Extend `test/homeFeedViewState.test.ts` with an `it.each` table for the new resolver, including these rows: empty ids while loading → hidden; empty ids with old/placeholder data → hidden; error over placeholder data → hidden; empty result (not loading) → hidden; ids + loading without data → loading; ids + data → results.
  - `ItemDetailPage.test.tsx`: records for a non-owner `content` view; not for the owner, a deleted item or a 404.
  - An `AuthContext` logout test: the cookie is cleared on `logout`, but not on `expireSession`.
  - `ssrSafety.test.tsx`: the landing page renders without throwing and without the section.
  - `AppPage.test.tsx`: heading level updates plus the h1 „Start”.
  - Tests rendering `HomeFeed` mock `../api/recentlyViewed`. `ItemPage` tests do not mock it (the page only records, it never fetches). Every test file rendering `HomeFeed` or `ItemPage` clears the cookie in `beforeEach` through `clearRecentlyViewed()`, since jsdom cookies persist within a file.

### Standards Compliance
- `standards/backend/api.md`: plural resource `/api/public/items`, cards built in the service layer with storage passed in (`null` URLs without storage).
- `standards/backend/security.md`: PUBLIC via the existing matrix row and `set_personalised_cache_headers`, so nothing personalised lands in shared caches.
- `standards/backend/queries.md`: one batched select, a statement count that does not grow with the ids, `SET LOCAL` statement timeout.
- `standards/global/error-handling.md`: `57014` → 503, other database errors propagate; frontend errors via `extractProblemMessage`.
- `standards/global/validation.md`: server-side bounds (`min_length`/`max_length`), cookie contents validated on read (allowlist UUID pattern).
- `standards/frontend/components.md`:
  - components-only modules;
  - feature code in `features/home`;
  - router access through the facade, since cards use `Link` internally;
  - `useSyncExternalStore` with `getServerSnapshot`;
  - a discriminated view state in a pure resolver.
- `standards/frontend/data-fetching.md`: query hook in `src/hooks/` over `src/api/`, array key with a prefix constant, app-shaped return, stable empty fallback, 4xx not retried.
- `standards/frontend/accessibility.md`: `section aria-labelledby`, h2, a real `<button type="button">`, the skeleton `aria-hidden` with `aria-busy`, the sr-only h1 for the heading order, keyboard reach through the card links.
- `standards/frontend/css.md` and `standards/frontend/responsive.md`: Tailwind tokens only, mobile-first, container-agnostic fixed cell widths.
- `standards/testing/backend-testing.md` and `standards/testing/frontend-testing.md`: integration tests over the real DB, `count_queries`, exact key sets, `leaf_category_ids` per test, typed fixtures without casts, explicit Vitest imports.
- `standards/global/minimal-implementation.md`: no test-only store reset (tests clear the cookie through the public `clearRecentlyViewed`), no pruning, no speculative options.

## Out of Scope
- Database sync of the list for logged-in users.
- Changes to `/privacy`.
- Per-card ✕ removal and a confirmation dialog for „Wyczyść”.
- Pruning ids missing from a response.
- Desktop scroll arrows.
- Clearing on session expiry or a 401.
- Server-side rendering of the section (reading the cookie in the server render).
- An analytics event for the new read.

## Success Criteria
- Opening someone else's listed item on the apex or on an Organization subdomain, then returning to `/` or `/home`, shows it first in „Ostatnio oglądane”. Up to 20 items, newest first, no duplicates.
- One's own items, deleted items, 404s and login-required pages never enter the list.
- The section is absent with no ids and makes no request. With ids it shows a skeleton row while loading. It disappears when nothing visible comes back and on „Wyczyść”.
- After „Wyloguj” on any host, the list is empty on every host. Session expiry leaves it.
- `GET /api/public/items` never reveals an item the viewer could not find in search. For a given viewer kind and storage presence it answers in the same number of statements for 1 and 20 returned cards (at most 5) and sets the personalised cache headers.
- `/home` has exactly one h1 („Start”, sr-only), and the landing page renders on the server without errors.
- All new and updated backend and frontend tests pass; ruff, mypy, ESLint and `tsc` add no new findings.

## Spec audit resolution
Findings from `verification/spec-audit.md`, all user-approved:

| Finding | Change |
|---------|--------|
| M1 resolver order | Technical Approach step 4 fixes the order: no ids → hidden; error → hidden; cards → results; loading → skeleton; otherwise → hidden. New `it.each` rows for empty ids while loading, empty ids with old/placeholder data, error over placeholder data and an empty result. |
| M2 statement count | R5, Technical Approach and Success Criteria now say constant per viewer kind (guest/logged-in) and storage presence whenever at least one card is returned (≤ 5, fewer when nothing matches). The test compares 1 visible id with N visible ids. |
| M3 typing | `_product_results` narrowed to `-> list[ProductResult]`; `search_items` still type-checks (pydantic mypy plugin, `init_typed = false`), confirmed by mypy during implementation. |
| L1 skeleton count | One skeleton tile per stored id, at most 6. |
| L2 `/home` shift | The layout-shift risk now covers `/home` too (`HomeFeedSkeleton` unchanged). |
| L3 focus rings | The strip gets `pt-1 pb-2` (as `ScenePicker.tsx:351`). |
| L4 duplicate cookies | R3 read rule mirroring `session.ts:69-76` / `sharedCookieWinner`; writes and clears remove the host-only copy; a store test with two entries. |
| L5 tap target | „Wyczyść” gets `min-h-10`, keeping the `SECTION_LINK` look. |
| L6 `SearchSkeleton` remark | The inaccurate „exports only components” parenthetical removed. |
| L7 mock count | `api/search.ts` is factory-mocked in 5 test files, not 3. |
| L8 banner | `VerifyEmailBanner` stays above the carousel on `/home` (R8, R9). |
| L9 test setup | Only `HomeFeed` tests mock `../api/recentlyViewed`; `ItemPage` tests only clear the cookie in `beforeEach`. |

## Coordination note (from task 2026-12-16-pomoc-regulamin-cookies)
- Use `lib/documentCookie.ts` (created by the consent task: `sharedCookieDomain()`, `writeDocumentCookie(name, value, maxAgeSeconds, domain)`, `expireDocumentCookie(name)`) instead of exporting `sharedCookieDomain` from `auth/session.ts`. Take the cookie name from `RECENTLY_VIEWED_COOKIE` in `features/consent/consentCookie.ts`.
- `recently_viewed` sits in the consent category "Funkcjonalne" (off by default). Write it only when `hasFunctionalConsent()` from `features/consent/consentStore.ts` returns true (in React: `useCookieConsent().functional`), and re-read the store on `subscribeConsent(listener)` so the carousel disappears at once when consent is withdrawn. The consent task deletes an existing `recently_viewed` (host-only and domain copies) on withdrawal.
- The `/cookies` page (section 4, "Funkcjonalne pliki cookie"), the consent box and the settings sheet already describe `recently_viewed`: up to 20 viewed items, 90 days from the last view, shared across the gooo domain, cleared by „Wyczyść” and on logout, list not stored on the server. Keep them in sync if any of this changes.
- Ship in the same release as the consent task (its runbook makes this a release gate), never before it.

## Verification amendments (Phase 11)
- The coordination note above is implemented (Group 8). It supersedes the earlier text about exporting `sharedCookieDomain` from `auth/session.ts`.
- The item page records the view again when functional consent turns on while the page is open.
- The list is cleared on every session end, not only on „Wyloguj” (I3 revised by the user): `expireSession`, a 401 with a token, and a stored token found expired at boot. A guest with no token keeps the list.
- `GET /api/public/items` sits behind the nginx `public_reads` limit, and `ids=` is masked in the access log.
- On desktop (`md:` and up) the strip shows a thin scrollbar.
