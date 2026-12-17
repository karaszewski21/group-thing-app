# Code Review Report

**Date**: 2026-12-16
**Path**: src/frontend/src (consent, legal, account, documentCookie, map gating, auth notices, fonts, routing) + src/backend/app/organizations/slugs.py
**Scope**: all (quality, security/privacy, performance, best practices)
**Status**: ⚠️ Issues Found (0 critical, 2 warnings, 7 info)

## TL;DR
The consent implementation is sound. The cookie format is parsed strictly. The writer sets `Path=/; SameSite=Lax`, `Secure` on https, 365-day Max-Age and the shared domain. The server reads the cookie and passes it as the `useSyncExternalStore` server snapshot, so the first render matches and the box does not flash. Tabs on the same origin sync through a BroadcastChannel, and other subdomains re-read when the tab becomes visible. The settings sheet is a proper `role="switch"` set inside the shared `ModalSheet`. No Google map, iframe or font loads before consent. The only Google loads without consent are the ones the user decided on (GIS sign-in and the place-form autocomplete), and both are disclosed on `/cookies`.

There are two real issues. (1) The consent reader takes the *first* `gooo_consent` entry, and `saveConsent` never expires a leftover domain copy when subdomains are off. After the documented subdomain rollback ("unset `APP_PUBLIC_BASE_URL`"), an old shared cookie can shadow a new choice, so a withdrawal would not take effect. (2) `readConsent` runs `decodeURIComponent` inside a render-time snapshot without a guard.

## Key Decisions (observed, accepted)
- A cookie rather than localStorage, so the server can read it and Organization subdomains share it. It is correctly not HttpOnly, because the client reads it.
- `CONSENT_VERSION = 1`, and a version mismatch means "undecided", so raising the version asks again.
- A per-map „Pokaż mapę” reveal is local state only. „Zawsze pokazuj mapy” saves `{maps: true, functional: <current>}`. When the visitor has not decided yet, this records functional = off and closes the box. That is defensible: off is the default and is never pre-ticked.
- The box registers as an open sheet, so `PendingActionsHost` waits until the visitor decides. This is by design (spec).

## Open Questions
- Does Next's `RequestCookies` keep the first or the last duplicate `gooo_consent`? If it keeps the last, the server snapshot and the client snapshot (`find`, first) can disagree when duplicates exist (see W1).
- Should a maps withdrawal also hide a map the visitor revealed earlier with „Pokaż mapę”? Right now `revealed` survives until the component unmounts (I3).

## Risks
- Privacy: in the W1 scenario a withdrawal is not honoured (maps keep loading, `recently_viewed` keeps being re-written because `hasFunctionalConsent()` reads the stale copy).
- Release gate: `/cookies` describes `recently_viewed`, so it must ship with the carousel (spec R23). Placeholders `[E-MAIL]` / `[DATA OSTATNIEJ ZMIANY]` and the `auth_token` "najdłużej 1 godzinę" lifetime (depends on `JWT_EXPIRATION_MS`) must be checked before launch.

## Summary
- **Critical**: 0 issues
- **Warnings**: 2 issues
- **Info**: 7 issues

## Critical Issues
None.

## Warnings

### W1. A stale domain-wide `gooo_consent` can shadow a new choice after subdomains are switched off
- **Location**: `src/frontend/src/features/consent/consentStore.ts:26-31` (`readConsent`), `:66-74` (`saveConsent`)
- **Description**: `readConsent` uses `document.cookie.split("; ").find(...)` and takes the first entry. `saveConsent` expires a host-only copy only when subdomains are *on*. With subdomains off (`sharedCookieDomain()` is `null`), it writes a host-only cookie and leaves any earlier `Domain=<apex>` copy alone. Browsers list cookies with the same path oldest first, so the old domain copy wins: a visitor who accepted everything before the rollback and now clicks „Odrzuć” still reads as "11". `expireDocumentCookie` already handles this case for `auth_token` and `recently_viewed` (it falls back to the parsed apex), but the consent writer does not use it. The server read in `app/layout.tsx:19` may pick the other duplicate, which makes the two sides disagree.
- **Why it matters**: The Organization-subdomain runbook names "unset the variable" as the rollback, so this is a reachable state. When it happens, a withdrawal of consent is silently ignored.
- **Recommendation**: Before writing, always clear every other copy. One way is `expireDocumentCookie(CONSENT_COOKIE)` (host-only + shared/apex domain) at the start of `saveConsent`, then write the new value. Add a test with both a host-only and a domain copy present.
- **Fixable**: true

### W2. `decodeURIComponent` can throw inside a render-time snapshot
- **Location**: `src/frontend/src/features/consent/consentStore.ts:30`
- **Description**: `readConsent` is the `getSnapshot` of `useSyncExternalStore` and is called during render by every consent consumer (PublicLayout box, PlaceMapEmbed, LocationAddForm, Konto). A malformed value such as `gooo_consent=%E0` throws `URIError`, which breaks rendering of every public page until the cookie is removed. Only a script on the domain, or a sibling host under the shared cookie domain, could plant such a value, but the parser is otherwise written to be fully defensive.
- **Recommendation**: Wrap the decode in try/catch and return `"undecided"`. A valid value never needs decoding (`[0-9.-]` only), so `parseConsent(raw)` without decoding is also fine.
- **Fixable**: true

