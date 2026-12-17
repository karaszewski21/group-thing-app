# Production Readiness Report: „Ostatnio oglądane” carousel

**Date**: 2026-12-16
**Path**: `.maister/tasks/development/2026-12-16-ostatnio-ogladane-karuzela` (backend `app/search/router/items.py`, `app/search/application/search.py::items_by_ids`; frontend `features/home/recentlyViewedStore.ts`, `RecentlyViewedSection.tsx`, `hooks/useRecentlyViewedItems.ts`, `api/recentlyViewed.ts`; nginx `src/frontend/nginx/locations.conf`, `deploy/host-nginx-gooo.pl.conf`)
**Target**: production (gooo.pl + Organization subdomains, host nginx (TLS) → stack nginx → `web` / `backend`)
**Status**: With Concerns

## TL;DR
- **Carousel code: GO with mitigations.** It has no blockers of its own: no migration, no new env var, a bounded read (≤20 ids, ≤5 statements, 3 s timeout → 503), safe cache headers, a consent-gated cookie of ~0.75 KB.
- **Release: NO-GO for now.** The carousel ships in one web image with the cookie-consent task, and that task's gates are still open: 10 `[PLACEHOLDER]`s remain in the legal views, the lawyer review is pending, and both tasks are uncommitted.
- Main concern: `GET /api/public/items` has no nginx rate limit, while the comparable public reads `/api/public/search` and `/api/categories` sit in the `public_reads` zone. The fix is about 6 lines in `locations.conf`.
- The runbook has no smoke step or rollback note specific to the carousel. Rollback is a plain image retag in either order, with no data changes.

## Key Decisions
- **The carousel is judged on its own merits, and the release on its gates.** The coupled consent-task gates are counted as release blockers. They are not counted as defects in the carousel.
- **No nginx proxy cache exists**, in either the host vhost or the stack nginx. So `public, max-age=0, s-maxage=60` for guests has no effect in production today, and nothing personalised can be cached. `private, no-store` is sent for logged-in users, with `Vary: Authorization, Cookie`.
- **The missing rate limit is a concern, not a blocker.** The read is bounded (≤20 UUIDs, one select, ≤5 statements, `SET LOCAL statement_timeout = '3s'`). The other public reads under `/api/public/*` are also unlimited, apart from search.
- **Header size checked by arithmetic.** `recently_viewed` holds at most 20×36 + 19 = 739 bytes. Adding `auth_token`, `gooo_consent` (about 30 B) and `aj_google_nonce` (only on its path) keeps the Cookie header well under 3 KB. The limits are nginx 8 KB per header line (default `large_client_header_buffers`), Node/Next 16 KB and uvicorn/h11 16 KB. The query string of 20 ids is about 820 characters. No risk.

## Open Questions / Risks
- **Release gate (consent runbook step 1, `architecture.md` around line 1336).** The consent task's step 3 (placeholders) and step 4 (lawyer review) must be finished before the carousel can ship. Today `CookiePolicyView.tsx` (2×), `TermsOfServiceView.tsx` (7×) and `PrivacyView.tsx` (1×) still contain placeholders.
- **Logs can hold viewed item ids.** The uvicorn access log records `/api/public/items?ids=…`; `access_log.py` redacts only tokens. The client address in that log is the stack nginx container, not the visitor. The stack nginx logs `$uri` without the query. `/cookies` says the list is "not stored on the server", and log retention arguably contradicts that. The owner should decide whether this is acceptable or whether `ids=` should be redacted like `token=`.
- **Future CDN.** If a CDN or shared cache is ever added, `Vary: Cookie` combined with a per-visitor `recently_viewed` cookie makes guest responses effectively uncacheable. This is harmless, but `s-maxage=60` would buy nothing. No action needed now.

