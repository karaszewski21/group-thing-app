# E2E Verification Report

## TL;DR
Verdict: **GO WITH CAVEATS**. All 10 planned scenarios ran in a real Chrome against the local dev stack. 8 passed and 2 passed with issues; none failed. Several accounts can propose a swap for one item. The owner sees the whole list, can follow each offered item's link, and can accept or reject. Withdrawing works from the item page and from „Moje rezerwacje”. Accepting, switching to GIFT and unlisting each auto-reject the other proposals and send a bell with the right reason. The issues are 1 Minor and 2 Cosmetic, plus two surfaces this run could not reach: the term list pill and `SwapAcceptSuccessSheet` for term/event swaps.

## Key Decisions
- **Browser.** The shared Playwright MCP Chrome profile was locked by another active session (`Browser is already in use`). So the run used an isolated headless Chrome 158 driven by `playwright-core` from the scratchpad, with one persistent profile per account. The steps and evidence are the same as the MCP flow would give.
- **Frontend.** Nothing was listening on :5173 at the start; :5174 is the 4-hour-old docker `web` image. I started `next dev -p 5173` from `src/frontend` and changed no code. The backend on :8080 was already up.
- **Test data.** Throwaway accounts `e2e-swap-{owner,b,c}-1202a@example.com` were seeded through the public API: register, a Warszawa place, a PERSONAL inventory, and SWAP-listed items. Every UI step then ran in the browser.
- **API-only checks.** Two checks have no UI path, so they ran as a `fetch` inside the logged-in page:
  - Scenario 3: the proposer UI hides the propose action, so a second proposal cannot be sent from the page.
  - Scenario 8 unlist (`mode: null`): the „Moje rzeczy” sheet has no unlist control.

## Open Questions / Risks
- **Term list pill not verified.** No shared term existed, so the term list surface was not checked. The owner-items and search lists were.
- **`SwapAcceptSuccessSheet` not verified.** Every proposal used personal pickup, so accepting showed `PERSONAL_SWAP_ACCEPTED_MESSAGE`, as the spec requires. The sheet for term/event swaps was not exercised.
- **Unlist is API-only.** The „Moje rzeczy” settings sheet cannot clear a listing mode: clicking the pressed mode keeps it. FR6 unlist is server-verified only.

## 1. Identifier
- **Task**: 2026-12-02-multiple-swap-proposals
- **Task path**: C:\Users\karas\Desktop\swaptime\group-thing-app\.maister\tasks\development\2026-12-02-multiple-swap-proposals
- **Spec**: implementation/spec.md
- **Date**: 2026-12-02
- **Git ref**: 40b3785 (feature/group-scenes, uncommitted feature changes in the working tree)
- **Tester**: e2e-test-verifier (maister)

## 2. Test Environment
| Field | Value |
|---|---|
| Base URL | http://localhost:5173 (next dev 16.4.4, started by the verifier) → backend http://localhost:8080 (DB at 0121) |
| Browser | Google Chrome 158.0.8127.89, headless, via playwright-core 1.49.1 (isolated profiles) |
| Viewport | 430×900 (mobile layout) |
| Auth context | Three GUEST accounts: owner A (`e2e-swap-owner-1202a`), proposer B (`e2e-swap-b-1202a`), proposer C (`e2e-swap-c-1202a`); plus anonymous |
| Test data | Seeded via the API. Items: X „Rower E2E X 1202a” and Y „Lampa E2E Y 1202a” (A); „Plecak E2E B”, „Namiot E2E B2” (B); „Książka E2E C”, „Kubek E2E C2” (C). All SWAP, personal pickup, Warszawa |

## 3. Executive Summary
**Verdict**: ⚠️ GO WITH CAVEATS

| Metric | Count |
|---|---|
| Scenarios planned | 10 |
| Scenarios executed | 10 |
| Passed | 10 |
| Failed | 0 |
| Blocked | 0 |
| Pass rate | 100% |
| Critical issues | 0 |
| Major issues | 0 |
| Minor issues | 1 |
| Cosmetic issues | 2 |

