# E2E Verification Report

## TL;DR
- **Verdict: GO WITH CAVEATS.** All 12 scenarios passed in a live browser (7 cleanly, 5 with small issues). There are no Critical or Major findings.
- Covered end to end: autosave, drag and keyboard, background with crop/zoom/dim, own avatar and „Użyj tła sceny”, the close guard, the 409 from two tabs, template change, restore, term copy-on-write, the C1/W4 draft rules, PRIVATE gating, the admin takedown, the mobile sheet, search tiles and the plugin-off case (AC 24).
- Findings: 1 Minor (Shift+Tab from the sheet header never reaches the plugin iframe) and 4 Cosmetic.
- Visual fidelity: 5 match, 2 minor deviations, 0 drift.

## Key Decisions
- **The dev DB was already at 0120 when verification started.** The running `npm run server` (started 13:16) runs `alembic upgrade head` on start. A pre-0119 dump was therefore impossible. A pre-E2E dump at 0120 was taken instead: `verification/local-pre-e2e-0120.dump` (6.0 MB, `pg_dump -Fc`). The phase-1 dump `2026-11-30-group-scenes/verification/local-predeploy.dump` (0114) still exists.
- **The stale backend was replaced.** The uvicorn on :8080 (non-reload, started 13:16) predated a change to `app/media/service.py`, so it was stopped. A fresh `uvicorn --reload` ran with a CA bundle (`AWS_CA_BUNDLE`), and Spaces storage worked.
- **The Next dev server was restarted.** The one already on :5173 exited after printing a Next.js security-upgrade notice. It was restarted with `npx next dev -p 5173`; no upgrade was run. The plugin dev server ran on :3005.
- **The manifest was re-registered** with `PUT /api/plugins/scenes/manifest` (200), so `scene.editor` (`/customize`, priority 50) is listed.
- **Test data was created through the API.** Accounts `e2e.sc2.{admin,org,member,nonmember,org2}.132645@example.com`; the admin got ADMIN + PLUGIN_MANAGEMENT through SQL, as in phase 1. Groups: PUBLIC „Klub planszówek Oliwa 132645” and PRIVATE „Krąg rodziców Wrzeszcz 132645”, with 3 terms each. The member RSVPed in both groups (joining the PRIVATE one with its code). org2 leads its own group.
- **Some setup went through the organizer API** rather than the UI, after the same flow had been verified in the UI: the re-customization after the restore, and the third term's copy-on-write.
- **At the end:** the dev servers started here were stopped, and the DB was left at 0120 with all test data. The plugin was disabled for the AC 24 check and re-enabled.

## Open Questions / Risks
- **Minor:** in the editor sheet, Shift+Tab from ✕ lands on „Gotowe” and then stays there. Backward Tab never wraps into the plugin iframe. Focus does stay inside the sheet, so AC 22 holds, but keyboard users can enter the plugin only forwards. (§5.3)
- **Owner-review items** (seen, not defects):
  - no pad under the organizer spot;
  - the template tiles stay under a customized term („Inny szablon tylko dla tego terminu”);
  - „W weryfikacji” cannot occur under post-moderation;
  - Esc inside the iframe does not close the modal.
- **Takedown and term copies:** after the group background was rejected, the third term's copy-on-write copy stayed APPROVED and labelled „… · term 2026-12-15”. This matches the accepted risk M5.
- **Not verified:**
  - the organization-page tiles (AC 18): the organizer is a person, not an Organization;
  - the term-level „Przywróć szablon” in the UI;
  - the 15 MB upload error;
  - the 500 „Nie zapisano / Ponów” path;
  - touch drag;
  - AC 23 statement budgets (test-suite scope).

## 1. Identifier
- **Task**: 2026-11-30-group-scene-customization (Group scenes, phase 2: organizer scene customization)
- **Task path**: C:\Users\karas\Desktop\swaptime\group-thing-app\.maister\tasks\development\2026-11-30-group-scene-customization
- **Spec**: C:\Users\karas\Desktop\swaptime\group-thing-app\.maister\tasks\development\2026-11-30-group-scene-customization\implementation\spec.md (AC 16–24)
- **Date**: 2026-12-01
- **Git ref**: 9ac81b3 + uncommitted working tree (branch feature/group-scenes)
- **Tester**: e2e-test-verifier (maister)

