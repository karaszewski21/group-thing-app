# Reality check: Organization subdomains (`<slug>.gooo.pl`)

## TL;DR
- **Verdict: ⚠️ Issues Found. Works end to end; safe to deploy with the feature off now. Turning it on in production still depends on the DNS, TLS and runbook steps, which cannot be checked from here.**
- I checked it live, not only through the unit tests. I started a temporary `web` container from the current image with `APP_PUBLIC_BASE_URL=http://lvh.me:5199` (removed afterwards) and drove it with curl and Playwright. Everything below worked in a real browser:
  - apex `/<slug>/…` answers 301 to the subdomain;
  - the subdomain renders home, groups, group terms, items, event and product pages, with the canonical and `og:url` set to the subdomain;
  - client-side links stay on the subdomain; app links and person-organized term links go to the apex;
  - the subdomain AuthSheet shows the two apex links with an absolute `returnTo`;
  - the apex `/login` sends a session holder on to the absolute subdomain `returnTo`;
  - a `Domain=lvh.me` cookie is adopted on the subdomain;
  - a 401 on the subdomain clears the shared cookie and lands on the apex login with an absolute `returnTo`;
  - no hydration errors or warnings appeared in the console.
- **Feature off matches the old behaviour, with one exception.** The running stack (feature off) gives the same proxy decisions as HEAD, and the generated nginx files are empty (`nginx -t` OK). The exception: founding an Organization now always does a full page load to `/<slug>?welcome=1` with a welcome banner, where it used to navigate client-side.
- No Critical gaps. The remaining items are Medium or Low; see the action plan.

## Key Decisions
- I ran no test suites (`skip_test_execution: true`) and used `verification/test-suite-results.md`: backend 2433 passed and 1 failed (the known stale migration-0053 test), frontend 2812/2812 passed, lint and types at baseline.
- To test with the feature on without touching the running stack, I used a throwaway `docker run` of the already-built `group-thing-app-web` image on loopback port 5199. It shared the compose network to reach `backend`, made no code or config changes, and was stopped (`--rm`) at the end.
- I could not do a real login round trip. Registering a throwaway account was refused as an unwanted DB write. Instead I used an unsigned fake JWT in a `Domain=lvh.me` cookie. That covers the client side: cookie adoption, the AuthGuard redirect to an absolute `returnTo`, the 401 handler and clearing the shared cookie. It does not cover the server accepting a real token on the subdomain.
- The nginx feature-on and TLS paths were not re-run live; the running nginx has the feature off. I relied on the Group 11 work-log evidence (`nginx -t` for off, on, TLS, lvh.me and invalid input; curl redirect checks) and on reading `40-public-host.sh` and `locations.conf`.
- No secrets were read or printed. Environment checks were presence-only: `APP_PUBLIC_BASE_URL` is missing in the running `web` and `frontend` containers, so the feature is off there.

## Open Questions / Risks
- **Production DNS and TLS have not been exercised:** the wildcard A record, the certbot DNS-01 `<dns-plugin>`, the deploy hook and mounting `NGINX_CERTS_DIR`. The DNS provider is unknown, so the runbook step is generic.
- **DNS zone names that already exist** (for example a Mailgun sending subdomain) must be listed and reserved before go-live. Otherwise an explicit record shadows the wildcard, and a third-party HTTP host under the domain would receive the JS-readable `Domain=gooo.pl` JWT cookie. The runbook has this as a step. It is an operator dependency, not code.
- **Existing Organizations whose slug is now a DNS word** (`test`, `dev`, `m`, `link`, `status`, `docs`, …) keep their apex `/<slug>` pages, since there is no migration by design. Run the runbook's read-only slug query before go-live to know who stays on the apex.
- **Open cross-origin tabs** keep their old Bearer token in localStorage after a logout or login on another host, until they reload. This is accepted (spec L2), but users may notice it.

---

## Reality vs claims