## Informational

- **I1. Consent and carousel read duplicates differently** – `recentlyViewedStore.ts:23-29` collects every entry and settles duplicates; `consentStore.ts` takes the first. Consider one shared helper in `lib/documentCookie.ts` (`readDocumentCookies(name)`) when fixing W1, so both readers apply the same rule.
- **I2. Cross-subdomain sync is visibility-based** – `consentStore.ts:14-16`. BroadcastChannel is same-origin only, so a tab on `<org>.gooo.pl` picks up a choice made on the apex only when it becomes visible again. That is fine for tabs, but the CHANGELOG line "zmiana działa od razu we wszystkich otwartych kartach" overstates it slightly (`CHANGELOG.md`, new consent bullet).
- **I3. A revealed map outlives a later withdrawal** – `components/shared/PlaceMapEmbed.tsx:14,23`. `revealed` is not reset when `maps` turns false. This is reasonable (one explicit click), but worth confirming against the spec wording.
- **I4. Box placement vs. last content rows** – `features/consent/CookieConsentBox.tsx:35-37`. The fixed box (`bottom-24`) can cover the bottom of short pages, for example the guest Konto „Informacje” rows. The box carries its own „Ustawienia”, so nothing is unreachable. Check the screenshots in E2E.
- **I5. Keyboard order** – the non-modal box is rendered after `BottomNav` in DOM order, so keyboard users reach it last. This is acceptable for a non-modal region. Optionally add a skip target or render it earlier in the DOM.
- **I6. Launch placeholders** – `features/legal/CookiePolicyView.tsx:241` (`[E-MAIL]`, `[DATA OSTATNIEJ ZMIANY]`) and the `auth_token` lifetime text at `:96-99`, which is tied to `JWT_EXPIRATION_MS`. These are already in the runbook as a release gate. The old CHANGELOG bullet (line 38) still mentions the footer „Prywatność” link; it is a historical entry and the new bullet records the removal, so a change there is optional.
- **I7. Google sign-in and autocomplete load without consent** – `lib/googleIdentity.ts`, `components/shared/LocationAddForm.tsx:193`. This was the user's decision and `/cookies` section 6 discloses it accurately. It is noted only so a lawyer can review it.

## Verified correct (no action)
- `lib/documentCookie.ts`: value URI-encoded; `Path=/`, `SameSite=Lax`, `Secure` only on https, optional `Domain`, Max-Age 0 expiry of host-only + domain/apex copies. `session.ts` refactor is behaviour-preserving (same attributes, same logout expiry logic).
- `consentCookie.ts`: exactly 4 parts, version check, `0|1` flags, real calendar date ≤ tomorrow UTC; pure, so the server and the client share one parser.
- SSR/hydration: `layout.tsx` parses the request cookie → `ConsentContext` → `getServerSnapshot`; no browser globals during render (`readConsent` guards `document`); listeners added only in subscribe; BroadcastChannel closed when the last listener leaves.
- Withdrawal of functional consent expires `recently_viewed` (both copies) and notifies the carousel store via `subscribeConsent`.
- A11y: box `role="region"` + `aria-labelledby`; buttons `type="button"`, `aria-haspopup="dialog"` on openers; switches `role="switch"` + `aria-checked`, locked one `aria-disabled` with a sr-only „Zawsze włączone” in its name; sheet via shared `ModalSheet` (focus trap, Esc, focus return with `main` fallback when the box unmounts after saving); map placeholder `role="group"` and focus moved to the iframe after reveal; external link `rel="noopener noreferrer"` + „(nowa karta)”.
- Privacy: no Google Fonts request (fonts via `next/font`, CSS variables wired in `globals.css` and `theme/system.ts`); map iframe and form map gated; analytics stores no cookie or storage key (in-memory visit id), matching „nie używamy … do statystyk”.
- Reserved slugs added on all three lists (backend `RESERVED_SLUGS`, frontend `RESERVED_SLUGS`, `SUBDOMAIN_RESERVED_LABELS`); `PROTECTED_PREFIXES` `"/account/"` keeps sub-pages protected while `/account` opens via the `PanelGate` guest branch.
- The legal pages are static server pages with `metadata`, and no `dangerouslySetInnerHTML` was added.

## Metrics
- Max function length: ~110 lines (`CookiePolicyView`, `TermsOfServiceView`: static JSX content, acceptable)
- Max nesting depth: 3 levels in logic
- Potential vulnerabilities: 0 critical; 1 privacy-correctness edge case (W1); 1 robustness issue (W2)
- N+1 query risks: 0 (no backend queries added)

## Prioritized Recommendations
1. W1: in `saveConsent`, expire all existing `gooo_consent` copies (host-only + shared/apex) before writing, and test the duplicate case.
2. W2: guard the `decodeURIComponent` in `readConsent`.
3. I1: optionally share a duplicate-aware cookie reader in `lib/documentCookie.ts` between consent and carousel.
4. Before launch: fill the placeholders, confirm the `auth_token` lifetime text, ship together with the carousel.
