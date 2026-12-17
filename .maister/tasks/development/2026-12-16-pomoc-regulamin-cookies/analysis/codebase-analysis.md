# Codebase Analysis Report

**Date**: 2026-12-16
**Task**: Help page (Pomoc), Terms of Service (Regulamin), cookie policy and a cookie consent box, modelled on OLX
**Description**: Wdrożyć stronę Pomoc (Help), Regulamin (Terms of Service), politykę plików cookie oraz okno zgody na cookies (consent box), wzorując się na OLX. Repo: Next.js 16 frontend `src/frontend`, FastAPI backend `src/backend`.
**Analyzer**: codebase-analyzer skill (3 Explore agents: File Discovery + Pattern Mining, Code Analysis (cookie/storage inventory), Context Discovery (integration + tests))

---

## TL;DR
- Nothing exists yet for Help, Terms or cookies; `/privacy` (`app/(public)/privacy/page.tsx` + `features/privacy/PrivacyView.tsx`) is a ready template: a thin server page plus a static JSX view with no client code, a test and an SSR case.
- The app sets only **two cookies**, both strictly necessary (`auth_token`, `aj_google_nonce`). It has no third-party analytics or ads, and its own analytics stores nothing on the device. A consent box would therefore mostly inform, unless the user wants it to gate **third-party embeds**.
- The one real candidate for an optional category is the **Google Maps Embed iframe**, which loads by itself on public item, term and event pages and can set Google cookies. Google Fonts loaded from Google's servers (every page, sends the visitor's IP) is a second risk. Moving them to `next/font` would remove it.
- Each new top-level page needs a reserved slug in four places (frontend, backend and subdomain lists, plus tests). Putting pages under `/about/...` avoids that. `/terms` is already taken by meeting dates.
- The work is almost all frontend and of moderate size. A backend change is needed only to record Terms acceptance at sign-up, which would need a migration.

## Key Decisions
- **Copy the `/privacy` pattern for all three pages**: server `page.tsx` with `metadata`, static JSX view in `features/legal/` (or one feature folder per page), same CARD/HEADING/TEXT/LIST constants. Reason: there is no markdown or MDX renderer and no content folder, and the pattern renders on the server, is tested and passes the SSR checks.
- **Do not use `/terms` for Regulamin.** It is taken by `/terms/[termId]` (meeting dates, protected). Choose `/about/terms`, `/about/help`, `/about/cookies`, which need no reserved slug because `about` is already reserved. The other option is new top-level slugs such as `/regulamin`, `/pomoc`, `/cookies`, which means changes in four places plus a runbook slug-collision query.
- **Mount the consent banner in `app/providers.tsx`, not `PublicLayout`.** Reason: Maps embeds and the login button appear outside public pages too (the panel, `AuthSheet`), and the choice must hold on every route. It must show nothing during server rendering (`ClientOnly` or a mounted guard) and must not cover `BottomNav`.
- **Store the consent choice in localStorage, not in a cookie.** This follows the existing `useLocationConsent` / `snoozeStore` pattern. It needs its own subscribe (the `storage` event plus listeners inside the module), because `useClientValue` never updates after the first read. If the server ever needs to know the choice, a first-party cookie would be required. Nothing currently needs that.
- **Gate the Google Maps embed with a click-to-load placeholder in `PlaceMapEmbed.tsx`.** The embed is one component (16 lines) used through `PlaceCard`, so one change covers item, term and event pages.
- **Treat Google sign-in (GIS) as strictly necessary**, since the user asks for it. Load the Maps JS API only after the user interacts with a place form, which already happens. The policy should describe both.

