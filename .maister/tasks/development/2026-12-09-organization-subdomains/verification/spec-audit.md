# Spec audit: Organization subdomains (`<slug>.gooo.pl`)

## TL;DR
Verdict: **pass-with-concerns** (Mostly Compliant). The spec follows the binding user decisions, and every file and component it references exists. Counts: **Critical 0 · High 2 · Medium 9 · Low 9**.
The two High findings are both in host routing. First, the facade still builds query-only and search-param navigations from the raw `usePathname()`, which on a subdomain sends them to the apex. Second, the reserved-word list that the subdomain proxy rule uses is ambiguous: if it is read as the full backend list, it sends `/event`, `/group` and `/product` to the apex.
Fix both, and pin down how host and port are compared, before planning.

## Key Decisions
- Severity is scored as "breaks a core subdomain page or flow if the spec is followed as written". The facade pathname gap and the reserved-list ambiguity reach every subdomain page that uses query params, and every event, term and product page, so they are High. Problems that only show on non-default ports (dev or staging) are Medium, because production on 443 is unaffected.
- User decisions are not challenged: no slug migration, e-mail links on the subdomain, cookie wins, login on the apex only. Findings only flag where the spec contradicts the codebase or is ambiguous.
- No Critical findings: no data loss and no security hole if the spec is implemented carefully. The open-redirect design (`isSafeReturnTarget`, parsing the URL) is sound.
- The `real_ip` deviation from requirements is accepted as justified (Low, confirm only), since nginx becomes the TLS edge.

## Open Questions / Risks
- Which names already exist in the gooo.pl DNS zone (for example a Mailgun sending subdomain)? Explicit records shadow the `*` wildcard. Any of those hosts that is served by a third party would receive the non-HttpOnly `Domain=.gooo.pl` JWT cookie (M7).
- Does `next build` in the web image type-check `src/test`? If it does, statically importing `src/backend/tests/data/subdomain_cases.json` breaks the Docker build, because `.dockerignore` excludes `src/backend` (L10).
- Whether the server render of a rewritten dynamic route reports the rewritten (`/acme/...`) or the browser pathname cannot be checked statically. The spec's "normalise both" approach is right, but the test it names (`renderToString`) cannot detect a hydration mismatch (M8).

---

## Scope and method
Pre-implementation audit of `implementation/spec.md` against `analysis/requirements.md`, `scope-clarifications.md`, `clarifications.md`, `technical-clarifications.md`, the three mockups and the current code. Every concrete code claim in the spec was checked by reading the file.

**Verified correct:**
- the `resolveProxy` signature and rules (`src/frontend/src/proxy.ts:34-52`), the matcher and the `process.env` read at runtime (`proxy.ts:57,71`);
- the facade exports (`routing/navigation.tsx`) and `replaceDocument`;
- `RESERVED_SLUGS` on both stacks and the subset parity test (`src/test/reservedSlugs.test.ts:34-38`);
- `slugify`, `_generate_unique_slug` and `_is_uuid_shaped` (`app/organizations/slugs.py:95-106`, `service.py:38-62`);
- the e-mail `_context`/`_app_path` code (`app/email/sending.py:402-426`) and the templates (`notification.*.j2`, using `base_url ~ link_path`);
- the e-mail boundary test, which allows any import inside `app/email/infrastructure/` (`tests/test_module_boundaries.py:173-184`);
- the nine share/copy call sites (`useOrigin`/`location.origin`), which match the spec list exactly;
- `author_slug` (`api/events.ts:26`) and `organizer_slug` (`api/groups.ts:26,263`);
- the existing redirect view states (`groupTermsViewState.ts:40`, `itemPageViewState.ts:41`, `ownerItemsViewState.ts:53`);
- the mockup copy, which matches the spec text;
- `allowedDevOrigins` is not present yet, and nginx `X-Forwarded-Proto $scheme` is already present (`nginx.conf:32`).

---

## High