## 2. Test Environment
| Field | Value |
|---|---|
| Base URL | http://localhost:5173 (Next 16.4.4 dev, `/api` rewritten to uvicorn :8080); plugin dev server http://localhost:3005 (`/customize`) |
| Browser | Playwright MCP Chromium |
| Viewport | 1280×900 (desktop), 390×844 (phone) |
| Auth context | organizer `e2e.sc2.org.…`; member `e2e.sc2.member.…` (RSVP in PUBLIC, member of PRIVATE); non-member `e2e.sc2.nonmember.…`; other organizer `e2e.sc2.org2.…`; admin `e2e.sc2.admin.…` (ADMIN + PLUGIN_MANAGEMENT); anonymous |
| Test data | Live dev DB at 0120, seeded through the API; Spaces storage on (CA bundle); generated JPG/PNG test images plus a .txt |

## 3. Executive Summary
**Verdict**: ⚠️ GO WITH CAVEATS

| Metric | Count |
|---|---|
| Scenarios planned | 12 |
| Scenarios executed | 12 |
| Passed | 12 |
| Failed | 0 |
| Blocked | 0 |
| Pass rate | 100% |
| Critical issues | 0 |
| Major issues | 0 |
| Minor issues | 1 |
| Cosmetic issues | 4 |

The organizer flow works on the real stack. It covers the group and term edit forms, the `scene.editor` modal hosting the plugin's `/customize` page, uploads to Spaces, and the read paths: term page, search and moderation.

- **Autosave:** shows „Zapisywanie…” → „Zapisano”. A delayed PUT triggers the „Odrzucić zmiany?” guard from Gotowe, ✕ and Esc in host chrome. Two tabs produce the 409 banner „Ktoś inny zmienił tę scenę. Odśwież stronę.”
- **Copy-on-write:** pins the effective template and copies both images as new files. The other terms keep inheriting.
- **Scene choice in the term form (C1/W4):** a plain „Zapisz” after customizing keeps the scene. An abandoned „Jak w grupie” pick resets when the modal closes. An explicit „Jak w grupie” fully resets the term.
- **PRIVATE gating:** holds on every read checked.
- **Admin takedown:** falls back to the template background and shows „Odrzucone” in the summary and in the editor.

The only functional caveat is the backward-Tab focus path. The other findings are cosmetic.

## 4. Verification Scenarios

### 4.1 Group edit visibility and AC 20 authorization — ⚠️ Passed with issues
- **User story / acceptance criterion**: AC 16, AC 20; R11.2, R11.8
- **Preconditions**: PUBLIC group on the admin default template; manifest registered

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Organizer opens `/groups/{id}/edit` | „Scena spotkań”, edit intro, tiles, „🎨 Dostosuj scenę” + hint | All present; intro „Wybierz scenę albo dostosuj ją do swojej grupy.”, hint „Ustaw miejsca, własne tło i awatar.” | ✅ |
| 2 | Member opens the same edit URL and a term edit URL | No „Dostosuj” | „Nie znaleziono tej grupy wśród grup, które prowadzisz.” / „…terminu…”; 0 Dostosuj buttons | ✅ |
| 3 | `GET /api/groups/{id}/scene` as member, non-member, other organizer, admin, anonymous | 403 (anonymous 401) | 403 ×4, 401 anonymous | ✅ |
| 4 | PUT (valid body), POST avatar, DELETE custom on group and term as member, non-member, org2, admin | 403 | 403 on every call | ✅ |
| 5 | GET a missing group / term | 404 | 404 / 404 | ✅ |
| 6 | Member PUT with an empty body `{}` | 403 | 400 „Validation failed” (validation runs before authorization) | ⚠️ |

- **Issues observed**: §5.4 C2
- **Evidence**: `screenshots/01-group-edit-not-customized.png`, `screenshots/16-member-group-edit-no-dostosuj.png`
- **Acceptance criteria checklist**:
  - [x] „Dostosuj” only for the active organizer
  - [x] 403 for participant, guest, other organizer and non-organizer admin; 404 for missing

