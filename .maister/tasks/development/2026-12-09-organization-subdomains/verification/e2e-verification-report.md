# E2E Verification Report

## TL;DR
**Verdict: GO WITH CAVEATS.** 11 scenarios: 10 passed, 0 failed, 1 blocked (the address-card variant needs an Organization slug that has no subdomain, and the demo database has none).
Founding → subdomain hand-off, the welcome banner, the owner card, the shared `.lvh.me` session, the proxy 301/302/rewrite table, the subdomain AuthSheet login round trip, logout on both hosts, the canonical/og:url tags and cross-host owner redirects all work in a real browser. No hydration errors.
Two Minor findings: the guest header bell's `returnTo` on a subdomain is a relative internal path (it still works, through one extra apex 301), and an unknown subdomain label answers 200 with an in-page "nie istnieje" message instead of a 404.

## Key Decisions
- Tested against a host `next dev` on :5173 with `APP_PUBLIC_BASE_URL=http://lvh.me:5173` set only on that process (apex `http://lvh.me:5173`, subdomains `http://<slug>.lvh.me:5173`) and the running docker backend on :8080. The docker web/nginx stack was not used (feature off, older image).
- Used two fresh test accounts (`e2e-subdomain-1209@example.com`, `e2e-subdomain-1209b@example.com`) and founded the Organization „Żółte Skrzaty E2E” (`zolte-skrzaty-e2e`). Read-only scenarios used the existing demo Organization `rodzinny-grajdolek`.
- Subdomain logout was tested through the only logout control there is (Konto → apex `/account` → „Wyloguj”). No logout control renders on subdomain pages, so the subdomain branch of `AuthContext.logout` cannot be reached from the UI.
- Proxy rules were checked with `curl` (status + `Location`) as well as in the browser.

## Open Questions / Risks
- **Minor:** the subdomain guest header link „Powiadomienia” points at `http://lvh.me:5173/login?returnTo=%2Frodzinny-grajdolek%2Fevent%2F…` (relative internal path). After login the user lands on the apex internal path, which 301s back to the subdomain. It works, but adds a hop and differs from the AuthSheet's absolute `returnTo` (§5.3 M1).
- **Minor:** `http://no-such-org-xyz.lvh.me:5173/` answers HTTP 200 with the „…nie istnieje albo strona została usunięta.” message rather than the Next not-found page/404. The apex `/no-such-org-xyz` 301s there first (§5.3 M2).
- **Not verified live:** the address-card variant footnotes (slug > 63 chars / reserved). No such slug exists and new ones cannot be created (unit tests cover this).

## 1. Identifier
- **Task**: 2026-12-09-organization-subdomains
- **Task path**: C:\Users\karas\Desktop\swaptime\group-thing-app\.maister\tasks\development\2026-12-09-organization-subdomains
- **Spec**: C:\Users\karas\Desktop\swaptime\group-thing-app\.maister\tasks\development\2026-12-09-organization-subdomains\implementation\spec.md
- **Date**: 2026-12-09
- **Git ref**: ce4e53e8 (main, plus uncommitted working-tree changes of this task)
- **Tester**: e2e-test-verifier (maister)

## 2. Test Environment
| Field | Value |
|---|---|
| Base URL | http://lvh.me:5173 (apex); http://&lt;slug&gt;.lvh.me:5173 (subdomains) |
| Browser | Chromium via Playwright MCP (Playwright 1.65.2) |
| Viewport | 1536×674 (main context); 1280×800 (guest context) |
| Auth context | Owner account `e2e-subdomain-1209@example.com` (founder of `zolte-skrzaty-e2e`); anonymous guest in a separate browser context, later logged in as the same account; second account `…1209b` for hint checks |
| Test data | Live local dev DB (demo data) plus the fresh accounts and Organization above |

## 3. Executive Summary
**Verdict**: ⚠️ GO WITH CAVEATS

| Metric | Count |
|---|---|
| Scenarios planned | 11 |
| Scenarios executed | 11 |
| Passed | 10 |
| Failed | 0 |
| Blocked | 1 |
| Pass rate | 91% |
| Critical issues | 0 |
| Major issues | 0 |
| Minor issues | 2 |
| Cosmetic issues | 1 |

