# Work Log

## 2026-12-09T14:12:17Z - Implementation Started

**Total Steps**: 75
**Task Groups**: 1 Backend slug rules · 2 E-mail subdomain links · 3 Frontend subdomain core · 4 Public-host config · 5 Proxy host routing · 6 Routing facade · 7 Session/AuthSheet · 8 Public URLs & canonical · 9 Owner redirects & one-shot params · 10 Founding hint/banner/address card · 11 nginx/compose/runbook · 12 Test review
**Planned waves**: W1 {1} → W2 {2,3} → W3 {4,5} → W4 {6,8,11} → W5 {7,9,10} → W6 {12}

## Standards Reading Log

### Loaded Per Group
(Entries added as groups execute)

## 2026-12-09T14:18:33Z - Group 1 Complete (wave 1)

**Steps**: 1.0–1.6 completed
**Standards Applied**:
- From plan: testing/backend-testing.md, global/minimal-implementation.md, global/validation.md, global/conventions.md, global/commenting.md
- From INDEX.md: backend/models.md, backend/migrations.md (no migration)
- Discovered: frontend reservedSlugs.test.ts parser stops at first `}` → RESERVED_SLUGS comments avoid braces/double quotes
**Tests**: 82 passed (`pytest tests/test_subdomains.py tests/test_organizations.py`; 33 new); vitest reservedSlugs 4 passed
**Files Modified**: app/organizations/slugs.py, app/organizations/service.py, tests/data/subdomain_cases.json (new), tests/test_subdomains.py (new), tests/test_organizations.py
**Notes**: `public_host` disabled shape = empty strings + cookie_domain null; JSON keys snake_case; pre-existing ruff E501 (test_organizations.py:181) and mypy redundant cast (service.py:117) left untouched.

## 2026-12-09T14:22:07Z - Group 2 Complete (wave 2)

**Steps**: 2.0–2.6 completed
**Standards Applied**:
- From plan: testing/backend-testing.md, backend/security.md, global/validation.md, global/minimal-implementation.md, module boundaries
- From INDEX.md: global/commenting.md
- Discovered: none
**Tests**: 104 passed (`pytest tests/test_email_sending.py tests/test_email_rendering.py tests/test_email_config.py tests/test_module_boundaries.py`); ruff/format/mypy clean on touched files
**Files Modified**: app/email/infrastructure/organizations_acl.py (new), app/email/sending.py, templates/notification.html.j2, templates/notification.txt.j2, app/config.py, tests/test_email_sending.py, tests/test_email_rendering.py, tests/test_email_config.py
**Notes**: `public_link_url(path)` no DB lookup; only the two spec-named existing tests changed; follow-up: `rendering.py` docstring (~line 56) could mention `link_url` (outside group files).

## 2026-12-09T14:23:55Z - Group 3 Complete (wave 2)

**Steps**: 3.0–3.7 completed
**Standards Applied**:
- From plan: frontend/components.md, testing/frontend-testing.md, backend/security.md, global/minimal-implementation.md
- From INDEX.md: global/commenting.md, global/coding-style.md
- Discovered: none
**Tests**: 82 passed (subdomains 44, url 33, reservedSlugs 5); typecheck clean; eslint clean on touched files
**Files Modified**: src/routing/subdomains.ts (new), src/utils/url.ts, src/test/subdomains.test.ts (new), src/test/reservedSlugs.test.ts, src/test/url.test.ts
**Notes**: API: SUBDOMAIN_RESERVED_LABELS, APEX_ONLY_SEGMENTS, hasSubdomain, PublicHostConfig/PublicHost, DISABLED_PUBLIC_HOST, parsePublicHost, hostnameOf, subdomainOrigin, internalPathname, resolveHref, publicUrl, previewSlug; utils/url isSafeReturnTarget. previewSlug UUID check mirrors backend uuid.UUID (32-hex); hasSubdomain uses hyphenated regex.

## 2026-12-09T14:29:10Z - Group 4 Complete (wave 3)

