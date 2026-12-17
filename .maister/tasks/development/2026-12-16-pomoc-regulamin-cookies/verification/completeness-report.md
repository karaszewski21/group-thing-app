# Completeness Report: Pomoc, Regulamin, Polityka cookies i okno zgody

## TL;DR
- **Status: passed_with_issues.** 0 critical, 3 warnings, 5 info.
- **Plan:** 62 of 62 steps checked (71 checkboxes counting the 9 group headers), 100%. Every group has code evidence. The 22 feature test files rerun here pass: 307 tests, 0 failures.
- **Standards:** mostly compliant. One small gap: a dead re-export in `auth/session.ts` goes against minimal-implementation.
- **Documentation:** adequate. The work log is thorough and the runbook has all R23 steps, but `architecture.md` calls the legal views "client views", and an older CHANGELOG line still mentions the removed footer.

## Key Decisions (of this check)
- Only this task's files were checked. That means the work-log "Files Modified" lists plus the plan's file lists. The carousel task's files are out of scope: `recentlyViewedStore.ts`, `RecentlyViewedSection`, `homeFeedViewState`, `test_authorization_matrix.py`, the `search` backend files and `HomeFeed`. They were read only to confirm that the carousel uses the consent API (R24).
- Test evidence: I reran the frontend feature tests myself. For the full frontend and backend suites I relied on the work log, which reports 3091/3091 frontend tests and 2623 passed / 1 failed backend tests, the failure being the old migration-0053 test.

## Open Questions
- In the work log, ruff reports 57 issues against a baseline of 28 ("counted differently"). That gap was not reconciled. The test-suite runner should confirm that none of the extra issues are in this task's files. The only backend file this task touched is `app/organizations/slugs.py`, which gained 4 lines.
- `next build` was not run because it needs network access to Google Fonts. R21 (self-hosted fonts) is therefore checked only by the source-text guard tests and typecheck.

## Risks
- Release gate: this task must ship in the same web image as `2026-12-16-ostatnio-ogladane-karuzela`. It is documented as step 1 of the runbook (`architecture.md` "Launch runbook for the legal pages and cookie consent").
- The legal texts are drafts with `[PLACEHOLDERS]`. Placeholder counts match the content files: in each content file the only extra mention is its own TL;DR or placeholder list.

---

## 1. Plan Completion

| Group | Steps | Checked | Code evidence (spot check) |
|---|---|---|---|
| 1 Consent core | 8 | 8 | `lib/documentCookie.ts` (sharedCookieDomain / writeDocumentCookie / expireDocumentCookie); `features/consent/consentCookie.ts` (4-part parse, UTC date ≤ tomorrow, `RECENTLY_VIEWED_COOKIE`); `consentStore.ts` (BroadcastChannel guarded, visibilitychange, expiry before notify); `useCookieConsent.ts` (context default `"undecided"`); `app/layout.tsx` server read → `Providers initialConsent`; `auth/session.ts` now delegates to `lib/documentCookie.ts` |
| 2 Fonts | 5 | 5 | `app/fonts.ts` (Figtree, Bricolage_Grotesque `axes: ["opsz"]`); `<html className={figtree.variable bricolage.variable}>`; no `fonts.googleapis`/`gstatic` left in `src/` (only in the guard test) |
| 3 Consent UI | 8 | 8 | `CookieConsentBox.tsx` (`role="region"`, z-30, `md:mx-auto md:max-w-140`, no transform, `useRegisterOpenSheet(true)`, the sheet as a sibling in a fragment); `CookieSettingsSheet.tsx` (intro `<p>`, no subtitle, 3 rows, locked `aria-disabled` switch with sr-only "Zawsze włączone"); `CookieSettingsCard.tsx`; `SiteFooter.tsx` deleted and no references left in `src/` |
| 4 Legal pages + slugs | 9 | 9 | 3 thin `page.tsx` files with R1-R3 metadata; HelpView with 9 `<Topic>`s, 34 `<Question>`s and `ANCHOR_CARD` (`scroll-mt-20`); Terms `regulamin-${n}` anchors; CookiePolicyView `cookies-${n}`, `overflow-x-auto`, `CookieSettingsCard`; `legalStyles.ts`; R20 in PrivacyView; slugs in `reservedSlugs.ts`, `subdomains.ts` and `slugs.py:57-60` |
| 5 Map gate | 5 | 5 | `PlaceMapEmbed.tsx` `"use client"`, placeholder `role="group"`, "Pokaż mapę" + "Zawsze pokazuj mapy"; `LocationAddForm.tsx:319` `showMap = mapAllowed && (mapRequested \|\| (pin !== null && maps))` |
| 6 Konto | 8 | 8 | `accountStyles.ts`, `AccountInfoSection.tsx` (5 rows, meta covers all 5 states), `GuestAccountView.tsx`, `PanelGate` guest branch, `PROTECTED_PREFIXES` `"/account/"`, `ListRowItem.icon`/`hasPopup`, BottomNav comment |
| 7 Sign-up notices | 5 | 5 | RegisterForm and SocialAuthButtons notices link `TERMS_OF_SERVICE_PATH` + `PRIVACY_PATH` with `onNavigateAway`; AuthTabs passes it on |
| 8 Docs + runbook | 6 | 6 | `architecture.md:672` section, runbook with release gate first, slug query, placeholders/`JWT_EXPIRATION_MS`, lawyer review, smoke test (+ build note, rollback); `tech-stack.md` next/font; CHANGELOG `## Unreleased` lines 39-43+; carousel spec `## Coordination note` at line 238 |
| 9 Test review | 8 | 8 | +2 gap tests in `consentStore.test.ts` (visibilitychange, BroadcastChannel); ItemDetailPage/AppPage regressions fixed |

