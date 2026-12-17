# E2E Verification Report

## TL;DR
Verdict: **GO WITH CAVEATS**. 15 of 15 scenarios passed. 2 of them passed with small issues. There are no Critical or Major issues.
The consent box, the settings sheet, the map gate, `recently_viewed` gating and deletion, guest and logged-in Konto, the three legal pages, the sign-up notices and the self-hosted fonts all work as the spec says, on a phone (390×844) and on a desktop (1280×800).
Main finding (Minor): Google's sign-in script writes a first-party `g_state` cookie on the gooo domain. `/cookies` does not list it.

## Open Questions / Risks
- **Minor**: `g_state` (written by Google Identity Services on the login/register screen) is missing from the `/cookies` inventory, and the "search for google" deletion steps would not find it. The lawyer review should decide whether to list it (see 5.3).
- Not checked in the browser (see §8): Organization subdomains (`lvh.me`), the place form (R12) and the full-screen `/add/term` placement for logged-in users. Unit tests cover them.

## 1. Identifier
- **Task**: 2026-12-16-pomoc-regulamin-cookies
- **Task path**: C:\Users\karas\Desktop\swaptime\group-thing-app\.maister\tasks\development\2026-12-16-pomoc-regulamin-cookies
- **Spec**: C:\Users\karas\Desktop\swaptime\group-thing-app\.maister\tasks\development\2026-12-16-pomoc-regulamin-cookies\implementation\spec.md
- **Date**: 2026-12-16
- **Git ref**: 00298fa2 (main, uncommitted working tree with this task and the carousel task)
- **Tester**: e2e-test-verifier (maister)

## 2. Test Environment
| Field | Value |
|---|---|
| Base URL | http://localhost:5173 (next dev; backend through the dev rewrites; nginx not running) |
| Browser | Playwright MCP, Chromium |
| Viewport | 390×844 (phone, all scenarios); 1280×800 (one desktop check, 4.14) |
| Auth context | anonymous; one fresh account registered through the UI (`e2e.cookies.<timestamp>@example.com`) for 4.9 / 4.15 |
| Test data | live local dev database (existing E2E/demo terms, events and items) |

## 3. Executive Summary
**Verdict**: ⚠️ GO WITH CAVEATS

| Metric | Count |
|---|---|
| Scenarios planned | 15 |
| Scenarios executed | 15 |
| Passed | 15 |
| Failed | 0 |
| Blocked | 0 |
| Pass rate | 100% |
| Critical issues | 0 |
| Major issues | 0 |
| Minor issues | 1 |
| Cosmetic issues | 1 |

The feature works end to end in a real browser. The consent box is in the first server HTML for a new visitor, with no flash. Every choice writes `gooo_consent` in the exact `1.<maps>.<functional>.<UTC date>` format with `Path=/`, `SameSite=Lax`, not HttpOnly and 365 days. Invalid, three-part, old-version and too-far-future values bring the box back. No Google Maps request is made until the visitor consents or clicks "Pokaż mapę". `recently_viewed` is written only with functional consent and is deleted at once when that consent is withdrawn. A change in one tab updates maps in another tab. No font request goes to Google. The caveats: Google sign-in writes a first-party `g_state` cookie that `/cookies` does not list, and on a phone the box sits about 25px above the BottomNav bar, not about 10px.

## 4. Verification Scenarios

### 4.1 First visit: consent box on a phone — ⚠️ Passed with issues
- **User story / acceptance criterion**: first-time visitor story; R9, R7, R17; Success criterion 1
- **Preconditions**: new browser context with no cookies, 390×844, `/`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | GET `/` (raw HTML) | box in the server HTML | HTML contains "Dbamy o Twoją prywatność" | ✅ |
| 2 | Inspect the box | `role="region"` labelled by its h2, binding text, link to `/cookies` | region "🍪 Dbamy o Twoją prywatność", amended text naming maps and recently viewed items, "Polityce cookies" → `/cookies` | ✅ |
| 3 | Buttons | Akceptuję and Odrzuć the same size, full-width Ustawienia with `aria-haspopup="dialog"`, ≥44px | 156 / 157.6px wide, all 44px high, Ustawienia `aria-haspopup="dialog"` | ✅ |
| 4 | Stacking and position | z-30, no transform, above BottomNav (z-20) | `z-index:30`, `transform:none`, box bottom 748px, BottomNav top 773px | ⚠️ |
| 5 | Footer | no site footer | 0 `footer`/`contentinfo` | ✅ |

