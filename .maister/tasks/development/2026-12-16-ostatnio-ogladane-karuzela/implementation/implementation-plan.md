# Implementation Plan: „Ostatnio oglądane” — recently viewed carousel on the home page

## TL;DR
7 task groups, 34 steps, ~32 new/updated tests plus up to 10 in the review group.
Group 1 (backend `GET /api/public/items` in `app/search`) and Groups 2–3 (frontend cookie store; API client + query hook) have no dependencies on each other.
Group 4 (section, view state, placement, headings) needs 2 and 3; Group 5 (recording on the product page, clear on logout) needs 2.
Group 6 (architecture.md entry) follows 1–5; Group 7 reviews tests and fills gaps last. No database, no migration, no commits.

## Key Decisions
- **Cookie store split from the API/hook group** — keeps each group within 2–8 tests (the store alone needs 7) and lets the hook be built against the fixed API contract without waiting for the store.
- **Frontend groups do not depend on the backend group** — the contract (bare `ProductResult[]`, repeated `ids`) is fixed in the spec and every frontend test mocks `../api/recentlyViewed`; the real endpoint is only needed for the verification phase.
- **All four UI screens/components are covered by Group 4** — section, skeleton and both placements share `HomeFeed.tsx`, so splitting them would only serialize on the same file.
- **`ssrSafety.test.tsx`, `LandingPage.test.tsx`, `panelSessionHydration.test.tsx` and `AppPage.test.tsx` belong to Group 4** — they render `HomeFeed` and need the `../api/recentlyViewed` mock and the cookie clear; `ItemDetailPage.test.tsx` and `auth.test.tsx` belong to Group 5.
- **Documentation is architecture.md only** — the spec lists one architecture.md entry and no INDEX.md change.
- **`_product_results` is narrowed to `-> list[ProductResult]`** (spec M3); if mypy ever objects, `search_items` widens at its call site, never the new wrapper.

## Open Questions / Risks
- `app/search/router/__init__.py` must combine two routers while still exporting a single `router` (`main.py` import unchanged); a mistake drops the existing search routes — Group 1 tests should hit both.
- `HomeFeed.tsx` is touched only by Group 4, but four existing test files render it; a missing `clearRecentlyViewed()` in a `beforeEach` leaks cookies between tests in a file (jsdom cookies persist).
- The resolver order (M1) is the main correctness trap for „Wyczyść”: a disabled query is `pending` and `placeholderData` may hold old cards.
- Known lint baselines (mypy 15, ruff 28, ESLint 39) must not grow; compare against them, not against zero.
- Backend tests need Docker (testcontainers).
- Task items (TaskCreate) could not be created: the tool is not available in this planner session; the markdown checkboxes are the tracking source.

## Overview
Total Steps: 34
Task Groups: 7
Expected Tests: ~32 in the implementation groups (8 + 7 + 3 + 8 + 6) plus at most 10 in the review group → 32–42

## Implementation Steps

### Task Group 1: Backend batch card read (`GET /api/public/items`)
**Dependencies:** None
**Files to Modify:** `src/backend/app/search/application/search.py`, `src/backend/app/search/router/items.py` (new), `src/backend/app/search/router/__init__.py`, `src/backend/tests/test_recently_viewed_items.py` (new), `src/backend/tests/test_authorization_matrix.py`
**Estimated Steps:** 6

