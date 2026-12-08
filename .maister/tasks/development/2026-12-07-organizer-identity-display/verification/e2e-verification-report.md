# E2E Verification Report

## TL;DR
Verdict: **GO**. 6 of 6 planned scenarios passed live in the browser (Next.js dev on :5173 + FastAPI on :8080), with 0 discrepancies.
Every party URL of a person who owns an Organization (`/<party-id>`, `/items`, `/meetings`, `/groups`, `/group/<gid>/terms`) landed on the `/<org-slug>/…` equivalent with `?query` kept. The hop is a history replace: Back skips the party URL.
The owner (`is_me`) stays on `/<party-id>` with the „Prowadzisz organizację …” card. People without an Organization get working groups and group-terms pages. Organization meetings and the nearest date list own dates only. Moje rezerwacje shows „od {Organization}”.

## Key Decisions
- Test data was seeded through the backend HTTP API (registration, organization, groups, terms, events, items, attendance, personal take). Fresh `e2e-*-722501@example.com` / `e2e-osobae-722703@example.com` accounts used the throwaway password `secret123`.
- A second Organization owner (E) was seeded to prove the own-only nearest date. E attends a foreign event that starts earlier than E's own event. B's own term was earlier than the foreign event, so B's data could not show this.
- The redirect skeleton was captured by delaying `/api/public/parties/**` by 2.5 s with a Playwright route. The same run recorded the main-frame URL sequence.

## Open Questions / Risks
- Name spots N2–N5 (term lister, „ustal szczegóły z …”, item chat header, swap proposer) were not exercised live. Only N1 (Moje rezerwacje) was. The other four rely on backend tests from the earlier phase.
- The ≤60 s shared-cache window could not be observed: the dev setup has no shared cache, and the first anonymous read after founding already redirected.

## 1. Identifier
- **Task**: Organizer identity: organization when organizing or listing, person when attending
- **Task path**: C:\Users\karas\Desktop\swaptime\group-thing-app\.maister\tasks\development\2026-12-07-organizer-identity-display
- **Spec**: C:\Users\karas\Desktop\swaptime\group-thing-app\.maister\tasks\development\2026-12-07-organizer-identity-display\implementation\spec.md
- **Date**: 2026-12-08
- **Git ref**: d0beca0 on feature/group-scenes (with uncommitted working-tree changes of this task)
- **Tester**: e2e-test-verifier (maister)

## 2. Test Environment
| Field | Value |
|---|---|
| Base URL | http://localhost:5173 (Next.js dev, `/api` rewritten to FastAPI :8080) |
| Browser | Chromium via Playwright MCP (plugin_maister_playwright) |
| Viewport | 390×844 (phone-first, as the mockups) |
| Auth context | anonymous; Person B (`e2e-osobab-722501`, Organization owner); Person C (`e2e-osobac-722501`, GUEST) |
| Test data | Seeded live through the public API: A `e1f71111-…` (ORGANIZER, no Organization, PUBLIC circle „E2E Krag A 722501” + term in 7 days); B `f833d94d-…` → Organization `e2e-org-b-722501` with own circle + term (16 Dec), own event (18 Dec), one GIFT item, attending D's event (17 Dec); D `1b7bda2f-…` with event „E2E Obce wydarzenie D”; C took B's item (personal GIFT); E `2a39766d-…` → `e2e-org-e-722703` with own event (28 Dec) + item, attending D's event (17 Dec) |

## 3. Executive Summary
**Verdict**: ✅ GO

| Metric | Count |
|---|---|
| Scenarios planned | 6 |
| Scenarios executed | 6 |
| Passed | 6 |
| Failed | 0 |
| Blocked | 0 |
| Pass rate | 100% |
| Critical issues | 0 |
| Major issues | 0 |
| Minor issues | 0 |
| Cosmetic issues | 0 |

The main goal of this phase was to prove the client redirects live, and all five redirect targets worked in a real browser. Each one showed the sub-page skeleton, then replaced the history entry and kept `?query`. Going Back skipped the party URL, so there was no bounce loop. The owner exception on `/<party-id>` holds, while the owner's `/meetings` still redirects. Pages for people without an Organization render the person strip, the group card and the term hero. Not-found and empty states use the neutral copy from the spec. The only console errors came from Google Sign-In rejecting the localhost origin (pre-existing, unrelated) and from expected 404s.

