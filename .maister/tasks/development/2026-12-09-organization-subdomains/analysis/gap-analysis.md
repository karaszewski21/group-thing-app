# Gap Analysis: Organization subdomains `<org-slug>.gooo.pl`

## TL;DR
No layer is host-aware today, so every gap is about teaching the stack two hosts: the apex `gooo.pl` (the whole app) and `<slug>.gooo.pl` (the Organization's `[slug]/` subtree, unprefixed). The work centres on four choke points: `proxy.ts` (host rewrite and apex↔subdomain 301s), the routing facade (cross-host links become full page loads), `auth/session.ts` (a domain-wide cookie that must become the source of truth) and the slug rules (≤63 chars, DNS words reserved, `k-<hex>` shape forbidden). Two gaps break user flows unless decided: the in-page `AuthSheet` (password + Google login on event/item pages) and the `localStorage`-wins session reconcile, which would undo an apex logout from any subdomain. Infrastructure (TLS, wildcard DNS) does not exist at all and goes into a runbook. No new database entities. One data migration fixes existing slugs.

## Key Decisions
- Characteristics: modifies existing code (routing, session, slugs, nginx) and is UI-heavy (links, auth sheet, share URLs, founding page). No new entities and no CRUD lifecycle, because the subdomain is derived from the immutable `organizations.slug`.
- An Organization page is defined as the `[slug]/` subtree whose first segment is an Organization slug. Person profiles (`/<party-uuid>/…`) and organizer-less circles (`/k-<12 hex>/…`) share that subtree but stay on the apex (clarification 3), so the proxy has to tell the three kinds apart.
- Cookie-domain session sharing has a consequence: with `Domain=.gooo.pl`, every host keeps its own `localStorage` copy of the token. The current rule "a valid localStorage token wins" becomes wrong (see the critical decision below).
- E-mail links can stay path-based on the apex because the 301 carries them to the subdomain, and in-app bell links go through the facade. No backend host awareness is needed.

## Open Questions / Risks
- **Logout or account switch undone by a subdomain**: `reconcileSession()` prefers a valid localStorage token and rewrites the cookie from it. After a logout on the apex, opening `acme.gooo.pl` would restore the old token into the domain-wide cookie and log the user back in everywhere. After a login as another account, a subdomain would show the previous account.
- **In-page login on subdomains**: `AuthSheet` (event page, item page chat and pickup) embeds `LoginForm`, `RegisterForm` and `SocialAuthButtons`. Google GIS cannot run there (no wildcard JS origins), and the clarification says login happens only on the apex.
- **Handed-over navigation state is lost across hosts**: `useNavigationState` is an in-memory store keyed by URL. `EventCreateView` (saved toast) and `ItemCreateView` (`ItemCreatedState`) navigate from the apex panel to pages that move to the subdomain, so the toast and created-item hints disappear.
- **TLS/DNS do not exist**: no 443, no certificate tooling. Wildcard certificates need DNS-01, which needs the API of the gooo.pl DNS provider (unknown). Behind TLS, `X-Forwarded-Proto` and `real_ip` must be correct or the rate limits share one bucket.
- **Hydration/SSR**: link hrefs depend on the host, so the server render must read the host from request headers (root layout, which already reads cookies) and pass it to the client. It must not read `window`. The rewrite also makes `usePathname` expose `/<slug>/…` on the server.
- **OAuth issuer per host**: `/.well-known/*` and `/oauth2/*` reach the backend through nginx on any host, and `resolve_base_url` would advertise a subdomain issuer.
- Pre-existing: race in `_generate_unique_slug` (check-then-insert). Event, term and group-terms pages ignore the slug segment, so cross-Organization URLs render under the wrong brand.

## Summary
- **Risk Level**: Medium-High (cross-cutting session and routing changes, plus infrastructure that does not exist yet)
- **Estimated Effort**: Medium-High (frontend ≈ 25–30 files, mostly small; backend slug rules + 1 data migration; nginx; runbook)
- **Detected Characteristics**: modifies_existing_code, ui_heavy

## Task Characteristics
- Has reproducible defect: no
- Modifies existing code: yes
- Creates new entities: no (derived hostname, new config value, runbook; no tables)
- Involves data operations: no CRUD lifecycle (one data migration regenerating invalid slugs; see the Data section)
- UI heavy: yes

## Gaps Identified

### Missing Features
- **Host → path rewrite** (`src/frontend/src/proxy.ts`): `ProxyRequest` has no `host`. Needed rules, in this order:
  - `<label>.<base>` + `/x` → rewrite to `/<label>/x` for Organization-subtree paths (`/`, `/groups`, `/items`, `/meetings`, `/event/*`, `/group/*`, `/product/*`, `/appearance`).
  - Already-prefixed `/<label>/x` on its own subdomain → 301 to `/x`.
  - Any app path on a subdomain (`/login`, `/search`, `/messages`, `/account`, `/admin`, `/add`, `/oauth2/authorize`, `/home`, …) → 301 to the apex.
  - `www` and reserved labels → 301 to the apex.
  - On the apex: `/<org-slug>/…` → 301 to `https://<org-slug>.<base>/…`, with the query string kept.
  - UUID and `k-<hex>` first segments and reserved routes → unchanged.
  - The existing `/home` and removed-agenda redirects and the `/` + session → `/home` rewrite apply only on the apex. On a subdomain, `/` is the Organization home, and the removed agenda `/terms` becomes `/meetings` or `/group/<id>/terms` without the prefix.
- **Host-aware link facade** (`src/frontend/src/routing/navigation.tsx`): `Link` and `useAppNavigate` pass hrefs through unchanged. They need to:
  - map `/<own-slug>/x` to `/x` when on that subdomain;
  - map `/<other-org-slug>/x` to `https://<other>.<base>/x`;
  - map app paths to `https://<base>/path` when on a subdomain;
  - render plain `<a>` and use `window.location.assign` for cross-host targets (no prefetch or client transition).

  The ~15 inline `/${slug}/…` builders and `paths.ts` then need no change.
- **Public URL helper for sharing**: ~9 sites build share URLs from `window.location.origin`/`useOrigin` + a `/${slug}/…` path. On a subdomain that yields `acme.gooo.pl/acme/…`, and on the apex panel (`GroupsView:92`, `TermCards:149`, `JoinCodeCard:67`) it yields apex paths instead of the canonical subdomain. They need one `publicUrl(path)` helper.
- **Canonical/OG metadata**: `lib/publicMetadata.ts` has no `metadataBase`, `alternates.canonical` or `og:url`. Organization pages need the subdomain URL there.
- **Domain-wide session cookie**: `writeCookie` has no `Domain`. It needs a configurable `Domain=.<base>` (omitted for localhost and IP hosts). `clearSession` must delete both the domain cookie and any legacy host-only cookie, because two `auth_token` cookies would otherwise coexist and `readCookieToken` takes the first.
- **Cross-host return after login**: `isSafeReturnPath` accepts only relative paths. It needs to accept `https://<label>.<base>/…` with a strict host check (no open redirect). Three places build `/login` links from a subdomain and must use an absolute apex login URL with an absolute `returnTo`: `api/client.ts:47-49` (401 → `/login?returnTo=<relative>`, where the relative path would be read as an apex panel path such as `/groups`), `AuthContext.tsx:178` (logout → `/login`) and the proxy protected-prefix redirect.
- **Slug ↔ DNS label rules** (`app/organizations/slugs.py`, `service.py`):
  - no 63-character cap: a name can be up to 255 chars, and `-N` suffixes can overflow;
  - DNS and infrastructure words are not reserved: `mail`, `mx`, `smtp`, `imap`, `pop`, `ftp`, `cdn`, `dev`, `staging`, `test`, `ns1`, `ns2`, `autodiscover`, `autoconfig`, `webmail`, `status`, `docs`, …;
  - nothing forbids an Organization slug shaped like the `k-<12 hex>` circle pseudo-slug, which the proxy would then misclassify.

  Frontend parity goes through `routing/reservedSlugs.ts` + `reservedSlugs.test.ts`.
- **Configuration**: there is no base-domain setting on the `web` service. Today it has only `BACKEND_INTERNAL_URL` at runtime and `NEXT_PUBLIC_*` at build time. `next.config.ts` lacks `allowedDevOrigins`.
- **nginx host handling**: `server_name _` with `listen 80` only. Missing:
  - TLS (443) and the http → https redirect;
  - the www → apex redirect;
  - per-host blocking or redirecting of `/.well-known/`, `/oauth2/(token|register|introspect)` and `/plugins/scenes/` on subdomains;
  - correct `X-Forwarded-Proto` and `real_ip` once something terminates TLS in front.
- **Deploy runbook**: wildcard DNS `*.gooo.pl` + apex A/AAAA, a wildcard certificate via DNS-01 with renewal, Google Maps key referrers `https://*.gooo.pl/*`, the GIS authorized origin on the apex only, the backend `APP_PUBLIC_BASE_URL=https://gooo.pl`, and smoke checks. This fills part of deferred prerequisite D14.

### Incomplete Features
- **Session reconcile** (`auth/session.ts::reconcileSession`): with one shared cookie and per-origin localStorage copies, the cookie has to be the source of truth on hosts under the base domain: no cookie → clear localStorage; a cookie different from localStorage → take the cookie. Today localStorage wins, which breaks logout and account switching across hosts.
- **`AuthSheet` on public pages**: it works on the apex. On a subdomain it would offer password login (technically possible, same-origin `/api`) and a broken Google button, which contradicts "login only on the apex".
- **Owner-slug canonicalization**: the product page already redirects to the owner's slug (`itemPageViewState.ts:41`), and so does the owner items page (`ownerItemsViewState.ts:52`). These redirects must become cross-host when the target is another host. Event, term and group-terms pages have no such redirect.
- **Handed-over navigation state** (`useNavigationState`, in memory): two producers now cross a host boundary: `EventCreateView.tsx:34` and `ItemCreateView.tsx:145`.
- **Founding flow** (`OrganizationFoundPage.tsx`, `useCreateMyOrganization`): it navigates to `/${slug}` and never shows the new address. That becomes a cross-host navigation, so the user leaves the apex panel.

### Behavioral Changes Needed
- Apex `/<org-slug>/…`: from rendering the page to a 301 to the subdomain.
- Links from the apex (search, home, bells, „Moje grupy”) to Organization pages: from client-side transitions to full page loads on another host.
- Leaving an Organization page for app pages (search, messages, account, add): from client-side transitions to full page loads on the apex.
- Logout: from clearing one host-only cookie to clearing the domain cookie and the legacy cookie. Every other host's localStorage copy is dropped on its next boot.
- Over-long or newly reserved existing slugs: regenerated by a data migration (demo data, no grandfathering). Stored notification `link_path`s that point at old slugs go stale (accepted, demo).

## User Journey Impact Assessment

| Dimension | Current | After | Assessment |
|-----------|---------|-------|------------|
| Reachability | `gooo.pl/<slug>` (typed or linked) | `<slug>.gooo.pl`, and old paths 301 there | ✅ improved, as long as the 301 keeps query strings |
| Discoverability of the address | 3/10: never shown; the founder only sees the URL bar | 8/10 if shown on the founding success page and in `/organization` with a copy button | +5 (needs the founding and panel UI change) |
| Flow integration | One SPA, client transitions everywhere | Full page loads at every apex ↔ subdomain boundary; login round-trips to the apex | ⚠️ acceptable, but the handed-over toasts and the AuthSheet need fixes or they degrade |
| Multi-persona | Anonymous, logged-in, owner (in-place editing via `?design=1`), admin (stats on the public page) | The same on the subdomain thanks to the shared cookie. Admin and plugin editing stay on the apex. The owner's design sheet works on the subdomain (same-origin `/api`, Bearer from localStorage after reconcile) | ✅ if reconcile is fixed |

Personas:
- **Anonymous visitor**: reads everything on the subdomain. „Zaloguj się” must go to the apex and come back via an absolute `returnTo`.
- **Logged-in user**: RSVP, reserve and chat on the subdomain work through the shared cookie. Chat itself (`/messages`) opens on the apex.
- **Owner**: edits the page in place on the subdomain. The panel (`/organization`, `/organization/stats`, `/plan`) stays on the apex.
- **Admin**: `/admin` only on the apex. The admin stats panel on the public Organization page works on the subdomain.

## Data Lifecycle Analysis
Not applicable as CRUD. The subdomain is a read-only projection of `organizations.slug`, which is generated once at founding (`create_own_organization`), never updated (PATCH rejects it), and never deleted (an Organization cannot be deleted; losing its active OWNER makes its pages 404, and the subdomain 404s the same way through the same backend reads). There are no orphaned operations. The only data operation is a one-time data migration regenerating slugs that break the new rules (>63 chars, a newly reserved word, or `k-<12 hex>` shape). Existing notifications and e-mail payloads with the old slug become stale links (demo data, accepted).

## Edge Cases Checked (requested by orchestrator)

| Case | Current | Needed |
|------|---------|--------|
| Person profile `/<party-uuid>/…` | apex, `[slug]/page.tsx` `isPartyId` branch | Stays on the apex. A person who founded an Organization is redirected client-side to the Organization's pages ("party URLs answer with the Organization-first owner"), and that redirect must go through the facade and become cross-host |
| Circle `/k-<hash>/group/…/term/…` | apex; the backend ignores the segment | Stays on the apex. Forbid `k-<12 hex>` as an Organization slug so the pattern is unambiguous |
| Unknown label `foo.gooo.pl` | — (wildcard DNS resolves every label) | Next `not-found` (the backend read 404s) with a link to the apex. Multi-level labels (`a.b.gooo.pl`) are outside the wildcard certificate and get no handling |
| Organization without an active OWNER | 404 on `/<slug>` | The same 404 on the subdomain (no extra code) |
| Org B's event/term under `acme.gooo.pl` | renders under A's slug on the apex too | Canonical redirect to the author's or organizer's host (decision below) |
| Reserved labels (`www`, `api`, `admin`, `mail`, …) | — | `www` → 301 apex; other reserved labels → 301 apex root |
| E-mail links | `APP_PUBLIC_BASE_URL` + `/{slug}/…` | Work via the apex 301 (one hop); optional direct subdomain URLs (decision below) |
| In-app bell links | `link_path` navigated in-app | Translated by the facade, no backend change |
| Local dev | `next dev` :5173, single host | The feature is off when the base domain is unset. Manual testing via `lvh.me` or `*.localhost` + `allowedDevOrigins` (decision below) |
| Logout | clears localStorage + host-only cookie | Clear the domain cookie + the legacy host-only cookie; cookie-wins reconcile on other hosts |
| `/home` rewrite and protected prefixes on a subdomain | — | `/` on a subdomain = Organization home (no `/home` rewrite). A protected path on a subdomain → 301 to the apex path, and the apex then handles login |
| OAuth2 / `.well-known` / plugins on a subdomain | served by nginx on any host | Apex only. The subdomain redirects to the apex (nginx) |

## Issues Requiring Decisions

### Critical (Must Decide Before Proceeding)
1. **Session source of truth across hosts** (`session-reconcile-cookie-wins`): today a valid localStorage token beats the cookie, so a subdomain tab revives a session logged out on the apex and keeps the old account after an account switch.
   - Options: [A] On a configured base domain the shared cookie is the source of truth: no cookie → localStorage cleared, a different cookie → adopted. [B] Keep localStorage-wins (logout and account switch are broken across hosts).
   - Recommendation: A. It is the only option under which the "wspólna sesja" from clarification 1 behaves correctly. Without a base domain (dev) the behaviour stays as today.
2. **In-page login sheet (`AuthSheet`) on a subdomain** (`authsheet-on-subdomain`): event and item pages open a sheet with password login, registration and Google.
   - Options: [A] On a subdomain the sheet is replaced by „Zaloguj się / Załóż konto na gooo.pl” links to the apex with an absolute `returnTo` back to the page. [B] Keep password login and registration in the sheet on the subdomain and hide only Google. [C] Leave it unchanged (the Google button fails on subdomains).
   - Recommendation: A. It matches the binding clarification "login only on the apex", keeps one login surface, and Google works because login happens on the apex.

### Important (Should Decide)
1. **How the proxy recognises an Organization slug** (`org-slug-detection`)
   - Options: [A] By shape: a first segment that is not a reserved route, not UUID-shaped and not `k-<12 hex>` → 301 to the subdomain. An unknown slug lands on the subdomain's 404. [B] A backend lookup per apex request (exact, but adds a call to every `/<x>` request).
   - Default: A, plus forbidding `k-<12 hex>`-shaped slugs in `_generate_unique_slug`.
   - Rationale: a pure, table-testable proxy with no extra latency; a 404 on a nonexistent subdomain is as clear as a 404 on the apex.
2. **Wrong-host event/term/group pages** (`cross-org-canonical`)
   - Options: [A] Add an owner-slug canonical redirect to the event, term and group-terms views, as the product page already has (cross-host via the facade). [B] Leave them rendering under any slug.
   - Default: A.
   - Rationale: a branded subdomain must not show another Organization's content; this also fixes canonical metadata.
3. **Handed-over state across hosts** (`cross-host-navigation-state`): event-saved toast, item-created hints.
   - Options: [A] Carry it in a one-shot URL parameter that the target page consumes and strips. [B] Drop these toasts when the target is on another host.
   - Default: A.
   - Rationale: these confirmations are the user's only feedback after creating something.
4. **E-mail links** (`email-link-host`)
   - Options: [A] Keep apex path links (`APP_PUBLIC_BASE_URL` + `/{slug}/…`); the 301 forwards them. [B] Have the backend emit subdomain URLs (needs the base domain plus an Organization-slug test in `email/sending.py`).
   - Default: A.
   - Rationale: no backend host awareness and one cheap redirect hop. Bell links are translated by the facade anyway.
5. **Configuration** (`config-variable`)
   - Options: [A] One runtime variable on `web`, `APP_PUBLIC_BASE_URL` (the same name and value as the backend, e.g. `https://gooo.pl`). The base host, the cookie domain (omitted for localhost/IP) and the scheme are derived from it. The root layout hands it to the client through context, so no rebuild is needed. Subdomains are off when it is empty. [B] A build-time `NEXT_PUBLIC_APP_BASE_DOMAIN` (needs a web rebuild per environment). [C] Separate `APP_BASE_DOMAIN` + `AUTH_COOKIE_DOMAIN`.
   - Default: A.
   - Rationale: one name across the stack; the proxy and the server render need it at runtime anyway.
6. **Local development of subdomains** (`dev-subdomains`)
   - Options: [A] `lvh.me` (public wildcard DNS → 127.0.0.1; the shared cookie works) documented as opt-in, with `allowedDevOrigins`. [B] `*.localhost` (no external DNS, but browsers refuse `Domain=localhost` cookies, so a subdomain is anonymous in dev). [C] Only unit tests of the pure proxy and facade functions; no manual subdomain dev.
   - Default: A, with C as the automated baseline.
   - Rationale: the default stays off, so nobody's dev setup changes.
7. **Existing invalid slugs** (`slug-data-migration`)
   - Options: [A] A data migration regenerating slugs that are >63 chars, newly reserved or `k-<hex>`-shaped (stale notification links accepted). [B] No migration; such Organizations simply get no subdomain.
   - Default: A.
   - Rationale: project memory says demo data with no grandfathering; one rule for everyone.
8. **TLS terminator and DNS provider for the runbook** (`tls-dns-runbook`)
   - Options: [A] certbot with the DNS provider's plugin on the VPS host (DNS-01, wildcard + apex), with certificates mounted into the nginx container, which gains `listen 443` and a :80 → https redirect. [B] Caddy in front of nginx (needs a build with the provider's DNS module). [C] Cloudflare as DNS + proxy (its free certificate covers `*.gooo.pl`; the origin keeps a self-signed or origin certificate).
   - Default: A. The user has to name the DNS provider of gooo.pl, because DNS-01 needs that provider's API.
   - Rationale: least new moving parts, and it keeps the current nginx image.