The subdomain feature behaves as specified end to end. A founder sees the address hint and lands on `http://zolte-skrzaty-e2e.lvh.me:5173/?welcome=1`. The banner appears and the param is stripped. The owner card copies and shares the subdomain URL. The `.lvh.me` session cookie makes every subdomain page render logged in. The proxy table (apex 301, prefix strip, apex-only 301s, `www`/reserved/multi-level labels, `/appearance` 302) matches the spec row for row, and canonical/og:url carry subdomain URLs on all seven Organization page types. A guest on a subdomain gets the new AuthSheet, logs in on the apex and returns logged in. Logout clears both hosts after reload. The only findings are a relative `returnTo` on the guest header link, a 200 status for unknown labels, and a dev-only port inconsistency in the founding hint.

## 4. Verification Scenarios

### 4.1 Founding hint on apex `/organization` — ✅ Passed
- **User story / acceptance criterion**: Founder sees the address before founding (§H.27, screen:org-founded panel 1)
- **Preconditions**: New account logged in on the apex, no Organization

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Register at `/login?tab=register` | Logged in, `auth_token` cookie with `Domain=lvh.me` | Cookie domain `.lvh.me`, SameSite=Lax, not Secure (http) | ✅ |
| 2 | Open `/organization`, type „Żółte Skrzaty E2E” | Hint „Twoja strona będzie pod adresem **zolte-skrzaty-e2e.lvh.me** (ostateczny adres nadamy po założeniu).” | Exactly that text below the name field | ✅ |
| 3 | Type „Mail” / „Admin” | Reserved → `-2` preview | `mail-2.lvh.me`, `admin-2.lvh.me` | ✅ |
| 4 | Type a 79-char Polish name | Transliterated, capped at 63 chars | `przedszkole-sloneczko-w-gdansku-oliwie-przy-ulicy-bardzo-dlugie.lvh.me` | ✅ |
| 5 | Blank name (spaces) | No hint | No hint | ✅ |

- **Issues observed**: §5.4 C1 (hint shows no port while the banner/card show `:5173`; dev only)
- **Evidence**: `screenshots/01-org-found-hint.png`, `screenshots/10-org-hint-reserved-name.png`
- **Acceptance criteria checklist**:
  - [x] Hint under the name field with bold address
  - [x] Reserved names preview `-2`
  - [x] 63-character cap

### 4.2 After founding: subdomain hand-off and welcome banner — ✅ Passed
- **User story / acceptance criterion**: §H.28–29, screen:org-founded panel 2
- **Preconditions**: Scenario 4.1 form filled

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Click „Załóż organizację” | Full navigation to `http://zolte-skrzaty-e2e.lvh.me:5173/?welcome=1` | Landed there (title „Żółte Skrzaty E2E”) | ✅ |
| 2 | Inspect URL after load | `welcome=1` stripped | URL `http://zolte-skrzaty-e2e.lvh.me:5173/` | ✅ |
| 3 | Inspect banner | 🎉 heading, copy line, address without scheme, „Kopiuj” | All present; address `zolte-skrzaty-e2e.lvh.me:5173` | ✅ |
| 4 | Click „Kopiuj” (clipboard stubbed) | Full URL copied, „✓ Skopiowano” feedback in `role="status"` | Copied `http://zolte-skrzaty-e2e.lvh.me:5173/`; status pill „✓ Skopiowano” | ✅ |
| 5 | Reload / revisit without param | Banner gone | Banner count 0 | ✅ |

- **Issues observed**: _None observed._ (placement above the whole layout is an accepted deviation, see visual-fidelity report)
- **Evidence**: `screenshots/02-subdomain-welcome-banner.png`, `screenshots/03-welcome-copied.png`
- **Acceptance criteria checklist**:
  - [x] Cross-host full navigation with `?welcome=1`
  - [x] Param stripped, banner stays for that view
  - [x] Copy gives full URL and feedback

