# Implementation Plan: Pomoc, Regulamin, Polityka cookies i okno zgody

## TL;DR
9 task groups, 62 steps, about 32-53 tests (43 planned in groups 1-7, up to 10 more in group 9).
The consent core (cookie format, store, hook, `lib/documentCookie.ts`, server read) comes first. The fonts, consent UI and map gate build on it in parallel. Next come the legal pages and reserved slugs (they need the settings sheet). Then Konto and the sign-up notices, then the docs and runbook, and last the test review.
Copy is binding: R9-R14/R18/R20 in `spec.md`, the full page texts in `content-regulamin.md`, `content-pomoc.md` and `content-cookies.md`. All 9 design IDs are covered (`visual-coverage.md`).

## Key Decisions
- **`PublicLayout.tsx` changes in one group.** The box is mounted (R9) and `SiteFooter` removed (R17) in the same group (Group 3), so two groups never edit `PublicLayout.tsx` at once.
- **`PrivacyView` (R20) belongs to the legal-pages group.** That group also moves its style constants to `legalStyles.ts`, so all `PrivacyView` edits happen together.
- **`CookieSettingsCard` belongs to Group 3 (consent UI), not the pages group.** It reuses the sheet, and Group 6 also opens the sheet. Group 4 only places the card in `/cookies` section 1.
- **The routing constants and reserved slugs belong to Group 4.** The `HELP_PATH`/`TERMS_OF_SERVICE_PATH`/`COOKIES_PATH` constants and the reserved slugs (frontend + backend) go with the pages. Groups 6 and 7 link through those constants, so they depend on Group 4. The `PROTECTED_PREFIXES` change (also in `routing/paths.ts`) is done in Group 6, after Group 4.
- **The fonts get source-text guard tests.** The spec forbids importing `app/layout.tsx`/`app/fonts.ts` in tests, so Group 2 tests read the source of `globals.css`, `theme/system.ts` and `app/layout.tsx` as text (no Google Fonts URL, `var(--font-…)` stacks) and rely on `npm run typecheck`.
- **Docs are a regular group (Group 8), not a finalization step.** Its checks are grep-based checks of the docs, not code tests. No commit, push or PR steps (user rule).
- **The test budget is above the default 16-34.** This feature spans 7 implementation groups and many guard-test files (routeManifest, ssrSafety, PublicLayout, slugs on both stacks). Each group stays within 2-8 tests.
- **R24 coordination note**: the specification phase already added it to the carousel spec. Group 8 only checks that it is there and does not change it.

## Open Questions / Risks
- **Shared files force serial order.** `app/layout.tsx` (Groups 1, 2), `routing/paths.ts` and `test/routeManifest.test.ts` (Groups 4, 6), `test/ssrSafety.test.tsx` (Groups 3, 4) and `test/PublicLayout.test.tsx` (Groups 3, 7). Each group declares these files, so the executor runs those groups one after another.
- **Other tests may now see the box.** Any test that renders `PublicLayout` without a consent cookie now also renders the box. Group 3 fixes the known cases (`PublicLayout.test.tsx:221`, `EventPage.test.tsx`, `ssrSafety.test.tsx`). Any other collision is caught by Group 9 or by the full-suite run in the verification phase.
- **`next build` needs outbound HTTPS to Google Fonts** (R21). If the build environment has no network, the font change cannot be checked with a build. Typecheck still runs.
- **Release gate**: this task ships to production only together with the carousel task. That is a runbook step (Group 8), not code.
- The legal texts are drafts with `[PLACEHOLDERS]`. Keep them verbatim. A lawyer reviews them before launch.

## Overview
Total Steps: 62
Task Groups: 9 (7 implementation, 1 documentation, 1 test review)
Expected Tests: ~32-43 in Groups 1-7 + up to 10 in Group 9 (~32-53 total)

All paths are from the repo root. Frontend commands run in `src/frontend` (`npx vitest run <files>`, `npm run typecheck`, `npx eslint <files>`). Backend commands run in `src/backend` (`uv run --no-sync python -m pytest <file>`). Never print secret values. Use env var names only (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `APP_PUBLIC_BASE_URL`, `JWT_EXPIRATION_MS`).

## Implementation Steps

### Task Group 1: Consent core (cookie, store, hook, server read)
**Dependencies:** None
**Files to Modify:** src/frontend/src/lib/documentCookie.ts, src/frontend/src/auth/session.ts, src/frontend/src/features/consent/consentCookie.ts, src/frontend/src/features/consent/consentStore.ts, src/frontend/src/features/consent/useCookieConsent.ts, src/frontend/src/app/layout.tsx, src/frontend/src/app/providers.tsx, src/frontend/src/test/documentCookie.test.ts, src/frontend/src/test/consentCookie.test.ts, src/frontend/src/test/consentStore.test.ts, src/frontend/src/test/session.test.ts
**Estimated Steps:** 8

