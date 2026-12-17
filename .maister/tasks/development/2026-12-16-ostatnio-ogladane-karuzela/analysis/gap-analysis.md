# Gap Analysis: „Ostatnio oglądane” — karuzela na stronie głównej

## TL;DR
Nothing like this exists yet. Almost everything is built from existing parts: the search item select and card builder (backend) and `SearchResultCard` plus the localStorage conventions (frontend). One structural gap was not in the earlier analysis. With Organization subdomains on (production), Organization items are viewed on `<slug>.gooo.pl/product/<id>`, while the carousel lives on the apex home page. localStorage is per origin, so those views would never show up. Two more decisions to make: how the headings work once the carousel sits above the h1 on `/home`, and whether session expiry also clears the list. Risk: low-medium. Effort: medium.

## Key Decisions
- Characteristics: creates_new_entities (new endpoint, store, section), modifies_existing_code (`HomeFeed`, `ItemPage`, `AuthContext`), ui_heavy (home page for every visitor); no defect; data operations are client-side only (no DB entity), so the CRUD module runs on the localStorage list.
- The endpoint is a new route in `app/search`, at `GET /api/public/items?ids=…`. The path does not clash with `/api/public/items/{id}/details|actions`. Matrix row `GET ^/api/public/.*$` is already PUBLIC, so the matrix does not change; only the matrix test gets a new case.
- The list is cleared in `AuthContext` (binding user decision), never in `auth/session.ts::clearSession` (which also runs on guest boot and on the API-client 401).

## Open Questions / Risks
- **Subdomain origin split** (critical decision C1 below).
- **Heading order on `/home`**: today the items section is the page's h1 (`lead`), and `AppPage.test.tsx` L789/L819/L3142 pin it. An h2 carousel above it puts an h2 before the h1.
- **Layout shift**: the section cannot render on the server (localStorage), so on the SSR landing page it appears after hydration at the top of the feed and pushes the content down.
- **Session expiry**: `resetAuth` is also exposed as `expireSession` (`AuthGuard.tsx:31`), and `api/client.ts:50` calls `clearSession` directly on a rejected token. Expiry and logout are different paths.
- **Stale ids**: items that are given away, unlisted, made private or deleted vanish from the response but stay in storage.

## Summary
- **Risk Level**: Low-Medium
- **Estimated Effort**: Medium (1 backend route + wrapper + tests; 4 new frontend files + edits to HomeFeed/ItemPage/AuthContext/HomeView + test updates)
- **Detected Characteristics**: creates_new_entities, modifies_existing_code, ui_heavy (+ client-side data lifecycle)

## Task Characteristics
- Has reproducible defect: no
- Modifies existing code: yes (`features/home/HomeFeed.tsx`, `features/product/ItemPage.tsx`, `auth/AuthContext.tsx`, possibly `features/panel/HomeView.tsx`, `app/search/router/__init__.py`, `app/search/application/search.py`)
- Creates new entities: yes (endpoint, store, hook, section; no DB table)
- Involves data operations: yes, client-side only (create/read/delete of a localStorage list)
- UI heavy: yes

## Gaps Identified

### Missing Features
- **Batch card read**: no endpoint returns cards for a list of ids. The parts are in `app/search/application/search.py`: `_items_select` (L275) applies visibility plus the listed-only join, and `_product_results` (L362) builds the batched cards and hides `reserved_until` from guests. `search()` (L966) is the template for the timeout and the viewer lookup.
- **Recording**: `ItemPage.tsx` records nothing. The hook point is `view.kind === "content"` (L40), with `view.item.is_owner` and `deleted_at` available.
- **Store**: no localStorage store with a subscription exists. The only `useSyncExternalStore` stores are in memory (`openSheets.ts`), and no listener for the cross-tab `storage` event exists anywhere.
- **Section and strip**: no horizontal item carousel exists. `ScenePicker.tsx` L351 is the only snap-x precedent, and `SearchSkeleton`'s grid skeleton does not fit a row.

### Incomplete Features
- **Logout cleanup**: `logout` (AuthContext L179) calls `resetAuth` and then does a full page load to `/login`. The list must be cleared there (user decision).

### Behavioral Changes Needed
- **Home feed order**: [carousel] → [Ostatnio dodane] → [afterItems] → [events]. On the landing page, the hero row (`top`) needs a defined position relative to the carousel (see I2).
- **`/home` heading hierarchy** may change (see I1).

## User Journey Impact Assessment

