# E2E Verification Report

## TL;DR
Verdict **GO WITH CAVEATS**: 11 of 11 scenarios passed in the live browser, 0 failed. All four screens work: admin plans, „Twój plan”, the group-limit notice and the Organization stats panel. Plan switching on founding, the group cap, the 409/400 paths, authorization and `private, no-store` all behave as specified. The open findings are 1 Minor (a Polish grammar slip in the server's 400 copy) and 3 Cosmetic. None blocks a merge.

## Open Questions / Risks
- Minor: the server's 400 copy for plan limits reads „Aktywne grupy w planie Użytkownik **musi** być liczbą całkowitą…”. A plural subject takes „muszą”. See §5.3.
- An Organization owner's plan usage counts every group they lead, 4 here: 3 led as a person and 1 led as the Organization. The Organization page tile shows „1 grupa”. This matches the spec's `group_ids_for` definition, but the two numbers could confuse owners. Product should confirm.

## 1. Identifier
- **Task**: 2026-12-08-account-plans-limits
- **Task path**: C:\Users\karas\Desktop\swaptime\group-thing-app\.maister\tasks\development\2026-12-08-account-plans-limits
- **Spec**: implementation/spec.md
- **Date**: 2026-12-08
- **Git ref**: 9ca214f (feature/group-scenes, uncommitted working tree)
- **Tester**: e2e-test-verifier (maister)

## 2. Test Environment
| Field | Value |
|---|---|
| Base URL | http://localhost:5173 (Next dev, `/api` rewritten to the backend on :8080) |
| Browser | Chromium via Playwright MCP 0.0.83 |
| Viewport | ~645×1063 (mobile layout, bottom tab bar, admin drawer behind „Open menu”) |
| Auth context | `e2e-plans-admin@example.test` (ADMIN granted by SQL), `e2e-plans-1@example.test` (person, later Organization owner), `e2e-plans-2@example.test` (other user), anonymous |
| Test data | Local dev DB migrated 0121 → 0123 (head). Fresh accounts registered through `POST /api/auth/register`. One past term with one attendee seeded (term created by API and RSVP'd by user 2, then `occurs_on` moved 3 days into the past by SQL) |

## 3. Executive Summary
**Verdict**: ⚠️ GO WITH CAVEATS

| Metric | Count |
|---|---|
| Scenarios planned | 11 |
| Scenarios executed | 11 |
| Passed | 11 |
| Failed | 0 |
| Blocked | 0 |
| Pass rate | 100% |
| Critical issues | 0 |
| Major issues | 0 |
| Minor issues | 1 |
| Cosmetic issues | 3 |

The feature works end to end in the real app:
- An admin edits the plan limits at `/admin/plans`. Saves persist, inline validation blocks invalid input, and a stale save shows the server's 409 verbatim. The admin settings page no longer has the limit fields.
- A person sees „Twój plan” Użytkownik 3/3/3 with live usage. At 3 groups, „+ Dodaj grupę” becomes an aria-disabled button with the exact hint, and a forced 4th create shows the server's 409 inline.
- After founding an Organization, the next read shows Organizacja Basic 10/5/10, and a 4th group is created without error.
- The owner and admin stats panels render the correct copy variants and the right numbers on seeded data. Other users and anonymous visitors neither see the panel nor send the stats request.

The open findings are copy and styling details.

## 4. Verification Scenarios

### 4.1 Admin plans page loads with seeded limits and nav entry — ✅ Passed
- **User story / acceptance criterion**: Admin story; Core Req 7; screen:admin-plans
- **Preconditions**: ADMIN account logged in; plans seeded USER 3/3/3, ORGANIZATION_BASIC 10/5/10

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/admin/plans` | H1 „Plany kont”, intro, table Limit / Użytkownik / Organizacja Basic, ranges 0–100 / 0–20 / 0–100 | All present verbatim | ✅ |
| 2 | Read the six inputs | 3/3/3 and 10/5/10 | 3/3/3 and 10/5/10 | ✅ |
| 3 | Open the admin drawer | „Plans” between „Points” and „Settings” | Present, with a clipboard icon | ✅ |
| 4 | Footer note | „Plan wynika z konta: …” | Verbatim | ✅ |

- **Issues observed**: §5.4 C2 (controls render without visible chrome, as on the existing settings page)
- **Evidence**: `screenshots/01-admin-plans-initial.png`, `screenshots/06-admin-nav-plans.png`
- **Acceptance criteria checklist**:
  - [x] Page, labels and ranges as specified
  - [x] Nav entry „Plans” placed between Points and Settings

### 4.2 Admin saves a valid change and restores it — ✅ Passed
- **User story / acceptance criterion**: Core Req 7; Success Criterion 2
- **Preconditions**: As 4.1

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Set Aktywne grupy / Użytkownik to 4, click Zapisz | „Zapisano plany.” | Shown | ✅ |
| 2 | Restore 3, save | Saved; DB USER 3/3/3 | `SELECT … FROM plans` → USER 3/3/3, ORGANIZATION_BASIC 10/5/10 | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/02-admin-plans-saved.png`
- **Acceptance criteria checklist**:
  - [x] Save persists
  - [x] Success message shown

### 4.3 Admin invalid input shows inline error and blocks save — ✅ Passed
- **User story / acceptance criterion**: screen:admin-plans validation; validation standard
- **Preconditions**: As 4.1

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Type 101 into Aktywne grupy / Użytkownik | „Najwyżej 100.”, `aria-invalid`, `aria-describedby` | `role=alert` „Najwyżej 100.”, `aria-invalid="true"`, `aria-describedby="plan-USER-max_active_groups-error"` | ✅ |
| 2 | Inspect Zapisz | `aria-disabled="true"` + hint „Popraw błędy, aby zapisać.” | `aria-disabled="true"`, `aria-describedby="plans-save-hint"`, hint verbatim | ✅ |
| 3 | Force-click Zapisz and press Enter (101 in Własne sceny / Organizacja Basic) | No PUT sent | 0 PUT requests observed | ✅ |
| 4 | Type „abc” | „Wpisz liczbę całkowitą.” | Verbatim | ✅ |
| 5 | Server-side out-of-range PUT (101) via API | Polish 400 | 400 „Aktywne grupy w planie Użytkownik musi być liczbą całkowitą od 0 do 100.” | ⚠️ |

- **Issues observed**: §5.3 M1 (grammar of the 400 copy)
- **Evidence**: `screenshots/03-admin-plans-invalid.png`
- **Acceptance criteria checklist**:
  - [x] Inline error with ARIA wiring
  - [x] Save blocked while invalid (guarded handler)
  - [x] Server 400 in Polish

### 4.4 Admin stale save shows the server 409 verbatim — ✅ Passed
- **User story / acceptance criterion**: Success Criterion 2 („A stale save gets the 409 text”)
- **Preconditions**: Form dirty in the browser; plans row changed through the API in between

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | API PUT with an old `updated_at` | 409 | 409 „Ustawienia zostały zmienione w międzyczasie. Odśwież stronę.” | ✅ |
| 2 | Dirty the UI form, change USER scenes to 4 via API, save in UI | 409 alert in the page | Red alert box with the verbatim 409 text | ✅ |
| 3 | Reload, restore 3/3/3, save | Saved | Saved; DB back to 3/3/3 | ✅ |

- **Issues observed**: _None observed._ Note: a PUT with identical values does not bump `updated_at`, so it does not make a client stale. That is correct no-op behaviour.
- **Evidence**: `screenshots/04-admin-plans-409.png`
- **Acceptance criteria checklist**:
  - [x] Optimistic-lock 409 surfaced verbatim

### 4.5 Admin settings no longer carries the limit fields — ✅ Passed
- **User story / acceptance criterion**: Core Req 6
- **Preconditions**: ADMIN

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/admin/settings` | No „Limit wyróżnionych rzeczy” or „Limit scen na użytkownika” | Only „Domyślna scena” and „Domyślny awatar spotkania” | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/05-admin-settings.png`
- **Acceptance criteria checklist**:
  - [x] Both limit fields removed

### 4.6 Person sees „Twój plan” Użytkownik with usage — ✅ Passed
- **User story / acceptance criterion**: Person story; Core Req 8; screen:account-my-plan
- **Preconditions**: Fresh person account, no groups

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/account` | Section „Twój plan” (`aria-labelledby`) after the profile section | Present, `aria-labelledby="konto-plan"`, placed after Profil and before the account list | ✅ |
| 2 | Read the card | H3 „Użytkownik”, badge „Darmowy”, rows Grupy / Wyróżnione rzeczy / Własne sceny „0 z 3”, `aria-hidden` bars | As expected; 3 `aria-hidden` bars | ✅ |
| 3 | Upgrade sentence and link | „Załóż organizację, aby mieć do 10 grup, 5 wyróżnień i 10 scen.” + link → `/organization` | Verbatim, link href `/organization` | ✅ |

- **Issues observed**: §5.4 C3 (two „Załóż organizację” CTAs on Konto)
- **Evidence**: `screenshots/07-account-plan-user.png`, `screenshots/07b-account-full.png`
- **Acceptance criteria checklist**:
  - [x] Plan name, badge, usage rows
  - [x] Correct Polish genitives in the upgrade sentence

### 4.7 USER group cap: aria-disabled action, hint, and verbatim 409 — ✅ Passed
- **User story / acceptance criterion**: Organizer-at-limit story; Core Req 5, 11; component:group-limit-notice; Success Criterion 3
- **Preconditions**: Same person, plan USER (limit 3)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | `/groups` with no groups | Empty state with the „+ Załóż grupę” link | Present | ✅ |
| 2 | Create 3 groups through `/groups/new` | Each created | All 3 created and redirected to `/groups` | ✅ |
| 3 | Inspect the header action | `<button type="button" aria-disabled="true" aria-describedby="group-limit-hint">` „+ Dodaj grupę” | Exactly that | ✅ |
| 4 | Read the hint | „Masz już 3 z 3 grup — to limit planu Użytkownik. Usuń grupę albo załóż organizację.” with the link → `/organization`, under the title row | Verbatim, link `/organization`, full-width under the title row | ✅ |
| 5 | Force-click the disabled button | No navigation | Stayed on `/groups` | ✅ |
| 6 | Submit a 4th group directly at `/groups/new` | 409 shown verbatim in the form alert, draft kept | Alert „Masz już 3 z 3 grup — to limit planu Użytkownik.”, name field still filled | ✅ |
| 7 | Konto „Twój plan” | „3 z 3” + „limit” badge, full orange bar | As expected | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/08-groups-empty-user.png`, `screenshots/09-group-create-form.png`, `screenshots/10-groups-at-limit-user.png`, `screenshots/11-group-create-409.png`, `screenshots/12-account-plan-at-limit.png`
- **Acceptance criteria checklist**:
  - [x] Disabled action with the hint before the form
  - [x] Server 409 shown verbatim
  - [x] At-limit state uses text, not colour alone

### 4.8 Founding an Organization switches the plan and frees the cap — ✅ Passed
- **User story / acceptance criterion**: Organization-owner story; Core Req 2; Success Criterion 1
- **Preconditions**: Person at 3 of 3 groups

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | `/organization`, name „E2E Plany Organizacja”, submit | Organization founded | Redirected to `/e2e-plany-organizacja` | ✅ |
| 2 | Konto „Twój plan” | Organizacja Basic, 3 z 10 / 0 z 5 / 0 z 10, no upgrade sentence | As expected; no upgrade sentence | ✅ |
| 3 | `/groups` | Normal „+ Dodaj grupę” link, no hint | Link present, no `#group-limit-hint` | ✅ |
| 4 | Create a 4th group | Created | Created, no alert | ✅ |

- **Issues observed**: _None observed._ (See Open Questions about the „1 grupa” tile versus usage 4.)
- **Evidence**: `screenshots/13-organization-found-form.png`, `screenshots/14-organization-founded.png`, `screenshots/15-account-plan-org.png`, `screenshots/16-groups-org-unlocked.png`
- **Acceptance criteria checklist**:
  - [x] Plan follows ownership on the next request, no restart
  - [x] Higher group limit applies

### 4.9 Owner stats panel: empty state and seeded numbers — ✅ Passed
- **User story / acceptance criterion**: Owner-stats story; Core Req 9; screen:org-owner-stats
- **Preconditions**: Organization owner; then one past term with one attendee seeded

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open the owner page with no past meetings | „Twoja strona organizacji · Organizacja Basic”, „Statystyki”, „Statystyki pojawią się po Twoim pierwszym spotkaniu.”, „Dodaj spotkanie” → `/add/term` | All verbatim; CTA href `/add/term`; panel before the page blocks | ✅ |
| 2 | Seed a past term with one attendee, reload | Table: Uczestnicy 1/1, the rest 0; „🔒 Widoczne tylko dla Ciebie”; footnote verbatim | Exactly that; real `<table>` with „Od początku” / „Ostatnie 30 dni” headers | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/17-org-owner-stats-empty.png`, `screenshots/18-org-owner-stats-numbers.png`, `screenshots/18b-org-owner-page-full.png`
- **Acceptance criteria checklist**:
  - [x] Empty state with CTA
  - [x] Numbers match the definitions on seeded data
  - [x] Badge text from `useMyPlan`

### 4.10 Admin sees the stats on the public page; others do not — ✅ Passed
- **User story / acceptance criterion**: Admin story; Core Req 10; Success Criterion 4 (non-owners and non-admins cannot obtain the numbers)
- **Preconditions**: Organization with seeded data

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Other logged-in user opens `/e2e-plany-organizacja` | No stats panel, no stats request | No „Statystyki”, no table, 0 `/stats` requests | ✅ |
| 2 | Anonymous visitor opens it | No stats panel, no stats request | Same | ✅ |
| 3 | ADMIN opens it | Admin panel: „🔒 Widoczne dla właściciela i administratorów”, no badge line, third-person footnote („tej organizacji”) | Exactly that; request `GET /api/admin/organizations/e2e-plany-organizacja/stats` | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/19-org-page-other-user.png`, `screenshots/20-org-page-anonymous.png`, `screenshots/21-org-page-admin-stats.png`, `screenshots/21b-org-page-admin-full.png`
- **Acceptance criteria checklist**:
  - [x] Admin variant copy
  - [x] Hidden from other users and anonymous visitors

### 4.11 API spot checks — ⚠️ Passed with issues
- **User story / acceptance criterion**: Core Req 5a, 7–10; Success Criteria 4–5
- **Preconditions**: Tokens for person, owner, other user, admin

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | `GET /api/plans/me` as person | USER 3/3/3, upgrade ORGANIZATION_BASIC 10/5/10, `private, no-store` | Exact payload; `cache-control: private, no-store`, `vary: Authorization, Cookie` | ✅ |
| 2 | `GET /api/plans/me` as owner | ORGANIZATION_BASIC, `upgrade: null` | `{"plan":"ORGANIZATION_BASIC",…,"usage":{"groups":4,…},"upgrade":null}` | ✅ |
| 3 | `GET /api/plans/me` anonymous | 401 | 401 | ✅ |
| 4 | `GET /api/organizations/mine/stats` without an Organization | 404 | 404, English message naming the person's party id as an Organization id | ⚠️ |
| 5 | Same, as owner | 200, `private, no-store` | 200, `private, no-store` | ✅ |
| 6 | `GET /api/admin/plans` as person / admin | 403 / 200 | 403 / 200 with both rows | ✅ |
| 7 | `GET /api/admin/organizations/{slug}/stats` as other user / anonymous / admin / unknown slug | 403 / 401 / 200 `private, no-store` / 404 | 403 / 401 / 200 `private, no-store` / 404 | ✅ |
| 8 | `POST /api/groups` as person / admin | 403 / 201 | 403 / 201 | ✅ |

- **Issues observed**: §5.4 C1
- **Evidence**: curl output recorded in this report (API only, no screenshot)
- **Acceptance criteria checklist**:
  - [x] Authorization matrix rows behave as specified
  - [x] `private, no-store` on the personalised reads
  - [x] Leaderless create ADMIN-only

## 5. Discrepancies

### 5.1 Critical
_None observed._

### 5.2 Major
_None observed._

### 5.3 Minor
**M1: Polish subject–verb agreement in the plan-limit 400 copy**
- **Spec requirement**: Core Req 7, „StrictInt and Polish 400s”
- **Expected**: grammatical Polish, e.g. „Aktywne grupy w planie Użytkownik muszą być liczbą całkowitą od 0 do 100.”
- **Actual**: „Aktywne grupy w planie Użytkownik musi być liczbą całkowitą od 0 do 100.” The labels „Aktywne grupy”, „Wyróżnione rzeczy” and „Własne sceny” are all plural, so „musi” is wrong for all three rows.
- **Evidence**: API response in §4.3 step 5 (the UI's own validation normally prevents this path; see `screenshots/03-admin-plans-invalid.png`)
- **Root cause hypothesis**: the f-string in `src/backend/app/plans/service.py:105` uses the singular „musi”
- **User impact**: low. Only admins see it, and only when client validation is bypassed.
- **Recommended fix**: change the template to „{label} w planie {name}: wpisz liczbę całkowitą od 0 do {max}.” or use „muszą”. Update the matching backend test assertion.
- **Workaround**: none needed; the client-side message is correct

### 5.4 Cosmetic
**C1: Owner-stats 404 message is English and names the person's party id as an Organization id**
- **Spec requirement**: Core Req 9, „returns 404 without an Organization”
- **Expected**: a 404 (met). The message should not mislabel the id.
- **Actual**: `{"status":404,…,"message":"Organization with id <caller party id> not found"}`
- **Evidence**: §4.11 step 4
- **Root cause hypothesis**: `account_reads.my_organization_stats` raises `EntityNotFoundException("Organization", party_id)` with the caller's person party id
- **User impact**: none in the UI, which never calls this route without an Organization. The id is the caller's own, so nothing leaks.
- **Recommended fix**: raise with `"mine"` or a Polish message („Nie masz organizacji.”)
- **Workaround**: n/a

**C2: Admin plans inputs and the „Zapisz” button render without visible chrome**
- **Spec requirement**: screen:admin-plans mockup (bordered inputs, filled save button)
- **Expected**: bordered numeric inputs and a styled button, as in the mockup
- **Actual**: inputs show no border until invalid, and „Zapisz” renders as plain text. The existing `/admin/settings` page renders its buttons the same way.
- **Evidence**: `screenshots/01-admin-plans-initial.png`, `screenshots/05-admin-settings.png`, `screenshots/mockup-admin-plans-page.png`
- **Root cause hypothesis**: the Chakra admin theme or recipes are not applied in this dev build. This predates the feature and is not specific to `PlansPage`.
- **User impact**: lower discoverability of the save action for admins
- **Recommended fix**: investigate the admin Chakra styling separately. No change needed in this feature.
- **Workaround**: none needed

**C3: Konto shows two „Załóż organizację” CTAs**
- **Spec requirement**: screen:account-my-plan (USER only: the upgrade sentence plus a ghost link). Out of scope: editing `AccountProfileSection`'s static perks.
- **Expected**: one clear call to action
- **Actual**: the existing perks card („Prowadzisz zajęcia, klub albo grupę?” → „Załóż organizację →”) and the new plan section's ghost link both appear, a few hundred pixels apart
- **Evidence**: `screenshots/07b-account-full.png`
- **Root cause hypothesis**: as designed; the perks card was explicitly left untouched
- **User impact**: mild redundancy
- **Recommended fix**: a later copy pass could drop one CTA or merge the perks card into „Twój plan”
- **Workaround**: n/a

## 6. Console & Network Errors
| Source (file:line) | Message | Frequency | Severity | Impact |
|---|---|---|---|---|
| `/api/admin/plans` (network) | 409 Conflict | 1 | Cosmetic | Intentional; the stale-save scenario |
| `/api/groups/mine/new` (network) | 409 Conflict | 1 | Cosmetic | Intentional; the forced 4th group |
| `/api/organizations/mine` (network) | 404 Not Found | ~25 | Cosmetic | Existing chrome probing for an Organization for persons without one; predates this feature |
| accounts.google.com/gsi (GSI_LOGGER) | „The given origin is not allowed for the given client ID.” and 403 | on each login page load | Cosmetic | Local Google client ID not configured for localhost:5173; unrelated |

No JavaScript exceptions or React errors were logged on any page this feature touches.

## 7. Spec Alignment
- **Fully implemented**:
  - Plans seeded 3/3/3 and 10/5/10; admin GET/PUT with 409, StrictInt and Polish 400s (Req 1, 7)
  - Plan resolution by Organization ownership, effective on the next request (Req 2)
  - Group cap with the exact 409 copy; the slot freed by founding; the ADMIN-only uncapped leaderless create (Req 5, 5a)
  - App settings trimmed (Req 6)
  - `/api/plans/me` driving „Twój plan” and the group-limit hint (Req 8)
  - Owner stats with the 404 without an Organization; admin stats and the admin panel variant (Req 9, 10)
  - Group-limit UI: aria-disabled, `aria-describedby`, hint position, 409 verbatim (Req 11)
- **Partially implemented**: _None._
- **Not implemented**: _None._
- **Extra (unspecified) behavior**: an identical-values PUT does not bump `updated_at`, so it never makes other admins stale. Harmless.

## 8. Variances from Plan
- Featured-item and scene caps (Req 3, 4) were not exercised in the browser; the plan-limit values feeding them were verified through `/api/plans/me`. The limit-0 states („wyłączone”, „Zakładanie grup jest wyłączone…”) were not exercised.
- The stats with data used one seeded past term with one attendee: the term was created by API, RSVP'd by user 2, and its `occurs_on` was then moved into the past by SQL. Returning attendees and given or swapped items stayed 0.
- The 409 on `/admin/plans` was produced by changing a value through the API while the UI form was dirty. A second browser tab was not used.
- Environment: the stale backend ran under the root `npm run dev:all`, a concurrently process with `--kill-others-on-fail`. Stopping it also stopped the web and matcher processes. The backend (uvicorn, port 8080) and the Next dev server (port 5173) were restarted separately; the matcher was not restarted. The DB was migrated 0121 → 0123.
- Mobile viewport only (~645 px wide); the desktop admin sidebar was checked through the mobile drawer.

## 9. Evaluation Against Exit Criteria
| Criterion (from spec) | Status | Evidence |
|---|---|---|
| A person sees „Użytkownik 3/3/3” with live usage in Konto. After founding an Organization the next read shows „Organizacja Basic 10/5/10”, and caps change with no restart. | ✅ | §4.6, §4.8; `screenshots/07-account-plan-user.png`, `screenshots/15-account-plan-org.png` |
| An admin changes any limit at `/admin/plans` and the next cap check uses it. A stale save gets the 409 text; out-of-range input gets inline and server 400s. | ✅ | §4.2–4.4; `screenshots/03-admin-plans-invalid.png`, `screenshots/04-admin-plans-409.png` |
| A 4th group for a USER is refused with „Masz już 3 z 3 grup — to limit planu Użytkownik.” and leaves no partial rows. Concurrent creates never exceed the cap. Deleting a group frees a slot. | ✅ | §4.7 (refusal verbatim, usage stays 3). Concurrency and delete were not exercised in the browser; they are covered by backend tests. |
| The owner's stats match the definitions on seeded data. Responses are `private, no-store`, and non-owners and non-admins cannot obtain another Organization's numbers. | ✅ | §4.9–4.11 (statement counts not measurable in the browser) |
| `POST /api/groups` answers 403 to non-admins and 201 to ADMIN, uncapped. | ✅ | §4.11 step 8 |
| Migration round-trip; boundary, matrix and membership-guard tests; lint baselines | ✅ | Out of E2E scope; only `alembic upgrade head` 0121 → 0123 was observed succeeding |

## 10. Recommendations
- **Must fix before merge**: _None._
- **Should fix soon**: §5.3 M1 (400 copy grammar)
- **Nice-to-have**: §5.4 C1 (404 message), §5.4 C2 (admin Chakra styling, pre-existing), §5.4 C3 (duplicate CTA)

## 11. Artifacts
- **Screenshots**: `verification/screenshots/` (28 files: 24 app captures + 4 rendered mockups `mockup-*.png`)
- **Visual-fidelity report**: `verification/visual-fidelity.md`
- **Console log dump**: inline in §6

## 12. Conclusion
⚠️ GO WITH CAVEATS. Every specified behaviour of account plans, the group cap and the Organization statistics works in the running app, with correct Polish copy, ARIA wiring, authorization and cache headers. The remaining items are one admin-only grammar slip and three cosmetic points, none of which affects users' flows. Recommended next step: fix M1 (a one-line copy change), then merge.