- [x] 1.0 Complete the consent core
  - [x] 1.1 Write 6-8 focused tests in `test/consentCookie.test.ts`, `test/consentStore.test.ts` and `test/documentCookie.test.ts`
    - parse: all four codes `00/10/01/11` valid; malformed, three-part, old version → `"undecided"`; a date of tomorrow (UTC) valid, the day after not; an old date stays valid (no age check)
    - format writes a UTC `YYYY-MM-DD` (`toISOString().slice(0, 10)`)
    - `saveConsent` writes `Path=/`, `Max-Age` 365 days, `SameSite=Lax` and `Domain` when subdomains are on (expires the host-only copy first)
    - a save with `functional: false` expires `recently_viewed` (host-only + domain copies); `true` leaves it
    - `hasFunctionalConsent()` is false while undecided, true for `01`/`11`; `subscribeConsent` listeners are notified and the unsubscribe works; nothing is written on import
  - [x] 1.2 Create `lib/documentCookie.ts`: move `sharedCookieDomain()`, the cookie writer and the host-only/domain expiry from `auth/session.ts:80-111` as `sharedCookieDomain()`, `writeDocumentCookie(name, value, maxAgeSeconds, domain)`, `expireDocumentCookie(name)` (expires the host-only copy and the domain copy: the shared domain, or the parsed apex as `clearSession` does today). `document` is touched only inside functions
  - [x] 1.3 Refactor `auth/session.ts` to use the helpers. `setSession`/`clearSession`/`reconcileSession` behave exactly as before. Keep `test/session.test.ts` green; change it only if an import path moved
  - [x] 1.4 Create the pure, server-safe `features/consent/consentCookie.ts`: `CONSENT_COOKIE = "gooo_consent"`, `CONSENT_VERSION = 1`, `RECENTLY_VIEWED_COOKIE = "recently_viewed"`, `type ConsentState = "undecided" | "00" | "10" | "01" | "11"`, `parseConsent(value, now)` (exactly 4 parts, version match, a calendar date ≤ tomorrow UTC) and `formatConsent({ maps, functional }, now)`. No browser globals
  - [x] 1.5 Create `features/consent/consentStore.ts`: `readConsent()` (from `document.cookie`, `"undecided"` on the server), `subscribeConsent(listener)` → unsubscribe, `saveConsent({ maps, functional })` (write via `writeDocumentCookie` with `sharedCookieDomain()`; if `functional` is false, `expireDocumentCookie(RECENTLY_VIEWED_COOKIE)` **before** notifying; notify module listeners; `BroadcastChannel("gooo_consent")` post, guarded when undefined; incoming messages and `visibilitychange` re-read and notify) and `hasFunctionalConsent()`. No side effects at import
  - [x] 1.6 Create `features/consent/useCookieConsent.ts` (a `.ts` module, components-only rule): `ConsentContext = createContext<ConsentState>("undecided")`, and `useCookieConsent()` = `useSyncExternalStore(subscribeConsent, readConsent, () => initial)` returning `{ decided, maps, functional, save }`
  - [x] 1.7 Server read: in `app/layout.tsx`, read `(await cookies()).get("gooo_consent")` next to the `auth_token` read, `parseConsent` it with the server "now", and pass `initialConsent` to `Providers`. In `app/providers.tsx`, wrap the children with `ConsentContext.Provider value={initialConsent}` (the `PublicHostContext` pattern)
  - [x] 1.8 Run only the 1.1 tests plus `test/session.test.ts`, then `npm run typecheck`

**Acceptance Criteria:**
- The 6-8 new tests and the existing session tests pass. Typecheck adds no new errors
- `auth/session.ts` no longer defines its own cookie-domain logic. It imports it from `lib/documentCookie.ts`
- `consentCookie.ts` imports nothing from the browser. `consentStore.ts`/`documentCookie.ts` touch `document`/`window`/`BroadcastChannel` only inside functions
- A render without `Providers` sees `"undecided"` (context default)

### Task Group 2: Self-hosted fonts (next/font)
**Dependencies:** None (shares `app/layout.tsx` with Group 1; the executor runs them one after the other)
**Files to Modify:** src/frontend/src/app/fonts.ts, src/frontend/src/app/layout.tsx, src/frontend/src/app/globals.css, src/frontend/src/theme/system.ts, src/frontend/src/test/fontsSource.test.ts
**Estimated Steps:** 5

- [x] 2.0 Complete self-hosted fonts
  - [x] 2.1 Write 2 source-text guard tests in `test/fontsSource.test.ts` (read the files with `fs`, never import `app/layout.tsx` or `app/fonts.ts`)
    - `app/layout.tsx` contains no `fonts.googleapis.com` / `fonts.gstatic.com`
    - `globals.css` `--font-serif`/`--font-sans` and `theme/system.ts` use `var(--font-bricolage)` / `var(--font-figtree)`
  - [x] 2.2 Create `app/fonts.ts`: `Figtree` (`subsets: ["latin", "latin-ext"]`, `display: "swap"`, `variable: "--font-figtree"`) and `Bricolage_Grotesque` (same subsets, `axes: ["opsz"]`, `variable: "--font-bricolage"`) from `next/font/google`
  - [x] 2.3 In `app/layout.tsx`, remove the `<head>` with the three Google Fonts tags and add both `.variable` classes to `<html>` (keep `lang="pl"` and `suppressHydrationWarning`)
  - [x] 2.4 Change `globals.css:63-64` to `--font-serif: var(--font-bricolage), "Segoe UI", system-ui, sans-serif` and `--font-sans: var(--font-figtree), …`, and update `theme/system.ts` lines 12, 16, 31 and 32 to the same `var(...)` stacks
  - [x] 2.5 Run only `test/fontsSource.test.ts`, then `npm run typecheck`. If the environment has network access, run an optional `npm run build` to check the font download