- [x] 1.0 Complete the backend batch card read
  - [x] 1.1 Write 8 focused tests in `tests/test_recently_viewed_items.py` (+ one parametrized path)
    - Order follows the request, a repeated id returns once, exact key sets via `RESULT_KEYS` / `META_KEYS["product"]` from `tests/test_search_api.py`
    - Unknown id, DRAFT item, given-away/unlisted item and soft-deleted item are skipped (R12)
    - Visibility: a guest gets no PRIVATE item; a member of a live private group sharing it does; the counterparty case is visible to the logged-in party
    - Guest gets `reserved_until` null on a reserved item; the logged-in viewer gets it
    - 400 for missing `ids`, an invalid UUID and 21 ids
    - Cache headers: `private, no-store` with a token; `public, max-age=0, s-maxage=60` for a guest; `Vary: Authorization, Cookie` on both
    - `count_queries(engine)`: equal statement count for 1 visible id and N visible ids, same viewer and same storage override (every id resolves to a card), ≤ 5
    - Add `/api/public/items` to `tests/test_authorization_matrix.py::test_resolveRequirement_itemsPageReadRoutes_resolveToPublic`
    - Seed with `leaf_category_ids(client, headers, n)` per test, `_register`/`_auth` (`tests/test_term_item_listings.py`), `_listed_items` (`tests/test_event_item_reservations.py`), `_add_member` (`tests/test_membership_characterisation.py`)
  - [x] 1.2 Narrow `_product_results` (`search.py` ~L362) return annotation from `list[SearchResult]` to `list[ProductResult]`; body unchanged
  - [x] 1.3 Add public `items_by_ids(db, principal, ids, storage) -> list[ProductResult]` in `search.py`
    - Dedupe ids preserving first occurrence
    - `SET LOCAL statement_timeout` with `STATEMENT_TIMEOUT` (as in `search()` ~L966)
    - Viewer via `users_acl.find_party_id_by_principal`; no party → guest
    - One select: `_items_select(None, viewer, VisibilityScope.ALL, SearchFilters(), None, page_columns=True).where(ItemListingPreference.item_id.in_(ids))`
    - Cards via `_product_results(..., guest=viewer is None)`, then sort by position in the deduped request
    - `DBAPIError` with sqlstate `QUERY_CANCELED` (`57014`) → `ServiceUnavailableException("Nie udało się teraz wczytać ostatnio oglądanych rzeczy.")`; other DB errors propagate
    - No analytics event
  - [x] 1.4 Create `app/search/router/items.py` with `GET /api/public/items`
    - `ids: Annotated[list[uuid.UUID], Query(min_length=1, max_length=20)]` (precedent `app/groups/router/terms.py:147-150`)
    - `OptionalPrincipal`, `Response`, `DbSession`, `Storage` dependencies; `response_model=list[ProductResult]`
    - `set_personalised_cache_headers(response, principal)` after success
    - Docstring: PUBLIC through the `GET ^/api/public/.*$` matrix row (no matrix change)
  - [x] 1.5 Update `app/search/router/__init__.py` to combine the search and items routers into the single exported `router` (`main.py` unchanged; module boundaries unchanged)
  - [x] 1.6 Ensure backend tests pass
    - From `src/backend`: `uv run --no-sync python -m pytest tests/test_recently_viewed_items.py tests/test_authorization_matrix.py tests/test_search_api.py tests/test_module_boundaries.py` (search API tests guard the router combine)
    - `uv run --no-sync python -m mypy app/search` and `uv run --no-sync python -m ruff check app/search tests/test_recently_viewed_items.py` — no findings beyond baselines (mypy 15, ruff 28)

**Acceptance Criteria:**
- The 8 tests pass; existing search API, matrix and boundary tests still pass
- Response is a bare JSON array of `ProductResult` in request order; hidden/unlisted ids skipped
- Statement count constant for 1 vs N returned cards (≤ 5); `57014` → 503 with the Polish message
- No new mypy/ruff findings

---

### Task Group 2: Frontend cookie store (`recently_viewed`)
**Dependencies:** None
**Files to Modify:** `src/frontend/src/auth/session.ts`, `src/frontend/src/features/home/recentlyViewedStore.ts` (new), `src/frontend/src/test/recentlyViewedStore.test.ts` (new)
**Estimated Steps:** 6

