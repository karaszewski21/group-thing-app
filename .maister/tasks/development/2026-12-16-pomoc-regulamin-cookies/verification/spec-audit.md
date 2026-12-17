# Spec Audit: Pomoc, Regulamin, Polityka cookies i okno zgody

## TL;DR
Verdict: **Mostly Compliant (pass with concerns)**. The spec covers all 13 requirements and all 9 design IDs. Nearly every cited file, line and API exists and behaves as the spec assumes.
Issues: **0 critical, 1 high, 5 medium, 8 low**.
The high finding comes from outside this spec: a parallel, already-specified task (`2026-12-16-ostatnio-ogladane-karuzela`) adds a domain-wide `recently_viewed` cookie and changes `auth/session.ts` in a way that conflicts with this spec. As a result the `/cookies` inventory, the consent-box copy and the "only necessary cookies" claims will be wrong once both tasks land.
The medium findings are fixable without re-asking the user: the sheet subtitle gets truncated, the sheet's position inside the fixed box is fragile, the date-validity rule has timezone skew, and two copy claims are inaccurate (when the Google sign-in script loads, and who can see draft items).

## Key Decisions
- The `recently_viewed` cross-task conflict is rated High, not Critical. It does not break this spec on its own, but it makes the binding legal copy factually wrong and causes a merge conflict in `auth/session.ts`. It needs an owner decision on whether that cookie is "necessary".
- The Google sign-in (GIS) script load is treated as a **copy accuracy** issue (Medium), not a scope issue. The user settled that GIS is not gated. The spec's claim that it is "user-initiated" is still not true in the code.
- The rule that the box holds back `PendingActionsHost` is rated Low: it is a deliberate design choice, but it has a side effect worth recording.

## Open Questions / Risks
- **Owner decision**: will `recently_viewed` (90 days, domain-wide, a list of viewed item ids) be listed as "Niezbędne", or does it need its own consent category? This decides the `/cookies` section 3, the consent-box sentence "Używamy tylko niezbędnych plików cookie" and the Pomoc answer "Tylko do logowania i zapamiętania Twojego wyboru".
- **Order of the two tasks**: both refactor `sharedCookieDomain` (this one extracts it to `lib/documentCookie.ts`, the other exports it from `auth/session.ts`). Pick one owner of the helper.
- Legal drafts: 16-year minimum age and the 14-day periods are still for a lawyer (already in the runbook). Regulamin 6.5 ("cofnąć Punkty") has no mechanism in the append-only ledger.

---

## 1. Coverage

### Requirements (analysis/requirements.md, 13 items)
| # | Requirement | Spec | Status |
|---|---|---|---|
| 1 | 3 public server pages | R1–R4 | Covered |
| 2 | Consent box, equal Accept/Reject, Ustawienia | R9 | Covered |
| 3 | Settings sheet | R10 | Covered (see M1, M2) |
| 4 | `gooo_consent` cookie, server read, cross-tab sync | R5–R8 | Covered (see M3) |
| 5 | Map placeholder | R11 | Covered |
| 6 | LocationAddForm no auto map | R12 | Covered (see L4) |
| 7 | Guest `/account` + Informacje, sub-pages protected | R13–R16 | Covered |
| 8 | SiteFooter removed | R17 | Covered |
| 9 | Sign-up notices | R18 | Covered |
| 10 | PrivacyView sentences | R20 | Covered |
| 11 | next/font | R21 | Covered |
| 12 | Reserved slugs | R22 | Covered |
| 13 | Runbook + docs | R23 | Covered |

### Design IDs (9/9)
`screen:consent-box`, `screen:consent-settings`, `component:map-placeholder`, `screen:account-guest`, `screen:account-logged-in`, `component:info-section`, `screen:help`, `screen:terms` and `screen:cookie-policy` all appear in the Visual Design table, with their deviations listed. One unlisted deviation: the settings-sheet subtitle (M1).

