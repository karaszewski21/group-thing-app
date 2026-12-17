# Spec Audit — „Ostatnio oglądane” carousel (pre-implementation)

## TL;DR
Verdict: **pass-with-concerns** (Mostly Compliant). The spec can be built as written. Its claims about the code check out: the line references, helper names, matrix row, route paths, the cookie-domain helper and the logout path all match. It is consistent with the user decisions C1 and I1–I6 and with the three mockups.
Findings: 0 critical, 0 high, 3 medium, 9 low. The medium ones are small gaps to settle before planning: what the view-state resolver checks first, how far the statement count is really constant, and a typing mismatch on `_product_results`.

## Key Decisions
- Medium was used for gaps that would lead to a wrong test or a type error during implementation, not to a product defect. Low was used for wording, stale counts and polish.
- No finding was raised against decisions the user made explicitly: the cookie storage (C1), no change to `/privacy`, clearing only on „Wyloguj” (I3), no pruning (I4), and hiding the section on an error.
- The phase-1 note in `clarifications.md` („w AuthContext logout/resetAuth”) was replaced by I3 in `scope-clarifications.md`. The spec follows I3: `logout` only, not `resetAuth`/`expireSession`. That is correct.

## Open Questions / Risks
- When ids exist but the query is disabled or showing placeholder data, which state does the section show? See M1. The resolver order needs to be stated.
- If a host-only copy and a domain copy of the cookie both exist, which one is read? See L4.
- `recently_viewed` is a new cookie that is not strictly necessary, and `/privacy` stays unchanged. That is the user's decision. It remains an ePrivacy/consent risk for the owner to accept.

---

## Verified claims (evidence)

| Spec claim | Evidence | Result |
|---|---|---|
| `_items_select` at L275, `_product_results` at L362, `search` at L966, `STATEMENT_TIMEOUT`/`QUERY_CANCELED` at L102–103 | `src/backend/app/search/application/search.py:275`, `:362`, `:966`, `:102-103` | OK |
| `_items_select(None, viewer, ALL, SearchFilters(), None, page_columns=True)` gives visibility plus listed-only (R12) plus the card columns | `search.py:293-299` (`listed_items_with_product_select` join + `items_visible_to`), `:327-354` | OK. `.where(preference.item_id.in_(ids))` after `order_by` is valid |
| `_product_results` hides `reserved_until` from guests and makes 2 batched lookups | `search.py:362-404` (`reserved_until=... if row.reserved and not guest`) | OK |
| Viewer comes from `users_acl.find_party_id_by_principal`; no profile means a guest | `search.py:983-986`, `app/users/service.py:110` | OK |
| 503 template | `search.py:994-997` (`ServiceUnavailableException`) | OK |
| Precedent for a repeated UUID query parameter | `app/groups/router/terms.py:147-150` (`/api/needed-items`, bare `list[...]`) | OK (the spec cites L149, the decorator is at L147) |
| `RequestValidationError` → 400 | `app/core/errors.py:130-137`, `:188` | OK |
| Matrix row `GET ^/api/public/.*$` is PUBLIC (L60) | `app/core/authorization_matrix.py:60` | OK |
| Matrix test to extend | `tests/test_authorization_matrix.py:810` `test_resolveRequirement_itemsPageReadRoutes_resolveToPublic` | OK |
| No clash with `/api/public/items/{id}/details|actions` | `app/inventory/router.py:191`, `app/groups/router/item_actions.py:24`. No other `/api/public/items` route | OK |
| `main.py` imports a single `router` from `app.search.router` | `app/main.py:73`, `:445`; `app/search/router/__init__.py` | OK. `__init__` must combine the routers |
| Module boundaries | `tests/test_module_boundaries.py:37` (`MODULES = ("pages","search","wants")`); the change stays inside `app/search` | OK |
| Test helpers | `tests/test_search_api.py:24-25`, `tests/conftest.py:117,195`, `tests/test_event_item_reservations.py:47`, `tests/test_membership_characterisation.py:40`, `tests/test_term_item_listings.py:71,119` | OK |
| `sharedCookieDomain()` is private, and `setSession`/`clearSession` follow the host-only-then-domain rule | `src/frontend/src/auth/session.ts:80-114` | OK |
| `logout` = `resetAuth()` + full navigation; `expireSession: resetAuth`; `AuthContext` already imports `features/analytics/visit` | `auth/AuthContext.tsx:6`, `:80-84`, `:178-183`, `:196` | OK. All „Wyloguj” buttons go through it (`AdminNav.tsx:139`, `AccountView.tsx:132` via `AppDataContext.tsx:94`) |
| The `HomeFeed` `lead` prop is used only by the panel; `SECTION_TITLE`/`SECTION_LINK` at L23–24 | `features/home/HomeFeed.tsx:23-24`, `:118`, `:194` | OK |
| `HomeView` renders `HomeFeed panel` and has no h1 of its own | `features/panel/HomeView.tsx`. No `<h1` in `components/layout` | OK |
| Landing uses `HomeFeed top={heroRow}`, and the hero holds the page's h1 | `features/landing/LandingPage.tsx:54`, `:81`, `:98` | OK |
| `AppPage.test.tsx` L789, L819, L3142 assert `level: 1, "Ostatnio dodane"` | `src/frontend/src/test/AppPage.test.tsx:789`, `:819`, `:3142` | OK. No other test pins these levels |
| `ItemPage` `content` view has `item.id`, `is_owner`, `deleted_at`; the hooks run before the `switch` | `features/product/ItemPage.tsx:21-43`, `api/items.ts` (`id`, `is_owner`, `deleted_at`) | OK |
| `ProductSearchResult` at `api/search.ts` L41; `SearchResultCard` → `ItemCard` (`h-full`) | `api/search.ts:41`, `features/search/SearchResultCard.tsx`, `components/shared/ItemCard.tsx:84` | OK |
| `useSearch` template (viewer in the key, no retry on 503, `placeholderData` per viewer) | `hooks/useSearch.ts` | OK |
| Store pattern precedents | `components/shared/openSheets.ts`, `components/layout/pending/snoozeStore.ts` | OK |
| No nginx `proxy_cache`, so `Vary: Cookie` loses no cache hits | `src/frontend/nginx/locations.conf` has no `proxy_cache` | OK |