## 4. Verification Scenarios

### 4.1 Person without an Organization: groups and group terms pages — ✅ Passed
- **User story / acceptance criterion**: R3, R5; story "organizer without an Organization … working pages"
- **Preconditions**: anonymous visitor; Person A (ORGANIZER, no Organization) with PUBLIC circle „E2E Krag A 722501” and one upcoming term

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/<A>/groups` | Page renders, no redirect, person strip „← Profil”, „Grupy” + count, group card | URL unchanged; header „E2E Osobaa 722501 ← Profil” → `/<A>`; „Grupy · 1 grupa”; card „Najbliższy: Wt 15 gru, 10:35 · 1 termin →” | ✅ |
| 2 | Click the group card | Navigates to `/<A>/group/<gid>/terms` | Navigated; title „E2E Krag A 722501 · E2E Osobaa 722501” | ✅ |
| 3 | Inspect the terms page | Person strip, „← Wszystkie grupy” → `/<A>/groups`, „Grupa” badge, next-term card linking `/<A>/group/<gid>/term/<tid>` | All present; term link uses the party prefix | ✅ |
| 4 | API check | `GET /api/public/parties/{A}/groups[/{gid}/terms]` 200, `owner.slug=null`, `public, max-age=0, s-maxage=60` | As expected | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/01-person-a-groups.png`, `screenshots/02-person-a-group-terms.png`
- **Acceptance criteria checklist**:
  - [x] `/<party-id>/groups` lists the PUBLIC group
  - [x] `/<party-id>/group/<gid>/terms` renders the terms page
  - [x] No redirect for a person without an Organization

### 4.2 Anonymous visitor on party URLs of an Organization owner — ✅ Passed
- **User story / acceptance criterion**: R2, R4; story "visitor following an old `/<party-id>…` link"
- **Preconditions**: anonymous; Person B owns Organization `e2e-org-b-722501`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/<B>` | Lands on `/e2e-org-b-722501` | Final URL `/e2e-org-b-722501`, h1 „E2E Org B 722501” | ✅ |
| 2 | Go Back | Returns to the page before `/<B>` (replace, no loop) | Back went to A's group terms page | ✅ |
| 3 | Open `/<B>/items?mode=GIFT&e2e=1` | Lands on `/e2e-org-b-722501/items?mode=GIFT&e2e=1` | Exactly that, query kept | ✅ |
| 4 | Open `/<B>/meetings` | Lands on `/e2e-org-b-722501/meetings` | As expected | ✅ |
| 5 | Open `/<B>/groups` | Lands on `/e2e-org-b-722501/groups` | As expected | ✅ |
| 6 | Open `/<B>/group/<gid>/terms?from=e2e` | Lands on `/e2e-org-b-722501/group/<gid>/terms?from=e2e` | As expected, query kept | ✅ |
| 7 | Delay party reads by 2.5 s, open `/<B>/meetings?e2e=skeleton` | The existing skeleton, then the hop | Skeleton shown; main-frame URLs `/<B>/meetings?e2e=skeleton` → `/e2e-org-b-722501/meetings?e2e=skeleton` | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/03-anon-profile-redirected-to-org.png`, `screenshots/04-anon-items-redirected-query-kept.png`, `screenshots/05-anon-meetings-redirected-own-dates-only.png`, `screenshots/06-anon-groups-during-redirect.png`, `screenshots/07-anon-group-terms-redirected.png`, `screenshots/08-redirect-skeleton-meetings.png`
- **Acceptance criteria checklist**:
  - [x] All four requested party URLs (and group terms) land on the `/<org-slug>/…` equivalent
  - [x] `?query` kept
  - [x] Replace navigation (Back skips the party URL)
  - [x] Existing skeleton shown during the hop