- [x] 2.0 Complete the cookie store
  - [x] 2.1 Write 7 focused tests in `src/test/recentlyViewedStore.test.ts` (explicit `import { describe, expect, it, vi } from "vitest"`)
    - Record order newest first, dedupe (re-record moves to front), cap 20
    - Garbage values and invalid UUIDs dropped on read; total garbage → empty list
    - Cookie attributes: `Path=/`, `SameSite=Lax`, `Max-Age=7776000`, `Domain=<apex>` when subdomains are on (stub `APP_PUBLIC_BASE_URL` handling as `AuthContextSubdomain.test.tsx` does)
    - `clearRecentlyViewed()` empties the list and expires host-only + domain cookies
    - Snapshot identity stable while the raw cookie is unchanged
    - Re-read on window `focus` notifies subscribers after an external cookie change
    - Two `recently_viewed` entries (host-only + domain) with subdomains on: host-only copy expired, shared list read; a write leaves a single entry
    - Clear the cookie in `beforeEach` via `clearRecentlyViewed()`
  - [x] 2.2 Export `sharedCookieDomain()` from `auth/session.ts` (no behaviour change)
  - [x] 2.3 In `features/home/recentlyViewedStore.ts`, implement the read path
    - Read every `recently_viewed` entry (mirror `readCookieTokens` + `sharedCookieWinner`, `session.ts` ~L69–76)
    - Parse: split on `.`, keep UUID-pattern strings, dedupe, cut to 20
    - Duplicate-entry cleanup (expire host-only, re-read) runs only on subscribe, on focus/visibilitychange re-read and before writes — never in `getSnapshot`
  - [x] 2.4 Implement `recordView(id)` and `clearRecentlyViewed()`
    - New id to front, dedupe, cap 20, join with `.`; renew `Max-Age=7776000` on every write
    - `Path=/`, `SameSite=Lax`, `Secure` on https, not HttpOnly; `Domain` from `sharedCookieDomain()` when set, expiring the host-only copy first (as `setSession`)
    - Clear expires host-only and domain cookies (shared domain or parsed apex, as `clearSession`)
    - Notify listeners after each write
  - [x] 2.5 Implement `useRecentlyViewedIds(): string[]` via `useSyncExternalStore`
    - `getServerSnapshot` returns a module-level empty array
    - `getSnapshot` returns a cached array changed only when the raw cookie string changes
    - Subscribe adds `focus` and `visibilitychange` listeners; no `document`/`window` access at module load
    - Module exports only functions/hooks (a `.ts` module); patterns from `components/shared/openSheets.ts`, `components/layout/pending/snoozeStore.ts`
  - [x] 2.6 Ensure store tests pass
    - From `src/frontend`: `npx vitest run src/test/recentlyViewedStore.test.ts` plus `src/test/AuthContextSubdomain.test.tsx` (guards the `session.ts` export)
    - No test-only reset export

**Acceptance Criteria:**
- The 7 tests pass
- SSR-safe (no browser globals at import), stable snapshots, single cookie entry after any write with subdomains on

---

### Task Group 3: Items-by-id API client and query hook
**Dependencies:** None
**Files to Modify:** `src/frontend/src/api/recentlyViewed.ts` (new), `src/frontend/src/hooks/useRecentlyViewedItems.ts` (new), `src/frontend/src/test/useRecentlyViewedItems.test.tsx` (new)
**Estimated Steps:** 4

- [x] 3.0 Complete the API client and hook
  - [x] 3.1 Write 3 focused tests in `src/test/useRecentlyViewedItems.test.tsx` (`vi.mock("../api/recentlyViewed", () => …)`, `createQueryWrapper()`)
    - Disabled with no ids: `getItemsByIds` not called
    - Viewer is part of the key: a viewer change refetches
    - `getItemsByIds` builds repeated `ids` params (test `api/recentlyViewed.ts` against a mocked `api.get`, asserting `?ids=a&ids=b`)
  - [x] 3.2 Create `api/recentlyViewed.ts` with `getItemsByIds(ids: string[]): Promise<ProductSearchResult[]>`
    - `URLSearchParams.append("ids", id)` per id over `api.get` (`api/client.ts`)
    - Import `ProductSearchResult` from `api/search.ts` as a type only
  - [x] 3.3 Create `hooks/useRecentlyViewedItems.ts` (template `hooks/useSearch.ts`)
    - Key `[RECENTLY_VIEWED_KEY, { ids, viewer }]`, `enabled: ids.length > 0`
    - No retry on 4xx and 503 (`shouldRetry` as in `useSearch`); `placeholderData` keeps previous data only for the same viewer
    - Return `{ data, loading: isPending, error: string | null (extractProblemMessage), refetch }` with a stable module-level empty fallback
  - [x] 3.4 Ensure hook tests pass: `npx vitest run src/test/useRecentlyViewedItems.test.tsx`