### H1: The facade still uses the raw `usePathname()` for relative targets and search-param updates
**Spec reference:** §D.15 (Link, useAppNavigate, useAppSearchParams, replaceAddress pass internal paths through `resolveHref`) and §D.16 (only `useAppPathname` normalises).

**Evidence:**
- `routing/navigation.tsx:66` (`useAppNavigate`), `:102` (`Link`) and `:191` (`useAppSearchParams`) read `usePathname()` directly.
- `resolveTo` (`:44-46`) glues a `?query`/`#hash` target onto that raw pathname.
- `useAppSearchParams` builds `${pathname}?${query}` from it (`:197-199`).

**Gap:** On `acme.gooo.pl/groups`, the client `usePathname()` is `/groups`, the external form. A query-only navigation becomes `/groups?x`. `resolveHref` treats that as an internal app path ("any other internal path while on a subdomain → absolute apex URL", §D.14) and sends the user to `gooo.pl/groups?x`, the apex panel.

This breaks every param strip the spec adds (`?welcome=1` §H.29, `?saved=1` §G.24, `?photosFailed` §G.25) and every existing `setSearchParams` user on Organization pages.

Navigation-state keys break too: `Link` and `navigate` call `setNavigationState(to, …)` with the translated href, while `useNavigationState` (`:212-213`) reads by `useAppPathname()` (internal). Same-host state handed over on a subdomain would never be found.

**Category:** Ambiguous / Incomplete. **Severity:** High. Core subdomain flows silently jump to the apex.

**Recommendation:** State that `resolveTo`, `Link`, `useAppNavigate` and `useAppSearchParams` all use the internal pathname (the new `useAppPathname`), and that navigation-state keys are always the internal URL. Add facade tests for `?x=1` and `setSearchParams` on a subdomain.

### H2: The subdomain rule "app route or reserved word" does not name the exact list
**Spec reference:** §C.9, bullet 3: "(`RESERVED_SLUGS` route list, `oauth2`, …) and is not one of … `groups`/`items`/`meetings` → 301 to the apex".

**Evidence:**
- The Organization sub-routes are `event`, `group`, `product`, `appearance`, `groups`, `items` and `meetings` (`src/app/(public)/[slug]/…`, including `[slug]/product/page.tsx`).
- The backend list reserves `group`, `event`, `product`, `access`, `mine` and others (`app/organizations/slugs.py:61-73`).
- The spec also introduces `SUBDOMAIN_RESERVED_LABELS` = the full backend list (§B.5).
- The frontend route list (`routing/reservedSlugs.ts:4-31`) contains `terms`, `events`, `oauth2` and so on, but not `event`, `group` or `product`.

**Gap:** "…" and "reserved word" invite using the full list. That would 301 `acme.gooo.pl/event/<id>`, `/group/<id>/term/<id>` and `/product/<id>` to the apex, which then 404s or bounces. The only exceptions named are `groups`, `items` and `meetings`.

**Category:** Ambiguous. **Severity:** High. Event, term and product pages are the main shared pages.

**Recommendation:** Define the set precisely: the frontend `RESERVED_SLUGS` route list minus `{groups, items, meetings}` (`terms` is already handled by the earlier rule). State explicitly that `event`, `group`, `product` and `appearance` rewrite. Add proxy table rows for each.

---

## Medium

### M1: Host and port comparison is undefined, and nginx drops the port
**Spec reference:** §B.7 ("base host (with port)"), §C.9–11, §D.13 (the root layout reads `headers().get("host")`), §J.32.

**Evidence:**
- `nginx.conf:30-33` forwards `Host $host` and `X-Forwarded-Host $host`. `$host` never carries the port.
- `next dev` receives `acme.lvh.me:5173`, with the port.

**Gap:**
- With `APP_PUBLIC_BASE_URL=http://lvh.me:5174` (docker dev) or any staging port, the request host `acme.lvh.me` never equals `<label>.lvh.me:5174`, so the proxy falls to "any other host → today's rules", while the facade emits absolute subdomain links. The result is a broken half-feature.
- The nginx entrypoint must also strip the port for its `map $host`, but put it back in redirect targets.