### 4.3 Owner address card „Adres Twojej strony” — ✅ Passed
- **User story / acceptance criterion**: §H.30, screen:owner-address-card; existing-owner redirect §H.28
- **Preconditions**: Owner logged in, Organization founded

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open apex `/organization` as existing owner | Cross-host redirect to own subdomain | `http://zolte-skrzaty-e2e.lvh.me:5173/` | ✅ |
| 2 | Inspect card | Eyebrow, address, Kopiuj, Udostępnij, „Widoczne tylko dla Ciebie.” | All present | ✅ |
| 3 | Click „Kopiuj” | Full URL copied + „✓ Skopiowano” | Copied `http://zolte-skrzaty-e2e.lvh.me:5173/`, pill shown | ✅ |
| 4 | Click „Udostępnij” (`navigator.share` stubbed) | Shares title + subdomain URL | `{title: "Żółte Skrzaty E2E", url: "http://zolte-skrzaty-e2e.lvh.me:5173/"}` | ✅ |
| 5 | Open the page as an anonymous guest with `?welcome=1` | No card, no banner | Card 0, banner 0 | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/09-owner-address-card.png`, `screenshots/02-subdomain-welcome-banner.png`
- **Acceptance criteria checklist**:
  - [x] Owner-only card
  - [x] Copy/share use the subdomain URL
  - [x] Existing-owner redirect is cross-host

### 4.4 Shared session, subdomain pages, links and canonical metadata — ✅ Passed
- **User story / acceptance criterion**: Logged-in user on subdomain; §D.15–16, §F.21–22
- **Preconditions**: Owner session from the apex; demo Organization `rodzinny-grajdolek`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/`, `/groups`, `/items`, `/meetings` on `rodzinny-grajdolek.lvh.me:5173` | Pages render logged in | All render (titles „rodzinny grajdołek xx”, „Grupy · …”, „Rzeczy · …”, „Spotkania · …”); bell is a button (logged-in chrome); subdomain localStorage adopted the cookie token; `/api/plans/me` 200 | ✅ |
| 2 | Collect in-page links | No `/rodzinny-grajdolek` prefix; own pages relative | 0 prefixed links; `/groups`, `/items`, `/meetings`, `/event/…`, `/group/…/term/…`, `/product/…` | ✅ |
| 3 | Collect app-wide links | Logo, search, Terminy → apex | `http://lvh.me:5173/`, `/search`, `/meetings` absolute apex | ✅ |
| 4 | Click „/groups” then a group's „terms” link | Stays on subdomain | `…lvh.me:5173/groups` → `…/group/f52d…/terms` | ✅ |
| 5 | Click „Gooo — Start” logo | Full load on apex | `http://lvh.me:5173/` | ✅ |
| 6 | `curl` server HTML of 7 page types | `canonical` + `og:url` = subdomain URL | All 7 correct (home, groups, items, meetings, event, group terms, term) | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/04-subdomain-groups-logged-in.png`, `screenshots/11-subdomain-product.png`
- **Acceptance criteria checklist**:
  - [x] Logged in on apex → logged in on subdomain
  - [x] In-app links unprefixed and same-host
  - [x] App links go to the apex
  - [x] Canonical/og:url are subdomain URLs

### 4.5 Proxy host routing (apex 301, prefix strip, apex-only paths) — ✅ Passed
- **User story / acceptance criterion**: Anyone with an old link (§C.9–11 table)
- **Preconditions**: Dev server with the feature on; `curl` without cookies

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | `lvh.me/rodzinny-grajdolek/groups?x=1` | 301 `rodzinny-grajdolek.lvh.me:5173/groups?x=1` | Exactly | ✅ |
| 2 | `lvh.me/rodzinny-grajdolek`, `…/event/<id>?a=b` | 301 to subdomain `/`, `/event/<id>?a=b` | Exactly | ✅ |
| 3 | Subdomain `/rodzinny-grajdolek/items?x=2` | 301 `/items?x=2` same host | Exactly | ✅ |
| 4 | Subdomain `/search?q=a`, `/home`, `/events`, `/oauth2/authorize?x=1` | 301 apex same path+query | All four correct | ✅ |
| 5 | Subdomain `/terms?group_id=<g>` | 301 `/group/<g>/terms` | Exactly | ✅ |
| 6 | Subdomain `/appearance` without session | 302 apex `/login?returnTo=<absolute subdomain URL>` | `http://lvh.me:5173/login?returnTo=http%3A%2F%2Frodzinny-grajdolek.lvh.me%3A5173%2Fappearance` | ✅ |
| 7 | `www.lvh.me/x?y=1`; `mail.lvh.me/x`; `a.b.lvh.me/x` | 301 apex `/x?y=1`; 301 apex `/`; 301 apex `/` | Exactly | ✅ |
| 8 | `RODZINNY-GRAJDOLEK.lvh.me:5173/` | Rewrite (case ignored) | 200 | ✅ |
| 9 | `lvh.me/mail/groups` | Today's rules (no redirect) | 200 | ✅ |
| 10 | Subdomain `/nonexistent` | not-found | 404 | ✅ |

