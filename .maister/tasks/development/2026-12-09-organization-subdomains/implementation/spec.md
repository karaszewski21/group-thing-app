# Specification: Organization subdomains (`<slug>.gooo.pl`)

## TL;DR
Every Organization whose slug passes `hasSubdomain` is served at `https://<slug>.gooo.pl`, its canonical address; apex `gooo.pl/<slug>/…` answers 301 to it.
Host routing lives in the Next proxy; inside the app every path stays internal (`/<slug>/…`) and the routing facade translates only at its output, so cross-host targets become full loads.
The session is one `Domain=.gooo.pl` cookie that wins over localStorage; login stays on the apex. One runtime `APP_PUBLIC_BASE_URL` drives web, nginx and e-mail links.
Hosts are compared by hostname only (no port); absolute URLs are built from the configured origin (port included). Empty, `localhost` or an IP → feature off, app unchanged.
nginx gains optional TLS 443 and the subdomain-to-apex redirects; the DNS/TLS runbook (incl. a zone-name check) goes into `architecture.md`.

## Key Decisions
- **One predicate, two stacks.** `hasSubdomain(slug)` / `has_subdomain(slug)`: DNS-label regex, not in the full backend reserved set, not a hyphenated UUID, not `k-<12 hex>`. A shared case table (`src/backend/tests/data/subdomain_cases.json`) is asserted by both suites, including host-parsing rows.
- **Two separate lists.** Label reservation (`SUBDOMAIN_RESERVED_LABELS` = backend `RESERVED_SLUGS` as a set) decides which slugs get a subdomain. Path routing on a subdomain uses only the frontend route list minus `groups`/`items`/`meetings` (`APEX_ONLY_SEGMENTS`); `event`, `group`, `product`, `appearance` stay on the subdomain.
- **Existing slugs are not migrated** (user decision). A slug that fails the predicate keeps its apex path in every layer.
- **Internal paths everywhere.** `resolveTo`, navigation-state keys, guards and `recordNavigation` all work on the internal `/<slug>/…` path; only hrefs, `router.push/replace` arguments and `history.replaceState` receive the external form.
- **Hostname-only comparison.** Request host and base host are compared lower-cased without the port (nginx forwards `$host`, which has no port); every absolute URL is built from the configured origin, port included.
- **Browser config through a leaf store.** The client `Providers` render writes `{config, currentLabel}` into `routing/publicHostStore.ts` (browser only) before any child effect; `session.ts`, `api/client.ts` and `replaceAddress` read it, so their signatures stay unchanged.
- **Cookie wins.** With the feature on, `reconcileSession` adopts a valid cookie; every `setSession` first expires the host-only cookie, then writes the domain cookie.
- **The login return check is a new sibling** `isSafeReturnTarget`; `isSafeReturnPath` stays relative-only (`PlaceCreateView`, `FamilyView`).
- **One-shot URL params replace in-memory navigation state** where the target can be on another host: `?saved=1`, `?photosFailed=N&descriptionFailed=1`, `?welcome=1`.
- **E-mail CTA links are absolute subdomain URLs** for Organization paths (user decision), computed as `link_url` with no database lookup; templates fall back to the apex root when `link_url` is null.
- **lvh.me dev works with e-mail on.** `_LOCAL_BASE_URL` also accepts `http://lvh.me[:port]`.
- **nginx is the TLS edge**; `real_ip` is documented for a future fronting proxy only. nginx reads the same variable through an entrypoint script; 443 is enabled only when certificate files are mounted.

## Open Questions / Risks
- **DNS zone contents unknown.** Explicit records shadow the `*` wildcard, and any name served by a third party would receive the JS-readable domain cookie. Typical mail/ESP labels are reserved now; the runbook requires listing the zone and reserving every existing name before go-live.
- **DNS provider unknown.** The runbook is provider-agnostic: certbot DNS-01 with a `<dns-plugin>` placeholder.
- **`usePathname` on rewritten routes.** The server may report `/acme/groups` and the client `/groups`. The facade normalises both; a jsdom `hydrateRoot` test and the dev smoke check guard against hydration mismatches.
- **Stale identity window (accepted).** `initialTokenFor` prefers localStorage, so the first render on a host can show a previous account until the layout effect reconciles; open tabs on other hosts keep their Bearer token until they reload. Logout "on both hosts after the next load" is the contract.
- **Legacy host-only cookie (accepted).** A logout on a subdomain before the apex's first boot after deploy cannot delete the apex's host-only cookie, so the apex adopts it once (demo code, no back-compat).
- **`real_ip` deviation from FR13** (moved to a runbook note because nginx terminates TLS itself). Needs user confirmation.
- **Unknown labels.** `foo.gooo.pl` renders the Next not-found page with a link to the apex. Multi-level labels fall outside the wildcard certificate.
- **Pre-existing race** in `_generate_unique_slug` is out of scope.
- **Integration outside the repo:** wildcard DNS, the certificate, the Google console. The user performs these via the runbook.

---

## Goal
Give every new Organization its own address `<slug>.gooo.pl` that serves all of its pages with a shared login session, while keeping the rest of the app, login and admin on `gooo.pl`.

## User Stories
- As a **founder**, I want to see my page's address before and right after founding, and copy it, so that I can put it on posters and send it to parents.
- As an **owner**, I want an owner-only "Adres Twojej strony" card on my page with Kopiuj/Udostępnij, so that I can always find and share the address.
- As a **guest**, I want `acme.gooo.pl` (from a link, QR code or e-mail) to open the Organization's home, groups, items, meetings, events and terms, so that the Organization feels like its own site.
- As a **logged-in user**, I want to RSVP, reserve and pledge on the subdomain without logging in again, so that the subdomain doesn't break my flow.
- As an **anonymous visitor** on a subdomain, I want "Zaloguj się na gooo.pl" to bring me back to the same page after login, so that I don't lose my place.
- As **anyone with an old link** `gooo.pl/acme/…`, I want to land on `acme.gooo.pl/…` with my query string intact.

