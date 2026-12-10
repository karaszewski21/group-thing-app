# Code Review Re-verification (Phase 11 fixes, cycle 1)

**Date**: 2026-12-09
**Path**: fix diffs listed in `implementation/work-log.md` "Phase 11 fixes"
**Scope**: all (correctness and security of the fix diffs only)
**Status**: ✅ Clean (0 critical, 0 warnings, 2 info)

## TL;DR

Every targeted issue is fixed, with tests or runbook text to show it: (1) `/acme?x=1` link parity, (2) subdomain logout test, (5) navigationGuard internal paths, (7) domain cookie after rollback, (8) TLS-off log, plus fullmatch, ssl_session_cache, the deploy hook's `nginx -t`, and `.gitattributes`. No new warnings or critical issues. Two informational notes. All tool baselines hold: ruff 28, mypy 15, eslint 39 (delta 0), typecheck clean. Backend: 202 passed. The first full frontend run had 1 failure out of 2819 tests: a focus assertion in a "Usuń grupę" dialog test, outside this task's changes. A clean full re-run passed 245 files / 2819 tests.

## Key Decisions

- Read the fix diffs only. Original findings W1/W2/I1/I5 map to issues (2)/(1)/(5)/fullmatch.
- Took the full-suite re-run as authoritative for the flaky focus test. The failing assertion is `toHaveFocus` on "Anuluj" in a group-delete dialog. That test touches no subdomain code and passed on the re-run.

## Open Questions / Risks

- Info R1: after a rollback, with the feature off, `setSession` writes only a host-only cookie. A shared `Domain=` cookie from an earlier user who never logged out can stay beside it until its JWT `Max-Age`. The backend cookie read on GET and the SSR `initialToken` could then pick either entry. This needs a shared browser plus an unexpired old session, and localStorage still wins on the client. Accepted under "rollback" in runbook step 11.
- Info R2: the `clearSession` fallback uses `parsePublicHost(window.location.origin)`. On a subdomain host after a rollback it derives `acme.gooo.pl`, not `gooo.pl`, so a logout made there does not expire the apex-domain cookie. After a rollback users land on the apex, so the impact is small.

## Summary
- **Critical**: 0
- **Warnings**: 0
- **Info**: 2 (R1, R2 above)

## Per-issue verification

| # | Issue | Result | Evidence |
|---|-------|--------|----------|
| 1 | `/acme?x=1` link parity (W2) | Resolved | `organizations_acl.py` `_FIRST_SEGMENT = r"/([^/?#]*)"` + `rest` prefixed with `/`. `subdomain_cases.json` rows `/acme?x=1` → `https://acme.gooo.pl/?x=1` and `/acme#x` → `/#x`. The same JSON drives `subdomains.test.ts:82` against TS `splitPath`. |
| 2 | Subdomain logout untested (W1 part) | Resolved | `AuthContextSubdomain.test.tsx`: 3 tests (subdomain → `https://gooo.pl/login`; apex and feature-off → `/login`). The cross-tab staleness part (#3) stays accepted by the user. |
| 5 | navigationGuard raw pathnames (I1) | Resolved | `navigationGuard.ts` `appPath()` = `normalizeAppPath(internalPathname(...))` for clicks and popstate. Facade calls pass internal `pathnameOf(to)`. `navigationGuardSubdomain.test.tsx` has 2 tests. |
| 7 | Domain cookie after rollback | Resolved (see R1/R2) | `clearSession` expires `Domain=<sharedCookieDomain() ?? parsePublicHost(origin).cookieDomain>`. `session.test.ts` "clearSession also expires a domain cookie left from when they were on" plus the localhost no-domain case. Runbook step 11 documents it. |
| 8 | TLS-off silent | Resolved | `40-public-host.sh` logs "base URL is https but … missing or empty, TLS off" and "certificates found but the base URL is not https, TLS off". |
| — | Python `$` trailing newline (I5) | Resolved | `has_subdomain` uses `fullmatch` for every regex. JSON row `"acme\n"` → false. |
| — | ssl_session_cache | Resolved | Generated 443 server: `ssl_session_cache shared:SSL:10m; ssl_session_timeout 1d;`. |
| — | Deploy hook config check | Resolved | Runbook step 3: `exec -T frontend sh -c 'nginx -t && nginx -s reload'`. |
| — | `.gitattributes` | Resolved | `*.sh text eol=lf`; `40-public-host.sh` has 0 CR bytes. Both files are still untracked and must be committed together. |

Security check on the fixes: the cookie `Domain` comes only from the parsed base config or the page's own origin, never from input. The nginx script still allowlists hostname and port before writing config. The e-mail ACL builds URLs from settings and `has_subdomain`-validated labels only. No secrets are touched.

## Test results

| Check | Result | Baseline |
|-------|--------|----------|
| Frontend vitest (full) | 2819 / 2819 passed, 245 files (re-run). First run: 1 flaky failure in an unrelated dialog-focus test | — |
| `npm run typecheck` | clean | clean |
| `npx eslint .` | 39 problems (10 errors, 29 warnings) | 39, delta 0 |
| Backend pytest (6 files) | 202 passed | — |
| ruff `app tests` | 28 | 28, delta 0 |
| mypy `app` | 15 errors in 8 files | 15, delta 0 |

## Metrics
- Potential vulnerabilities introduced: 0
- N+1 query risks: 0 (no DB code in the fixes)

## Prioritized Recommendations
1. Commit `.gitattributes` together with `src/frontend/nginx/40-public-host.sh`, so the LF rule applies on checkout.
2. Optional: on a rollback logout, also expire the cookie at the parent of a subdomain host (R2). If not, mention clearing cookies in the runbook (already there).
3. Optional: stabilise the flaky "Anuluj" focus assertion in the group-delete dialog test.
