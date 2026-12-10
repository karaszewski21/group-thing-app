# Technical clarifications (Phase 5A)

## TL;DR
Host-based routing lives in the Next.js proxy (`src/frontend/src/proxy.ts`, pure `resolveProxy` gains a host input); nginx only forwards the host, redirects technical paths (/oauth2, /.well-known, /plugins) from subdomains to the apex and terminates TLS. One TS module owns the "slug has a subdomain" rule; a Python copy builds e-mail links, guarded by a parity test.

## Key Decisions
- Routing in Next proxy, not nginx — already unit-tested, one place for slug rules
- Shared `hasSubdomain(slug)` rule: TS module (frontend) + Python mirror (backend e-mails) with parity test