| Claim (work-log / requirements) | Reality | Evidence |
|---|---|---|
| Apex `/<slug>/…` → 301 to the subdomain, query kept | ✅ | curl: `lvh.me/pracownia-pod-lipa/groups?x=1` → `301 http://pracownia-pod-lipa.lvh.me:5199/groups?x=1`; Playwright: apex event URL lands on `rodzinny-grajdolek.lvh.me:5199/event/…` |
| The subdomain serves every Organization page | ✅ | Home, `/groups`, `/group/<id>/terms`, `/items`, `/meetings`, `/event/<id>` and `/product/<id>` are all 200 with correct titles (for example "Grupy · Pracownia Pod Lipą") |
| A prefixed path, app routes, `www` and invalid labels redirect correctly | ✅ | `/<label>/groups` → 301 unprefixed; `/search` and `/login` → 301 apex; `www.` → apex with the path; `mail.` → apex `/`; `/terms?group_id=` → `/group/<id>/terms` |
| `/appearance` without a session → apex login with an absolute `returnTo` | ✅ | `302 http://lvh.me:5199/login?returnTo=http%3A%2F%2Fpracownia-pod-lipa.lvh.me%3A5199%2Fappearance` |
| Facade: same-host links relative, cross-host absolute, client navigation stays on the subdomain | ✅ | Links on the subdomain page: `/groups`, `/group/…/terms`, `/event/…`, `/items`; the header goes to `http://lvh.me:5199/search`, `/meetings`, `/`; a person's term goes to the apex `/<party-uuid>/group/…`. Clicks kept the URL on the subdomain. |
| No hydration mismatch on rewritten routes | ✅ (in the prod build) | 0 console errors or warnings across the home → groups → group-terms client navigation |
| Canonical and `og:url` on the subdomain | ✅ | The product page has `canonical` = `og:url` = `http://rodzinny-grajdolek.lvh.me:5199/product/…`; the groups page has its canonical on the subdomain |
| The subdomain AuthSheet links to the apex login/register with an absolute `returnTo` | ✅ | The dialog text matches the mockup; both hrefs carry the encoded absolute product URL |
| Login on the apex → back on the subdomain | ✅ (client side) | With a `Domain=lvh.me` cookie set, apex `/login?returnTo=<abs>` did a full load to the subdomain product page |
| The shared cookie is adopted on the subdomain (cookie wins) | ✅ | The cookie set on the subdomain was adopted, and API calls used it as Bearer (then 401, because the token was fake) |
| 401 on the subdomain → clear the session, go to the apex login with an absolute `returnTo` | ✅ | It ended on `http://lvh.me:5199/login?returnTo=http%3A%2F%2Frodzinny-grajdolek…`; the cookie count and localStorage were both 0 afterwards (the domain cookie really was expired) |
| Logout on the subdomain | ⚠️ Untested (as the work log says) | The code (`AuthContext.logout`) calls `clearSession()`, which expires the host-only and the domain cookie (the same path the 401 check exercised), then goes to `${origin}/login`. Logout UI lives on the apex Konto pages, so this path is rarely used. |
| Feature off: same as before | ✅ with one exception | `resolveProxy` with `DISABLED_PUBLIC_HOST` is line-for-line the HEAD logic; the live stack (off) gives `307 /login?returnTo=%2Fgroups` as before; the nginx `public-host/*.conf` files are 0 bytes. **Exception:** founding now does a full load to `/<slug>?welcome=1` and shows the banner even with the feature off. Harmless, but it is a behaviour change. |
| E-mail links go to the subdomain | ✅ | `public_link_url` maps `/{slug}/…` → `https://{slug}.<host>/…`; every producer builds `/{slug}/group/…/term/…`, `/{slug}/event/…`, `/{party_slug}/product/…` or `/wanted/…`. The base stays on the apex for unsubscribe and account mails. Parity table shared with TS. |
| nginx: TLS, 80 → 443 redirect, subdomain technical paths → apex | ⚠️ Not re-run live | Script and config reviewed: allowlisted hostname and port, `map $host` with `hostnames`, server-level `if` → 301 apex for `/oauth2`, `/.well-known`, `/plugins`, the 443 server only when the base is https and both certs exist. Work log: 10 config checks passed. |

## Critical gaps
None.