| Dimension | Current | After | Assessment |
|-----------|---------|-------|------------|
| Reachability | Going back to a viewed item means search or browser history | One tap from Start/landing | ✅ |
| Discoverability | n/a | 9/10 at the very top of Start; on the landing page it depends on the position relative to the hero (I2) | ✅ |
| Flow Integration | — | Pushes „Ostatnio dodane” down for returning visitors, and appears after hydration (layout shift) | ⚠️ |
| Multi-persona | — | Guest and logged-in: ✅. Organization items under subdomains: ❌ never recorded on the apex (C1). Owner: own items excluded (by decision) | ⚠️ |

## Data Lifecycle Analysis

### Entity: list of recently viewed ids (localStorage, origin-scoped)

| Operation | Backend | UI | Access | Status |
|-----------|---------|-----|--------|--------|
| CREATE (record) | n/a (client) | effect in `ItemPage` on `content`, not owner, not deleted | Any product page visit | ✅ apex / ❌ on Organization subdomains (separate origin) |
| READ (cards) | new `GET /api/public/items?ids=` (to build) | `RecentlyViewedSection` | Home feed, both pages | ✅ planned (apex only) |
| UPDATE (reorder/dedupe) | n/a | `recordView` moves the id to the front | automatic | ✅ |
| DELETE (all) | n/a | „Wyczyść” + logout | button + logout | ✅ planned; ⚠️ session expiry and subdomain storage not covered |
| DELETE (one / stale) | n/a | none | — | ⚠️ stale ids linger (I4) |

