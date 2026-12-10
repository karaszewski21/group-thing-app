# Production Readiness Report: Organization subdomains

**Date**: 2026-12-09
**Path**: docker-compose.yml, .env.example, src/frontend/nginx.conf, src/frontend/nginx/locations.conf, src/frontend/nginx/40-public-host.sh, src/frontend/nginx.Dockerfile, .maister/docs/project/architecture.md (runbook "Deploy / rollback for Organization subdomains")
**Target**: production
**Status**: With Concerns

## TL;DR
- **Recommendation: GO with mitigations.** No blockers. The edge config is sound: the feature is off by default, TLS is opt-in and fails closed to plain HTTP, the CRLF risk is handled in the image build, and the auth cookie gets `Secure` on https.
- 4 concerns, all about operations or rollback, none in the request path. (1) Rollback by unsetting `APP_PUBLIC_BASE_URL` also turns HTTPS off, and it leaves the domain-wide `auth_token` cookie behind, which the single-host logout cannot clear. (2) If the base is https but the certificates are missing, the script logs nothing about TLS. (3) There is no `.gitattributes` for `*.sh`. (4) No certificate-expiry monitoring.
- The nginx config was validated by hand (work-log: `nginx -t` for off / on / TLS / lvh.me / invalid, curl redirects, `docker compose config -q`). No automated test covers the entrypoint script.

## Key Decisions
- **Feature-off default verified.** If `APP_PUBLIC_BASE_URL` is empty, not http(s), localhost, an IP literal, or has a non-numeric port, the script truncates all three includes and exits 0. The result is the original single port-80 server. Compose defaults are `5174:80`, `127.0.0.1::443` (random loopback port, nothing listening) and the empty named volume `nginx_certs`. `.env.example` lists the three new variables empty, and `${VAR:-default}` handles empty values correctly.
- **TLS is opt-in and fails closed.** The 443 server is generated only when the base is `https` and both `fullchain.pem` and `privkey.pem` are non-empty (`-s`). Port 80 then answers only `301 https://$host$request_uri`. That `return` is included before `locations.conf`, so it runs first in the server rewrite phase. `http2 on` is supported on nginx 1.27. nginx 1.27's protocol defaults (TLSv1.2/1.3) apply. DNS-01 means port 80 needs no ACME path.
- **CRLF risk is mitigated in the build.** The repo has no `.gitattributes` and `core.autocrlf=true` on this machine. The Dockerfile runs `sed -i 's/\r$//'` and `chmod 755` on `/docker-entrypoint.d/40-public-host.sh`, so a CRLF checkout or a missing executable bit (Windows commit gives mode 644) still yields a working script. nginx's parser treats CR as whitespace, so CRLF `.conf` files are harmless.
- **Config injection is guarded.** The hostname must match `^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$`, contain a dot, not be all digits and not be `localhost`. The port must match `^[0-9]{1,5}$`. Only values that pass these checks are written into the nginx config.
- **Map semantics are correct.** `map $host … hostnames; *.<host> 1` matches subdomains only (not the apex). `/oauth2/*`, `/.well-known/*` and `/plugins/*` on a subdomain get a 301 to the apex origin (port kept), so the OAuth2 issuer and plugins keep one origin.
- **Cookie `Secure`.** `session.ts::writeCookie` adds `Secure` when `location.protocol === "https:"`. With TLS on, the domain cookie `auth_token; Domain=gooo.pl; SameSite=Lax` is Secure. The backend `aj_google_nonce` follows `AUTH_COOKIE_SECURE` (runbook step 6 keeps it `true`). Google sign-in runs only on the apex (subdomain `AuthSheet` goes to the apex `/login`), which matches the GIS-origin note in step 7.
- **Accepted by the user and not counted:** no `real_ip` (runbook step 8 note only; correct while nginx terminates TLS itself) and the unknown DNS provider (`<dns-plugin>` placeholder in step 3).

