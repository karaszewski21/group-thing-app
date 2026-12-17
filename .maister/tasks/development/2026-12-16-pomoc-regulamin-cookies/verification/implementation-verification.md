# Implementation Verification — Pomoc, Regulamin, cookies i okno zgody

## TL;DR
- **Verdict: ⚠️ Passed with Issues (after re-verification).** 0 critical, 0 code warnings remaining; all 8 warnings and 2 info items fixed and re-checked. Remaining: 2 release blockers (process, owner action) and optional info items.
- Re-verification: frontend full suite 272 files / 3100 tests pass, typecheck 0 errors.
- Plan 62/62 steps (100%). Full suites passed during implementation (frontend 3091/3091; backend 2623 passed, 1 pre-existing unrelated migration-0053 failure). The reality check drove the running app and confirmed the feature works end to end.
- The headline is the release: production readiness is **NO-GO until the release gates close**. The legal placeholders must be filled and reviewed by a lawyer, and this task must ship in the same push as the carousel (every push to `main` deploys). These are process gates the user knowingly planned for (runbook), not code defects.

## Open Questions / Risks
- Placeholders in /regulamin, /cookies and /privacy need the owner and a lawyer review before any push to `main`.
- Joint release with `2026-12-16-ostatnio-ogladane-karuzela`; is a "Required reviewers" rule set on the GitHub `production` environment?
- `next build` was never run; it needs outbound HTTPS to Google Fonts.
- Subdomain sharing of `gooo_consent` is covered only by unit tests; no `lvh.me` smoke test was run.

## Executive summary
Everything the user asked for is built and works in the running app: the OLX-style box, the settings sheet, the map placeholder, `recently_viewed` behind consent, guest Konto with Informacje, the three legal pages, the reserved slugs, the removed footer and self-hosted fonts. The reviews found two consent-cookie robustness warnings worth fixing and a handful of small doc/code tidy-ups.

## Implementation plan (completeness checker)
62/62 steps, every group backed by code. 22 feature test files rerun: 307 passed.

## Test suite
Skipped in verification; it passed during implementation (see work-log final entry). The reality check reran 23 targeted files (389 tests) and the backend slug tests (38): all pass. Typecheck clean, eslint 39 (= baseline), mypy 15 (= baseline).

## Standards compliance
Mostly compliant (11/12 applicable). Gap: dead re-export in `auth/session.ts:3`.

## Documentation
Adequate; `architecture.md:676` calls the legal views "client views" (they are server components); `CHANGELOG.md:38` still mentions the footer "Prywatność" link.

## Optional reviews
| Review | Result |
|---|---|
| Code review | 0 critical, 2 warning, 7 info |
| Pragmatic review | ✅ Appropriate; 0 critical/high, 1 medium, 4 low |
| Production readiness | NO-GO until release gates close (2 blockers = release process, 5 concerns, 4 recommendations); readiness 82% |
| Reality check | ⚠️ Gaps: works end to end; release gates open; W1/W2 recommended |

## Issues requiring attention
| # | Sev | Source | Issue | Location | Fixable |
|---|---|---|---|---|---|
| 1 | warning | code review / reality | `saveConsent` never expires an old domain-wide `gooo_consent` while subdomains are off, and the reader takes the first entry → after a subdomain rollback a new choice (incl. withdrawal) can be shadowed | features/consent/consentStore.ts:26-31,66-74 | yes |
| 2 | warning | code review | `decodeURIComponent` in `readConsent` (called during render) can throw `URIError` on a malformed cookie and break public pages | consentStore.ts:30 | yes |
| 3 | warning | completeness / pragmatic | Dead `export { sharedCookieDomain }` | auth/session.ts:3 | yes |
| 4 | warning | completeness | architecture.md calls legal views "client views" | .maister/docs/project/architecture.md:676 | yes |
| 5 | warning | completeness / prod / code | Old CHANGELOG line mentions the footer "Prywatność" link | CHANGELOG.md:38 | yes |
| 6 | warning | production | Runbook placeholder grep can never pass: code comments list placeholder names | CookiePolicyView.tsx:66-67, PrivacyView.tsx:6, architecture.md runbook step 3 | yes |
| 7 | warning | production | Maps category named „Mapy Google” in CookieSettingsCard/docs vs „Mapy i treści zewnętrzne (Google)” in sheet and /cookies | CookieSettingsCard.tsx:23, architecture.md, CHANGELOG | yes |
| 8 | warning | pragmatic | `accountStyles.ts` is a third copy of the Konto section-label style | features/account/accountStyles.ts | yes |
| 9 | blocker (release) | production / reality | Placeholders in legal pages; lawyer review | TermsOfServiceView, CookiePolicyView, PrivacyView | no (owner) |
| 10 | blocker (release) | production / reality | Auto-deploy on push vs paired release with the carousel | .github/workflows/deploy.yml | no (process) |
| 11 | info | production | Add the Google Fonts build-time need to deploy/README.md prerequisites | deploy/README.md | yes |
| 12 | info | code review | A map shown with „Pokaż mapę” stays after maps consent is withdrawn | PlaceMapEmbed.tsx | spec decision |
| 13 | info | code review | CHANGELOG "every open tab" slightly overstates cross-subdomain sync | CHANGELOG.md | yes |
| 14 | info | various | Small buttons below 44px in the map placeholder and help chips; box after BottomNav in DOM order; FOCUS_RING copies; HelpView `find(...)!`; duplicate-cookie reader helper shared with the carousel; `next build` not run; ruff count 57 vs 28 not reconciled (slugs.py clean) | — | optional |

## Fix & Re-Verification History
| # | Issue | Fix | Re-check |
|---|---|---|---|
| 1 | Old domain-wide gooo_consent shadows a new choice | `saveConsent` expires every copy before writing (+test) | resolved — consentStore.ts:76-77, test :75 |
| 2 | Malformed cookie throws in render | try/catch → "undecided" (+test) | resolved — consentStore.ts:31-36, test :109 |
| 3 | Dead re-export | removed | resolved — auth/session.ts:1 |
| 4 | "client views" wording | server-rendered | resolved — architecture.md:676 |
| 5 | Footer line in CHANGELOG | points to Konto → Informacje | resolved — CHANGELOG.md:38 |
| 6 | Runbook placeholder grep | comments reworded; regex fixed (also catches [E-MAIL]) | resolved — architecture.md:1338 |
| 7 | Two maps category names | „Mapy i treści zewnętrzne (Google)” everywhere | resolved (tech-stack.md:120 leftover fixed after re-check) |
| 8 | accountStyles.ts duplicate | merged into accountPageStyles.ts | resolved |
| 11 | Google Fonts build need | deploy/README.md:52 | resolved |
| 13 | Tab-sync wording | CHANGELOG.md:40 | resolved |

Reverify count: 1. Evidence: reverify-report.md.

## Recommendations
Fixes 1–8, 11, 13 done. Close 9–10 via the runbook before pushing. Run one `next build` with network access and an `lvh.me` subdomain smoke test before release.

## Verification checklist
- [x] Completeness checker
- [x] Test suite (passed during implementation)
- [x] Code review
- [x] Pragmatic review
- [x] Production readiness
- [x] Reality check
- [x] All reports on disk

## Reports
completeness-report.md · code-review-report.md · pragmatic-review.md · production-readiness-report.md · reality-check.md