## Executive Summary
- **Recommendation**: GO WITH MITIGATIONS for the carousel code. **NO-GO for the production release** until the coupled consent-task gates close.
- **Overall Readiness**: 86%
- **Deployment Risk**: Low (carousel), Medium (coupled release, because of legal-text gates and a larger web change)
- **Blockers**: 1 (release-coupling gate, external to this task's code). **Concerns**: 3. **Recommendations**: 3.

## Category Breakdown
| Category | Score | Status |
|----------|-------|--------|
| Configuration | 100% | No new env var, no new config; cookie domain from the existing `APP_PUBLIC_BASE_URL` rule (`sharedCookieDomain()`) |
| Monitoring | 80% | 503 path with a Polish message; no new metrics (same as the rest of the app); uvicorn access log covers the route |
| Resilience | 95% | Timeout → 503; no retry on 503 or 4xx; a read error hides the section silently; SSR-safe store |
| Performance | 80% | Constant statements (test-pinned); no nginx rate limit on the new public route |
| Security | 90% | PUBLIC via the existing matrix row; visibility reuses `_items_select` (R1–R12); guest redaction of `reserved_until`; cookie validated on read (UUID allowlist); consent-gated write |
| Deployment | 70% | No migration; safe in either deploy order; coupled release gate open; no carousel-specific smoke step |

## Detailed Findings

### Configuration
- No new environment variable, compose change or nginx change is required.
- Cookie attributes come from `lib/documentCookie.ts::writeDocumentCookie`: `Path=/; SameSite=Lax; Max-Age=7776000`, plus `Secure` when `location.protocol === "https:"`. With subdomains on, `Domain=<apex>` is taken from `sharedCookieDomain()` (`browserPublicHost().config.cookieDomain`).
- Behind the host vhost, the page itself is served over https, so `Secure` is set correctly. The cookie is not HttpOnly by design, because it is written by JS and the backend never reads it.

### Cookie on the apex domain (subdomain behaviour)
- With `Domain=gooo.pl`, one list is shared by the apex and every `<slug>.gooo.pl` (this fixes C1 from the gap analysis). Duplicate host-only and domain copies are settled outside render (`settleDuplicates`), mirroring `auth/session.ts`.
- `clearRecentlyViewed` → `expireDocumentCookie` expires both the host-only and the domain copy, using the parsed apex even when subdomains are off. Logout and „Wyczyść” therefore work after a subdomain toggle.
- The cookie goes to every host under `gooo.pl`, so the existing subdomain runbook rule applies: no third-party HTTP(S) host under the domain. It already applies to `auth_token`, so no new exposure is added.
- **Consent gate.** `recordView` returns early without `hasFunctionalConsent()`. `getSnapshot` reads the cookie only with consent. The store re-reads on `subscribeConsent`. `saveConsent({functional:false})` expires both copies. `clearRecentlyViewed` works without consent, which is correct for logout and „Wyczyść”.

### Monitoring and observability
- A 503 (`57014`) carries a Polish message. Other database errors propagate as 500 through the existing handler. There is no new log line or metric; this matches the project norm (no metrics stack).
- No analytics event is emitted, as intended.

### Resilience
- `items_by_ids` runs `SET LOCAL statement_timeout = '3s'` first, so both the viewer lookup and the select are covered. `QUERY_CANCELED` → `ServiceUnavailableException`. Test: `test_itemsByIds_statementTimeout_returns503WithoutCacheHeaders`.
- Frontend: no retry on 503, none on 4xx (`shouldRetry`), and up to 2 retries on network or other 5xx errors. Any error resolves to the `hidden` view, so the home page is never broken by this section.
- **Deploy order is safe both ways.** Web ahead of backend: `/api/public/items` falls to `/api/` → backend JSON 404 → no retry → section hidden. Backend ahead of web: the route is unused.

### Performance
- One batched select whatever the number of ids. The statement count is the same for 1 and 20 cards (≤5), pinned by `test_itemsByIds_statementCount_sameForOneAndManyCards`. Ids are capped server-side (`min_length=1, max_length=20` → 400).
- Request volume: one read per home render with a non-empty list, plus TanStack's default refetch on window focus (`staleTime` 0). This is cheap and only for visitors who consented and have viewed items.
- **Rate limiting (concern).** The route goes through `location /api/` with no `limit_req`. The project's pattern for anonymous reads with real DB cost is the `public_reads` zone (5 r/s, burst 20).

### Security
- Authorization: `GET ^/api/public/.*$` PUBLIC row; the `test_authorization_matrix.py` changes passed.
- Visibility uses the search base: listed-only, PRIVATE only for members, owners and counterparties. Tests cover unknown, draft, unlisted, deleted and private ids.
- Cache headers: `set_personalised_cache_headers` is called only after success. Errors carry no cache header (tested).
- Invalid or expired token → anonymous (`OptionalPrincipal`). The frontend keys the cache by viewer, so one account's cards never show for another.
- Cookie contents are never trusted: they are parsed by a UUID allowlist on the frontend and re-validated as `uuid.UUID` on the backend.

### Deployment
- No DB migration and no `alembic` step. Image-only rollback is safe.
- **Rollback.** Retag `gooo-*:previous` → `:latest` (consent runbook step 7); this also rolls back the consent task. Visitors' `recently_viewed` cookies stay, ignored by the old web, and expire within 90 days. No server data to clean up.
- Coupling: the consent runbook step 1 makes "same web image" a release gate in both directions. The carousel imports `features/consent/*` and `lib/documentCookie.ts`, so the code dependency enforces it too: the carousel cannot be built without the consent task.
- Tests: Vitest 3094/3094, backend targeted 308/308, mypy, ESLint and tsc at their baselines (`verification/test-suite-results.md`). The full backend run had 1 known pre-existing failure, in the migration-0053 test.

## Blockers (Must Fix before the production release)
1. **Coupled release gate not yet met** (`architecture.md`, „Launch runbook for the legal pages and cookie consent”, steps 1, 3, 4).
   - Issue: the carousel may ship only together with the consent task. That task still has 10 owner placeholders (`features/legal/CookiePolicyView.tsx:67,241`, `TermsOfServiceView.tsx:42,63(×3),140,326,367`, `features/privacy/PrivacyView.tsx:104`) and a pending lawyer review. Neither task is committed yet.
   - Fix: the owner fills the placeholders (the runbook grep must find nothing), the lawyer review runs, then both tasks are committed and released in one `deploy/remote-deploy.sh` run (backend and web together).
   - Fixable by code: no (owner and legal action).

## Concerns (Should Fix)
1. **No rate limit on `GET /api/public/items`** (`src/frontend/nginx/locations.conf`).
   - Recommendation: add the following beside `/api/public/search`, then rebuild the nginx (`frontend`) image in the same release:
     ```nginx
     location = /api/public/items {
         limit_req zone=public_reads burst=20 nodelay;
         limit_req_status 429;
         error_page 429 @too_many_requests;
         proxy_pass http://backend:8080;
     }
     ```
     The frontend already treats a 429 as an error (4xx, no retry) and hides the section.
   - Fixable: yes.
2. **No smoke step for the carousel in the runbook** (`architecture.md` consent runbook step 5, or a carousel note).
   - Recommendation: add these checks:
     - `curl -sI "https://gooo.pl/api/public/items?ids=<a listed item id>"` returns 200 with `Cache-Control: public, max-age=0, s-maxage=60` and `Vary: Authorization, Cookie`.
     - 21 ids return 400.
     - With functional consent on, opening someone's item on an Organization subdomain makes it appear in „Ostatnio oglądane” on the apex `/home`.
     - „Wyczyść” and „Wyloguj” remove the cookie.
   - Add a one-line rollback note: image retag only, cookies left behind are harmless.
   - Fixable: yes (docs).
3. **Viewed item ids in the backend access log** (`src/backend/app/core/access_log.py`).
   - Issue: `/cookies` says the list is not stored on the server, but uvicorn logs the full query. The visitor's IP is not in that log line, because it holds the nginx container address.
   - Recommendation: the owner decides. One option is to add `ids=` to the redaction regex. The other is to accept it and mention log retention in `/privacy`.
   - Fixable: yes.

## Recommendations (Nice to Have)
1. Docs drift in `architecture.md` line 235 ("Personalised public routes"). It still lists "the 8 public reads" and says "always `Vary: Authorization`". The code sends `Vary: Authorization, Cookie`, and `/api/public/items` is now a ninth such route. Update the list and header text.
2. Should a CDN ever be added in front of gooo.pl, revisit `Vary: Cookie` for guest-cacheable routes. Every visitor now carries per-visitor cookies (`gooo_consent`, `recently_viewed`), so cache hit rates would drop to near zero.
3. Re-measure the ruff baseline (57 vs the documented 28) on a clean tree. None of the findings are in this task's files.

## Next Steps
1. (Owner) Fill the legal placeholders and get the lawyer review. This closes the consent-task gates and therefore this release's blocker.
2. Add the `location = /api/public/items` rate limit (Concern 1) and the carousel smoke and rollback lines (Concern 2).
3. Decide on access-log redaction of `ids=` (Concern 3).
4. Commit both tasks. Run the consent runbook steps 2 (slug query), 3, 5 and 7. Deploy backend + web (+ nginx if Concern 1 is done) together with `deploy/remote-deploy.sh`.