**Acceptance Criteria:**
- The 2 guard tests pass. Typecheck adds no new errors
- No Google Fonts URL is left in the app source. The fonts are exposed as CSS variables on `<html>`

### Task Group 3: Consent UI (box, settings sheet, settings card, footer removal)
**Dependencies:** 1
**Files to Modify:** src/frontend/src/features/consent/CookieConsentBox.tsx, src/frontend/src/features/consent/CookieSettingsSheet.tsx, src/frontend/src/features/consent/CookieSettingsCard.tsx, src/frontend/src/components/layout/PublicLayout.tsx, src/frontend/src/components/layout/SiteFooter.tsx (delete), src/frontend/src/test/CookieConsentBox.test.tsx, src/frontend/src/test/CookieSettingsSheet.test.tsx, src/frontend/src/test/PublicLayout.test.tsx, src/frontend/src/test/EventPage.test.tsx, src/frontend/src/test/ssrSafety.test.tsx
**Visual References:**
- mockup: analysis/design-context/mockups/okno-zgody-na-cookies-pierwsza-wizyta.html
  element: screen:consent-box
  locator: `#mockup-content` (line 236 onwards), the `.consent` card above the bottom nav; annotations at line 281
  acceptance: card with radius 22px, `border-line-strong` and a shadow, fixed z-30 about 10px above BottomNav (bottom edge where BottomNav is hidden); `h2` "🍪 Dbamy o Twoją prywatność" (emoji `aria-hidden`); R9 text naming **mapy Google** and **ostatnio oglądane rzeczy** with the "Polityce cookies" link → `/cookies`; **Akceptuję** + **Odrzuć** side by side with equal `flex-1`; full-width soft **Ustawienia** on `bg-cream` underneath; centred with `md:mx-auto md:max-w-140` and no transform; controls `min-h-11`
- mockup: analysis/design-context/mockups/ustawienia-plik-w-cookie-modalsheet.html
  element: screen:consent-settings
  locator: `#mockup-content` (line 236 onwards), the `.sheet` and its `.toggle`/`.toggle.locked` rows; annotations at line 282
  acceptance: ModalSheet titled "Ustawienia plików cookie" with no subtitle prop; the first body element is a wrapping `<p class="text-sm text-ink-soft">` with the R10 intro sentence; three rows in order Niezbędne (locked switch, 50% opacity primary, `aria-disabled`, sr-only "Zawsze włączone"), Mapy i treści zewnętrzne (Google), Funkcjonalne (approved deviation: third row, same pattern); buttons **Zapisz wybór** + **Akceptuj wszystkie**; "Polityka cookies" link at the bottom
- mockup: analysis/design-context/mockups/polityka-cookies-cookies.html
  element: screen:cookie-policy
  locator: section "1. Twoje ustawienia" `.card` with the `.primary` button (annotation at line 283)
  acceptance: `CookieSettingsCard` shows two status lines (maps, functional) following the consent and a primary button that opens the same settings sheet (`aria-haspopup="dialog"`)
**Estimated Steps:** 8

- [x] 3.0 Complete the consent UI
  - [x] 3.1 Write 6-8 focused tests in `test/CookieConsentBox.test.tsx` and `test/CookieSettingsSheet.test.tsx`
    - the box shows when undecided (also with no provider) and is hidden when decided; its text no longer contains "tylko niezbędnych"
    - Akceptuję saves `11`, Odrzuć saves `00`, and both hide the box
    - Ustawienia has `aria-haspopup="dialog"` and opens the sheet, which is **not** a descendant of the `region`; the box raises the open-sheet count (`useRegisterOpenSheet`)
    - the sheet's intro sentence is in a paragraph, not the subtitle; three rows; the locked switch is `aria-disabled`; Zapisz wybór respects both switches; Akceptuj wszystkie turns both on; Esc closes without a decision
  - [x] 3.2 Build `CookieSettingsSheet({ onClose })` on `components/shared/ModalSheet`: the R10 copy, three rows with `<button type="button" role="switch" aria-checked>` (initial values from `useCookieConsent`, off while undecided), the locked Niezbędne switch, Zapisz wybór / Akceptuj wszystkie (save + close), ✕/Esc/scrim close without saving, and a "Polityka cookies" `Link` → `COOKIES_PATH`, or the literal `/cookies` until Group 4 adds the constant (Group 4 swaps it)
  - [x] 3.3 Build `CookieConsentBox`: `role="region"` `aria-labelledby` its `h2`, rendered only while undecided (on the server too), R9 copy and layout, `useRegisterOpenSheet(true)` while mounted, local `sheetOpen` state, and the sheet rendered as a **sibling outside** the region (a fragment)
  - [x] 3.4 Build `CookieSettingsCard` (client): status lines for maps and functional, plus a button (`BTN_PRIMARY`, `aria-haspopup="dialog"`) that opens `CookieSettingsSheet`. It is used later by `/cookies` (Group 4)
  - [x] 3.5 In `PublicLayout.tsx`, mount `<CookieConsentBox />` after `BottomNav`, remove the `SiteFooter` import and use (line 84), and delete `components/layout/SiteFooter.tsx` (R17)
  - [x] 3.6 Update the collisions in existing tests: `PublicLayout.test.tsx` (the pending-actions test at line 221 seeds a consent cookie; the footer `contentinfo` assertion (line 240) becomes "no `contentinfo`"), the `EventPage.test.tsx` assertions that collide with the box, and in `ssrSafety.test.tsx` a case where the box renders on the server for an undecided visitor
  - [x] 3.7 Check the layers: box z-30 between BottomNav/header (z-20) and the ModalSheet overlay (z-[60]); the box has no CSS transform
  - [x] 3.8 Run only the 3.1 tests plus `PublicLayout.test.tsx`, `EventPage.test.tsx` and `ssrSafety.test.tsx`, and `npx eslint` on the changed files

