# Reality Check: „Ostatnio oglądane” carousel

## TL;DR
- Status: **✅ Ready.** The chain works end to end, judged by reading the code. A product view writes the domain cookie (only with Funkcjonalne consent). The carousel on `/home` and `/` reads it, calls `GET /api/public/items`, and its cards link to the item. „Wyczyść”, „Wyloguj” and withdrawing consent all clear the list.
- Tests (not re-run, `skip_test_execution`): Vitest 3094/3094, targeted backend 308/308, mypy/ESLint at baseline, tsc clean.
- No Critical or High gaps. The release condition: ship in the **same web image as the consent task**, because the store imports `features/consent/*` and `lib/documentCookie.ts`, which are still untracked.
- 1 Medium UX gap: if a visitor accepts the cookie box while on a product page, that item is not recorded. 4 Low items follow.

## Key Decisions
- The assessment is based on reading code plus `verification/test-suite-results.md`. No browser run was done. The risky paths (consent gating, duplicate cookies, subdomain domain, 503, empty result) are each covered by a unit or integration test I checked by name.
- Consent off by default is judged **acceptable and discoverable**. The first-visit box names the feature in bold („zapamiętamy **ostatnio oglądane rzeczy**, żeby pokazać je na stronie Start”). „Akceptuję” turns Funkcjonalne on. After „Odrzuć” a guest can still change it from `/cookies` (`CookieSettingsCard`) or from the guest Konto view (`GuestAccountView` → `AccountInfoSection` → `CookieSettingsSheet`).
- The carousel does not say anything when it is hidden for lack of consent. That is intentional (the spec has no empty or teaser state) and is not counted as a gap.

## Open Questions / Risks
- **Coupled release:** `recentlyViewedStore.ts` cannot build without the consent task's files. Both tasks must be committed and deployed together. The architecture.md runbook already makes this a release gate.
- **Ids that are hidden on the server are never removed from the list** (I4, accepted). If every stored id is no longer listed, each home visit shows a skeleton row that then collapses: a brief layout shift, until 20 new views push them out or the visitor uses „Wyczyść”.

---

## 1. Claims vs reality

| Claim (spec) | Reality | Evidence |
|---|---|---|
| R1: records only others' live items, from the response id, in an effect | ✅ | `features/product/ItemPage.tsx:39-43`. `recordId` is set only for `content` && `!is_owner` && `deleted_at == null`. `redirect`, `loginRequired`, `notFound`, `error` and `loading` record nothing. Tests: `ItemDetailPage.test.tsx` ~L1824-1862. |
| Functional consent gate | ✅ (one gap, see G1) | `recordView` returns early without `hasFunctionalConsent()`, and `getSnapshot` reads `""` without consent. Tests: `recentlyViewedStore.test.ts` "records nothing…without functional consent" and "empties the list at once when … withdrawn". |
| R2: newest first, dedupe, cap 20, 90-day renewal, UUID allowlist | ✅ | `recentlyViewedStore.ts` (`parseIds`, `recordView`, `MAX_AGE_SECONDS`), store tests L62-L152 |
| R3: domain-wide cookie, host-only duplicate settled | ✅ | `settleDuplicates()` runs on subscribe, on focus/visibility/consent refresh and before a write, never inside `getSnapshot`. `expireDocumentCookie` expires both the host-only and the domain copy, falling back to the parsed apex. Test at L161. |
| R4: SSR-safe | ✅ | `getServerSnapshot` returns the module-level `EMPTY`, and the module does not touch `document`/`window` at load. `ssrSafety.test.tsx:251` checks the landing page renders without „Ostatnio oglądane”. |
| R5: `GET /api/public/items` | ✅ | `app/search/router/items.py` plus `application/search.py::items_by_ids` (L1001). Ids are deduped. `_items_select` handles visibility and R12. `_product_results` applies the guest redaction. The sort uses `card.id` as a UUID, which matches the `uuid.UUID` request keys, so there is no KeyError. `57014` gives a 503, and cache headers are set after success. 8 backend tests cover order, skips, PRIVATE, reserved, 400s, headers, constant statement count and 503. |
| Invalid or expired token | ✅ | `OptionalPrincipal` never raises, so there is no 401. The frontend `api` 401 handler therefore cannot log the user out on this read. |
| R6/R7: section and its states | ✅ | `RecentlyViewedSection.tsx` plus `resolveRecentlyViewedView` in the M1 order. No ids means no request (`enabled: ids.length > 0`). An error or an empty result hides the section. 503 is not retried. |
| R8: placement | ✅ | `HomeFeed.tsx:134-135`: `[top/location] → <RecentlyViewedSection/> → items → afterItems → events`. On the panel the top slot is null, so the carousel comes first on `/home`. |
| Card links | ✅ | `SearchResultCard` → `ItemCard` `Link to={result.href}` through the routing facade, the same path as search results, so Organization items resolve the same way they do in search. |
| R10: „Wyloguj” clears, session expiry does not | ✅ | `AuthContext.tsx:180-186` calls `clearRecentlyViewed()` after `resetAuth()` on any host, before navigating away. `auth.test.tsx` ~L563-582. |
| Consent withdrawn | ✅ | `saveConsent` with functional off expires `recently_viewed`, and the store refreshes on `subscribeConsent` (same page, BroadcastChannel to other tabs, visibilitychange on other subdomains). |
| Subdomain hosts | ✅ | The cookie and the consent cookie both use `sharedCookieDomain()`, so a view recorded on `<slug>.gooo.pl` shows on the apex `/home`. A tab already open on the other host updates on focus or visibilitychange (cookies fire no event; accepted). |