**Severity:** Medium (production on 443 is unaffected).

**Recommendation:** Compare hostnames only (lower-cased, without the port). Build all absolute URLs from the configured origin, port included. Say this in §B.7 and §J.32, and add proxy rows with and without a port.

### M2: Two existing e-mail tests break, against "every existing test passes unchanged"
**Spec reference:** §I.31 and Success Criteria (last but one bullet).

**Evidence:**
- `tests/test_email_sending.py:453-466` asserts that `/swaps/1` renders `https://gooo.test/swaps/1` with the base `https://gooo.test` (`:46`). That host contains a dot, so the feature is on. `swaps` is not reserved, so `has_subdomain("swaps")` is true and the new rule renders `https://swaps.gooo.test/1`.
- `tests/test_email_rendering.py:85-95` calls `render()` with `link_path` only. The templates switched to `link_url` raise under `StrictUndefined` (`app/email/rendering.py:22-28`).

**Severity:** Medium.

**Recommendation:** List these test updates in the spec, use a realistic non-Organization path (for example `/messages/1`), or have `render()` default `link_url` from `link_path`.

### M3: "UUID-shaped" differs between the stacks
**Spec reference:** §B.5 ("not UUID-shaped").

**Evidence:**
- Python `_is_uuid_shaped` uses `uuid.UUID(candidate)` (`app/organizations/service.py:38-45`), which also accepts 32 hex digits without hyphens, braces and `urn:uuid:`.
- The TS `PARTY_ID` accepts only the hyphenated form (`routing/paths.ts:88`).
- A 32-hex label is a valid DNS label, so `has_subdomain` and `hasSubdomain` would disagree.

**Severity:** Medium (it breaks parity, although such slugs are unlikely).

**Recommendation:** Define UUID-shaped as the hyphenated regex in both predicates, and keep `_generate_unique_slug` rejecting both shapes. Add a 32-hex row to `subdomain_cases.json`.

### M4: An "exact equality" reserved-list test will not pass with the current parser
**Spec reference:** §B.5: `SUBDOMAIN_RESERVED_LABELS` "must equal the backend `RESERVED_SLUGS` literal exactly".

**Evidence:** `reservedSlugs.test.ts:7-12` extracts every `"…"` inside the literal, including quoted words in comments: `"home"` at `slugs.py:22-23`, and `"product"` and `"terms"` at `:71-72`. The literal also holds `""` and `"favicon.ico"`.

**Severity:** Medium (implementation trap).

**Recommendation:** Compare as sets, strip comments before matching, and state that `""`, `favicon.ico` and `index.html` are kept, even though they cannot pass the regex.

### M5: How the session code gets the config, and the host-only cookie on login
**Spec reference:** §E.17 ("known synchronously in the browser before the first reconcile"), §E.19.

**Evidence:**
- `reconcileSession()` runs in `AuthProvider`'s `useLayoutEffect` (`auth/AuthContext.tsx:96-101`). Child layout effects run before the parent's, so a provider that sets module config in an effect is too late.
- `api/client.ts:44-50` (401) is a plain module function with no React context.
- `setSession` (`auth/session.ts:69-74`) writes one cookie. §E.17 only says that `clearSession` and `reconcileSession` delete the host-only copy.
- `readCookieToken` (`:58-62`) takes the first `auth_token` entry. With both a legacy host-only cookie (another account) and a new domain cookie present, cookie-wins can adopt the wrong account.

**Severity:** Medium.

**Recommendation:**
- Specify the mechanism: pass `config` into `setSession`/`clearSession`/`reconcileSession`, or set a browser-only module value during render, before `AuthProvider`.
- Specify how `api/client.ts` reads it.
- Make every `setSession` also expire the host-only copy.

### M6: Canonical metadata has no data source for several pages
**Spec reference:** §F.22 (home, groups, items, meetings, event, group-terms, term and product pages, "from the server DTO's owner or organizer slug").