- **Issues observed**: 5.4 Cosmetic #1 (about 25px gap above BottomNav on a phone; exactly 10px on the desktop).
- **Evidence**: `screenshots/01-consent-box-first-visit.png`
- **Acceptance criteria checklist**:
  - [x] Box in the first server-rendered HTML
  - [x] Akceptuję / Odrzuć / Ustawienia, link to /cookies
  - [x] Non-modal region above BottomNav
  - [x] No site footer

### 4.2 Odrzuć writes the cookie and the box stays gone — ✅ Passed
- **User story / acceptance criterion**: R5, R6, R9
- **Preconditions**: state from 4.1

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Click Odrzuć | box disappears | region count 0 | ✅ |
| 2 | Read cookie | `gooo_consent=1.0.0.<UTC today>`, Path=/, Lax, not HttpOnly, 365 days | `1.0.0.2026-12-16`, `/`, Lax, httpOnly false, 365 days, host `localhost` (subdomains off) | ✅ |
| 3 | Reload | no box (server or client) | server HTML has no box, region count 0 | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/01-consent-box-first-visit.png` (state before the click)
- **Acceptance criteria checklist**:
  - [x] Cookie in the binding four-part format
  - [x] Box not shown after reload

### 4.3 Settings sheet from the box: Esc, ✕, Akceptuj wszystkie, focus — ✅ Passed
- **User story / acceptance criterion**: R9, R10
- **Preconditions**: no cookies, guest `/account`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Click Ustawienia in the box | sheet opens outside the region | dialog "Ustawienia plików cookie", 0 dialogs inside the region | ✅ |
| 2 | Inspect sheet | wrapping intro paragraph (no subtitle), 3 rows, locked switch on, others off | intro `<p class="… text-sm text-ink-soft">` in full; switches `true` (aria-disabled) / `false` / `false` | ✅ |
| 3 | Esc | closes, no cookie, focus back on Ustawienia, box stays | dialog gone, no `gooo_consent`, focus "Ustawienia", box present | ✅ |
| 4 | Reopen, ✕ (Zamknij) | closes, focus back | focus "Ustawienia" | ✅ |
| 5 | Reopen, Akceptuj wszystkie | `1.1.1.<date>`, box and sheet gone, focus on `main` | `1.1.1.2026-12-16`, both gone, focus `MAIN`, Konto meta "Wszystkie włączone" | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/02-settings-sheet-from-box.png`
- **Acceptance criteria checklist**:
  - [x] Sheet rendered as a sibling outside the region
  - [x] Esc / ✕ close without saving, focus returns
  - [x] Akceptuj wszystkie saves both on

### 4.4 Cookie validity rules (server and client) — ✅ Passed
- **User story / acceptance criterion**: R5, R7, Technical Approach "Date skew"
- **Preconditions**: `gooo_consent` seeded per case, GET `/account`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | `1.0.0.2026-12-16` | decided, "Tylko niezbędne" | no box (SSR/client), meta "Tylko niezbędne" | ✅ |
| 2 | Three-part `1.1.2026-12-16` | undecided | box in SSR and client, "Nie wybrano" | ✅ |
| 3 | Old version `0.1.1.2026-12-16` | undecided | box, "Nie wybrano" | ✅ |
| 4 | Garbage / invalid date `2026-02-31` | undecided, no crash | box, "Nie wybrano", HTTP 200 | ✅ |
| 5 | Tomorrow `2026-12-17` | valid | no box, "Wszystkie włączone" | ✅ |
| 6 | Day after `2026-12-18` | undecided | box, "Nie wybrano" | ✅ |
| 7 | Old date `2025-01-01` | still valid (no age check) | no box, "Tylko niezbędne" | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: DOM/HTML checks (no screenshot)
- **Acceptance criteria checklist**:
  - [x] Exactly four parts, current version, date ≤ tomorrow UTC
  - [x] Server and client agree (no flash)