**Steps**: 4.0–4.6 completed (4.1 tests written first; red run skipped because imported modules did not exist yet)
**Standards Applied**:
- From plan: frontend/components.md, frontend/data-fetching.md, testing/frontend-testing.md, global/minimal-implementation.md
- From INDEX.md: server-only pattern from api/server.ts
- Discovered: none
**Tests**: 39 passed (publicHost 12, ssrSafety 27); typecheck and eslint clean
**Files Modified**: src/lib/publicHostServer.ts (new), src/routing/publicHostStore.ts (new), src/routing/publicHostContext.ts (new), src/app/layout.tsx, src/app/providers.tsx, next.config.ts, src/test/publicHost.test.tsx (new)
**Notes**: API: setBrowserPublicHost/browserPublicHost (whole PublicHost), PublicHostContext/usePublicHost, publicHostConfig()/computeCurrentLabel()/publicHostForRequest() (server-only); PublicHostProvider outermost in Providers, writes store in render (browser only). allowedDevOrigins lvh.me, *.lvh.me.

## 2026-12-09T14:29:30Z - Group 5 Complete (wave 3)

**Steps**: 5.0–5.6 completed
**Standards Applied**:
- From plan: testing/frontend-testing.md, backend/security.md, frontend/components.md, global/minimal-implementation.md
- From INDEX.md: global/commenting.md
- Discovered: none
**Tests**: 80 passed (proxy.test.ts + proxyRuntime.test.ts); typecheck and eslint clean
**Files Modified**: src/proxy.ts, src/test/proxy.test.ts, src/test/proxyRuntime.test.ts
**Notes**: resolveProxy(req, backendUrl, publicHost=DISABLED) with optional host; redirect status 301/302 (default 307); subdomain `/terms` redirect absolute on subdomain origin (deviation from relative path in spec table, same path); proxy reads APP_PUBLIC_BASE_URL directly; matcher excludes icons/. Relies on nginx forwarding Host (group 11).

## 2026-12-09T14:39:07Z - Group 8 Complete (wave 4)

**Steps**: 8.0–8.6 completed
**Standards Applied**:
- From plan: frontend/components.md, frontend/data-fetching.md, testing/frontend-testing.md, global/minimal-implementation.md
- From INDEX.md: frontend/components.md (server-safe rendering)
- Discovered: ESLint react/display-name on test wrapper
**Tests**: 261 passed across 12 files (incl. new usePublicUrl 4, pageMetadata +4); typecheck and eslint clean
**Files Modified**: src/lib/usePublicUrl.ts (new), src/lib/publicMetadata.ts, ShareButton.tsx, EventInfo.tsx, TermInfo.tsx, ItemStatus.tsx, TakeSuccessSheet.tsx, SwapAcceptSuccessSheet.tsx, GroupsView.tsx, TermCards.tsx, JoinCodeCard.tsx, app/(public)/[slug]/{page, groups, items, meetings, group/[groupId]/terms, event/[eventId], group/[groupId]/term/[termId], product/[id]}/page.tsx, src/test/usePublicUrl.test.tsx (new), src/test/pageMetadata.test.ts
**Notes**: usePublicUrl() returns a builder; withCanonical sets metadataBase (apex), canonical, og:url; product page fetches org only when feature on. Suggested standard: absolute share URLs always via usePublicUrl.

## 2026-12-09T14:41:53Z - Group 11 Complete (wave 4)

**Steps**: 11.0–11.7 completed
**Standards Applied**:
- From plan: global/conventions.md, backend/security.md, global/error-handling.md, CLAUDE.md secrets rule
- From INDEX.md: global/minimal-implementation.md, global/validation.md, global/commenting.md
- Discovered: backend/migrations.md runbook format conventions
**Tests**: 10 config checks passed (entrypoint + nginx -t for off/on/TLS/lvh.me/invalid; runtime curl redirects; docker compose config -q)
**Files Modified**: src/frontend/nginx.conf, src/frontend/nginx/locations.conf (new), src/frontend/nginx/40-public-host.sh (new), src/frontend/nginx.Dockerfile, docker-compose.yml, .env.example, .maister/docs/project/architecture.md, .maister/docs/project/tech-stack.md, .maister/docs/INDEX.md
**Notes**: http-level zones/maps/log_format stay in nginx.conf (deviation from 11.2 wording, required by nginx); map uses `*.<host>`; subdomain technical paths redirected via server-level if; TLS needs https base + certs; default 443 publish 127.0.0.1 random port; runbook steps 1–11 with zone check first; .gitattributes `*.sh eol=lf` suggested (out of scope).

## 2026-12-09T14:42:13Z - Group 6 Complete (wave 4)

