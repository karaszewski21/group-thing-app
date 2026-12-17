# Code Review Report: re-verification of fixes W1–W8

**Date**: 2026-12-16
**Path**: „Ostatnio oglądane” carousel. These fixes: ItemPage.tsx, auth/session.ts, api/client.ts, auth/AuthContext.tsx, RecentlyViewedSection.tsx, app/core/access_log.py, nginx/locations.conf, architecture.md, and the tests for each
**Scope**: all
**Status**: ✅ Clean. W1–W8 are resolved. No new critical issues and no new warnings; 3 info notes.

## TL;DR
- All eight findings (W1–W8 from `implementation-verification.md`) are resolved. Each has code or docs evidence and, where relevant, a test. The re-verify run passed 3371 of 3371 tests.
- The W4 boot clearing fires only when a stored token existed and did not survive. Guests and valid sessions keep their list, and it does not fire on every load, since the token is gone after the first clear.
- `logout` now calls `expireSession`. Its behaviour is unchanged apart from the added clear. The ItemPage effect records once per (item, consent on); it does not loop.
- The `ids=` regex is anchored on `[?&]`, so `valids=` is untouched (tested). The exact-match nginx location needs no ordering and inherits the server-level headers and `token_safe` log.
- Info only: the host vhost access log still records `?ids=`; a token that expires while the tab is open on a public page is cleared only on the next load or 401; the architecture.md wording is a bit narrower than the code.

## Key Decisions
- The W numbering follows `implementation-verification.md` and work-log lines 81–88, not the earlier `code-review-report.md` numbering.
- W4 is judged against the user's revised I3: clear on every session end, and guests keep the list. Under that decision, clearing on 401, on `expireSession` and at boot is intended, not a regression.
- Accessibility nit, not raised: the `<section>` and `<ul>` share one `aria-labelledby`, so the heading is announced twice.

## Per-finding status

| # | Finding | Status | Evidence |
|---|---------|--------|----------|
| W1 | Consent given on the item page did not record the item | Resolved | `ItemPage.tsx:40-46`: `useCookieConsent().functional` is in the effect deps next to `recordId`. Test `ItemDetailPage.test.tsx:1840` „records the open item once functional consent is given on the page” |
| W2 | No nginx limit for `/api/public/items` | Resolved | `locations.conf:37-42`: `location = /api/public/items` on `public_reads` burst 20, 429 → `@too_many_requests`, plus a static test `test_publicItemsLocation_stackNginx_limitedBeforeApiPrefix` |
| W3 | Dead `sharedCookieDomain` re-export in session.ts; stale docs | Resolved | `session.ts:1` only imports it from `lib/documentCookie`, and nothing imports it from `auth/session`. architecture.md L308/L679 and spec.md L245 point to `lib/documentCookie.ts` |
| W4 | List survives a 401 or an expired session | Resolved (per revised I3) | `client.ts:52` `clearRecentlyViewed()` on a 401 with a token; `AuthContext.tsx:182-185` `expireSession` = `resetAuth` + clear (also used by `logout` and `AuthGuard` when stale); boot `hadToken && !reconciled` at L100-103. Tests: `auth.test.tsx:570-603` (logout, expireSession, expired token at boot, guest keeps it) and `apiClient.test.ts:52` |
| W5 | Hidden scrollbar on desktop | Resolved | `RecentlyViewedSection.tsx:14` `md:[scrollbar-width:thin]`; the results `<ul aria-labelledby={HEADING_ID}>` |
| W6 | Uvicorn access log records `ids=` | Resolved (app layer) | `access_log.py:13` `([?&](?:_?token|ids)=)…`; `test_email_config.py:331-335` covers repeated ids → `[redacted]` and `valids=1` unchanged. Host-layer residual in I1 |
| W7 | No carousel smoke or rollback lines in the runbook | Resolved | architecture.md L1340 „Carousel:” smoke (curl headers, 21 ids → 400, cross-subdomain, Wyczyść/Wyloguj); L1342 rollback by image retag, no data; L235 lists `/api/public/items` among the personalised routes |
| W8 | Group 8 missing from the plan; spec out of date | Resolved | `implementation-plan.md:238` Task Group 8 and summary L257; spec.md L245 supersedes the old export note |

## Checks of the new risks named in the brief