## Open Questions / Risks
- **R1 (concern): rollback turns HTTPS off.** Step 11 says that unsetting the variable drops the 443 server, and port 443 then refuses connections. Any https link already sent (e-mails, bookmarks, the GIS origin `https://gooo.pl`) breaks until the variable is restored. This is acceptable only if production is not on https before this release. Is the current production edge plain HTTP? If not, a TLS-without-subdomains switch is needed before go-live.
- **R2 (concern): stale domain cookie after rollback.** Once subdomains are off, `clearSession` expires only the host-only cookie. The `Domain=gooo.pl` cookie written while the feature was on survives. `readCookieToken`, `localWinner` and the server render then re-adopt it, so logout does not stick until the JWT expires. The runbook does not mention this.
- **R3 (concern): no log line when the base is https but the certificates are missing.** In that case the script prints only "subdomains on" and serves http. The step 5 grep for `TLS on` catches it, but only if the operator reads it.
- **R4 (concern): no certificate-expiry alert.** If the certbot renewal or the deploy hook fails, nginx keeps serving the old certificate until it expires.
- No HSTS header (recommendation only). Leaving it out keeps the rollback in R1 possible. Add it with `includeSubDomains` only once rollback no longer needs plain HTTP.

## Executive Summary
- **Recommendation**: GO with mitigations
- **Overall Readiness**: 86%
- **Deployment Risk**: Medium (first public TLS + wildcard DNS edge; config only, no migration)
- **Blockers**: 0  Concerns: 4  Recommendations: 4

## Category Breakdown
| Category | Score | Status |
|----------|-------|--------|
| Configuration | 92% | Ready: defaults safe, variables documented in `.env.example`, input allowlisted |
| Monitoring | 75% | Concerns: script log lines only; no TLS-off message (R3), no cert-expiry alert (R4); no nginx healthcheck (existing, out of scope) |
| Resilience | 88% | Ready: off / invalid input falls back to single host; TLS needs both files; reload on renewal |
| Performance | 95% | Ready: two cheap `map`s, server-level `if`, no extra upstream hops |
| Security | 85% | Ready with notes: Secure cookie on https, apex-only OAuth2/plugins, step 1 zone check for the domain-wide cookie; no HSTS |
| Deployment | 78% | Concerns: rollback loses TLS (R1) and leaves the domain cookie (R2); no `.gitattributes`; script has no automated test |

## Blockers (Must Fix)
None.

## Concerns (Should Fix)
1. **Rollback drops HTTPS.** Location: `40-public-host.sh` (TLS gated on the generated base), runbook step 11. Recommendation: confirm that production is plain HTTP today. Otherwise add a way to keep the 443 server without subdomains, for example generating TLS whenever the base is https and only the map/redirects when subdomains apply, or a separate flag.
2. **Domain cookie survives rollback.** Location: `src/frontend/src/auth/session.ts` (`clearSession`, `localWinner`), runbook step 11. Recommendation: add a runbook note (users must log out before rollback, or accept stale sessions until the JWT `exp`). Alternatively, let `clearSession` also expire `Domain=<hostname of the configured base>` when off but a base hostname is known.
3. **No TLS-off log message when the certificates are missing.** Location: `40-public-host.sh`, the `if [ -s … ]` block. Recommendation: add an `else say "base is https but certificates missing, TLS off"`.
4. **Certificate renewal is not monitored.** Location: runbook step 3. Recommendation: add an external expiry check (cert < 14 days) or alert on certbot hook failure.

## Recommendations (Nice to Have)
- Add a `.gitattributes` with `*.sh text eol=lf` (and optionally `*.conf text eol=lf`). The Dockerfile `sed` already covers the image, but other places that use the file (local `sh` runs, future images) benefit.
- Add a small CI or docker check that runs the entrypoint for the off / on / TLS cases and `nginx -t`. The work log shows this was done by hand.
- Optional TLS hardening in the generated 443 server: `ssl_session_cache shared:SSL:10m; ssl_session_timeout 1d;`, and later HSTS (see R1).
- Add a `nginx -t` hint to the cert hook: `nginx -t && nginx -s reload`, so a bad file never reaches a reload.

## Next Steps
1. Answer R1: is production currently on https? If yes, solve concern 1 before go-live. If no, proceed.
2. Add the R2 note to runbook step 11.
3. Add the missing-certificate log line (concern 3) and a cert-expiry check (concern 4).
4. Add `.gitattributes` and, optionally, an automated `nginx -t` check of the entrypoint matrix.
5. Deploy with runbook steps 1–10: zone check first, presence-only variable checks, `nginx -t`, smoke checks.

```yaml
status: "with_concerns"
recommendation: "GO_WITH_MITIGATIONS"
overall_readiness: 86
deployment_risk: "medium"
issue_counts: { critical: 0, warning: 4, info: 4 }
```