**Acceptance Criteria:**
- The 6-8 new tests and the updated existing tests pass
- The box is absent once a consent cookie exists. It appears in server HTML when undecided
- `SiteFooter.tsx` no longer exists, and nothing imports it
- Every `acceptance` item under Visual References is matched (approved deviations: third row, intro paragraph, amended box text, margin centring)

### Task Group 4: Legal pages, routing constants and reserved slugs (incl. PrivacyView)
**Dependencies:** 3
**Files to Modify:** src/frontend/src/features/legal/legalStyles.ts, src/frontend/src/features/legal/HelpView.tsx, src/frontend/src/features/legal/TermsOfServiceView.tsx, src/frontend/src/features/legal/CookiePolicyView.tsx, src/frontend/src/app/(public)/pomoc/page.tsx, src/frontend/src/app/(public)/regulamin/page.tsx, src/frontend/src/app/(public)/cookies/page.tsx, src/frontend/src/features/privacy/PrivacyView.tsx, src/frontend/src/features/consent/CookieSettingsSheet.tsx, src/frontend/src/routing/paths.ts, src/frontend/src/routing/reservedSlugs.ts, src/frontend/src/routing/subdomains.ts, src/backend/app/organizations/slugs.py, src/frontend/src/test/HelpView.test.tsx, src/frontend/src/test/TermsOfServiceView.test.tsx, src/frontend/src/test/CookiePolicyView.test.tsx, src/frontend/src/test/PrivacyView.test.tsx, src/frontend/src/test/reservedSlugs.test.ts, src/frontend/src/test/subdomains.test.ts, src/frontend/src/test/routeManifest.test.ts, src/frontend/src/test/ssrSafety.test.tsx, src/backend/tests/test_organizations.py
**Visual References:**
- mockup: analysis/design-context/mockups/pomoc-pomoc.html
  element: screen:help
  locator: `#mockup-content` (line 236 onwards), the `.toc` chips and the `details` cards; annotations at line 281
  acceptance: `h1` "Pomoc" (serif 28px) and a lead with `[E-MAIL]`; chip TOC `<nav aria-label="Tematy">` linking the 9 topic anchors; one CARD per topic (`section[id]` with `scroll-mt-20`, `aria-labelledby`); native `<details>`/`<summary>` questions with the ▾/▴ marker, the first one open; 34 questions with the exact copy and anchors from `content-pomoc.md` ("Zamienię" mode label); no client JS
- mockup: analysis/design-context/mockups/regulamin-regulamin.html
  element: screen:terms
  locator: `#mockup-content` (line 236 onwards), `nav.card` (numbered TOC) and the `section.card` blocks; annotations at line 279
  acceptance: lead with the effective date placeholder; numbered TOC card linking `#regulamin-1…14`; 14 numbered CARD sections with `scroll-mt-20`, copy verbatim from `content-regulamin.md` (no "pożyczania"; placeholders kept)
- mockup: analysis/design-context/mockups/polityka-cookies-cookies.html
  element: screen:cookie-policy
  locator: `#mockup-content` (line 236 onwards), section 1 `.card` and the `table` blocks; annotations at line 283
  acceptance: 9 sections from `content-cookies.md` including "4. Funkcjonalne pliki cookie" with `recently_viewed`; section 1 "Twoje ustawienia" holds `CookieSettingsCard`; tables with `<code>` names inside a horizontal overflow wrapper; Google services section
**Estimated Steps:** 9