**Evidence:**
- Only four routes have `generateMetadata`: `[slug]/page.tsx`, `event/[eventId]`, `term/[termId]` and `product/[id]`.
- `ItemDetailsResponse` has no owner slug (`api/items.ts:37-53`).
- `api/server.ts` has loaders only for the organization, event, circle and item (`:26-42`).

**Severity:** Medium.

**Recommendation:** State the source for each page: the URL slug for groups, items, meetings, group-terms and product, or new named `api/server.ts` loaders. Note that the groups, items, meetings and group-terms pages need new `generateMetadata` functions.

### M7: DNS wildcard shadowing and the domain cookie reaching third-party hosts
**Spec reference:** §J.34 (runbook steps 1–2), §E.17.

**Evidence:**
- Architecture e-mail runbook: Mailgun sending domain with SPF/DKIM/MX records (`architecture.md:1115`).
- An explicit record name (for example `mg`) makes the `*` wildcard not apply to that name. An Organization whose slug is `mg` (not reserved) would then be unreachable.
- Any such host pointed at a third party over HTTP would receive the JS-readable `auth_token` JWT sent with `Domain=.gooo.pl`.

**Severity:** Medium (risk to account security and availability).

**Recommendation:** Add a runbook step to list the existing zone names and add each to `RESERVED_SLUGS`. Never point an HTTP-serving subdomain at a third party while the cookie is domain-wide.

### M8: The SSR test cannot prove there is no hydration mismatch
**Spec reference:** Open risks "`usePathname` on rewritten routes", Testing group 5, Success criterion "No hydration warning in the SSR test".

**Evidence:**
- `src/test/ssrSafety.test.tsx` uses `renderToString` in a node environment and never hydrates.
- `navigationMock.ts` derives `useParams` from the URL, so an unprefixed `/groups` URL yields no `slug`.
- The bundled Next 16.4.4 docs (`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/use-pathname.md`, "Avoid hydration mismatch with rewrites") confirm that the server and client pathnames can differ under a Proxy rewrite.

**Severity:** Medium.

**Recommendation:** Require a pure test that the facade's hrefs are identical whether `usePathname` reports `/acme/groups` or `/groups`. Ideally also add a jsdom `hydrateRoot` test with a console-error spy, and extend the mock so it can return the rewritten params with an unprefixed URL.

### M9: The lvh.me dev opt-in fails the backend e-mail configuration check
**Spec reference:** Key Decisions ("lvh.me qualifies … opt-in for local development"); requirements: "Dev: lvh.me opt-in via APP_PUBLIC_BASE_URL=http://lvh.me:5173".

**Evidence:** `app/config.py:23` `_LOCAL_BASE_URL` allows only `http://localhost` and `127.0.0.1`. `:163-165` adds `APP_PUBLIC_BASE_URL` to the errors when `EMAIL_ENABLED=true`, which makes startup fail fast.

**Severity:** Medium.

**Recommendation:** Extend `_LOCAL_BASE_URL` to `lvh.me` and its subdomains, or document that the lvh.me opt-in requires `EMAIL_ENABLED=false`. Also note that `next dev` does not read the root `.env`.

---

## Low
- **L1: `resolveHref` on absolute inputs is unspecified.**
  - `AuthGuard` passes the absolute `returnTo` into `<Navigate reload>` (`auth/AuthGuard.tsx:41`).
  - The founding flow navigates to the absolute `publicUrl(...)` (§H.28).
  - State that absolute URLs pass through unchanged and count as cross-host.
- **L2: The stale identity window.**
  - `initialTokenFor` prefers localStorage over the cookie (`AuthContext.tsx:50-53`), so the first render on a subdomain can show a different account until the layout effect runs.
  - Open cross-origin tabs keep sending their old Bearer after a logout elsewhere, until they reload.
  - The success criterion accepts "after the next load"; make this an explicit accepted risk.
