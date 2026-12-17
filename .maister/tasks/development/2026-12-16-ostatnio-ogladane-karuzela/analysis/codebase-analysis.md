# Codebase Analysis Report

**Date**: 2026-12-16
**Task**: „Ostatnio oglądane” (recently viewed items) carousel on the home page
**Description**: Carousel like OLX, for guests and logged-in users. v1 without DB: item ids in localStorage recorded on the product page (max 20, newest first, dedupe); new public batch endpoint returning item cards for given ids (visibility filter, skip deleted/unlisted, order kept, constant statement count, personalised cache headers, PUBLIC authorization); a section in `features/home/HomeFeed.tsx` as a horizontal scroll-snap strip of `SearchResultCard`, hidden when empty, „Wyczyść” button, TanStack Query hook, SSR-safe. Open decisions: clearing on logout / per-account list; a sentence in /privacy. DB sync out of scope.
**Analyzer**: codebase-analyzer skill (2 Explore agents: File Discovery + Code Analysis (backend), Pattern Mining + File Discovery (frontend))

---

## TL;DR
Everything needed already exists. The backend can serve the cards by reusing the search item select (`_items_select` + `_product_results` in `app/search/application/search.py`) filtered by `item_id IN (:ids)`. That gives visibility, listed-only (R12), photos and slugs in about 5 statements, returned as the existing `ProductResult` shape. `GET /api/public/...` is already PUBLIC in the authorization matrix, so the matrix needs no change. On the frontend: a new localStorage store read through `useSyncExternalStore`, a new `api/recentlyViewed.ts` + hook, a new section inside `HomeFeed` after `{afterItems}`, and a record effect in `ItemPage` on `view.kind === "content"`. Overall moderate complexity and low-medium risk.

## Key Decisions
- **Put the endpoint in `app/search`, not `app/pages`**: the search select already applies `items_visible_to` + the listed-only inner join, and `_product_results` builds the exact `SearchResultCard` payload. The `app/pages` owner cards (`OwnerItemCardResponse`) are a different, owner-filtered, PUBLIC-only shape.
- **Do not use `can_view_item` and do not reuse `search()`**: `can_view_item` lets drafts through and checks one id at a time. `search()` brings `q` validation, the analytics event and pagination. Add a public wrapper function in `search.py` instead of importing its private helpers from the router.
- **Return `SearchPage`-like `ProductResult` cards** (`kind: "product"`), so the frontend renders `SearchResultCard` → `ItemCard` with no new component for the card.
- **Silently skip unknown, invisible, deleted or unlisted ids**, so callers cannot probe which items exist. Restore the request order in Python.
- **Pass the ids as a repeated query param** `ids=` typed `Annotated[list[uuid.UUID], Query(min_length=1, max_length=20)]`. The precedent is `app/groups/router/terms.py:149`. Invalid input gives a 400 through `RequestValidationError`. Dedupe on the server too.
- **Frontend store**: a new module `features/home/recentlyViewedStore.ts` with a cached raw string + parsed array (a stable snapshot), a listener Set + a `window` `storage` listener, `getServerSnapshot` → a module-level empty array, `recordView`/`removeViewed`/`clearViewed`, validation, and a reset for tests. Key `home.recentlyViewed`. Do not use `useClientValue`, because it has no subscription.
- **Placement**: a new `<section>` (h2) inside `HomeFeed` after `{afterItems}` and before the events section. It covers both the guest landing page and the logged-in `/home` page. Do not use the `afterItems` slot.
- **Put the API function in a new module `api/recentlyViewed.ts`, not `api/search.ts`**. Three test files mock `api/search.ts` with factories and would break.

## Open Questions / Risks
- **Logout behaviour (open decision)**: (a) device-scoped, so the list survives logout (as `home.radius` and `search.lastLocality` do); (b) clear the list in `AuthContext.logout`/`resetAuth`; (c) a per-account key (as `pendingActionSnooze:${username}` does). Never clear it in `auth/session.ts::clearSession`: `reconcileSession` also calls it on boot when there is no token, so it would wipe a guest's list on every load.
- **Privacy (open decision)**: `features/privacy/PrivacyView.tsx` L46 says „Na potrzeby statystyk nic nie zapisujemy na Twoim urządzeniu.” That sentence is still true, but the page says nothing about localStorage. Suggestion: a new section „Dane zapisane w przeglądarce” (recently viewed ids, radius, location choice). `test/PrivacyView.test.tsx` will need an update.
- **Ids that no longer show**: items that are given away, unlisted or made private disappear from the response but stay in localStorage. Either prune the ids missing from a successful response (careful: an item visible after login may be hidden for a guest) or rely on the cap of 20.
- **Shared cache**: anonymous responses get `public, s-maxage=60`, keyed by the full URL. The hit rate will be low but it is safe, because responses are always personalised by principal.
- **`reserved_until` must stay hidden for guests**. `_product_results(..., guest=viewer is None)` already handles this; a test should pin it.
- **Statement budget**: the 3 s `SET LOCAL statement_timeout` → 503 on `57014` should be copied from `search()` so the read is bounded.
- **No `storage`-event listener exists anywhere in the frontend yet**. This is the first cross-tab sync, so a test is needed.