## Core Requirements

### A. Slug rules (backend)
1. `slugify` (`app/organizations/slugs.py`) caps its output at 63 characters (trailing `-` stripped after the cut). `_generate_unique_slug` keeps every candidate, including its `-N` suffix, at 63 characters or fewer: it trims the base before appending the suffix and strips a trailing hyphen from the trimmed base.
2. `RESERVED_SLUGS` gains:
   - DNS/infrastructure words: `mail`, `mx`, `smtp`, `imap`, `pop`, `pop3`, `ftp`, `cdn`, `dev`, `staging`, `test`, `ns1`, `ns2`, `autodiscover`, `autoconfig`, `webmail`, `status`, `docs`, `email`, `www2`, `m`;
   - typical mail/ESP sending and tracking labels: `mg`, `mta`, `bounce`, `bounces`, `em`, `link`, `links`, `track`, `click`, `url`, `send`, `mailgun`, `newsletter`;
   - the static folder `icons` (`public/icons/`).

   The frontend route-list parity test keeps passing (it checks a subset; the frontend route list is unchanged).
3. `_generate_unique_slug` also rejects `^k-[0-9a-f]{12}$` (the circle pseudo-slug shape) and continues with `-N`. It keeps `_is_uuid_shaped` (`uuid.UUID`, every UUID spelling) as today, so new slugs are never UUID-like in any form.
4. Existing rows are untouched: no migration, no PATCH change (the slug stays immutable).

### B. Shared predicate and configuration
5. **The predicate**, implemented twice with the identical rule:
   - `has_subdomain(slug)` in `app/organizations/slugs.py`;
   - `hasSubdomain(slug)` in a new leaf `src/frontend/src/routing/subdomains.ts`.

   True exactly when all hold:
   - the slug matches `^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$`;
   - it is not in the label-reservation set;
   - it does not match the hyphenated UUID regex `^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$` (both stacks use this regex, not `uuid.UUID`; a 32-hex label without hyphens therefore has a subdomain on both stacks);
   - it does not match `^k-[0-9a-f]{12}$`.

   **Label-reservation set:** `SUBDOMAIN_RESERVED_LABELS` in `subdomains.ts` must equal the backend `RESERVED_SLUGS` **as a set**. A new case in `reservedSlugs.test.ts` checks it: the backend literal is parsed with `#` comments stripped line by line before the quoted strings are extracted, and the two sets are compared with `toEqual` on sorted arrays. Entries that can never pass the regex (`""`, `favicon.ico`, `index.html`) are kept in both lists on purpose.

   This set is used **only** for label reservation. Path routing on a subdomain uses `APEX_ONLY_SEGMENTS` (§C.9).
6. A preview `previewSlug(name)` in TS (same module) mirrors the backend `slugify` (Polish transliteration, NFKD to ASCII, lowercase, non-alphanumeric runs to `-`, trimmed, the `organizacja` fallback, the 63-character cap). When the result is reserved, UUID-shaped or `k-<12 hex>`, it appends `-2`, as `_generate_unique_slug` would. Used only for the founding hint.
7. **Public-host configuration**, parsed from runtime `APP_PUBLIC_BASE_URL` by `parsePublicHost(baseUrl)` (TS, `subdomains.ts`) and `public_host(base_url)` (Python, `slugs.py`):
   - `enabled`: the hostname contains a dot, is not an IPv4/IPv6 literal and is not `localhost`;
   - `scheme` (`http`/`https`), `hostname` (lower-cased, **no port**), `port` (`""` when absent or default), `origin` (`<scheme>://<hostname>[:port]`), `cookieDomain` (= `hostname`, absent when off).

   Rules:
   - **comparisons use hostnames only:** a request host is lower-cased and its `:port` stripped (`hostnameOf(host)`), then compared with `hostname` (apex) or tested as `<label>.<hostname>`;
   - **absolute URLs** for the apex are `origin + path`, for a subdomain `<scheme>://<label>.<hostname>[:port] + path`, never from `request.url` or the request's port.

   The web server reads the variable at runtime in `proxy.ts` and through a server-only `lib/publicHostServer.ts` (root layout, `generateMetadata`). It is never a `NEXT_PUBLIC_*` value. `docker-compose.yml` passes it to `web` and to the nginx `frontend` service. The value is not a secret; variable checks in docs stay presence-only by convention.

### C. Proxy (host routing)
8. `ProxyRequest` gains an optional `host?: string`. `resolveProxy(req, backendUrl, publicHost = DISABLED_PUBLIC_HOST)` takes the config as an **optional third parameter**, so existing `proxy.test.ts` calls stay valid. `ProxyDecision.redirect` gains an optional `status` (301 for host moves, default 307 as today) and may carry an absolute `location`. `proxy()` passes `request.headers.get("host")`.
9. **Subdomain request**: `hostnameOf(host)` is `<label>.<hostname>`, `label` has no dot, and `hasSubdomain(label)`. Rules, first match wins:
   1. `/<label>` or `/<label>/…` → 301 to the unprefixed path on the same subdomain origin, query kept.
   2. `/terms` or `/terms/` → 301 to `/meetings`, or to `/group/<id>/terms` when `group_id` is set (the removed-agenda rule, unprefixed).
   3. First segment in **`APEX_ONLY_SEGMENTS`** → 301 to `<apex origin><path><query>`. `APEX_ONLY_SEGMENTS` = the frontend `RESERVED_SLUGS` route list (`routing/reservedSlugs.ts`) minus `groups`, `items` and `meetings`. Today: `login`, `home`, `profile`, `settings`, `places`, `family`, `account`, `search`, `wanted`, `points`, `plan`, `scenes`, `add`, `events`, `terms`, `messages`, `organization`, `oauth2`, `admin`, `about`, `verify-email`, `reset-password`, `unsubscribe`. It is derived in code from `RESERVED_SLUGS`, not copied, so a new top-level route joins it automatically.
   4. `/appearance` without a session → 302 to `<apex origin>/login?returnTo=<absolute subdomain URL>`.
   5. Anything else → rewrite to `/<label><path><query>`. This explicitly includes `/`, `/groups`, `/items`, `/meetings`, `/event/…`, `/group/…/terms`, `/group/…/term/…`, `/product/…` and `/appearance` (with a session). Next renders the page, or `not-found` for unknown paths and slugs.

   The `/home` rewrite and redirect, the `/` + session rewrite and the protected-prefix redirect never apply on a subdomain. Paths outside the matcher (`/api/`, `/_next/`, `/assets/`, `/icons/`, `/.well-known/`, `favicon.ico`, `icons.svg`) never reach these rules; nginx handles `/.well-known/`, `/oauth2/` and `/plugins/` on subdomains (§J.32), and `/api/` stays same-origin.
