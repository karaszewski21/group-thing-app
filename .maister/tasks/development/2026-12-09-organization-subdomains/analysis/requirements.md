# Requirements: Organization subdomains (<slug>.gooo.pl)

## TL;DR
Every Organization whose slug is a valid, non-reserved DNS label gets `https://<slug>.gooo.pl`, which serves all its pages (home, groups, items, meetings, events, group terms, terms, products) and is canonical: apex `gooo.pl/<slug>/…` 301-redirects there. Session is shared across `*.gooo.pl` (cookie wins); login/registration/Google stay on the apex. Config by one runtime `APP_PUBLIC_BASE_URL`; feature off when empty. Delivered with nginx changes and a DNS/TLS runbook (certbot DNS-01).

## Key Decisions
- Subdomain = existing immutable auto-generated slug; new slugs capped at 63 chars; DNS words reserved; k-<12 hex> forbidden; NO migration of existing slugs (non-conforming ones keep apex paths)
- Next proxy owns host routing; nginx forwards host + redirects technical paths to apex + TLS 443
- Shared `auth_token` cookie `Domain=.gooo.pl`; cookie is the source of truth when configured; logout clears domain + legacy host-only cookie
- AuthSheet on a subdomain → links to apex login/register with absolute returnTo (strict own-subdomain check)
- Links: routing facade translates hrefs (own slug prefix dropped on own subdomain; other orgs → their subdomain; app pages → apex absolute); cross-host = full navigation
- Share URLs/canonical/og:url/metadataBase use the subdomain via one `publicUrl` helper
- Event, term, group-terms pages redirect to the real organizer's host; product/items owner redirects become cross-host
- One-shot URL params replace in-memory navigation state across hosts (event created toast, item created state, founding ?welcome=1)
- Backend e-mails build subdomain URLs for Organization links (Python mirror of the rule, parity test)
- Persons (/<party-uuid>) and k-<hash> circles stay on the apex
- Dev: lvh.me opt-in via APP_PUBLIC_BASE_URL=http://lvh.me:5173 + allowedDevOrigins

## Open Questions / Risks
- DNS provider of gooo.pl unknown → runbook generic with a placeholder certbot DNS plugin
- usePathname may expose the rewritten `/<slug>/…` path on a subdomain — must be normalised like the existing `/home` case

## Initial description
"Gdy user zakłada organizację, chcę dodać mu subdomenę dla jego organizacji. Mam już domenę gooo.pl. Chcę dodać subdomeny np. slug-organizacja.gooo.pl."

## Q&A (all rounds)
Phase 1: shared session (Domain cookie; login on apex) · subdomain canonical with 301 · all Organization pages · code + nginx + runbook.
Phase 2: cookie wins · AuthSheet → apex links · detection by URL shape · cross-org redirect to real organizer · one-shot URL param toasts · **e-mail links on the subdomain** · runtime APP_PUBLIC_BASE_URL · lvh.me opt-in · **no slug migration** · certbot + DNS plugin · nginx host map · address on founding + owner page · persons stay on apex.
Phase 5: routing in Next proxy · user journey confirmed (logo Gooo → apex) · slugs auto from name, 63-char cap, DNS words reserved, no user-chosen address · no extra mockups, DNS provider unknown.

## User journey
Founder: gooo.pl/organization → founds → full navigation to `https://<slug>.gooo.pl/?welcome=1` → banner with address + Kopiuj; later the owner-only "Adres Twojej strony" card on the Organization page. Guest: opens `<slug>.gooo.pl` (link, QR, e-mail) → browses groups/events/items/terms on the subdomain → acts (RSVP, reserve) when logged in via the shared cookie, or is sent to gooo.pl/login and returned → app pages (search, messages, account, logo) go to gooo.pl.

## Functional requirements
1. Slug rules (backend `app/organizations/slugs.py`, `service.py`): cap at 63 incl. `-N` suffix (trim base, strip trailing hyphen); add DNS/infra reserved words (frontend reserved list parity kept — frontend list is top-level routes only); forbid `^k-[0-9a-f]{12}$`; existing rows untouched.
2. `hasSubdomain(slug)` predicate: `^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$`, not reserved (backend list incl. DNS words), not UUID, not k-hex. TS (frontend) + Python (backend) with a parity test.
3. Config: `APP_PUBLIC_BASE_URL` read at runtime by web (server) → base host, scheme, cookie domain; passed to client via root layout/context; empty → feature off, behaviour as today.
4. Proxy (`proxy.ts`, `resolveProxy` + host): on `<label>.<base>` with hasSubdomain(label): `/` and Organization sub-paths rewrite to `/<label>/…`; already-prefixed `/<label>/…` 301 → unprefixed; app/reserved paths 301 → apex; www/invalid labels → apex. On apex: `/<slug>/…` with hasSubdomain → 301 to subdomain (query kept); `/home` rewrite, removed-agenda redirect and protected redirects apex-only.
5. Routing facade (`routing/navigation.tsx`): host-aware href translation for Link/useAppNavigate/redirects; cross-host → full navigation; `usePathname` normalised to the app path.
6. Session (`auth/session.ts`): cookie `Domain=.<base>` when configured; cookie wins in `reconcileSession`; clear both cookies; `isSafeReturnPath` accepts absolute URLs on own subdomains/apex only; 401 and logout redirects go to the apex login.
7. AuthSheet on a subdomain shows the two apex links (mockup component:authsheet-subdomain).
8. Share/canonical: `publicUrl(path)` helper used by ShareButton, EventInfo, TermInfo, ItemStatus, TakeSuccessSheet, SwapAcceptSuccessSheet, GroupsView, TermCards, JoinCodeCard; `metadataBase`, `alternates.canonical`, `openGraph.url` on Organization pages.
9. Canonical owner redirects: event, term, group-terms pages → real organizer host; product/items cross-host.
10. Navigation-state handover replaced by one-shot URL params where the target can be on another host.
11. Founding UX: slug preview hint on the form; after founding full navigation to the subdomain with `?welcome=1` banner + Kopiuj (mockup screen:org-founded); owner-only address card on the Organization page incl. no-subdomain variant (mockup screen:owner-address-card).
12. Backend e-mails: Organization link paths rendered as `https://<slug>.<base>/…` when hasSubdomain, else apex path.
13. nginx: TLS 443 server for apex + `*.gooo.pl`, 80 → 443 redirect, real_ip, `X-Forwarded-Proto`, subdomain `/oauth2/*`, `/.well-known/*`, `/plugins/*` → apex 301; config templated by base domain.
14. Runbook (architecture.md + `.env.example`): DNS A records apex + `*`, certbot DNS-01 wildcard + renewal, GIS origin apex only, Maps key referrer `*.gooo.pl/*`, APP_PUBLIC_BASE_URL on backend and web, presence-only checks.

## Reusability
`resolveProxy` + its tests, `isOrganizationSlug` (publicMetadata.ts), `RESERVED_SLUGS` both stacks + parity test, `routing/paths.ts` builders, `useClientValue`/`useOrigin`, `ModalSheet`/`AuthSheet`, `uiStyles` buttons, `resolve_base_url` pattern, email `rendering.py` base_url.

## Scope boundaries
In: the above. Out: user-chosen/editable slugs, slug migration, subdomains for persons/circles, custom (own) domains, per-subdomain Google sign-in, automated TLS container.

## Visual assets
analysis/design-context/INDEX.md — screen:org-founded, screen:owner-address-card, component:authsheet-subdomain (binding).
