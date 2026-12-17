# Re-verification Report (after fixes)

**Date**: 2026-12-16
**Path**: src/frontend (consent, legal, account, auth/session, lib/documentCookie), CHANGELOG.md, deploy/README.md, .maister/docs
**Scope**: issues #1-8, #11, #13 from `verification/implementation-verification.md`
**Status**: Passed. One info-level residual remains.

## TL;DR
- All 10 targeted issues are resolved. Frontend suite: **272 files / 3100 tests passed**. `npm run typecheck` (`tsc --noEmit`) is **clean**.
- The fixes introduced no new problem. One info-level residual: `.maister/docs/project/tech-stack.md:120` still calls the maps consent category „Mapy Google”, the old name from #7.

## Key Decisions
- „Mapy Google” in descriptive copy is left as is: the product name is correct there (`CookieSettingsSheet.tsx:42` description, `CookiePolicyView.tsx:163` prose). Only places that name the *category* count toward #7.
- The `session.ts` refactor that went with #3 was checked for behaviour parity. `clearSession` → `expireDocumentCookie` does the same as the removed inline code: it expires the host-only copy, then the domain copy, falling back to the parsed apex.

## Open Questions
- None.

## Risks
- None new. The launch gates are unchanged: placeholders, lawyer review, and releasing together with the carousel.

## Summary
- **Critical**: 0
- **Warnings**: 0
- **Info**: 1 (residual doc naming in tech-stack.md)

## Per-issue verification

| # | Result | Evidence |
|---|--------|----------|
| 1 | Resolved | `features/consent/consentStore.ts:76-77`: `expireDocumentCookie(CONSENT_COOKIE)` runs before the write. `lib/documentCookie.ts:28-32` expires the host-only copy and the domain copy, falling back to `parsePublicHost(origin).cookieDomain` when subdomains are off. Test at `test/consentStore.test.ts:75` ("replaces a domain copy left from when subdomains were on…"). |
| 2 | Resolved | `consentStore.ts:31-36`: `decodeURIComponent` is wrapped in try/catch and returns `"undecided"`. Test at `test/consentStore.test.ts:109` (`%E0%A4%A`). |
| 3 | Resolved | `auth/session.ts:1` now only imports from `lib/documentCookie`. There is no re-export, and the only `sharedCookieDomain` definition is `lib/documentCookie.ts:6`. |
| 4 | Resolved | `architecture.md:676`: "server-rendered views in `features/legal/` (only the embedded `CookieSettingsCard` is a client component)". Confirmed: no `"use client"` in `features/legal/*.tsx`, and `consent/CookieSettingsCard.tsx:1` is a client component. |
| 5 | Resolved | `CHANGELOG.md:38`: the `/privacy` link is now in Konto → „Informacje”. `CHANGELOG.md:44` records that the footer was removed. |
| 6 | Resolved | `architecture.md:1338` runbook regex `\[[[:upper:]][[:upper:] -]*\]`. Running it now matches only page text in TermsOfServiceView, HelpView, CookiePolicyView and PrivacyView. The code comments say "placeholders"/"bracketed … placeholder" (CookiePolicyView.tsx:67, HelpView.tsx:46, TermsOfServiceView.tsx:36, PrivacyView.tsx:5) and none of them matches. `[names, purpose, lifetime]` (CookiePolicyView.tsx:25) is lowercase, so it does not match. |
| 7 | Resolved (1 info residual) | The category name is „Mapy i treści zewnętrzne (Google)” in `CookieSettingsCard.tsx:23`, `CookieSettingsSheet.tsx:11,41`, `CookiePolicyView.tsx:164`, `INDEX.md` and `CHANGELOG.md:40-41`. **Residual:** `.maister/docs/project/tech-stack.md:120` still says "the visitor's „Mapy Google” cookie consent". |
| 8 | Resolved | `features/account/accountStyles.ts` is deleted and nothing references it. `accountPageStyles.ts` adds `ACCOUNT_SECTION_HEADING`, plus `ACCOUNT_SECTION_LABEL`/`ACCOUNT_MAIN_SECTION_LABEL` built from it. The class set of `ACCOUNT_SECTION_LABEL` is unchanged (same tokens, reordered). Used at `AccountView.tsx:18,51` and `AccountInfoSection.tsx:6`. |
| 11 | Resolved | `deploy/README.md:52`: `next build` needs outbound HTTPS to `fonts.googleapis.com`/`fonts.gstatic.com`, with a `curl -sI` check. |
| 13 | Resolved | `CHANGELOG.md:40`: the change applies at once in open tabs on the same address, and in tabs of other Organization subdomains only after the visitor returns to them. |

## New-problem check
- `expireDocumentCookie` is now shared by `session.ts` (`clearSession`), `consentStore.ts` and `recentlyViewedStore.ts`, with logic identical to the old inline session code. On `localhost` the domain is `null`, so only the host-only copy is expired, which is correct.
- In `saveConsent`, the domain-scope expiry followed by the write leaves exactly one copy in both modes: subdomains on gives the Domain copy, subdomains off gives the host-only copy.
- No new lint-relevant patterns, no `console.log`, no secrets.

## Metrics
- Vitest: 272 test files, 3100 tests, 0 failures (232 s)
- Typecheck: 0 errors
- Potential vulnerabilities: 0
- N+1 query risks: 0 (frontend-only change)

## Prioritized Recommendations
1. (Info, fixable) In `.maister/docs/project/tech-stack.md:120`, change „Mapy Google” cookie consent to „Mapy i treści zewnętrzne (Google)” cookie consent.