## Open Questions / Risks
- **Scope of the consent box**: does it only inform (OLX look, "Akceptuję" / "Ustawienia"), or does it really block optional parts (the Maps embed, possibly the own analytics beacon)? If the beacon is gated, `PageViewTracker.test.tsx` changes, and so do the privacy policy statements (legal basis art. 6(1)(f), "nic nie zapisujemy").
- **Google Fonts**: switch to `next/font/google`, which hosts the fonts on our own server, or list it in the policy and leave it as it is? Switching changes `app/layout.tsx` and may change how text looks for a moment while fonts load.
- **Terms acceptance at sign-up**: add only a sentence and a link (like the privacy notice today) or a checkbox stored in the backend? Storing it needs a new column or table and a migration with a runbook, and both the email registration flow and the Google sign-up flow must record it, because Google sign-up creates users separately. Google sign-up (`SocialAuthButtons`) currently shows no legal text at all.
- **Legal content**: the Terms and Help text has to be written. It needs owner placeholders in the same style as the privacy page (`[NAZWA ADMINISTRATORA]`, `[ADRES]`, `[E-MAIL]`, `[DATA OSTATNIEJ ZMIANY]`). The policy text is a legal matter, not only code.
- **Privacy policy drift**: `PrivacyView` never mentions the two cookies or the localStorage keys. Either add a section, which changes the "exactly 8 h2" test, or link it to the new cookie policy.
- **Anonymous cookie settings** cannot live in `/settings`, which is protected (panel). They need a footer link ("Ustawienia cookies") that reopens the banner, and/or a control on the public cookie policy page.
- **Plugin iframes** (`plugins/slots/PluginFrame.tsx`, `allow-same-origin`) from other origins may use their own storage. They are admin-installed and live under `/plugins`. Mention them in the policy; do not gate them.

---

## Summary

The repository has a mature, tested pattern for static legal pages (`/privacy`, `/about/points`), a footer that currently holds one link, and accessible dialog and banner building blocks (`ModalSheet`, `PendingActionsHost`, `VerifyEmailBanner`, `useLocationConsent`). The cookie and storage inventory is small and mostly strictly necessary. The only third-party content that loads without a user action is the Google Maps embed iframe, plus Google Fonts. The main effort is writing three content pages, adding footer and sign-up links, and building a client-only consent banner with a stored choice, optionally gating the Maps embed. The cost comes from the many guard tests (route manifest, reserved slugs, SSR safety, footer, storage-free analytics) more than from the code.

---

## Files Identified

### Primary Files

Paths relative to `src/frontend/src` unless marked.

**app/(public)/privacy/page.tsx** (11 lines)
- Thin server page exporting `metadata` (title "Polityka prywatności – gooo") and rendering `PrivacyView`.
- The template for the new `page.tsx` files.

**features/privacy/PrivacyView.tsx** (116 lines)
- Static article: `max-w-130`, serif h1 at 28px, 8 numbered `<section aria-labelledby>` blocks, placeholders in square brackets.
- Template for the content. Section 3 (lines 44-59) states that statistics use no cookies; section 6 (line 88) lists Google services. It needs a cross-link to, or an update from, the new cookie policy.

**components/layout/SiteFooter.tsx** (18 lines)
- Holds the single "Prywatność" link (`inline-flex min-h-11 … ${FOCUS_RING}`).
- New links go here: Pomoc, Regulamin, Polityka cookies, and possibly "Ustawienia cookies".

**components/layout/PublicLayout.tsx** (110 lines)
- Renders the footer inside `<main>` after children, then the sticky `BottomNav` (z-20, floating pill on desktop at `md:bottom-5`) and, when logged in, `PendingActionsHost`.
- Needed for banner placement and z-index.

**app/providers.tsx** (105 lines)
- Client providers: PublicHostProvider > QueryClientProvider > EmotionRegistry > ChakraProvider > AuthProvider > NavigationTracker, PageViewTracker (line 97), children.
- The global mount point for the consent banner. It covers every route group, including admin and (standalone).

**app/layout.tsx** (34 lines)
- Server root layout. Reads the `auth_token` cookie (line 15). Loads Google Fonts through `<link>` tags (lines 20-25).

**components/shared/PlaceMapEmbed.tsx** (16 lines)
- Lazy iframe to `google.com/maps/embed/v1/place`, URL built by `lib/googleMaps.ts:255-266`. Used by `PlaceCard.tsx:54-60` on the item, term and event location blocks.
- The main point for gating by consent.

**features/auth/RegisterForm.tsx** (94 lines)
- Lines 84-90: "Zakładając konto, potwierdzasz, że znasz naszą Politykę prywatności". Add Regulamin here.