### 4.2 Editor modal (desktop): layout, background, avatar, Gotowe — ⚠️ Passed with issues
- **User story / acceptance criterion**: AC 16, AC 17, AC 18; R12.5, R13.4–R13.7, R10.2
- **Preconditions**: organizer on group edit, 1280×900

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Click „🎨 Dostosuj scenę” | Wide sheet, title „Scena grupy „<name>””, subtitle, Gotowe, ✕, iframe `/customize` with `{target:"group", id}` | Title, „Szablon: Ognisko E2E · zmiany zapisują się same”, iframe `title="Kreator sceny"` at `localhost:3005/customize#RENDER{…"target":"group","id":…}` | ✅ |
| 2 | Liczba osób 16 → 18 | Autosave status | „Zapisywanie…” → „Zapisano” | ✅ |
| 3 | Mouse-drag seat 1 | Moves, hint line, saves | 62.5%/47.75% → 49.75%/54.55%; „Zaznaczono miejsce 1. Przeciągnij albo użyj strzałek. Ctrl+Z cofa.”; persisted (`layout_customized: true`) | ✅ |
| 4 | Reszta 4, avatar size ←×2 | Saved | „14 miejsc na scenie + reszta 4 = 18 osób”; seat_size 5.3 persisted | ✅ |
| 5 | „Wgraj tło” (JPG) | Upload; name, status text, crop/zoom/dim controls | „tlo-boisko.jpg”, „Widoczne od razu. Admin może je odrzucić.”, Kadrowanie Poziomo/Pionowo, Powiększenie, Przyciemnienie 30% default + hint | ✅ |
| 6 | Pionowo offset, zoom 130%, dim → 60 max, then 45 | Clamped 0–60, stage dims, pads appear | Dim max 60; stage dim + light seat pads; „Zapisano” | ✅ |
| 7 | Upload a .txt | Upload error | „Nieobsługiwany plik — dodaj zdjęcie JPG, PNG lub WebP.”; host status stays „Zapisano” | ✅ |
| 8 | „Wgraj awatar” (PNG), then „Użyj tła sceny”, then upload again | Own avatar ↔ background | „Własny awatar / Awatar jest wgrany osobno.” → „Awatar to tło sceny w obecnym kadrze.” → own avatar again | ✅ |
| 9 | „Gotowe” (idle) | Closes; summary | Summary „Ognisko E2E ✓ Dostosowano”: „Własny układ: 14 miejsc + reszta 4”, „Własne tło (przyciemnienie 45%)”, „Własny awatar”; „🎨 Dostosuj scenę”, „↺ Przywróć szablon”, „ZMIEŃ SZABLON” + tiles | ✅ |
| 10 | Open the PUBLIC term page | Own background, dim layer, pads | `rgba(10, 20, 15, 0.45)` layer above the own background; pads under the seats (none under ★, a known item) | ✅ |
| 11 | Look of the editor's upload button | Mockup styling | „Wgraj tło” is a blue filled button, unlike the mockup's outline buttons | ⚠️ |

- **Issues observed**: §5.4 C3
- **Evidence**: `screenshots/02-editor-modal-desktop-open.png`, `screenshots/03-editor-background-dim-crop.png`, `screenshots/04-editor-own-avatar.png`, `screenshots/06-group-edit-customized-summary.png`, `screenshots/07-term-page-group-custom-scene-dim-pads.png`
- **Acceptance criteria checklist**:
  - [x] Seats, number of people, rest and avatar size save by themselves
  - [x] Own background with crop and dim 0–60, shown at once with pads
  - [x] Own avatar and „Użyj tła sceny”
  - [x] Gotowe closes; the form shows the summary without a reload

### 4.3 Close while saving and focus — ⚠️ Passed with issues
- **User story / acceptance criterion**: AC 22; R12.5
- **Preconditions**: editor open; group PUT delayed 5 s with a Playwright route

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Change Reszta, click Gotowe while „Zapisywanie…” | „Odrzucić zmiany?” with the spec body | Dialog „Odrzucić zmiany? Zapis zmian w kreatorze jeszcze trwa albo się nie udał. Zamknięcie może je utracić.” + „Wróć do edycji” / „Zamknij mimo to” | ✅ |
| 2 | „Wróć do edycji” | Back in the editor | Dialog closed, modal open | ✅ |
| 3 | ✕ while saving | Same dialog | Same dialog | ✅ |
| 4 | Esc with focus on Gotowe (host chrome) | Same dialog | Same dialog | ✅ |
| 5 | Save finishes | „Zapisano” | „Zapisano” | ✅ |
| 6 | Tab from Gotowe | ✕ → iframe, focus stays in the sheet | ✕ → iframe `Kreator sceny`; always inside `aria-modal` | ✅ |
| 7 | Shift+Tab from ✕ ×3 | Gotowe → back into the iframe | Gotowe, Gotowe, Gotowe: stuck on Gotowe, never re-enters the iframe | ⚠️ |
| 8 | In the error state (409), Gotowe → „Zamknij mimo to” | Closes and refreshes the form | Closed; the summary shows the other tab's value („13 miejsc + reszta 5”) without a reload | ✅ |