### 4.3 Owner (is_me) exception — ✅ Passed
- **User story / acceptance criterion**: R4 (is_me exception), R8; story "owner keeps the profile editor"
- **Preconditions**: logged in as B through the `/login` form

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/<B>` | No redirect; profile editor; R8 card | URL stays `/<B>`; „Zmień design”, „Dodaj baner”, gallery editor; card „Prowadzisz organizację E2E Org B 722501 / Odwiedzający ten adres trafiają na stronę organizacji. / Przejdź do strony organizacji” | ✅ |
| 2 | Open `/<B>/meetings` | Redirects to `/e2e-org-b-722501/meetings` | Redirected | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/09-owner-profile-stays-with-org-card.png`, `screenshots/10-owner-meetings-redirected.png`
- **Acceptance criteria checklist**:
  - [x] Owner stays on `/<party-id>` with the editor
  - [x] R8 copy exact
  - [x] Owner is redirected on `/meetings`

### 4.4 Organization dates are own-only — ✅ Passed
- **User story / acceptance criterion**: R1; story "visitor on `/<org-slug>/meetings` … only dates the Organization runs"
- **Preconditions**: B attends D's event „E2E Obce wydarzenie D 722501” (17 Dec; B is shown among its participants). E attends the same event and has its own event on 28 Dec.

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | View `/e2e-org-b-722501/meetings` | B's term + own event only | „2 zaplanowane spotkania”: „E2E Krag B” (16 Dec) and „E2E Wlasne wydarzenie B” (18 Dec); D's event absent | ✅ |
| 2 | API `GET /api/public/organizers/e2e-org-b-722501/meetings` | Same two names | `['E2E Krag B 722501', 'E2E Wlasne wydarzenie B 722501']` | ✅ |
| 3 | Open `/<E>/items` | Redirect + nearest = E's own event (28 Dec), not the earlier attended event (17 Dec) | Redirected to `/e2e-org-e-722703/items`; nearest „WYDARZENIE pon 28 gru · E2E Wlasne E 722703” | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/05-anon-meetings-redirected-own-dates-only.png`, `screenshots/11-org-e-items-nearest-own-only.png`
- **Acceptance criteria checklist**:
  - [x] Organization meetings exclude dates the founder attends as a guest
  - [x] Own event listed
  - [x] Nearest on `/<org-slug>/items` is own-only