**routing/paths.ts** (210 lines)
- `PRIVACY_PATH`, `ABOUT_POINTS_PATH`. New path constants go here. `PROTECTED_PREFIXES` (lines 189-210) must **not** list the new pages.

**auth/session.ts** (147 lines)
- `auth_token` cookie writer (lines 85-90; `setSession`, `clearSession`, `reconcileSession`) and its localStorage mirror. Source of truth for what the cookie policy says about it.

### Related Files

**features/points/AboutPointsView.tsx** and **app/(public)/about/points/page.tsx**: second example of a static page, under `/about/` and using `Link` from `routing/navigation`.
**routing/reservedSlugs.ts** (32 lines), **routing/subdomains.ts** (269 lines, `SUBDOMAIN_RESERVED_LABELS`, `APEX_ONLY_SEGMENTS`), **src/backend/app/organizations/slugs.py** (232 lines): the reserved-slug lists that must match each other. Change them only if new top-level segments are added.
**components/shared/ModalSheet.tsx** (139 lines): accessible dialog (focus trap, Esc, focus return, `useRegisterOpenSheet`, z-[60]) for a "Ustawienia cookies" details sheet.
**components/shared/openSheets.ts**, **components/layout/pending/PendingActionsHost.tsx**, **components/layout/pending/snoozeStore.ts**: the app-wide prompt pattern. It waits until no sheet is open and uses the `BTN_PRIMARY`/`BTN_GHOST`/`BTN_LG` styles from `components/shared/uiStyles.ts`. The banner should register with or coordinate through it so the two prompts do not stack.
**features/email/VerifyEmailBanner.tsx**: inline banner style (`role="status"`, pill buttons, ✕ with a Polish aria-label).
**features/home/useLocationConsent.ts** (91 lines): a consent flag in localStorage with try/catch and `turnOn`/`turnOff`. The closest model for a consent store.
**lib/useClientValue.ts**, **routing/ClientOnly.tsx**: SSR-safe client reads. `useClientValue` does not update after a change, so the consent store needs its own subscribe.
**features/account/AccountView.tsx** (140 lines): "Ustawienia" ListCard (around lines 123-128). It could get a "Pliki cookie" row for logged-in users. `test/AccountView.test.tsx` checks the row order.
**features/auth/AuthTabs / SocialAuthButtons / LoginPage / AuthSheet**: the Google button shows no legal text. Consider adding a Terms notice above or below it.
**lib/googleIdentity.ts**, **features/auth/useGoogleSignIn.ts**: GIS loads only when `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is set and `AuthTabs` is mounted.
**lib/googleMaps.ts**, **components/shared/LocationAddForm.tsx**, **PlaceMapPicker.tsx**: the Maps JS API loads only when a place form is used.
**features/analytics/visit.ts**, **api/analytics.ts**, **features/analytics/PageViewTracker.tsx**: first-party beacon with the visit id kept in memory only. Backend gate `ANALYTICS_ENABLED` (default false).
**src/backend/app/auth/google.py** (lines 42-44, 123-139), **src/backend/app/auth/router.py** (199-206): the `aj_google_nonce` cookie.
**src/backend/app/users/schemas.py:134** (`RegisterRequest`), **src/backend/app/auth/models.py**: touched only if Terms acceptance is stored.
**plugins/slots/PluginFrame.tsx**: third-party plugin iframes to mention in the policy.
**.maister/docs/project/architecture.md**: reserved-slug sync rule (~line 43), slug-collision runbook (~line 1283), `auth_token` domain cookie (~677-680). Update it after the feature ships.

---

## Current Functionality

### Device storage inventory (input for the cookie policy)

| Name | Type | Set by | Purpose | Category |
|---|---|---|---|---|
| `auth_token` | cookie (Path=/, SameSite=Lax, Secure on https, not HttpOnly, Max-Age = JWT lifetime, default 1 h, optional `Domain=<base>` for Organization subdomains) | `auth/session.ts` | login session, read by the server for SSR/proxy/GET | necessary |
| `aj_google_nonce` | cookie (HttpOnly, SameSite=Lax, `Path=/api/auth/google`, 10 min) | backend `POST /api/auth/google/nonce` | Google sign-in replay protection | necessary |
| `auth_token` | localStorage | `auth/session.ts`, `OAuth2AuthorizePage.tsx` | session mirror for API/plugin calls | necessary |
| `pendingJoinCode:<groupId>` | sessionStorage, 1 h | `useJoinCodeLink.ts` | carries a join code across login | necessary |
| `pendingActionSnooze:<user>` | localStorage | `snoozeStore.ts` | snooze for "do zrobienia" prompts | functional |
| `hint_*_dismissed:<user>` (5 keys) | localStorage | `features/panel/HomeView.tsx` | dismissed hints | functional |
| `home.radius`, `home.location.declined` | localStorage | `useHomeRadius.ts`, `useLocationConsent.ts` | home feed preferences / location choice | functional |
| `search.lastLocality` | localStorage | `features/search/lastLocality.ts` | remembers last search place | functional |
| `search-scroll` | sessionStorage | `useSearchScrollRestore.ts` | scroll restore | functional |

The app uses no IndexedDB, Cache API or service worker. Geolocation is rounded to about 1 km and kept in memory only. nginx, `next.config.ts` and `proxy.ts` set no cookies.

### Third parties
- **Google Fonts** (`app/layout.tsx:20-25`): loaded on every page. Sets no cookies, but sends the visitor's IP to Google.
- **Google Maps Embed iframe** (`PlaceMapEmbed`): loads by itself on public item, term and event pages and **may set Google cookies**. This is the gating candidate.
- **Google Maps JS API**: loads only when a place form is used.
- **Google Identity Services**: loads only on the login/register UI when the client ID is set. May set `g_state` and similar. Necessary because the user asks for it.
- **Outbound links only**: "Otwórz w Mapach", Google Calendar.
- **Server-side only**: Google JWKS, Mailgun, DigitalOcean Spaces images (no cookies).
- **Plugin iframes**: admin-installed. Their own origins may use storage.

### Key Components/Functions
- **PrivacyView**: static legal page template.
- **SiteFooter**: the legal links bar on public pages.
- **PlaceMapEmbed**: the only automatic third-party embed.
- **PendingActionsHost / openSheets**: coordination of app-wide prompts.
- **useLocationConsent**: existing consent-flag pattern.

### Data Flow
Consent today: none. Proposed flow: a client-only store (localStorage key, for example `cookieConsent` holding `{version, maps|optional: boolean, decidedAt}`) → a `useCookieConsent()` hook built on `useSyncExternalStore` with a server snapshot of "unknown" → the banner shows while the choice is unknown → `PlaceMapEmbed` shows a placeholder until optional content is allowed or the user clicks "Pokaż mapę" → a footer link "Ustawienia cookies" reopens the settings.

---

## Dependencies

### Imports (what the new code depends on)
- `routing/navigation` (`Link`), `routing/paths` (path constants)
- `components/shared/ModalSheet`, `openSheets`, `uiStyles`, `trapFocus`
- `lib/useClientValue` / `routing/ClientOnly` (SSR safety)
- No new npm dependency is needed. Disclosure sections on the Help page can use native `<details>`/`<summary>`, which keeps the page server-rendered, or the existing `aria-expanded` button convention (`ClampedText.tsx`, `TermList.tsx:95`).

### Consumers (what is affected)
- `SiteFooter` → every public page
- `providers.tsx` → every route
- `PlaceMapEmbed` → `PlaceCard` → `ItemLocation`, `TermLocation`, `EventLocation`
- `RegisterForm` → `LoginPage`, `AuthSheet`

**Consumer Count**: about 8 files directly affected
**Impact Scope**: Medium. The banner is global and the footer is on every public page, but the changes are additive and contained to the UI.

---

## Test Coverage

### Test Files
- **test/PrivacyView.test.tsx** (38 lines): h1, exactly 8 h2, placeholders, exact sentences. Template for the new view tests. It changes if the privacy text changes.
- **test/PublicLayout.test.tsx** (256 lines): line 240 checks the footer `contentinfo` inside `main` and the "Prywatność" link classes; line 250 checks the register notice text and link. Update both for the new links and the Regulamin link.
- **test/ssrSafety.test.tsx** (745 lines): uses `renderToString` with no window; the `/privacy` case expects "Polityka prywatności" and `href="/privacy"`, and the wrapper includes `PageViewTracker`. Add cases for the new pages and make sure the banner renders nothing on the server.
- **test/routeManifest.test.ts** (268 lines): `INVENTORY` (~line 98) must equal every `page.tsx`; the path-constant list is around line 191. Add the new routes.
- **test/reservedSlugs.test.ts**, **test/subdomains.test.ts:93-94**, **src/backend/tests/test_organizations.py:127**, **src/backend/tests/test_subdomains.py** + `tests/data/subdomain_cases.json`: affected only if new top-level segments are added.
- **test/PageViewTracker.test.tsx**, **test/visit.test.ts**: assert that analytics leaves no localStorage, sessionStorage or cookie. A consent store written in other tests' environments is fine, but the analytics flow itself must keep leaving nothing.
- **test/AccountView.test.tsx**: checks row order if an Account row is added.

### Coverage Assessment
- **Existing relevant tests**: about 10 files, all guard-style and precise.
- **Gaps**: no tests exist for a consent store or banner, a Maps placeholder, or the Help/Terms/Cookies views. New tests should cover: the banner shows when the choice is unknown and hides after a choice, persists in storage, ignores malformed storage, renders nothing in SSR, keeps focus and keyboard access, and leaves room for `BottomNav`; `PlaceMapEmbed` placeholder vs iframe; footer links.

---

## Coding Patterns

### Naming Conventions
- **Components**: PascalCase `*View.tsx` in `features/<domain>/`, with a thin route file in `app/(public)/...`
- **Hooks**: `use*` in a feature folder or in `src/hooks/`. Storage keys use dotted or camel names (`home.radius`, `pendingActionSnooze:<user>`)
- **Files**: component modules export only components (ESLint `only-export-components`); helpers go in `*.ts`
- **Paths**: `*_PATH` constants in `routing/paths.ts`

### Architecture Patterns
- **Style**: functional React 19 with Tailwind 4 tokens (`border-line`, `bg-paper`, `font-serif`). Router access only through the `src/routing/` facade
- **State Management**: local plus a localStorage store read with `useSyncExternalStore` (with `getServerSnapshot`). No Redux, and no TanStack Query for local state
- **UI copy**: Polish, no i18n library. Confirmations use `ConfirmDeleteDialog`/`ModalSheet` with Polish labels

---

## Complexity Assessment

| Factor | Value | Level |
|--------|-------|-------|
| File Size | new views ~100-250 lines each; edited files 16-147 lines | Low-Medium |
| Dependencies | ~5 internal modules, 0 new packages | Low |
| Consumers | ~8 files (global banner, footer on every public page) | Medium |
| Test Coverage | strong guard tests nearby; nothing for consent yet | Medium |

### Overall: Moderate

Each piece is simple. The breadth (3 pages, a global banner, an embed gate, footer and sign-up links, guard tests, possibly reserved slugs and a backend acceptance column) and the legal accuracy of the text make it moderate.

---

## Key Findings

### Strengths
- A ready, tested legal-page template, and an SSR safety harness.
- Very small cookie footprint. Analytics is already free of cookies and storage, and tests enforce that.
- Accessible dialog, focus-trap and prompt-coordination building blocks already exist.

### Concerns
- The Google Maps embed loads third-party content without consent.
- Google Fonts are fetched from Google on every page.
- The privacy policy says nothing about the necessary cookies or local storage.
- Regulamin acceptance is not recorded anywhere, and Google sign-up shows no legal notice.
- There are many test files that pin the exact route list, slugs and footer.

### Opportunities
- Hosting fonts with `next/font/google` removes a third-party transfer.
- A one-component Maps gate (`PlaceMapEmbed`) covers all three page types.
- Pages under `/about/*` avoid the four-place reserved-slug change and the deploy runbook.

---

## Impact Assessment

- **Primary changes**: new `app/(public)/about/{help,terms,cookies}/page.tsx` (or top-level equivalents) and their `features/legal/*View.tsx`; `routing/paths.ts`; `SiteFooter.tsx`; `RegisterForm.tsx`; a new consent store, hook and banner (`features/consent/` or `features/cookies/`); `app/providers.tsx`; `PlaceMapEmbed.tsx`.
- **Related changes**: `PrivacyView.tsx` (cookie mention or link); optionally `app/layout.tsx` (fonts), `AuthTabs`/`SocialAuthButtons` (Terms notice), `AccountView.tsx` (settings row); reserved-slug lists in four places if top-level; backend `RegisterRequest`, the Google sign-up path and a migration if acceptance is stored; `architecture.md` docs.
- **Test updates**: routeManifest, PublicLayout, ssrSafety, PrivacyView (if changed), new view, banner and embed tests; reservedSlugs, subdomains and backend slug tests if top-level slugs are added.

### Risk Level: Low-Medium

The UI changes are additive and need no data migration in the base scope. The risks are a global banner breaking SSR or hydration, the banner overlapping `BottomNav` or `PendingActionsHost`, guard tests missing a route, and legal text that does not match actual behaviour. The risk goes up to Medium if Terms acceptance is stored, because that adds a migration and touches both sign-up flows.

---

## Recommendations

New capability, built on existing patterns:

1. **Pages**: three static server views copying `PrivacyView`, with Polish content modelled on OLX's structure.
   - **Pomoc**: FAQ grouped by topic (konto, rzeczy i rezerwacje, wymiany, spotkania i wydarzenia, punkty, bezpieczeństwo, kontakt), using native `<details>` for the questions, plus links to Regulamin, Prywatność and Cookies.
   - **Regulamin**: numbered paragraphs (definicje, konto, zasady ogłoszeń i wymian, punkty, odpowiedzialność, reklamacje, zmiany) with owner placeholders.
   - **Polityka cookies**: what cookies and local storage are, a table built from the inventory above, third parties, how to change the choice, and a "Zmień ustawienia" control.

   Prefer `/about/help`, `/about/terms`, `/about/cookies` unless the user wants short Polish URLs.
2. **Consent store**: put it in a `*.ts` module. Use a versioned localStorage key read inside try/catch, `subscribe` built on the `storage` event plus module listeners, and a server snapshot of "unknown". Write a hook `useCookieConsent()` that exposes `{status, optional, acceptAll, rejectOptional, save, reopen}`.
3. **Banner**: a client component mounted in `providers.tsx` that renders nothing until mounted and decided.
   - Bottom placement, OLX style: a short text, a link to the policy, and the buttons "Akceptuję wszystkie", "Tylko niezbędne", "Ustawienia". "Ustawienia" opens a `ModalSheet` with toggles. The necessary category is locked on.
   - Use `role="region"`/`dialog` with a Polish label, keep it keyboard-reachable, keep it above `BottomNav` with a z-index between 20 and 60, and add bottom padding on phones.
   - Coordinate with `PendingActionsHost` through `openSheets` so both are not shown at once.
4. **Maps gate**: in `PlaceMapEmbed`, show a placeholder ("Mapa Google — pokaż" plus a one-time load and an option to remember the choice) until optional content is allowed. The "Otwórz w Mapach" link stays.
5. **Links**: add Pomoc, Regulamin, Prywatność, Cookies and "Ustawienia cookies" to the footer. Add the Regulamin link to the `RegisterForm` notice, and the same notice near `SocialAuthButtons`.
6. **Optional, ask the user first**: self-host the fonts with `next/font`; store Terms acceptance in the backend with a migration; gate the analytics beacon by consent.
7. **Tests**: follow the testing standard. Write explicit vitest imports, use `renderWithRoute`, add an SSR case per page plus one for the banner rendering nothing, update the routeManifest INVENTORY and the PublicLayout footer assertions, and keep the analytics no-storage tests green.

---

## Next Steps

Invoke the gap-analyzer with these questions for the user:
1. Should the consent box really block optional parts (the Maps embed, the analytics beacon), or only inform?
2. Short Polish top-level URLs or `/about/*`?
3. Should Terms acceptance be stored in the backend (migration), or is a notice enough?
4. Should Google Fonts be self-hosted?
5. Who supplies the legal details (administrator name, address, e-mail, hosting provider)?

Then specification → planning.