---

## Summary

The feature is mostly about combining existing parts. Backend: one new read-only route in the `app/search` module that reuses the search item select and the product card builder, restricted to the given ids, with personalised cache headers and a constant statement count. Frontend: a localStorage store, an API function + TanStack Query hook, a horizontal scroll-snap section in `HomeFeed` built from `SearchResultCard`, and a record effect on the product page. No migration, no new ACL and no authorization-matrix change are needed.

---

## Files Identified

### Primary Files

**src/backend/app/search/application/search.py**
- `_items_select(...)` (L275-355): the item select with the visibility predicate, the listed-only inner join and page columns.
- `_product_results(db, rows, storage, guest=...)` (L362-404): builds `ProductResult` cards in 2 batched statements (organization slugs, first approved photos).
- `search()` (L966-997): the template for `SET LOCAL statement_timeout`, the viewer lookup via `users_acl.find_party_id_by_principal` and the `57014` → 503 mapping.
- The new public function `recently_viewed_items(db, principal, ids, storage)` (name to be decided) goes here.

**src/backend/app/search/router/__init__.py** + new **src/backend/app/search/router/items.py**
- `__init__` exports `search.router`. `main.py:73` imports `from app.search.router import router` and `main.py:445` includes it, so a combined router must keep that import working.

**src/backend/app/search/schemas.py**
- `_Result` (L20-24), `ProductMeta` (L27-40), `ProductResult` (L43-45): the response card. It has no locality and no featured flag, which is fine for v1.

**src/frontend/src/features/home/HomeFeed.tsx**
- Root `@container flex flex-col gap-9 md:gap-12` (L83). Order: location/top (L134), items section (L135), `{afterItems}` (L164), events (L165). Constants `SECTION_TITLE` L23, `SECTION_LINK` L24, `LIST_CLASS` L25. `HomeFeedSection` L200, `SectionBody` L290.

**src/frontend/src/features/product/ItemPage.tsx**
- L21: `useItemDetail`, `useItemActions`, `resolveItemPageView`. On `content` (L41), `view.item` is an `ItemDetailsResponse`. Record the view in an effect when `!is_owner && deleted_at === null`, using `item.id`, not the URL id.

**New frontend files**
- `src/frontend/src/api/recentlyViewed.ts`, `src/frontend/src/hooks/useRecentlyViewedItems.ts`, `src/frontend/src/features/home/recentlyViewedStore.ts`, `src/frontend/src/features/home/RecentlyViewedSection.tsx` (+ a row skeleton).

### Related Files

