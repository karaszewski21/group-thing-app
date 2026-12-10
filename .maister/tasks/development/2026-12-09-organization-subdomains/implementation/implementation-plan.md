# Implementation Plan: Organization subdomains (`<slug>.gooo.pl`)

## TL;DR
12 task groups (11 implementation + test review), 75 steps, ~50–81 tests (feature-scoped). Backend slug rules and the shared case table come first (G1), then the pure frontend module (G3) that every later frontend group builds on.
Two foundations then fan out: public-host plumbing (G4) and the proxy (G5); the facade (G6) unlocks the cross-host UI and redirect groups (G9, G10). Backend e-mail (G2) and nginx/runbook (G11) run beside the frontend.
The feature stays off while `APP_PUBLIC_BASE_URL` is empty, localhost or an IP, so every group ships safely on its own. No commit, push or migration steps.

## Key Decisions
- **G1 owns `subdomain_cases.json`** — the case table is the parity contract; Python writes and asserts it first, vitest (G3) reads it with `readFileSync` at runtime (never a static import, the web image excludes `src/backend`).
- **All pure host logic in G3 (`routing/subdomains.ts` + `isSafeReturnTarget`)** — one leaf module shared by the edge proxy, the facade and tests; later groups only wire it in, which keeps their tests small.
- **`docker-compose.yml` belongs only to G11** — compose passes `APP_PUBLIC_BASE_URL` to both `web` and `frontend`; putting both edits in one group avoids a shared-file serialization between G4 and G11. G4 owns `next.config.ts` (`allowedDevOrigins`).
- **AuthSheet subdomain branch is in the session group (G7)** — it shares the apex-login URL rule (`authPath` + absolute `returnTo`) with the 401 handler and logout.
- **`usePublicUrl` lives in a new `lib/usePublicUrl.ts` (G8)** — keeps the G4 context module stable and lets G10 reuse it for the card and banner.
- **`ShareButton.tsx` is declared in both G8 and G10** — G8 switches its URL source, G10 reuses it inside the address card (it may need a `url` prop); the executor serializes them.
- **No group runs the full suites** — each group runs only its own new tests; the full backend/frontend suites, typecheck and ESLint run in verification.

## Open Questions / Risks
- **Facade hydration (G6)** is the riskiest piece: `usePathname` may report `/acme/groups` on the server and `/groups` on the client. The `hydrateRoot` jsdom test is the guard; if it cannot be made deterministic, the dev smoke check in the runbook remains the backstop.
- **`ShareButton` contention** between G8 and G10 serializes them (G10 already depends on G8).
- **Two existing e-mail tests change on purpose** (G2, spec §I.31); every other pre-existing test must stay green.
- **nginx checks (G11) need Docker** (`nginx -t` inside the built image). If Docker is unavailable to the implementer, the checks fall back to running the entrypoint script with `sh` against a temp dir and are re-run at verification.
- **DNS zone contents unknown** — the runbook's zone check must happen before go-live; not plannable in code.
- **Secrets**: G2, G4 and G11 touch configuration. Never print or write secret values (no `env`, `printenv`, `cat .env`, `docker inspect` Env); variable checks are presence-only.

## Overview
Total Steps: 75
Task Groups: 12
Expected Tests: ~50–81 (50–71 across the 11 implementation groups, up to 10 in the review group)

## Implementation Steps

### Task Group 1: Backend slug rules and subdomain predicate
**Dependencies:** None
**Files to Modify:** `src/backend/app/organizations/slugs.py`, `src/backend/app/organizations/service.py`, `src/backend/tests/data/subdomain_cases.json`, `src/backend/tests/test_subdomains.py`, `src/backend/tests/test_organizations.py`
**Estimated Steps:** 6

- [x] 1.0 Complete backend slug rules and predicate
  - [x] 1.1 Write 4–6 focused tests
    - `tests/test_subdomains.py`: every slug row of `subdomain_cases.json` against `has_subdomain`; every host row against `public_host` (enabled, scheme, hostname without port, port, origin, cookie domain)
    - `tests/test_organizations.py`: founding with a >63-char name yields a slug ≤63 chars, also with a `-N` suffix (no trailing hyphen before the suffix); a name slugifying to a new reserved word (`mail`) gets `-2`; a name slugifying to `k-<12 hex>` gets `-2`; existing slugs untouched (PATCH still rejects slug)
    - Naming `test_<operation>_<scenario>_<expected>`; categories via `leaf_category_ids` only if needed
  - [x] 1.2 Create `src/backend/tests/data/subdomain_cases.json`
    - `slugs`: `[{slug, has_subdomain}]` — valid, 63 chars (true), 64 chars (false), reserved (`mail`, `www`, `api`, `icons`), hyphenated UUID (false), 32 hex without hyphens (true), `k-0123456789ab` (false), uppercase (false), leading/trailing hyphen (false)
    - `hosts`: `[{base_url, enabled, scheme, hostname, port, origin, cookie_domain}]` for `https://gooo.pl`, `http://lvh.me:5174`, `http://localhost:5174`, `http://127.0.0.1`, `http://[::1]`, `""`
    - Plain JSON only (read by both stacks)
  - [x] 1.3 Extend `RESERVED_SLUGS` in `slugs.py` (spec §A.2)
    - DNS/infra words, mail/ESP labels, `icons`; keep `""`, `favicon.ico`, `index.html`
    - Keep the frontend route-list subset parity passing (frontend list unchanged)
  - [x] 1.4 Cap `slugify` at 63 chars (strip trailing `-` after the cut); add `has_subdomain(slug)` and `public_host(base_url)` to `slugs.py`
    - `has_subdomain`: DNS-label regex `^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$`, not in `RESERVED_SLUGS`, not the hyphenated-UUID regex, not `^k-[0-9a-f]{12}$`
    - `public_host`: a small frozen dataclass; enabled only when the hostname has a dot, is not an IP literal (`ipaddress`) and not `localhost`; default ports dropped
  - [x] 1.5 Update `_generate_unique_slug` in `service.py`
    - Trim the base so `base + "-N"` ≤ 63, strip a trailing hyphen from the trimmed base
    - Also reject `^k-[0-9a-f]{12}$`; keep `_is_uuid_shaped` (`uuid.UUID`) as is
  - [x] 1.6 Ensure G1 tests pass
    - `uv run --no-sync python -m pytest tests/test_subdomains.py tests/test_organizations.py -k "<new tests>"` from `src/backend`
    - Run ONLY the tests from 1.1