### 4.5 Map placeholder and "Pokaż mapę" — ✅ Passed
- **User story / acceptance criterion**: map story; R11; Success criterion 2
- **Preconditions**: consent `00`; term page with a place (`/rodzinny-grajdolek/group/…/term/b1a2fc66…`); also 3 other term/event pages

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open 4 term/event pages | placeholder, no iframe, "Otwórz w Mapach" kept | 4/4 placeholder, 0 iframes, link present | ✅ |
| 2 | Network | no `google.com/maps` request | 0 requests | ✅ |
| 3 | Placeholder markup | `role="group"` "Mapa: {miejscowość}", min-h-44, dashed, striped, binding copy | "Mapa: Grudziądz", 190px high, classes and copy match | ✅ |
| 4 | Click Pokaż mapę | this map loads, iframe focused, consent unchanged | 1 iframe "Mapa: Grudziądz", focus on the iframe, cookie still `1.0.0…` | ✅ |
| 5 | Reload | placeholder again | placeholder 1, iframe 0 | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/04-map-placeholder-term.png`, `screenshots/05-map-shown-once.png`
- **Acceptance criteria checklist**:
  - [x] No Maps request without consent
  - [x] "Pokaż mapę" reveals one map for the component's lifetime

### 4.6 "Zawsze pokazuj mapy" keeps the functional choice — ✅ Passed
- **User story / acceptance criterion**: R11, R6
- **Preconditions**: consent `00`, then separately `01`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | From `00`, click Zawsze pokazuj mapy | `1.1.0.<date>`, map loads, stays after reload | `1.1.0.2026-12-16`, iframe 1, after reload iframe 1 and no placeholder | ✅ |
| 2 | From `01`, click Zawsze pokazuj mapy | `1.1.1.<date>` (functional kept) | `1.0.1…` → `1.1.1.2026-12-16`, iframe 1 | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: DOM/cookie checks
- **Acceptance criteria checklist**:
  - [x] Saves maps on without touching functional

### 4.7 `recently_viewed` only with functional consent, deleted on withdrawal — ✅ Passed
- **User story / acceptance criterion**: R8, R24; Success criteria 2 and 3
- **Preconditions**: fresh context

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Odrzuć, open 3 item pages | no `recently_viewed` | cookies: only `gooo_consent`; localStorage empty | ✅ |
| 2 | Fresh context, Akceptuję, open an item | `recently_viewed` written, map shown | `recently_viewed=<item id>`, 90 days; item map iframe 1 | ✅ |
| 3 | Konto → Ustawienia plików cookie, Funkcjonalne off, Zapisz wybór | `recently_viewed` deleted at once, meta "Tylko mapy" | cookies: only `gooo_consent=1.1.0…`; meta "Tylko mapy"; focus back on the row | ✅ |
| 4 | Locked Niezbędne switch clicked | nothing changes | still `aria-checked="true"` | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/07-settings-sheet-from-konto.png`
- **Acceptance criteria checklist**:
  - [x] No write without functional consent
  - [x] Withdrawal deletes the list at once

### 4.8 Guest Konto — ✅ Passed
- **User story / acceptance criterion**: Konto story; R13, R14
- **Preconditions**: guest; reached by the BottomNav "Konto" tab from `/`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Click Konto in BottomNav | `/account` opens for the guest (no login redirect) | URL `/account`, h1 "Konto" | ✅ |
| 2 | Welcome card | "Witaj w gooo!", Zaloguj się → `/login`, Załóż konto → `/login?mode=register`, equal widths | as expected (156 / 158px) | ✅ |
| 3 | Informacje section | region labelled "Informacje", 5 rows, names without emoji | Pomoc `/pomoc`, Regulamin `/regulamin`, Polityka prywatności `/privacy`, Polityka cookies `/cookies`, button "Ustawienia plików cookie" `aria-haspopup="dialog"`; accessible names without emoji | ✅ |
| 4 | Settings meta follows consent | Nie wybrano / Tylko niezbędne / Tylko mapy / Tylko ostatnio oglądane / Wszystkie włączone | all five seen (4.3, 4.4, 4.6, 4.7) | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/06-account-guest.png`
- **Acceptance criteria checklist**:
  - [x] Guest can open Konto without logging in
  - [x] Five Informacje rows with correct targets
  - [x] Meta reflects consent

### 4.9 Logged-in Konto — ✅ Passed
- **User story / acceptance criterion**: R15
- **Preconditions**: fresh account registered through `/login?mode=register`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Register | logged in, redirected | `/`, `auth_token` set | ✅ |
| 2 | Open `/account` | existing menu, Informacje last under Wyloguj się, no guest card | order: … USTAWIENIA, Powiadomienia e-mail, Wyloguj się, INFORMACJE, 5 rows; no "Witaj w gooo!" | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/14-account-logged-in.png`
- **Acceptance criteria checklist**:
  - [x] Informacje under "Wyloguj się"

