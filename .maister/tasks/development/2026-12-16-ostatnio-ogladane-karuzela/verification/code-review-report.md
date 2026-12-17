# Code Review Report

## TL;DR
- No critical issues. The backend reuses the search's own visibility predicate (`items_visible_to` + listed-only base), so PRIVATE, draft, unlisted, deleted and unknown ids are dropped the same way. No 404 versus 200 difference lets a caller probe which ids exist.
- Statement count is constant (SET LOCAL + viewer + 1 select + organizations + photos, at most 5), and the cache headers follow `set_personalised_cache_headers`. A 503 carries no cache headers.
- Warning 1: the cookie history is cleared only by an explicit logout. A token rejected with 401 or a cookie that simply expires leaves the previous account's history for the next person on the device.
- Warning 2: the strip hides its scrollbar and has no arrows, so a desktop mouse user without a touchpad cannot easily reach cards beyond the first few.

**Date**: 2026-12-16
**Path**: task changes (see Scope)
**Scope**: all
**Status**: ⚠️ Issues Found

## Key Decisions
- The review treats "the history is kept across logins until an explicit logout or a consent withdrawal" as a design question, not a defect. It is filed as a warning because the only clearing hook is `logout()`.
- The viewer username in the query key is extra protection. The real protection is the full page load after every session change, which drops the QueryClient.
- Tests run: vitest `recentlyViewedStore`, `useRecentlyViewedItems`, `RecentlyViewedSection`, `LandingPage` and `ItemDetailPage` all passed (108 tests). Backend pytest was not run, because it needs Docker or testcontainers.

## Summary
- **Critical**: 0 issues
- **Warnings**: 2 issues
- **Info**: 5 issues

## Critical Issues
None.

## Warnings

### W1. The history survives a session that ends without `logout()` (privacy on shared devices)
- **Location**: `src/frontend/src/auth/AuthContext.tsx:182` (the only `clearRecentlyViewed()` call); `src/frontend/src/api/client.ts:48-50` (the 401 path calls `clearSession()` only)
- **Description**: The list is cleared on explicit logout and on consent withdrawal. It is not cleared when the token is rejected (401: expired or revoked JWT). It is also not cleared when the `auth_token` cookie expires through its Max-Age (the JWT `exp`). Then the next visitor, a guest or a different account after `/login`, sees "Ostatnio oglądane" built from the previous person's views. The server filters the cards by the *new* viewer's visibility, so no PRIVATE item leaks. What leaks is the fact that the previous person viewed those listed items.
- **Recommendation**: Call `clearRecentlyViewed()` next to `clearSession()` in the 401 branch of `api/client.ts`. Alternatively, call it from `clearSession()` itself, which keeps the two in lockstep (watch for the import direction, `auth` → `features/home`; a small leaf module avoids a cycle). Another option is to store the owning account (e.g. the `sub` hash) next to the ids and drop the list on a mismatch at login. If keeping the history across expiry is intended, write that down as an accepted risk in the spec.
- **Fixable**: true

### W2. Horizontal strip hides its scrollbar and offers no other pointer control
- **Location**: `src/frontend/src/features/home/RecentlyViewedSection.tsx:13-14` (`[scrollbar-width:none]`, `overflow-x-auto`)
- **Description**: The strip holds up to 20 cards. A desktop user with a plain mouse wheel has no visible scrollbar and no previous/next buttons, so only Shift+wheel or keyboard Tab reaches the cards past the first 4–5. Keyboard users are fine, because focusing a link scrolls it into view. The phone works by swiping.
- **Recommendation**: Keep a thin scrollbar from `md:` up (e.g. `md:[scrollbar-width:thin]`). Alternatively, add `aria-controls` previous/next buttons that call `scrollBy`.
- **Fixable**: true

## Informational

### I1. The list cookie is sent with every request
- **Location**: `src/frontend/src/features/home/recentlyViewedStore.ts:88`
- **Description**: `recently_viewed` (up to about 740 bytes: 20 UUIDs) is sent with every request to `web`, nginx and the backend, and also to every Organization subdomain. Only the client reads it. This is a deliberate trade for sharing the list across subdomains, and it is behind functional consent. It adds header weight, and the browsing history reaches the server even though the server never uses it.
- **Suggestion**: Keep the cookie, but say in the cookie policy that the server does not read or log it. Make sure no access log includes `$http_cookie`.

### I2. Viewer key flips while the username resolves
- **Location**: `src/frontend/src/features/home/RecentlyViewedSection.tsx:22-25`; `src/frontend/src/hooks/useRecentlyViewedItems.ts:28-33`
- **Description**: `viewer = token ? username : null`. `username` comes from the JWT claims and is usually set together with the token, so in practice this is fine. If `username` ever lagged behind the token, a Bearer-personalised response would be cached under the `viewer: null` key, and the key change would also show a skeleton flash. A full page load follows every session change, so no data crosses accounts.
- **Suggestion**: None needed. Optionally, key on `token ? username ?? "pending" : null`.