- **Issues observed**: §5.3 M1
- **Evidence**: `screenshots/05-close-while-saving-guard.png`
- **Acceptance criteria checklist**:
  - [x] Guarded close from Gotowe, ✕ and Esc in host chrome
  - [x] Focus never leaves the sheet
  - [ ] Backward Tab reaches the plugin (not required by AC; see M1)

### 4.4 Conflict across two tabs — ✅ Passed
- **User story / acceptance criterion**: AC 22; R5.7, R13.8
- **Preconditions**: the same group editor open in two tabs

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Tab B: Reszta 5 | Saved | „Zapisano” | ✅ |
| 2 | Tab A (stale token): Reszta 6 | 409 banner with „Odśwież” | Host status „Nie zapisano”; banner „Ktoś inny zmienił tę scenę. Odśwież stronę.” with „Odśwież”; console 409 on `PUT …/scene` | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/08-editor-conflict-409.png`
- **Acceptance criteria checklist**:
  - [x] A stale editor gets „Ktoś inny zmienił tę scenę. Odśwież”

### 4.5 Template change on a customized group — ✅ Passed
- **User story / acceptance criterion**: AC 21; R6.1, R11.5
- **Preconditions**: group customized (layout, background, avatar)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Click tile „święta” | „Zmienić szablon?” with the spec body | „Twoje ustawienie miejsc zostanie zastąpione układem szablonu „święta”. Własne tło i awatar zostają.” Anuluj / Zmień szablon | ✅ |
| 2 | Anuluj | Pick reverts | „Domyślna scena (Ognisko E2E)” still selected | ✅ |
| 3 | Pick again → „Zmień szablon” → „Zapisz” | Layout cleared, images kept | API: template „święta”, `layout_customized: false`, 12 template seats, background APPROVED, avatar present, dim 45 kept | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/09-confirm-template-change.png`
- **Acceptance criteria checklist**:
  - [x] Asks first, replaces only the seat layout, own images stay

### 4.6 „Przywróć szablon” on a group — ✅ Passed
- **User story / acceptance criterion**: AC 16; R5.11, R11.5
- **Preconditions**: customized group on „święta”

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | „↺ Przywróć szablon” | Confirm with the group body | „Przywrócić szablon? Usuniemy własny układ miejsc, własne tło i własny awatar sceny. Grupa i terminy bez własnej sceny wrócą do szablonu „święta”.” | ✅ |
| 2 | Confirm | Saved at once, summary gone | No „Zapisz” needed; section back to tiles + „🎨 Dostosuj scenę”; DB: 0 scene media rows, custom columns NULL | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/10-confirm-restore-group.png`
- **Acceptance criteria checklist**:
  - [x] Restore after a confirm, immediate, images removed

### 4.7 Term copy-on-write — ✅ Passed
- **User story / acceptance criterion**: AC 19; R5.10, R11.3, R13.4
- **Preconditions**: group re-customized (layout, background, avatar, dim 40); term 2 inheriting

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open term edit | Intro, „Jak w grupie (święta, dostosowano)” + inheriting subtitle, label, „🎨 Dostosuj dla tego terminu” + info box | All present with the spec copy | ✅ |
| 2 | Open the editor | „Scena terminu”, group images shown, restore hidden while inheriting | Title „Scena terminu”; „Własne tło”, „Własny awatar”, dim 40; „Przywróć szablon” absent | ✅ |
| 3 | Seat 2 Shift+↓ ×2 | Copy-on-write | Term: `inherits: false`, own template pinned, fresh media rows for both images (new keys); „Przywróć szablon” appears | ✅ |
| 4 | Other terms | Still inherit | Terms 1 and 3: `inherits: true`, group background key, seat 2 unchanged | ✅ |
| 5 | Upload „tlo-dwa.jpg” on the term, Gotowe | Term summary | „Ten termin ✓ Dostosowano”, „Szablon: święta”, bullets; „Jak w grupie” subtitle „Wraca do sceny grupy.” | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/11-term-edit-inheriting.png`, `screenshots/12-term-editor-inherited.png`, `screenshots/13-term-edit-customized.png`
- **Acceptance criteria checklist**:
  - [x] The first change copies template, layout, crop, dim and images as new files
  - [x] The other terms keep inheriting