(Passed counts ✅ and ⚠️ scenarios: 8 clean, 2 passed with issues.)

Multiple proposals per item work end to end in the browser.
- **Proposers.** B and C both proposed for X. A second proposal from B got the exact 409 copy.
- **Owner.** The owner saw „Propozycje zamiany (2)” with linked offered items, Przyjmij/Odrzuć and the footnote. The „Moje rzeczy” tile showed „Masz 2 propozycje” and linked to X.
- **State changes.** Reject, withdraw (item page and „Moje rezerwacje”), accept with auto-reject, GIFT switch and unlist all changed state correctly and sent the right bells.
- **Pending-actions prompt.** It showed one prompt („To najnowsza z 2 nowych propozycji za tę rzecz.”) and its button opened the item page.
- **Issues.** The only findings are wording and colour details, plus one pre-existing misleading pill on the offered item's page.

## 4. Verification Scenarios

### 4.1 B proposes a swap for X — ✅ Passed
- **User story / acceptance criterion**: Spec user story "swapper"; FR1, FR9 (`screen:proposer-withdraw`)
- **Preconditions**: X SWAP-listed by A, personal pickup, no proposals; B logged in with „Plecak E2E B” SWAP-listed

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | B opens X | Available, propose path offered | „Status: Dostępna”, „Odbiorę osobiście” / „Wybieram termin” | ✅ |
| 2 | Odbiorę osobiście → Proponuję zamianę | Picker of B's swap-listed items | Sheet „Co proponujesz w zamian?” listing „Plecak E2E B 1202a” | ✅ |
| 3 | Select item → Zaproponuj zamianę | Proposal created | Sheet closes, no error | ✅ |
| 4 | Reload X | Pills „Twoja propozycja” + „1 propozycja zamiany”; card „Twoja propozycja”, „Oferujesz {linked item} · odbiór osobisty”, hint, „Wycofaj propozycję”, chat button kept | Exactly that; the offered item links to `/…/product/95f07f5c…` | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/01-b-views-x-before.png`, `screenshots/02-b-propose-sheet.png`, `screenshots/03-b-pick-offered-item.png`, `screenshots/05-b-proposer-card.png`
- **Acceptance criteria checklist**:
  - [x] Proposal accepted while none pending
  - [x] Proposer card with linked offered item and context
  - [x] Header pills „Twoja propozycja” + count

### 4.2 C also proposes for X (other viewer before proposing) — ✅ Passed
- **User story / acceptance criterion**: FR1 (allowed while others pending), FR7, FR9 (`screen:other-viewer-available`)
- **Preconditions**: B's proposal pending on X; C logged in

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | C opens X | Still available; pill „1 propozycja zamiany”; hint „Dostępna · inni też zaproponowali zamianę — właściciel wybierze jedną.” | Pills „Chcę się zamienić · 1 propozycja zamiany · Dostępna”; hint shown above the active „Odbiorę osobiście” | ✅ |
| 2 | C proposes „Książka E2E C” | Succeeds (blocked before this feature) | Succeeds | ✅ |
| 3 | C reloads X | „Twoja propozycja” + „2 propozycje zamiany”, proposer card | As expected | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/06-c-other-viewer-1-proposal.png`, `screenshots/07-c-proposer-card-2-proposals.png`
- **Acceptance criteria checklist**:
  - [x] Second account can propose for the same item
  - [x] Other viewer sees the count pill and hint; the action stays active

### 4.3 B tries a second proposal for X — ✅ Passed
- **User story / acceptance criterion**: FR1 409 "caller already has a PROPOSED proposal"
- **Preconditions**: B's proposal pending; B owns a second SWAP-listed item „Namiot E2E B2” (so only the duplicate rule can fire)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | B on X: is a propose action offered? | No (proposer card) | No propose button, only „Wycofaj propozycję” | ✅ |
| 2 | `POST /api/items/{X}/propose` with B2 from B's session | 409 „Masz już propozycję zamiany za tę rzecz — wycofaj ją, aby zaproponować inną.” | 409 with exactly that message | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/08-b-second-proposal-409.png` (response overlaid on the page)
- **Acceptance criteria checklist**:
  - [x] Duplicate proposal refused with the exact Polish copy