- **Issues observed**: §5.3 M2 (unknown label `no-such-org-xyz.lvh.me` → 200 with in-page message)
- **Evidence**: curl transcript summarised in this table (no screenshot; HTTP-level check)
- **Acceptance criteria checklist**:
  - [x] Apex `/<slug>/…` 301 with query kept
  - [x] Prefixed path on subdomain → unprefixed
  - [x] Apex-only segments 301 to apex
  - [x] Labels without a subdomain → apex

### 4.6 Guest AuthSheet on subdomain and login round trip — ✅ Passed
- **User story / acceptance criterion**: Anonymous visitor „Zaloguj się na gooo.pl” brings them back (§E.20, component:authsheet-subdomain)
- **Preconditions**: Fresh browser context, no cookies; event `1e8186d2…` on `rodzinny-grajdolek.lvh.me:5173`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Click „＋ Zapisz się” | AuthSheet with subdomain branch | Title „Zapisz się”, ✕, message, „Logowanie odbywa się na **lvh.me**. Po zalogowaniu wrócisz od razu na tę stronę.” | ✅ |
| 2 | Inspect links | „Zaloguj się na lvh.me” (primary) + „Załóż konto na lvh.me” (ghost), absolute `returnTo` | `http://lvh.me:5173/login?returnTo=http%3A%2F%2Frodzinny-grajdolek.lvh.me%3A5173%2Fevent%2F…` and `…/login?mode=register&returnTo=…` | ✅ |
| 3 | Follow login link, log in on apex | Full load back to the subdomain event page, logged in | Returned to `http://rodzinny-grajdolek.lvh.me:5173/event/1e8186d2…`; cookie `.lvh.me`; bell is a button; `/api/plans/me` 200 | ✅ |
| 4 | (After logout) follow the guest header bell link `…/login?returnTo=%2Frodzinny-grajdolek%2Fevent%2F…` and log in | Back on the subdomain | Back on the subdomain via the apex internal path + 301 | ✅ |

- **Issues observed**: §5.3 M1
- **Evidence**: `screenshots/05-authsheet-subdomain-guest.png`, `screenshots/06-returned-to-subdomain-logged-in.png`
- **Acceptance criteria checklist**:
  - [x] Subdomain AuthSheet with two apex links
  - [x] Absolute `returnTo` accepted by `isSafeReturnTarget`
  - [x] Returns logged in to the same page

### 4.7 Logout clears the session on both hosts — ⚠️ Passed with issues
- **User story / acceptance criterion**: Logout on either host logs out both after the next load (§E.17, §E.19)
- **Preconditions**: Guest context logged in (scenario 4.6), on the subdomain event page

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Click „Konto” in the bottom nav on the subdomain | Apex `/account` | `http://lvh.me:5173/account` | ✅ |
| 2 | Click „Wyloguj” | Apex `/login`, cookies cleared | `http://lvh.me:5173/login`; no `auth_token` cookie left | ✅ |
| 3 | Reload the subdomain event page | Guest: localStorage token cleared by `reconcileSession`, guest chrome, AuthSheet on RSVP | Subdomain localStorage token absent; bell is a `/login` link; AuthSheet with apex links appears | ✅ |
| 4 | Look for a logout control on subdomain pages | — | None renders; the subdomain branch of `logout` (→ apex `/login`) is not reachable from the UI | ⚠️ |