## 2. Gaps

### Medium
**G1. The item open when consent is given is not recorded.**
- Claim: the coordination note says to use `useCookieConsent().functional` in React.
- Reality: `ItemPage` keys its effect only on `recordId`. A first-time visitor who lands on a product page from a shared link, which is the typical first visit, sees the cookie box there. If they tap „Akceptuję”, `recordId` does not change, the effect does not run again, and that item is never recorded. Their first visit to `/` then shows no carousel, even though they agreed to the feature on the item they wanted to come back to.
- Impact: the feature looks broken on its most likely first use. Small fix.

### Low
- **G2. Duplicate cookies with subdomains switched off:** `settleDuplicates` acts only when `sharedCookieDomain()` is set. A leftover domain copy beside a host-only copy means `readEntries()[0]` wins by creation order. This only happens after toggling the setting, and „Wyczyść” or „Wyloguj” clears both copies. Accept.
- **G3. Hidden-only list:** a skeleton row that then collapses on every home visit (see Risks). Accepted by spec I4.
- **G4. No page-level test of carousel placement:** `LandingPage.test.tsx`/`AppPage.test.tsx` mock `getItemsByIds` but never assert that the section renders above „Ostatnio dodane”. Placement is verified only by reading `HomeFeed.tsx`.
- **G5. Pragmatic-review leftovers:** the dead `export { sharedCookieDomain }` in `auth/session.ts:3` (architecture.md L679 still describes it as a re-export "until that task imports it from `lib/` directly", which has already happened) and the unused `refetch` in the hook.

## 3. Integration points
- **Backend:** the PUBLIC matrix row covers the path (matrix test added). Module boundaries are unchanged. No migration and no new ACL. The query param form `?ids=a&ids=b` matches `URLSearchParams.append` in `api/recentlyViewed.ts`.
- **Cache:** `set_personalised_cache_headers` gives `private, no-store` for a logged-in viewer and `s-maxage=60` plus `Vary: Authorization, Cookie` for a guest. The `recently_viewed` cookie is part of `Cookie`, so shared caches vary on it anyway.
- **Consent task:** the shared helpers (`lib/documentCookie.ts`, `RECENTLY_VIEWED_COOKIE`, `hasFunctionalConsent`, `subscribeConsent`) are used as agreed. The `/cookies` text matches the behaviour: up to 20 items, 90 days, the whole domain, cleared by „Wyczyść” and on logout, not stored on the server.

## 4. Functional completeness
About **95%**. All 10 core requirements are met and the error paths are covered (400, 503, hidden/empty, invalid token, consent withdrawn, duplicate cookies). The missing part is G1.

## 5. Pragmatic action plan

| # | Task | Success criteria | Priority | Effort |
|---|---|---|---|---|
| 1 | Ship together with the consent task in one commit set and one web image | Both tasks' untracked files are committed together; `npm run build` passes on the combined tree | Critical (release gate) | — |
| 2 | G1: re-run the record effect when consent turns on. In `ItemPage`, read `useCookieConsent().functional` and add it to the effect deps, e.g. `useEffect(() => { if (recordId && functional) recordView(recordId) }, [recordId, functional])` | New `ItemDetailPage` test: no consent → no cookie; then `saveConsent({functional: true})` on the same page → `recently_viewed=<id>` | Medium | 20 min |
| 3 | G5: delete `export { sharedCookieDomain }` from `auth/session.ts` and update architecture.md L679; drop the unused `refetch` if it is still unused | tsc and ESLint clean, no import errors | Low | 5 min |
| 4 | G4 (optional): one `LandingPage` or `AppPage` test with consent and a stored id, asserting the h2 „Ostatnio oglądane” comes before „Ostatnio dodane” | Test passes | Low | 20 min |

## 6. Verdict
**✅ Complete.** The feature does what the user asked: guests and logged-in users get their recently opened items, including Organization items from subdomains, at the top of the home page. The error paths fail quietly, and clearing works everywhere. G1 is worth fixing before release, because it hits the most typical first visit, but it does not block the release. The release has to go out together with the consent task.