9. **Subdomain restrictions in nginx** (`nginx-host-map`)
   - Options: [A] An nginx `map $host` built from a template with the base domain (envsubst) that sends `/.well-known/`, `/oauth2/*` and `/plugins/scenes/` on subdomains to the apex and sets `real_ip`/`X-Forwarded-Proto` from the TLS layer. [B] Leave nginx host-agnostic, so a subdomain would advertise its own OAuth issuer.
   - Default: A.
   - Rationale: keeps the OAuth issuer and plugin origins single.
10. **Where the new address is shown** (`address-discoverability`)
    - Options: [A] The founding success page plus the `/organization` panel, with a copy button. [B] Also in the owner page header. [C] Nowhere (users find it in the URL bar).
    - Default: A.
    - Rationale: the founder needs to know and share the address; it is not shown anywhere today.
11. **Person profiles stay on the apex** (`person-pages-scope`)
    - Options: [A] Yes, only Organization slugs get subdomains (clarification 3). [B] Also give people subdomains (no slug exists for persons).
    - Default: A.

## Recommendations
- Keep the proxy rules a pure function (`resolveProxy({host, method, pathname, search, hasSession}, config)`) with `it.each` tables, and the facade translation a pure `resolveHref(href, currentHost, config)` helper with its own table tests. Components keep using the facade unchanged.
- Read the host on the server from `headers()` in the root layout (already dynamic because of `cookies()`), never from `window`, and extend `ssrSafety.test.tsx` with a subdomain case.
- Backend: limit the work to slug hardening (cap 63 with room for `-N`, strip a trailing `-`, extra reserved words, reject `k-<12 hex>`), parity with `reservedSlugs.ts`, tests in `test_organizations.py`, and the data migration with a downgrade-then-upgrade test.
- Feature-flag the whole feature through the empty-base-domain default so dev, the test suites and the current deploy behave exactly as today.
- Runbook in `architecture.md`, in this order:
  1. DNS records (apex + `*`), wildcard certificate (DNS-01) with renewal, nginx 443.
  2. Set `APP_PUBLIC_BASE_URL` on backend and web.
  3. Google console: Maps referrers `*.gooo.pl/*`; GIS origin on the apex only.
  4. `AUTH_COOKIE_SECURE=true`.
  5. Smoke: apex 301, subdomain page, login round-trip, logout on both hosts.

  Presence-only checks of variables, never printed values.

## Risk Assessment
- **Complexity Risk**: Medium. Each change is small, but they interlock (proxy ↔ facade ↔ session ↔ SSR).
- **Integration Risk**: High. A new TLS layer, wildcard DNS, and the Google console all sit outside the repo and are performed by the user.
- **Regression Risk**: Medium. The facade is used by every link, so a wrong translation breaks navigation app-wide. The session reconcile change affects every login. Mitigation: the feature is off without a base domain, plus table tests.