**src/backend/app/groups/infrastructure/visibility.py** — `items_visible_to(viewer, scope)` (L92-109). Guest: PUBLIC only. Logged in: PUBLIC, PRIVATE shared through a live private group, counterparty, own.
**src/backend/app/inventory/infrastructure/repository.py** — `listed_items_with_product_select` (L278-316): `deleted_at IS NULL`, balance AVAILABLE/RESERVED/IN_TRANSIT (R12).
**src/backend/app/groups/application/item_visibility.py** — `can_view_item` (L28-37). Do NOT use it here.
**src/backend/app/core/authorization_matrix.py** — L60 `GET ^/api/public/.*$ PUBLIC`.
**src/backend/app/core/cache_headers.py** — `set_personalised_cache_headers` (L20-27).
**src/backend/app/core/_auth/principal.py** — `OptionalPrincipal` (L64), re-exported from `app.core.auth_deps`; usage in `app/search/router/search.py:62`.
**src/backend/app/core/errors.py** — `RequestValidationError` → 400 (L130-137), `ValueError` → 400 (L161).
**src/backend/app/groups/router/terms.py** — L149, the repeated-UUID query-param precedent.
**src/backend/app/inventory/router.py:191**, **src/backend/app/groups/router/item_actions.py:24** — the existing `/api/public/items/{id}/details|actions` routes. A collection route such as `/api/public/items?ids=` does not clash with them.
**src/backend/app/pages/schemas.py** — `OwnerItemCardResponse` (L29-44), the rejected alternative.
**src/frontend/src/features/search/SearchResultCard.tsx** — L18 `{result: SearchResult}`, renders `components/shared/ItemCard.tsx` for products (`h-full flex-col`, square photo, stretched link; works in fixed-width cells).
**src/frontend/src/api/search.ts** — `ProductSearchResult` type (L41-59), to import as a type only.
**src/frontend/src/features/search/SearchSkeleton.tsx** — `ITEM_GRID_CLASS` L8, `ItemTileSkeleton` L17 (not exported). `SearchResultsSkeleton` is a grid, so a row skeleton is needed.
**src/frontend/src/features/scenes/ScenePicker.tsx** — the only snap-x strip (L351, cells `flex-none snap-start w-[120px]`, skeleton row L200).
**src/frontend/src/features/search/SearchFilters.tsx** — L244, the scrollbar-hiding pattern.
**src/frontend/src/features/home/RecentItemsBlock.tsx** — section shape (grid).
**src/frontend/src/components/layout/pending/snoozeStore.ts** — JSON validator, memory fallback, reset for tests; the template for the store.
**src/frontend/src/components/shared/openSheets.ts** + `PendingActionsHost` L40 — the subscribe pattern for `useSyncExternalStore`.
**src/frontend/src/features/search/lastLocality.ts**, **useHomeRadius.ts**, **useLocationConsent.ts** — localStorage key, guard and try/catch conventions.
**src/frontend/src/hooks/useSearch.ts** — the hook template (key prefix constant, viewer in the key L70, `shouldRetry`, `extractProblemMessage`, `NO_RESULTS` fallback); return shape as in `useItemDetail` L94-125.
**src/frontend/src/api/client.ts** — `api.get` (prefix `/api`, Bearer, `ApiError`); 401 path L48-50.
**src/frontend/src/auth/session.ts** (L106 `clearSession`), **src/frontend/src/auth/AuthContext.tsx** (`resetAuth` L82-86, `logout` L179-184) — relevant to the logout decision.
**src/frontend/src/features/panel/HomeView.tsx**, **src/frontend/src/features/landing/LandingPage.tsx** (L98 `<HomeFeed top={heroRow}/>`), **src/frontend/src/proxy.ts** (L57/L60 the `/` ↔ `/home` rewrites) — the two places that use `HomeFeed`.
**src/frontend/src/features/privacy/PrivacyView.tsx** — section „3. Statystyki” L40-60.

---

## Current Functionality

There is no recently-viewed feature. The home feed (`HomeFeed`) shows a location/top row, a „recently added” items section with chip filters, an optional `afterItems` slot (used by the panel for a nudge) and an events section. The guest landing page (`/`) renders it on the server. The logged-in `/home` page renders it client-only behind `PanelGate`. The product page (`[slug]/product/[id]`) loads the item details and resolves a view state; no view is recorded anywhere.

### Key Components/Functions

- **`_items_select`**: search's single item select (visibility + listed join + page columns).
- **`_product_results`**: rows → `ProductResult` cards with batched org-slug and photo lookups; hides `reserved_until` for guests.
- **`items_visible_to`**: R1–R12 visibility predicate (R12 listed-only enforced by the join, not the predicate).
- **`set_personalised_cache_headers`**: `private, no-store` for a principal, `public, max-age=0, s-maxage=60` anonymous, `Vary: Authorization, Cookie`.
- **`SearchResultCard` / `ItemCard`**: card rendering.
- **`resolveItemPageView`**: product-page view state; `content` is the recording point.

### Data Flow

Product page (`content`, not owner, not deleted) → `recordView(item.id)` → localStorage `home.recentlyViewed` (dedupe, newest first, cap 20) → store notifies its subscribers (and other tabs through the `storage` event) → `useSyncExternalStore` in `RecentlyViewedSection` → `useRecentlyViewedItems(ids)` (enabled only when ids are non-empty, viewer in the query key) → `GET /api/public/items?ids=…` → backend: timeout, viewer lookup, `_items_select(...).where(item_id IN ids)`, `_product_results`, reorder by request order → `ProductResult[]` → horizontal strip of `SearchResultCard`; the section is hidden when the result is empty; „Wyczyść” → `clearViewed()`.

---

## Dependencies

### Imports (What This Depends On)

- Backend: `app.search` internals; the existing ACLs `groups_acl`, `inventory_acl`, `product_acl`, `organizations_acl`, `users_acl` (no new ACL); `app.core` (auth deps, cache headers, errors); `app.storage`.
- Frontend: `api/client.ts`, TanStack Query, `SearchResultCard`/`ItemCard`, the `ProductSearchResult` type, `useAuth` (viewer for the key).

