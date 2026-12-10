# Implementation Verification — Organization subdomains

## TL;DR
- **Verdict (post-fix, re-verified 2026-12-09T17:29:53Z): ⚠️ Passed with Issues.** 0 critical, 4 open warnings (5 of 9 fixed), 11 info (3 fixed, 2 new from the re-check).
- Plan 75/75 steps (100%). Tests after fixes: frontend 2819/2819 (245 files), backend 202/202 in the feature's files, lint and types Δ0. The earlier full backend run was 2433/2434 (1 pre-existing migration-0053 test).
- Fixed: e-mail link parity for `/acme?x=1`, subdomain logout test, navigationGuard internal paths, the domain cookie after rollback, the TLS-off log, plus fullmatch, ssl_session_cache, the deploy hook `nginx -t` and `.gitattributes`.
- Still open by user choice: stale tokens in tabs on other hosts (accepted), banner/card placement, rollback turning HTTPS off, no certificate-expiry alerting.

## Key Decisions
- The four out-of-list edits (useCopyAddress.ts, AppPage.test.tsx, TermPage.test.tsx, subdomain_cases.json) are accepted; they are logged in the work log.
- The concurrent login-UI redesign (LoginPage/LoginForm/RegisterForm/AuthTabs/AuthInputs/LoginLayout) is excluded from this task.
- Accepted before implementation: no `real_ip`, unknown DNS provider, stale tokens in tabs open on another host.

## Open Questions / Risks
- Production DNS/TLS/certbot were not exercised. Reserve every existing DNS zone name before go-live and do a staging dry run of the runbook, including one real login and one logout from a subdomain.
- Rollback (unsetting `APP_PUBLIC_BASE_URL`) also turns HTTPS off, and the domain cookie survives it.
- Pragmatic M1: whether to keep the canonical tags is the user's call.

## Executive summary
All 12 task groups are implemented and verified. Full suites are green apart from one unrelated stale test. Five reviews found no critical issue. The warnings are small fixable gaps (link parity, missing tests, rollback edge cases) and two visual deviations.

## Implementation plan verification
75/75 steps and 87/87 checkboxes are ticked. Spot checks found code for every group (completeness-report.md).

## Test suite results
| Suite | Result |
|---|---|
| Backend pytest | 2433 passed, 1 failed (`test_migration0053_downgradeUpgrade_roundTrip`, pre-existing, untouched files) |
| Backend mypy / ruff | 15 / 28 (baseline, Δ0) |
| Frontend vitest | 243 files, 2812/2812 |
| Frontend tsc / eslint | 0 / 39 (baseline, Δ0) |

Pass rate 99.98%. Details are in test-suite-results.md.

## Standards compliance
Mostly compliant: 13 of 15 applicable standards are followed. The gaps are the link-parity divergence and the untested logout branch.

## Documentation completeness
Complete. The work log has entries for all 12 groups. architecture.md has the subdomains section and runbook steps 1–11. tech-stack.md, INDEX.md and .env.example (placeholders only) are updated. Info: the `app/email/rendering.py` docstring does not mention `link_url`.

## Optional reviews
| Review | Status | Report |
|---|---|---|
| Code review | ✅ 0 critical / 2 warning / 9 info | code-review-report.md |
| Pragmatic | ✅ Appropriate, 0 high / 2 medium / 7 low | pragmatic-review.md |
| Production readiness | ⚠️ GO with mitigations, 86%, 0 blockers / 4 concerns | production-readiness-report.md |
| Reality check | ⚠️ Issues found, no critical gaps; journey verified live on lvh.me | reality-check.md |

## Overall assessment
| Area | Result |
|---|---|
| Implementation | 100% |
| Tests | 99.98% (failure pre-existing) |
| Standards | mostly compliant |
| Docs | complete |
| Critical issues | 0 |