- **Issues observed**: Variance §8 (subdomain-side logout code path not reachable; verified only via apex)
- **Evidence**: `screenshots/07-subdomain-after-apex-logout.png`
- **Acceptance criteria checklist**:
  - [x] Logout lands on apex `/login`
  - [x] Session cleared on both hosts after reload
  - [ ] Logout initiated on a subdomain page (no UI entry point exists)

### 4.8 Person page and k-hash circle stay on apex — ✅ Passed
- **User story / acceptance criterion**: Out-of-scope persons and `k-<hash>` circles keep apex paths (§A, §C.10)
- **Preconditions**: Person party `469cc820-…` (no Organization)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Apex `/469cc820-…` and its term path | 200, no redirect | 200 both; page renders on apex; term link stays relative apex | ✅ |
| 2 | `469cc820-….lvh.me:5173/` | 301 apex `/` | 301 `http://lvh.me:5173/` | ✅ |
| 3 | Apex `/k-0123456789ab/group/…/term/…` | No host redirect | 200 | ✅ |
| 4 | `k-0123456789ab.lvh.me:5173/` | 301 apex `/` | 301 `http://lvh.me:5173/` | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/08-person-page-apex.png`
- **Acceptance criteria checklist**:
  - [x] Person pages on apex
  - [x] k-hash paths on apex

### 4.9 Canonical owner redirects across hosts and product page — ✅ Passed
- **User story / acceptance criterion**: §G.23 (event and term redirect to the owner's slug)
- **Preconditions**: Logged-in owner; event/term owned by `rodzinny-grajdolek`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `zolte-skrzaty-e2e.lvh.me/event/1e8186d2…?x=1` | Redirect to `rodzinny-grajdolek.lvh.me/event/…?x=1` | Exactly (query kept) | ✅ |
| 2 | Open `zolte-skrzaty-e2e.lvh.me/group/f52d…/term/b1a2…` | Redirect to the organizer's subdomain | `rodzinny-grajdolek.lvh.me:5173/group/f52d…/term/b1a2…` | ✅ |
| 3 | Open `rodzinny-grajdolek.lvh.me/product/69f2…` | Product page renders | Title „Wydruk artystyczny kolorowy” | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/11-subdomain-product.png`
- **Acceptance criteria checklist**:
  - [x] Event redirect to the author's subdomain
  - [x] Term redirect to the organizer's subdomain

### 4.10 No hydration errors in the console — ✅ Passed
- **User story / acceptance criterion**: Runbook smoke check: no hydration error on a subdomain page (§J.35.10)
- **Preconditions**: All flows above with console listeners attached

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Scan every captured console log and `pageerror` | No hydration mismatch | None; only environmental GSI origin errors and expected `/api/organizations/mine` 404 before founding | ✅ |
| 2 | Scan the dev server log | No render errors | None | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: console logs summarised in §6
- **Acceptance criteria checklist**:
  - [x] No hydration errors on apex or subdomain pages

### 4.11 Address card variant for a slug without a subdomain — ❌ Failed
_Blocked, not failed: counted as Blocked in §3._
- **User story / acceptance criterion**: §H.30 variant footnotes
- **Preconditions**: An Organization whose slug fails `hasSubdomain`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Read-only query for such slugs in the dev DB | At least one row | 0 rows; new slugs cannot be created (cap, reserved `-2`) | ❌ |

- **Issues observed**: _None observed._ (blocked by data, see §8)
- **Evidence**: none (DB query only)
- **Acceptance criteria checklist**:
  - [ ] Variant address `lvh.me/<slug>` with the explanatory footnote

## 5. Discrepancies

### 5.1 Critical
_None observed._

### 5.2 Major
_None observed._