10. **Labels without a subdomain**: `www.<hostname>` → 301 to `<apex origin><path><query>`. Any other `<label>.<hostname>` where `hasSubdomain(label)` is false, and any multi-level label → 301 to `<apex origin>/`.
11. **Apex request** (`hostnameOf(host) === hostname`): `GET`/`HEAD` of `/<seg>` or `/<seg>/…` with `hasSubdomain(seg)` → 301 to `<scheme>://<seg>.<hostname>[:port]<rest or />` with the query kept. This includes `/<seg>/appearance` and `/<seg>/terms`, which the subdomain then handles. All existing rules keep their order after it; while the feature is on, their redirects (`/home`, the protected-prefix login redirect) also use the apex origin instead of `request.url`.
12. Any other host, or the feature off → today's rules and `request.url`-based redirects, unchanged.

Proxy table rows (`proxy.test.ts`, new `it.each`), all with `https://gooo.pl` unless noted:

| Host | Path | Expected |
|------|------|----------|
| `acme.gooo.pl` | `/` | rewrite `/acme` |
| `acme.gooo.pl` | `/groups?x=1` | rewrite `/acme/groups?x=1` |
| `acme.gooo.pl` | `/event/<id>` | rewrite `/acme/event/<id>` |
| `acme.gooo.pl` | `/group/<g>/term/<t>` | rewrite `/acme/group/<g>/term/<t>` |
| `acme.gooo.pl` | `/group/<g>/terms` | rewrite |
| `acme.gooo.pl` | `/product/<id>` | rewrite |
| `acme.gooo.pl` | `/appearance` (session) | rewrite; (no session) 302 apex login with absolute `returnTo` |
| `acme.gooo.pl` | `/acme/items?x` | 301 `https://acme.gooo.pl/items?x` |
| `acme.gooo.pl` | `/terms?group_id=g` | 301 `/group/g/terms` |
| `acme.gooo.pl` | `/search?q=a`, `/events`, `/oauth2/authorize`, `/home` | 301 apex, same path and query |
| `www.gooo.pl` | `/x` | 301 `https://gooo.pl/x` |
| `mail.gooo.pl`, `a.b.gooo.pl` | `/x` | 301 `https://gooo.pl/` |
| `gooo.pl` | `/acme/groups?x=1` | 301 `https://acme.gooo.pl/groups?x=1` |
| `gooo.pl` | `/mail/groups`, `/<70-char slug>` | today's rules |
| `ACME.gooo.pl:443` | `/` | rewrite `/acme` (case and port ignored) |
| `acme.lvh.me` (base `http://lvh.me:5174`) | `/` | rewrite `/acme` |
| `lvh.me` (base `http://lvh.me:5174`) | `/acme` | 301 `http://acme.lvh.me:5174/` |
| any | any, base empty / `http://localhost:5174` / `http://127.0.0.1` | today's decision |

The matcher gains `icons/` in its exclusion list.

### D. Routing facade
13. **Server side.** The root layout reads `headers().get("host")` and the parsed config (`lib/publicHostServer.ts`), computes `currentLabel` (the label when the host is a subdomain with `hasSubdomain`, else `null`) and passes `publicHost = {config, currentLabel}` to `Providers`. `Providers` renders a `PublicHostContext` provider (context object and `usePublicHost` hook in a `.ts` module), so server and client render identical hrefs.
14. **Browser store.** `routing/publicHostStore.ts` (leaf, `.ts`) exports `setBrowserPublicHost(value)` and `browserPublicHost()` (default: feature off). `Providers` calls the setter in its render body, guarded by `typeof window !== "undefined"`; this runs before any descendant layout effect, `AuthProvider`'s `reconcileSession` included. The value never lives in module state on the server. Readers: `auth/session.ts`, `api/client.ts`, `replaceAddress`.
15. **`resolveHref(internalHref, {config, currentLabel})`** (pure, `subdomains.ts`) returns `{href, crossHost}`:
    - absolute `http(s)://` input → unchanged, `crossHost: true`;
    - feature off → unchanged, `crossHost: false`;
    - on a subdomain: internal `/<currentLabel>` or `/<currentLabel>/x` → `/` or `/x`, same host;
    - internal `/<org>/x` with `hasSubdomain(org)` and `org !== currentLabel` → `<scheme>://<org>.<hostname>[:port]/x`, cross-host;
    - any other internal path while on a subdomain → `<apex origin><path>`, cross-host;
    - on the apex, any non-subdomain path → unchanged, same host.

    Query and fragment are kept.
