# Code Review Report

**Date**: 2026-12-09
**Path**: Organization subdomains feature (files listed per group in `implementation/work-log.md`; spec `implementation/spec.md`)
**Scope**: all (focus: security, proxy/routing correctness, hydration, TS/Python parity)
**Status**: ⚠️ Issues Found (no critical)

## TL;DR

No critical issues. The security-sensitive parts are sound:
- `isSafeReturnTarget` blocks open redirects.
- The nginx include generator validates its input against an allowlist.
- Redirect targets in `proxy.ts` and `publicHostServer.ts` come from the configured base URL, not from the `Host` header.

There are 2 warnings:
1. Logging out on one host leaves the localStorage token in place for tabs already open on other hosts. The subdomain logout path has no test.
2. Python `public_link_url` builds different links from the TypeScript code for `/slug?query` and `/slug#fragment`. Those links still work, but they take one extra 301.

There are also 9 info items, mostly edge cases and hardening.

## Key Decisions

- **Open redirect:** `isSafeReturnTarget` (`src/frontend/src/utils/url.ts:31-53`) is safe.
  - It accepts relative paths only through `isSafeReturnPath`.
  - It requires the configured scheme and port.
  - It rejects userinfo (`@` in the authority), backslashes, whitespace and control characters.
  - The host must be the apex itself or exactly one label that passes `hasSubdomain`.
  - `javascript:`, `//evil`, `https://gooo.pl.evil.com`, `https://a.b.gooo.pl` and `https://x@evil` are all rejected.
  - Every absolute `returnTo` producer (`proxy.ts:411`, `api/client.ts:52`, `AuthSheet.tsx` `ApexAuthLinks`) builds it from the configured origin or the current page URL.
- **Shared cookie:** the `auth_token` domain cookie is set up correctly (`src/frontend/src/auth/session.ts:84-144`).
  - `Domain` comes only from the parsed `APP_PUBLIC_BASE_URL`.
  - `setSession` expires the host-only copy first, so it cannot shadow the shared cookie.
  - `clearSession` expires both copies.
  - When subdomains are on, the cookie decides the session at boot.
  - Accepted risk, documented in the runbook: the non-HttpOnly cookie reaches every `*.<host>`, so no third-party HTTP(S) host may run under the domain.
- **nginx config injection:** not possible (`src/frontend/nginx/40-public-host.sh:38-68`).
  - Whitespace and newlines are stripped, then the value is lowercased.
  - The hostname is checked against `^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$`, must contain a dot, and must not be all digits or `localhost`.
  - The port must be 1-5 digits.
  - Userinfo, IPv6, a query or a path in the authority all fall to "off". No raw input reaches the generated config.
- **Host header trust:**
  - `proxy.ts` uses `Host` only to compare hostnames. All absolute redirects are built from `publicHost.origin` or `subdomainOrigin(label, config)`.
  - An unknown host falls back to the old apex rules with relative locations.
  - `publicHostServer.ts` derives only `currentLabel` from `Host`, and only for a label under the configured hostname that passes `hasSubdomain`.
  - A forged `Host` can at most render a 404 page for a slug that does not exist.
- **Routing and hydration:**
  - `internalPathname` is idempotent: it accepts both the browser form `/groups` and the rewritten form `/acme/groups`. Server and client therefore resolve the same internal path even though `usePathname` differs across a rewrite.
  - Every href is translated once, at output (`resolveHref`). Cross-host targets become plain anchors or full page loads.
  - `PublicHost` is computed on the server and handed to the client through context, so server and client render the same hrefs.
  - `resolveHref`, the proxy subdomain rewrite and `APEX_ONLY_SEGMENTS` agree. `groups`, `items` and `meetings` stay on the subdomain. Every other reserved top-level route, `terms` and `events` included, goes to the apex.

## Open Questions / Risks

1. **Logout across hosts (W1).** Is it acceptable that a tab already open on another origin keeps making authenticated Bearer calls after a logout elsewhere, until that tab reloads? There is no JWT revocation, so this is only a UX and expectation gap, not a privilege gain.
2. **Python/TS link parity (W2).** Should the parity table pin `?` and `#` after a bare slug? Today the case is found but not fixed.
3. **Third-party subdomains.** A label that passes `hasSubdomain` but is CNAMEd to a third party would be a valid `returnTo` target and would receive the shared cookie. The runbook relies on reserving every existing DNS name. That operational step is the real control.
4. **Base URL edge forms (I6).** These turn the feature on in TypeScript and Python but off in nginx: an IDN base, a trailing-dot base, or a base with a path prefix. Production uses `https://gooo.pl`, so there is no impact today.