### Verified codebase claims (all correct)
- `app/layout.tsx:15` reads `auth_token` with `(await cookies()).get(...)`. Lines 19–26 are the Google Fonts `<head>` tags.
- `auth/session.ts:80-94`: `sharedCookieDomain()` (private), `writeCookie()` hard-wired to `TOKEN_KEY`, and `setSession`, which expires the host-only copy first.
- `features/panel/PanelGate.tsx:27-35`: the `/add` guest branch with `PhoneFrame`.
- `proxy.ts:30-35` `isProtected`: a prefix ending in `/` matches by `startsWith`, so `"/account/"` makes `/account` public and keeps `/account/x` protected (same as `"/add/"`). `(panel)/account` has only `page.tsx`, so no existing sub-page is affected.
- `routing/subdomains.ts:101-103`: `APEX_ONLY_SEGMENTS` is derived from `RESERVED_SLUGS`, so R19 needs no new code. `resolveHref` (217+) also sends non-label paths to the apex when on a subdomain.
- `PlaceMapEmbed` is imported only by `PlaceCard.tsx`, whose callers (`EventLocation`, `ItemLocation`, `TermLocation`) are all `"use client"`. Making it `"use client"` is safe. No server component imports it.
- `LocationAddForm.tsx:316-317` matches the `mapAllowed`/`showMap` lines. `loadPlaces()` runs only from `ensurePlaces()` (user-driven).
- `globals.css:25` is `@theme static` and lines 63–64 are the font vars. `theme/system.ts` lines 12, 16, 31 and 32 are the four font strings. No other hard-coded family name exists in `src` (plugins have their own CSS without a Google import). With `@theme static`, `--font-sans: var(--font-figtree), …` on `:root` resolves against the next/font class on `<html>` (same element), so the approach works.
- `Dockerfile:36` is `RUN cd src/frontend && npm run build`.
- `appComponents.tsx:461-500`: `ListCard`/`ListRowItem` with `label`, `meta`, `to` and `onClick`.
- `PendingActionsHost.tsx:133`: `openSheetCount > 0 ? undefined : …`. `ModalSheet` registers itself and has `subtitle`.
- `routeManifest.test.ts`: `INVENTORY` is at line 98, the path list ends around 191, and the "opens only /add" test is at 213. `PANEL` lists `/account` before `/add`, so `["/account", "/add"]` is the right expectation.
- `slugs.py:55-56` (`privacy`), `tests/test_organizations.py:124-127`, and the `reservedSlugs.test.ts`/`subdomains.test.ts` privacy cases are the right templates.
- `RegisterForm.tsx:84-90` has the privacy notice. `AuthTabs` passes `onNavigateAway` only to `LoginForm` today, so R18 also fixes a sheet-stays-open bug on the privacy link.
- `architecture.md:668` mentions `SiteFooter`. `CHANGELOG.md` has `## Unreleased`.

### Copy fact-check (spot checks against the code)
| Claim | Evidence | Result |
|---|---|---|
| Verify link 48 h, reset link 1 h | `app/email/rules.py:91-92` | Correct |
| `aj_google_nonce` 10 min | `app/auth/google.py:44` `NONCE_TTL_SECONDS = 600` | Correct |
| Gift/points confirmed by the recipient, swap by either party | `term_item_listings.py:1167` `_may_confirm` | Correct |
| Storage inventory (`pendingActionSnooze:`, `hint_…_dismissed:`, `home.radius`, `home.location.declined`, `search.lastLocality`, `search-scroll`, `pendingJoinCode:` ≤1 h) | `snoozeStore.ts:18`, `HomeView.tsx:14-54`, `useHomeRadius.ts:5`, `useLocationConsent.ts:4`, `lastLocality.ts:3`, `useSearchScrollRestore.ts:4`, `useJoinCodeLink.ts:10-11` | Complete for today's code |
| Only two cookies today | backend `set_cookie` only in `google.py:133`; frontend `document.cookie` only in `session.ts` | Correct today, wrong once `recently_viewed` lands (H1) |
| UI labels quoted in Pomoc ("Szukam rzeczy", "Zarezerwowane", "Wyślij link", "Rezerwuję", "Biorę udział", "Zapisz się", "Załóż organizację", "Zablokuj", "Zgłoś do administratora", "Nie pamiętasz hasła", "Wycofaj") | grep of `src/frontend/src` | All exist |
| "Nieopublikowana rzecz jest widoczna tylko dla Ciebie" | `item_visibility.py:33-36` | **Incorrect** (M5) |
| Google sign-in "user-initiated" | `useGoogleSignIn.ts:103-129` | **Incorrect** (M4) |
| `auth_token` "do wylogowania albo wygaśnięcia sesji" | `JWT_EXPIRATION_MS=3600000` default; cookie Max-Age = `exp` | Correct but vague (L6) |