16. **The facade works on internal paths end to end.** Define `internalPathname(raw, publicHost)`: on a subdomain, when `raw` is neither `/<label>` nor starts with `/<label>/`, it returns `/<label>` + (`raw === "/" ? "" : raw`); otherwise `raw` unchanged. Then:
    - `useAppPathname()` = `normalizeAppPath(internalPathname(usePathname(), publicHost))`;
    - the private `resolveTo(to, pathname)` receives `internalPathname(usePathname(), publicHost)` in `useAppNavigate`, `Link` and `useAppSearchParams`, so `?x=1` / `#h` targets and `setSearchParams` build `/<label>/…?x=1`;
    - each navigation computes the internal target `to` first; `setNavigationState(to, state)`, `recordNavigation({url: to})` and `interceptNavigation({pathname: pathnameOf(to)})` use it; then `resolveHref(to, publicHost)` gives the output;
    - same-host: `Link` passes `href` to `NextLink`, `navigate` passes it to `router.push/replace`;
    - cross-host: `Link` renders a plain `<a href>` (no prefetch, no navigation state, no `recordNavigation`); `navigate`/`Navigate` call `window.location.assign(href)` (or `replace` for `replace: true`); navigation state is never set;
    - `useNavigationState` keeps reading by `useAppPathname() + useAppSearch()`, which now equals the internal key written above;
    - `replaceAddress(path)` takes an internal path and writes the same-host `href` from `resolveHref(path, browserPublicHost())`; its only callers are apex-only pages (`PluginPageRoute`, `SceneEditorPage`).

    On the apex and with the feature off, every output equals today's.

### E. Session and login
17. `auth/session.ts`, reading `browserPublicHost().config` when the feature is on:
    - `setSession(jwt)`: first expires the host-only `auth_token` (no `Domain`), then writes localStorage and the cookie with `Domain=<cookieDomain>`;
    - `clearSession()`: expires both the domain cookie and the host-only cookie;
    - `reconcileSession()` is cookie-wins: it reads every `auth_token` entry (`readCookieTokens()`); when there is more than one, it expires the host-only copy and reads again (the survivor is the domain cookie). A valid cookie is adopted with `setSession`; with none, it calls `clearSession()` (localStorage cleared too).

    `readCookieToken()` (first entry, used by `initialTokenFor`) is unchanged. With the feature off, all functions behave exactly as today and the existing `session.test.ts` passes unchanged.
18. `utils/url.ts` gains `isSafeReturnTarget(value, config)`. It accepts a relative safe path (`isSafeReturnPath`), or an absolute URL that has: the configured scheme; a hostname equal to the apex hostname or `<label>.<hostname>` with `hasSubdomain(label)`; a port equal to the configured port; no userinfo; no control characters. `AuthGuard` uses it for `returnTo` (a full load via `replaceDocument`).
19. On a subdomain, the 401 handler (`api/client.ts`, via `browserPublicHost()`), `logout` (`AuthContext.tsx`) and the proxy `/appearance` rule send the user to the **apex** `/login`, with `returnTo` = the absolute current URL (401) or no `returnTo` (logout).
20. **`AuthSheet` on a subdomain** (`component:authsheet-subdomain`):
    - it keeps the title, ✕ and message;
    - it replaces `AuthTabs` with "Logowanie odbywa się na **gooo.pl**. Po zalogowaniu wrócisz od razu na tę stronę." (the displayed name is the base hostname);
    - below that, two full-width links: "Zaloguj się na gooo.pl" (`BTN_PRIMARY`) and "Załóż konto na gooo.pl" (`BTN_GHOST`), pointing at `<apex origin>` + `authPath(tab, <absolute current URL>)`.

    `initialTab` decides which link comes first. The apex keeps the current form.