### 4.8 C1 + W4: the term draft follows the saved scene — ✅ Passed
- **User story / acceptance criterion**: AC 19, AC 22; R11.6, R6.3
- **Preconditions**: term 2 customized

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Plain „Zapisz” | Customization kept | API: `inherits: false`, own template, both images APPROVED | ✅ |
| 2 | Pick „Jak w grupie” | „Wrócić do sceny grupy?” | Spec body „Ten termin straci własny układ miejsc, własne tło i własny awatar sceny. Obrazy zostaną usunięte.” Anuluj / Jak w grupie | ✅ |
| 3 | Confirm, open „🎨 Dostosuj scenę”, close with Gotowe | Pick resets to saved | Selected option back to „Ten termin ✓ Dostosowano” | ✅ |
| 4 | „Zapisz” | No wipe | API unchanged: own scene and images kept | ✅ |
| 5 | Pick „Jak w grupie”, confirm, „Zapisz” | Full reset | `inherits: true`, no own template, 0 term media rows; group scene shown | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/14-confirm-jak-w-grupie.png`
- **Acceptance criteria checklist**:
  - [x] Plain „Zapisz” keeps the term's customization
  - [x] An abandoned pick resets on modal close
  - [x] An explicit „Jak w grupie” asks first and then removes the layout and images

### 4.9 PRIVATE gating — ✅ Passed
- **User story / acceptance criterion**: AC 17; R7.1–R7.3
- **Preconditions**: PRIVATE group customized (own background, avatar, dim 35)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Member opens the PRIVATE term page | Own background, dim, pads | Own `w1600.webp`, `rgba(10, 20, 15, 0.35)` | ✅ |
| 2 | Member search | Own avatar on group and term tiles | Own avatar `w400` on every PRIVATE tile, „W Twoich grupach” | ✅ |
| 3 | Non-member `GET /api/terms/{id}`, `GET /api/groups/{id}` | Template images + own layout | Template background/avatar, dim 0, 6 custom seats | ✅ |
| 4 | Non-member / anonymous `access` and public view | No term | `term` absent; page shows „🔒 Ta grupa jest prywatna” | ✅ |
| 5 | Non-member search | No PRIVATE rows | Only PUBLIC group tiles | ✅ |
| 6 | Anonymous on a PUBLIC term page | Own background | Own background + `rgba(10, 20, 15, 0.4)` | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/15-private-term-member-own-bg.png`, `screenshots/18-private-term-nonmember.png`, `screenshots/19-public-term-anonymous-own-bg.png`
- **Acceptance criteria checklist**:
  - [x] Members and organizers see the own images of a PRIVATE group
  - [x] Non-members get the template images with the own layout
  - [x] PUBLIC: everyone sees them

### 4.10 Admin takedown — ⚠️ Passed with issues
- **User story / acceptance criterion**: AC 17, AC 18; R8
- **Preconditions**: admin; a term copy made by copy-on-write on term 3

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | `/admin/photos` (All) | Scene rows labelled by target | „Page · Scene: Klub planszówek Oliwa 132645 · Scene background”, „… · term 2026-12-15 · Scene avatar/background” | ✅ |
| 2 | Reject the group background | REJECTED; term copy untouched | Group row REJECTED; term-3 copy APPROVED (accepted risk M5) | ✅ |
| 3 | Inheriting term, public read | Template background | Template background, dim 0; own avatar still on the tiles | ✅ |
| 4 | Organizer summary | „Odrzucone” | „Własne tło (przyciemnienie 40%) Odrzucone” | ✅ |
| 5 | Organizer editor | „Odrzucone” + text | „Odrzucone” tag and „Admin odrzucił ten obraz. Scena pokazuje tło szablonu. Wgraj inne.”; stage shows the template background | ✅ |
| 6 | Controls on a rejected background | — | Crop, zoom and „Przyciemnienie 40%” stay active although the stage shows no dim | ⚠️ |