### GDPR soundness
- Reject is as easy as accept (equal `flex-1` buttons, same level): OK.
- No pre-ticked optional category (the switch starts from `maps`, off while undecided): OK.
- Withdrawal path (Konto → Informacje, `/cookies` card), effective at once (R8): OK.
- No Maps embed request before consent: `PlaceMapEmbed` is the only `google.com/maps/embed` user (`lib/googleMaps.ts:265`), and the auto-opened picker for an existing pin is gated (R12). Fonts are removed: OK.
- Not gated, as the user decided: Places autocomplete (on typing) and GIS. GIS loads **on screen mount**, not on click (M4). The copy must say so.
- Proof of consent: the cookie carries the version and date. There is no server log (out of scope). Acceptable for a small site, but mention it to the lawyer.

### SSR and hydration of the consent store
`useSyncExternalStore(subscribe, readFromDocumentCookie, () => initialConsent)` with a primitive snapshot is correct. Hydration uses the server snapshot, so the server HTML matches, and a client difference triggers a post-hydration re-render, not a mismatch error. Client-only panel pages use the client snapshot directly. Two gaps: the date rule can make the server and the client disagree (M3), and the context default when there is no provider is not specified (L2).

---

## 2. Findings

### High

**H1 — Conflict with the parallel `recently_viewed` cookie task**
- **Spec reference**: Key Decisions ("`lib/documentCookie.ts` is extracted from `auth/session.ts`"); `content-cookies.md` §2 "Używamy ich tylko do tego, żeby gooo działało…", §3 table (3 cookies); consent-box copy (`screen:consent-box`) "Używamy tylko niezbędnych plików cookie"; `content-pomoc.md` "Do czego służą pliki cookie? Tylko do logowania i zapamiętania Twojego wyboru."
- **Evidence**: `.maister/tasks/development/2026-12-16-ostatnio-ogladane-karuzela/implementation/spec.md:4,9,95,140` (phases 1–5 completed, status in_progress). It adds the cookie `recently_viewed` (≤20 item UUIDs, `Domain=<apex>`, `Max-Age=7776000` / 90 days, not HttpOnly) and **exports `sharedCookieDomain` from `auth/session.ts`**, while this spec moves it to `lib/documentCookie.ts`.
- **Gap**: Whichever task lands second breaks the other's refactor, and this spec's binding legal copy becomes factually wrong (a third cookie, which is arguably not "strictly necessary": a viewing history is a convenience feature).
- **Category**: Incorrect assumption about existing and planned code. **Severity**: High (legal copy accuracy plus a merge conflict in a shared auth module).
- **Fix**: (1) Agree on one helper: land `lib/documentCookie.ts` (`sharedCookieDomain`, `writeDocumentCookie(name, …)`, `expireHostOnly(name)`) here and have the carousel task use it, or the other way round. (2) Ask the owner how `recently_viewed` is classified. If it is "Niezbędne/funkcjonalne", add a row to `/cookies` §3 ("Pamięta ostatnio oglądane rzeczy | 90 dni") and soften the box sentence. If it needs consent, add it to the "Mapy…" category or a new one, and bump the plan. (3) Add a note to the R23 runbook that `/cookies` must list every cookie.

### Medium

**M1 — The settings-sheet subtitle is truncated by `ModalSheet`**
- **Spec**: R10 subtitle "Wybierz, na co się zgadzasz. Zmienisz to w każdej chwili w Konto → Informacje."
- **Evidence**: `components/shared/ModalSheet.tsx` renders `subtitle` as `<p className="truncate text-sm text-ink-soft">`. At ~80 characters in a ≤430px sheet it is cut with an ellipsis. The binding mockup (`ustawienia-plik-w-cookie-modalsheet.html:238`) wraps it (`line-height:1.5`).
- **Impact**: The withdrawal hint (an Art. 7(3) RODO information point) is hidden on phones. This is also an unlisted mockup deviation.
- **Fix**: Render the sentence as the first `<p>` of the sheet body instead of passing `subtitle`, or add a non-truncating variant to `ModalSheet`, and test that the full text is visible.