**Completeness**: 75%. CREATE is orphaned for Organization items when subdomains are on: the data is written in a storage the READ side never sees.
**Orphaned operations**: „CREATE without READ” for views on `<org>.gooo.pl` (written to the subdomain's localStorage; the apex home page never reads it; logout on the apex does not clear it).
**Missing touchpoints**: Organization subdomain home (`<org>.gooo.pl/` shows the Organization page, not `HomeFeed`), so views made there are never displayed anywhere.

Evidence: `routing/subdomains.ts` `hasSubdomain` (L113: an Organization slug with a valid DNS label gets a subdomain; party UUIDs never do). `proxy.ts` L102-106: the apex `/<org-slug>/product/<id>` 301s to `<slug>.<host>/product/<id>`. `auth/session.ts` L78-103: the precedent of a domain-wide cookie (`Domain=<base hostname>`) for sharing state across subdomains. Persons' items (`/<party-uuid>/product/...`) stay on the apex. In dev or with the feature off, everything is one origin.

## Backend notes (for the spec)
- Wrapper `recently_viewed_items(db, principal, ids, storage)` in `search.py`: `SET LOCAL statement_timeout`, viewer through `users_acl`, `_items_select(None, viewer, ALL, SearchFilters(), None, page_columns=True).where(preference.item_id.in_(ids))`, `_product_results(guest=viewer is None)`, reorder by the request order in Python (the select's own `order_by` sorts by in_my_groups/reserved), `57014` → 503.
- With a viewer, `_items_select` also returns the viewer's own listed items. They are never recorded, but a list recorded before login could contain them. The spec should say whether they are shown (recommendation: show them; harmless).
- Ids: `Annotated[list[uuid.UUID], Query(min_length=1, max_length=20)]` (precedent `groups/router/terms.py:149`) → 400 on invalid input. Dedupe on the server.
- Personalised cache headers via `set_personalised_cache_headers` after success.
- Module boundaries hold: the change stays inside `app/search` and the existing ACLs.

## Issues Requiring Decisions

### Critical (Must Decide Before Proceeding)
1. **C1 — Organization items on subdomains never reach the carousel.** In production, an Organization item's page opens at `nazwa.gooo.pl/product/…`, a different "browser box" (origin) from `gooo.pl`. localStorage written there is invisible on the home page, and logout on gooo.pl does not clear it.
   - Options:
     - A. Store the list in a **shared cookie for the whole domain** (`Domain=gooo.pl`, like the login cookie; ~20 × 36 characters ≈ 0.8 KB sent with every request). Recording works on every subdomain, and logout clears it everywhere.
     - B. Keep localStorage and **accept the gap**: the carousel shows only items viewed on the main domain (persons' items). Organization items are missing.
     - C. Record **only on the main domain**, and add DB sync for logged-in users later (out of scope now).
   - Recommendation: **A**. It is the only option where the feature works for Organization items, which make up a large part of the listings. The cookie is not HttpOnly (JS writes it), stays `SameSite=Lax`, and holds only ids. It needs the same `sharedCookieDomain()` helper as `auth/session.ts`. The backend ignores it, because the endpoint still takes `ids=`, so the request stays cache-safe.
   - Plain Polish for the user: „Rzeczy organizacji otwierają się pod adresem nazwa.gooo.pl. Przeglądarka trzyma pamięć osobno dla każdego adresu, więc obejrzane tam rzeczy nie pojawią się na stronie głównej gooo.pl. Możemy trzymać listę w ciasteczku wspólnym dla całej domeny (działa wszędzie, ok. 1 KB) albo zaakceptować, że rzeczy organizacji nie trafią na listę.”

### Important (Should Decide)
1. **I1 — Headings on the logged-in Start page.** Today „Ostatnio dodane” is the page title (h1). A carousel above it would be a subheading (h2) standing before the title.
   - Options: A. Add a hidden page title „Start” (sr-only h1); both sections become h2 (update 3 asserts in `AppPage.test.tsx`). B. Leave the h1 on „Ostatnio dodane” and accept an h2 before the h1. C. Put the carousel right below the „Ostatnio dodane” header (breaks the "very top" decision).
   - Default: **A**. It gives a correct heading order and keeps the visual order the user chose.
2. **I2 — Position on the guest landing page.** „At the very top” could mean above the hero („Rzeczy i spotkania w jednym miejscu” + sign-up buttons).
   - Options: A. Below the hero row and the location card, directly before „Ostatnio dodane rzeczy”. B. Above the hero.
   - Default: **A**. The hero is the h1 and the sign-up entry point; "top of the feed" means first among the lists.
3. **I3 — Session expiry versus logout.** The list is cleared on „Wyloguj”. What happens when the session expires on its own (token expired or rejected)?
   - Options: A. Clear only on an explicit logout (`logout`). B. Clear on logout and on expiry (`resetAuth`/`expireSession` plus the 401 path in `api/client.ts`).
   - Default: **A**. Expiry is not the user's choice, and the 401 path runs `clearSession` directly; clearing there too would spread the change across modules. Note: with A, someone on a shared computer who does not log out leaves the list behind.
4. **I4 — Ids that no longer show (given away, removed, hidden).**
   - Options: A. Leave them; the cap of 20 pushes them out over time. B. Remove the ids missing from a successful response, but only for a logged-in viewer (a guest may not see something that becomes visible after login).
   - Default: **A** (simplest, no risk of wrongly removing an id). B is an easy later step.
5. **I5 — „Wyczyść”: at once or with confirmation; per-card removal?**
   - Options: A. Clear at once, no dialog, no ✕ on cards. B. Confirm with `ConfirmDeleteDialog`. C. Also add a ✕ on each card.
   - Default: **A** (the list is trivial to rebuild, as on OLX).
6. **I6 — Flicker on the landing page.** The section shows only after the page loads in the browser, at the top of the page, so the content below jumps down.
   - Options: A. Accept it (show it only when there are cards). B. Reserve space with a skeleton whenever the store has ids. The server cannot know this, so it only shortens the jump.
   - Default: **A**, plus B for the client-side loading state (skeleton row while fetching, when ids exist).

## Recommendations
- Settle C1 first. It decides the storage module (cookie vs localStorage), and the store API (`recordView`/`clearViewed`/`subscribe`/snapshot) stays the same either way.
- Keep the snapshot cached (stable array), add `getServerSnapshot` → a module-level empty array, and add an `ssrSafety.test.tsx` case for the landing page with the section.
- Record in a `useEffect` keyed on `view.kind` + `item.id`, never during render, and never for the owner, a deleted item, 404 or loginRequired.
- The API function goes in a new `api/recentlyViewed.ts` (not `api/search.ts`, which tests mock with factories). The hook key is a prefix constant + viewer + ids, `enabled: ids.length > 0`.
- Backend tests: order kept, dedupe, >20 → 400, unknown/draft/unlisted/private-for-guest ids skipped, `reserved_until` hidden from guests, exact key set, both cache headers, constant `count_queries` for 1 vs N ids, matrix case.

## Risk Assessment
- **Complexity Risk**: Low-Medium. The store's snapshot stability, cross-tab sync and SSR need care. Option C1-A adds cookie handling (domain, expiry, size).
- **Integration Risk**: Medium. The home page every visitor sees, the SSR landing page, the subdomain origins, the `AuthContext` logout path.
- **Regression Risk**: Low-Medium. The backend is additive and read-only. On the frontend, existing tests (`AppPage`, `LandingPage`, `ItemDetailPage`, `ssrSafety`) must mock the new API module and reset the store; the h1 asserts change under I1-A.