### I3. Redundant list label
- **Location**: `src/frontend/src/features/home/RecentlyViewedSection.tsx:46`
- **Description**: `<ul aria-label="Ostatnio oglądane">` repeats the name of the section that contains it (`aria-labelledby` → h2). Screen readers announce the title twice.
- **Suggestion**: Drop the `aria-label`, or use `aria-labelledby={HEADING_ID}` on the `ul` only.

### I4. Records items the server will never return
- **Location**: `src/frontend/src/features/product/ItemPage.tsx:39-43`
- **Description**: A logged-in user can open other people's DRAFT or unlisted items, which are readable by design, and they are recorded too. The server skips them, so they only take slots in the 20-id cap, and the skeleton row can show more tiles than the cards that arrive.
- **Suggestion**: Optionally record only listed items (if `ItemDetail` exposes `listing_status`), or accept this as it is.

### I5. Timeout message constant name
- **Location**: `src/backend/app/search/application/search.py:105`
- **Description**: `ITEMS_TIMED_OUT_MESSAGE` lives in the general search module but is specific to "ostatnio oglądane". The frontend hides the section on any error, so the message never reaches users.
- **Suggestion**: Rename it to `RECENTLY_VIEWED_TIMED_OUT_MESSAGE` for clarity (optional).

## Verified as correct (no finding)
- **Visibility and probing**: `items_by_ids` (`search.py:1001-1035`) applies `_items_select(None, viewer, ALL, …)`, i.e. the same `items_visible_to` + `listed_items_with_product_select` base as the search, plus `IN (requested)`. Unknown and hidden ids are both silently skipped, so there is no existence oracle. Tests cover guest, stranger, member, owner and counterparty, and draft, unlisted and soft-deleted rows.
- **Guest card redaction**: `_product_results(..., guest=viewer is None)` hides `reserved_until` from guests (tested).
- **Input bounds**: `Query(min_length=1, max_length=20)` with UUID typing gives a 400 for a missing, invalid or over-long `ids` (tested). Duplicates are removed with `dict.fromkeys`. Request order is restored in memory.
- **Cache headers**: `set_personalised_cache_headers` runs after a successful service call. Anonymous responses get `public, s-maxage=60`, logged-in ones `private, no-store`, both with `Vary: Authorization, Cookie`. A 503 is raised before the headers are set (tested).
- **Statement budget**: The count is constant for 1 or 4 cards and at most 5 (tested). The per-row correlated `newest_open_reservation_starts_at` is bounded by 20 rows.
- **Authorization matrix**: `/api/public/items` resolves to the PUBLIC `GET ^/api/public/.*$` row (test added). The route does not clash with `/api/public/items/{id}/details|actions`.
- **Cookie attributes**: `Path=/; SameSite=Lax`, `Secure` on https, the Domain shared only when subdomains are on, Max-Age 90 days. Ids are validated against a UUID pattern on read and write, and capped at 20. Expiry clears both the host-only copy and the domain copy. Consent withdrawal expires the cookie (`consentStore.ts:71`), and both read and record check `hasFunctionalConsent()`.
- **SSR safety**: `useSyncExternalStore` has a `getServerSnapshot` that returns a stable `EMPTY`. Cookie writes happen only in `subscribe` and effects, never during render. `recordView` runs in a `useEffect`.
- **Cross-account cached data**: `placeholderData` keeps the previous cards only when the previous key's `viewer` matches.
- **View state**: `resolveRecentlyViewedView` is a pure, `it.each`-tested function in `homeFeedViewState.ts`, and the component only `switch`es on `view.kind`, as `components.md` requires.
- **Headings**: The panel home gains an sr-only `<h1>Start</h1>`, so all home sections are h2 and the outline stays valid. The landing hero keeps its own h1.
- **Hook shape**: `data` has a stable empty fallback, `loading = isPending`, `error: string | null` and `refetch(): Promise<void>`, as `data-fetching.md` requires. A 503 is not retried.

## Metrics
- Max function length: about 35 lines (`items_by_ids` backend; `RecentlyViewedSection`)
- Max nesting depth: 3 levels
- Potential vulnerabilities: 0 (1 privacy warning)
- N+1 query risks: 0

## Prioritized Recommendations
1. W1: also clear the list in the 401 / session-expiry path, or bind it to the account. Otherwise, document keeping it as an accepted risk.
2. W2: show a thin scrollbar from `md:` up, or add previous/next buttons.
3. I3: remove the duplicate `aria-label` on the strip `ul`.
4. I1 and I4: optional follow-ups (cookie-policy wording, record only listed items).