**Acceptance Criteria:**
- The 3 tests pass
- Hook follows the data-fetching standard (array key with prefix constant, app-shaped return, stable empty fallback)

---

### Task Group 4: Recently viewed section, view state and home placement
**Dependencies:** 2, 3
**Files to Modify:** `src/frontend/src/features/home/homeFeedViewState.ts`, `src/frontend/src/features/home/homeFeedClasses.ts` (new), `src/frontend/src/features/home/RecentlyViewedSection.tsx` (new), `src/frontend/src/features/home/HomeFeed.tsx`, `src/frontend/src/features/panel/HomeView.tsx`, `src/frontend/src/features/search/SearchSkeleton.tsx`, `src/frontend/src/test/homeFeedViewState.test.ts`, `src/frontend/src/test/RecentlyViewedSection.test.tsx` (new), `src/frontend/src/test/AppPage.test.tsx`, `src/frontend/src/test/ssrSafety.test.tsx`, `src/frontend/src/test/LandingPage.test.tsx`, `src/frontend/src/test/panelSessionHydration.test.tsx`
**Visual References:**
- mockup: analysis/design-context/mockups/start-zalogowanego-karuzela-na-g-rze-telefon-i-komputer.html
  element: component:recently-viewed-section
  locator: line 238, first `<section class="recent">` in each frame (phone and desktop); annotations line 278 (`.recent .strip`, `.recent .link`, `.recent .h2`)
  acceptance: `<section aria-labelledby>` with h2 „Ostatnio oglądane” left and „Wyczyść” `<button type="button">` right (SECTION_LINK look, 14 px / weight 800 / `text-primary-fg`, `min-h-10`); strip `<ul aria-label="Ostatnio oglądane">` `flex snap-x snap-mandatory overflow-x-auto pt-1 pb-2`, hidden scrollbar; phone gap 12 px, 150 px cells, full-bleed `-mx-4 px-4 scroll-px-4`; desktop (`md:`) gap 16 px, 184 px cells, `md:mx-0 md:px-0 md:scroll-px-0`; cards are unchanged `SearchResultCard` (`h-full`); no arrows, no per-card ✕
- mockup: analysis/design-context/mockups/start-zalogowanego-karuzela-na-g-rze-telefon-i-komputer.html
  element: screen:home-panel-recently-viewed
  locator: line 238, `.page` of the „Telefon 390 px · /home” and „Komputer · /home” frames
  acceptance: order sr-only h1 „Start” → (VerifyEmailBanner when shown) → „Ostatnio oglądane” → h2 „Ostatnio dodane” with location/offer chips under it → h2 „Spotkania”; exactly one h1 on `/home`
- mockup: analysis/design-context/mockups/strona-go-cia-karuzela-pod-powitaniem-i-kart-lokalizacji.html
  element: screen:landing-recently-viewed
  locator: line 238, `.hero` + `.loc` then `section.recent` in both frames; annotation `.hero` at line 278
  acceptance: hero („Rzeczy i spotkania w jednym miejscu”, page h1 unchanged) and location card unchanged, carousel directly below them, before „Ostatnio dodane rzeczy”, then meetings; nothing rendered on the server (section appears after hydration)