- [x] 4.0 Complete the legal pages and reserved slugs
  - [x] 4.1 Write 6-8 focused tests
    - `HelpView.test.tsx`: `h1`, 9 topic `h2`, chip TOC anchors resolve to ids that carry `scroll-mt-20`, the first `<details>` is open, placeholders present
    - `TermsOfServiceView.test.tsx`: `h1`, 14 numbered sections + TOC anchors `#regulamin-1…14` resolving to `scroll-mt-20` ids
    - `CookiePolicyView.test.tsx`: 9 section `h2`, `recently_viewed` and `gooo_consent` listed, the settings button present
    - `PrivacyView.test.tsx`: still 8 `h2`, now links `/cookies` twice, the R20 sentences present
    - `ssrSafety.test.tsx`: `/pomoc`, `/regulamin`, `/cookies` render on the server without fetch
    - `reservedSlugs.test.ts` / `subdomains.test.ts`: `pomoc`, `regulamin`, `cookies` reserved and `hasSubdomain` false; backend `tests/test_organizations.py` (near lines 124-127): the three slugs refused
  - [x] 4.2 Create `features/legal/legalStyles.ts` with `CARD`/`HEADING`/`TEXT`/`LIST` moved from `PrivacyView`, and make `PrivacyView` import them
  - [x] 4.3 Add `HELP_PATH = "/pomoc"`, `TERMS_OF_SERVICE_PATH = "/regulamin"` and `COOKIES_PATH = "/cookies"` to `routing/paths.ts` (not in `PROTECTED_PREFIXES`). Swap the literal link in `CookieSettingsSheet` to `COOKIES_PATH`
  - [x] 4.4 Build `HelpView.tsx` from `content-pomoc.md` (verbatim copy, 9 topics, 34 questions, anchors, `<details>`), as a server component with internal links via the routing-facade `Link`
  - [x] 4.5 Build `TermsOfServiceView.tsx` from `content-regulamin.md` (14 sections, TOC) and `CookiePolicyView.tsx` from `content-cookies.md` (9 sections, tables in an overflow wrapper, `CookieSettingsCard` in section 1). Keep placeholders verbatim
  - [x] 4.6 Add the three thin server routes `app/(public)/{pomoc,regulamin,cookies}/page.tsx` with the R1-R3 `metadata` (titles and descriptions)
  - [x] 4.7 R20: in `PrivacyView`, add the new last `<li>` in section 3 and reword the Google item in section 6, both linking to `COOKIES_PATH`
  - [x] 4.8 Reserved slugs: add `pomoc`, `regulamin` and `cookies` to `routing/reservedSlugs.ts`, to `SUBDOMAIN_RESERVED_LABELS` in `routing/subdomains.ts` and to `RESERVED_SLUGS` in `src/backend/app/organizations/slugs.py` (comment "Pomoc, Regulamin i Polityka cookies"). Add `/pomoc`, `/regulamin` and `/cookies` to the `routeManifest.test.ts` `INVENTORY` (around line 98) and to the path-constant list (around line 191)
  - [x] 4.9 Run only the tests from 4.1 plus `routeManifest.test.ts`, then `uv run --no-sync python -m pytest tests/test_organizations.py` in `src/backend`

**Acceptance Criteria:**
- The 6-8 tests and the touched guard tests pass on both stacks
- All three pages render on the server for guests, with the exact binding copy and every `[PLACEHOLDER]`
- Every anchor `section[id]` has `scroll-mt-20`
- Every `acceptance` item under Visual References is matched (approved deviations: "Zamienię", no "pożyczania", 9 cookie sections, two status lines)

### Task Group 5: Map consent gate (PlaceMapEmbed + place form)
**Dependencies:** 1
**Files to Modify:** src/frontend/src/components/shared/PlaceMapEmbed.tsx, src/frontend/src/components/shared/LocationAddForm.tsx, src/frontend/src/test/PlaceMapEmbed.test.tsx, src/frontend/src/test/LocationAddForm.test.tsx
**Visual References:**
- mockup: analysis/design-context/mockups/zast-pcze-pole-mapy-brak-zgody.html
  element: component:map-placeholder
  locator: `#mockup-content` (line 236 onwards), the `.mapph` box below the "Otwórz w Mapach" link; annotations at line 283
  acceptance: the box sits in the iframe slot (`mt-2.5`, `min-h-44`, `rounded-xl`, dashed `border-line-strong`, striped cream background) and its centred content fits 176px at 360px width; content in order: 🗺️ (`aria-hidden`), "Mapa Google jest ukryta", "Po wczytaniu Google może zapisać pliki cookie na Twoim urządzeniu.", primary **Pokaż mapę**, link-styled **Zawsze pokazuj mapy**; `role="group"` with `aria-label` "Mapa: {miejscowość}"; "Otwórz w Mapach" unchanged
**Estimated Steps:** 5

- [x] 5.0 Complete the map consent gate
  - [x] 5.1 Write 4-6 focused tests
    - `PlaceMapEmbed.test.tsx`: placeholder without consent; "Pokaż mapę" loads only this map and focuses the iframe; "Zawsze pokazuj mapy" loads every map on the page and keeps the functional choice; with consent the iframe renders at once; no Maps key → nothing
    - `LocationAddForm.test.tsx`: an existing pin without consent shows "Wskaż na mapie" and no map; picking an autocomplete suggestion without consent sets the place but opens no map (with consent it does)
  - [x] 5.2 Make `PlaceMapEmbed.tsx` a `"use client"` component using `useCookieConsent`: no key → null; maps consent or local `revealed` → today's iframe unchanged; otherwise the placeholder (R11). "Zawsze pokazuj mapy" calls `save({ maps: true, functional })`
  - [x] 5.3 In `LocationAddForm.tsx:317`, set `showMap = mapAllowed && (mapRequested || (pin !== null && maps))`. The autocomplete pick (line 232) and "Wskaż na mapie" stay ungated
  - [x] 5.4 Check that `PlaceCard` `PlaceDetails` callers (item, term and event pages) need no change
  - [x] 5.5 Run only `PlaceMapEmbed.test.tsx` and `LocationAddForm.test.tsx`