### Consumers (What Depends On This)

- **features/landing/LandingPage.tsx**: guest home (SSR) via `HomeFeed`.
- **features/panel/HomeView.tsx**: logged-in home via `HomeFeed`.
- **features/product/ItemPage.tsx**: writer of the store.
- **app/main.py**: includes the search router.

**Consumer Count**: 4 files
**Impact Scope**: Medium. `HomeFeed` is the main page for every visitor; the backend change is additive.

---

## Test Coverage

### Test Files

- **tests/test_search_api.py**: exact key sets `RESULT_KEYS`/`META_KEYS`, 400 cases (L159-183), cache header (L186-194), statement counts (L126, L246).
- **tests/test_search_acceptance.py**: guest/private visibility (L48+), R12 listed-only (L215), statement counts (L326-336).
- **tests/test_owner_items_page.py**: count_queries pattern (L311-321).
- **tests/test_authorization_matrix.py**: `test_resolveRequirement_itemsPageReadRoutes_resolveToPublic` (L795-811), where the new path should be added.
- Helpers: `_listed_items` (test_event_item_reservations.py:47), `_register`/`_auth` (test_term_item_listings.py:119/71), `_register_personal_item` (draft, L187), `_preference` (test_visible_to.py:45), `_add_member` (test_membership_characterisation.py:40), `count_queries` (conftest.py:117).
- Frontend: `test/LandingPage.test.tsx` (mocks, `localStorage.clear`), `test/AppPage.test.tsx` (L761/L797), `test/useSearch.test.tsx`, `test/homeFeedViewState.test.ts`, `test/ssrSafety.test.tsx` (fetch rejected L222, landing L237, item pages L550-648), `test/ItemDetailPage.test.tsx` (mocks `../api/items`, mutable `mockAuth` L75, `test/itemRoute.tsx`), `test/ScenePicker.test.tsx` (L128), `test/PrivacyView.test.tsx`.

### Coverage Assessment

- **Test count**: none yet for this feature. The existing suites give strong templates.
- **Gaps to cover**: backend tests for order kept, dedupe, cap/400, unknown/draft/given-away/private ids skipped, guest vs member visibility, `reserved_until` hidden for guests, exact key set, cache headers for guest and logged-in callers, a constant statement count (1 vs N ids), and the matrix row. Frontend tests for store record/dedupe/cap/invalid JSON/cross-tab `storage` event/server snapshot, the hook (disabled when ids are empty), the section (hidden when empty, „Wyczyść”), recording in `ItemPage` (not for the owner, not for a deleted item, not on 404), and SSR safety of the landing page with the section.

---

## Coding Patterns

### Naming Conventions

- **Components**: PascalCase `.tsx` exporting only components (`RecentlyViewedSection.tsx`); store/helpers in `.ts`.
- **Functions**: camelCase frontend (`recordView`, `clearViewed`), snake_case backend.
- **Files**: backend `router/<name>.py`, tests `tests/test_<feature>.py` with `test_<operation>_<scenario>_<expected>`; frontend tests in `src/test/`.

### Architecture Patterns

- **Style**: functional React, `"use client"` features under thin routes; backend layered router → application → infrastructure ACLs, module boundaries guarded by `tests/test_module_boundaries.py` (search imported only by `main.py`; outside `infrastructure/` only `app.core`/`app.db`/`app.storage`/own).
- **State Management**: TanStack Query for the server data; `useSyncExternalStore` over a module store for localStorage (with `getServerSnapshot`).

---

## Complexity Assessment

| Factor | Value | Level |
|--------|-------|-------|
| File Size | ~4 new frontend files, 1 new router, edits to search.py/HomeFeed/ItemPage | Medium |
| Dependencies | ~6 reused modules/ACLs | Medium |
| Consumers | 4 | Medium |
| Test Coverage | Strong templates, new tests required | Medium |

### Overall: Moderate

All the building blocks exist. The work is in getting the details right: the stable snapshot, SSR safety, visibility edge cases and the statement budget.

---

## Key Findings

### Strengths
- The search select and the card builder already solve visibility, R12, photos, slugs and guest redaction in batched statements.
- The PUBLIC matrix row and the cache-header helper already exist.
- `SearchResultCard` fits fixed-width carousel cells without changes.