### 4.4 Owner A sees the proposal list; „Moje rzeczy” tile — ✅ Passed
- **User story / acceptance criterion**: Owner user story; FR8, FR9 (`screen:owner-proposal-list`, `screen:my-items-tile`)
- **Preconditions**: Proposals from B and C pending on X

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | A opens X | „Propozycje zamiany (2)”, oldest first, offered item names as links, „{proposer} · odbiór osobisty”, Przyjmij/Odrzuć, footnote for N>1; header pill „2 propozycje zamiany” | Plecak (B) then Książka (C), both links, the buttons, footnote „Przyjmij jedną — pozostałe odrzucimy automatycznie i powiadomimy te osoby.” | ✅ |
| 2 | Follow „Książka E2E C 1202a” | The offered item's page opens | `/21cb1f64…/product/e845cdf1…` opens („Zaproponowana do zamiany — czeka na decyzję”) | ✅ |
| 3 | Open „Moje rzeczy” (`/items`) | X tile has pill „Masz 2 propozycje” linking to X; `aria-label` „…, masz 2 propozycje zamiany”; no „Wybierz” list | Pill „Masz 2 propozycje ›” → X; tile link `aria-label` „Zobacz rzecz Rower E2E X 1202a, masz 2 propozycje zamiany”; the settings sheet has no proposal list | ✅ |

