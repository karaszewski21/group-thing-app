# Pragmatic Review — Pomoc, Regulamin, Cookies (2026-12-16)

## TL;DR

**Status: ✅ Appropriate.** The change is lean for a demo-stage Next.js app. It adds no dependency, no backend endpoint and no migration. The consent core is about 170 lines across 4 small modules (`lib/documentCookie.ts` 32, `consentCookie.ts` 45, `consentStore.ts` 74, `useCookieConsent.ts` 18). The legal pages are static JSX with native `<details>` and no client state. The guest Konto is a 33-line view.

The parts that look heavy, such as `BroadcastChannel` plus `visibilitychange` and the "date no later than tomorrow" check, are explicit spec requirements (R5, R8, "Date skew"), not something the implementation invented. The task's real simplification is the move of cookie writing from `auth/session.ts` into `lib/documentCookie.ts`, which now serves 3 consumers.

Findings: 0 Critical, 0 High, 1 Medium, 4 Low. Total cleanup effort: under 30 minutes. None of it blocks release.

## Key Decisions (reviewed and accepted)

- **One domain-cookie writer** (`lib/documentCookie.ts`): it was taken out of `auth/session.ts` and is used by the session, the consent store and the carousel store. This is good consolidation, not new abstraction.
- **Consent state as a primitive string** (`"undecided" | "00" | "10" | "01" | "11"`), read through `useSyncExternalStore` with the server snapshot coming from context. It stays hydration-safe with no caching layer. This is about as simple as SSR-correct state can be.
- **Legal pages as plain JSX, styled by shared `legalStyles.ts` constants**, reused by the existing `PrivacyView`, which removed its inline copies. There is no CMS, MDX or content pipeline, which is right for placeholder text that a lawyer still has to review.
- **`ListCard` gains 2 optional props** (`icon`, `hasPopup`). The existing component was extended instead of forked.
- **Self-hosted fonts through `next/font/google`**: 16 lines, and they remove a third-party request instead of adding a consent category for it.

## Open Questions

1. Should the spec-mandated "date ≤ tomorrow" validation in `parseConsent` be kept? Nothing reads the date. It only adds a way to reject a first-party cookie the app itself wrote. It is cheap and tested, so this is a question, not a finding.
2. Is the cross-subdomain `visibilitychange` re-read worth keeping while Organization subdomains are not yet live in production? It is 6 lines, so keeping it is fine.

## Risks

- **Release coupling with the carousel task** (spec R23/R24): `/cookies` names `recently_viewed`. Shipping this task without the carousel would leave the policy describing a cookie that does not exist. The runbook release gate covers this; it is noted here because it is a process dependency, not a code one.
- **Stale CHANGELOG line**: an older Unreleased entry still mentions the footer link „Prywatność”, and the footer (`SiteFooter`) has been deleted (work-log Group 8).
- **The `next build` now needs outbound HTTPS to Google Fonts.** It was not run during implementation, so the build path is unverified.

---

## 1. Complexity Assessment

| Dimension | Observation | Verdict |
|---|---|---|
| Project scale | Demo stage, no real data ("demo code, no back-compat"), small team | Favour simplicity |
| New infrastructure | None (no dependency, endpoint, table or service) | ✅ |
| Abstraction layers | cookie helper → store → hook → components; each layer has more than one consumer | ✅ Proportional |
| New files | 4 consent, 4 legal + 1 style module, 3 account, 3 route pages, 1 fonts, 1 shared lib | ✅ Mostly content |
| Configuration | No new env var or flag; `CONSENT_VERSION = 1` constant | ✅ |

**Overall complexity: Low–Medium**, which matches the problem. GDPR-style consent with SSR, subdomain-shared cookies and a non-React consumer (the carousel store) needs about this much.

## 2. Key Issues Found

### Medium

**M1. `accountStyles.ts` adds a third copy of the Konto section-label style**
- Evidence: `src/frontend/src/features/account/accountStyles.ts:1-2` (new, `SECTION_HEADING`/`SECTION_LABEL`). The same string also lives in `features/account/AccountProfileSection.tsx:11` (local `SECTION_LABEL`, identical value) and, in a variant, in `features/account/accountPageStyles.ts:6` (`ACCOUNT_SECTION_LABEL`).
- Problem: a new 2-line module was created to share a constant between `AccountView` and `AccountInfoSection`, but `AccountProfileSection` in the same folder still keeps its own copy, and a style module for the same page already exists. Konto now has two style files.
- Impact: small drift risk. A future restyle of the Konto headings has three places to change.
- Recommendation: put `SECTION_HEADING`/`SECTION_LABEL` in the existing `accountPageStyles.ts`, delete `accountStyles.ts`, and import them in `AccountProfileSection` too. The work log (Group 6) already flags this as a follow-up.
  - Before: `import { SECTION_LABEL } from "./accountStyles";` plus a local `const SECTION_LABEL = "mb-2.5 …"` in `AccountProfileSection`
  - After: `import { SECTION_LABEL } from "./accountPageStyles";` in all three files
- Effort: about 10 minutes. Removes 1 file and 1 duplicate.

### Low