## Issues requiring attention
| # | Severity | Source | Issue | Location | Fixable |
|---|---|---|---|---|---|
| 1 | ~~warning~~ ✅ fixed | code/completeness/reality/pragmatic | `public_link_url` cuts only at `/`; `/acme?x=1` and `/acme#x` stay on the apex | src/backend/app/email/infrastructure/organizations_acl.py:19 | yes |
| 2 | ~~warning~~ ✅ fixed | code/completeness/reality | Subdomain logout → apex `/login` branch is untested | src/frontend/src/auth/AuthContext.tsx:176-183 | yes |
| 3 | warning | code | Logout on one host leaves tabs on other hosts with a stale token (accepted in spec) | src/frontend/src/auth/session.ts:105 | partly |
| 4 | warning | completeness/reality | Welcome banner and address card render above the whole layout; the mockup puts them under the header | OrganizationOwnerPage.tsx (beforePage) | yes (LayoutRenderer) |
| 5 | ~~warning~~ ✅ fixed | completeness/code | `navigationGuard` reads the raw pathname on subdomains | src/frontend/src/routing/navigationGuard.ts:73,96 | yes |
| 6 | warning | production | Rollback turns HTTPS off; there is no TLS-without-subdomains mode | 40-public-host.sh; runbook step 11 | design |
| 7 | ~~warning~~ ✅ fixed | production | The domain `auth_token` cookie survives a rollback, so logout does not stick | session.ts clearSession; runbook | yes |
| 8 | ~~warning~~ ✅ fixed | production | No log line when the base URL is https but certificates are missing | 40-public-host.sh | yes |
| 9 | warning | production | No alert before the certificate expires | runbook step 3 | operator |
| 10 | ~~info~~ ✅ fixed | code | Python `$` lets a trailing newline through; use `fullmatch` | slugs.py | yes |
| 11 | info | code | Typing `/groups/<id>` or `/items/reserved` on a subdomain gives 404 | proxy.ts:407 | yes |
| 12 | info | code | Product page canonical trusts the slug in the URL | [slug]/product/[id]/page.tsx | yes |
| 13 | info | code | The to-https redirect reflects `$host` and drops a non-default port | 40-public-host.sh:111 | yes |
| 14 | info | code | Base-URL parsers disagree on IDN, trailing dot and path prefix | slugs.py public_host | yes |
| 15 | info | code | `sharedCookieWinner` falls back to `tokens[0]` | session.ts:134 | yes |
| 16 | ~~info~~ ✅ fixed | production | No `.gitattributes` `*.sh eol=lf` (mitigated by the Dockerfile `sed`) | .gitattributes | yes |
| 17 | info (partly fixed: ssl_session_cache + hook nginx -t; automated nginx -t still manual) | production | Entrypoint `nginx -t` matrix checked by hand only; no `ssl_session_cache`; deploy hook reloads without `nginx -t` | nginx/, runbook | yes |
| 18 | info | pragmatic | L1–L3 trims (redundant `enabled &&`, unused `cookie_domain`/`origin`, dead template fallback); M1 canonical tags | various | yes |
| 19 | info | reality | AuthSheet on the register tab puts the ghost "Załóż konto" link first | AuthSheet.tsx | yes |
| 20 | info | completeness | The `rendering.py` docstring lacks `link_url` | app/email/rendering.py:~56 | yes |
| 21 | info | test suite | Stale migration-0053 test (pre-existing) | tests/test_terms_circle_occurs_on_index_migration.py | yes (outside scope) |

## Recommendations
1. Fix #1 (split at `/?#` plus case-table rows) and #2 (logout test). #5, #7, #8, #10 and #16 are also quick.
2. Operator: run the DNS zone reservation check and a staging dry run of the runbook.
3. Decide on #4, #19 and M1.

## Verification checklist
- [x] Completeness checker
- [x] Full test suite
- [x] Code review
- [x] Pragmatic review
- [x] Production readiness
- [x] Reality check
- [x] All six reports on disk

## Fix & Re-Verification History
Cycle 1 (2026-12-09T17:29:53Z). The user chose "Napraw szybkie". A light re-check followed: the full frontend suite, the feature's backend tests and a code review of the fix diffs (code-review-reverify.md).

| Issue | Fix | Re-check |
|---|---|---|
| #1 link parity | `public_link_url` cuts the first segment at `/?#`; rows `/acme?x=1` and `/acme#x` | resolved: both stacks read the shared table |
| #2 logout untested | `AuthContextSubdomain.test.tsx` (3 tests) | resolved |
| #5 navigationGuard | `appPath(internalPathname(...))` for clicks and popstate; 2 tests | resolved |
| #7 cookie after rollback | `clearSession` expires `Domain=<hostname>` when the feature is off; runbook step 11 note | resolved (see new info R1, R2) |
| #8 TLS-off log | the script logs missing or empty certificates | resolved (`nginx -t` passed in a throwaway container) |
| #10 fullmatch | `has_subdomain`/`is_circle_pseudo_slug` use `fullmatch`; `acme
` row | resolved |
| #16 .gitattributes | `*.sh text eol=lf` | resolved (commit it together with the script) |
| #17 TLS hardening | `ssl_session_cache`/timeout; deploy hook `nginx -t && nginx -s reload` | resolved; the automated `nginx -t` matrix is still manual |

New info from the re-check:
- **R1:** after a rollback, a leftover domain cookie from a user who never logged out can coexist with a new host-only one until its JWT expires.
- **R2:** the `clearSession` fallback on a subdomain host after a rollback targets `acme.gooo.pl`, not the apex.

One flaky unrelated focus test ("Usuń grupę" dialog) failed once and passed on the full re-run.