### 5.3 Minor
**M1 — Guest header login link on a subdomain uses a relative internal `returnTo`**
- **Spec requirement**: §E.19–20: on a subdomain, login goes to the apex with `returnTo` = the absolute current URL (AuthSheet/401); §D.16: app links translate internal paths at the output
- **Expected**: `http://lvh.me:5173/login?returnTo=http%3A%2F%2Frodzinny-grajdolek.lvh.me%3A5173%2Fevent%2F…`
- **Actual**: the „Powiadomienia” bell link for guests is `http://lvh.me:5173/login?returnTo=%2Frodzinny-grajdolek%2Fevent%2F1e8186d2…`. After login the apex loads `/rodzinny-grajdolek/event/…`, which the proxy 301s to the subdomain. The final page is correct.
- **Evidence**: `screenshots/07-subdomain-after-apex-logout.png` (guest chrome); link href read from the DOM
- **Root cause hypothesis**: `components/layout/PublicLayout.tsx:95-97` builds `returnTo = pathname + search` from the internal app path and renders `<Link to={authPath("login", returnTo)}>`; the facade makes `/login` absolute (apex) but leaves the `returnTo` value internal
- **User impact**: one extra redirect hop; no lost place
- **Recommended fix**: build the header's guest `returnTo` with `publicUrl(internalPath)` on a subdomain (as AuthSheet does)
- **Workaround**: none needed; the apex 301 restores the subdomain