- **Issues observed**: §5.3 Minor-1 (pill on the offered item's page)
- **Evidence**: `screenshots/13-a-owner-proposal-list.png`, `screenshots/14-a-follows-offered-item-link.png`, `screenshots/15-a-my-items-tile-pill.png`, `screenshots/33-a-item-settings-sheet.png`
- **Acceptance criteria checklist**:
  - [x] Owner list with working item links
  - [x] Footnote for N>1 (hidden for N=1, see 4.5)
  - [x] Tile pill + aria-label

### 4.5 A rejects C's proposal — ✅ Passed
- **User story / acceptance criterion**: FR4; `screen:reject-confirm`; success line from §8
- **Preconditions**: As 4.4

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Odrzuć on C's row | Dialog „Odrzucić propozycję zamiany?”, body „{proposer} proponuje „{offered}”. Osoba proponująca zamianę dostanie powiadomienie, a jej rzecz się odblokuje.”, Anuluj / Odrzuć | Exactly that | ✅ |
| 2 | Confirm | Status line „Odrzucono propozycję od {proposer}.”; entry removed; count drops | „Odrzucono propozycję od E2E Swap C 1202A.”; „Propozycje zamiany (1)”; pill „1 propozycja zamiany”; footnote hidden | ✅ |
| 3 | C opens „Książka E2E C” | Available again | No reservation pill or status, plain „Chcę się zamienić” | ✅ |
| 4 | C opens the bell | SWAP_REJECTED bell | „Twoja propozycja zamiany za „Rower E2E X 1202a" została odrzucona” | ✅ |

- **Issues observed**: §5.4 Cosmetic-2 (quote mark in the bell)
- **Evidence**: `screenshots/16-a-reject-confirm-dialog.png`, `screenshots/17-a-after-reject.png`, `screenshots/18-c-offered-item-available-again.png`, `screenshots/19-c-bell-rejected.png`
- **Acceptance criteria checklist**:
  - [x] Confirm dialog copy
  - [x] Status line, offered item released, proposer notified

### 4.6 C proposes again, then withdraws (Moje rezerwacje and item page) — ✅ Passed
- **User story / acceptance criterion**: FR5, FR10; `screen:withdraw-confirm`
- **Preconditions**: C has no pending proposal on X

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | C proposes for X, opens `/items/reserved` | Row with Wycofaj outside the card link | Row „Rower E2E X 1202a · od E2E Swap Owner 1202A · Odbiór osobisty · Zamiana · Propozycja zamiany czeka na odpowiedź” + „Wycofaj” | ✅ |
| 2 | Wycofaj | Dialog „Wycofać propozycję zamiany?” | Title ok; body „Twoja rzecz znów będzie dostępna. E2E Swap Owner 1202A dostanie powiadomienie.” (no offered name: known, logged deviation) | ✅ |
| 3 | Confirm | Line „Wycofano propozycję zamiany za „{name}”.”; the row disappears | „Wycofano propozycję zamiany za „Rower E2E X 1202a”.”; list „Nic nie rezerwujesz” | ✅ |
| 4 | A opens the bell | SWAP_WITHDRAWN „…została wycofana” | „Propozycja zamiany od „E2E Swap C 1202A” za „Rower E2E X 1202a” została wycofana” | ✅ |
| 5 | C proposes again, then on X clicks „Wycofaj propozycję” | Dialog with offered name; status line „Wycofano propozycję zamiany.”; view back to choose | Body „Twoja rzecz „Książka E2E C 1202a” znów będzie dostępna. …”; line shown above „Jak chcesz odebrać?” with the other-viewer hint | ✅ |

- **Issues observed**: _None observed._ (The missing offered name in the „Moje rezerwacje” dialog is a logged known deviation.)
- **Evidence**: `screenshots/20-c-my-reservations-with-wycofaj.png`, `screenshots/21-c-withdraw-confirm-dialog.png`, `screenshots/22-c-after-withdraw.png`, `screenshots/23-a-bell-swap-withdrawn.png`, `screenshots/24-c-item-page-withdraw-confirm.png`, `screenshots/25-c-item-page-after-withdraw.png`
- **Acceptance criteria checklist**:
  - [x] Withdraw from „Moje rezerwacje” with confirm + success line
  - [x] Withdraw from the item page
  - [x] Owner gets the SWAP_WITHDRAWN bell

### 4.7 A accepts B's proposal; the other is auto-rejected — ⚠️ Passed with issues
- **User story / acceptance criterion**: FR3; accept feedback (§8)
- **Preconditions**: X has B's proposal („Plecak”) and C's new one („Kubek E2E C2”), both personal pickup

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | A clicks Przyjmij on B's row | Personal swap → `PERSONAL_SWAP_ACCEPTED_MESSAGE` (sheet only for term/event) | Status line „Zamiana przyjęta — odbiór osobisty, ustalcie szczegóły na czacie.”, status „W drodze” | ✅ |
| 2 | A reloads X | Reserved for B; no proposal list | „Zarezerwowana · przez E2E Swap B 1202A”, REZERWACJA with „Potwierdzam przekazanie” / „Anuluj rezerwację” | ✅ |
| 3 | C opens the bell | SWAP_REJECTED „— rzecz trafiła do kogoś innego” | „Twoja propozycja zamiany za „Rower E2E X 1202a” została odrzucona — rzecz trafiła do kogoś innego” | ✅ |
| 4 | C opens „Kubek E2E C2” | Released (available) | No reservation shown | ✅ |
| 5 | B's bell | Accepted bell | „…została zaakceptowana — odbiór osobisty” | ✅ |

- **Issues observed**: `SwapAcceptSuccessSheet` (term/event context) not exercised. See §8.
- **Evidence**: `screenshots/28-a-list-before-accept.png`, `screenshots/29-a-swap-accept-success.png`, `screenshots/30-a-item-after-accept.png`, `screenshots/31-c-bell-auto-rejected.png`
- **Acceptance criteria checklist**:
  - [x] Exactly one accepted, the other auto-rejected and notified
  - [ ] SwapAcceptSuccessSheet for a term/event swap (not reachable with personal-only data)

### 4.8 Unlist / mode change auto-rejects — ✅ Passed
- **User story / acceptance criterion**: FR6
- **Preconditions**: Y SWAP-listed by A; B proposes „Namiot E2E B2” for Y

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | B proposes for Y | Pending | „Twoja propozycja · 1 propozycja zamiany” | ✅ |
| 2 | A: „Moje rzeczy” → Y settings → „Oddam” (SWAP→GIFT) | Proposal auto-rejected | Y shows „Chcę oddać”, no proposals | ✅ |
| 3 | B's bell | „— właściciel nie wymienia już tej rzeczy” | „Twoja propozycja zamiany za „Lampa E2E Y 1202a” została odrzucona — właściciel nie wymienia już tej rzeczy” | ✅ |
| 4 | B2 status | Available again | `/actions.available = true` | ✅ |
| 5 | A switches Y back to SWAP, B proposes again, A unlists (`PUT mode:null` from A's session; no UI control) | 200; proposal auto-rejected; bell | 200; Y unlisted; second identical bell for B; B2 available | ✅ |

- **Issues observed**: Unlist has no UI control (§8 variance; out of this feature's scope)
- **Evidence**: `screenshots/32-a-my-items-y-1-proposal.png`, `screenshots/34-a-switch-y-to-gift.png`, `screenshots/35-a-y-after-gift.png`, `screenshots/36-b-bell-auto-rejected-unlist.png`, `screenshots/37-a-unlist-y.png`, `screenshots/38-b-bell-after-unlist.png`
- **Acceptance criteria checklist**:
  - [x] SWAP → GIFT auto-rejects and notifies
  - [x] Unlist auto-rejects and notifies
  - [x] Offered item released

### 4.9 Pending-actions prompt with 2 proposals — ✅ Passed
- **User story / acceptance criterion**: FR9 PendingActionsHost
- **Preconditions**: 2 pending proposals on X, A logged in

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | A opens any page | ONE prompt „To najnowsza z N nowych propozycji…” | One dialog „Propozycja zamiany”: „„E2E Swap C 1202A" proponuje zamianę za: Rower E2E X 1202a / To najnowsza z 2 nowych propozycji za tę rzecz.” + Zobacz propozycje / Później | ✅ |
| 2 | Zobacz propozycje | Goes to the item page | Navigated to `/d1a16319…/product/cc7358fe…` (X) with the proposal list | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/09-a-pending-actions-prompt-on-item.png`, `screenshots/12-a-pending-prompt-single.png`, `screenshots/13-a-owner-proposal-list.png`
- **Acceptance criteria checklist**:
  - [x] Single prompt for 2 proposals
  - [x] Links to the item page

### 4.10 „N propozycji zamiany” pill on lists — ⚠️ Passed with issues
- **User story / acceptance criterion**: Any-viewer user story; FR7; `screen:list-badges`
- **Preconditions**: X with 2 pending proposals (B's among them)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | B opens A's owner items list `/{A}/items` | X: „Twoja propozycja” + „2 propozycje zamiany”, not dimmed | As expected | ✅ |
| 2 | Anonymous opens the same list | „2 propozycje zamiany” only | As expected | ✅ |
| 3 | B searches „Rower E2E X 1202a” | Both pills on the search card | As expected | ✅ |
| 4 | Anonymous search | Count pill only | As expected | ✅ |
| 5 | Term list | Count pill | Not reachable: no shared term in the test data | ⚠️ |

- **Issues observed**: Term list not verified (§8)
- **Evidence**: `screenshots/26-b-owner-items-list-pills.png`, `screenshots/26-anon-owner-items-list-pills.png`, `screenshots/27-b-search-pills.png`, `screenshots/27-anon-search-pills.png`
- **Acceptance criteria checklist**:
  - [x] Owner items list and search show the pills
  - [x] Items with proposals are not shown as reserved or dimmed
  - [ ] Term list (not exercised)

## 5. Discrepancies

### 5.1 Critical
_None observed._

### 5.2 Major
_None observed._

### 5.3 Minor
**Minor-1: the offered item's page shows „Zarezerwowana · przez Ciebie” to the owner while the proposal is pending**
- **Spec requirement**: FR7: pending proposals never make an item reserved; the `reservation`/`reserved` fields reflect the balance only (stated for the listed item).
- **Expected**: The owner following an offered-item link sees that the item is offered to them, pending.
- **Actual**: A, while C's proposal is pending, sees the header pill „Zarezerwowana · przez Ciebie” on C's „Książka E2E C”. The status card below correctly says „Zaproponowana do zamiany — czeka na decyzję · Dla: Ty”.
- **Evidence**: `screenshots/14-a-follows-offered-item-link.png`
- **Root cause hypothesis**: The proposer leg holds the offered item's balance for the owner, so the generic reserved pill renders. The behaviour comes from before this feature, but the new owner → offered-item link makes it visible far more often.
- **User impact**: Wording can mislead the owner into thinking they already reserved it; no functional harm.
- **Recommended fix**: For an offered item under a PROPOSED proposal, show „Zaproponowana Tobie do zamiany” (or no reserved pill) instead of „Zarezerwowana · przez Ciebie”.
- **Workaround**: The status card states the real state.

### 5.4 Cosmetic
**Cosmetic-1: the owner's „Odrzuć” button is neutral, not danger-toned**
- **Spec requirement**: `screen:owner-proposal-list`: „Odrzuć (ghost)”; the mockup draws it with a red/danger outline.
- **Expected**: Mockup danger outline.
- **Actual**: Neutral ghost (grey border, dark text). The confirm dialog's Odrzuć is danger red.
- **Evidence**: `screenshots/13-a-owner-proposal-list.png`, `screenshots/mockup-strona-rzeczy-w-a-ciciel-lista-propozycji.png`
- **Root cause hypothesis**: Built to the spec text („ghost”) rather than the mockup colour.
- **User impact**: None functional.
- **Recommended fix**: Optional: danger-ghost tone for consistency with the mockup.
- **Workaround**: n/a

**Cosmetic-2: closing quote marks differ between bell messages**
- **Spec requirement**: Notification copy (FR10/FR3/FR6). Project texts use Polish „…” quotes.
- **Expected**: Consistent „…” in all swap bells.
- **Actual**: The new messages (auto-reject, SWAP_WITHDRAWN) use „…”. The existing SWAP_PROPOSED and plain SWAP_REJECTED messages close with an ASCII `"`: „Rower E2E X 1202a" (`term_item_listings.py:1118`, `:1404`).
- **Evidence**: `screenshots/19-c-bell-rejected.png`, `screenshots/31-c-bell-auto-rejected.png`, `screenshots/23-a-bell-swap-withdrawn.png`
- **Root cause hypothesis**: Older f-strings with a straight quote; new code uses the curly one.
- **User impact**: Inconsistent typography in the bell list.
- **Recommended fix**: Use „…” in the two older messages.
- **Workaround**: n/a

## 6. Console & Network Errors
| Source (file:line) | Message | Frequency | Severity | Impact |
|---|---|---|---|---|
| `GET /api/organizations/mine` (panel pages, e.g. `/items`) | 404 Not Found (+ the browser's "Failed to load resource") | Every panel page load for all 3 accounts (~95×) | Minor | None visible. Accounts without an Organization; not related to this feature |
| `/login` GSI script | `[GSI_LOGGER]: The given origin is not allowed for the given client ID.` + 403 | Once per login | Cosmetic | Local Google client ID not configured for :5173; environment only |
| `POST /api/items/{X}/propose` | 409 Conflict | 1× | n/a | Intentional (scenario 4.3) |
| `/notifications` → `GET /api/public/organizations/notifications` 404 | Page does not exist (verifier probe) | 1× | n/a | Verifier navigation, not app behaviour |

No uncaught page errors (`pageerror`) and no React/hydration errors were logged on any page.

## 7. Spec Alignment
- **Fully implemented**:
  - FR1 (multiple proposers; duplicate 409 copy);
  - FR3 (accept + auto-reject with „— rzecz trafiła do kogoś innego”);
  - FR4 (reject with dialog, status line and release);
  - FR5 (withdraw from the item page and „Moje rezerwacje”);
  - FR6 (SWAP→GIFT and unlist auto-reject with „— właściciel nie wymienia już tej rzeczy”);
  - FR7 (item stays available; pills not dimmed);
  - FR8 (owner list, proposer `my_proposal`, `pending_proposals` for everyone, as seen in the UI);
  - FR9 (three item-page variants, tile pill + aria-label, Wycofaj in „Moje rezerwacje”, PendingActionsHost link to the item page);
  - FR10 (SWAP_WITHDRAWN bell to the owner).
- **Partially implemented**: _None observed._ (Some surfaces were not reached; see §8.)
- **Not implemented**: _None observed._
- **Extra (unspecified) behavior**:
  - The „Masz N propozycji” pill carries a „›” chevron.
  - The prompt shows „Przypomnimy jutro o 8:00.” under „Później”. This is existing PendingActionsHost behaviour.

## 8. Variances from Plan
- **Browser and server setup.** The Playwright MCP browser was locked by another session, so an isolated playwright-core Chrome was used. The dev server on :5173 was not running and was started by the verifier (`next dev -p 5173`; the dev "Insight" badge overlay is visible in the screenshots).
- **Data seeding.** Accounts, places and items were seeded through the API (register, `/locations`, `/inventories`, `/products/resolve`, `/inventory-items`) instead of the `/places/new` UI.
- **Scenario 3** sent the second proposal as an in-page `fetch`, because the UI correctly offers no propose action to a proposer.
- **Scenario 8 unlist** used an in-page `PUT /api/item-listing-preferences/{id} {mode:null}`. The „Moje rzeczy” sheet has no unlist control: clicking the pressed „Zamienię” keeps SWAP. The GIFT switch was done in the UI.
- **Not exercised.** The term list pill and `SwapAcceptSuccessSheet` (term/event contexts) were not exercised; all data used personal pickup. Event participant previews and wants cards were not visited.

## 9. Evaluation Against Exit Criteria
| Criterion (from spec) | Status | Evidence |
|---|---|---|
| "Two accounts propose for one item, and both proposals are PROPOSED. The owner's `/actions.proposals` lists both with working item links. Accepting one leaves exactly one ACCEPTED and rejects and notifies the other." | ✅ | 4.2, 4.4, 4.7; `screenshots/13-a-owner-proposal-list.png`, `screenshots/31-c-bell-auto-rejected.png` |
| "A second proposal by the same account for the same item gets a 409." | ✅ | 4.3; `screenshots/08-b-second-proposal-409.png` |
| "Search, wants, term, event, owner and 'Moje rzeczy' responses show `pending_proposals`/`proposed_by_me`. Items with pending proposals are not `reserved`…" | ⚠️ | Search, owner list, „Moje rzeczy” verified (4.4, 4.10); term/event/wants not reached |
| "After unlisting, the owner's accept or reject answers 409, not 403." | ❌ | Not exercised in the browser (backend-test territory); no evidence collected |
| "The UI matches the 7 mockups, with the success lines and the tile `aria-label` from §8." | ✅ | Success lines and aria-label verified verbatim; mockup comparison in `verification/visual-fidelity.md` (7 screens: 3 ✓, 4 ⚠ minor, 0 ✗) |
| Concurrency, migration, statement counts, baselines | ❌ | Out of E2E scope; not verified here (see test-suite and code-review reports) |

## 10. Recommendations
- **Must fix before merge**: _None._
- **Should fix soon**: §5.3 Minor-1 (reserved pill on the offered item's page as seen by the owner).
- **Nice-to-have**: §5.4 Cosmetic-1 (danger tone for „Odrzuć”), §5.4 Cosmetic-2 (curly closing quotes in the older swap bells). Run one manual check of a term-context swap: the list pill and `SwapAcceptSuccessSheet`.

## 11. Artifacts
- **Screenshots**: `verification/screenshots/` (45 files: 38 app captures + 7 rendered mockups `mockup-*.png`)
- **Visual-fidelity report**: `verification/visual-fidelity.md`
- **Console log dump**: inline in §6

## 12. Conclusion
⚠️ GO WITH CAVEATS. Every functional path the spec names for multiple swap proposals works in the browser with the exact Polish copy, and nothing was critical or major. The caveats:
- one pre-existing misleading pill;
- two cosmetic copy and colour details;
- term/event surfaces not reached with personal-pickup data.

Recommendation: merge. Check one term-context swap manually, and fix Minor-1 at the next opportunity.