- **Issues observed**: §5.4 C4
- **Evidence**: `screenshots/20-admin-photos-scene-labels.png`, `screenshots/21-summary-odrzucone.png`, `screenshots/22-editor-odrzucone.png`
- **Acceptance criteria checklist**:
  - [x] Takedown → template background for everyone
  - [x] „Odrzucone” in the editor and in the summary; no notification
  - [x] Term copies are separate rows, labelled with their term

### 4.11 Mobile editor (390×844) — ⚠️ Passed with issues
- **User story / acceptance criterion**: AC 22; R12.4, R13.4
- **Preconditions**: organizer, phone viewport

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open the editor | Full height, title „Scena grupy”, bottom Gotowe | Sheet 844 px tall from y=0; „Scena grupy”; full-width Gotowe at the bottom (351×40) | ✅ |
| 2 | Tabs | Układ / Tło / Awatar | Present and switch sections | ✅ |
| 3 | Change Reszta | Status in the header | „Zapisywanie…” → „Zapisano” next to ✕ | ✅ |
| 4 | Edges | Sheet covers the viewport | The host page's scrollbar strip stays visible to the right of the sheet (body not scroll-locked) | ⚠️ |

- **Issues observed**: §5.4 C1
- **Evidence**: `screenshots/23-mobile-editor-uklad.png`, `screenshots/24-mobile-editor-tlo.png`, `screenshots/25-mobile-editor-awatar.png`, `screenshots/26-mobile-editor-saved-status.png`
- **Acceptance criteria checklist**:
  - [x] Full-height sheet, tabs, bottom Gotowe

