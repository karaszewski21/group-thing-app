# Gap Analysis: Pomoc, Regulamin, polityka cookies i okno zgody

## TL;DR
- None of the four parts exists yet. The app has no help, terms, cookie policy or consent anywhere. The footer has one link ("Prywatność"), and the register form mentions only the privacy policy.
- The work is mostly additive and frontend-only. It adds 3 static server pages, a consent store, hook and banner, a click-to-load gate in `PlaceMapEmbed`, footer and sign-up links, `next/font` fonts, 3 reserved slugs and guard-test updates. Nothing changes in the backend except `RESERVED_SLUGS` and its test.
- New finding: consent kept in localStorage would be asked again on every Organization subdomain (`<slug>.gooo.pl`), because localStorage belongs to one origin. A first-party cookie with `Domain=<base>`, set the same way as `auth_token`, avoids that. The root layout already reads cookies, so it could also render the banner and the map on the server without a flash. This is the main open design decision.
- New finding: `next/font` replaces the font family names with hashed ones. `globals.css` (`--font-serif`/`--font-sans`) and `theme/system.ts` (Chakra) name "Figtree" and "Bricolage Grotesque" literally, so both must switch to the CSS variables.
- Risk: Low-Medium. Effort: Medium.

## Key Decisions
- **Characteristics.** The task creates new pages and a consent entity on the client side. It modifies existing code (the footer, `RegisterForm`, `SocialAuthButtons`, `PlaceMapEmbed`, `layout.tsx`, `PrivacyView`, the slug lists). It is UI-heavy. There is no defect. It has no server-side data operations: consent is a client-only preference, so the CRUD and orphan analysis applies only in a light form.
- **Mount point.** `app/(public)/layout.tsx` → `PublicLayout` wraps both the public routes and every `(panel)` route, and therefore every place where `PlaceMapEmbed` appears (item, term and event pages) and `AuthSheet`. Mounting the banner in `PublicLayout` rather than `providers.tsx` automatically leaves out `admin/*` and the `(standalone)` OAuth2 consent page. See decision I5.
- **One component gates the map.** `PlaceMapEmbed` is used only through `PlaceCard` → `ItemLocation`, `TermLocation`, `EventLocation`. There are no other iframes besides plugin frames.
- **Google loads in the place form are triggered by the user.** Places autocomplete loads on the first typing and `PlaceMapPicker` on "Wskaż na mapie". Exception: `LocationAddForm` shows the map **automatically** when a pin already exists (`showMap = mapRequested || pin !== null`), which happens in `PlaceEditView`. See decision I3.
- **GIS loads when the auth UI mounts, not when the button is clicked.** `useGoogleSignIn` effect → `loadGoogleIdentity` → `renderButton`. See decision I2.

## Open Questions / Risks
- The legal texts are drafts with placeholders. They need a launch gate: placeholders filled and reviewed by a lawyer, the same as `/privacy` in the 0126 runbook.
- `next/font/google` downloads the font files during `npm run build` (Dockerfile line 36), so the image build needs network access to Google. The site visitor no longer does.
- The plugin iframes (`plugins/scenes`, `plugins/events`) name "Bricolage Grotesque" but never load it, so they already fall back to system fonts. Nothing changes there. They are out of scope.

## Summary
- **Risk Level**: Low-Medium
- **Estimated Effort**: Medium (3 content pages written from scratch, consent store + banner + settings sheet, guard tests)
- **Detected Characteristics**: modifies_existing_code, creates_new_entities, ui_heavy

## Task Characteristics
- Has reproducible defect: no
- Modifies existing code: yes
- Creates new entities: yes (3 pages, the consent store, banner and settings sheet, the map placeholder; no DB entity)
- Involves data operations: no (no backend entity; consent is a client preference, assessed below in a light form)
- UI heavy: yes

## Gaps Identified

### Missing Features
- **Pomoc** `/pomoc`: no page, path constant or footer link.
- **Regulamin** `/regulamin`: none. `/terms` is taken by meeting dates.
- **Polityka cookies** `/cookies`: none. `PrivacyView` (line 45) says only "Nie używamy plików cookie do statystyk."
- **Consent store, hook, banner and settings sheet**: none exist. Closest pattern: `features/home/useLocationConsent.ts`.
- **Map placeholder**: `PlaceMapEmbed` renders the iframe straight away (`loading="lazy"`).
- **Regulamin notice near Google sign-in**: `SocialAuthButtons` shows no legal text.
- **Reserved slugs** `pomoc`, `regulamin`, `cookies`: missing from `routing/reservedSlugs.ts`, `routing/subdomains.ts` `SUBDOMAIN_RESERVED_LABELS`, `app/organizations/slugs.py` and their tests (`reservedSlugs.test.ts`, `subdomains.test.ts`, `test_organizations.py:127`, `test_subdomains.py` / `subdomain_cases.json`).