## Summary

- **Critical**: 0 issues
- **Warnings**: 2 issues
- **Info**: 9 issues

## Critical Issues

None.

## Warnings

### W1. A logout on one host does not end the session in open tabs on other origins; the subdomain logout path is untested
- **Location**:
  - `src/frontend/src/auth/session.ts:105-110` (`clearSession`)
  - `src/frontend/src/auth/AuthContext.tsx:177-183` (`logout`)
  - `src/frontend/src/api/client.ts` (reads `readStoredToken()`)
- **Category**: security / best_practices
- **Description**:
  - `clearSession` removes localStorage only for the current origin and expires the domain cookie.
  - Tabs already open on the apex or on another subdomain keep their own localStorage token. `api/client.ts` keeps sending it as Bearer on mutations until that tab reloads and `reconcileSession` adopts the now-missing cookie.
  - `storage` events do not cross origins, so those tabs are never told.
  - The work log (Group 12) also notes that the subdomain branch of `logout` (redirect to `${origin}/login`) has no test.
- **Why it matters**: users expect a logout to end the session everywhere. This feature is the first to put one session on several origins.
- **Recommendation**:
  - When subdomains are on, re-check the cookie before using the stored token: in `request()` or on `visibilitychange`/`focus`. If `readCookieToken()` is absent or differs, call `clearSession()` (or adopt the cookie).
  - Add an `AuthContext` test asserting that `logout()` on a subdomain host clears both cookies and assigns `<apex origin>/login`.
- **Fixable**: true

### W2. Python `public_link_url` leaves `/<slug>?…` and `/<slug>#…` on the apex; TypeScript moves them to the subdomain
- **Location**: `src/backend/app/email/infrastructure/organizations_acl.py:19`
- **Category**: quality (parity)
- **Description**:
  - `path[1:].partition("/")` cuts only at `/`, so the segment for `/acme?x=1` is `acme?x=1`. `has_subdomain` fails, and the mail link becomes `https://gooo.pl/acme?x=1`.
  - TypeScript `splitPath` (`routing/subdomains.ts:205-212`) cuts at `?`/`#` first and returns `https://acme.gooo.pl/?x=1`.
  - The link still works through the apex GET 301 (`proxy.ts:427-429`), but with an extra hop, and the TS/Python contract that `subdomain_cases.json` is meant to pin is broken.
  - No current `link_path` producer is known to emit `/<slug>?…`, so the impact is latent.
- **Recommendation**:
  - Split the query/fragment off first, as TypeScript does. For example: `cut = re.search(r"[?#]", path)`, then take `path`/`suffix`, then `segment, _, rest = path[1:].partition("/")`, and return `…/{rest}{suffix}`.
  - Add `/acme?x=1` and `/acme#x` rows to the `links` cases in `tests/data/subdomain_cases.json`.
- **Fixable**: true

## Informational

### I1. `navigationGuard` compares raw browser pathnames
- **Location**: `src/frontend/src/routing/navigationGuard.ts:73`, `:96`
- **Description**:
  - On a subdomain, the anchor-click and popstate paths pass the browser pathname (`/groups`) to guards, while `useAppNavigate` passes the internal one (`/acme/groups`).
  - No guarded page is served on a subdomain today: the scene editor and all forms are apex-only, so there is no impact now.
- **Suggestion**: wrap both with `internalPathname(…, browserPublicHost())` before the first guard is used on an Organization page.

### I2. Panel paths that share a first segment with Organization sub-pages 404 when typed on a subdomain
- **Location**: `src/frontend/src/routing/subdomains.ts:100-102`, `src/frontend/src/proxy.ts:407-414`
- **Description**:
  - `groups` and `items` are excluded from `APEX_ONLY_SEGMENTS`. So `acme.gooo.pl/groups/<id>` (panel group details), `/groups/new` and `/items/reserved` are rewritten to `/acme/groups/<id>` and similar, which do not exist, and return 404.
  - In-app links are unaffected, because `resolveHref` sends them to the apex.
- **Suggestion**: optionally redirect `/groups/<x>` and `/items/<x>` on a subdomain to the apex.

