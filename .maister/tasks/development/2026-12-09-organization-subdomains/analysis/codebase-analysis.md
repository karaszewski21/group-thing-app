# Codebase Analysis Report

**Date**: 2026-12-09
**Task**: Organization subdomains `<org-slug>.gooo.pl`
**Description**: When a user founds an Organization, give it a subdomain `<org-slug>.gooo.pl` (domain gooo.pl already owned) serving the Organization's public page(s).
**Analyzer**: codebase-analyzer skill (3 Explore agents: File Discovery (backend slug model), Code Analysis (frontend routing & session), Context Discovery (deploy topology & integration))

---

## TL;DR
Nothing in the stack is host-aware today: nginx is a single `server_name _` catch-all, `proxy.ts::resolveProxy` has no host input, every link is root-relative `/${slug}/...`, and the session cookie is host-only. The cleanest fit is a **host-based rewrite in `src/proxy.ts`** (`acme.gooo.pl/x` → `/acme/x`) plus a host-aware translation at the single link choke point `src/routing/navigation.tsx`, with no new backend storage (the subdomain is derived from the existing immutable `organizations.slug`). The real cost sits outside the app: wildcard DNS + wildcard TLS (DNS-01), which the repo has none of (deferred prod prerequisite D14), and slugs that are not guaranteed to be valid DNS labels (no 63-char cap, DNS-ish reserved words like `mail`/`cdn` not reserved).

## Key Decisions
- Derive the subdomain from `organizations.slug`; add no new column — the slug is already generated once, never regenerated on rename, and rejected by PATCH, so it is stable enough to be a hostname.
- Do the host → path mapping in the Next.js proxy (`src/proxy.ts`), not nginx — the proxy is a pure, table-tested function, already owns rewrites (`/` → `/home`), and nginx can stay a catch-all forwarding `Host`.
- Keep login, OAuth2 (`/oauth2/*`, `/.well-known/*`), Google sign-in, admin, plugins (scenes editor) and e-mail links on the apex — Google GIS origins allow no wildcard, the OAuth issuer is computed per host, plugin origin checks assume the apex.
- Translate links at `src/routing/navigation.tsx` (`Link`/`useAppNavigate`) rather than in the ~15 inline `/${slug}/...` builders — one choke point; on a subdomain, paths under the own slug drop the prefix, everything else becomes an absolute apex URL.
- Subdomain serves only the Organization's public pages (`[slug]/` subtree); anything else on a subdomain redirects to the apex.

## Open Questions / Risks
- **Slug ↔ DNS label**: `slugify` has no length cap (name ≤255 → slug can exceed the 63-char DNS label limit; 255 + `-2` even overflows `String(255)`). Need a cap (≤63) for new slugs and a policy for existing over-long slugs (no subdomain vs. migration). "Demo code, no back-compat" memory suggests fixing from scratch is acceptable.
- **Reserved words**: DNS/infra labels (`mail`, `mx`, `smtp`, `cdn`, `staging`, `dev`, `ns1`, `autodiscover`, ...) are not in `RESERVED_SLUGS`; backfill 0013 never checked reserved words — existing data may collide.
- **Session across subdomains**: `auth_token` cookie has no `Domain` → logged-out on every subdomain. Options: `Domain=.gooo.pl` (cheap SSO via `reconcileSession`, but exposes a JS-readable JWT to every subdomain; `clearSession` must delete with the same Domain; needs a configurable domain for dev) vs. anonymous-only subdomain with "log in on gooo.pl" redirects. Org pages contain logged-in actions (RSVP, reserve, chat). Needs a user decision.
- **Infra**: no TLS termination exists anywhere (no certbot/Caddy/Traefik, no 443). Wildcard cert requires DNS-01 with the DNS provider's API. `X-Forwarded-Proto` would say `http` behind an external TLS proxy; `real_ip` must be added or all `limit_req` zones share one bucket (architecture.md:888/1112).
- **Duplicate content / SEO**: no `metadataBase`, canonical or `og:url` (`lib/publicMetadata.ts`); same page on apex and subdomain. Decide whether apex `/<slug>` 301s to the subdomain or stays canonical.
- **Cross-org content**: event/term pages ignore the slug (`acmeA.gooo.pl/event/<orgB event>` would render) — same as apex today, but more visible under a branded host.
- **Local dev**: `next.config.ts` lacks `allowedDevOrigins`; subdomain testing needs `*.localhost`/`lvh.me` and a configurable base domain.
- Race in `_generate_unique_slug` (check-then-insert, no retry) is pre-existing; only relevant if the slug rules are touched.
- Slug is reserved forever (no Organization delete); an Organization losing its active OWNER 404s — subdomain should 404 the same way.