**Acceptance Criteria:**
- The 4–6 new tests pass
- New slugs are ≤63 chars, never reserved, never `k-<12 hex>`, never UUID-shaped
- `has_subdomain`/`public_host` match every row of `subdomain_cases.json`
- No migration, no schema change

---

### Task Group 2: Backend e-mail subdomain links and lvh.me base-URL check
**Dependencies:** 1
**Files to Modify:** `src/backend/app/email/infrastructure/organizations_acl.py`, `src/backend/app/email/sending.py`, `src/backend/app/email/templates/notification.html.j2`, `src/backend/app/email/templates/notification.txt.j2`, `src/backend/app/config.py`, `src/backend/tests/test_email_sending.py`, `src/backend/tests/test_email_rendering.py`, `src/backend/tests/test_email_config.py`
**Estimated Steps:** 6

Secrets rule: this group touches configuration. Never print or write secret values (no `env`/`printenv`/`cat .env`); presence-only checks.

- [x] 2.0 Complete e-mail links and config check
  - [x] 2.1 Write 4–6 focused tests
    - `test_email_sending.py`: new `link_url` rows — subdomain slug (`/acme/groups` → `https://acme.gooo.test/groups`), non-conforming slug (70 chars, `mail`) stays apex, app path (`/messages/1`) stays apex, feature off (`http://localhost:5174`), base with a port (`http://lvh.me:5174` → `http://acme.lvh.me:5174/…`)
    - Update existing `test_runSendBatch_notificationLinkPath_alwaysOnTheAppHost`: `("/swaps/1", …)` → `("/messages/1", "https://gooo.test/messages/1")`; keep the `@evil.test/x` row
    - `test_email_rendering.py::test_renderNotification_escapesMessage_fallsBackToStart_andCarriesFooter`: add `"link_url": None` to the context; keep the fall-back assertion
    - `test_email_config.py`: `http://lvh.me:5174` accepted, `http://lvh.me.evil.tld` rejected
  - [x] 2.2 Create `app/email/infrastructure/organizations_acl.py::public_link_url(path)`
    - Uses `public_host(settings.app_public_base_url)` and `has_subdomain` from `app.organizations.slugs`; no DB lookup
    - Subdomain form `<scheme>://<seg>.<hostname>[:port]<rest or />`, else `base_url + path`
  - [x] 2.3 Add `link_url` to `sending.py::_context` (`None` when `link_path` is absent), computed from `_app_path(link_path)`
  - [x] 2.4 Templates `notification.html.j2` / `.txt.j2`: `cta_url = link_url or (base_url ~ "/")`; unsubscribe/settings/logo/account-token URLs unchanged
  - [x] 2.5 `config.py::_LOCAL_BASE_URL` → `http://(localhost|127\.0\.0\.1|lvh\.me)(:\d{1,5})?(/.*)?` (allowlist stays explicit)
  - [x] 2.6 Ensure G2 tests pass
    - Run only the new/changed tests plus `tests/test_module_boundaries.py` (the ACL must satisfy the e-mail boundary)

**Acceptance Criteria:**
- The 4–6 tests pass; only the two named pre-existing tests change
- Notification CTAs for Organization paths with a subdomain are absolute subdomain URLs; everything else stays on the apex
- The e-mail module reaches organizations only through `infrastructure/organizations_acl.py`

---

### Task Group 3: Frontend subdomain core module
**Dependencies:** 1
**Files to Modify:** `src/frontend/src/routing/subdomains.ts`, `src/frontend/src/utils/url.ts`, `src/frontend/src/test/subdomains.test.ts`, `src/frontend/src/test/reservedSlugs.test.ts`, `src/frontend/src/test/url.test.ts`
**Estimated Steps:** 7