- **L3: The founding hint for reserved previews is misleading.** A name previewing as `mail` shows `<base>/mail`, but the backend assigns `mail-2`, which does have a subdomain. Consider applying the reserved → `-2` rule in the preview.
- **L4: `public/icons/` is neither reserved nor excluded from the matcher.** The matcher excludes only `icons.svg` (`proxy.ts:71`). Apex `/icons/x.svg` would 301 to `icons.<base>`. Reserve `icons`, or exclude public folders.
- **L5: `real_ip` deviates from the requirements.**
  - `requirements.md` FR13 and `scope-clarifications.md` (nginx-host-map) say "real_ip and X-Forwarded-Proto".
  - The spec moves `real_ip` to a runbook note, because nginx terminates TLS itself. This is reasonable; get the user to confirm it.
- **L6: Parity covers only the slug predicate.** The rule for when the feature is on (dot, not an IP, not `localhost`) exists on both stacks: TS `parsePublicHost` and the Python e-mail check. Add host rows to `subdomain_cases.json`.
- **L7: Existing apex redirects still use `request.url`.** The `/home` and protected → login redirects are still built from `request.url` (`proxy.ts:58-60`). Behind TLS nginx they may emit `http://` and cost an extra hop. Consider the configured origin for all redirects while the feature is on.
- **L8: The `resolveProxy` signature changes.** Existing `proxy.test.ts` calls `resolveProxy(req, backendUrl)`. The new config parameter must be optional, or "existing tests unchanged" fails.
- **L9: Test scope contradicts itself.** "Test verification runs only the new tests" (Testing Approach) conflicts with "every existing test passes unchanged" (Success Criteria). The full suites must run at least once.
- **L10: Where the case table is read.**
  - `subdomain_cases.json` lives in `src/backend/tests/data/`, which `.dockerignore` excludes from the web build context (`.dockerignore`: `src/backend`; `src/frontend/Dockerfile:36` runs `npm run build`).
  - The vitest side must read it with `fs` at runtime, as `reservedSlugs.test.ts` already does with `slugs.py`, never with a static `import`.
- **nginx layout note (folded into M1 and L5):** both the port-80 and the 443 servers need every existing location. The spec should say the locations move into a shared include, so they stay "unchanged".

## Clarification Needed
1. §C.9: which exact list sends a first segment on a subdomain to the apex? Confirm that `event`, `group`, `product` and `appearance` rewrite (H2).
2. §B.7: should hosts be compared without the port everywhere, with nginx keeping `Host $host` (M1)?
3. §E.17: should the session config be passed explicitly into the `session.ts` functions, and does `setSession` also delete the host-only cookie (M5)?
4. §F.22: should the canonical URL for the product, groups, items, meetings and group-terms pages come from the URL slug, or from new server loaders (M6)?
5. Runbook: which DNS names exist in the gooo.pl zone today, so they can be reserved (M7)?
6. Is lvh.me dev expected to work with `EMAIL_ENABLED=true` and Mailpit (M9)?

## Extra features (not in the requirements)
- Feature off for `localhost` and IP addresses (it was only "empty" in the requirements). This is a reasonable, low-risk extension.
- `isSafeReturnTarget` as a new sibling function instead of extending `isSafeReturnPath` (the requirements said to extend it). It is justified by `PlaceCreateView`/`FamilyView` and is safer.

## Recommendations (before planning)
1. Amend §D.15/16 so that every facade entry point uses the internal pathname, and navigation-state keys use the internal URL (H1).
2. Amend §C.9 with the exact list, and add proxy rows for `/event/…`, `/group/…`, `/product/…` and `/appearance` (H2).
3. Amend §B.7, §C and §J.32 with hostname-only comparison, and absolute URLs built from the configured origin including the port (M1).
4. List the e-mail test updates, the UUID regex, set-based parity and the session config mechanism (M2–M5).
5. Define the per-page metadata sources (M6), and extend the runbook with the zone-name and cookie-scope check (M7).
6. Replace the "no hydration warning in the SSR test" criterion with a test that can actually detect it (M8). Fix or document the lvh.me e-mail check (M9).