---

## Summary

Organization slugs already exist, are immutable, unique and DNS-character-safe, and every public Organization page lives under the Next.js route subtree `src/app/(public)/[slug]/`, read anonymously by slug from the backend. What is missing is host awareness in every layer: nginx, the Next proxy, the link builders, share URLs, metadata, the session cookie and the deploy (DNS/TLS). The change is mostly frontend + infrastructure; the backend needs only slug-rule hardening (length cap, extra reserved words) and possibly a configurable base domain.

---

## Files Identified

### Primary Files

**src/frontend/src/proxy.ts** (71 lines)
- Pure `resolveProxy({method, pathname, search, hasSession})` — no host field; rule order: `/home` → `/` redirect, removed-agenda redirect, `/` + session → rewrite `/home`, `POST /oauth2/authorize` → backend, `PROTECTED_PREFIXES` → `/login?returnTo`.
- Natural place for the subdomain rewrite; matcher excludes `api/`, `_next/`, `assets/`, `.well-known/`, `favicon.ico`, `icons.svg` (these then work same-origin on the subdomain).

**src/frontend/src/routing/navigation.tsx** (237 lines)
- Facade for `Link`/`useAppNavigate`/`useAppParams`; passes hrefs unchanged today — the single choke point for host-aware href translation.

**src/frontend/src/routing/paths.ts** (201 lines)
- `ownerPagePath`, `organizationGroupsPath`, `groupTermsPath`, `eventPath`, `designPath` — root-relative `/${slug}/...` builders.

**src/frontend/src/auth/session.ts** (95 lines)
- localStorage + non-HttpOnly `auth_token` cookie `Path=/; SameSite=Lax; Secure on https`, no `Domain` (host-only); `reconcileSession` copies a valid cookie into localStorage; `clearSession`.

**src/backend/app/organizations/slugs.py** (106 lines)
- `RESERVED_SLUGS` (lines 19–87, ~50 words incl. `www`, `api`, `admin`, `app`, `static`, `assets`, `home`, `login`, `panel`) and `slugify` (89–106: Polish transliteration, NFKD ascii, lowercase, `[^a-z0-9]+` → `-`, strip, fallback `organizacja`; no length cap).

**src/backend/app/organizations/service.py** (259 lines)
- `_generate_unique_slug` (48–64: `-2`, `-3` suffixes while reserved / UUID-shaped / taken; no retry on race); `create_own_organization` (160–201, idempotent, behind `POST /api/organizations/mine`).

**src/frontend/nginx.conf** (141 lines)
- Single `server { listen 80; server_name _; }`; sets `Host $host`, `X-Forwarded-Host $host`, `X-Forwarded-Proto $scheme`; `limit_req` zones `public_reads`, `auth_flows`, `scene_uploads` on `$binary_remote_addr`; `/api/` → backend:8080, `/oauth2/(token|register|introspect)` and `/.well-known/` → backend, `/plugins/scenes/` static, `/` → web:3000. Built by `src/frontend/nginx.Dockerfile`.