- mockup: analysis/design-context/mockups/stan-adowania-szkielet-kart.html
  element: screen:recently-viewed-loading
  locator: line 238, `section.recent` with `ul.strip[aria-hidden]` of `.sk` tiles; annotation `.sk` at line 278
  acceptance: heading and „Wyczyść” visible; `aria-hidden` row of `ItemTileSkeleton` tiles (photo + two lines) in the same cell widths, one per stored id, at most 6 (`min(ids.length, 6)`); section `aria-busy="true"`; no section at all when no ids
**Estimated Steps:** 8

- [x] 4.0 Complete the section and its placement
  - [x] 4.1 Write 8 focused tests (new and updated)
    - `test/homeFeedViewState.test.ts`: one `it.each` table for `resolveRecentlyViewedView` — empty ids while loading → hidden; empty ids with old/placeholder data → hidden; error over placeholder data → hidden; empty result not loading → hidden; ids + loading without data → loading; ids + data → results
    - `test/RecentlyViewedSection.test.tsx` (5 tests, mock `../api/recentlyViewed`, `createQueryWrapper()`, `renderWithRoute`, cookie cleared in `beforeEach`): hidden with no ids and no request; skeleton while pending with `min(ids, 6)` tiles and `aria-busy`; cards in request order; hidden on empty result and on error; „Wyczyść” removes the section and the cookie
    - `test/ssrSafety.test.tsx`: landing page `renderToString` does not throw and has no „Ostatnio oglądane”
    - `test/AppPage.test.tsx`: update L789, L819, L3142 from `level: 1` to `level: 2` for „Ostatnio dodane” and assert exactly one h1 „Start”
  - [x] 4.2 Add `resolveRecentlyViewedView({ ids, data, loading, error })` → `hidden | loading | results` to `homeFeedViewState.ts`, checks in fixed order (M1): no ids → hidden; error → hidden; `data.length > 0` → results; loading → loading (with `tiles: min(ids.length, 6)`); otherwise hidden
  - [x] 4.3 Move `SECTION_TITLE`/`SECTION_LINK` from `HomeFeed.tsx` (L23–24) into new `features/home/homeFeedClasses.ts`; export `ItemTileSkeleton` from `features/search/SearchSkeleton.tsx`
  - [x] 4.4 Create `features/home/RecentlyViewedSection.tsx`
    - Ids from `useRecentlyViewedIds()`, viewer `token ? username : null` (as `HomeFeedSection`), data from `useRecentlyViewedItems(ids, viewer)`
    - `switch (view.kind)` over the resolver; markup/classes per the Visual References above
    - „Wyczyść” calls `clearRecentlyViewed()` at once, no dialog
    - Cards: `SearchResultCard` in fixed-width `<li>` cells; reserved items as in search
  - [x] 4.5 Insert the section in `HomeFeed.tsx` after `top`/location and before the items in every variant (panel, landing `top`, bare); drop the `lead` prop of `HomeFeedSection` so every feed heading is h2; import classes from `homeFeedClasses.ts`
  - [x] 4.6 In `features/panel/HomeView.tsx` render `<h1 className="sr-only">Start</h1>` first, before `VerifyEmailBanner` (banner stays above the carousel)
  - [x] 4.7 In `AppPage.test.tsx`, `LandingPage.test.tsx`, `panelSessionHydration.test.tsx` and `ssrSafety.test.tsx` add the `../api/recentlyViewed` factory mock and `clearRecentlyViewed()` in `beforeEach` (where jsdom is used)
  - [x] 4.8 Ensure group tests pass
    - `npx vitest run src/test/homeFeedViewState.test.ts src/test/RecentlyViewedSection.test.tsx src/test/AppPage.test.tsx src/test/ssrSafety.test.tsx src/test/LandingPage.test.tsx src/test/panelSessionHydration.test.tsx`
    - `npm run typecheck` and `npm run lint` — no new findings beyond the ESLint baseline (39)