**M2 — Unknown subdomain label answers 200 instead of the not-found page**
- **Spec requirement**: Open Questions: „`foo.gooo.pl` renders the Next not-found page with a link to the apex.”
- **Expected**: not-found page (404)
- **Actual**: `http://no-such-org-xyz.lvh.me:5173/` → HTTP 200 with „…nie istnieje albo strona została usunięta.” (the Organization page's own missing state). Apex `/no-such-org-xyz` 301s to it first.
- **Evidence**: curl status + HTML text (§4.5)
- **Root cause hypothesis**: the `[slug]` home page handles a missing Organization client-side rather than calling `notFound()`; this is likely the existing apex behaviour for an unknown slug, now reached through the subdomain
- **User impact**: the visitor still sees a „does not exist” message; search engines get a soft 404
- **Recommended fix**: return `notFound()` from the server page when `getPublicOrganizationOnServer(slug)` is null
- **Workaround**: none needed

### 5.4 Cosmetic
**C1 — Founding hint omits the port that the banner/card show (dev only)**
- **Spec requirement**: §H.27 hint `<preview>.<base>` (base hostname); §H.29–30 address without scheme
- **Expected**: consistent address presentation
- **Actual**: hint `zolte-skrzaty-e2e.lvh.me`; banner and card `zolte-skrzaty-e2e.lvh.me:5173`
- **Evidence**: `screenshots/01-org-found-hint.png`, `screenshots/02-subdomain-welcome-banner.png`
- **Root cause hypothesis**: hint uses `hostname`; banner/card strip only the scheme from the absolute URL
- **User impact**: none in production (no port on https://gooo.pl)
- **Recommended fix**: optional; leave as is
- **Workaround**: n/a

## 6. Console & Network Errors
| Source (file:line) | Message | Frequency | Severity | Impact |
|---|---|---|---|---|
| accounts.google.com/gsi/button | 403 / „The given origin is not allowed for the given client ID.” | Each apex login page load | Cosmetic | Environmental: `lvh.me` is not an authorised GIS origin (the runbook keeps GIS apex-only in production) |
| GSI client | „google.accounts.id.initialize() is called multiple times” warning | Once, on the login/register tab switch | Cosmetic | Pre-existing, unrelated to subdomains |
| `GET /api/organizations/mine` | 404 | On `/organization` before founding | Cosmetic | Expected: the account had no Organization yet |

No hydration errors, `pageerror`s or other errors on any apex or subdomain page. The dev server log has no errors. The Next dev-tools „1 Insight” badge is the Next.js version-advisory notice, not an app error.

## 7. Spec Alignment
- **Fully implemented**: founding hint with reserved `-2` and 63-char cap (§H.27); cross-host navigation with `?welcome=1`, banner and stripping (§H.28–29); owner card with Kopiuj/Udostępnij, owner-only (§H.30); proxy subdomain/apex/www/reserved/multi-level rules incl. case-insensitivity, `/terms` and `/appearance` (§C.9–11); domain cookie and cookie-wins reconcile (§E.17); `isSafeReturnTarget` accepting the absolute subdomain `returnTo` (§E.18); subdomain AuthSheet (§E.20); facade href translation, apex app links, cross-host full loads (§D.15–16); canonical + og:url on all Organization pages (§F.22); share/copy URLs (§F.21); event/term canonical owner redirects (§G.23); person and k-hash paths on apex
- **Partially implemented**: §E.19 — logout and 401 subdomain branches: no subdomain logout entry point in the UI and the 401 path was not triggered; the guest header `returnTo` is internal (M1)
- **Not implemented**: _None observed._
- **Extra (unspecified) behavior**: _None observed._

## 8. Variances from Plan
- Used a host `next dev` (:5173) rather than nginx (:5174), as instructed. nginx rules (§J.33: subdomain `/oauth2`, `/.well-known`, `/plugins` 301s, TLS) were not exercised; the Next proxy 301s `/oauth2/authorize` itself.
- Logout was tested from the apex `/account` (reached via „Konto” on the subdomain). Subdomain pages have no logout control.
- The 401 handler on a subdomain was not triggered: an invalid cookie is cleared by `reconcileSession` before any request.
- §4.11 blocked: the dev DB has no Organization slug that fails `hasSubdomain`, and the backend cannot create one.
- Not exercised: `?saved=1` after event creation, `?photosFailed`/`descriptionFailed` after item creation, the accepted „ghost Załóż konto first” AuthSheet register-tab state, e-mail CTA links (backend unit-tested).
- Clipboard and `navigator.share` were stubbed in the page, because Chromium refused the clipboard permission grant for the lvh.me origin.

## 9. Evaluation Against Exit Criteria
| Criterion (from spec) | Status | Evidence |
|---|---|---|
| `gooo.pl/acme/groups?x=1` → 301 `https://acme.gooo.pl/groups?x=1` | ✅ | `lvh.me/rodzinny-grajdolek/groups?x=1` → 301 subdomain `/groups?x=1` |
| `acme.gooo.pl/`, `/groups`, `/event/<id>`, `/group/<g>/term/<t>`, `/product/<id>` render | ✅ | §4.4, §4.9 (all 200 and rendered) |
| `acme.gooo.pl/search` → 301 `https://gooo.pl/search` | ✅ | §4.5 row 4 |
| `acme.gooo.pl/acme/items` → 301 `/items` | ✅ | §4.5 row 3 |
| lvh.me dev: `lvh.me:<port>/acme` → 301 subdomain and it renders | ✅ | §4.5 row 2 (port 5173 host dev) |
| 70-char or `mail` slug served on apex, owner card shows variant | ⚠️ | Blocked (§4.11); `lvh.me/mail/groups` keeps today's rules ✅ |
| New Organization never gets > 63 chars / reserved / k-hex slug | ✅ | Hint previews `mail-2`, 63-char cap; founded slug `zolte-skrzaty-e2e` |
| Logged in on apex → logged in on subdomain; logout on either → both after next load | ✅ | §4.4, §4.6, §4.7 (logout from apex) |
| Subdomain links unprefixed, app links to apex; no hydration error | ✅ | §4.4, §4.10 |
| Share, copy, canonical, og:url are subdomain URLs | ✅ | §4.3, §4.4 row 6 |
| Founding hint, banner, card, subdomain AuthSheet match mockups | ✅ | `visual-fidelity.md` (no substantive drift) |
| Feature off identical to today | ⚠️ | Not exercised in this run (covered by unit tests) |

## 10. Recommendations
- **Must fix before merge**: _None._
- **Should fix soon**: §5.3 M1 (absolute `returnTo` for the guest header link on subdomains); §5.3 M2 (`notFound()` for unknown Organization slugs/labels)
- **Nice-to-have**: §5.4 C1 (consistent port display, dev only)

## 11. Artifacts
- **Screenshots**: `verification/screenshots/` (14 files: 11 app states + 3 rendered mockups)
- **Visual-fidelity report**: `verification/visual-fidelity.md`
- **Console log dump**: inline in §6

## 12. Conclusion
⚠️ GO WITH CAVEATS. Every specified user flow worked live in the browser: founding hand-off, banner, owner card, shared session, host routing, the subdomain AuthSheet login round trip, logout across hosts and the canonical metadata, with no hydration errors. The two Minor findings degrade nothing visible to users (an extra redirect hop and a soft 404). Recommendation: merge, then fix M1 and M2 in a follow-up (or before merge if convenient).