**Acceptance Criteria:**
- The 4-6 tests pass
- No `google.com/maps/embed` iframe renders without maps consent or a click
- Withdrawing maps consent switches the embeds on the page back to the placeholder
- Every `acceptance` item under Visual References is matched

### Task Group 6: Konto for guests and the Informacje section
**Dependencies:** 3, 4
**Files to Modify:** src/frontend/src/features/account/accountStyles.ts, src/frontend/src/features/account/AccountInfoSection.tsx, src/frontend/src/features/account/GuestAccountView.tsx, src/frontend/src/features/account/AccountView.tsx, src/frontend/src/components/shared/appComponents.tsx, src/frontend/src/features/panel/PanelGate.tsx, src/frontend/src/routing/paths.ts, src/frontend/src/components/layout/BottomNav.tsx, src/frontend/src/test/GuestAccountView.test.tsx, src/frontend/src/test/AccountView.test.tsx, src/frontend/src/test/proxy.test.ts, src/frontend/src/test/routeManifest.test.ts
**Visual References:**
- mockup: analysis/design-context/mockups/konto-go-niezalogowany.html
  element: screen:account-guest
  locator: `#mockup-content` lines 236-238: `h1.h1` "Konto" and the mint `.card` with two buttons; annotations at line 283
  acceptance: `h1` "Konto"; a `bg-primary-soft` card with `h2` "Witaj w gooo!" and the R13 sentence; two equal (`flex-1`) links, **Zaloguj się** (primary) → `authPath("login")` and **Załóż konto** → `authPath("register")` (approved deviation: real `authPath`, not `?tab=`); then the Informacje section; no API calls
- mockup: analysis/design-context/mockups/konto-go-niezalogowany.html
  element: component:info-section
  locator: line 238 onwards, `section > h2.label` "Informacje" + `ul.list`
  acceptance: uppercase `SECTION_LABEL` `h2` "Informacje" in a `<section aria-labelledby>`; a `ListCard` with five rows in order Pomoc → `/pomoc`, Regulamin → `/regulamin`, Polityka prywatności → `/privacy`, Polityka cookies → `/cookies`, Ustawienia plików cookie (button, `aria-haspopup="dialog"`, opens the sheet); `aria-hidden` icons ❓📄🔒🍪⚙️; the last row's meta follows the consent ("Nie wybrano" / "Tylko niezbędne" / "Tylko mapy" / "Tylko ostatnio oglądane" / "Wszystkie włączone"); the chevron kept
- mockup: analysis/design-context/mockups/konto-zalogowany.html
  element: screen:account-logged-in
  locator: line 240: after the "⎋ Wyloguj się" button, `section > h2.label` "Informacje" (annotation at line 285, `.list:last-of-type`)
  acceptance: the existing menu is unchanged; `AccountInfoSection` is the last block, under "Wyloguj się"
**Estimated Steps:** 8

- [x] 6.0 Complete Konto for guests and the Informacje section
  - [x] 6.1 Write 5-7 focused tests
    - `GuestAccountView.test.tsx`: renders with mocked API modules that are never called; login/register hrefs; the Informacje rows have accessible names without emoji ("Pomoc", "Regulamin", "Polityka prywatności", "Polityka cookies", "Ustawienia plików cookie") and the right hrefs; the settings row has `aria-haspopup="dialog"` and its meta follows the consent (at least "Nie wybrano" and "Wszystkie włączone")
    - `AccountView.test.tsx`: Informacje comes after the logout button; the existing row order is unchanged
    - `proxy.test.ts`: a guest's `/account` is `next`, `/account/x` still redirects to login
    - `routeManifest.test.ts`: "opens only /add of the panel to guests" now expects `["/account", "/add"]` and `viewPath("account")` in `PanelGate`
  - [x] 6.2 Move `SECTION_HEADING`/`SECTION_LABEL` from `AccountView.tsx:29-30` to the new `features/account/accountStyles.ts`, and import them in `AccountView`
  - [x] 6.3 Extend `ListRowItem` in `components/shared/appComponents.tsx` with optional `icon` (rendered before the label in `<span aria-hidden="true">`, the separator outside the hidden span) and `hasPopup?: "dialog"` (rendered as `aria-haspopup` on the button variant)
  - [x] 6.4 Build `AccountInfoSection.tsx`: the section with five rows via the routing constants (`HELP_PATH`, `TERMS_OF_SERVICE_PATH`, privacy path, `COOKIES_PATH`), the settings row opening `CookieSettingsSheet`, and its meta from `useCookieConsent`
  - [x] 6.5 Build `GuestAccountView.tsx` (R13 copy, `authPath` links, `AccountInfoSection`, no hooks that fetch). Add `AccountInfoSection` as the last block of `AccountView`, under "Wyloguj się" (R15)
  - [x] 6.6 `routing/paths.ts`: in `PROTECTED_PREFIXES`, change `"/account"` → `"/account/"`. `PanelGate`: add the branch `!token && pathname === viewPath("account")` → `PhoneFrame` + `GuestAccountView` (same frame as `/add`), before `AuthGuard`, and update its doc comment
  - [x] 6.7 Update the `BottomNav` doc comment (R16): the Konto tab opens for guests too
  - [x] 6.8 Run only the 6.1 test files