**Steps**: 6.0–6.7 completed
**Standards Applied**:
- From plan: frontend/components.md, testing/frontend-testing.md, frontend/accessibility.md, global/minimal-implementation.md
- From INDEX.md: frontend/data-fetching.md, global/commenting.md (no applicable rules)
- Discovered: ESLint react-hooks/globals → test probe assigns in useLayoutEffect
**Tests**: 26 (facade/mock/hydration) + 28 ssrSafety passed; full vitest 240 files / 2763 tests passed; typecheck and eslint clean. Hydration test was red before the change ("Hydration failed").
**Files Modified**: src/routing/navigation.tsx, src/routing/documentNavigation.ts (assignDocument), src/test/navigationMock.ts (rewrittenPrefix), src/test/navigationMock.test.tsx, src/test/navigationFacade.test.tsx, src/test/navigationHydration.test.tsx (new), src/test/ssrSafety.test.tsx
**Notes**: facade internal paths everywhere, resolveHref at output only; cross-host → plain <a>/assignDocument/replaceDocument without nav state. Follow-ups: navigationGuard.ts uses raw pathname (apex-only users today); renderWithRoute has no rewrittenPrefix (later subdomain tests use renderOnHost pattern).

## 2026-12-09T14:48:21Z - Group 10 Complete (wave 5)

**Steps**: 10.0–10.7 completed
**Standards Applied**:
- From plan: frontend/components.md, frontend/accessibility.md, frontend/css.md, frontend/responsive.md, testing/frontend-testing.md, global/minimal-implementation.md
- From INDEX.md: frontend/data-fetching.md
- Discovered: themeDefects/themeTokenUsage guard tests (OrganizationOwnerPage)
**Tests**: 299 passed across 8 files (13 new); typecheck and eslint clean
**Files Modified**: OrganizationFoundPage.tsx, OrganizationOwnerPage.tsx, OrganizationWelcomeBanner.tsx (new), OrganizationAddressCard.tsx (new), useCopyAddress.ts (new — NOT in declared list; shared copy hook + displayAddress helper), test/OrganizationFoundPage.test.tsx, test/OrganizationWelcomeBanner.test.tsx (new), test/OrganizationAddressCard.test.tsx (new). Not modified: useCreateMyOrganization.ts, ShareButton.tsx (reused).
**Visual compliance**: ✓ org-founded form hint; ⚠ banner and address card render above the whole layout (beforePage slot), not between header and content — LayoutRenderer out of scope; variant footnote replaces "Widoczne tylko dla Ciebie.".
**Notes**: after founding always full page load to publicUrl("/<slug>")?welcome=1 (also feature off).

## 2026-12-09T14:48:48Z - Group 7 Complete (wave 5)

**Steps**: 7.0–7.7 completed
**Standards Applied**:
- From plan: backend/security.md, frontend/components.md, frontend/accessibility.md, testing/frontend-testing.md
- From INDEX.md: frontend/data-fetching.md (n/a)
- Discovered: none
**Tests**: 97 passed across 9 files (session, AuthGuard, apiClient, AuthSheetSubdomain new/extended + related); typecheck clean for group files (errors only in sibling G9 in-progress tests at that time)
**Files Modified**: src/auth/session.ts, src/auth/AuthGuard.tsx, src/auth/AuthContext.tsx, src/api/client.ts, src/features/auth/AuthSheet.tsx, src/test/session.test.ts, src/test/AuthGuard.test.tsx, src/test/apiClient.test.ts, src/test/AuthSheetSubdomain.test.tsx (new)
**Visual compliance**: ⚠ component:authsheet-subdomain matches copy and links; with initialTab="register" the ghost "Załóż konto" link comes first (style kept per link).
**Notes**: auth.test.tsx has 7 failures in LoginPage/RegisterForm tests caused by concurrent uncommitted login-UI redesign (LoginPage, LoginForm, RegisterForm, AuthTabs, new AuthInputs/LoginLayout) that appeared after session start and is outside this task. Pre-existing eslint findings at api/client.ts:55, AuthContext.tsx:99/203 untouched.

## 2026-12-09T14:51:46Z - Group 9 Complete (wave 5, retry after an aborted first attempt with no changes)