### 4.10 Legal pages /pomoc, /regulamin, /cookies — ⚠️ Passed with issues
- **User story / acceptance criterion**: R1–R4, R3 inventory
- **Preconditions**: consent `00`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | `/pomoc` | title, description, h1, 9 topics, 34 `<details>` (first open), chip TOC `nav[aria-label=Tematy]` | "Pomoc – gooo", 9 h2/sections, 34 details, 1 open, 9 chips, server HTML has h1 | ✅ |
| 2 | `/regulamin` | 14 sections, TOC anchors `#regulamin-1…14` | 14 sections, 14 TOC links, all ids resolve | ✅ |
| 3 | `/cookies` | 9 sections, tables, `recently_viewed`, settings card | 9 sections, 3 tables, `recently_viewed` listed, card in section 1 | ✅ |
| 4 | Anchors carry `scroll-mt-20` | heading not under the sticky header | 0 broken; after a jump the h2 top is 101px, header bottom 73px (both pages) | ✅ |
| 5 | Layout | `max-w-130` article, placeholders verbatim | as expected; `[E-MAIL]`, `[DATA WEJŚCIA W ŻYCIE]` etc. present (release gate, expected) | ✅ |
| 6 | Inventory vs the cookies actually seen | every first-party cookie listed | `auth_token`, `aj_google_nonce`, `gooo_consent`, `recently_viewed` listed; `g_state` (set by Google sign-in) not listed | ⚠️ |

- **Issues observed**: 5.3 Minor #1.
- **Evidence**: `screenshots/08-pomoc.png`, `screenshots/09-regulamin.png`, `screenshots/10-cookies.png`, `screenshots/12-regulamin-anchor-jump.png`
- **Acceptance criteria checklist**:
  - [x] Three server pages with metadata and binding structure
  - [x] TOC anchors with scroll-mt-20
  - [ ] Every cookie on the domain listed in /cookies (`g_state` missing)

### 4.11 /cookies settings card updates live — ✅ Passed
- **User story / acceptance criterion**: R3, R8, R10
- **Preconditions**: consent `00`, `/cookies`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Read card | two status lines and the button | "Mapy i treści zewnętrzne (Google): wyłączone", "Ostatnio oglądane rzeczy: wyłączone", button `aria-haspopup="dialog"` | ✅ |
| 2 | Open sheet, Funkcjonalne on, Zapisz wybór | card updates without reload | "Ostatnio oglądane rzeczy: włączone" | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/11-cookies-settings-card.png`
- **Acceptance criteria checklist**:
  - [x] The same sheet opens from /cookies
  - [x] The status follows the store at once

### 4.12 Sign-up notices — ✅ Passed
- **User story / acceptance criterion**: new user story; R18
- **Preconditions**: guest, `/login?mode=register` and `/login`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Register tab | e-mail notice links Regulamin `/regulamin` and Polityka prywatności `/privacy` | "Zakładając konto, akceptujesz Regulamin i znasz Politykę prywatności." with both links | ✅ |
| 2 | Google notice on both tabs | "Logując się przez Google, akceptujesz …", `text-xs text-ink-soft`, centred | present on register and login, same links, classes match | ✅ |

- **Issues observed**: _None observed._ (The Google button itself answers 403 because `localhost` is not an allowed origin for the dev client ID. This is the environment, not this task.)
- **Evidence**: `screenshots/13-register-notice.png`
- **Acceptance criteria checklist**:
  - [x] Both notices link Regulamin and Polityka prywatności

### 4.13 Cross-tab sync and focus trap — ✅ Passed
- **User story / acceptance criterion**: R8, R10 (ModalSheet a11y)
- **Preconditions**: consent `10`; tab A on the term page (map shown), tab B on `/account`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Tab B: open sheet, Tab ×8 | focus stays in the dialog | 8/8 focus stops inside the dialog (wraps to Zamknij) | ✅ |
| 2 | Tab B: maps off, Zapisz wybór | tab A swaps the iframe for the placeholder | tab A: iframe 0, placeholder 1 | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: DOM checks
- **Acceptance criteria checklist**:
  - [x] Same-origin tabs update at once
  - [x] Withdrawing maps restores the placeholder

### 4.14 Desktop box, self-hosted fonts — ✅ Passed
- **User story / acceptance criterion**: R9 placement from `md`, R21; Success criterion 4
- **Preconditions**: no cookies, 1280×800, `/pomoc`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Box position | centred `max-w-140`, about 10px above the floating pill | 560px wide, x 352–912 (same as the pill), bottom 700, pill top 710 | ✅ |
| 2 | Fonts | no `fonts.googleapis.com`/`gstatic` requests; Figtree and Bricolage from the app origin | 0 Google font requests; 4 `.woff2` from `/_next/static/media/`; Figtree and Bricolage Grotesque loaded; `<html>` carries both `variable` classes | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/03-consent-box-desktop.png`
- **Acceptance criteria checklist**:
  - [x] Desktop placement
  - [x] No request to Google for fonts

