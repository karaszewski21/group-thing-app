# Specification: Pomoc, Regulamin, Polityka cookies i okno zgody

## TL;DR
- Add three public server pages: `/pomoc` (FAQ by topic), `/regulamin` (draft terms) and `/cookies` (real cookie and storage inventory, incl. the carousel's `recently_viewed`). Their copy is fixed in `content-*.md` next to this spec.
- Add an OLX-style consent box ("Akceptuję / Odrzuć / Ustawienia") with a settings sheet of three categories: Niezbędne (locked), Mapy i treści zewnętrzne (Google), Funkcjonalne (ostatnio oglądane rzeczy). The choice lives in a domain-wide `gooo_consent` cookie read by the server, so the box never flashes. Maps get a click-to-load placeholder; `recently_viewed` is written only with functional consent and deleted on withdrawal.
- `/account` opens for guests with an "Informacje" section at the bottom. `SiteFooter` is removed. Sign-up notices mention the Regulamin. Fonts move to `next/font`. `pomoc`, `regulamin` and `cookies` become reserved slugs. This task creates `lib/documentCookie.ts`, and it ships in the same release as the carousel task.

## Key Decisions
- Consent is kept in a `gooo_consent` cookie (`<version>.<maps 0|1>.<functional 0|1>.<YYYY-MM-DD UTC>`, `Path=/`, `SameSite=Lax`, `Secure` on https, not HttpOnly, Max-Age 365 days, `Domain=<base>` with subdomains on). The root layout parses it and passes it in as the server snapshot. localStorage was rejected because it is per origin and would ask again on every Organization subdomain.
- There are three categories: "Niezbędne" (locked on), "Mapy i treści zewnętrzne (Google)" and "Funkcjonalne" (the carousel's `recently_viewed`, user decision after the audit). Both optional ones start off and are never pre-ticked. `CONSENT_VERSION` stays `1`: nothing is released yet (demo code, no back-compat).
- Google sign-in and the place-form autocomplete are not gated (user decision). The Google script loads as soon as the login or register screen, or the in-page sign-in sheet, is shown, not only on click. The legal copy says so (audit M4).
- **Release order with the carousel task (`2026-12-16-ostatnio-ogladane-karuzela`): both ship in the same release (one web image).** This task's code may be merged first, but it is not deployed to production without the carousel. Why: `/cookies` must name a concrete cookie with its real lifetime and purpose. Any wording that stays true whether or not the carousel is live would be vague ("we may remember…"), and conditional wording is not allowed. The carousel cannot ship first because it needs this task's consent API. The runbook makes this a release gate (R23).
- `lib/documentCookie.ts` is created by this task (`sharedCookieDomain`, a named-cookie writer and expirers, moved out of `auth/session.ts`). The carousel uses it instead of exporting `sharedCookieDomain` from `auth/session.ts`. A coordination note is appended to the carousel spec.
- The box is mounted in `PublicLayout` (public and panel pages), not in admin or the OAuth2 consent page. It is non-modal (`role="region"`, z-30, between `BottomNav` z-20 and `ModalSheet` z-[60]) and centred without CSS transforms. The settings sheet renders as a sibling outside the box, never inside it. The box registers as an open sheet so that `PendingActionsHost` waits for it.
- The guest `/account` is a new `PanelGate` branch (the `/add` pattern), not a route move. `PROTECTED_PREFIXES` changes `"/account"` → `"/account/"`.
- The copy is inline JSX in the view components (the `PrivacyView` pattern). The shared `CARD`/`HEADING`/`TEXT`/`LIST` constants move to `features/legal/legalStyles.ts`. The Konto section-label constants move to `features/account/accountStyles.ts`.
- Fonts come from `next/font/google` (downloaded at build time) as CSS variables on `<html>`. `globals.css` and `theme/system.ts` refer to those variables.

## Open Questions / Risks
- The Regulamin, Pomoc and `/cookies` texts are drafts with `[PLACEHOLDERS]`. They are not legal advice. A lawyer reviews them and the owner fills the placeholders before launch (runbook step). The drafted values to confirm are the minimum age of 16, complaint replies within 14 days and change notice 14 days ahead. The former Regulamin 6.5 (reversing points) was removed: the ledger has no mechanism for it (audit L8). An anti-abuse clause needs a correction mechanism first.
- The release gate couples two tasks: if the carousel slips, this task waits with it.
- Until a choice is made, the box covers the bottom of the page content (OLX pattern), including the bottom of the phone-full-screen forms (`/add/term`, `/add/event`), where it sits at the bottom edge. It never covers `BottomNav`. Because it counts as an open sheet, a logged-in user who ignores the box gets no `PendingActionsHost` prompts (hand-over confirmations) until they decide (audit L7, accepted).
- A tab on another subdomain picks up a consent change when it regains focus (`visibilitychange`), not instantly. Same-origin tabs update instantly (`BroadcastChannel`).
- Every existing test that renders `PublicLayout` in jsdom now also renders the box, because no cookie is set. Assertions that collide with it must seed a consent cookie or scope their queries; `PublicLayout.test.tsx:221` ("mounts the pending-actions host") must seed one.
- The guest `/account` renders client-only (the panel's `ClientOnly`), so there is a brief blank before hydration, the same as `/add` today.
- `next build` (Dockerfile line 36) needs outbound HTTPS to Google Fonts. Site visitors no longer contact Google.
- Proof of consent is the cookie's version and date only; there is no server log (out of scope). Mention it to the lawyer.

## Goal
Give gooo the legal and help pages users expect: Pomoc, Regulamin and a cookie policy. Load third-party Google Maps content and remember recently viewed items only with real, changeable consent, and remove the last request to Google on every page view (fonts).

## User Stories
- As a first-time visitor, I want to accept or reject optional cookies with one equally easy click, so that I control what third parties learn about me and what my browser remembers.
- As a visitor, I want to see a map anyway (once) or always, so that the place is clear without changing my settings elsewhere.
- As a user (logged in or not), I want Pomoc, Regulamin, Polityka prywatności, Polityka cookies and my cookie settings in one place (Konto → Informacje), so that I can find them and withdraw consent at any time.
- As a new user, I want to know which rules I accept when I create an account, by e-mail or through Google.
- As an Organization owner, I want my subdomain visitors to be asked once for the whole gooo domain, not again on my subdomain.
- As the owner, I want a launch checklist (placeholders, lawyer review, slug collisions, release order), so that the drafts never go live unfinished or untrue.

## Core Requirements

### Pages
- **R1 `/pomoc`**: `app/(public)/pomoc/page.tsx` is a server page with `metadata` (title "Pomoc – gooo", description "Najczęstsze pytania o gooo i odpowiedzi.") that renders `features/legal/HelpView.tsx`. The copy, topics, anchors and `<details>` structure are binding in `content-pomoc.md` (9 topics, 34 questions, chips TOC `<nav aria-label="Tematy">`). The page uses no client JS.
- **R2 `/regulamin`**: `app/(public)/regulamin/page.tsx` (title "Regulamin – gooo", description "Zasady korzystania z gooo.") renders `features/legal/TermsOfServiceView.tsx`. The copy and the 14 sections with TOC anchors `#regulamin-1…14` are binding in `content-regulamin.md`.
- **R3 `/cookies`**: `app/(public)/cookies/page.tsx` (title "Polityka cookies – gooo", description "Co zapisujemy na Twoim urządzeniu i po co.") renders the server `features/legal/CookiePolicyView.tsx` with the client `CookieSettingsCard` in section 1. The copy, tables and 9 sections (incl. "4. Funkcjonalne pliki cookie" with `recently_viewed`) are binding in `content-cookies.md`.
- **R4 Layout and links**: all three use the PrivacyView layout (`article max-w-130`, serif `h1` 28px, CARD sections `aria-labelledby`). Every `section[id]` that is an anchor target gets `scroll-mt-20`, so a chip or table-of-contents jump does not hide its heading under the sticky `PublicLayout` header (audit L5). Internal links use `Link` from `routing/navigation` with the new constants `HELP_PATH = "/pomoc"`, `TERMS_OF_SERVICE_PATH = "/regulamin"` and `COOKIES_PATH = "/cookies"` in `routing/paths.ts` (not `/terms`, which holds the meeting dates). None of them is in `PROTECTED_PREFIXES`. Bracketed placeholders stay verbatim.

### Consent
- **R5 Cookie format and validity**: `gooo_consent` = `<version>.<maps 0|1>.<functional 0|1>.<YYYY-MM-DD>`. `CONSENT_VERSION = 1`. The date is written in UTC (`toISOString().slice(0, 10)`). The value is valid only when it has exactly four parts, parses, its version equals `CONSENT_VERSION` and its date is a calendar date no later than tomorrow (UTC) by the reader's clock. There is no age check: `Max-Age` (365 days) handles expiry. Anything else, incl. the old three-part shape, is "undecided", so the box shows again. Raising `CONSENT_VERSION` asks everyone again. The pure module `features/consent/consentCookie.ts` also exports `RECENTLY_VIEWED_COOKIE = "recently_viewed"`, the one cookie of the Funkcjonalne category.
- **R6 Writing and the shared cookie helper**:
  - New `lib/documentCookie.ts` holds `sharedCookieDomain()`, `writeDocumentCookie(name, value, maxAgeSeconds, domain)` and `expireDocumentCookie(name)` (expires the host-only copy and the domain copy: the shared domain, or the parsed apex as `clearSession` does today), moved from `auth/session.ts:80-94`. `auth/session.ts` keeps its behaviour and uses them (`setSession`, `clearSession`, `reconcileSession` unchanged from the outside).
  - `gooo_consent` is written only on a user action (Akceptuję, Odrzuć, Zapisz wybór, Akceptuj wszystkie, Zawsze pokazuj mapy), never on load. `Path=/; SameSite=Lax`, `Secure` on https, not HttpOnly, `Domain=<base host>` when Organization subdomains are on. A host-only copy is expired first, exactly as `setSession` does. Logout does not touch it: the choice belongs to the browser, not the account.
- **R7 Server read, no flash, API**: `app/layout.tsx` reads `(await cookies()).get("gooo_consent")` with the `auth_token` read (line 15), parses it into `ConsentState` and passes `initialConsent` to `Providers`, which provides it through a context created as `createContext<ConsentState>("undecided")`, so renders without `Providers` (`ssrSafety` `renderOnServer`, `AccountView`/`PublicLayout` tests) see "undecided" (audit L2). `ConsentState` is a primitive: `"undecided"` or a two-digit code `<maps><functional>` (`"00"`, `"10"`, `"01"`, `"11"`), so snapshots compare by value.
  - `features/consent/consentStore.ts`: `readConsent()`, `subscribeConsent(listener)` (returns an unsubscribe), `saveConsent({ maps, functional })` and the non-hook reader `hasFunctionalConsent(): boolean` (false on the server and while undecided), for non-React code such as the carousel's cookie store.
  - `useCookieConsent()` is `useSyncExternalStore(subscribeConsent, readConsent, () => initialConsent)` and returns `{ decided, maps, functional, save({ maps, functional }) }`.
- **R8 Live sync and withdrawal**: a save notifies the same-page subscribers at once (every map, meta line and carousel listener updates), other same-origin tabs through `BroadcastChannel("gooo_consent")` (guarded when it does not exist), and any tab, including other subdomains, re-reads on `visibilitychange`. Withdrawing maps consent replaces consent-shown maps with the placeholder. Any save with `functional: false` (Odrzuć, Zapisz wybór with the switch off) calls `expireDocumentCookie(RECENTLY_VIEWED_COOKIE)` before notifying, so an existing list is deleted at once.
- **R9 Consent box**: `CookieConsentBox` is mounted in `PublicLayout` after `BottomNav`. It renders only while undecided, on the server too (from R7). It is non-modal: `role="region"` labelled by its `h2`. Binding copy (`screen:consent-box`, text amended):
  - `h2`: "🍪 Dbamy o Twoją prywatność" (emoji in `<span aria-hidden="true">`).
  - Text: "Pliki cookie niezbędne do działania gooo (np. do logowania) zapisujemy zawsze. Za Twoją zgodą pokażemy też **mapy Google**, które mogą zapisywać własne pliki cookie, i zapamiętamy **ostatnio oglądane rzeczy**, żeby pokazać je na stronie Start. Szczegóły w Polityce cookies." with "Polityce cookies" a link → `/cookies`.
  - **Akceptuję** (maps on, functional on) and **Odrzuć** (both off), the same size side by side, and a full-width soft **Ustawienia** (`aria-haspopup="dialog"`) that opens the settings sheet.
  - Placement: fixed, z-30, `inset-x-2.5`, about 10px above `BottomNav` on a phone and above the floating pill from `md`, centred with `md:mx-auto md:max-w-140` (no `translate` or other transform, so a fixed descendant would not be trapped). At the bottom edge on the phone-full-screen paths where `BottomNav` is hidden below 900px. All controls are `min-h-11` with the focus ring. While mounted it calls `useRegisterOpenSheet(true)`.
  - The component keeps `sheetOpen` state and renders `CookieSettingsSheet` as a sibling **outside** the region element (a fragment), never inside it (audit M2). A decision taken in the sheet unmounts the box and the sheet together; `ModalSheet` then returns focus to `main[tabindex=-1]`, which is the intended behaviour.
- **R10 Settings sheet**: `CookieSettingsSheet({ onClose })` on `ModalSheet` (focus trap, Esc, focus return, open-sheet registration). Title "Ustawienia plików cookie", **no `subtitle` prop** (it truncates); the first element of the body is a wrapping `<p className="text-sm text-ink-soft">` "Wybierz, na co się zgadzasz. Zmienisz to w każdej chwili w Konto → Informacje." (audit M1). Three category rows (name, description, switch), same row pattern:
  - **Niezbędne**: "Logowanie (`auth_token`), bezpieczne logowanie przez Google, zapamiętanie tego wyboru. Bez nich serwis nie działa." The switch is `role="switch" aria-checked="true" aria-disabled="true"` with an sr-only "Zawsze włączone" and does nothing.
  - **Mapy i treści zewnętrzne (Google)**: "Mapy Google przy rzeczach, terminach i wydarzeniach. Google może zapisywać własne pliki cookie." A `<button type="button" role="switch" aria-checked>` whose initial value is the current `maps` (off while undecided).
  - **Funkcjonalne**: "Zapamiętanie ostatnio oglądanych rzeczy (plik `recently_viewed`, do 90 dni), żeby pokazać je na stronie Start." A switch like the maps one, initial value the current `functional` (off while undecided).

  Buttons: **Zapisz wybór** saves both switches and **Akceptuj wszystkie** saves both on. Both close the sheet. ✕/Esc/scrim close it without saving. A link "Polityka cookies" → `/cookies` sits at the bottom. The same component is opened from the box, Konto → Informacje and `/cookies`.
- **R11 Map placeholder**: `PlaceMapEmbed` keeps returning null without a Maps key. With maps consent, or after "Pokaż mapę", it renders today's iframe unchanged. Otherwise it renders the `component:map-placeholder` box in the iframe's slot (`mt-2.5`, `min-h-44`, `rounded-xl`, dashed `border-line-strong`, striped cream background, content centred and compact enough to fit 176px at 360px width): 🗺️ (`aria-hidden`), "Mapa Google jest ukryta", "Po wczytaniu Google może zapisać pliki cookie na Twoim urządzeniu.", the primary button **Pokaż mapę** (reveals only this map for the component's lifetime, then focuses the iframe) and the link-styled button **Zawsze pokazuj mapy** (`save({ maps: true, functional })`, keeping the current functional choice, so every map on the page loads). The "Otwórz w Mapach" link in `PlaceDetails` is unchanged. The placeholder has `role="group"` with `aria-label` equal to the iframe title ("Mapa: {miejscowość}").
- **R12 Place form**: in `LocationAddForm.tsx:317`, `showMap` becomes `mapAllowed && (mapRequested || (pin !== null && maps))`. Without maps consent: an existing pin (`PlaceEditView`) shows the "Wskaż na mapie" button instead of loading the map, and picking an address from the autocomplete suggestions (`LocationAddForm.tsx:232` sets `pin`) no longer opens the map by itself, as it does today (audit L4). Typing in the address field and clicking "Wskaż na mapie" stay ungated.

### Konto
- **R13 Guest Konto**: `PROTECTED_PREFIXES` replaces `"/account"` with `"/account/"`, so `/account` is public and any future sub-path stays protected. `PanelGate` gets a branch before `AuthGuard`: `!token && pathname === viewPath("account")` renders `PhoneFrame` + `GuestAccountView` (the same frame as the `/add` branch). `GuestAccountView` makes no API calls. Copy from `screen:account-guest`: `h1` "Konto", then a `bg-primary-soft` card with `h2` "Witaj w gooo!", "Zaloguj się, żeby oddawać i wymieniać rzeczy, zapisywać się na spotkania i pisać do innych." and two equal links, **Zaloguj się** → `authPath("login")` (primary) and **Załóż konto** → `authPath("register")`, then `AccountInfoSection`.
- **R14 Informacje section**: `AccountInfoSection` is a `<section aria-labelledby>` with the `h2` "Informacje" styled with `SECTION_LABEL`, which moves with `SECTION_HEADING` from `features/account/AccountView.tsx:29-30` into the new `features/account/accountStyles.ts` (component modules export only components; audit L1). Then a `ListCard` with the rows Pomoc → `/pomoc`, Regulamin → `/regulamin`, Polityka prywatności → `/privacy`, Polityka cookies → `/cookies` and Ustawienia plików cookie (`onClick` opens `CookieSettingsSheet`). `ListRowItem` gains two optional fields (audit L3): `icon` (❓, 📄, 🔒, 🍪, ⚙️), rendered before the label in `<span aria-hidden="true">` so names are announced without emoji, and `hasPopup: "dialog"`, rendered as `aria-haspopup="dialog"` on the button variant (set on the settings row). The settings row's meta follows the consent: "Nie wybrano" (undecided), "Tylko niezbędne" (`00`), "Tylko mapy" (`10`), "Tylko ostatnio oglądane" (`01`), "Wszystkie włączone" (`11`).
- **R15 Logged-in Konto**: `AccountView` is unchanged apart from importing the moved style constants and `AccountInfoSection` as the last block, under "Wyloguj się" (`screen:account-logged-in`).
- **R16 Konto tab comment**: the `BottomNav` doc comment ("every tab but Start is behind AuthGuard") is updated: Konto opens for guests too.

### Links, footer, privacy
- **R17 Footer removed**: delete `components/layout/SiteFooter.tsx` and its use in `PublicLayout.tsx:84`.
- **R18 Sign-up notices**:
  - `RegisterForm.tsx:84-90` becomes "Zakładając konto, akceptujesz **Regulamin** i znasz **Politykę prywatności**." with links to `/regulamin` and `/privacy`.
  - `SocialAuthButtons` shows "Logując się przez Google, akceptujesz **Regulamin** i znasz **Politykę prywatności**." (`text-xs text-ink-soft`, centred) between the status/alert line and the "lub emailem" divider whenever the Google button is shown, on both tabs, because a Google sign-in can create an account from either tab.
  - These links run a new optional `onNavigateAway` prop, passed from `AuthTabs` (as `LoginForm` already does), so `AuthSheet` closes on navigation.
- **R19 Apex links on subdomains**: no extra code. With the new slugs reserved, `resolveHref` sends the links to the apex and the proxy 301s these segments to it (`APEX_ONLY_SEGMENTS`).
- **R20 PrivacyView**: section 3 gets a new last `<li>`: "Pliki cookie i pamięć przeglądarki, których używamy do logowania, ustawień i — za Twoją zgodą — zapamiętania ostatnio oglądanych rzeczy, opisuje <Polityka cookies>." In section 6, the Google item becomes "Google — logowanie i mapy (mapy tylko za Twoją zgodą — zobacz <Polityka cookies>)." because fonts no longer come from Google. Both links go to `/cookies`. The 8 `h2` and every placeholder stay.

### Fonts and slugs
- **R21 Self-hosted fonts**: new `app/fonts.ts` uses `next/font/google`: `Figtree` (`subsets: ["latin", "latin-ext"]`, `display: "swap"`, `variable: "--font-figtree"`) and `Bricolage_Grotesque` (same subsets, `axes: ["opsz"]`, `variable: "--font-bricolage"`). `app/layout.tsx` drops the `<head>` with the three `fonts.googleapis.com`/`gstatic` tags (lines 19-26) and puts both `.variable` classes on `<html>`. `globals.css:63-64` becomes `--font-serif: var(--font-bricolage), "Segoe UI", system-ui, sans-serif` and `--font-sans: var(--font-figtree), …`. `theme/system.ts` lines 12, 16, 31 and 32 use the same `var(...)` stacks. No test imports `app/layout.tsx` or `app/fonts.ts`.
- **R22 Reserved slugs**: `pomoc`, `regulamin` and `cookies` are added to `routing/reservedSlugs.ts`, `routing/subdomains.ts` `SUBDOMAIN_RESERVED_LABELS` and backend `app/organizations/slugs.py` `RESERVED_SLUGS` (with a comment "Pomoc, Regulamin i Polityka cookies"), with tests on both stacks.

### Docs
- **R23 Docs and runbook**:
  - In `.maister/docs/project/architecture.md`: update the Privacy paragraph (line 668: no `SiteFooter`, links in Konto → Informacje), add a short "Legal pages and cookie consent" subsection (pages, `gooo_consent` format with the three categories, `CONSENT_VERSION` rule "raise it when categories or Google services change", `lib/documentCookie.ts`, the gated embed, `recently_viewed` behind functional consent and deleted on withdrawal, the rule "every cookie or storage key added later is listed in `/cookies` in the same change", the guest `/account`), and add a launch runbook:
    1. **Release gate**: this task and the carousel task (`2026-12-16-ostatnio-ogladane-karuzela`) are in the same web image. Do not deploy this task to production without the carousel.
    2. Read-only slug query `SELECT slug FROM organizations WHERE lower(slug) IN ('pomoc','regulamin','cookies');` must return no rows; otherwise that Organization gets a new slug first.
    3. The owner fills every placeholder in `TermsOfServiceView`, `HelpView` and `CookiePolicyView`, and confirms production runs the default session length (`JWT_EXPIRATION_MS` unset or 3600000; check the name's presence and value without printing other variables); otherwise the `auth_token` lifetime in `/cookies` changes.
    4. A lawyer reviews the Regulamin and Polityka cookies.
    5. Smoke test: the box shows on first visit; "Odrzuć" hides the maps and no `recently_viewed` cookie appears after opening an item; Konto → Informacje changes the choice; withdrawing functional consent deletes `recently_viewed`.
  - Update `tech-stack.md` (next/font, build-time network) and the `.maister/docs/INDEX.md` summaries.
  - Add Polish behaviour entries under `## Unreleased` in the root `CHANGELOG.md`.
- **R24 Functional category for the carousel**: the carousel task's cookie store writes `recently_viewed` only when `hasFunctionalConsent()` is true and re-reads on `subscribeConsent`, reads the name from `RECENTLY_VIEWED_COOKIE` and writes through `lib/documentCookie.ts`. This task delivers that API (R5-R8) and appends a "Coordination note" section to the end of `.maister/tasks/development/2026-12-16-ostatnio-ogladane-karuzela/implementation/spec.md` (done with this revision); no other change to the carousel spec.

## Visual Design
Mockups in `analysis/design-context/` are binding inputs: implementation-planner will attach `Visual References` to UI task groups. Fidelity: high (HTML mockups using the app's tokens). Layout, copy, field order and states follow them except for the deviations listed below.

| ID | Mockup | Requirements | Key elements |
|---|---|---|---|
| `screen:consent-box` | `mockups/okno-zgody-na-cookies-pierwsza-wizyta.html` | R9 | card radius 22px, `border-line-strong`, shadow, above BottomNav, z-30; Akceptuję + Odrzuć equal `flex-1`; Ustawienia full-width on `bg-cream`; link to the Polityka cookies |
| `screen:consent-settings` | `mockups/ustawienia-plik-w-cookie-modalsheet.html` | R10 | ModalSheet; category rows with switches (locked = 50% opacity primary); Zapisz wybór + Akceptuj wszystkie; Polityka cookies link |
| `component:map-placeholder` | `mockups/zast-pcze-pole-mapy-brak-zgody.html` | R11 | striped dashed box in the iframe slot; Pokaż mapę primary; Zawsze pokazuj mapy link; Otwórz w Mapach above, unchanged |
| `screen:account-guest` | `mockups/konto-go-niezalogowany.html` | R13, R14 | h1 Konto; mint welcome card with two buttons; Informacje |
| `screen:account-logged-in` | `mockups/konto-zalogowany.html` | R14, R15 | existing menu unchanged; Informacje under Wyloguj się |
| `component:info-section` | `mockups/konto-go-niezalogowany.html` | R14 | uppercase section label; ListCard with five rows; the last row's meta shows the consent summary |
| `screen:help` | `mockups/pomoc-pomoc.html` | R1 | lead with [E-MAIL]; chip TOC; one CARD per topic with `<details>` (▾/▴ marker, first open) |
| `screen:terms` | `mockups/regulamin-regulamin.html` | R2 | lead with the effective date; numbered TOC card; numbered CARD sections |
| `screen:cookie-policy` | `mockups/polityka-cookies-cookies.html` | R3 | "1. Twoje ustawienia" with status + button; tables with `<code>` names |

Deviations, all deliberate:
- **Settings sheet: a third "Funkcjonalne" row** with the same row pattern (name, description, switch) as the maps row; the mockup shows two categories (approved after the audit, H1).
- **Settings sheet: the intro sentence is the first body paragraph, wrapping,** not the `ModalSheet` subtitle, which truncates (audit M1). It looks like the mockup's wrapped subtitle.
- **Consent box text** no longer says "Używamy tylko niezbędnych plików cookie"; it names the maps and the recently viewed items (R9).
- **Consent box centring** uses margins, not a transform; the settings sheet opens outside the box (audit M2). No visual change.
- The "Ustawienia plików cookie" row keeps `ListCard`'s chevron (reuse over a one-off row); its meta is a summary of both optional categories instead of "Mapy: …". Row emoji are `aria-hidden` icons (visually the same).
- The help copy uses the app's mode label "Zamienię" (the mockup shows "Wymienię").
- The Regulamin drops the mockup's "pożyczania", following the user-confirmed scope.
- The `/cookies` page has 9 sections and shows two status lines in section 1, where the mockup shows an excerpt of 4 sections and one line.
- The guest buttons link to `/login` and `/login?mode=register` (the app's real `authPath`), not `?tab=`.

## Reusable Components

### Existing Code to Leverage
- `features/privacy/PrivacyView.tsx` + `app/(public)/privacy/page.tsx`: the page and view template (server page, `metadata`, static JSX, CARD sections). Test template: `test/PrivacyView.test.tsx`.
- `features/points/AboutPointsView.tsx`: a static view using `Link` from the routing facade.
- `components/shared/ModalSheet.tsx`: the settings sheet (focus trap, Esc, focus return, open-sheet registration). Its `subtitle` is not used (it truncates).
- `components/shared/openSheets.ts` `useRegisterOpenSheet`: the box registers itself so `components/layout/pending/PendingActionsHost.tsx` (line 133, `openSheetCount > 0`) never stacks on it.
- `components/shared/appComponents.tsx` `ListCard` / `ListRowItem` (lines 461-500): the Informacje rows (`to` for links, `onClick` for the settings row, `meta` for the consent summary), extended with optional `icon` and `hasPopup`.
- `components/shared/uiStyles.ts` `BTN_PRIMARY`, `BTN_GHOST`: box, sheet, placeholder and card buttons.
- `components/shared/PhoneFrame.tsx` + the `PanelGate` `/add` guest branch (`features/panel/PanelGate.tsx:27-35`): the guest Konto frame.
- `auth/session.ts` `sharedCookieDomain()`/`writeCookie()`/`expireHostOnlyCookie()` and the domain expiry in `clearSession` (lines 80-111): moved to `lib/documentCookie.ts` with a cookie name parameter and reused for `gooo_consent` and `recently_viewed`.
- `features/account/AccountView.tsx:29-30` `SECTION_HEADING`/`SECTION_LABEL`: moved to `accountStyles.ts` and reused.
- `app/layout.tsx:15` server cookie read and `app/providers.tsx` `PublicHostContext.Provider` pattern: initial consent from the server.
- `lib/useClientValue.ts` / `useSyncExternalStore` with `getServerSnapshot`: the consent hook. `useClientValue` itself cannot be used because it never re-subscribes.
- `routing/navigation.tsx` `Link` + `routing/subdomains.ts` `resolveHref`/`APEX_ONLY_SEGMENTS`: apex links from subdomains with no new code.
- `auth/authPaths.ts` `authPath`: the guest login/register links.
- `components/shared/PlaceCard.tsx` `PlaceDetails`: unchanged caller of the gated `PlaceMapEmbed`.
- Reserved-slug pattern for `privacy`: `reservedSlugs.ts`, `subdomains.ts`, `slugs.py:55-56` and their tests.

### New Components Required
| New | Why existing code does not cover it |
|---|---|
| `features/legal/HelpView.tsx`, `TermsOfServiceView.tsx`, `CookiePolicyView.tsx` + three `page.tsx` | new content; same pattern as PrivacyView |
| `features/legal/legalStyles.ts` | 4 views would otherwise copy the same 4 class constants. `PrivacyView` imports them too |
| `features/account/accountStyles.ts` | the section-label constants are module-private in a component file, and a component module may export only components |
| `features/consent/consentCookie.ts` | a pure, server-safe parse/format (+ `RECENTLY_VIEWED_COOKIE`) used by the root layout, the store and the carousel; nothing parses a versioned consent today |
| `features/consent/consentStore.ts` | browser read/subscribe/save and `hasFunctionalConsent()`. `useLocationConsent` is localStorage-only and has no subscription |
| `features/consent/useCookieConsent.ts` | the hook plus the initial-value context (in a `.ts`, components-only rule) |
| `features/consent/CookieConsentBox.tsx`, `CookieSettingsSheet.tsx`, `CookieSettingsCard.tsx` | new UI. `VerifyEmailBanner` is inline and specific to Home |
| `features/account/GuestAccountView.tsx`, `AccountInfoSection.tsx` | the guest variant must not call AccountView's authenticated hooks; the section is shared by both variants |
| `lib/documentCookie.ts` | lets `gooo_consent` and `recently_viewed` reuse the session's domain rule instead of duplicating it; one owner for both tasks |
| `app/fonts.ts` | the next/font declarations, kept out of anything a test imports |

## Technical Approach
- **Data flow**: request → `app/layout.tsx` parses `gooo_consent` (UTC "today" on the server) → `Providers initialConsent` → context (default "undecided") → `useCookieConsent` (server snapshot = context; client snapshot = `readConsent()` from `document.cookie`, a primitive `ConsentState`, so there is no caching issue and hydration matches) → box, sheet, placeholders, meta lines and the `/cookies` card. A save writes the cookie, expires `recently_viewed` when functional is off, notifies the module listeners and posts to the BroadcastChannel. Non-React readers (the carousel store) use `hasFunctionalConsent()` and `subscribeConsent`.
- **Date skew**: the client writes a UTC date and both sides accept up to tomorrow, so a visitor just after midnight Warsaw time, or with a clock up to a day ahead, is "decided" on both the server and the client and the box does not flash.
- **Module rules**: `consentCookie.ts` uses no browser globals (the server imports it). `consentStore.ts` and `documentCookie.ts` touch `document`/`window`/`BroadcastChannel` only inside functions, never at import. Component files export only components. `PlaceMapEmbed.tsx` becomes `"use client"` because it now uses a hook.
- **Coordination of layers**: the box (z-30) sits above `BottomNav` and the header (both z-20) and below the ModalSheet overlay (z-[60]). The sheet is rendered outside the box's element, so its fixed overlay covers the viewport and is not inside the box's region or stacking context. `useRegisterOpenSheet(true)` holds the pending-actions prompt back until a decision.
- **Panel gate**: the guest `/account` is reached through the proxy (now public) → `(panel)` `ClientOnly` → `PanelGate` guest branch. Logged-in `/account` is unchanged (`AuthGuard` → `AppPage`).
- **Tests on the routing guards**: `routeManifest.test.ts` adds `/pomoc`, `/regulamin` and `/cookies` to `INVENTORY` (line 98) and the path-constant list (around line 191), and changes "opens only /add of the panel to guests" (line 213) to expect `["/account", "/add"]` and `viewPath("account")` in `PanelGate`.

## Implementation Guidance

### Testing Approach
- 2-8 focused tests per implementation step group. Test verification runs only the new and changed tests, not the entire suite.
- **Consent core** (`test/consentCookie.test.ts`, `test/consentStore.test.ts`, `test/documentCookie.test.ts`): parse valid four-part values for all four codes; malformed, three-part, old version → undecided; a date of tomorrow (UTC) is valid, the day after is not; an old date stays valid (no age check); format writes a UTC date; save writes `Path=/`, `Max-Age`, `SameSite=Lax` and `Domain` when subdomains are on; a save with `functional: false` expires `recently_viewed` (host-only and domain copies) and one with `true` leaves it; `hasFunctionalConsent()` is false while undecided and true for `01`/`11`; `subscribeConsent` listeners are notified; nothing is written on import. The existing session tests stay green after the move to `documentCookie.ts`.
- **Consent UI** (`test/CookieConsentBox.test.tsx`, `test/CookieSettingsSheet.test.tsx`): the box shows when undecided (also with no provider) and is hidden when decided; its text no longer contains "tylko niezbędnych"; Akceptuję saves both on, Odrzuć both off, and both hide it; Ustawienia (`aria-haspopup="dialog"`) opens the sheet, which is not a descendant of the `region`; the sheet's intro sentence is visible in full in a non-truncated paragraph; three rows, the locked one `aria-disabled`; Zapisz wybór respects both switches; Akceptuj wszystkie turns both on; Esc closes without a decision; the box raises the open-sheet count.
- **Map gate** (`test/PlaceMapEmbed.test.tsx`, `LocationAddForm` cases): placeholder without consent; "Pokaż mapę" loads one map only; "Zawsze pokazuj mapy" loads every map on the page and keeps the functional choice; with consent the iframe renders at once; no key → nothing; an existing pin without consent shows "Wskaż na mapie" and no map; picking an autocomplete suggestion without consent sets the place but opens no map, and with consent it does.
- **Konto** (`test/GuestAccountView.test.tsx`, `test/AccountView.test.tsx`, `routeManifest`): the guest variant renders with mocked API modules that are never called; login/register hrefs; Informacje rows have accessible names without emoji ("Pomoc", …) and correct hrefs; the settings row has `aria-haspopup="dialog"` and a meta that follows consent (at least "Nie wybrano" and "Wszystkie włączone"); logged-in Informacje after the logout button; proxy `/account` is `next` for guests and `/account/x` still redirects.
- **Pages** (`test/HelpView.test.tsx`, `test/TermsOfServiceView.test.tsx`, `test/CookiePolicyView.test.tsx`, `ssrSafety.test.tsx`): `h1`, `h2` counts (9/14/9 + TOC), TOC anchors resolve to ids that carry `scroll-mt-20`, placeholders present, `/cookies` lists `recently_viewed`; SSR renders all three pages without fetch, and the box renders on the server for an undecided visitor.
- **Links and guards** (`PublicLayout.test.tsx` incl. seeding a consent cookie in the pending-actions test at line 221, `EventPage.test.tsx`, `PrivacyView.test.tsx`, `reservedSlugs.test.ts`, `subdomains.test.ts`, backend `tests/test_organizations.py:124-127`): no `contentinfo`; the RegisterForm and Google notices link to `/regulamin` and `/privacy`; PrivacyView links `/cookies` twice; slugs reserved on both stacks and `hasSubdomain` is false.
- `PageViewTracker.test.tsx` and `visit.test.ts` stay unchanged and green: analytics still writes no storage.
- Commands: `npx vitest run <files>`, `npm run typecheck`, `npx eslint <files>` in `src/frontend`; `uv run --no-sync python -m pytest tests/test_organizations.py` in `src/backend`.

### Standards Compliance
- `standards/frontend/components.md`: thin route files over `src/features/`; component modules export only components (style constants in `.ts` modules); the routing facade only; server-safe rendering with `getServerSnapshot`; the guest/logged-in split as a `PanelGate` branch.
- `standards/frontend/accessibility.md`: the ModalSheet focus trap/Esc/return; switches with `role="switch"`/`aria-checked`; the locked switch `aria-disabled` with an explanation; `aria-haspopup="dialog"` on sheet openers; decorative emoji `aria-hidden`; `sr-only` spacing; heading order; 44px targets; the box non-modal and labelled.
- `standards/frontend/css.md`, `responsive.md`: tokens only (`border-line`, `bg-primary-soft`, `text-ink-soft`); mobile-first; table overflow wrapper; `scroll-mt-20` on anchor targets.
- `standards/frontend/data-fetching.md`: no queries added. Consent is local state through `useSyncExternalStore`, not TanStack Query.
- `standards/frontend/frontend-testing.md`: explicit vitest imports, `renderWithRoute`, `vi.mock` factories, test files in `src/test/`.
- `standards/global/minimal-implementation.md`: no analytics or marketing categories, no consent storage in the backend, no help search; the functional category has exactly one cookie.
- `standards/backend/*` (slugs only): `RESERVED_SLUGS` kept in sync; `standards/testing/backend-testing.md` naming.
- `CLAUDE.md` secrets rule: env var names only (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `APP_PUBLIC_BASE_URL`, `JWT_EXPIRATION_MS`); no values of secrets in docs or tests.

## Out of Scope
- Storing Regulamin acceptance in the database, a checkbox or a migration.
- Help search, a contact form, an in-app account deletion.
- Consent categories for analytics or marketing; gating the cookieless statistics beacon.
- Gating Google sign-in (GIS) or the place-form autocomplete; loading GIS only on click (possible follow-up).
- The carousel itself (`recently_viewed` writing, reading and UI belong to the carousel task).
- A points correction mechanism and the matching Regulamin clause.
- The consent box on `admin/*` and the `(standalone)` OAuth2 consent page; plugin iframes.
- Server-side logging of consent decisions.
- Final legal wording: the drafts need a lawyer.

## Success Criteria
- A first-time visitor sees the box on the first server-rendered HTML, with no flash (also around midnight Warsaw time). After any choice it never reappears on the apex or any Organization subdomain for 12 months or until `CONSENT_VERSION` changes.
- With "Odrzuć", no request goes to `google.com/maps/embed` on item, term or event pages until "Pokaż mapę" or "Zawsze pokazuj mapy", and no `recently_viewed` cookie is written. With "Akceptuję", maps load as today and the carousel may record views.
- Withdrawing functional consent deletes `recently_viewed` at once.
- No page view requests `fonts.googleapis.com` or `fonts.gstatic.com`. Text renders in Figtree/Bricolage Grotesque served from the app origin.
- A guest can open Konto from the bottom bar, reach all four documents and change the cookie settings without logging in. A logged-in user sees the same section under "Wyloguj się".
- `/pomoc`, `/regulamin` and `/cookies` render on the server for guests and sessions, and are reserved on both stacks.
- Every requirement R1-R24 has at least one passing test or doc change. The frontend and backend guard tests pass, and typecheck and lint introduce no new errors (baseline: eslint 39, mypy 15, ruff 28).

## Appendices (binding copy)
- `implementation/content-regulamin.md`: Regulamin, 14 sections.
- `implementation/content-pomoc.md`: Pomoc, 9 topics, 34 Q&A.
- `implementation/content-cookies.md`: Polityka cookies, 9 sections, inventory tables, browser instructions.
- The consent box, settings sheet, placeholder and Konto copy is in R9-R14 above.