**Acceptance Criteria:**
- The 5-7 tests pass
- A guest reaches `/account` from BottomNav and sees the welcome card and Informacje. Sub-paths of `/account/` stay protected
- A logged-in user sees the same Informacje section under "Wyloguj się"
- Every `acceptance` item under Visual References is matched

### Task Group 7: Sign-up notices (Regulamin links)
**Dependencies:** 4
**Files to Modify:** src/frontend/src/features/auth/RegisterForm.tsx, src/frontend/src/features/auth/SocialAuthButtons.tsx, src/frontend/src/features/auth/AuthTabs.tsx, src/frontend/src/test/SocialAuthButtons.test.tsx, src/frontend/src/test/PublicLayout.test.tsx
**Visual References:** none. No mockup covers these text-only notices; the binding copy is R18 in `spec.md`
**Estimated Steps:** 5

- [x] 7.0 Complete the sign-up notices
  - [x] 7.1 Write 3-4 focused tests
    - `SocialAuthButtons.test.tsx`: when the Google button is shown, the notice "Logując się przez Google, akceptujesz Regulamin i znasz Politykę prywatności." links to `/regulamin` and `/privacy`; no notice without the button; clicking a link calls `onNavigateAway`
    - `PublicLayout.test.tsx` (the register-notice assertion around line 250): the new text links to `/regulamin` and `/privacy`
  - [x] 7.2 `RegisterForm.tsx:84-90`: "Zakładając konto, akceptujesz **Regulamin** i znasz **Politykę prywatności**." with routing-facade links (`TERMS_OF_SERVICE_PATH`, the privacy path)
  - [x] 7.3 `SocialAuthButtons`: add the Google notice (`text-xs text-ink-soft`, centred) between the status/alert line and the "lub emailem" divider whenever the button is shown, on both tabs, and add a new optional `onNavigateAway` prop that the links call
  - [x] 7.4 `AuthTabs`: pass `onNavigateAway` to `SocialAuthButtons` and `RegisterForm`, as it already does for `LoginForm`, so `AuthSheet` closes on navigation
  - [x] 7.5 Run only `SocialAuthButtons.test.tsx` and `PublicLayout.test.tsx`

**Acceptance Criteria:**
- The 3-4 tests pass
- Both sign-up paths (e-mail and Google) name the Regulamin and the Polityka prywatności with working links, and the links close the `AuthSheet`

### Task Group 8: Documentation and launch runbook
**Dependencies:** 1, 2, 3, 4, 5, 6, 7
**Files to Modify:** .maister/docs/project/architecture.md, .maister/docs/project/tech-stack.md, .maister/docs/INDEX.md, CHANGELOG.md
**Estimated Steps:** 6

- [x] 8.0 Complete the documentation and runbook
  - [x] 8.1 Define 2-4 grep checks to run at the end of the group (in place of code tests): `architecture.md` contains `gooo_consent`, `CONSENT_VERSION`, `lib/documentCookie.ts`, the release-gate line naming `2026-12-16-ostatnio-ogladane-karuzela` and the slug query; there is no `SiteFooter` mention as current behaviour; `tech-stack.md` mentions `next/font`; `CHANGELOG.md` has the entries under `## Unreleased`
  - [x] 8.2 `architecture.md`: update the Privacy paragraph (around line 668: no `SiteFooter`, links in Konto → Informacje), and add a "Legal pages and cookie consent" subsection (the pages; the `gooo_consent` format with three categories; the `CONSENT_VERSION` rule "raise it when categories or Google services change"; `lib/documentCookie.ts`; the gated embed; `recently_viewed` behind functional consent and deleted on withdrawal; the rule that every new cookie or storage key is listed in `/cookies` in the same change; the guest `/account`)
  - [x] 8.3 Add the R23 launch runbook to `architecture.md`, steps 1-5 in order: release gate with the carousel task; the read-only slug query `SELECT slug FROM organizations WHERE lower(slug) IN ('pomoc','regulamin','cookies');`; the owner fills the placeholders and checks `JWT_EXPIRATION_MS` (presence and value only, no other variables printed); lawyer review; smoke test
  - [x] 8.4 Update `tech-stack.md` (next/font, `next build` needs network access to Google Fonts, visitors no longer contact Google) and the `.maister/docs/INDEX.md` summaries (Tech Stack, Architecture)
  - [x] 8.5 Add Polish behaviour entries under `## Unreleased` in the root `CHANGELOG.md`. Check that the "Coordination note" from R24 is still at the end of the carousel spec (no edit)
  - [x] 8.6 Run the 8.1 checks