## Findings

### Critical
None.

### High
None.

### Medium

**M1 — The view-state resolver's check order is unspecified for disabled and placeholder queries**
- Spec reference: Technical Approach steps 3–4 (`enabled: ids.length > 0`, `placeholderData` kept for the same viewer, `loading` from the app-shaped return); R7.
- Evidence: under the data-fetching standard, `loading = isPending`. In TanStack Query v5, a disabled query with no cache entry is `pending`, so `loading` is true. After „Wyczyść”, the key changes to `ids: []`, and `placeholderData` for the same viewer can still return the previous cards (`hooks/useSearch.ts` uses the same pattern). If the resolver tests `data`/`loading` before `ids`, the section stays visible after „Wyczyść”, or shows a skeleton forever when the list is empty.
- Category: Ambiguous. Severity: Medium. It would cause a visible bug in the main clear flow.
- Fix: state the order in `resolveRecentlyViewedView`: `ids.length === 0` → hidden; then `error` → hidden; then `data.length > 0` → results; then `loading` → loading; otherwise hidden. Add `it.each` rows for these cases: `ids: []` with `loading: true`; `ids: []` with old `data`; `error` with placeholder data; an empty `data` array. This also covers the standard's stale and refresh-error rows.

**M2 — The statement count is constant only when at least one card comes back**
- Spec reference: R5 („The statement count is constant whatever the number of ids”); Technical Approach („The count is the same for 1 and 20 ids”).
- Evidence: `organizations.service.get_own_organizations_by_party_ids` returns early on an empty set (`app/organizations/service.py:126-127`), and so does `product.service.first_approved_photo_by_product` (`app/product/service.py:363-364`). The photo lookup is skipped when `storage is None` (`search.py:370-374`). The viewer lookup runs only when there is a principal. So a request whose ids are all unknown makes fewer statements than one whose ids resolve.
- Category: Ambiguous. Severity: Medium. It could produce a flaky or wrong `count_queries` test.
- Fix: write the rule as „constant for a given viewer kind and storage, whenever at least one card is returned (at most 5 statements; fewer when nothing matches)”. In the test, compare 1 visible id with N visible ids, with the same viewer and the same storage override.

**M3 — Return type `list[ProductResult]` does not match `_product_results`**
- Spec reference: New Components (`items_by_ids(...) -> list[ProductResult]`); Key Decisions (`response_model=list[ProductResult]`).
- Evidence: `_product_results` is declared `-> list[SearchResult]` (`search.py:362-364`). `SearchResult` is an `Annotated` union (`app/search/schemas.py:102-105`). `list` is invariant, so returning it as `list[ProductResult]` is a mypy error. The success criteria require no new mypy findings.
- Category: Unimplementable as written (small). Severity: Medium, because it blocks the mypy criterion.
- Fix: pick one in the spec. (a) Narrow the list (`[r for r in results if isinstance(r, ProductResult)]`). (b) Change `_product_results` to return `list[ProductResult]`, which is still assignable where `search_items` builds `SearchPage.items` once widened, so check that call. (c) Type the wrapper and the route as `list[SearchResult]`. (b) is the cleanest.

### Low

**L1 — The skeleton row's tile count is ambiguous.** R7 says „up to 6 tiles”, while the mockup `stan-adowania-szkielet-kart.html` always shows 6. Fix: state `min(ids.length, 6)` or always 6.