**M2 — The settings sheet opened from inside the fixed consent box**
- **Spec**: R9 (box fixed, z-30, "centered, max `max-w-140`" from `md`), R10, Technical Approach ("While its own sheet is open, the box sits under the scrim").
- **Evidence**: `ModalSheet` is not portaled (its overlay is `fixed inset-0 z-[60]` rendered in place). If the box is centred with `left-1/2 -translate-x-1/2`, the transform becomes the containing block for the fixed overlay, which is then confined to the box. Even without a transform, the sheet lives inside the box's z-30 stacking context and inside its `role="region"`. "Zapisz wybór" also unmounts the box, and with it the sheet's opener. `ModalSheet` then falls back to focusing `main`, which is acceptable but should be the intended behaviour.
- **Fix**: State that `CookieConsentBox` keeps `sheetOpen` state but renders `CookieSettingsSheet` as a **sibling outside** the box element (or via `createPortal` to `document.body`). Centre the box without transforms (`inset-x-2.5 md:mx-auto md:max-w-140`). Document that focus goes to `main` after a decision from the sheet.

**M3 — Date-validity rule: timezone and clock skew between client and server**
- **Spec**: R5 "its date is no more than 365 days old and not in the future".
- **Gap**: The spec does not say whose date `YYYY-MM-DD` is. If the client writes a local (Warsaw) date, then between 00:00 and 01:00/02:00 Warsaw time the server (UTC) sees a **future** date, treats the visitor as undecided and renders the box. The client then hides it after hydration, so the box flashes, which breaks the "no flash" success criterion. A client clock ahead by a day or more causes the flash on every page indefinitely. The 365-day check also duplicates `Max-Age`.
- **Fix**: Write the date in UTC (`toISOString().slice(0, 10)`), accept dates up to +1 day in the future (or drop the future check), and let `Max-Age` handle expiry. Keep the version check. Add a test case for "tomorrow".

**M4 — Copy says Google sign-in is "user-initiated", but the GIS script loads on mount**
- **Spec**: Key Decisions line 10 ("Google sign-in … are user-initiated"); `content-cookies.md` §5 "Logowanie przez Google wczytuje skrypt Google na ekranie logowania i rejestracji, bo to Ty wybierasz ten sposób logowania."
- **Evidence**: `features/auth/useGoogleSignIn.ts:103-129` calls `loadGoogleIdentity()` (`accounts.google.com/gsi/client`) in an effect as soon as `SocialAuthButtons` mounts: on `/login`, the register tab, and the in-page `AuthSheet` that guests get on event and term pages. This happens before the user picks Google.
- **Impact**: Not gating GIS was the user's decision and stays. The legal text must still describe the behaviour accurately.
- **Fix**: Change the copy to, for example, "Na ekranie logowania i rejestracji (także w okienku logowania na stronach spotkań i wydarzeń) wyświetlamy przycisk Google. Wczytuje on skrypt Google, który może zapisać własne pliki cookie i otrzymuje Twój adres IP." Correct the Key Decision wording. Optionally offer a follow-up to load GIS on click.

**M5 — Help copy overstates draft-item privacy**
- **Spec**: `content-pomoc.md` › Rzeczy › "Kto widzi moją rzecz?" — "Nieopublikowana rzecz jest widoczna tylko dla Ciebie."
- **Evidence**: `src/backend/app/groups/application/item_visibility.py:33-36`: an item **without** a listing preference passes `can_view_item` (`~exists().where(of_item)`). Any logged-in user can open a draft by id (intended, see the project memory "items readable by any logged-in user"). Anonymous visitors get 404.
- **Fix**: "Nieopublikowanej rzeczy nie pokazujemy w wyszukiwarce ani na Twojej stronie." Leave out "tylko dla Ciebie".

### Low