### 4.15 Logout keeps consent; /account sub-paths stay protected — ✅ Passed
- **User story / acceptance criterion**: R6 ("Logout does not touch it"), R13
- **Preconditions**: logged-in account from 4.9, consent `01`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Wyloguj się | `auth_token` removed, `gooo_consent` kept | `auth_token` gone, `gooo_consent=1.0.1.2026-12-16` kept | ✅ |
| 2 | Guest GET `/account/x` | redirect to login | `/login?returnTo=%2Faccount%2Fx` | ✅ |
| 3 | Guest `/login` page | box shown above BottomNav | box present | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/15-consent-box-login-page.png`
- **Acceptance criteria checklist**:
  - [x] Consent belongs to the browser, not the account
  - [x] `PROTECTED_PREFIXES` `"/account/"` still guards sub-paths

## 5. Discrepancies

### 5.1 Critical
_None observed._

### 5.2 Major
_None observed._

### 5.3 Minor
**#1 `g_state` cookie not listed in /cookies**
- **Spec requirement**: R3 ("real cookie and storage inventory") and R23 ("every cookie or storage key added later is listed in `/cookies` in the same change"); Success criterion "/cookies must name a concrete cookie with its real lifetime and purpose".
- **Expected**: every cookie written on the gooo domain appears in the `/cookies` tables, or the text says clearly that the Google sign-in script writes its own first-party cookie on gooo's domain.
- **Actual**: after the login/register screen loads Google Identity Services, the context holds a first-party `g_state` cookie on `localhost` (the site's own domain). `/cookies` lists `auth_token`, `aj_google_nonce`, `gooo_consent` and `recently_viewed` but not `g_state`. Section 6 says only that "Google może przy tym zapisać własne pliki cookie". The deletion steps in section 8 ("wyszukaj „google”") would not find a cookie stored under gooo's domain.
- **Evidence**: cookie list after registration: `aj_google_nonce, gooo_consent, g_state, auth_token`; `/cookies` HTML contains no `g_state`. Screenshot `screenshots/13-register-notice.png` (screen that loads GIS).
- **Root cause hypothesis**: the inventory was built from the app's own code (`grep` finds no `g_state`). The cookie comes from Google's script, not from the app, so it was not seen. This predates the task (GIS was already loaded on the login screen), but this task is the first to publish an inventory.
- **User impact**: the cookie policy is slightly incomplete. This is a legal-accuracy risk, not a functional one.
- **Recommended fix**: add a row to the Niezbędne table or a sentence in section 6 (e.g. "`g_state` — zapisuje skrypt logowania Google na naszej domenie; pamięta, czy zamknięto okienko Google"), and note it for the lawyer review. Alternatively confirm with the lawyer that the generic sentence is enough.
- **Workaround**: none needed for users. Raise it in the pre-launch lawyer review (runbook step 4).

### 5.4 Cosmetic
**#1 Gap above BottomNav on a phone is about 25px, not about 10px**
- **Spec requirement**: R9 "about 10px above `BottomNav` on a phone".
- **Expected**: box bottom about 10px above the BottomNav bar.
- **Actual**: at 390×844 the box ends at y = 748 and the BottomNav element starts at y = 773 (about 25px). On the desktop the gap is exactly 10px.
- **Evidence**: `screenshots/01-consent-box-first-visit.png`
- **Root cause hypothesis**: the phone offset probably clears the raised "+" button, which sticks out above the bar. That may be on purpose.
- **User impact**: none functional. The layout looks balanced and the "+" button stays visible.
- **Recommended fix**: none, unless design wants the 10px exactly. If so, confirm against the "+" button overlap first.
- **Workaround**: not needed.

## 6. Console & Network Errors
| Source (file:line) | Message | Frequency | Severity | Impact |
|---|---|---|---|---|
| accounts.google.com/gsi/button | 403, "[GSI_LOGGER]: The given origin is not allowed for the given client ID." | each login/register view (6×) | Cosmetic | Environment only: `http://localhost:5173` is not an allowed origin for the dev Google client ID. Not caused by this task. |
| /api/organizations/mine | 404 (Not Found) | 5× on logged-in Konto | Cosmetic | Expected for a new account without an Organization (existing behaviour, unrelated). |