**src/frontend/src/app/(public)/[slug]/** (route subtree)
- `page.tsx` (org or party profile, `isPartyId` branch), `layout.tsx` (`ServerThemeProvider` palette from a server fetch), `groups`, `items`, `meetings`, `event/[eventId]`, `group/[groupId]/terms`, `group/[groupId]/term/[termId]`, `product` (server redirect `/${slug}`), `product/[id]`, `appearance` (redirect to `designPath`), `error.tsx`, `loading.tsx`, `not-found.tsx`. This is what a subdomain would serve.

### Related Files

**src/backend/app/organizations/models.py** (169 lines) — `organizations.slug` `String(255)` unique (line 90); trigram index on `fold_pl(slug)`.
**src/backend/alembic/versions/0013_organizations_slug.py** — unique constraint (line 65); backfill did not check reserved words or length.
**src/backend/app/organizations/schemas.py** — name 1–255 chars (66–67), drives the uncapped slug length.
**src/frontend/src/routing/reservedSlugs.ts** (31 lines) + **src/frontend/src/test/reservedSlugs.test.ts** — frontend top-level route list with backend parity test.
**src/frontend/src/lib/publicMetadata.ts** (74 lines) — `isOrganizationSlug` (18–20); no `metadataBase`/canonical/`og:url`.
**src/frontend/next.config.ts** (29 lines) — rewrites `/api` etc. to `BACKEND_INTERNAL_URL`; no `allowedDevOrigins`.
**src/frontend/src/api/server.ts** — anonymous server reads by slug/id, host-independent.
**src/frontend/src/utils/url.ts** (24 lines) — `isSafeReturnPath` (line 16) accepts only relative paths; `auth/AuthGuard.tsx` likewise.
**src/frontend/src/api/client.ts** — 401 → `window.location = '/login'` (47–49): on a subdomain must go to the apex login.
**src/frontend/src/auth/AuthContext.tsx** — logout (line 178).
**src/frontend/src/features/auth/useGoogleSignIn.ts** — GIS; no wildcard JS origins → apex only.
**src/frontend/src/features/organization-public/OrganizationFoundPage.tsx** + `hooks/useCreateMyOrganization.ts` — founding flow, navigates to `/${slug}`; place to show the new subdomain.
**Inline `/${slug}/...` link sites**: OrganizerChip, OrganizerHeaderBar, OwnerPageHeader, LinkStackBlock, StatsBlock, RecentItemsBlock, OwnerItemsPickup, ItemOwner, EventSignUp, ProfileOrganizerInvite, FirstTermStepperOrganizer, AccountProfileSection; helpers `utils/appHelpers.ts` (`termPublicPath`/`circleTermPath`), `organizerHelpers.ts`, `features/product/useItemRoutes.ts`.
**Share URL sites (`window.location.origin` / `useOrigin`)**: `ShareButton.tsx:19`, EventInfo, TermInfo, ItemStatus, TakeSuccessSheet, SwapAcceptSuccessSheet, `GroupsView:92`, `TermCards:149`, `JoinCodeCard:67`.
**src/backend/app/pages/router/organization_page.py**, **src/backend/app/pages/router/owner_pages.py**, **src/backend/app/pages/application/owner_pages.py** (75–89: 404 without active OWNER) — public slug reads, unchanged.
**src/backend/app/oauth2/metadata_router.py** (114 lines) — `resolve_base_url`, the only reader of `Host`/`X-Forwarded-Host` (issuer per host).
**src/backend/app/main.py** — CORS exact origin list (361–367), `allow_credentials`; not needed for same-origin `/api` on the subdomain.
**src/backend/app/config.py** (89–90) + `app/email/rendering.py` (59–66), `router.py` (146–148), `senders.py` (88–89), `sending.py::_app_path` (423–426) — `APP_PUBLIC_BASE_URL`, e-mail only; notification `link_path` values `/{slug}/...` (`pages/domain/links.py`, `pledges.py:64`, term-end scan, item actions, reservation context).
**docker-compose.yml**, **.env.example** — no domain variable; `NEXT_PUBLIC_*` baked at build time.
**.maister/docs/project/architecture.md** — D14 (line ~1079) domain deferred; real_ip warnings (888/1112).

---

## Current Functionality

An Organization is founded via `POST /api/organizations/mine`; the service generates a unique slug from the name once. Its public pages are served at `/<slug>/...` on the single app host, rendered by Next.js server pages (metadata + palette from anonymous `api/server.ts` reads) wrapping client features that read `/api/public/organizations/{slug}/...` and `/api/public/organizers/{slug}/...`. The same top-level namespace also holds `/<party-uuid>` person profiles and `k-<hash>` circle pseudo-slugs.

### Key Components/Functions

- **slugify / _generate_unique_slug**: DNS-character-safe output (no leading/trailing hyphen, no `--`), but no length cap and no DNS-specific reserved words.
- **resolveProxy**: request-level redirect/rewrite table without host.
- **Link / useAppNavigate**: routing facade; all app navigation goes through it (ESLint bans `next/link`/`next/navigation` elsewhere).
- **session.ts**: dual localStorage + host-only cookie session; root layout reads the cookie into `initialToken`; backend accepts the cookie on GET/HEAD only.
- **usePathname / normalizeAppPath**: exposes rewritten paths (existing `/home` workaround) — a subdomain rewrite will show `/<slug>/...` to client code; `useAppSearchParams` navigates to the raw pathname.

### Data Flow

Browser → nginx :80 (catch-all, forwards Host) → `web` Next standalone :3000 → `proxy.ts` (redirect/rewrite) → `(public)/[slug]` route (server reads to backend via `BACKEND_INTERNAL_URL`) → client hydrates, calls same-origin `/api/...` → nginx → backend :8080. On a subdomain the `/api` calls stay same-origin, so no CORS change is required.

---

## Dependencies

### Imports (What This Depends On)

- DNS provider (wildcard `*.gooo.pl` + apex records; API for DNS-01).
- TLS terminator (none exists; must be introduced or put in front of nginx).
- Google Cloud console (GIS Authorized JS origins — no wildcard; Maps key referrer list — wildcard supported).
- Next.js 16 proxy (`src/proxy.ts`) and App Router rewrites.

### Consumers (What Depends On This)

- **~15 frontend components/helpers** building `/${slug}/...` links (listed above).
- **~9 share-URL sites** using `window.location.origin`.
- **proxy tests** `src/test/proxy.test.ts`, `src/test/proxyRuntime.test.ts` (origin `http://app.test`).
- **E-mail/notification links** (`link_path` `/{slug}/...`, `APP_PUBLIC_BASE_URL`).
- **OAuth2 metadata** (`resolve_base_url`).
- **Founding page** and slug reserved-word parity test.

**Consumer Count**: ~30 files
**Impact Scope**: High — cross-cutting across routing, session, deploy and SEO, although each individual change is small if centralized in the proxy + navigation facade.

---

## Test Coverage

### Test Files

- **src/frontend/src/test/proxy.test.ts**: table tests of `resolveProxy` (pure; easy to extend with a `host` field).
- **src/frontend/src/test/proxyRuntime.test.ts**: proxy at runtime with origin `http://app.test`.
- **src/frontend/src/test/reservedSlugs.test.ts**: frontend/backend reserved-slug parity.
- **src/backend/tests/test_organizations.py**: founding, slug generation, PATCH rejecting slug (line 396).
- **src/frontend/src/test/ssrSafety.test.tsx**: SSR render checks incl. `initialToken` (relevant if host-dependent rendering is added).

### Coverage Assessment

- **Test count**: not counted per file; proxy and slug logic are well covered as pure functions.
- **Gaps**: no tests for host handling anywhere; no slug length test; no test of link building per host; no nginx config test; no e2e over a real subdomain (needs `*.localhost`/`lvh.me` setup).

---

## Coding Patterns

### Naming Conventions

- **Components**: PascalCase `.tsx` in `src/features/<domain>/`; components modules export only components.
- **Functions**: camelCase path builders `xxxPath(...)` in `routing/paths.ts`; backend snake_case services.
- **Files**: thin route files in `src/app/`, features in `src/features/`, tests flat in `src/test/` and `tests/test_<feature>.py`.

### Architecture Patterns

- **Style**: functional React with a routing facade; pure, table-tested proxy resolver; backend bounded contexts with ACLs.
- **State Management**: TanStack Query hooks; session in localStorage + cookie; server reads via `api/server.ts`.
- Config via env vars; `NEXT_PUBLIC_*` baked at build (a base-domain setting for the frontend would need a rebuild or a server-only var read in the proxy/root layout).

---

## Complexity Assessment

| Factor | Value | Level |
|--------|-------|-------|
| File Size | primary files 24–259 lines | Low |
| Dependencies | DNS, TLS, Google console, Next proxy, nginx | Medium-High |
| Consumers | ~30 files (links, share URLs, session, metadata) | High |
| Test Coverage | pure proxy/slug tests exist; no host tests | Medium |

### Overall: Moderate-to-Complex

Code changes can be concentrated (proxy, navigation facade, origin helper, metadata, slug rules), but the feature spans infrastructure that does not exist yet (TLS, wildcard DNS) and needs product decisions on session sharing and canonical URLs.

---

## Key Findings

### Strengths
- Immutable, unique, DNS-character-safe slugs already exist.
- All Organization public pages sit in one route subtree; backend reads are keyed by slug and host-independent.
- Single routing facade and a pure proxy resolver give two clean choke points.
- Same-origin `/api` keeps CORS out of scope; `aj_google_nonce` is host-only per path and works per host.

### Concerns
- Slug length uncapped; DNS-relevant words not reserved; legacy backfilled slugs unchecked.
- Host-only session cookie; Google sign-in impossible on subdomains.
- No TLS / wildcard DNS; `X-Forwarded-Proto` and real IP handling would be wrong behind an external TLS proxy.
- Rewritten pathnames visible to client code (`usePathname`) → double-prefix links (`acme.gooo.pl/acme/groups`) unless the proxy passes already-prefixed paths through or the facade strips them.
- Duplicate content without canonical URLs.

### Opportunities
- Introduce one config value (e.g. `PUBLIC_BASE_DOMAIN`, server-only) used by the proxy, link facade, metadata `metadataBase`/canonical and possibly e-mail links.
- Add canonical/`og:url` while at it.
- Show the subdomain on the founding success page and the owner page header.

---

## Impact Assessment

- **Primary changes**: `src/frontend/src/proxy.ts` (host input, subdomain rewrite, non-org paths → apex redirect), `src/frontend/src/routing/navigation.tsx` (host-aware href translation), `src/frontend/src/auth/session.ts` (cookie Domain if SSO chosen), `src/frontend/src/lib/publicMetadata.ts` (metadataBase/canonical), `src/backend/app/organizations/slugs.py` + `service.py` (≤63-char cap, extra reserved words), `src/frontend/src/routing/reservedSlugs.ts` (parity), `src/frontend/nginx.conf` (server_name, real_ip, forwarded proto), `docker-compose.yml`/`.env.example` (domain variable).
- **Related changes**: share-URL sites (origin helper), `api/client.ts` 401 redirect and `isSafeReturnPath` (cross-host return to apex), `useGoogleSignIn` (apex only), `OrganizationFoundPage.tsx`, `next.config.ts` (`allowedDevOrigins`), possibly e-mail `link_path` rendering, `architecture.md` + runbook (DNS/TLS/Google console steps).
- **Test updates**: extend `proxy.test.ts`/`proxyRuntime.test.ts` with host cases; facade href tests; slug length/reserved tests in `test_organizations.py`; reserved parity; SSR safety for host-dependent rendering.

### Risk Level: Medium-High

Many consumers and cross-cutting concerns (auth/session, SEO, infra/TLS), plus an infra prerequisite that does not exist. Risk drops to Medium if the session stays apex-only (anonymous subdomain with "log in" redirects) and TLS/DNS is treated as a separate deploy step.

---

## Recommendations

**Creating a new capability on top of existing code:**

1. **Slug hardening (backend)**: cap generated slugs at 63 chars (truncate before suffixing, leave room for `-N`, strip trailing `-`), add DNS/infra words (`mail`, `mx`, `smtp`, `imap`, `pop`, `ftp`, `cdn`, `dev`, `staging`, `test`, `ns1`, `ns2`, `autodiscover`, `autoconfig`, `webmail`, ...) to `RESERVED_SLUGS` with frontend parity; decide treatment of existing over-long/reserved slugs (demo data → may simply regenerate or skip subdomain).
2. **Proxy rewrite**: pass `host` into `resolveProxy`; with a configured base domain, `<label>.<base>` → rewrite `/x` to `/<label>/x` for paths in the Organization subtree; already-prefixed `/<label>/...` → redirect to the unprefixed form; `www` → apex; other app paths (`/login`, `/search`, `/admin`, `/messages`, ...) → redirect to the apex. Keep it a pure function and table-test it.
3. **Link facade**: in `navigation.tsx`, given the current host, strip the own-slug prefix for same-org links and turn everything else into absolute apex URLs; feed share URLs through one origin helper instead of `window.location.origin`.
4. **Session**: get a user decision. Lowest risk: subdomains anonymous-first, logged-in actions link to the apex. Cheapest SSO: configurable `Domain=.gooo.pl` on `auth_token` (and matching delete), accepting that every subdomain can read the JWT (all subdomains are served by this app, so no third-party content).
5. **Apex-only surfaces**: login/registration, Google sign-in, OAuth2 and `/.well-known`, admin, plugins, e-mail links. Extend `isSafeReturnPath` to allow `https://<label>.<base>/...` return targets so login can bounce back.
6. **SEO**: set `metadataBase` and canonical to the subdomain URL for Organization pages; 301 apex `/<org-slug>` to the subdomain only if the user wants the subdomain canonical.
7. **Infra (runbook, not code)**: wildcard DNS + apex, wildcard cert via DNS-01, TLS terminator in front of nginx (or in it), `real_ip`/`X-Forwarded-Proto` passthrough, Google Maps referrer `*.gooo.pl/*`, GIS origin only on the apex; `allowedDevOrigins` + `*.localhost` for dev.
8. Follow the standards: routing via the facade only, pure view-state/resolver functions with `it.each` tests, server-safe rendering (host from request headers on the server, not `window`), secrets never printed.

---

## Next Steps

Invoke the gap-analyzer with this report. Before specification, the orchestrator should ask the user (in Polish, per memory) to decide: (a) session sharing across subdomains vs. apex-only login, (b) canonical URL (subdomain vs. apex path, and whether to redirect), (c) scope — only Organization pages or also person profiles, (d) whether TLS/DNS setup is in scope of this task or a separate deploy runbook, (e) handling of existing over-long or reserved slugs.