**Tests rerun in this check:** 22 files (consentCookie, consentStore, documentCookie, fontsSource, CookieConsentBox, CookieSettingsSheet, HelpView, TermsOfServiceView, CookiePolicyView, PlaceMapEmbed, GuestAccountView, PrivacyView, routeManifest, proxy, reservedSlugs, subdomains, SocialAuthButtons, AccountView, LocationAddForm, PublicLayout, ssrSafety, session). All 307 tests pass.

**Notes:**
- `EventPage.test.tsx` is listed in the Group 3 files but was not modified. The work log reports it passing without changes, so this is not a gap.
- The backend `tests/test_organizations.py` has the three slugs added to the refusal parametrize list (`+"pomoc", "regulamin", "cookies"`).

## 2. Standards Compliance

| Standard | Applies? | Reasoning / result |
|---|---|---|
| global/minimal-implementation.md | Yes | No analytics/marketing categories, no backend consent store. **Gap:** `auth/session.ts:3` `export { sharedCookieDomain };` has no importer left (the carousel's `recentlyViewedStore.ts:2` imports from `lib/documentCookie`), so it is dead code (warning) |
| global/commenting.md | Yes | Doc comments explain intent, no change-log comments. Followed |
| global/coding-style.md | Yes | Naming consistent. Followed |
| global/conventions.md | Yes | Docs updated alongside the code. Followed, apart from the doc inaccuracy in section 3 |
| global/validation.md | No | No user input forms added |
| global/error-handling.md | No | No error paths added; the cookie store has no failing I/O |
| frontend/components.md | Yes | Thin route files over `features/legal`; every new `.tsx` exports only components (checked with `grep ^export`); constants in `.ts` (`legalStyles.ts`, `accountStyles.ts`, `useCookieConsent.ts`); routing facade only (no `next/link`/`next/navigation` in the new modules); `useSyncExternalStore` with a server snapshot; `PanelGate` branch. Followed |
| frontend/accessibility.md | Yes | ModalSheet reuse, `role="switch"`/`aria-checked`, locked `aria-disabled` + sr-only, `aria-haspopup="dialog"` on all three openers, emoji `aria-hidden` with `{" "}` outside the span (appComponents ListCard), labelled non-modal region, open-sheet registration. **Info:** the placeholder buttons are `min-h-10` / `min-h-8` and the help chips `min-h-10`, below the spec's 44px target note (R11 asks for the placeholder to fit 176px). Box and sheet controls are `min-h-11` |
| frontend/css.md, responsive.md | Yes | Tokens only, mobile-first, `overflow-x-auto` table wrapper, `scroll-mt-20` on anchors. Followed |
| frontend/data-fetching.md | Yes | No queries added; consent is a local external store. Followed |
| testing/frontend-testing.md | Yes | Explicit vitest imports in all 11 new test files, files in `src/test/`. Followed |
| testing/backend-testing.md | Yes (slugs) | Existing parametrized test extended. Followed |
| backend/security.md, api.md, models.md, queries.md, jooq.md, migrations.md, plugin-auth.md, time.md | No | No endpoint, model, query or migration change; only a constant set in `slugs.py` |
| CLAUDE.md secrets rule | Yes | Docs name variables only (`JWT_EXPIRATION_MS`); no values. Followed |

Totals: 23 standards (incl. the CLAUDE.md rule) checked; 12 apply; 11 fully followed, 1 with a warning (minimal-implementation).

## 3. Documentation Completeness

- **implementation-plan.md:** intact, all 71 boxes `[x]`.
- **work-log.md:** timestamped entries (15:37Z → 16:39Z) for every group, standards per group, files modified, test counts and a final completion entry. **Info:** the Group 1 note says `session.ts` re-exports `sharedCookieDomain` for the carousel; that no longer holds.
- **Spec alignment R1-R24:** every requirement has code or a doc change:
  - R1-R4: pages
  - R5-R8: core
  - R9-R10: box and sheet
  - R11-R12: maps
  - R13-R16: Konto
  - R17: footer removed
  - R18: sign-up notices
  - R19: no code needed (reserved slugs plus the facade)
  - R20: PrivacyView
  - R21: fonts
  - R22: slugs on both stacks
  - R23: docs and runbook
  - R24: coordination note present, and the carousel uses `hasFunctionalConsent`/`subscribeConsent`/`RECENTLY_VIEWED_COOKIE`/`lib/documentCookie`
- **Gaps:**
  - `architecture.md:676` says "server `page.tsx` files with static metadata over **client views** in `features/legal/`". HelpView, TermsOfServiceView and CookiePolicyView have no `"use client"` and are server components (R1: "no client JS"); only `CookieSettingsCard` is a client component. (warning)
  - `CHANGELOG.md:38` (an older Unreleased entry) still says `link „Prywatność” w stopce`, but the footer is removed. This is already flagged in the work log and to the user. (warning)

## Issues

| # | Source | Severity | Description | Location | Fixable | Suggestion |
|---|---|---|---|---|---|---|
| 1 | standards | warning | Dead re-export, no importer left | `src/frontend/src/auth/session.ts:3` | yes | Remove `export { sharedCookieDomain };` |
| 2 | documentation | warning | Legal views described as client views | `.maister/docs/project/architecture.md:676` | yes | Say "server views (only `CookieSettingsCard` is a client component)" |
| 3 | documentation | warning | Stale footer mention in an Unreleased entry | `CHANGELOG.md:38` | yes | Reword to Konto → Informacje |
| 4 | standards | info | Placeholder/chip targets below 44px (`min-h-10`, `min-h-8`) | `components/shared/PlaceMapEmbed.tsx`, `features/legal/HelpView.tsx` | yes | Accept as a deliberate trade-off for the 176px fit, or raise to `min-h-11` |
| 5 | standards | info | Local `BTN_SECONDARY` instead of a shared style | `features/account/GuestAccountView.tsx:7` | yes | Optional; the look differs from `BTN_GHOST` on purpose |
| 6 | documentation | info | Work-log Group 1 note on the re-export is outdated | `implementation/work-log.md` | yes | Update together with issue 1 |
| 7 | plan_completion | info | `next build` not run (needs Google Fonts network) | R21 | no | Run it in CI or on the build host before release |
| 8 | standards | info | ruff 57 vs baseline 28 ("counted differently") not reconciled | work-log final entry | no | Confirm in the test-suite run that no new issue is in `slugs.py` |