- [x] 3.0 Complete the pure subdomain module
  - [x] 3.1 Write 6–8 focused tests
    - `subdomains.test.ts`: parity with `subdomain_cases.json` via `readFileSync` at runtime (slug rows → `hasSubdomain`, host rows → `parsePublicHost`); `resolveHref` `it.each` (absolute input, feature off, own label → unprefixed, other org → its subdomain, app path on subdomain → apex absolute, apex unchanged, query/fragment kept); `internalPathname` table; `publicUrl` table; `previewSlug` (Polish transliteration, 63-char cap, reserved → `-2`, `k-<hex>` → `-2`, empty → `organizacja`); `hostnameOf` (case, port)
    - `reservedSlugs.test.ts`: new case — backend literal parsed with `#` comments stripped line by line, then `SUBDOMAIN_RESERVED_LABELS` equals it as a set (sorted `toEqual`); existing subset case still passes
    - `url.test.ts`: `isSafeReturnTarget` — relative safe path, apex absolute, own-org subdomain, `mail.` label (rejected), wrong scheme, wrong port, userinfo, control characters, multi-level label
    - Explicit `import { describe, expect, it } from "vitest"`
  - [x] 3.2 Create `routing/subdomains.ts` (leaf, no React, no imports beyond `reservedSlugs.ts`): `SUBDOMAIN_RESERVED_LABELS`, `hasSubdomain`, `APEX_ONLY_SEGMENTS` (derived from frontend `RESERVED_SLUGS` minus `groups`/`items`/`meetings`)
  - [x] 3.3 Add `PublicHostConfig` type, `DISABLED_PUBLIC_HOST`, `parsePublicHost(baseUrl)`, `hostnameOf(host)`; type `PublicHost = {config, currentLabel}`
  - [x] 3.4 Add `internalPathname(raw, publicHost)`, `resolveHref(internalHref, publicHost)` → `{href, crossHost}`, `publicUrl(internalPath, config)`
  - [x] 3.5 Add `previewSlug(name)` mirroring backend `slugify` + `-2` suffix rule
  - [x] 3.6 Add `isSafeReturnTarget(value, config)` to `utils/url.ts` (reuses `isSafeReturnPath`; parses with `URL`; `isSafeReturnPath` unchanged)
  - [x] 3.7 Ensure G3 tests pass
    - `npx vitest run src/test/subdomains.test.ts src/test/reservedSlugs.test.ts src/test/url.test.ts` from `src/frontend`

**Acceptance Criteria:**
- The 6–8 tests pass; TS and Python agree on every case-table row
- `SUBDOMAIN_RESERVED_LABELS` equals backend `RESERVED_SLUGS` as a set
- No static import of `src/backend` anywhere in `src/frontend`

---

### Task Group 4: Public-host configuration plumbing
**Dependencies:** 3
**Files to Modify:** `src/frontend/src/lib/publicHostServer.ts`, `src/frontend/src/routing/publicHostStore.ts`, `src/frontend/src/routing/publicHostContext.ts`, `src/frontend/src/app/layout.tsx`, `src/frontend/src/app/providers.tsx`, `src/frontend/next.config.ts`, `src/frontend/src/test/publicHost.test.tsx`
**Estimated Steps:** 6

Secrets rule: this group touches configuration. Never print or write secret values; `APP_PUBLIC_BASE_URL` is not a secret, but checks of `.env` files stay presence-only.

- [x] 4.0 Complete public-host plumbing
  - [x] 4.1 Write 3–5 focused tests (`test/publicHost.test.tsx`)
    - `publicHostStore` defaults to feature off and returns what was set
    - `Providers` with `publicHost` writes the store before a child layout effect runs (child `useLayoutEffect` reads `browserPublicHost()` and sees the value)
    - `usePublicHost()` returns the provided `{config, currentLabel}`; without a provider returns feature off
    - `computeCurrentLabel(host, config)` (server helper): subdomain → label, apex/other/`www` → `null`
  - [x] 4.2 Create `lib/publicHostServer.ts` (`server-only`): reads `process.env.APP_PUBLIC_BASE_URL` at runtime → `parsePublicHost`; `publicHostForRequest()` reads `headers().get("host")` and computes `currentLabel` (only when `hasSubdomain(label)`)
  - [x] 4.3 Create `routing/publicHostStore.ts` (`setBrowserPublicHost`, `browserPublicHost`, default off) and `routing/publicHostContext.ts` (`PublicHostContext`, `usePublicHost`) — `.ts` modules, no components
  - [x] 4.4 Root `app/layout.tsx` passes `publicHost` to `Providers`; `providers.tsx` renders the context provider and calls the setter in its render body guarded by `typeof window !== "undefined"`
  - [x] 4.5 `next.config.ts`: `allowedDevOrigins: ["lvh.me", "*.lvh.me"]`
  - [x] 4.6 Ensure G4 tests pass (`npx vitest run src/test/publicHost.test.tsx`)

**Acceptance Criteria:**
- The 3–5 tests pass
- The value is never a `NEXT_PUBLIC_*` and never stored in module state on the server
- With the variable empty, `Providers` output is unchanged

---

### Task Group 5: Proxy host routing
**Dependencies:** 3
**Files to Modify:** `src/frontend/src/proxy.ts`, `src/frontend/src/test/proxy.test.ts`, `src/frontend/src/test/proxyRuntime.test.ts`
**Estimated Steps:** 6