- **W4 boot clearing for guests or on every load.** `hadToken` is true only if localStorage or the cookie holds `auth_token`. A guest has neither, so the list is kept (tested). A valid session makes `reconciled` non-null, so nothing is cleared. After one clear, `reconcileSession` → `clearSession` has removed the token, so the next load does not clear again. With subdomains on, a localStorage token whose shared cookie is gone (logout on another host) also clears the list. That is a real session end, so it is correct under I3.
- **logout via expireSession.** The order is: `resetAuth()` (clearSession, state reset), then `clearRecentlyViewed()`, then `window.location.href`. That is the same as before plus the clear; `notify()` only re-renders subscribers before the full load. The deps and the memo value were updated to match. No other caller is affected: only `AuthGuard` (stale token) calls `expireSession`, which is the intended clearing.
- **ItemPage effect re-recording.** The deps are primitives `[recordId: string|null, functional: boolean]`. `recordView` notifies the store, but ItemPage does not subscribe to it, so there is no render loop. It records again only on a real change of item or consent (off → on), which moves the id to the front: idempotent. The hooks are called before the `switch`, so hook order is stable.
- **Regex side effects.** The pattern needs `[?&]` directly before `ids=`, so `valids`, `sids` and the like are left alone. It also masks an `ids=` on any other route, but that only redacts more, which is harmless. The unsubscribe and token cases are unchanged (the existing parametrised cases still pass).
- **nginx ordering and headers.** An exact `location =` wins regardless of file order (the test also asserts it comes before `/api/`). The block defines no `proxy_set_header`, so it inherits the server-level Host/XFF/Proto/X-Forwarded-Host (the header comment at L10 still holds) and the `token_safe` access log (`$uri`, no query). The rate key is the real client address via `set_real_ip_from` in `40-public-host.sh`.
- **Import graph.** `api/client.ts` → `features/home/recentlyViewedStore` → `consent/consentStore` → `lib/documentCookie` → `routing/publicHostStore` → `routing/subdomains`. Nothing imports `api/client` back, so there is no cycle. The store has no browser access at module load (SSR-safe), and `api/client.ts` already imported from `features/analytics`.

## Critical Issues
None.

## Warnings
None.

## Informational

### I1. The host-level nginx vhost still logs `?ids=` (W6 at the host layer)
- **Location**: `deploy/host-nginx-gooo.pl.conf:38-49` (`location /`, no `access_log` directive)
- **Description**: TLS terminates at the host nginx, which forwards everything. It uses the distro's default access log, which records `$request` including the query string. So `GET /api/public/items?ids=<uuid>&…` is still written to `/var/log/nginx/access.log` on the host, while the stack nginx (`token_safe`) and uvicorn mask it. This predates the task (`?token=` page URLs are logged there the same way) and is outside the fix scope.
- **Suggestion**: In the host vhost, either give `location /` a query-free log format or add a `location = /api/public/items` with `access_log off` (as was done for `/api/visits`). Otherwise, state in the runbook that host logs keep the query.

### I2. A token that expires while the tab is open on a public page clears the list late
- **Location**: `AuthContext.tsx:100-103`, `AuthGuard.tsx:28-32`, `api/client.ts:49-52`
- **Description**: On a page without `AuthGuard` (e.g. `/home`), an in-tab expiry is caught only by a 401. Public reads treat an invalid token as a guest and answer no 401, so the list stays until the next full load (boot clear) or the next authenticated call.
- **Suggestion**: Accept this; the next load clears it. Optionally note it next to the I3 decision.

### I3. Docs describe the boot clear more narrowly than the code
- **Location**: architecture.md L308 („a stored token found expired at boot”)
- **Description**: The code clears whenever a stored token does not survive reconciliation: expired, malformed, or (with subdomains on) a localStorage token without the shared cookie after a logout on another host.
- **Suggestion**: Reword to „a stored token that does not survive the boot reconciliation (expired, or logged out on another host)”.

## Metrics
- Max function length (changed code): `AuthProvider` unchanged in size class; new effect and callback are ≤ 6 lines
- Max nesting depth: 3
- Potential vulnerabilities: 0 new (I1 pre-existing log hygiene)
- N+1 query risks: 0

## Prioritized Recommendations
1. I1: decide on host vhost logging of query strings (shared with the token pages).
2. I3: a one-line doc wording fix.
3. I2: no action, or note it as accepted under I3.