### Incomplete Features
- **Footer** (`SiteFooter.tsx`): one link today. It needs Pomoc, Regulamin, Prywatność, Cookies and an "Ustawienia cookies" button. With 5 targets of `min-h-11` each, the row must wrap on a phone.
- **Register notice** (`RegisterForm.tsx:84-90`): mentions privacy only. Add "akceptujesz Regulamin".
- **PrivacyView**: does not mention the necessary cookies or local storage. Add a link to `/cookies` (decision I8).

### Behavioral Changes Needed
- **Google Maps embed**: from always loaded to loaded only with consent or after a click on "Pokaż mapę".
- **Fonts**: from `<link>` tags to fonts.googleapis.com (`app/layout.tsx:20-25`) to `next/font` served from our own origin. `globals.css:63-64` and `theme/system.ts:12,16,31,32` must use the generated CSS variables instead of the literal family names.

## User Journey Impact Assessment

| Dimension | Current | After | Assessment |
|---|---|---|---|
| Reachability (Pomoc/Regulamin/Cookies) | none | footer on every public and panel page; register and Google notices; cross-links between the pages | ✅ |
| Discoverability of legal pages | 1/10 | 6/10. The footer sits at the end of the content, the OLX pattern | +5 |
| Discoverability of cookie settings | n/a | 9/10 on the first visit (banner); 6/10 later (footer button, `/cookies` page control) | ✅ |
| Flow integration | — | banner on the first visit; maps need one click until consent is given | ⚠️ The banner must not cover `BottomNav` (z-20) or stack with `PendingActionsHost` |
| Multi-persona | — | anonymous visitors and logged-in users: footer and banner; admin and OAuth2 standalone: no banner, but `/cookies` stays reachable by URL | ✅ (see I5) |

## Data Lifecycle Analysis (light: client-side consent preference)

| Operation | Store | UI | Access | Status |
|---|---|---|---|---|
| CREATE (first choice) | new store (cookie or localStorage) | banner: Akceptuję / Odrzuć / Ustawienia | shown automatically while there is no choice | to build |
| READ | hook `useCookieConsent` | `PlaceMapEmbed` gate, settings sheet state | automatic | to build |
| UPDATE (change mind) | same store | settings sheet with toggles | footer "Ustawienia cookies" + button on `/cookies` | to build. **Must be in scope**, otherwise the choice is orphaned with no way to withdraw consent (GDPR art. 7(3)) |
| DELETE / expire | version or expiry check | banner shown again | automatic | decision I1 |

Completeness target: 100%, because the reopen path is part of the plan. No orphaned backend operations, because there is no backend.

## Issues Requiring Decisions

### Critical
1. **Where to store the consent** (it shapes SSR, the subdomains and the tests)
   - Options: **(A) a first-party cookie** `gooo_consent` (value e.g. `v1.maps=1.<date>`, `Path=/`, `SameSite=Lax`, `Secure` on https, not HttpOnly, `Max-Age` 12 months, `Domain=<base>` when subdomains are on, same as `auth_token`), read in the root layout and passed to Providers. **(B)** localStorage, the existing `useLocationConsent` pattern.
   - Recommendation: A. One choice then covers the apex and every Organization subdomain. The server can render the banner and the map without a flash or layout shift after hydration. It costs nothing extra because `layout.tsx` already reads cookies. B is the simpler pattern, but it asks again on each subdomain and the banner pops in after hydration.