- [x] 5.0 Complete proxy host routing
  - [x] 5.1 Write 4–6 focused tests (new `it.each` tables in `proxy.test.ts`, one runtime case in `proxyRuntime.test.ts`)
    - Subdomain table: every row of spec §C (rewrite `/`, `/groups?x=1`, `/event/<id>`, `/group/<g>/term/<t>`, `/group/<g>/terms`, `/product/<id>`, `/appearance` with/without session, `/acme/items?x` 301, `/terms?group_id=g` 301, `/search?q=a`/`/events`/`/oauth2/authorize`/`/home` 301 apex)
    - Other-label table: `www` 301 same path, `mail`/`a.b` 301 apex root
    - Apex table: `/acme/groups?x=1` 301 subdomain, `/mail/groups` and 70-char slug unchanged, `HEAD` too, `POST` not moved
    - Case/port/dev rows: `ACME.gooo.pl:443`, `acme.lvh.me` + `lvh.me` with base `http://lvh.me:5174`
    - Feature-off rows (empty, localhost, IP) equal today's decisions; existing tables unchanged
    - Runtime: `proxy()` passes `request.headers.get("host")` and returns a 301 with an absolute `Location`
  - [x] 5.2 Extend `ProxyRequest` with optional `host`, `resolveProxy(req, backendUrl, publicHost = DISABLED_PUBLIC_HOST)`, `redirect.status` (default 307) and absolute `location`
  - [x] 5.3 Implement subdomain rules (§C.9, first match wins) and other-label rules (§C.10); skip `/home`, `/`+session and protected-prefix rules on subdomains
  - [x] 5.4 Implement the apex rule (§C.11) ahead of existing rules; existing redirects use the apex origin while the feature is on
  - [x] 5.5 `proxy()` reads `APP_PUBLIC_BASE_URL` at runtime via `parsePublicHost`, passes the host header, maps `status`; matcher excludes `icons/`
  - [x] 5.6 Ensure G5 tests pass (`npx vitest run src/test/proxy.test.ts src/test/proxyRuntime.test.ts`)

**Acceptance Criteria:**
- The new table tests pass; existing `proxy.test.ts` calls compile and pass unchanged
- Hosts compared by hostname only; absolute targets built from the configured origin (port kept)

---

### Task Group 6: Routing facade (internal paths, cross-host output)
**Dependencies:** 4
**Files to Modify:** `src/frontend/src/routing/navigation.tsx`, `src/frontend/src/routing/documentNavigation.ts`, `src/frontend/src/test/navigationMock.ts`, `src/frontend/src/test/navigationMock.test.tsx`, `src/frontend/src/test/navigationFacade.test.tsx`, `src/frontend/src/test/navigationHydration.test.tsx`, `src/frontend/src/test/ssrSafety.test.tsx`
**Estimated Steps:** 7

- [x] 6.0 Complete the routing facade
  - [x] 6.1 Write 6–8 focused tests
    - `navigationFacade.test.tsx` (subdomain `acme`): `Link to="?x=1"` renders `href="/groups?x=1"`; `setSearchParams` pushes `/groups?x=1`; navigation state handed over on the subdomain is read back by `useNavigationState`; a `Link` to `/search` renders a plain anchor with the apex absolute href; `navigate("/messages")` calls `window.location.assign` and sets no navigation state; `replace: true` uses `location.replace`; apex/feature-off outputs equal today's
    - `navigationHydration.test.tsx`: identical markup for `usePathname` `/acme/groups` vs `/groups`; `renderToString` with the first then `hydrateRoot` with the second under a `console.error` spy → no call
    - `ssrSafety.test.tsx`: a subdomain case with `initialToken`
  - [x] 6.2 Extend `navigationMock.ts` with `resetMockNavigation(url, patterns, {rewrittenPrefix})` so `usePathname` reports the external path while `useParams` keeps `{slug}`; keep it plain functions surviving `vi.resetAllMocks()`; add one case to `navigationMock.test.tsx`
  - [x] 6.3 `useAppPathname` = `normalizeAppPath(internalPathname(usePathname(), publicHost))`; `resolveTo` in `useAppNavigate`, `Link`, `useAppSearchParams` receives the internal pathname
  - [x] 6.4 Navigation order: compute internal `to` → `setNavigationState`, `recordNavigation`, `interceptNavigation` on it → `resolveHref(to, publicHost)`; same-host → `NextLink`/`router.push|replace`; cross-host → plain `<a>` / `window.location.assign|replace`, no state, no prefetch
  - [x] 6.5 `Navigate` follows the same rule; `replaceAddress(path)` writes the same-host href from `resolveHref(path, browserPublicHost())`
  - [x] 6.6 `documentNavigation.ts::replaceDocument` accepts absolute URLs (used for cross-host `returnTo`); no behaviour change for relative ones
  - [x] 6.7 Ensure G6 tests pass (run only the four test files above)