**L1 — `SECTION_LABEL` is module-private.** R14 says to use "the existing Konto section-label style", but `SECTION_HEADING`/`SECTION_LABEL` are local constants in `features/account/AccountView.tsx:29-30`. Since component modules export only components, move them to a `.ts` module (for example `features/account/accountStyles.ts`) or reuse `legalStyles.ts`. State this in the spec.

**L2 — The consent context default is unspecified.** `ssrSafety.test.tsx:202-219` `renderOnServer` and the `AccountView`/`PublicLayout` tests render **without** `Providers`. The spec's own test "the box renders on the server for an undecided visitor" therefore depends on the context default being `"undecided"`. Say so explicitly (`createContext<ConsentState>("undecided")`).

**L3 — ListCard emoji labels and the dialog row.** `ListCard` renders `label` as plain text, so "❓ Pomoc" is announced with the emoji name, and the settings row is a plain `<button>` without `aria-haspopup="dialog"`. Either accept this (the existing Konto rows use plain labels) or extend `ListRowItem` with an `icon` rendered `aria-hidden`. Decide in the spec.

**L4 — R12 also changes the autocomplete flow.** `LocationAddForm.tsx:232` sets `pin` when a suggestion is picked. With `showMap = mapAllowed && (mapRequested || (pin !== null && maps))`, picking an address without consent no longer opens the map (today it does). This matches `/cookies` §5 but is not listed in R12 or its tests. Add it to R12 and to the `LocationAddForm` test case.

**L5 — Anchor jumps hide under the sticky header.** `PublicLayout` has a `sticky top-0 z-20` header, so `/pomoc` chip links and the `/regulamin` table-of-contents anchors scroll section headings under it. Add `scroll-mt-20` (or similar) to the `section[id]` elements.

**L6 — `auth_token` lifetime is vague.** "do wylogowania albo wygaśnięcia sesji" is accurate, but the session is 1 hour by default (`JWT_EXPIRATION_MS=3600000`, `.env.example:34`). Consider "najdłużej [CZAS SESJI]" as a placeholder so the owner states it.

**L7 — The consent box suppresses app-wide prompts until a decision.** `useRegisterOpenSheet(true)` while the box is mounted means a logged-in user who ignores the box never sees `PendingActionsHost` prompts (hand-over confirmations). The box also covers the bottom of phone-full-screen forms (`/add/term`, `/add/event`), where the spec places it at the bottom edge. Acceptable, but record it under Risks. `PublicLayout.test.tsx:221` ("mounts the pending-actions host") is one of the tests that must seed a consent cookie.

**L8 — Regulamin 6.5 has no mechanism.** "Administrator może cofnąć Punkty i Reputację": the points ledger is append-only and `post_points` never debits a PARTY account (architecture.md, points stage 1). Keep it as a contractual right, but flag it for the lawyer and owner, since today a reversal needs manual SQL.

---

## 3. Clarification questions (for the owner)
1. Is `recently_viewed` (90 days, domain-wide, viewed item ids) a necessary or functional cookie with no consent needed, or should it sit behind consent? (H1)
2. Which task owns the shared cookie helper: `lib/documentCookie.ts` (this spec) or an exported `sharedCookieDomain` in `auth/session.ts` (carousel spec)? (H1)
3. Should the GIS script keep loading on mount of the login screens (described honestly), or be deferred to a click in a later task? (M4)

## 4. Extra features
None beyond the requirements. `legalStyles.ts`, `documentCookie.ts` and the `onNavigateAway` prop on the sign-up links are justified by reuse.

## 5. Recommendations (in order)
1. Resolve H1 with the owner and the carousel task before planning. Update `/cookies` §3, the box copy and the Pomoc cookie answer.
2. Amend R10 and R9: sheet subtitle as body text (M1), sheet outside the box or portaled, box centred without a transform (M2).
3. Amend R5: UTC date and +1 day tolerance (M3).
4. Fix the copy: `/cookies` §5 GIS sentence and the Key Decision (M4), Pomoc draft visibility (M5).
5. Add L1, L2 and L4 to the spec text and tests. L3, L5 and L6 are small implementation notes. Record L7 and L8 in Risks.