### Concerns
- `getSnapshot` must return a cached array; a fresh array on each call causes an infinite render loop.
- Recording during render, or for the owner, deleted items or 404s, would pollute the list.
- Clearing in `clearSession` would wipe a guest's list on every boot.
- The search private helpers should not be imported by the router directly; add a public wrapper.

### Opportunities
- A reusable horizontal-strip class (with `ScenePicker` as the only current snap-x example) could later be shared with other carousels.
- The new privacy section can also document the existing `home.radius` and location-consent keys.

---

## Impact Assessment

- **Primary changes**: `app/search/application/search.py` (public wrapper), new `app/search/router/items.py` + `router/__init__.py`, `features/home/HomeFeed.tsx`, `features/product/ItemPage.tsx`, new `api/recentlyViewed.ts`, `hooks/useRecentlyViewedItems.ts`, `features/home/recentlyViewedStore.ts`, `features/home/RecentlyViewedSection.tsx`.
- **Related changes**: `features/privacy/PrivacyView.tsx`; possibly `auth/AuthContext.tsx` (depends on the logout decision); `SearchSkeleton.tsx` (export or add a row skeleton); `.maister/docs` architecture entry.
- **Test updates**: new backend test file (`tests/test_recently_viewed_items.py`) + matrix test case; new frontend store/hook/section tests; updates to `LandingPage.test.tsx`, `AppPage.test.tsx`, `ItemDetailPage.test.tsx`, `ssrSafety.test.tsx` and `PrivacyView.test.tsx` (mock the new `api/recentlyViewed`, clear localStorage, reset the store).

### Risk Level: Low-Medium

The backend change is additive and read-only, with no migration, and reuses proven visibility code. The frontend touches the home page, which every visitor sees, and the SSR-rendered landing page. Mistakes in the snapshot or in SSR handling would show up widely, but the existing tests catch them.

---

## Recommendations

**New capability, built mostly from existing parts:**

1. **Backend**: add `async def recently_viewed_items(db, principal, ids, storage) -> list[ProductResult]` in `search.py`: `SET LOCAL statement_timeout` 3 s, viewer via `users_acl`, dedupe ids preserving order, `_items_select(None, viewer, VisibilityScope.ALL, SearchFilters(), None, page_columns=True).where(ItemListingPreference.item_id.in_(ids))`, `_product_results(..., guest=viewer is None)`, reorder by the request order; map `57014` → 503. The route is `GET /api/public/items` (or `/api/public/items/recent`, to be fixed in the spec) with `ids: Annotated[list[uuid.UUID], Query(min_length=1, max_length=20)]` and `OptionalPrincipal`, then `set_personalised_cache_headers` after success. Response: `{"results": [...]}` or a bare list (decide in the spec; a wrapper object is easier to extend).
2. **Tests (backend)**: 2–8 focused tests covering the gaps above, including the `count_queries` comparison of 1 vs N ids, exact key sets reusing `RESULT_KEYS`/`META_KEYS`, and the matrix parametrized case.
3. **Frontend store**: `recentlyViewedStore.ts`, modelled on `snoozeStore.ts` + `openSheets.ts`: a guarded `window.localStorage`, try/catch, validation of the JSON (an array of UUID strings, cut to 20), a memory fallback, a cached snapshot, a `storage` listener and `resetRecentlyViewedForTests`.
4. **Recording**: in `ItemPage`, a `useEffect` keyed on `view.kind` and `item.id` that calls `recordView` only for `content`, non-owner and non-deleted items.
5. **Fetch + UI**: `api/recentlyViewed.ts` (`getRecentlyViewedItems(ids)`), `hooks/useRecentlyViewedItems.ts` (key prefix constant + viewer + ids, `enabled: ids.length > 0`, `placeholderData: keepPreviousData`, app-shaped return). `RecentlyViewedSection` returns null while there are no ids or no results. It has an h2 „Ostatnio oglądane”, a „Wyczyść” button (`type="button"`), the `<ul>` strip `-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 scroll-px-4 [scrollbar-width:none] md:mx-0 md:px-0 md:scroll-px-0` with fixed-width `flex-none snap-start` cells, and a row skeleton. Insert it in `HomeFeed` after `{afterItems}`. It renders nothing on the server (empty server snapshot), so SSR is safe.
6. **Decisions to resolve before the spec**: logout behaviour (recommendation: device-scoped, as with the other `home.*` keys and as on OLX, unless the user wants per-account privacy), pruning ids that are no longer returned, and the privacy-page wording.

---

## Next Steps

Run the gap analysis. Then ask the user, in Polish, to decide the logout behaviour (a/b/c), the privacy-page sentence, and the route path and response wrapper. After that, move to specification.