**Acceptance Criteria:**
- The 6–8 tests pass; existing facade tests still pass unchanged (run with the group's files)
- No hydration error for either `usePathname` form
- `next/navigation`/`next/link` still imported only inside `src/routing/`, `src/app/` and test mocks

---

### Task Group 7: Session, apex login redirects and subdomain AuthSheet
**Dependencies:** 3, 4, 6
**Files to Modify:** `src/frontend/src/auth/session.ts`, `src/frontend/src/auth/AuthGuard.tsx`, `src/frontend/src/auth/AuthContext.tsx`, `src/frontend/src/api/client.ts`, `src/frontend/src/features/auth/AuthSheet.tsx`, `src/frontend/src/test/session.test.ts`, `src/frontend/src/test/AuthGuard.test.tsx`, `src/frontend/src/test/apiClient.test.ts`, `src/frontend/src/test/AuthSheetSubdomain.test.tsx`
**Visual References:**
- mockup: analysis/design-context/mockups/panel-logowania-gooo-pl-vs-subdomena.html
  element: component:authsheet-subdomain
  locator: right panel "sub-sheet" (approx. lines 232–240); the left apex panel (lines 224–230) must stay as today
  acceptance: title "Potrzebne konto" + ✕ + the existing message kept; `AuthTabs` replaced by the cream note "Logowanie odbywa się na **<base hostname>**. Po zalogowaniu wrócisz od razu na tę stronę."; below it two full-width `<a>` links "Zaloguj się na gooo.pl" (`BTN_PRIMARY`) and "Załóż konto na gooo.pl" (`BTN_GHOST`), order set by `initialTab`, hrefs `<apex origin>` + `authPath(tab, <absolute current URL>)`; apex sheet unchanged
**Estimated Steps:** 7

- [x] 7.0 Complete session and login on subdomains
  - [x] 7.1 Write 6–8 focused tests
    - `session.test.ts`: feature on — `setSession` expires the host-only cookie then writes `Domain=<cookieDomain>`; `clearSession` expires both; `reconcileSession` with two `auth_token` entries expires the host-only copy and adopts the domain cookie; no cookie → `clearSession` (localStorage cleared); existing feature-off cases unchanged
    - `AuthGuard.test.tsx`: an absolute own-subdomain `returnTo` triggers a full load to it; a foreign-host `returnTo` is ignored
    - `apiClient.test.ts`: on a subdomain a 401 goes to `<apex>/login?returnTo=<absolute current URL>`
    - `AuthSheetSubdomain.test.tsx`: subdomain branch shows the note and both links with correct hrefs and order; apex renders `AuthTabs`
  - [x] 7.2 `session.ts`: `readCookieTokens()`, domain-aware `writeCookie`/expire helpers reading `browserPublicHost().config`; `setSession`, `clearSession`, `reconcileSession` per spec §E.17; `readCookieToken` unchanged
  - [x] 7.3 `AuthGuard.tsx`: use `isSafeReturnTarget(returnTo, config)` and `replaceDocument` for absolute targets
  - [x] 7.4 `api/client.ts` 401 handler and `AuthContext.tsx` logout: on a subdomain send to the apex `/login` (401 with absolute `returnTo`, logout without)
  - [x] 7.5 `AuthSheet.tsx`: subdomain branch inside the same `ModalSheet` (real `<a>` elements, focus trap kept); absolute current URL via `useClientValue`
  - [x] 7.6 Visual self-check against the mockup locator; apex sheet pixel-identical in structure
  - [x] 7.7 Ensure G7 tests pass (run only the four files above)

**Acceptance Criteria:**
- The 6–8 tests pass; existing `session.test.ts` cases pass unchanged
- No open redirect: only apex or `hasSubdomain` labels on the configured scheme and port are accepted
- Implementation matches each `acceptance` criterion declared above

---

### Task Group 8: Public URLs and canonical metadata
**Dependencies:** 4
**Files to Modify:** `src/frontend/src/lib/usePublicUrl.ts`, `src/frontend/src/lib/publicMetadata.ts`, `src/frontend/src/features/organization-public/blocks/ShareButton.tsx`, `src/frontend/src/features/events/blocks/EventInfo.tsx`, `src/frontend/src/features/terms/blocks/TermInfo.tsx`, `src/frontend/src/features/product/blocks/ItemStatus.tsx`, `src/frontend/src/features/product/TakeSuccessSheet.tsx`, `src/frontend/src/features/items/SwapAcceptSuccessSheet.tsx`, `src/frontend/src/features/groups/GroupsView.tsx`, `src/frontend/src/features/meetings/TermCards.tsx`, `src/frontend/src/features/groups/JoinCodeCard.tsx`, `src/frontend/src/app/(public)/[slug]/page.tsx`, `src/frontend/src/app/(public)/[slug]/groups/page.tsx`, `src/frontend/src/app/(public)/[slug]/items/page.tsx`, `src/frontend/src/app/(public)/[slug]/meetings/page.tsx`, `src/frontend/src/app/(public)/[slug]/group/[groupId]/terms/page.tsx`, `src/frontend/src/app/(public)/[slug]/group/[groupId]/term/[termId]/page.tsx`, `src/frontend/src/app/(public)/[slug]/event/[eventId]/page.tsx`, `src/frontend/src/app/(public)/[slug]/product/[id]/page.tsx`, `src/frontend/src/test/pageMetadata.test.ts`, `src/frontend/src/test/usePublicUrl.test.tsx`
**Estimated Steps:** 6

- [x] 8.0 Complete public URLs and canonical metadata
  - [x] 8.1 Write 4–6 focused tests
    - `usePublicUrl.test.tsx`: Organization path → subdomain URL; app path → apex origin; feature off → `useOrigin()` + path (server-safe); `ShareButton` shares the subdomain URL
    - `pageMetadata.test.ts`: `withCanonical` adds `metadataBase`, `alternates.canonical` and merges `openGraph.url` into an existing `openGraph`; feature off or missing source → unchanged; one page-level case (event: `author_slug` source)
  - [x] 8.2 Create `lib/usePublicUrl.ts` (`usePublicUrl()` hook over `usePublicHost` + `useOrigin` fallback; uses pure `publicUrl` from G3)
  - [x] 8.3 Replace `window.location.origin`/`useOrigin` in the nine call sites listed in spec §F.21 (internal paths in, absolute URLs out)
  - [x] 8.4 Add `withCanonical(metadata, internalPath, config)` to `lib/publicMetadata.ts`
  - [x] 8.5 Wire `generateMetadata` per the table in spec §F.22 (new for `groups`, `items`, `meetings`, `group/[groupId]/terms`; existing for home, event, term, product); config from `lib/publicHostServer.ts`; existing memoised `api/server.ts` loaders only
  - [x] 8.6 Ensure G8 tests pass (`npx vitest run src/test/usePublicUrl.test.tsx src/test/pageMetadata.test.ts`)

**Acceptance Criteria:**
- The 4–6 tests pass
- Share/copy/canonical/`og:url` of Organization pages are subdomain URLs when the feature is on; identical to today when off
- No new `api/server.ts` loader

---

### Task Group 9: Canonical owner redirects and one-shot URL params
**Dependencies:** 6
**Files to Modify:** `src/frontend/src/features/events/eventViewState.ts`, `src/frontend/src/features/events/EventPage.tsx`, `src/frontend/src/features/events/EventCreateView.tsx`, `src/frontend/src/features/terms/termViewState.ts`, `src/frontend/src/features/terms/TermPage.tsx`, `src/frontend/src/features/terms/TermRouteStates.tsx`, `src/frontend/src/features/items/ItemCreateView.tsx`, `src/frontend/src/features/product/blocks/ItemHeader.tsx`, `src/frontend/src/features/product/itemPageShared.ts`, `src/frontend/src/test/eventViewState.test.ts`, `src/frontend/src/test/termViewState.test.ts`, `src/frontend/src/test/EventPage.test.tsx`, `src/frontend/src/test/ItemCreateView.test.tsx`, `src/frontend/src/test/ItemDetailPage.test.tsx`
**Estimated Steps:** 6

- [x] 9.0 Complete redirects and URL-param handovers
  - [x] 9.1 Write 5–7 focused tests
    - `eventViewState.test.ts`: `it.each` row — `author_slug` ≠ URL slug → `{kind: "redirect", to: eventPath(author_slug, id) + search}`; equal → no redirect
    - `termViewState.test.ts`: `organizer_slug` non-null and different → redirect; null → no redirect
    - `EventPage.test.tsx`: `?saved=1` shows „Wydarzenie „<name>” zapisane” once loaded and strips the param with a scroll-preserving `replace`
    - `ItemCreateView.test.tsx`: navigates with `?photosFailed=N` / `descriptionFailed=1` only when non-zero/true
    - `ItemDetailPage.test.tsx`: `FailedPhotosNotice` reads the params and strips them
  - [x] 9.2 `resolveEventView` gains `redirect`; `EventPage` switches on it with `<Navigate replace>` (cross-host via the facade)
  - [x] 9.3 `termViewState.ts` gains the same redirect; `TermPage`/`TermRouteStates` render it
  - [x] 9.4 `EventCreateView` → `eventPath(...) + "?saved=1"`; `EventPage` toast + strip (`setSearchParams(…, {replace: true})`)
  - [x] 9.5 `ItemCreateView` URL params; `FailedPhotosNotice` reads `useAppSearchParams` instead of `useNavigationState`; remove `ItemCreatedState` if unused elsewhere; place pickers untouched (§G.26)
  - [x] 9.6 Ensure G9 tests pass (run only the five files above)

**Acceptance Criteria:**
- The 5–7 tests pass
- Event and term pages land on the real organizer's host; no navigation-state handover remains on a path that may cross hosts

---

### Task Group 10: Founding hint, welcome banner and owner address card
**Dependencies:** 6, 8
**Files to Modify:** `src/frontend/src/features/organization-public/OrganizationFoundPage.tsx`, `src/frontend/src/hooks/useCreateMyOrganization.ts`, `src/frontend/src/features/organization-public/OrganizationOwnerPage.tsx`, `src/frontend/src/features/organization-public/OrganizationWelcomeBanner.tsx`, `src/frontend/src/features/organization-public/OrganizationAddressCard.tsx`, `src/frontend/src/features/organization-public/blocks/ShareButton.tsx`, `src/frontend/src/test/OrganizationFoundPage.test.tsx`, `src/frontend/src/test/OrganizationWelcomeBanner.test.tsx`, `src/frontend/src/test/OrganizationAddressCard.test.tsx`
**Visual References:**
- mockup: analysis/design-context/mockups/po-za-o-eniu-organizacji-strona-na-subdomenie.html
  element: screen:org-founded
  locator: panel 1 — the `/organization` card with the `slug-preview` hint under "Nazwa organizacji" (approx. lines 225–233)
  acceptance: the existing form unchanged; below the name field (feature on, non-blank name) the ink-soft hint "Twoja strona będzie pod adresem **<preview>.<base>** (ostateczny adres nadamy po założeniu)." with the address bold in ink; variant `<base>/<preview>` when the preview fails `hasSubdomain`
- mockup: analysis/design-context/mockups/po-za-o-eniu-organizacji-strona-na-subdomenie.html
  element: screen:org-founded
  locator: panel 2 — the `banner welcome` card above the Organization page content (approx. lines 237–241)
  acceptance: owner only, shown when `?welcome=1` arrives; heading "🎉 Twoja organizacja jest gotowa", line "Ma własny adres — możesz go wysłać rodzicom albo wkleić na plakat.", an address pill without scheme and a "Kopiuj" button turning into "✓ Skopiowano" (`role="status"`); the param stripped on read with scroll kept, banner stays for the page view
- mockup: analysis/design-context/mockups/adres-strony-na-stronie-w-a-ciciela-i-wariant-bez-subdomeny.html
  element: screen:owner-address-card
  locator: `addr-card` (approx. lines 228–231) and the `nosub` variant (approx. lines 236–240)
  acceptance: owner-only `rounded-[22px] border border-line bg-paper` card under the page header, feature on only; eyebrow "ADRES TWOJEJ STRONY", the address (`<slug>.<base>` or `<base>/<slug>`), two equal-width buttons "Kopiuj" (`BTN_PRIMARY`) and "Udostępnij" (`BTN_GHOST`, `ShareButton` behaviour), footnote "Widoczne tylko dla Ciebie."; variant footnote "Ta nazwa jest za długa na osobną subdomenę, więc strona działa pod adresem gooo.pl." (>63 chars) or "Ten adres nie może być osobną subdomeną, więc strona działa pod adresem gooo.pl.", base hostname interpolated
**Estimated Steps:** 7

- [x] 10.0 Complete founding and owner address UI
  - [x] 10.1 Write 5–7 focused tests
    - `OrganizationFoundPage.test.tsx`: hint shows `<preview>.<base>`; reserved name → `-2`; feature off → no hint; after founding `window.location.assign(publicUrl("/<slug>") + "?welcome=1")`
    - `OrganizationWelcomeBanner.test.tsx`: shown for `welcome=1`, param stripped with `replace`, Kopiuj → "✓ Skopiowano" in `role="status"`
    - `OrganizationAddressCard.test.tsx`: subdomain address + Kopiuj copies the full URL; variant copy for a 70-char slug and for `mail`; not rendered for non-owners or with the feature off
    - Mock `../api/*` modules with factories; `createQueryWrapper()`; typed fixtures, no `as` casts
  - [x] 10.2 Founding hint in `OrganizationFoundPage` (uses `previewSlug`, `hasSubdomain`, `usePublicHost`)
  - [x] 10.3 After founding (`useCreateMyOrganization` success) navigate to the absolute `publicUrl` + `?welcome=1`; the existing-owner redirect goes through the facade (cross-host)
  - [x] 10.4 Create `OrganizationWelcomeBanner.tsx` (component-only module) and mount it on `OrganizationOwnerPage` for owners
  - [x] 10.5 Create `OrganizationAddressCard.tsx` and mount it under the owner page header; reuse `ShareButton` (add a `url` prop if needed) for "Udostępnij"
  - [x] 10.6 Visual self-check against each mockup locator (tokens and `uiStyles` only, `type="button"`, mobile-first)
  - [x] 10.7 Ensure G10 tests pass (run only the three files above)

**Acceptance Criteria:**
- The 5–7 tests pass
- Implementation matches each `acceptance` criterion declared above
- Component modules export only components

---

### Task Group 11: nginx TLS edge, compose and runbook
**Dependencies:** 1, 5
**Files to Modify:** `src/frontend/nginx.conf`, `src/frontend/nginx/locations.conf`, `src/frontend/nginx/40-public-host.sh`, `src/frontend/nginx.Dockerfile`, `docker-compose.yml`, `.env.example`, `.maister/docs/project/architecture.md`, `.maister/docs/project/tech-stack.md`, `.maister/docs/INDEX.md`
**Estimated Steps:** 7

Secrets rule: this group touches infrastructure. Never print or write secret values (no `env`, `printenv`, `cat .env`, `docker compose exec … env`, `docker inspect` Env); presence-only checks; `.env.example` gets placeholders and comments only.

- [x] 11.0 Complete nginx, compose and runbook
  - [x] 11.1 Write 3–4 focused checks (script or documented commands, run from the repo)
    - Entrypoint with the variable empty → generated include empty; `nginx -t` passes on port 80 only
    - Entrypoint with `https://gooo.pl` → `map $host` for `gooo.pl` / `*.gooo.pl`, apex origin `https://gooo.pl`; `nginx -t` passes
    - With dummy self-signed cert files mounted → 443 server enabled, `nginx -t` passes
    - `http://lvh.me:5174` → map hostname `lvh.me`, redirect origin keeps `:5174`
  - [x] 11.2 Move every existing location, rate limit and log format unchanged into `nginx/locations.conf`; `nginx.conf` includes it in the port-80 server
  - [x] 11.3 Entrypoint script (`/docker-entrypoint.d/`) parses `APP_PUBLIC_BASE_URL` into hostname (no port) and apex origin, writes the generated `map`/`set` include; on subdomain hosts `/oauth2/*`, `/.well-known/*`, `/plugins/*` → 301 `<apex origin>$request_uri`; `Host $host` and `X-Forwarded-Proto $scheme` kept
  - [x] 11.4 Optional TLS: when certificate files exist, `listen 443 ssl` for apex + `*.<hostname>` with the shared include, port 80 answers 301 to `https://$host$request_uri`; `nginx.Dockerfile` copies the script and include
  - [x] 11.5 `docker-compose.yml`: pass `APP_PUBLIC_BASE_URL` to `web` and `frontend`; configurable ports and certificate mount with defaults keeping `5174:80` and no TLS
  - [x] 11.6 Runbook "Organization subdomains" in `architecture.md` (spec §J.35 steps 1–11, incl. zone check, certbot DNS-01 `<dns-plugin>`, Google console, `real_ip` note, read-only queries, smoke checks, rollback); `.env.example` comments; `tech-stack.md` env var list and `lvh.me` dev notes; `INDEX.md` summaries updated
  - [x] 11.7 Ensure G11 checks pass (only the checks from 11.1)

**Acceptance Criteria:**
- nginx starts without certificates (dev) and with them (prod); with the variable empty the config is today's
- On subdomains `/oauth2/token` and `/.well-known/…` → 301 to the apex
- Runbook is presence-only and contains no secret values

---

### Task Group 12: Test Review & Gap Analysis
**Dependencies:** 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11
**Files to Modify:** `src/backend/tests/test_subdomains.py`, `src/frontend/src/test/subdomains.test.ts`, `src/frontend/src/test/navigationFacade.test.tsx`, `src/frontend/src/test/proxy.test.ts`, `src/frontend/src/test/ssrSafety.test.tsx`
**Estimated Steps:** 4

- [x] 12.0 Review and fill critical gaps
  - [x] 12.1 Review tests from G1–G11 (~50–71 existing feature tests)
  - [x] 12.2 Analyse gaps for this feature only — e.g. end-to-end subdomain flow across proxy → facade → share URL, TS/Python `public_link_url` vs `publicUrl` agreement, feature-off regressions in the facade and session
  - [x] 12.3 Write up to 10 additional strategic tests
  - [x] 12.4 Run feature-specific tests only (backend and frontend files touched by this feature)

**Acceptance Criteria:**
- All feature tests pass
- No more than 10 additional tests added

## Execution Order

1. Group 1: Backend slug rules and subdomain predicate (6 steps)
2. Group 2: Backend e-mail links and lvh.me check (6 steps, depends on 1)
3. Group 3: Frontend subdomain core module (7 steps, depends on 1)
4. Group 4: Public-host configuration plumbing (6 steps, depends on 3)
5. Group 5: Proxy host routing (6 steps, depends on 3)
6. Group 6: Routing facade (7 steps, depends on 4)
7. Group 7: Session, apex login redirects and subdomain AuthSheet (7 steps, depends on 3, 4, 6)
8. Group 8: Public URLs and canonical metadata (6 steps, depends on 4; shares `ShareButton.tsx` with 10)
9. Group 9: Canonical owner redirects and one-shot URL params (6 steps, depends on 6)
10. Group 10: Founding hint, welcome banner and owner address card (7 steps, depends on 6, 8)
11. Group 11: nginx TLS edge, compose and runbook (7 steps, depends on 1, 5)
12. Group 12: Test Review & Gap Analysis (4 steps, depends on all)

## Standards Compliance

Follow standards from `.maister/docs/standards/`:
- `global/` — minimal implementation (no speculative config), validation (allowlist base-URL check), conventions, commenting, error handling
- `frontend/components.md` — router only through `src/routing/navigation.tsx`; component modules export only components (context, store, hooks, helpers in `.ts`); pure `resolve…View` with `it.each`; server-safe rendering (`useClientValue`, `ssrSafety` case); full page load after session change (`replaceDocument`)
- `frontend/accessibility.md` — AuthSheet links as real `<a>` inside the focus-trapped `ModalSheet`; copy feedback in `role="status"`; `type="button"`
- `frontend/data-fetching.md` — no new fetching; server reads only via existing `api/server.ts` loaders; founding mutation stays in `useCreateMyOrganization`
- `frontend/css.md`, `frontend/responsive.md` — Tailwind tokens and `uiStyles` only, mobile-first
- `testing/frontend-testing.md` — navigation mocked only via `src/test/navigationMock.ts` (extended), explicit vitest imports, typed fixtures without `as` casts
- `testing/backend-testing.md` — flat `tests/test_<feature>.py`, `uv run --no-sync python -m pytest` from `src/backend`
- `backend/security.md` — no open redirect (`isSafeReturnTarget` with port), cookie `SameSite=Lax` + `Secure` on https, OAuth issuer single (apex via nginx), no token-bearing URLs in logs
- Module boundaries — e-mail reaches organizations only through `app/email/infrastructure/organizations_acl.py`
- CLAUDE.md secrets rule — presence-only checks, never print or write secret values

## Notes

- Test-Driven: each group starts with 2–8 tests
- Run Incrementally: only the group's new tests after each group; full suites (`uv run --no-sync python -m pytest|mypy|ruff`, `npx vitest run`, `npm run typecheck`, `npx eslint`) run at verification
- Mark Progress: check off steps as completed
- Reuse First: `resolveProxy` tables, facade, `session.ts`, `isSafeReturnPath`, `authPath`, `ShareButton`, `ModalSheet`, existing `api/server.ts` loaders and view-state redirect patterns
- No commits: the user forbids commits; leave work uncommitted
