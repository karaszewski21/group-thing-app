# Scope clarifications (Phase 2)

## TL;DR
All gap-analysis decisions resolved. Recommended options everywhere except two: e-mail links are built on the subdomain by the backend, and existing non-DNS-safe slugs are NOT migrated (those Organizations simply get no subdomain, and the proxy must recognise that). Persons and k-<hash> circles stay on the apex.

## Key Decisions
- session-reconcile-cookie-wins: shared cookie is the source of truth when a base domain is configured (no cookie → clear localStorage; other cookie → adopt); unchanged behaviour without base domain
- authsheet-on-subdomain: on a subdomain the AuthSheet shows links to apex login/registration with an absolute returnTo back to the subdomain page
- org-slug-detection: by URL shape in the proxy (not reserved route, not UUID, not k-<12 hex>, DNS-label-valid ≤63, not DNS-reserved); unknown slug → 404 on subdomain; forbid k-<12 hex>-shaped Organization slugs
- cross-org-canonical: event, term and group-terms pages redirect to the real organizer's host (product/items already redirect — make cross-host)
- cross-host-navigation-state: one-shot URL parameter consumed and stripped by the target page (EventCreateView saved toast, ItemCreateView ItemCreatedState)
- email-link-host: **backend emits subdomain URLs** for Organization links in e-mails (user chose against the recommendation)
- config-variable: one runtime APP_PUBLIC_BASE_URL on web (same name as backend); host, cookie domain, scheme derived; passed from root layout; feature off when empty
- dev-subdomains: lvh.me opt-in (APP_PUBLIC_BASE_URL=http://lvh.me:5173) + allowedDevOrigins; pure-function unit tests as baseline
- slug-data-migration: **no migration** — Organizations whose slug is >63 chars / DNS-reserved / k-hex shaped get no subdomain and keep apex paths (user chose against the recommendation); new slugs follow the new rules
- tls-dns-runbook: certbot + DNS provider plugin (DNS-01), certs mounted into nginx, listen 443; DNS provider of gooo.pl still to be named by the user
- nginx-host-map: templated host map — /.well-known, /oauth2/*, /plugins/scenes on subdomains → apex; real_ip and X-Forwarded-Proto
- address-discoverability: founding success page + /organization panel, "Twoja strona: <slug>.gooo.pl" with a copy button
- person-pages-scope: person profiles and k-<hash> circle pages stay on the apex

## Open Questions / Risks
- DNS provider of gooo.pl unknown — runbook must be provider-agnostic with a placeholder for the certbot DNS plugin
- Without the slug migration, the "has subdomain" predicate must be shared by proxy, link facade, share URLs and backend e-mail link builder, or links will point at hosts that 301 back