### 4.5 Name spot N1: Moje rezerwacje — ✅ Passed
- **User story / acceptance criterion**: R6 N1; story "taker … sees the Organization's name"
- **Preconditions**: logged in as C, who took B's „E2E Rower B 722501” (personal pickup, GIFT)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/items/reserved` | Row „od E2E Org B 722501” | „E2E Rower B 722501 · od E2E Org B 722501 · Odbiór osobisty · Za darmo · Czeka na potwierdzenie” | ✅ |
| 2 | Reserver stays a person (cross-check on B's profile, step 4.3) | „przez E2E Osobac 722501” | As expected | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/12-moje-rezerwacje-owner-org-name.png`, `screenshots/09-owner-profile-stays-with-org-card.png`
- **Acceptance criteria checklist**:
  - [x] N1 shows the Organization name
  - [x] Reserver name stays the person

### 4.6 Empty and not-found states on party group routes — ✅ Passed
- **User story / acceptance criterion**: R3 (empty list 200, 404s), R9 (neutral copy), mockup empty state
- **Preconditions**: C (GUEST, no groups); unknown party id; A's URL with B's group id

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/<C>/groups` | „0 grup” + „{name} nie ma teraz publicznych grup” | „Grupy · 0 grup · E2E Osobac 722501 nie ma teraz publicznych grup” | ✅ |
| 2 | Open `/00000000-0000-4000-8000-000000000000/groups` | „Ta strona nie istnieje albo nie jest publiczna.” | Exactly that | ✅ |
| 3 | Open `/<A>/group/<B's gid>/terms` | 404 „Ta grupa nie istnieje albo nie jest publiczna.” | Exactly that (API 404) | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/13-person-groups-empty-state.png`, `screenshots/14-party-groups-not-found.png`
- **Acceptance criteria checklist**:
  - [x] Empty state per mockup
  - [x] Neutral not-found copy (R9)
  - [x] A foreign group under a party prefix 404s

## 5. Discrepancies

### 5.1 Critical
_None observed._

### 5.2 Major
_None observed._

### 5.3 Minor
_None observed._

### 5.4 Cosmetic
_None observed._

## 6. Console & Network Errors
| Source (file:line) | Message | Frequency | Severity | Impact |
|---|---|---|---|---|
| accounts.google.com/gsi/button | 403 + „[GSI_LOGGER]: The given origin is not allowed for the given client ID.” | each `/login` render (2×) | Minor | Pre-existing dev configuration (localhost origin not allowed for the Google client); unrelated to this task |
| /api/organizations/mine | 404 | 4× while logged in as C | Minor | Expected: C has no Organization |
| /api/public/parties/0000…/groups, /api/public/parties/{A}/groups/{B gid}/terms | 404 | 1× each | Minor | Expected: the deliberate not-found probes in 4.6 |

No application errors or warnings from the changed code.

## 7. Spec Alignment
- **Fully implemented**: R1 (own-only meetings and nearest on Organization URLs), R2 (Organization-first `owner` on party items/meetings/groups; checked over the API), R3 (two new party group reads, PUBLIC cache header, empty list, 404s), R4 (all five client redirects, `?query` kept, replace, is_me exception), R5 (person group pages), R6 N1, R8 (owner card copy), R9 (neutral not-found copy)
- **Partially implemented**: R6 N2–N5 were not exercised live (not a gap found, only uncovered here)
- **Not implemented**: _None._
- **Extra (unspecified) behavior**: _None._

## 8. Variances from Plan
- Data was seeded over the backend API (`http://localhost:8080`) by a throwaway script in the session scratchpad instead of through UI flows. Login used the real `/login` form.
- A second Organization owner (E) was added to make the own-only nearest date observable.
- The „Kolejne terminy” list on the person group-terms page was not rendered: the seeded group has a single term, which the hero shows.
- Name spots N2–N5 were skipped (best-effort scope: one spot was required).
- The ≤60 s shared-cache window was not observable in the dev topology (no nginx cache between Next dev and the backend).

## 9. Evaluation Against Exit Criteria
| Criterion (from spec) | Status | Evidence |
|---|---|---|
| R1 Own dates on Organization URLs | ✅ | 4.4; `screenshots/05-anon-meetings-redirected-own-dates-only.png`, `screenshots/11-org-e-items-nearest-own-only.png` |
| R2 Organization-first owner on party reads | ✅ | API probes: party items/meetings return `owner.slug = "e2e-org-b-722501"`, display name „E2E Org B 722501” |
| R3 New public party group reads | ✅ | 4.1, 4.6; cache-control `public, max-age=0, s-maxage=60` |
| R4 Client redirects (every viewer, `?query`, replace, is_me exception) | ✅ | 4.2, 4.3 |
| R5 Person group pages | ✅ | `screenshots/01-person-a-groups.png`, `screenshots/02-person-a-group-terms.png` |
| R6 Name spots | ✅ | N1 live (`screenshots/12-moje-rezerwacje-owner-org-name.png`); N2–N5 not exercised |
| R8 Owner card copy | ✅ | `screenshots/09-owner-profile-stays-with-org-card.png` |
| R9 Neutral not-found copy | ✅ | `screenshots/14-party-groups-not-found.png` |

## 10. Recommendations
- **Must fix before merge**: _None._
- **Should fix soon**: _None._
- **Nice-to-have**: a future E2E pass covering name spots N2–N5 and a multi-term group (the „Kolejne terminy” list) on a person's group-terms page (see §8)

## 11. Artifacts
- **Screenshots**: `verification/screenshots/` (14 files)
- **Visual-fidelity report**: `verification/visual-fidelity.md`
- **Console log dump**: inline in §6

## 12. Conclusion
Verdict: GO. Every redirect promised by the spec works in a real browser: `?query` is kept, history is replaced and the owner exception holds. Person group pages, own-only Organization dates and the N1 name spot behave as specified, with no defects found. Recommendation: merge, optionally after a short live check of name spots N2–N5.