**Acceptance Criteria:**
- The 8.1 checks pass
- The runbook has all five R23 steps, and the release gate comes first
- No secret value appears in any doc (env var names only)

### Task Group 9: Test Review & Gap Analysis
**Dependencies:** 1, 2, 3, 4, 5, 6, 7, 8
**Files to Modify:** src/frontend/src/test/CookieConsentBox.test.tsx, src/frontend/src/test/CookieSettingsSheet.test.tsx, src/frontend/src/test/consentStore.test.ts, src/frontend/src/test/PlaceMapEmbed.test.tsx, src/frontend/src/test/GuestAccountView.test.tsx, src/frontend/src/test/ssrSafety.test.tsx, src/frontend/src/test/PublicLayout.test.tsx
**Estimated Steps:** 8

- [x] 9.0 Review the tests and fill the critical gaps
  - [x] 9.1 Review the tests from Groups 1-7 (about 32-43) against the spec's "Testing Approach" list
  - [x] 9.2 Analyse the gaps for this feature only. Likely candidates: cross-tab sync (`BroadcastChannel` message and `visibilitychange` re-read); withdrawal turning shown maps back into placeholders; the meta line codes `10`/`01`; the settings sheet opened from Konto and from `/cookies` saving the same cookie; the box not rendered under admin/standalone
  - [x] 9.3 Write up to 10 additional strategic tests for the gaps that matter
  - [x] 9.4 Run every feature test file (new and touched), including `PageViewTracker.test.tsx` and `visit.test.ts` (unchanged, still green: analytics writes no storage), and `tests/test_organizations.py` (plus `tests/test_subdomains.py` if `tests/data/subdomain_cases.json` was touched) in `src/backend`
  - [x] 9.5 Find other tests that render `PublicLayout` (grep `PublicLayout` / `AppPage` in `src/test`), run them, and fix any box collisions by seeding a consent cookie or scoping queries
  - [x] 9.6 Run `npm run typecheck` and `npm run lint` in `src/frontend`. No new errors over the baseline (eslint 39)
  - [x] 9.7 Check the requirement coverage: every R1-R24 has at least one passing test or a doc change; list any that do not
  - [x] 9.8 Report the test counts and the results

**Acceptance Criteria:**
- All feature tests pass (~32-53 in total)
- At most 10 tests added in this group
- Typecheck and lint stay at or below the baseline

## Execution Order

1. Group 1: Consent core (8 steps)
2. Group 2: Self-hosted fonts (5 steps, no dependency; shares `app/layout.tsx` with Group 1)
3. Group 3: Consent UI (8 steps, depends on 1)
4. Group 5: Map consent gate (5 steps, depends on 1)
5. Group 4: Legal pages, routing constants, reserved slugs (9 steps, depends on 3)
6. Group 6: Konto for guests + Informacje (8 steps, depends on 3, 4)
7. Group 7: Sign-up notices (5 steps, depends on 4)
8. Group 8: Documentation and launch runbook (6 steps, depends on 1-7)
9. Group 9: Test Review & Gap Analysis (8 steps, depends on all)

## Standards Compliance

Follow the standards in `.maister/docs/standards/`:
- global/: `minimal-implementation.md` (no analytics or marketing categories, no backend consent store, no help search), `commenting.md`, `coding-style.md`, `conventions.md`
- frontend/: `components.md` (thin route files over `src/features/`, component modules export only components so constants live in `.ts`, the routing facade only, `useSyncExternalStore` with a server snapshot, the `PanelGate` branch), `accessibility.md` (ModalSheet focus trap/Esc/return, `role="switch"`, `aria-disabled` locked switch, `aria-haspopup="dialog"`, `aria-hidden` emoji, sr-only spacing, 44px targets, a non-modal labelled region, `useRegisterOpenSheet`), `css.md` + `responsive.md` (tokens only, mobile-first, table overflow wrapper, `scroll-mt-20`), `data-fetching.md` (no queries; consent is a local external store)
- testing/: `frontend-testing.md` (explicit vitest imports, `renderWithRoute`, `vi.mock` factories, files in `src/test/`), `backend-testing.md` (naming, `uv run --no-sync python -m pytest`)
- backend/: `RESERVED_SLUGS` kept in sync with the frontend
- `CLAUDE.md` secrets rule: env var names only

## Notes

- Test-driven: each group starts with its 2-8 tests
- Run tests incrementally: run only the new and touched tests after each group, not the full suite (that happens in the verification phase)
- Mark progress: check off steps as they are completed
- Reuse first: `ModalSheet`, `useRegisterOpenSheet`, `ListCard`/`ListRowItem`, `PhoneFrame`, `BTN_PRIMARY`/`BTN_GHOST`, `authPath`, `resolveHref`/`APEX_ONLY_SEGMENTS` (apex links on subdomains, R19, need no new code)
- No git commit, push or PR steps (user rule). Leave the work uncommitted
- Copy the binding texts from `content-*.md` and R9-R14/R18/R20 verbatim, including every `[PLACEHOLDER]`