**L1. Dead re-export in `auth/session.ts`**
- Evidence: `src/frontend/src/auth/session.ts:3`: `export { sharedCookieDomain };`
- Problem: the work log says the re-export exists because the carousel's `recentlyViewedStore.ts` imported it from `auth/session`. That store now imports it directly from `lib/documentCookie` (`features/home/recentlyViewedStore.ts:2`), and a grep finds no other importer, tests included.
- Recommendation: delete line 3 and keep the import, which `session.ts` still uses internally. Effort: 1 minute.

**L2. `FOCUS_RING` string copied 3 more times**
- Evidence: `features/consent/CookieConsentBox.tsx:9`, `features/consent/CookieSettingsSheet.tsx:8`, `components/shared/PlaceMapEmbed.tsx:7`. A copy is also exported from `features/legal/legalStyles.ts:11`.
- Context: the repo already has about 40 identical local copies, so this follows the house pattern rather than creating a new problem. Two consent files could import it from `legalStyles.ts`, but that would couple consent to legal styling.
- Recommendation: leave it for this task. If the team cares, a one-time `FOCUS_RING` export in `components/shared/uiStyles.ts` would be a separate cleanup.

**L3. `HelpView`'s `Topic` looks up its own title with a non-null assertion**
- Evidence: `features/legal/HelpView.tsx:20-21`: `TOPICS.find(([topicId]) => topicId === id)![1]`
- Problem: a small indirection. The topic list is defined once and used both for the table of contents and for the section headings, which is reasonable, but the `!` hides a lookup that the `TopicId` type already guarantees.
- Recommendation: optional. Either keep it as is (the types make it safe) or pass `title` beside `id`. Effort: 5 minutes. Cosmetic.

**L4. `broadcast()` has a fallback that opens a temporary channel**
- Evidence: `features/consent/consentStore.ts:56-64`
- Problem: when the saving page has no subscribers, a one-shot `BroadcastChannel` is opened and closed so that other tabs are still told. This is correct and has a test (Group 9 gap tests), but it is a branch most readers will have to think about. In practice, every page that can save also renders a subscriber (the box, the sheet or the map), so the fallback almost never runs.
- Recommendation: keep it. It is 6 lines, tested, and removing it would create an edge case. Listed only for completeness.

## 3. Developer Experience

- The API surface is small and discoverable: `useCookieConsent()` → `{decided, maps, functional, save}`. Non-React code uses `hasFunctionalConsent()` and `subscribeConsent()`.
- Doc comments explain the non-obvious parts, such as the shadowing host-only cookie in `saveConsent` and the expiry of the old domain copy in `expireDocumentCookie`, without narrating the obvious.
- Tests: new unit tests sit beside the pure modules. Existing tests were updated for the intended behaviour changes (the map now needs consent, Konto has new rows). The suite is green with lint at baseline.
- There is no setup friction, with one exception: `next build` now needs network access to Google Fonts. That is a CI and offline-build consideration, documented in `tech-stack.md`.

## 4. Requirements Alignment

- The implementation matches spec R1–R24 closely. I found no feature beyond the spec: no extra consent categories, no consent log endpoint and no admin UI.
- Every piece of the more elaborate behaviour traces back to the spec:
  - Cross-tab sync → R8
  - Date validation → R5 and "Date skew"
  - Expiring `recently_viewed` on withdrawal → R8
  - Map placeholder with „Pokaż mapę” / „Zawsze pokazuj mapy” → maps gate
- There is no requirement inflation in the code. If there is a pragmatic critique, it belongs to the spec's date rule (Open Question 1), not to the implementation.

## 5. Context Consistency

- Unused code: one dead re-export (L1). No unused private functions found in the new modules, and every `legalStyles.ts` export is used by at least one page.
- Duplicated patterns: the Konto section label (M1) and `FOCUS_RING` (L2).
- No half-finished patterns. `SiteFooter` was deleted cleanly and its links moved to Konto → Informacje. The only leftover reference is the CHANGELOG line (see Risks).
- Error handling is consistent: malformed cookies degrade to "undecided", and browser APIs are guarded (`typeof BroadcastChannel`, `typeof document`).

## 6. Recommended Simplifications (Top 3)

1. **Merge `accountStyles.ts` into `accountPageStyles.ts`** and reuse it in `AccountProfileSection` (M1). This removes 1 file and 1 duplicate constant. About 10 minutes.
2. **Delete the dead `export { sharedCookieDomain }` in `auth/session.ts`** (L1). Removes 1 line and an import path that misleads readers. About 1 minute.
3. **Optional: drop the future-date check from `parseConsent`** if the spec owner agrees (Open Question 1). Removes about 8 lines (`isCalendarDate`, `DAY_MS`, the comparison) and 2 tests, and parsing becomes a pure shape check. About 10 minutes, but it needs a spec change first.

## 7. Summary Statistics

| Metric | Current | After top-3 |
|---|---|---|
| New consent-core LOC | ~169 | ~161 (if #3 is done) |
| Konto style modules | 2 (+1 local copy) | 1 |
| Dead exports | 1 | 0 |
| New runtime dependencies | 0 | 0 |
| New endpoints/migrations | 0 | 0 |

## 8. Conclusion

The implementation fits the project's scale. It solves a real compliance need with plain modules, static pages and one shared cookie helper, and it removes complexity elsewhere: the duplicated cookie writer, the inline `PrivacyView` styles, the footer and the Google Fonts request. The recommendations above are tidy-ups worth about 15–30 minutes in total and can be done now or in a later cleanup. Nothing here needs rework before verification continues.