**Acceptance Criteria:**
- The 8 new/updated tests pass and the touched existing test files stay green
- Section states match R7; placement order [top/location] → [Ostatnio oglądane] → [items] → [afterItems] → [events] on both pages
- `/home` has exactly one h1 („Start”, sr-only); landing SSR renders without the section
- Implementation matches each `acceptance` criterion in the Visual References above

---

### Task Group 5: Recording on the product page and clear on logout
**Dependencies:** 2
**Files to Modify:** `src/frontend/src/features/product/ItemPage.tsx`, `src/frontend/src/auth/AuthContext.tsx`, `src/frontend/src/test/ItemDetailPage.test.tsx`, `src/frontend/src/test/auth.test.tsx`
**Estimated Steps:** 4

- [x] 5.0 Complete recording and logout clearing
  - [x] 5.1 Write 6 focused tests
    - `test/ItemDetailPage.test.tsx` (cookie cleared in `beforeEach` via `clearRecentlyViewed()`, no `../api/recentlyViewed` mock): records `item.id` for a non-owner `content` view; not for the owner; not for a deleted item; not for a 404
    - `test/auth.test.tsx`: `logout` clears the cookie; `expireSession` leaves it
  - [x] 5.2 In `ItemPage.tsx` compute `recordId` (`view.item.id` when `view.kind === "content"`, `!item.is_owner`, `item.deleted_at == null`; else null) and call `recordView(recordId)` in an effect keyed on `recordId`, placed before the `switch`; use the response id, never the URL
  - [x] 5.3 In `auth/AuthContext.tsx` `logout`, call `clearRecentlyViewed()` right after `resetAuth()` and before the navigation to `/login`; leave `resetAuth`, `expireSession` and `session.ts::clearSession` untouched
  - [x] 5.4 Ensure group tests pass: `npx vitest run src/test/ItemDetailPage.test.tsx src/test/auth.test.tsx`

**Acceptance Criteria:**
- The 6 tests pass
- Nothing recorded for loading/redirect/loginRequired/notFound/error, own or deleted items
- Only an explicit „Wyloguj” clears the list; session expiry and 401 do not

---

### Task Group 6: Architecture documentation
**Dependencies:** 1, 2, 3, 4, 5
**Files to Modify:** `.maister/docs/project/architecture.md`
**Estimated Steps:** 2

- [x] 6.0 Document the feature
  - [x] 6.1 Add one entry under „## Search (`app/search/`)” in `architecture.md`: `GET /api/public/items?ids=` (1–20 repeated UUIDs, bare `ProductResult[]` in request order, search item select = visibility + R12 + guest redaction, ≤ 5 constant statements, `SET LOCAL` timeout → 503, personalised cache headers, PUBLIC via `GET ^/api/public/.*$`, no analytics) and the frontend `recently_viewed` cookie (≤ 20 ids joined by `.`, 90 days renewed, apex `Domain` via `sharedCookieDomain()`, not HttpOnly, never read by the backend, recorded by `ItemPage` for others' live items, cleared only by „Wyloguj” and „Wyczyść”, `features/home/recentlyViewedStore.ts`, `RecentlyViewedSection` in `HomeFeed`)
  - [x] 6.2 Cross-check the entry against the final code (route path, file names, limits) — no new INDEX.md entry per spec

**Acceptance Criteria:**
- One concise architecture.md entry matching the implemented behaviour; no secret values

---

### Task Group 7: Test Review & Gap Analysis
**Dependencies:** 1, 2, 3, 4, 5, 6
**Files to Modify:** `src/backend/tests/test_recently_viewed_items.py`, `src/frontend/src/test/recentlyViewedStore.test.ts`, `src/frontend/src/test/useRecentlyViewedItems.test.tsx`, `src/frontend/src/test/RecentlyViewedSection.test.tsx`, `src/frontend/src/test/homeFeedViewState.test.ts`