**Steps**: 9.0–9.6 completed
**Standards Applied**:
- From plan: frontend/components.md, testing/frontend-testing.md, frontend/accessibility.md, global/minimal-implementation.md
- From INDEX.md: frontend/data-fetching.md
- Discovered: one-shot param strip pattern from OrganizationWelcomeBanner.tsx
**Tests**: 498 + 137 passed across event/term/item/AppPage/ssrSafety/theme suites (one new test fixed, EventPage 21/21); typecheck and eslint clean
**Files Modified**: events/eventViewState.ts, events/EventPage.tsx, events/EventCreateView.tsx, terms/termViewState.ts, terms/TermPage.tsx, items/ItemCreateView.tsx, product/blocks/ItemHeader.tsx, product/itemPageShared.ts; tests eventViewState, termViewState, EventPage, ItemCreateView, ItemDetailPage; OUTSIDE the list: test/AppPage.test.tsx (stub shows query `?saved=1`), test/TermPage.test.tsx (URL slug aligned with fixture organizer_slug)
**Notes**: redirect view kinds (event after notFound, before stale; term for ready states incl. private gates); ItemCreatedState removed; TermRouteStates.tsx unchanged.

## 2026-12-09T15:33:00Z - Group 12 Complete (wave 6)

**Steps**: 12.0–12.4 completed
**Standards Applied**:
- From plan: testing/frontend-testing.md, testing/backend-testing.md, global/minimal-implementation.md
- From INDEX.md: frontend/components.md (initialToken SSR case)
- Discovered: none
**Tests**: 5 gap tests (22 cases): TS/Python link parity via new `links` rows in subdomain_cases.json, proxy rewrite ↔ facade round trip, apex 301 = publicUrl, SSR owner page on own subdomain. Feature: backend 251 passed, frontend 26 files / 488 passed.
**Files Modified**: tests/test_subdomains.py, tests/data/subdomain_cases.json (outside list — shared case table), src/test/subdomains.test.ts, src/test/proxy.test.ts, src/test/ssrSafety.test.tsx
**Notes**: Divergence found: `/acme?x=1` → Python public_link_url stays on apex (cuts only at `/`), TS gives https://acme.gooo.pl/?x=1 (fix: cut at `/`, `?`, `#`). Untested: subdomain logout → apex /login (AuthContext). Open: navigationGuard raw pathname on subdomains.

## 2026-12-09T15:33:00Z - Implementation Complete

**Total Steps**: 75 completed (12 groups, 6 waves; Group 9 retried once after an aborted start with no changes)
**Total Standards**: ~15 standard files applied across groups
**Test Suite**: frontend full `npx vitest run` 243 files / 2812 passed, 0 failed; backend full `pytest` 2433 passed, 1 failed (tests/test_terms_circle_occurs_on_index_migration.py::test_migration0053_downgradeUpgrade_roundTrip — pre-existing stale test per project memory, unrelated to this feature, output not inspected); typecheck clean
**Out-of-list file edits**: useCopyAddress.ts (G10), AppPage.test.tsx + TermPage.test.tsx (G9), subdomain_cases.json (G12)

## 2026-12-09T17:21:39Z - Phase 11 fixes (cycle 1, user chose "Napraw szybkie")

**Fixed**: (1) public_link_url cuts first segment at /?# + 2 links rows; (2) AuthContextSubdomain.test.tsx (3 tests, subdomain logout → apex /login); (5) navigationGuard uses internal paths + navigationGuardSubdomain.test.tsx; (7) clearSession expires Domain=<hostname> when feature off + runbook rollback note; (8) 40-public-host.sh logs TLS-off when certs missing; ssl_session_cache/timeout in 443 server; deploy hook `nginx -t && nginx -s reload`; slugs.py fullmatch + "acme\n" case row; .gitattributes `*.sh text eol=lf`.
**Not fixed (user scope)**: #3 stale tokens in other-host tabs (accepted), #4 banner/card placement, #6 rollback turns HTTPS off (design), #9 cert expiry monitoring (operator), AuthSheet link order, pragmatic trims, canonical M1.
**Tests**: backend 150 passed (subdomains/email_sending/organizations/module_boundaries), ruff/mypy clean on touched; frontend 12 files / 159 passed, typecheck + eslint clean; nginx -t verified in throwaway container (no certs / self-signed).

## 2026-12-09T19:00:16Z - Post-E2E fixes

**M1 fixed**: guest header bell (PublicLayout.tsx LoginBell) on a subdomain sends an absolute returnTo via usePublicUrl (hydration-safe; apex/feature-off unchanged); +2 table cases in test/PublicLayout.test.tsx. 7 files / 164 tests passed, typecheck + eslint clean.
**M2 no change**: apex /<unknown-slug> also answers 200 (client-side notFound in PublicOrganizationPage); subdomain is consistent. A real 404 would need a server-side Organization lookup on /[slug] for apex and subdomains — left as a possible follow-up.