### Important
1. **Consent categories**. Options: **(A) "Niezbędne" (always on) plus one optional category "Mapy i treści zewnętrzne (Google)"**; (B) OLX-style categories such as analityczne and marketingowe. Default: A. We have no analytics or marketing cookies, and empty categories would mislead users and contradict `/privacy`.
2. **Google sign-in (GIS)**. Options: **(A) treat it as necessary and disclose it on `/cookies`.** The script loads only on login/register screens, which the user opened in order to sign in. (B) Gate it: show our own "Zaloguj przez Google" button that loads GIS on click. Default: A. B adds a second click to sign-in and changes the tested `useGoogleSignIn` flow.
3. **Place form (Maps JS API, Places)**. Options: **(A) treat typing and "Wskaż na mapie" as user-initiated and not gated, but without consent do not open the map automatically for an existing pin in `PlaceEditView`; show the "Wskaż na mapie" button instead**; (B) gate all place-form Google calls behind consent; (C) leave it as it is. Default: A, a one-line change in `LocationAddForm` that keeps forms usable.
4. **Versioning and expiry**. Options: **(A) store a version and a date; ask again after 12 months or when the consent version is raised**; (B) never expire. Default: A, the common practice in the EU (CNIL suggests 6-13 months).
5. **Banner scope**. Options: **(A) mount in `PublicLayout`, covering the public and panel routes, not `admin/*` or `(standalone)` OAuth2**; (B) global in `providers.tsx`. Default: A. Admin and OAuth2 pages embed no maps, and the banner would block the OAuth2 consent screen.
6. **Map placeholder behaviour**. Options: **(A) a "Pokaż mapę" button that loads this one map only, plus a link "Zawsze pokazuj mapy" that saves consent; the "Otwórz w Mapach" link stays**; (B) "Pokaż mapę" also saves consent for good. Default: A, the usual separation between a one-off action and consent.
7. **Where to reopen the settings**. Options: **(A) a footer button "Ustawienia cookies" plus a control on `/cookies`**; (B) also a row in Konto → Ustawienia (`AccountView.test.tsx` checks the row order). Default: A. It reaches everyone, anonymous visitors included, and keeps the change small.
8. **PrivacyView**. Options: **(A) add one sentence with a link to `/cookies` in sections 3 and 6, keeping exactly 8 h2 so the test does not change**; (B) a new privacy section about cookies. Default: A.
9. **Pomoc format**. Options: **(A) a static FAQ: topic sections, native `<details>`/`<summary>`, a table of contents with anchors, contact as a placeholder `[E-MAIL]`, no search, no contact form**; (B) a client-side search filter over the questions. Default: A. The page stays server-rendered with no JS, and about 30 questions do not need search.
10. **Font loading**. Options: **(A) `next/font/google` (download at build time, CSS variables)**; (B) `next/font/local` with woff2 files committed to the repo. Default: A, with no binaries in the repo. Note that the Docker build then needs network access to Google.
11. **Launch gate**. Options: **(A) add a step to the runbook in `architecture.md`: fill the placeholders on Regulamin, Pomoc and `/cookies` and have a lawyer review them before production, plus the slug-collision query for `pomoc`, `regulamin` and `cookies`**; (B) docs only. Default: A.

## Recommendations
- Put a pure consent module in `features/consent/consentStore.ts`: parse, serialize, version, `subscribe` (module listeners plus the `storage` event in case B is chosen). Add a hook built on `useSyncExternalStore` whose server snapshot comes from the initial value read in the layout. Add `CookieBanner.tsx` and a `CookieSettingsSheet` (`ModalSheet`, `useRegisterOpenSheet`). The banner should not be an `aria-modal`, so the page stays usable. Place it above `BottomNav` and below z-60.
- Give the three views one shared style module, or copy `PrivacyView`. Add path constants `HELP_PATH`, `TERMS_OF_SERVICE_PATH` (do not confuse it with `terms` = meeting dates) and `COOKIES_PATH`. Do **not** add them to `PROTECTED_PREFIXES`.
- Tests: the consent store (malformed value, version mismatch, expiry), the banner (shown, hidden, keyboard, SSR) and the map gate. Update `routeManifest` INVENTORY, `PublicLayout` (footer links and notices), `ssrSafety` (3 pages and the banner) and the reserved-slug tests on both stacks. Keep the analytics "no storage" tests green.

## Risk Assessment
- **Complexity Risk**: Low. Every piece follows an existing pattern.
- **Integration Risk**: Medium. The banner is a global client UI: hydration, z-index with `BottomNav` and `PendingActionsHost`, focus. The font switch touches the whole look of the site.
- **Regression Risk**: Low-Medium. Many exact guard tests (routes, slugs, footer, SSR) will break by design and must be updated. Legal text that does not match real behaviour is a content risk, not a code risk.