### I3. Product page canonical trusts the URL slug
- **Location**: `src/frontend/src/app/(public)/[slug]/product/[id]/page.tsx` (`generateMetadata`)
- **Description**: any existing Organization slug combined with any item id gets a canonical under that Organization, even when the item belongs to someone else. The impact is SEO and cosmetic only.
- **Suggestion**: set the canonical only when the item's owner slug matches, or omit it.

### I4. The TLS port-80 redirect uses `$host` and drops a non-default HTTPS port
- **Location**: `src/frontend/nginx/40-public-host.sh:109-112`
- **Description**:
  - `return 301 https://$host$request_uri` reflects the request `Host`. That host is only the attacker's own domain pointed at the server, so this is not exploitable.
  - It also ignores a base URL with a non-443 port.
- **Suggestion**: acceptable for production (`https://gooo.pl`). Optionally, restrict the port-80 server to `server_name <host> *.<host>` and add a default server that returns 444.

### I5. Python regex `$` accepts a trailing newline
- **Location**: `src/backend/app/organizations/slugs.py` (`_DNS_LABEL`, `_HYPHENATED_UUID`, `_CIRCLE_PSEUDO_SLUG` used with `.match`)
- **Description**: `has_subdomain("acme\n")` is True in Python and false in TypeScript. The inputs are internal, so this is hardening and parity only.
- **Suggestion**: use `.fullmatch` or `\Z`.

### I6. The three base URL parsers diverge on unusual bases
- **Location**: `routing/subdomains.ts:148-175`, `slugs.py` `public_host`, `40-public-host.sh:38-68`, `organizations_acl.py:17-23`
- **Description**:
  - An IDN host (WHATWG gives punycode, `urlsplit` gives Unicode) or a trailing-dot host turns the feature on in TypeScript and Python but off in nginx.
  - A base with a path prefix: Python prepends it on apex links (`base_url + path`), while TypeScript uses `config.origin` without it.
- **Suggestion**: reject these forms in `Settings` validation, or add rows for them to `subdomain_cases.json`.

### I7. `sharedCookieWinner` may pick the wrong cookie if the host-only expiry does not remove it
- **Location**: `src/frontend/src/auth/session.ts:134-144`
- **Description**: a leftover `auth_token` with a different `Path`, or from a parent-domain scope, survives `expireHostOnlyCookie()`. `tokens[0]` is then chosen by the browser's cookie ordering. There is no known producer of such cookies.
- **Suggestion**: optionally prefer the token whose `exp` is latest, or log when more than one entry remains.

### I8. `PublicHostProvider` writes a module store during render
- **Location**: `src/frontend/src/app/providers.tsx` (`PublicHostProvider`)
- **Description**: this is a side effect in render. It is idempotent, browser-only and deliberate, so that it runs before `AuthProvider`'s layout effect. It is acceptable, and it is documented in the component comment.
- **Suggestion**: none required.

### I9. `isSafeReturnTarget` accepts any label that passes `hasSubdomain`, whether or not an Organization exists
- **Location**: `src/frontend/src/utils/url.ts:49-52`
- **Description**: this is safe only while every `*.<host>` name is served by this nginx (wildcard DNS). A future third-party CNAME under the domain would become a valid return target.
- **Suggestion**: keep the runbook step that reserves every existing DNS name, and add new infrastructure labels to `RESERVED_SLUGS` and `SUBDOMAIN_RESERVED_LABELS` together.

## Metrics

- Max function length: ~25 lines (`resolveProxy` / `resolveSubdomainPath` in `proxy.ts`, `public_host` in `slugs.py`)
- Max nesting depth: 3 levels
- Potential vulnerabilities: 0 exploitable; 1 session-lifecycle gap (W1)
- N+1 query risks: 0. `public_link_url` reads no database. The product page adds one anonymous org read in `generateMetadata`, and only when the feature is on.

## Prioritized Recommendations

1. W2: cut at `[/?#]` in `public_link_url`, and add the `?`/`#` rows to `subdomain_cases.json`.
2. W1: add the subdomain logout test, and re-check the shared cookie against the stored token while a tab stays open.
3. I1: make `navigationGuard` use the internal pathname before any guarded page reaches a subdomain.
4. I5 and I6: use `fullmatch` in Python, and tighten `APP_PUBLIC_BASE_URL` validation (no path, no IDN, no trailing dot) so the three parsers cannot disagree.
5. I2 and I3: optional polish of the subdomain 404s and the product canonical.