- [x] 7.0 Review and fill critical gaps
  - [x] 7.1 Review the ~32 tests written in Groups 1–5 against R1–R10 and the Success Criteria
  - [x] 7.2 Identify gaps for this feature only (e.g. 503 path of `items_by_ids`, `visibilitychange` re-read, router combine keeping `/api/public/search` alive, `placeholderData` across viewer change)
  - [x] 7.3 Write up to 10 additional strategic tests
  - [x] 7.4 Run feature-specific tests only (backend file(s) from Group 1, frontend files from Groups 2–5); expect ~32–42 total

**Acceptance Criteria:**
- All feature tests pass
- No more than 10 additional tests added

## Task Group 8: Functional-consent gate (follow-up, user-approved at the Phase 8 gate)
**Dependencies:** 2, 5 and the cookie-consent task's `lib/documentCookie.ts` + `features/consent/*`
**Files to Modify:** `src/frontend/src/features/home/recentlyViewedStore.ts`, tests `recentlyViewedStore.test.ts`, `RecentlyViewedSection.test.tsx`, `auth.test.tsx`, `ItemDetailPage.test.tsx`, `.maister/docs/project/architecture.md`

- [x] 8.1 Tests: consent granted in setup; no write without consent; withdrawal empties the ids and notifies; clear works without consent
- [x] 8.2 Store: `lib/documentCookie.ts` helpers, `RECENTLY_VIEWED_COOKIE`, `hasFunctionalConsent()` on write and read, re-read on `subscribeConsent`
- [x] 8.3 Consent in setup of tests that record views
- [x] 8.4 architecture.md: the consent gate described as wired
- [x] 8.5 Run the group's tests (319 passed), typecheck, eslint

## Execution Order

1. Group 1: Backend batch card read (6 steps)
2. Group 2: Frontend cookie store (6 steps)
3. Group 3: Items-by-id API client and query hook (4 steps)
4. Group 4: Recently viewed section, view state and home placement (8 steps, depends on 2, 3)
5. Group 5: Recording on the product page and clear on logout (4 steps, depends on 2)
6. Group 6: Architecture documentation (2 steps, depends on 1–5)
7. Group 7: Test Review & Gap Analysis (4 steps, depends on 1–6)
8. Group 8: Functional-consent gate (5 steps, follow-up after the consent task landed)

## Standards Compliance

Follow standards from `.maister/docs/standards/`:
- global/ — error-handling (`57014` → 503, others propagate), validation (server bounds, UUID allowlist on cookie read), minimal-implementation (no test-only reset, no pruning), commenting, coding-style
- backend/ — api.md (plural resource, cards built in the service with storage passed in), security.md (PUBLIC row, `set_personalised_cache_headers`), queries.md (one batched select, constant statements, `SET LOCAL`)
- frontend/ — components.md (components-only modules, `features/home`, routing facade, `useSyncExternalStore` + `getServerSnapshot`, discriminated view state), data-fetching.md (hook in `src/hooks/` over `src/api/`, prefix key, app-shaped return), accessibility.md (`section aria-labelledby`, h2, real button, `aria-hidden` skeleton + `aria-busy`, sr-only h1), css.md, responsive.md
- testing/ — backend-testing.md (real DB, `count_queries`, exact key sets, `leaf_category_ids` per test), frontend-testing.md (explicit Vitest imports, `renderWithRoute`, `createQueryWrapper`, factory mocks, typed fixtures without casts)

## Notes

- Test-Driven: each group starts with its tests
- Run Incrementally: only the group's tests after each group, not the full suite
- Commands: backend `uv run --no-sync python -m pytest|mypy|ruff` from `src/backend` (Docker required); frontend `npx vitest run <file>`, `npm run typecheck`, `npm run lint` from `src/frontend`
- Baselines: mypy 15, ruff 28, ESLint 39 — no new findings
- No git commits (user rule)
- Never print secret values
- Mark Progress: check off steps as completed
- Reuse First: `_items_select`, `_product_results`, `SearchResultCard`, `ItemTileSkeleton`, `sharedCookieDomain`, `useSearch` template