**L2 — The bare `HomeFeed` case (R8, third bullet) has no caller.** `HomeFeed` is used only by `LandingPage` (with `top`) and `HomeView` (`panel`). The `/home` route's `HomeFeedSkeleton` (`app/(public)/(panel)/home/loading.tsx`, `features/home/HomeSkeleton.tsx`) does not change, so `/home` also gets the one-step layout shift when the section appears. I6 accepts that shift, but the spec names only the landing page. Fix: mention `/home` in the layout-shift risk. Optionally drop the bare-feed bullet, or keep it as a rule.

**L3 — Focus rings may be clipped in the scroll strip.** A horizontal `overflow-x-auto` strip also clips on the vertical axis, so the card links' `focus-visible` outline can be cut off. The `ScenePicker.tsx:351` precedent adds `pt-1 pb-2` for this. Fix: give the strip a little vertical padding, or `py-1`.

**L4 — No read rule for duplicate cookie entries.** If both a host-only and a domain `recently_viewed` cookie exist, `document.cookie` holds both, which can happen after subdomains were toggled. R3 handles this only on write. `auth/session.ts:69-76` already treats this case for `auth_token`. Fix: say that the store reads the first entry (as `readCookieToken` does), and that `recordView` expires the host-only copy, so the next write settles it. Add a test with two entries.

**L5 — „Wyczyść” has a small tap target.** `SECTION_LINK` has no minimum height, so the 14 px text gives a hit area of about 20 px. That is fine for a link next to a heading, but small for a destructive action on a phone. Fix (optional): keep the look and add `min-h-10 px-1` or similar. The mockup allows it.

**L6 — Inaccurate claim about `SearchSkeleton.tsx`.** The spec says exporting `ItemTileSkeleton` keeps the module „exporting only components”. In fact it already exports constants (`SEARCH_PAGE_CLASS`, `ITEM_GRID_CLASS`, `MEETING_GRID_CLASS` at `features/search/SearchSkeleton.tsx:5-9`). This has no impact. Fix: drop the parenthetical.

**L7 — Inaccurate count of factory mocks.** The spec says `api/search.ts` is factory-mocked in 3 test files. `grep 'vi.mock("../api/search"'` finds 5. The conclusion (a separate `api/recentlyViewed.ts`) still stands, and the higher count supports it. Fix: correct the number.

**L8 — Where the sr-only h1 goes relative to `VerifyEmailBanner`.** „First in `HomeView`” puts the h1 before the banner (`HomeView.tsx:61-69`), but the carousel sits inside `HomeFeed`, after the banner. That matches „the top of the feed”, but the user's „na samej górze” could be read as above the banner. Fix: state explicitly that the banner stays above the carousel.

**L9 — Test-setup wording.** „Tests rendering `HomeFeed`/`ItemPage` mock `../api/recentlyViewed`”: `ItemPage` only records and never fetches, so the mock there is unnecessary. `LandingPage.test.tsx` mocks `../auth/AuthContext` entirely (`:14`), which is fine because the store does not import it. Fix: require the mock only where `HomeFeed` renders. Keep the cookie clear in `beforeEach` for all of them, since jsdom cookies persist within a file.

## Clarification Needed
1. M1: confirm the resolver order (empty ids first, then error, then data, then loading).
2. M3: which typing route to take (preferably narrow `_product_results` to `list[ProductResult]`).
3. L1: always 6 skeleton tiles, or `min(ids, 6)`?
4. L8: does the e-mail verification banner stay above the carousel on `/home`?

## Extra Features
None. The spec adds nothing beyond the requirements. The architecture.md entry is a documentation duty under the conventions standard.

## Consistency with requirements, decisions, mockups and standards
- **Requirements 1–6:** each is covered (R1–R10). Nothing was dropped.
- **C1, I1–I6, phase 5:** all reflected. The cookie is on the apex domain with a 90-day renewed Max-Age; the h1 „Start” is sr-only; the guest landing places the carousel under the hero and the location card; clearing happens only on „Wyloguj”; no pruning; immediate „Wyczyść”; skeleton while loading; recording only on someone else's item when it opens successfully; reserved items shown as in search.
- **Mockups:** the headings (h1 „Start” sr-only, h2 „Ostatnio oglądane”/„Ostatnio dodane”/„Spotkania”), `aria-labelledby`, `aria-label` on the strip, snap-x mandatory, the skeleton and the order all match the spec.
- **Standards:**
  - `api.md`, `security.md` (PUBLIC row plus personalised cache headers) and `queries.md` (one batched select, `SET LOCAL`): met.
  - `components.md`: the view state is met. The `.ts` class module meets the components-only rule. The `useSyncExternalStore` with `getServerSnapshot` is met.
  - `data-fetching.md`: met, subject to M1.
  - `backend-testing.md`: met, subject to M2.
  - `minimal-implementation.md`: met.

## Recommendations
1. Before planning, add the resolver order and its table rows to the spec (M1).
2. Reword the statement-count rule and its test (M2).
3. Choose the typing approach for `_product_results` (M3).
4. Fold L1–L9 into the plan as small notes. None of them blocks implementation.