### 4.12 Search tiles and the plugin-off case — ✅ Passed
- **User story / acceptance criterion**: AC 18, AC 24; R7.5, R7.6, R11.8
- **Preconditions**: both groups with an own avatar

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | `/search?q=132645&mode=events` | Own avatar on term and group tiles (4:5) | Own avatar `w400` on all 8 tiles | ✅ |
| 2 | Disable the plugin (`PATCH …/enabled false`), open group edit | No „Dostosuj”, the rest works | 0 Dostosuj buttons; summary, „↺ Przywróć szablon” and tiles render | ✅ |
| 3 | Re-enable | — | 200 | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/17-search-member-tiles.png`, `screenshots/27-plugin-disabled-no-dostosuj.png`
- **Acceptance criteria checklist**:
  - [x] Own avatar on the search tiles
  - [ ] Organization page tiles (not verified)
  - [x] Without `scene.editor`, „Dostosuj” is hidden and scenes still work

## 5. Discrepancies

### 5.1 Critical
_None observed._

### 5.2 Major
_None observed._

### 5.3 Minor
**M1 — Backward Tab cannot re-enter the plugin iframe**
- **Spec requirement**: R12.5: „Leaving forwards goes to the first host control (✕). Leaving backwards goes to the last (Gotowe). Focus therefore never leaves the `aria-modal` sheet.” Accessibility standard: keyboard navigation.
- **Expected**: Shift+Tab from ✕ goes to Gotowe, then wraps back into the iframe's last control.
- **Actual**: Shift+Tab from ✕ goes to Gotowe and then stays on Gotowe on every further press. Forward Tab (Gotowe → ✕ → iframe) works.
- **Evidence**: `screenshots/05-close-while-saving-guard.png` (sheet chrome); activeElement trace: `BUTTON:Gotowe` ×3
- **Root cause hypothesis**: the sheet's `trapFocus` wraps Shift+Tab from the first host control to the trailing sentinel. The sentinel's onFocus then sends focus to Gotowe, as it does when leaving the iframe backwards. The trap and the sentinels form a loop that never enters the iframe.
- **User impact**: keyboard users reach the plugin only with forward Tab. Focus is never lost.
- **Recommended fix**: when focus arrives on the trailing sentinel from the host side (`relatedTarget` outside the iframe), move it into the iframe (`iframe.focus()`) instead of to Gotowe. Alternatively, exclude the sentinels from the trap's wrap targets.
- **Workaround**: Tab forwards from ✕ into the iframe.

### 5.4 Cosmetic
**C1 — Host scrollbar visible beside the full-height phone sheet**
- **Spec requirement**: R12.4: `wide` is „full height on a phone (`h-dvh`, no rounded top)”; mockup `screen:scene-editor-mobile`.
- **Expected**: the sheet covers the viewport.
- **Actual**: at 390 px the sheet is 375 px wide. The host page's scrollbar strip stays visible on the right, because `body`/`html` `overflow` is `visible` while the sheet is open.
- **Evidence**: `screenshots/23-mobile-editor-uklad.png`
- **Root cause hypothesis**: `ModalSheet size="wide"` does not lock page scroll. Desktop Chromium shows classic scrollbars; phones with overlay scrollbars will not show the strip.
- **User impact**: visual only, mainly on desktop browsers at phone width.
- **Recommended fix**: lock body scroll while the sheet is open, or use `scrollbar-gutter`.
- **Workaround**: none needed.

**C2 — Malformed body gets 400 before 403 on the PUT**
- **Spec requirement**: AC 20: non-organizers „get 403 from every scene endpoint”.
- **Expected**: 403 for a member.
- **Actual**: `PUT /api/groups/{id}/scene` with `{}` as a member returns 400 „Validation failed”. With a valid body it returns 403.
- **Evidence**: API probe (§4.1 step 6)
- **Root cause hypothesis**: FastAPI validates the body before the route's own authorization check (`_authorize`). The matrix row only checks EDIT.
- **User impact**: none in the UI. An API client learns the body schema without authorization, which is the existing pattern on other routes.
- **Recommended fix**: accept as is, or note it in the API docs.
- **Workaround**: n/a.

**C3 — „Wgraj tło” renders as a blue filled button**
- **Spec requirement**: mockup `screen:scene-editor-desktop` (outline buttons in the app's teal palette).
- **Expected**: outline or teal styling like „Zmień zdjęcie” / „Wgraj awatar”.
- **Actual**: blue filled primary button before the first upload.
- **Evidence**: `screenshots/02-editor-modal-desktop-open.png`
- **Root cause hypothesis**: the plugin's primary button class comes from `plugin-ui.css` (blue), not from the app tokens.
- **User impact**: visual inconsistency only.
- **Recommended fix**: use the plugin's secondary/outline button, or the teal accent.
- **Workaround**: none needed.

**C4 — Crop and dim stay editable on a rejected background**
- **Spec requirement**: R13.5: crop and dim „only while an own background exists”; a REJECTED background falls back to the template (AC 17).
- **Expected**: the controls are clearly inactive, or the dim visibly does nothing while the image is rejected.
- **Actual**: after the takedown, the editor keeps Kadrowanie, Powiększenie and „Przyciemnienie 40%” active, while the stage shows the template background with no dim.
- **Evidence**: `screenshots/22-editor-odrzucone.png`
- **Root cause hypothesis**: `BackgroundSection` treats any own row, including a REJECTED one, as „exists”, but the renderer applies dim only to an approved own background.
- **User impact**: a slider that changes nothing on screen until a new image is uploaded.
- **Recommended fix**: hide or disable the crop/dim controls while the status is REJECTED, or add a short note.
- **Workaround**: upload a new background.

## 6. Console & Network Errors
| Source (file:line) | Message | Frequency | Severity | Impact |
|---|---|---|---|---|
| `GET /api/organizations/mine` | 404 (Not Found) | Every panel page load | Cosmetic | Pre-existing: the organizer has no Organization; unrelated to scenes |
| `PUT /api/groups/{id}/scene` | 409 (Conflict) | Once | Minor | Expected in the two-tab conflict test (§4.4) |
| react-dom (iframe) | „An iframe which has both allow-scripts and allow-same-origin … can escape its sandboxing.” | Each editor open | Cosmetic | Accepted same-origin sandbox risk (phase 1) |
| accounts.google.com/gsi | 403 / „origin is not allowed for the given client ID” | Login page | Cosmetic | Local dev origin is not registered for Google sign-in; unrelated |

Backend log: no tracebacks or ERROR lines during the run.

## 7. Spec Alignment
- **Fully implemented**:
  - R5 organizer scene API: GET/PUT, image POST/DELETE, DELETE custom, 403/404, token 409, copy-on-write;
  - R6 template change (layout only) and „Jak w grupie” full reset;
  - R7 PRIVATE gating and the tile avatar chain;
  - R8 moderation labels and takedown;
  - R10.2 dim layer and pads;
  - R11.2–R11.8: copy, summary, confirms, C1 `scenePick`, invalidation (summary, term page and search refresh without a reload), plugin gating;
  - R12.4–R12.5: wide sheet, header actions, guarded close, iframe title, phone layout;
  - R13: `/customize`, BackgroundSection, AvatarSection, upload errors, the restore hidden while inheriting.
- **Partially implemented**:
  - R12.5 focus sentinels: the forward path works, the backward wrap does not enter the iframe (M1);
  - R13.5 crop/dim „only while an own background exists”: still shown for a REJECTED one (C4).
- **Not implemented**: _None observed._
- **Extra (unspecified) behavior**:
  - the plugin keeps the admin editor's Edycja/Podgląd toggle, the „Miejsca ręcznie” section and the tile preview on `/customize`;
  - „↺ Przywróć szablon” sits inside the active tab on the phone.

## 8. Variances from Plan
- **No pre-0119 dump.** The DB was already at 0120 (migrated by the user's `npm run server` at 13:16). The pre-E2E dump is at 0120: `verification/local-pre-e2e-0120.dump`.
- **The Next dev server already running on :5173 exited** after a Next.js security-upgrade notice. It was restarted with `npx next dev -p 5173`; no upgrade was run.
- **Some setup went through the organizer API,** after the same flow had been verified in the UI: re-customizing both groups after the restore, and the copy-on-write on term 3 for the moderation label check.
- **The close-while-saving state was forced** with a Playwright route that delays the PUT by 5 s.
- **Generated images**, not real photos, were used (`tlo-boisko.jpg`, `tlo-dwa.jpg`, `awatar.png`, `notes.txt`).
- **Not exercised:**
  - organization-page tiles;
  - the term-level „Przywróć szablon” in the UI;
  - the 15 MB limit;
  - a 500 save error;
  - touch drag;
  - AC 23 (statement budgets, test-suite scope).

## 9. Evaluation Against Exit Criteria
| Criterion (from spec) | Status | Evidence |
|---|---|---|
| 16. Dostosuj → move seats, people, rest, size; autosave; restore after a confirm, without „Zapisz” | ✅ | §4.2, §4.6 |
| 17. Own background with crop + dim, shown at once with pads; PRIVATE gating; takedown → template background, „Odrzucone” | ✅ | §4.2, §4.9, §4.10 |
| 18. Own avatar on tiles; „Użyj tła sceny”; fallback after a takedown | ✅ | §4.2 step 8, §4.12 (organization page not verified) |
| 19. Term copy-on-write; others inherit; „Jak w grupie” asks, then resets on „Zapisz” | ✅ | §4.7, §4.8 |
| 20. No „Dostosuj” and 403 for non-organizers; 404 for missing | ✅ | §4.1 (C2: 400 for a malformed body) |
| 21. Template change asks „Zmienić szablon?”, replaces only the layout | ✅ | §4.5 |
| 22. Guarded close, Tab inside the sheet, invalidation, plain „Zapisz” keeps, stale editor 409 | ✅ | §4.3, §4.4, §4.8 (M1 on backward Tab) |
| 23. Statement budgets | ⚠️ | Not measurable in E2E; covered by the test suite, not verified here |
| 24. Without `scene.editor`, „Dostosuj” is hidden, scenes still work | ✅ | §4.12 |

## 10. Recommendations
- **Must fix before merge**: _None._
- **Should fix soon**: §5.3 M1 (backward Tab into the plugin)
- **Nice-to-have**: §5.4 C1 (phone sheet scroll lock), §5.4 C3 (upload button colour), §5.4 C4 (crop/dim on a rejected background), §5.4 C2 (document or accept the 400-before-403 order)

## 11. Artifacts
- **Screenshots**: `verification/screenshots/` (32 files: 27 run screenshots `01-…` to `27-…`, plus 5 mockup renders `m-*.png` for the fidelity comparison)
- **Visual-fidelity report**: `verification/visual-fidelity.md` (+ `visual-fidelity.html`)
- **Console log dump**: inline in §6
- **DB dump**: `verification/local-pre-e2e-0120.dump` (6.0 MB, taken at 0120 before any E2E data)

## 12. Conclusion
⚠️ GO WITH CAVEATS. Every acceptance criterion that a browser can check (16–22, 24) passed on the real stack with uploads to storage, and no Critical or Major issue was found. The one Minor finding is a keyboard path (backward Tab into the plugin) that does not break the focus trap. The four Cosmetic findings are visual or API-ordering details. Recommendation: merge, and fix M1 in a follow-up (or before merge, if keyboard parity is required now). The DB stays at 0120 with the test data and the pre-E2E dump. The dev servers started for this run are stopped.