### F. Public URLs and metadata
21. `usePublicUrl()` (hook) and `publicUrl(internalPath, config)` (pure) build the canonical absolute URL of an internal path: the subdomain form for Organization paths with a subdomain, otherwise `<apex origin><path>`. With the feature off they fall back to `useOrigin()` + path (today's behaviour). They replace `window.location.origin` and `useOrigin` in:
    - `ShareButton`, `EventInfo`, `TermInfo`, `ItemStatus`;
    - `TakeSuccessSheet`, `SwapAcceptSuccessSheet`;
    - `GroupsView`, `TermCards`, `JoinCodeCard`.
22. **Canonical metadata.** A helper `withCanonical(metadata, internalPath, config)` in `lib/publicMetadata.ts` adds `metadataBase`, `alternates.canonical` and `openGraph.url` (merged into the existing `openGraph` object, which a page's metadata replaces wholesale). With the feature off, or when the source is missing, it returns `metadata` unchanged. Sources per page:

    | Page (`app/(public)/[slug]/…`) | `generateMetadata` | Slug source | Canonical internal path |
    |---|---|---|---|
    | `page.tsx` (home) | existing | `organization.slug` from `getPublicOrganizationOnServer` | `/<slug>` |
    | `groups`, `items`, `meetings` | **new** | URL `params.slug`, kept only when `getPublicOrganizationOnServer(slug)` is non-null (memoised per request; the layout already makes this call) | `/<slug>/groups` etc. |
    | `group/[groupId]/terms` | **new** | same as above | `/<slug>/group/<groupId>/terms` |
    | `event/[eventId]` | existing | `event.author_slug` from `getEventOnServer` | `/<author_slug>/event/<id>` |
    | `group/[groupId]/term/[termId]` | existing | `circle.organizer_slug` from `getPublicCircleOnServer`; omitted when null | `/<organizer_slug>/group/<g>/term/<t>` |
    | `product/[id]` | existing | URL `params.slug`, kept only when the Organization exists (`ItemDetailsResponse` has no owner slug; `itemPageViewState` corrects a wrong slug client-side) | `/<slug>/product/<id>` |
    | `appearance` | none | — | — |

    No new `api/server.ts` loader is needed. The server config comes from `lib/publicHostServer.ts`.

### G. Canonical owner redirects and cross-host state
23. `resolveEventView` gains `{kind: "redirect"}`: when `event.author_slug` differs from the URL slug, it redirects to `eventPath(author_slug, id) + search`. The term view (`termViewState.ts`) does the same with `circle.organizer_slug` when it is non-null and differs. The group-terms, product and owner-items redirects already exist and become cross-host through the facade with no change of their own.
24. `EventCreateView` navigates to `eventPath(...) + "?saved=1"`. `EventPage` shows "Wydarzenie „<name>” zapisane" once the event has loaded, then strips the param with `setSearchParams(…, {replace: true})` (scroll kept; internal path per §D.16).
25. `ItemCreateView` appends `?photosFailed=N` and/or `descriptionFailed=1` (only when non-zero or true). `FailedPhotosNotice` reads them instead of `useNavigationState`, then strips them the same way. `ItemCreatedState` is removed if it has no other users.
26. Place pickers (`LocationPicker`, `PlaceField`) and their `pickedLocation` state stay as they are: every form using them is on the apex panel.

### H. Founding and the owner address card
27. **`/organization` form** (`screen:org-founded`, panel 1): with the feature on and a non-blank name, the form shows the hint below the name field: "Twoja strona będzie pod adresem **<preview>.<base>** (ostateczny adres nadamy po założeniu)." (`<preview>` = `previewSlug(name)`). When the preview fails `hasSubdomain` (in practice only the 63-character cap case), the hint shows `<base>/<preview>` instead.
28. **After founding**: a full navigation to `publicUrl("/<slug>") + "?welcome=1"` (an absolute URL, so `navigate` treats it as cross-host). The existing-owner redirect from `/organization` goes through the facade, so it is cross-host as well.
29. **Welcome banner** on `OrganizationOwnerPage` (owner viewers only, `screen:org-founded`, panel 2):
    - "🎉 Twoja organizacja jest gotowa";
    - "Ma własny adres — możesz go wysłać rodzicom albo wkleić na plakat.";
    - the address shown without its scheme;
    - "Kopiuj", which copies the full URL and turns into "✓ Skopiowano".

    It is shown when `welcome=1` arrives. The param is stripped on read (scroll-preserving `replace`), and the banner stays for that page view.
30. **"Adres Twojej strony" card** (`screen:owner-address-card`): shown on `OrganizationOwnerPage` to the owner only, when the feature is on. It contains:
    - the address (`<slug>.<base>`, or `<base>/<slug>` for the variant);
    - "Kopiuj" (clipboard, full URL);
    - "Udostępnij" (the `ShareButton` behaviour: `navigator.share`, falling back to the clipboard);
    - the footnote "Widoczne tylko dla Ciebie.".

    In the variant, the footnote becomes "Ta nazwa jest za długa na osobną subdomenę, więc strona działa pod adresem gooo.pl." when the slug is longer than 63 characters, otherwise "Ten adres nie może być osobną subdomeną, więc strona działa pod adresem gooo.pl.". The base hostname is interpolated into both texts.

### I. Backend e-mail links
31. `email/sending.py::_context` keeps `link_path` and adds `link_url = infrastructure/organizations_acl.py::public_link_url(_app_path(link_path))` (`None` when `link_path` is absent). `public_link_url(path)`:
    - parses `settings.app_public_base_url` with `public_host`;
    - when the feature is on and the path's first segment passes `has_subdomain` → `<scheme>://<seg>.<hostname>[:port]<rest or />`;
    - otherwise → `base_url + path`.

    It does no database lookup: every top-level app route is reserved and person paths are UUID-shaped, so any other first segment is an Organization slug.

    The templates `notification.html.j2` and `notification.txt.j2` set `cta_url = link_url or (base_url ~ "/")`. The unsubscribe, settings, logo and account-token URLs stay on the apex.

    **Existing tests that change** (the only ones):
    - `tests/test_email_sending.py::test_runSendBatch_notificationLinkPath_alwaysOnTheAppHost`: the row `("/swaps/1", "https://gooo.test/swaps/1")` becomes `("/messages/1", "https://gooo.test/messages/1")` (`swaps` is not reserved, so it would now count as an Organization slug); the `@evil.test/x` row stays.
    - `tests/test_email_rendering.py::test_renderNotification_escapesMessage_fallsBackToStart_andCarriesFooter`: the context gains `"link_url": None` (required under `StrictUndefined`); its fall-back-to-start assertion stays.

    New rows: subdomain slug, non-conforming slug (70 characters, `mail`), app path, feature off (`http://localhost:5174`), base with a port.
32. **Base-URL check for lvh.me.** `app/config.py::_LOCAL_BASE_URL` becomes `http://(localhost|127\.0\.0\.1|lvh\.me)(:\d{1,5})?(/.*)?`, so `EMAIL_ENABLED=true` with `APP_PUBLIC_BASE_URL=http://lvh.me:5174` starts. Subdomains of lvh.me are not needed there (the base is the apex). A config test covers `http://lvh.me:5174` accepted and `http://lvh.me.evil.tld` rejected.

### J. Infrastructure and runbook
33. nginx (`src/frontend/nginx.conf` plus a `/docker-entrypoint.d/` script in `nginx.Dockerfile`):
    - every existing location, rate limit and log format moves unchanged into a shared include (`locations.conf`), included by the port-80 server and, when TLS is on, the 443 server;
    - the script parses `APP_PUBLIC_BASE_URL` into the base **hostname** (no port, for `map $host` — `$host` never carries a port) and the apex **origin** (scheme, hostname and port, for redirect targets), and writes them into a generated `map`/`set` include;
    - on subdomain hosts, `/oauth2/*`, `/.well-known/*` and `/plugins/*` → 301 to `<apex origin>$request_uri`;
    - `proxy_set_header Host $host` and `X-Forwarded-Proto $scheme` stay;
    - when certificate files are mounted: `listen 443 ssl` for the apex and `*.<hostname>`, and the port-80 server only answers 301 to `https://$host$request_uri`;
    - with the variable empty or the feature off, the generated include is empty and the config is today's.

    Ports and the certificate mount are configurable in compose, with defaults that keep the current `5174:80` and no TLS.
34. `next.config.ts` gains `allowedDevOrigins: ["lvh.me", "*.lvh.me"]`. Dev setups:
    - docker (nginx on 5174): `APP_PUBLIC_BASE_URL=http://lvh.me:5174` in the root `.env` (compose passes it on);
    - host `next dev` on 5173: `next dev` does not read the root `.env`, so set `APP_PUBLIC_BASE_URL=http://lvh.me:5173` in `src/frontend/.env.local` or the shell. The base URL's port must be the port the browser uses.
35. Runbook in `architecture.md` (section "Organization subdomains"), with `.env.example` comments:
    1. **Zone check (before go-live).** List every existing name in the gooo.pl zone in the DNS provider's panel (read-only). Add each label (e.g. a Mailgun `mg` or tracking `email` name) to `RESERVED_SLUGS` (the TS set follows through the parity test). Run the read-only query `SELECT slug FROM organizations WHERE slug IN (<names>)`; a match simply stays on the apex. Any such name served by a third party over HTTP(S) receives the domain-wide `auth_token` cookie: turn its click/open tracking off or move it to another domain. Never point an HTTP-serving name at a third party while the cookie is domain-wide.
    2. DNS A/AAAA records for the apex and `*`.
    3. certbot DNS-01 wildcard plus apex certificate (`<dns-plugin>` placeholder), renewal with an nginx reload, and the certificate mount.
    4. Ports 80/443.
    5. `APP_PUBLIC_BASE_URL=https://gooo.pl` on backend, web and frontend.
    6. `AUTH_COOKIE_SECURE=true`.
    7. Google console: the GIS origin on the apex only, the Maps key referrer `https://*.gooo.pl/*`.
    8. The `real_ip` note for a future fronting proxy.
    9. A read-only query listing Organizations without a subdomain (for information).
    10. Smoke checks: apex 301 with the query kept, subdomain home, `/event/<id>` and `/product/<id>` on the subdomain, the login round trip, logout on both hosts, the OAuth redirect from a subdomain, and no hydration error in the browser console on a subdomain page.
    11. Rollback: unset the variable and run `up -d`.

    Presence-only variable checks. **Never print or write secret values (no `env`/`printenv`/`cat .env`).**
36. Documentation updates: `architecture.md` and `tech-stack.md` (env var list); the `INDEX.md` summaries if their scope changes.

## Visual Design
Mockups in `analysis/design-context/` are binding inputs. The implementation-planner will attach `Visual References` to the UI task groups.

| ID | Mockup | Key UI elements | Fidelity |
|----|--------|-----------------|----------|
| `screen:org-founded` | `analysis/design-context/mockups/po-za-o-eniu-organizacji-strona-na-subdomenie.html` | Panel 1: the unchanged `/organization` card plus the address hint under the name field (bold address, ink-soft text). Panel 2: the Organization page on the subdomain with a welcome card (🎉 heading, one line of copy, an address pill with "Kopiuj" → "✓ Skopiowano") above the content | Mid: layout and copy binding, styling via existing tokens |
| `screen:owner-address-card` | `analysis/design-context/mockups/adres-strony-na-stronie-w-a-ciciela-i-wariant-bez-subdomeny.html` | An owner-only paper card under the page header: the "ADRES TWOJEJ STRONY" eyebrow, the address, "Kopiuj" and "Udostępnij" buttons, the "Widoczne tylko dla Ciebie." footnote. The variant has an apex path address and the explanatory footnote | Mid |
| `component:authsheet-subdomain` | `analysis/design-context/mockups/panel-logowania-gooo-pl-vs-subdomena.html` | The existing `ModalSheet` "Potrzebne konto" with its message. On a subdomain: the explanation with a bold base host and two full-width buttons, "Zaloguj się na gooo.pl" (primary) and "Załóż konto na gooo.pl" (ghost). On the apex, unchanged | Mid |

Styling uses the tokens and classes from `design-resources.md`:
- `rounded-[22px] border border-line bg-paper` cards;
- `BTN_PRIMARY` / `BTN_GHOST` / `BTN_LG` from `components/shared/uiStyles.ts`;
- the `font-serif` heading.

The toast and "Skopiowano" feedback use the existing `useToast`/`ToastPill` or an inline state with `role="status"`.

## Reusable Components

### Existing Code to Leverage
| Code | Path | Use |
|------|------|-----|
| `resolveProxy`, `proxy`, `config.matcher` + table tests | `src/frontend/src/proxy.ts`, `src/test/proxy.test.ts`, `src/test/proxyRuntime.test.ts` | Extend with optional `host` and config; same `it.each` tables |
| Routing facade | `src/frontend/src/routing/navigation.tsx`, `documentNavigation.ts::replaceDocument` | Single choke point for internal paths and href translation |
| `normalizeAppPath`, `isPartyId`, path builders, `PROTECTED_PREFIXES`, `isAppearancePath` | `src/frontend/src/routing/paths.ts` | Internal path builders stay unchanged (≈15 inline `/${slug}/…` sites need no edit) |
| `RESERVED_SLUGS` (both stacks) + parity test | `src/frontend/src/routing/reservedSlugs.ts`, `src/backend/app/organizations/slugs.py`, `src/frontend/src/test/reservedSlugs.test.ts` | Source of `APEX_ONLY_SEGMENTS` (frontend) and of the label set (backend); the `readFileSync` parser is extended with comment stripping |
| `isOrganizationSlug`, `organizationMetadata`/`eventMetadata`/`termMetadata`/`itemMetadata` | `src/frontend/src/lib/publicMetadata.ts` | Wrapped by `withCanonical` |
| Server loaders | `src/frontend/src/api/server.ts` (`getPublicOrganizationOnServer`, `getEventOnServer`, `getPublicCircleOnServer`, `getItemOnServer`) | Canonical slug sources; per-request memoised |
| `useClientValue`, `useOrigin` | `src/frontend/src/lib/useClientValue.ts` | Server-safe fallback for `usePublicUrl` when the feature is off |
| Session store | `src/frontend/src/auth/session.ts`, `src/test/session.test.ts` | Extend `writeCookie`/`setSession`/`clearSession`/`reconcileSession` |
| `isSafeReturnPath` | `src/frontend/src/utils/url.ts`, `src/test/url.test.ts` | Reused inside `isSafeReturnTarget` |
| `authPath` | `src/frontend/src/auth/authPaths.ts` | Apex login links (prefixed with the apex origin) |
| `AuthSheet`, `AuthPromptButtons`, `ModalSheet`, `uiStyles` | `src/frontend/src/features/auth/AuthSheet.tsx`, `components/shared/` | Subdomain branch inside the same sheet |
| `ShareButton` (`navigator.share` → clipboard) | `src/frontend/src/features/organization-public/blocks/ShareButton.tsx` | Address card "Udostępnij"; URL via `publicUrl` |
| Existing view-state redirects | `features/group-terms/groupTermsViewState.ts`, `features/product/itemPageViewState.ts`, `features/items/ownerItemsViewState.ts` | Pattern for the new event and term redirects |
| `OrganizationFoundPage`, `useCreateMyOrganization`, `OrganizationOwnerPage` | `src/frontend/src/features/organization-public/`, `src/frontend/src/hooks/` | Founding hint, cross-host navigation, banner and card host |
| `slugify`, `_generate_unique_slug`, `_is_uuid_shaped` | `src/backend/app/organizations/slugs.py`, `service.py` | Cap, reserved words, k-hex rejection |
| `_LOCAL_BASE_URL`, `email_configuration_errors` | `src/backend/app/config.py` | lvh.me accepted for dev e-mail |
| E-mail context/templates | `src/backend/app/email/sending.py::_context/_app_path`, `templates/notification.*.j2`, `tests/test_email_rendering.py`, `tests/test_email_sending.py` | `link_url` computed from the existing `_app_path` |
| `ssrSafety.test.tsx`, `renderWithRoute`, `navigationMock` | `src/frontend/src/test/` | Subdomain SSR case; the mock gains a rewritten-prefix option |
| nginx config + image | `src/frontend/nginx.conf`, `src/frontend/nginx.Dockerfile` | Locations moved into an include, otherwise unchanged |

### New Components Required
| New | Why it cannot be reused |
|-----|-------------------------|
| `routing/subdomains.ts` (`hasSubdomain`, `SUBDOMAIN_RESERVED_LABELS`, `APEX_ONLY_SEGMENTS`, `previewSlug`, `parsePublicHost`, `hostnameOf`, `internalPathname`, `resolveHref`, `publicUrl`; `isSafeReturnTarget` lives in `utils/url.ts`) | No host-aware logic exists anywhere. A leaf module, so the proxy (edge), the facade and the tests share it without import cycles |
| `PublicHostContext` + `usePublicHost` (`.ts`), `routing/publicHostStore.ts`, `lib/publicHostServer.ts` (server-only) | Hrefs must be identical on server and client (context from request headers); plain modules without React (`session.ts`, `api/client.ts`) need the same value in the browser |
| `has_subdomain`, `public_host` (Python) + `app/email/infrastructure/organizations_acl.py` | The e-mail module may import only core/db/config outside `infrastructure/` (`tests/test_module_boundaries.py`) |
| `src/backend/tests/data/subdomain_cases.json` | Single source of truth for the two-stack parity (slug and host rows) |
| `OrganizationAddressCard`, `OrganizationWelcomeBanner` (`features/organization-public/`) | New UI from the mockups; `ShareButton` is reused inside the card |
| nginx entrypoint script (`docker-entrypoint.d/`) + `locations.conf` include | The stock nginx image cannot derive a host from a URL; the TLS server must be optional and share the locations |

## Technical Approach
- **Data flow (subdomain GET)**:
  1. The browser requests `acme.gooo.pl`; nginx terminates TLS and forwards `Host $host` (no port).
  2. Next `proxy.ts`: `resolveProxy({host, …}, backendUrl, config)` rewrites to `/acme/…`.
  3. `(public)/[slug]/…` renders with `params.slug = "acme"`.
  4. The root layout passes `{config, currentLabel: "acme"}` to `Providers` (context + browser store).
  5. The facade resolves every internal path to its href.
  6. `/api` calls stay same-origin (no CORS change).
- **Data flow (apex link to an Organization)**: the internal `/acme/groups` resolves to `https://acme.gooo.pl/groups`, rendered as a plain `<a>`, which triggers a full load.
- **Ordering**:
  1. Slug rules and the predicate (both stacks plus the case table).
  2. Config parsing, context, browser store and `resolveHref`.
  3. Proxy.
  4. Facade and session.
  5. Public URLs, metadata, redirects and URL params.
  6. Founding UI, the card and `AuthSheet`.
  7. E-mail and the lvh.me config check.
  8. nginx, compose and the runbook.

  Because the feature is off when the variable is empty, each step ships safely.
- **Server safety**: no `window` during render. The host comes from `headers()` (the root layout is already dynamic through `cookies()`). Browser-only values go through `useClientValue`. The browser store is written only when `window` exists.
- **View states**: the event and term redirects extend the pure `resolve…View` functions (table-tested). The founding page keeps its two screens (form, redirect).
- **Backend**: no schema change, no migration, no new endpoint, no authorization matrix row.

## Implementation Guidance

### Testing Approach
- 2–8 focused tests per implementation step group. While a group is implemented, only its new tests run. At verification, the full suites run at least once (`uv run python -m pytest`, `npx vitest run`, `npm run typecheck`, ESLint), because every pre-existing test must still pass, apart from the two e-mail tests changed in §I.31.
- Expected test groups:
  1. Backend slug rules: cap with suffix, new reserved words, k-hex, unchanged existing rows (`tests/test_organizations.py`).
  2. Predicate parity: `subdomain_cases.json` asserted in a new `tests/test_subdomains.py` and in vitest. Rows cover slugs (valid, 63/64 characters, reserved, hyphenated UUID, 32-hex without hyphens, `k-<12 hex>`, uppercase) and hosts for `parsePublicHost`/`public_host` (`https://gooo.pl`, `http://lvh.me:5174`, `http://localhost:5174`, `http://127.0.0.1`, `http://[::1]`, empty). Vitest reads the file with `readFileSync` at runtime, never a static `import` (the web image's build context excludes `src/backend`). The set-equality case in `reservedSlugs.test.ts`.
  3. Proxy host tables (`proxy.test.ts`): the rows in §C, including ports and case.
  4. Pure tables: `resolveHref` (incl. absolute inputs), `internalPathname`, `publicUrl`, `isSafeReturnTarget` (incl. wrong port, userinfo), `previewSlug`.
  5. Facade (`navigationFacade.test.tsx`): on a subdomain, `Link to="?x=1"` and `setSearchParams` stay on the subdomain (`/groups?x=1`); navigation state handed over on the subdomain is read back by `useNavigationState`; a cross-host `Link` renders a plain anchor and `navigate` uses `location.assign`. **Hydration:** `navigationMock.ts` gains a rewritten-prefix option (`resetMockNavigation(url, patterns, {rewrittenPrefix: "/acme"})`), so `usePathname` reports `/groups` while `useParams` still yields `{slug: "acme"}`. A test renders a facade consumer once with `usePathname` = `/acme/groups` and once with `/groups` and asserts identical markup; a jsdom test renders to string with the first, then `hydrateRoot`s with the second under a `console.error` spy and expects no call. Plus an `ssrSafety` subdomain case with `initialToken`.
  6. Session (`session.test.ts`): cookie-wins, two `auth_token` entries resolved to the domain cookie, `setSession` expiring the host-only copy, `clearSession` expiring both; the feature off unchanged.
  7. UI: the `AuthSheet` subdomain branch, the founding hint (incl. reserved → `-2`), the welcome banner consume-and-strip, the address card and its variant copy, the `?saved=1` toast, the item URL-param notice.
  8. E-mail and config: `link_url` rows (§I.31), the two updated existing tests, the lvh.me base-URL check.
- Use fixed clocks only where dates matter. Use fully typed fixtures with no `as` casts.

### Standards Compliance
- `frontend/components.md`:
  - router access only through `src/routing/navigation.tsx` (no `next/link`/`next/navigation` elsewhere);
  - component modules export only components (context, store, hooks and pure helpers in `.ts`);
  - pure `resolve…View` with `it.each` tests;
  - server-safe rendering (`useClientValue`, `ssrSafety.test.tsx` case);
  - full page load after a session change (`replaceDocument`).
- `frontend/accessibility.md`:
  - the `AuthSheet` subdomain links are real `<a>` elements inside the existing focus-trapped `ModalSheet`;
  - copy feedback in `role="status"`;
  - buttons are `type="button"`.
- `frontend/data-fetching.md`: no new fetching; server reads only through the existing `api/server.ts` loaders; the founding mutation stays in `useCreateMyOrganization`.
- `frontend/css.md`: Tailwind tokens and `uiStyles` only.
- `testing/frontend-testing.md`: navigation mocked only through `src/test/navigationMock.ts` (extended, not replaced), explicit vitest imports.
- `backend/models.md` and `backend/migrations.md`: no schema change (the slug stays `String(255)` and immutable).
- Module boundaries: the e-mail module reaches organizations only through `infrastructure/organizations_acl.py` (`tests/test_module_boundaries.py`).
- `backend/security.md`:
  - no open redirect (strict `isSafeReturnTarget`, port included);
  - the cookie stays `SameSite=Lax` and `Secure` on https;
  - the domain-wide cookie never reaches a third-party host (runbook zone check);
  - the OAuth issuer is kept single (apex only via nginx);
  - no token-bearing URL in logs.
- `global/validation.md`: the base-URL check stays an allowlist (`lvh.me` added explicitly).
- `testing/backend-testing.md`: flat test files, `uv run python -m pytest`.
- `global/minimal-implementation.md`: no custom domains, no editable slugs, no speculative config.
- **CLAUDE.md secrets rule**: the runbook and any task touching configuration use presence-only checks; never print or write secret values.

## Out of Scope
- User-chosen or editable slugs; any slug data migration or renaming.
- Subdomains for persons (`/<party-uuid>`) and `k-<hash>` circles. They stay on the apex.
- Custom (own) domains, per-subdomain Google sign-in, and login forms on subdomains.
- An automated TLS container (Caddy/Traefik); certificates come from certbot on the host.
- Fixing the pre-existing `_generate_unique_slug` race.
- Admin, plugins, OAuth2 and the panel on subdomains.

## Success Criteria
- With `APP_PUBLIC_BASE_URL=https://gooo.pl`:
  - `gooo.pl/acme/groups?x=1` → 301 `https://acme.gooo.pl/groups?x=1`;
  - `acme.gooo.pl/`, `/groups`, `/event/<id>`, `/group/<g>/term/<t>` and `/product/<id>` render the Organization's pages;
  - `acme.gooo.pl/search` → 301 `https://gooo.pl/search`;
  - `acme.gooo.pl/acme/items` → 301 `/items`.
- With `APP_PUBLIC_BASE_URL=http://lvh.me:5174` (docker dev), `lvh.me:5174/acme` → 301 `http://acme.lvh.me:5174/` and the subdomain renders; the backend starts with `EMAIL_ENABLED=true`.
- An Organization with a 70-character or `mail` slug is still served at `gooo.pl/<slug>` with no redirect. Its owner card shows the variant.
- A new Organization never gets a slug longer than 63 characters, a reserved slug or a `k-<12 hex>` slug.
- Logged in on the apex, a subdomain shows the user as logged in. A logout on either host logs the user out on both after the next load.
- On a subdomain, every in-page link to the own Organization stays on the subdomain with no `/acme` prefix, query-only navigations and `setSearchParams` stay there too, and app links go to the apex. The facade markup is identical for both `usePathname` forms and the jsdom `hydrateRoot` test logs no error.
- The share, copy, canonical and `og:url` values of Organization pages are subdomain URLs. Notification e-mail CTAs for Organization pages are subdomain URLs.
- The founding hint, welcome banner, address card and subdomain `AuthSheet` match the three mockups.
- With the variable empty, localhost or an IP address: the behaviour is identical to today and every existing test passes, except the two e-mail tests updated as listed in §I.31.
- nginx starts without certificates (dev) and with them (prod). On subdomains, `/oauth2/token` and `/.well-known/…` → 301 to the apex.