No hydration warnings, React errors or consent-related console messages were seen. The Next.js dev overlay showed a "1 Insight" badge (dev tooling only).

## 7. Spec Alignment
- **Fully implemented**: R1, R2, R3 (apart from the `g_state` note), R4, R5, R6, R7, R8, R9, R10, R11, R13, R14, R15, R17, R18, R21; R24 consumer side checked (the carousel writes `recently_viewed` only with functional consent).
- **Partially implemented**: R3 inventory, which misses the third-party-written first-party `g_state` cookie (5.3 #1).
- **Not implemented**: _None._ (R12, R16, R19, R20, R22 and R23 were not checked in the browser; see §8.)
- **Extra (unspecified) behavior**: _None observed._

## 8. Variances from Plan
- **R12 place form** (consent-gated map in `LocationAddForm`) was not checked in the browser. It needs a logged-in place edit with an existing pin. The spec's unit tests cover it.
- **Full-screen paths** (`/add/term`, `/add/event` with BottomNav hidden): as a guest these redirect to `/login`, so the box was checked on `/login` instead (`15-consent-box-login-page.png`). The logged-in full-screen placement was not checked.
- **Organization subdomains** (shared `Domain=` cookie, apex links, R19) were not checked: the run used `localhost` without `APP_PUBLIC_BASE_URL` subdomains. The cookie was written host-only, which is correct for that mode.
- **R16, R20, R22, R23** (code comment, PrivacyView links, reserved slugs, docs) are not runtime-visible or belong to other verification phases. They were not part of this browser run.
- The `PendingActionsHost` hold-back (box counts as an open sheet) was not checked, because no pending hand-over existed for the fresh account.

## 9. Evaluation Against Exit Criteria
| Criterion (from spec) | Status | Evidence |
|---|---|---|
| First-time visitor sees the box on the first server-rendered HTML, with no flash; after a choice it never reappears | ✅ | 4.1 step 1, 4.2 step 3, 4.4 |
| With "Odrzuć", no request to `google.com/maps/embed` until "Pokaż mapę"/"Zawsze pokazuj mapy", and no `recently_viewed` | ✅ | 4.5 step 2, 4.7 step 1 |
| With "Akceptuję", maps load and the carousel may record views | ✅ | 4.7 step 2 |
| Withdrawing functional consent deletes `recently_viewed` at once | ✅ | 4.7 step 3 |
| No page view requests Google Fonts; Figtree/Bricolage from the app origin | ✅ | 4.14 step 2 |
| A guest can open Konto from the bottom bar, reach the four documents and change cookie settings; logged-in users see the section under "Wyloguj się" | ✅ | 4.8, 4.9 |
| `/pomoc`, `/regulamin`, `/cookies` render on the server for guests | ✅ | 4.10 (server HTML has h1, HTTP 200) |
| Subdomain visitors asked once for the whole domain | ⚠️ | not checked in the browser (§8) |

## 10. Recommendations
- **Must fix before merge**: _None._
- **Should fix soon**: 5.3 Minor #1: list `g_state` in `/cookies` or have the lawyer confirm the generic wording (can be done together with the placeholder and lawyer step before launch).
- **Nice-to-have**: 5.4 Cosmetic #1: confirm the phone offset above BottomNav is intended.

## 11. Artifacts
- **Screenshots**: `verification/screenshots/` (23 files: 15 app captures plus 8 `mockup-*.png` renders of the source mockups used for the fidelity comparison)
- **Visual-fidelity report**: `verification/visual-fidelity.md`
- **Console log dump**: inline in §6

## 12. Conclusion
Verdict: ⚠️ GO WITH CAVEATS. All 15 browser scenarios passed. The consent model, map gate, `recently_viewed` gating, Konto changes and legal pages behave as the spec says, on a phone and on a desktop, and no Google font or Maps request is made without consent. The only open items are a missing `g_state` row in the cookie inventory and a cosmetic spacing difference. Next step: merge when ready. Add `g_state` to the pre-launch lawyer/placeholder checklist, and release together with the carousel as the runbook requires.