## Quality gaps
1. **Medium: the e-mail link with a query stays on the apex** (`/acme?x=1`). Python `public_link_url` splits only at `/`, while TS `publicUrl` also splits at `?` and `#`. No current producer emits such a path, and the apex proxy would still 301 it to the subdomain (one extra hop). The parity test does not pin it.
2. **Low: `navigationGuard.ts` uses the raw `window.location.pathname` / `anchor.pathname`.** Its only user is the scene editor, which is on the apex, so there is no effect today. It would compare the wrong paths if a guarded form ever runs on a subdomain.
3. **Low (visual): the welcome banner and the address card render above the whole layout** (the `beforePage` slot), not between header and content as in the mockup.
4. **Low (visual): the AuthSheet opened with `initialTab="register"`** lists "Załóż konto" first, styled as the ghost button. The mockup has the primary button first.
5. **Low: the founding redirect when the feature is off** is now a full page load with `?welcome=1` (see the table above). Acceptable; it should be stated as intended.
6. **Low: a nonexistent label** (`nonexistent-org.lvh.me`) renders the client-side "Nie znaleziono strony" with HTTP 200. That is identical to the apex `/nonexistent-org` today, so it is not a regression.

## Integration issues
- **Proxy ↔ nginx ↔ Next:** works in the composition tested (Next directly with the `Host` header). nginx forwards `Host $host` without the port, and the code compares hostnames only, so the docker dev case (`:5174`) is covered by design (spec audit M1 resolved).
- **Backend ↔ subdomain:** `/api/*` on a subdomain is same-origin through nginx, and GETs carry the shared cookie. Mutations use the Bearer token adopted from the cookie. No CORS needed.
- **Google sign-in:** apex only (the GIS origin). The subdomain never shows the button (the AuthSheet replaces the forms), so there is nothing to break. The 403 GSI console error I saw is from the lvh.me origin not being registered with Google, unrelated to this feature.
- **Legacy host-only cookie:** migrated to the domain cookie on the first apex load (`reconcileSession` → `setSession` expires the host-only copy). Founders always pass through the apex before reaching their subdomain.

## Functional completeness
About **95%** of the stated scope is shown working. What is missing is the production infrastructure (DNS, wildcard TLS, cert renewal), which is an operator task with a runbook, plus the e-mail query-string edge and two visual deviations.

## Pragmatic action plan

| # | Task | Success criterion | Priority | Effort |
|---|---|---|---|---|
| 1 | Before go-live: list the existing gooo.pl zone names and confirm each is in `RESERVED_SLUGS`; run the runbook's read-only slug-collision query | Every explicit DNS name is reserved; no third-party HTTP host sits under the domain cookie | High (operator) | 30 min |
| 2 | Staging or production dry run of runbook steps 1–11: wildcard A, certbot DNS-01 + deploy hook, `APP_PUBLIC_BASE_URL` on backend, web and nginx, `FRONTEND_HTTP(S)_PORT`, `NGINX_CERTS_DIR` | `curl -I https://<slug>.gooo.pl/` gives 200; `http://` gives 301 to https; `https://gooo.pl/<slug>` gives 301 to the subdomain; one real login from the subdomain AuthSheet comes back logged in; logout on the apex logs the subdomain out on reload | High | 1–2 h |
| 3 | Make Python `public_link_url` split the first segment at `/`, `?` and `#` like TS; add a `links` row `/acme?x=1` to `subdomain_cases.json` | The parity test covers the query case on both stacks | Medium | 20 min |
| 4 | Add one test for the subdomain `logout()` target (`${origin}/login`, both cookies expired) | Test green | Low | 20 min |
| 5 | Decide on the visual deviations (banner/card slot, register-first link style); fix or accept them | Recorded decision | Low | 15 min–1 h |
| 6 | Note `navigationGuard` raw pathname as a known limit, or normalise it with `internalPathname` | Documented or fixed | Low | 15 min |

## Completion verdict
**⚠️ Complete in code, with gaps.** The founding → subdomain → browse → AuthSheet → apex login → back-to-subdomain journey works in a real browser against the built image. Feature-off behaviour matches HEAD except for the intentional founding full load. Production activation still waits on the DNS/TLS runbook and the zone-name reservation check (actions 1–2). Action 3 is a small parity fix worth doing first.
