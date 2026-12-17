# Implementation Verification — „Ostatnio oglądane” (recently viewed carousel)

## TL;DR
- Verdict after fixes: **✅ Passed** for the carousel code. All 8 warnings (W1–W8) were fixed and re-checked.
- Tests after fixes: 3371 of 3371 passed. That covers the full frontend suite (3100) plus the backend tests for the touched areas (271). The last full backend run was 2620 of 2621, and its one failure is the old stale migration-0053 test.
- Remaining: 0 critical, 0 warnings, 3 info notes. There is also 1 external release gate: the cookie-consent task, with its placeholders and lawyer review, has to ship in the same image.
- Re-verified once (reverify_count 1).

## Open Questions / Risks
- **Release gate, external to this task:** the consent task still has 10 placeholders and is waiting for the lawyer review. Both tasks are uncommitted and must ship in one web image.
- **I1, info:** the host vhost `deploy/host-nginx-gooo.pl.conf` (`location /`) logs full URLs, so `?ids=` is recorded at the host level. `?token=` page URLs are logged there the same way, and that problem predates this task. The fix would be `access_log off` or a format without the query for that location.
- **I2, info:** if a token expires while a public page is open, the list stays until the next full load or 401. Public reads never answer 401.

## Executive summary
The feature works end to end for guests and logged-in users, across Organization subdomains, and only with functional cookie consent. The first verification cycle found 0 critical issues and 8 warnings. The user approved fixing all 8, including two changes of earlier decisions: I3, the list is now cleared on every session end, and W6, `ids=` is masked in the log. One re-verification cycle confirmed every fix and found no new problems.

## Implementation plan
- 39 of 39 steps are done. That is groups 1–7 plus Group 8 (consent gate), which is now recorded in the plan (md and HTML).

## Test suite
| Run | Result |
|---|---|
| Re-verify: Vitest, full run | 3100/3100 ✅ |
| Re-verify: backend (email config/access log, deploy config, recently viewed, search, matrix, boundaries) | 271/271 ✅ |
| mypy / tsc / ESLint | 15 / 0 / 39, all at baseline ✅ |
| Earlier: full backend run (no change to backend business code since; only `access_log.py` was changed) | 2620/2621; the failure is the stale migration-0053 test |

## Standards and documentation
- Standards compliant. The dead re-export flagged under minimal-implementation has been removed.
- `architecture.md` has been updated:
  - the Recently viewed entry
  - the personalised routes line, including `Vary: Authorization, Cookie`
  - the `lib/documentCookie` note
  - runbook step 5 (smoke checks) and step 7 (rollback)
- The spec has a new „Verification amendments” section, and its text on the consent gate and I3 is updated.

## Optional reviews (cycle 1 → after fixes)
| Review | Cycle 1 | After fixes |
|---|---|---|
| Code review | 2 warnings, 5 info | clean, 3 info (code-review-reverify.md) |
| Pragmatic review | appropriate, 1 dead re-export | re-export removed |
| Production readiness | GO with mitigations; release NO-GO | rate limit, log masking and runbook lines added; release still waits on the consent task's gates |
| Reality check | ready, G1 gap | G1 fixed (W1) |

## Fix & Re-Verification History
| Issue | Fix | Re-check |
|---|---|---|
| W1: consent given on the item page did not record the item | `ItemPage` effect depends on `useCookieConsent().functional` | resolved: test at `ItemDetailPage.test.tsx:1840` |
| W2: no nginx rate limit | `location = /api/public/items` on `public_reads` (burst 20, 429) | resolved: `locations.conf:37-42` plus a static config test |
| W3: dead `sharedCookieDomain` re-export | removed from `auth/session.ts`; docs updated | resolved: no importer left |
| W4: list survived a session end | cleared in `expireSession` (also called by logout and AuthGuard), on a 401 with a token, and when the boot reconcile drops a stored token; guests keep the list | resolved: 4 auth tests plus 1 API client test |
| W5: strip hard to scroll on desktop | thin scrollbar from `md:`; `ul aria-labelledby` points at the h2 | resolved |
| W6: `ids=` in the access log | `[?&](?:_?token\|ids)=` masked | resolved in the app; the host-nginx log is I1 |
| W7: runbook gaps | carousel smoke checks in step 5, rollback in step 7, L235 route list | resolved |
| W8: plan and spec drift | Group 8 added to the plan; spec amended | resolved |
| I3 (reverify info): docs wording about boot clearing | `architecture.md` now says "does not survive the boot reconcile" | resolved |

## Remaining issues
| # | Severity | Issue | Fixable |
|---|---|---|---|
| R | release gate | Consent task placeholders and lawyer review; ship both tasks in one image | no (owner) |
| I1 | info | Host vhost access log records query strings (`ids=`, `token=`) | yes (infrastructure; outside this task) |
| I2 | info | Token expiry on an open public page clears the list only on the next full load | accept |

## Recommendations
1. Close the consent task's gates, then deploy both tasks together through `deploy/remote-deploy.sh` and run the step-5 smoke checks.
2. Optionally set `access_log off` (or a format without the query) on the host vhost `location /`.

## Verification checklist
- [x] Completeness
- [x] Test suite, re-run after fixes
- [x] Code review, plus a re-review of the fixes
- [x] Pragmatic review
- [x] Production readiness
- [x] Reality check
- [x] Every report is on disk (test-suite-results-reverify.md and code-review-reverify.md included)
