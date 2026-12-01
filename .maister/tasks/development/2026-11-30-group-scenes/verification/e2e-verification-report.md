# E2E Verification Report

## TL;DR
- **Verdict: GO WITH CAVEATS.** All 9 scenarios passed in a live browser: 7 cleanly, 2 with small issues. There are no Critical or Major findings.
- Working end to end: the admin plugin editor (autosave, drag, keyboard, undo, uploads, publish, navigation guard), Settings (default scene, meeting avatar), the organizer pickers, the term-page `SceneView` and the organizer hint, the 4:5 search grid with every fallback, the organization-page cards and the home "Najbliższe spotkania" tiles.
- Storage (DigitalOcean Spaces) worked, so every upload path was exercised.
- Findings: 1 Minor (the host URL does not follow the plugin's editor route, so a reload returns to the list) and 6 Cosmetic.

## Key Decisions
- **The backend ran as a fresh local uvicorn** on head 0118, after a `pg_dump` (`verification/local-predeploy.dump`, 6.0 MB). A stale non-reload uvicorn on :8080 was stopped first.
- **The admin is a freshly registered account given ADMIN + PLUGIN_MANAGEMENT through SQL**, as the orchestrator allowed. No password for the existing admins is known. The organizer and participant were registered through the API.
- **Data was seeded through the public API:** the group, terms, location, RSVPs, an event with a banner, and the template states for the fallback tiles. The 409 and network-error paths were forced with an out-of-band template PUT and a Playwright route stub.
- **Settings were put back** at the end (`max_featured_items` 3, default scene "Brak", no meeting avatar). The test templates, group, terms and event stay in the dev DB.

## Open Questions / Risks
- **Minor:** while the plugin editor is open, the host URL stays `/admin/plugins/scenes`. A browser reload brings the admin back to the template list, not to the editor. The data is intact, so "survives a reload" holds for the values, not for the screen. (§5.3)
- **Cosmetic:** in the desktop admin sidebar, "Sceny" is not highlighted while the plugin is open ("Plugins" is), and there is no "PLUGINY" section header as the mockup shows. (§5.4)
- **Not verified:**
  - the Ctrl+Z path inside a text field;
  - touch dragging (mouse and keyboard only);
  - submitting the add-term form with an override;
  - the `FirstTermStepperOrganizer` picker;
  - the `prefers-reduced-transparency` fallback;
  - contrast measurements.

## 1. Identifier
- **Task**: 2026-11-30-group-scenes (Group scenes, phase 1)
- **Task path**: C:\Users\karas\Desktop\swaptime\group-thing-app\.maister\tasks\development\2026-11-30-group-scenes
- **Spec**: implementation/spec.md
- **Date**: 2026-11-30
- **Git ref**: eee2c44 + uncommitted working tree (branch main)
- **Tester**: e2e-test-verifier (maister)

## 2. Test Environment
| Field | Value |
|---|---|
| Base URL | http://localhost:5173 (Next dev, proxying `/api` to uvicorn on :8080); plugin dev server http://localhost:3005 |
| Browser | Playwright MCP Chromium |
| Viewport | 1280×900 (desktop), 375×800 (mobile drawer), 375 / 800 / 1200 wide (search grid) |
| Auth context | anonymous; admin (`e2e.scenes.admin.…`, ADMIN + PLUGIN_MANAGEMENT); organizer (`e2e.scenes.org.…`); participant (`e2e.scenes.guest.…`) |
| Test data | Live dev DB migrated 0114 → 0118, seeded through the API; Spaces storage on (CA bundle via `AWS_CA_BUNDLE`) |

## 3. Executive Summary
**Verdict**: ⚠️ GO WITH CAVEATS

| Metric | Count |
|---|---|
| Scenarios planned | 9 |
| Scenarios executed | 9 |
| Passed | 9 |
| Failed | 0 |
| Blocked | 0 |
| Pass rate | 100% |
| Critical issues | 0 |
| Major issues | 0 |
| Minor issues | 1 |
| Cosmetic issues | 6 |

Every user story ran against the real stack: the admin editor, Settings, the organizer pickers, the term page, search, the organization page and the home tiles. Autosave behaved as specified:
- "Zapisywanie…" → "Zapisano";
- a 409 showed the server message with "Odśwież";
- a 500 showed "Nie udało się zapisać" with "Ponów";
- the host's leave guard blocked navigation while the plugin reported `error` and released it after a successful retry.

Resolution held term → group → default everywhere it was checked: the API, the term page and the search tiles. The avatar fallback chain (template avatar → background → system avatar → brand initial) showed in one search result set. The only functional caveat is that the host URL does not follow the plugin route. The other findings are cosmetic.

## 4. Verification Scenarios

### 4.1 A. Admin navigation and plugin list — ⚠️ Passed with issues
- **User story / acceptance criterion**: Admin stories; R12.6, R13.6; SC1 (desktop sidebar and mobile drawer)
- **Preconditions**: admin logged in; manifest registered with `PUT /api/plugins/scenes/manifest` (200); plugin dev server on :3005; `/assets` proxied to :5173 (200)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/admin/plugins/scenes` | Sidebar "Sceny"; plugin list in the iframe | Sidebar "Sceny" with the drama icon; iframe shows "Sceny", "＋ Nowy szablon", the hint text, "Nie ma jeszcze żadnej sceny." | ✅ |
| 2 | Active state in the sidebar | "Sceny" highlighted (mockup) | "Plugins" highlighted, not "Sceny" | ⚠️ |
| 3 | Click "＋ Nowy szablon" | Draft created, editor opens | `POST` created "Nowy szablon" (BASIC, 12 seats); iframe at `/templates/{id}` | ✅ |
| 4 | Mobile 375 px → "Open menu" | "Pluginy" section with "Sceny" | Drawer shows "PLUGINY → Sceny" | ✅ |
| 5 | Tap "Sceny" in the drawer | Drawer closes, plugin list loads | URL `/admin/plugins/scenes`, drawer closed, list rendered | ✅ |
| 6 | List after publishing and setting the default | Category sections, 4:5 thumbs, seat label, Opublikowany/Szkic, "Domyślna" | PODSTAWOWE / PRZYJĘCIA, "13 miejsc"/"6 miejsc", "Opublikowany", "Domyślna" on Ognisko | ✅ |

- **Issues observed**: §5.4 C1 (sidebar active state); §5.3 M1 (the host URL does not follow the plugin route)
- **Evidence**: `screenshots/01-admin-plugin-list-empty.png`, `screenshots/12-plugin-list-default-marker.png`, `screenshots/13-mobile-drawer-pluginy.png`, `screenshots/14-mobile-plugin-list.png`
- **Acceptance criteria checklist**:
  - [x] "Sceny" in the desktop sidebar
  - [x] "Pluginy → Sceny" in the mobile drawer, which closes on click
  - [x] "＋ Nowy szablon" creates a draft and opens the editor

### 4.2 B. Scene editor — ⚠️ Passed with issues
- **User story / acceptance criterion**: Admin editor story; R13.7, R13.8, R12.1–R12.3; SC1, SC2
- **Preconditions**: the draft from 4.1, renamed "Ognisko E2E"

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Rename; set Liczba osób 16 | Autosave; summary updates | "Zapisywanie…" → "Zapisano"; "12 miejsc na scenie + reszta 4 = 16 osób" | ✅ |
| 2 | "Miejsca ↔ reszta" →→ | +2 seats, total constant | 14 seats, Reszta 2, total 16 | ✅ |
| 3 | "Rozmiar awatarów" ←×5 | 6.0 → 5.5 | 5.5, saved | ✅ |
| 4 | Mouse-drag the organizer and seat 1 | Moves and saves on drag end | ★ 50%,17% → 35.7%,24.6%; seat 1 50%,30% → 61.9%,45.3%; "Zapisano" | ✅ |
| 5 | Seat 1: Enter, →, Shift+↓ | +1 unit x, +5 units y | +0.625 % x (1/160), +2.5 % y (5/200) | ✅ |
| 6 | Move seat 2 onto seat 3 | Overlap warning | "Nachodzą na siebie: 2 i 3" | ✅ |
| 7 | Delete seat 5; Delete on ★; Backspace on "+" | Seat removed; ★ and "+" stay | 14 → 13 seats, "reszta 3"; ★ and "+" kept | ✅ |
| 8 | "Cofnij", then Ctrl+Z | Each undoes one step and autosaves | Seat 2 reverted step by step; "Zapisywanie…" → "Zapisano" | ✅ |
| 9 | Podgląd; "Zapisanych w podglądzie" → max | Sample families and "+N" | Slider max 26 (total + 10); 13 lettered families plus "+13" | ✅ |
| 10 | Reload the page and reopen the template | Values persisted | Name, 16/3, 5.5, seat 2 position equal after reload (`GET` matches) | ✅ |
| 11 | "Wgraj tło" (JPG) | Background shown, fit reset | w1600 + w400 from Spaces; "Zapisano" | ✅ |
| 12 | Powiększenie / Poziomo sliders | Fit applied and saved | 135 %, x 0.03; stage re-cropped | ✅ |
| 13 | "Wgraj inny awatar" (PNG) | Avatar previews; "Użyj tła sceny" appears | Three previews (term tile, group card, full tile) | ✅ |
| 14 | "Użyj tła sceny" | Avatar falls back to the background | "Awatar to tło sceny w obecnym kadrze." | ✅ |
| 15 | Check "Opublikowany" | Published | List shows "Opublikowany" | ✅ |
| 16 | Second template: slider to min, Delete ×2 | Last seat never removed | min = 1, "1 miejsce na scenie + reszta 11 = 12 osób"; Delete/Backspace do nothing; "Usuń zaznaczone" disabled | ✅ |
| 17 | Out-of-band PUT, then an arrow key | 409 message with "Odśwież" | "Ktoś inny zmienił tę scenę. Odśwież stronę." with "Odśwież" | ✅ |
| 18 | Click sidebar "Settings" in the error state | Guard dialog with the plugin text | "Odrzucić zmiany? Zapis zmian w kreatorze jeszcze trwa albo się nie udał…" with "Wróć do edycji"/"Odrzuć" | ✅ |
| 19 | "Odśwież" | Template reloaded | Out-of-band role "gospodarz" shown; status idle | ✅ |
| 20 | Stub PUT → 500, then an arrow key | "Nie udało się zapisać" with "Ponów" | "Nie udało się zapisać: boom" with "Ponów" | ✅ |
| 21 | Remove the stub, "Ponów", then leave | Saved; navigation not blocked | "Zapisano"; `/admin/settings` opens without a dialog | ✅ |

- **Issues observed**: §5.4 C4 (section numbering 1, 3, 4; "Obraz" lives in the metadata area); §5.4 C5 (the iframe has its own inner scroll)
- **Evidence**: `screenshots/02-editor-new-draft.png`, `screenshots/03-editor-overlap-warning.png`, `screenshots/04-editor-preview.png`, `screenshots/05-editor-background-fit.png`, `screenshots/06-editor-avatar-uploaded.png`, `screenshots/07-plugin-list-published.png`, `screenshots/08-editor-conflict-409.png`, `screenshots/09-guard-dialog.png`, `screenshots/10-editor-save-error-retry.png`
- **Acceptance criteria checklist**:
  - [x] Fields and slider 2 stay in sync; total is constant
  - [x] Mouse drag of the organizer and seats; keyboard arrows and Shift
  - [x] Delete never removes the organizer, the rest point or the last seat
  - [x] Overlap warning
  - [x] Edit / preview toggle with "+N"
  - [x] Status "Zapisywanie…/Zapisano"; "Ponów" on error; "Odśwież" on 409
  - [x] Values survive a reload
  - [x] Undo (button and Ctrl+Z) autosaves
  - [x] Background and avatar upload, "Użyj tła sceny", publish
  - [x] Guard on leaving after an error; released after a successful save
  - [ ] Touch drag (not exercised)

### 4.3 C. Admin settings — ✅ Passed
- **User story / acceptance criterion**: Admin default-scene story; R11, R2; SC3
- **Preconditions**: two published templates

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/admin/settings` | "Domyślna scena" select with Brak + published; help and note texts | Options Brak / Ognisko E2E / Stół E2E; both texts match the spec | ✅ |
| 2 | Pick a .txt for the meeting avatar | Inline error | "Plik musi być obrazem JPG, PNG lub WebP do 15 MB." | ✅ |
| 3 | Type limit 5, pick "Ognisko E2E", upload a JPG | Upload keeps the unsaved draft | After upload: limit still "5", select still "Ognisko E2E"; preview and miniatura shown; "Usuń (wróć do koloru marki)" appears | ✅ |
| 4 | "Zapisz" | Saved with no self-inflicted 409 | API: `max_featured_items` 5, default = Ognisko, avatar set; public read returns `{url, thumb_url}` | ✅ |
| 5 | Plugin: open the default template | Toggle disabled with the hint | Checkbox disabled; "To domyślna scena. Najpierw wybierz inną w ustawieniach." | ✅ |
| 6 | API PUT `is_published=false` on the default | 409 with the Polish message | 409 "To domyślna scena. Najpierw wybierz inną w ustawieniach." | ✅ |
| 7 | API settings PUT with a draft template | 400 | 400 "Domyślna scena musi być opublikowanym szablonem." | ✅ |
| 8 | "Usuń (wróć do koloru marki)" | Deletes at once; brand fallback | No dialog; preview shows "A" and "Kolor marki z inicjałem grupy" | ✅ |

- **Issues observed**: §5.4 C3 (the buttons render without button styling)
- **Evidence**: `screenshots/11-settings-avatar-uploaded-draft-kept.png`, `screenshots/26-settings-avatar-deleted.png`
- **Acceptance criteria checklist**:
  - [x] Default scene saved (published only; 400 otherwise)
  - [x] Meeting avatar upload and delete
  - [x] Unpublishing the default → 409
  - [x] The draft survives an upload

### 4.4 D. Organizer pickers — ✅ Passed
- **User story / acceptance criterion**: Organizer pick and override stories; R9, R3.3–R3.4; SC4
- **Preconditions**: organizer with "Grupa Sceny E2E" (PUBLIC) and two terms (12 and 19 Dec)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Group edit, default set | "Wygląd grupy"; first "Domyślna scena (Ognisko E2E)" with subtitle; categories | Exactly so; PODSTAWOWE / PRZYJĘCIA headings; radiogroup with `aria-labelledby` | ✅ |
| 2 | Arrow keys | Move and select (roving tabindex) | → focuses and checks Ognisko, → Stół; `tabindex` 0/−1 | ✅ |
| 3 | Pick "Stół E2E", "Zapisz" | Saved | API `scene_template_id` = Stół | ✅ |
| 4 | Term edit (19 Dec) | "Wygląd spotkania", intro, first "Jak w grupie (Stół E2E)" | Exactly so, with "Zmiana sceny grupy zmieni też ten termin." | ✅ |
| 5 | Pick "Ognisko E2E" | Info line | "Ten termin ma inną scenę niż grupa." | ✅ |
| 6 | Save | Override stored; the other term inherits | `/api/groups/{id}/terms`: 19 Dec → Ognisko (override); 12 Dec → Stół (inherited) | ✅ |
| 7 | Group null, default Ognisko → term edit | "Jak w grupie (Domyślna scena: Ognisko E2E)" | Exactly so, "Grupa nie ma własnej sceny – działa domyślna admina." | ✅ |
| 8 | No default, no group scene | "Bez sceny" / "Jak w grupie (brak sceny)" | Both labels and subtitles match the spec (group and `/add/term`) | ✅ |
| 9 | Group on Ognisko, admin unpublishes it | Checked, grayscale, badge; disabled after another pick | Grayscale tile, "niedostępny – wycofany przez admina"; after picking "Bez sceny" `aria-disabled="true"` and not clickable | ✅ |
| 10 | API: re-save the current unpublished one; override a term with it | 200; 400 | 200 (kept); 400 "Wybierz opublikowaną scenę." | ✅ |
| 11 | API: participant PATCHes the group | 403 | 403 | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/15-group-scene-picker.png`, `screenshots/16-term-scene-picker-override.png`, `screenshots/21-group-picker-bez-sceny.png`, `screenshots/23-group-picker-unpublished-current.png`
- **Acceptance criteria checklist**:
  - [x] Group pick saved
  - [x] Term override and the info line
  - [x] "Jak w grupie" variants (own scene, admin default, none)
  - [x] Unpublished current tile behaviour
  - [x] Non-organizer → 403
  - [ ] Submitting `/add/term` with an override and `FirstTermStepperOrganizer` (only the picker's presence in `/add/term` was checked)

### 4.5 E1. Term page with a scene — ✅ Passed
- **User story / acceptance criterion**: Participant story; R8.1, R8.3; SC5, SC6
- **Preconditions**: the 12 Dec term inherits "Stół E2E", reduced to 1 seat (rest 11). The admin signed up first and the participant second.

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Organizer opens the 19 Dec term (no sign-ups) | "Kto przychodzi" section, ghost seats, pill | `<section aria-labelledby>` + `<h3>` "Kto przychodzi"; background positioned by the fit (135 %); 13 ghost seats; "Nikt się jeszcze nie zapisał"; legend | ✅ |
| 2 | Participant opens the 12 Dec term | Viewer seated first, the rest in "+N" | Participant (signed up second) seated; admin moved to "+1"; neutral `#EEE8DC` background; 4:5 container | ✅ |
| 3 | Organizer avatar `title` | `organizer_role` | `title="gospodarz"` | ✅ |
| 4 | Click "+1" | Scrolls to the attendee list and focuses it | scrollY 0 → 593; focus on `SECTION#term-attendees` (tabindex −1) | ✅ |
| 5 | Anonymous visitor | Scene, no hint, no errors | "Kto przychodzi" shown; no hint; no console errors or warnings | ✅ |

- **Issues observed**: §5.4 C2 (the aria-label "Pokaż 1 kolejnych osób" is not inflected for N = 1)
- **Evidence**: `screenshots/17-term-page-organizer-scene-empty.png`, `screenshots/18-term-page-participant-viewer-first-plusN.png`, `screenshots/19-term-page-plusN-focus-attendees.png`
- **Acceptance criteria checklist**:
  - [x] Seats, ghost seats, "+(n − S)"
  - [x] Viewer's own sign-up always seated
  - [x] "+N" scrolls to and focuses the list
  - [ ] "Families with markers next" (no pledges seeded)

### 4.6 E2. Term page without a scene — ✅ Passed
- **User story / acceptance criterion**: Organizer hint story; R8.3; SC7
- **Preconditions**: group scene null, admin default "Brak", term without override

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Organizer opens the term | No scene section; hint card | No "Kto przychodzi"; "🎭 Dodaj scenę grupy" with the spec text; "Wybierz scenę" → `/groups/{id}/edit` | ✅ |
| 2 | Participant opens the term | Nothing | No section and no hint; attendee list present | ✅ |

- **Issues observed**: §5.4 C6 (the hint sits above the date card; the mockup has it below the term header card)
- **Evidence**: `screenshots/20-term-page-organizer-no-scene-hint.png`, `screenshots/22-term-page-participant-no-scene.png`
- **Acceptance criteria checklist**:
  - [x] No scene section anywhere
  - [x] Only the organizer sees "Dodaj scenę grupy"

### 4.7 F. Search grid and home tiles — ✅ Passed
- **User story / acceptance criterion**: "Anyone searching" story; R10, R4.2–R4.3; SC8, SC9
- **Preconditions**:
  - group on "Stół E2E" (uploaded avatar);
  - 12 Dec term overridden to "Szkic E2E" (published, no media);
  - 19 Dec term on Ognisko (background);
  - an event with an APPROVED banner;
  - organization "rodzinny grajdołek" with an APPROVED logo and cover.

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | `/search?q=e2e&mode=events` at 375 / 800 / 1200 | 2 / 3 / 4 columns, gap 12, 4:5, one link per tile | cols 2/3/4, gap 12px/12px, `aspect-ratio: 4 / 5` (158×198, 238×297, 275×344), 1 link per `<li>` | ✅ |
| 2 | `q=Sceny`: group, term ×2, event | Template avatar; background; system avatar; banner 4:3 | Group: avatar w400; 19 Dec term: background w400; 12 Dec term: meeting-avatar w400; event: banner w400 in a 1.333 box with a white strip and a "Wydarzenie" label | ✅ |
| 3 | Delete the meeting avatar, reload search | Brand initial | 12 Dec term shows `bg-primary` with "G" | ✅ |
| 4 | Tile content | Date chip, label, title, time · place, "W Twoich grupach", "+N pkt", `title`, sr-only date | "SOB 12 GRU", "SPOTKANIE", "18:00 · Warszawa, mazowieckie", "W Twoich grupach"; "+10 pkt" on another term; `title` "Grupa Sceny E2E · E2E Scenes Org …"; sr-only "sobota 12 grudnia, E2E Scenes Org …"; group "Najbliżej: sob 12 gru, 18:00" | ✅ |
| 5 | Organization tiles | Cover (or gradient), logo (or initials), "Organizacja", name | grajdołek: cover + logo; others: gradient + initials ("QO", "SO") | ✅ |
| 6 | Home "Najbliższe spotkania" | 4:5 tiles | 4 tiles with `aspect-ratio 4/5` (event + term tiles) | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/24-search-grid-375.png`, `screenshots/24-search-grid-800.png`, `screenshots/24-search-grid-1200.png`, `screenshots/25-search-scene-fallbacks.png`, `screenshots/27-search-brand-initial-fallback.png`, `screenshots/28-search-organization-tiles.png`, `screenshots/29-search-organization-logo-cover.png`, `screenshots/32-search-four-tile-kinds.png`, `screenshots/31-home-spotkania-tiles.png`
- **Acceptance criteria checklist**:
  - [x] 2/3/4 columns at 375/800/1200
  - [x] Term, event, group and organization tiles
  - [x] Fallback chain template avatar → background → system avatar → brand initial
  - [ ] `prefers-reduced-transparency` band (not emulated)

### 4.8 G. Organization page group card — ✅ Passed
- **User story / acceptance criterion**: R8.5, R4.1
- **Preconditions**: organization "rodzinny grajdołek" with groups and no own scene (admin default Ognisko at the time)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/rodzinny-grajdolek` | Group cards with a 4:5 `SceneAvatar`, no layout label | Two 220×275 thumbnails from the default's background w400; no "Układ/krąg/boisko/stół" text | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/30-organization-page-group-cards.png`
- **Acceptance criteria checklist**:
  - [x] 4:5 avatar in the group card
  - [x] `layout_mode` label gone

### 4.9 H. API resolution and authorization spot checks — ✅ Passed
- **User story / acceptance criterion**: R1.9, R2.3, R3.4–R3.5, R5; SC5, SC10
- **Preconditions**: API calls with the three tokens (tokens never printed)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | `GET /api/groups/{id}` keys | No `layout_mode`; `scene_template_id` + resolved `scene` | Keys include `scene`, `scene_template_id`, no `layout_mode`; resolved = the default | ✅ |
| 2 | `/api/public/groups/{id}/access` (participant) | `viewer_party_id` | Present (participant's party id) | ✅ |
| 3 | `GET /api/admin/scene-templates` as organizer | 403 | 403 | ✅ |
| 4 | Backend log over the whole session | No 5xx | No 5xx, no traceback (682 × 200) | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: none (API-only checks, recorded above)
- **Acceptance criteria checklist**:
  - [x] `layout_mode` absent from the API
  - [x] Non-admin 403 on the admin routes

## 5. Discrepancies

### 5.1 Critical
_None observed._

### 5.2 Major
_None observed._

### 5.3 Minor
**M1 — The host URL does not follow the plugin's editor route**
- **Spec requirement**: SC1 "Every change autosaves and survives a reload"; R12.4 (base-path resolution); R14.1 (deep links on nginx)
- **Expected**: Reloading while editing a template brings the admin back to that template.
- **Actual**: While the iframe is at `/templates/{id}`, the host stays at `/admin/plugins/scenes`. After a reload the iframe opens the list. The values were persisted (verified after reopening).
- **Evidence**: `screenshots/02-editor-new-draft.png` (host URL `/admin/plugins/scenes` while the editor is open)
- **Root cause hypothesis**: The plugin's `BrowserRouter` navigates inside the iframe only; the host route has no sub-path sync. The spec does not require it, so this is a UX gap rather than a spec violation.
- **User impact**: After a reload or a shared link, the admin has to click the template again.
- **Recommended fix**: Optional: mirror the plugin route into the host URL (for example `/admin/plugins/scenes/templates/{id}`) and pass it as the initial path to `PluginFrame`.
- **Workaround**: Reopen the template from the list.

### 5.4 Cosmetic
**C1 — The desktop sidebar does not mark "Sceny" as active**
- **Spec requirement**: `screen:admin-plugin-scenes-list` mockup (desktop "PLUGINY → Sceny", highlighted)
- **Expected**: "Sceny" highlighted under a "PLUGINY" header.
- **Actual**: "Sceny" is listed between Settings and Plugins without a header; "Plugins" (and "Panel") are highlighted instead.
- **Evidence**: `screenshots/01-admin-plugin-list-empty.png`
- **Root cause hypothesis**: Sidebar active matching uses the `/admin/plugins` prefix; the desktop sidebar keeps its pre-existing plugin-item rendering (R12.6 changed only the drawer).
- **User impact**: Weaker orientation for the admin.
- **Recommended fix**: Match plugin menu items by exact base path before the generic "Plugins" item.
- **Workaround**: None needed.

**C2 — The "+N" aria-label is not inflected for N = 1**
- **Spec requirement**: R8.1 `aria-label="Pokaż N kolejnych osób"`
- **Expected**: Correct Polish for every N ("Pokaż 1 kolejną osobę").
- **Actual**: "Pokaż 1 kolejnych osób" (spec-literal).
- **Evidence**: `screenshots/18-term-page-participant-viewer-first-plusN.png`
- **Root cause hypothesis**: Fixed template string without plural forms.
- **User impact**: Screen-reader users hear ungrammatical Polish for N = 1 (and 2–4).
- **Recommended fix**: Use a plural helper like `seatCountLabel`.
- **Workaround**: None.

**C3 — Settings buttons render without button chrome**
- **Spec requirement**: `screen:admin-settings-scenes` mockup (green "Zapisz", outlined "Wgraj nowy")
- **Expected**: Visible button styling.
- **Actual**: "Zapisz", "⬆ Wgraj nowy" and "Usuń (wróć do koloru marki)" look like plain text.
- **Evidence**: `screenshots/11-settings-avatar-uploaded-draft-kept.png`
- **Root cause hypothesis**: Chakra `Button`/`PrimaryButton` inside this admin page lose their styles (likely pre-existing: "Zapisz" used `PrimaryButton` before this feature too).
- **User impact**: The actions are harder to spot.
- **Recommended fix**: Check the Chakra/Tailwind preflight interaction on the admin shell.
- **Workaround**: None needed.

**C4 — Editor section numbering skips "2"**
- **Spec requirement**: `screen:scene-editor` (Układ miejsc, Obraz, Dopasowanie, Miejsca ręcznie)
- **Expected**: Four numbered sections, including "Obraz".
- **Actual**: "1 Układ miejsc", "3 Dopasowanie", "4 Miejsca ręcznie". "Wgraj tło" is in the metadata block above the stage.
- **Evidence**: `screenshots/03-editor-overlap-warning.png`
- **Root cause hypothesis**: The image section was moved into the metadata fields (R13.7 lists "Wgraj tło" there), but the numbering kept the mockup's.
- **User impact**: Minor confusion.
- **Recommended fix**: Renumber to 1–3 or add a "2 Obraz" heading.
- **Workaround**: None needed.

**C5 — Double scroll in the plugin page**
- **Spec requirement**: `screen:admin-plugin-scenes-list` / editor layout
- **Expected**: One scroll container.
- **Actual**: The iframe has its own scrollbar inside the scrolling host page.
- **Evidence**: `screenshots/06-editor-avatar-uploaded.png`
- **Root cause hypothesis**: Fixed-height `PluginFrame` with no auto-resize.
- **User impact**: Awkward scrolling on the long editor page.
- **Recommended fix**: Auto-size the iframe to its content height, or give it the full viewport height.
- **Workaround**: Scroll inside the frame.

**C6 — Organizer hint placement on the term page**
- **Spec requirement**: `screen:term-page-no-scene`, variant A
- **Expected**: The hint below the term header card.
- **Actual**: The hint sits directly under the group title, above the date card (where `SceneView` renders).
- **Evidence**: `screenshots/20-term-page-organizer-no-scene-hint.png`
- **Root cause hypothesis**: It reuses the visualization slot.
- **User impact**: None functional.
- **Recommended fix**: Keep as is or move it below the date card if design insists.
- **Workaround**: None needed.

## 6. Console & Network Errors
| Source (file:line) | Message | Frequency | Severity | Impact |
|---|---|---|---|---|
| `/api/organizations/mine` | 404 (users without an organization) | ~1–2 per panel page | Cosmetic | Pre-existing; unrelated to this feature |
| `accounts.google.com/gsi/button` | 403 and `[GSI_LOGGER] The given origin is not allowed for the given client ID` | On each `/login` load | Cosmetic | Environment (local origin not registered in Google); unrelated |
| iframe sandbox | Warning: `allow-scripts` + `allow-same-origin` can escape sandboxing | Each plugin page load | Cosmetic | Accepted risk in the spec (Open Questions) |
| `PUT /api/admin/scene-templates/{id}` | 409 / 500 | Once each | Cosmetic | Forced on purpose for the conflict and retry tests |

There were no hydration errors and no uncaught exceptions. The backend logged no 5xx.

## 7. Spec Alignment
- **Fully implemented** (as observed):
  - R1.9 admin API (create, PUT, uploads, avatar DELETE, 409s, 403);
  - R1.10 public list;
  - R2 settings (default, meeting avatar, public read, 400);
  - R3 pickers, validation and resolution;
  - R4 search metadata (scene avatar, banner, logo, cover);
  - R7 seat plural ("1 miejsce", "13 miejsc");
  - R8 `SceneView` / `SceneAvatar` / hint / viewer first / "+N" focus;
  - R9 pickers incl. the unpublished tile;
  - R10 tiles and grid;
  - R11 settings UI incl. the draft kept across an upload;
  - R12 `saveState` guard, drawer "Pluginy", upload rules (uploads went through the host);
  - R13 plugin list and editor.
- **Partially implemented**:
  - SC1 "survives a reload": the data survives, the editor screen does not (M1).
- **Not implemented**: _None observed._
- **Extra (unspecified) behavior**:
  - the plugin list shows "Nie ma jeszcze żadnej sceny." when empty;
  - the editor's avatar section shows "Awatar jest wgrany osobno." / "Awatar to tło sceny w obecnym kadrze." status lines.

## 8. Variances from Plan
- The admin account was created by registration plus SQL grants, not an existing admin.
- Tests 4.5 and 4.7 needed seeded states (a 1-seat template, a no-media override, an event with a banner), all set up through the API.
- The 409 was produced with an out-of-band API PUT; the network failure with a Playwright route stub returning 500.
- **Not executed:**
  - touch drag;
  - submitting `/add/term`;
  - `FirstTermStepperOrganizer`;
  - `prefers-reduced-transparency` emulation;
  - "families with markers next" (no pledges seeded);
  - the nginx production image (SC11), which is out of scope for the dev stack.
- **Environment:**
  - Stopping the stale backend (started by `npm run dev:all`) also stopped the original `next dev`. It was restarted with `npm run dev` and left running.
  - The plugin dev server on :3005 was stopped at the end.
  - Settings were put back to `max_featured_items` 3, default "Brak", no meeting avatar.

## 9. Evaluation Against Exit Criteria
| Criterion (from spec) | Status | Evidence |
|---|---|---|
| 1. Admin editor: create, upload, total/rest, resize, drag, publish, autosave survives reload, Ponów/Odśwież, guard | ✅ | §4.2 steps 1–21 (reload of the screen: M1) |
| 2. Fields and slider agree; slider changes seats without changing total; mouse/touch/keyboard | ✅ | §4.2 steps 1–2, 4–5, 16 (touch not tested) |
| 3. Settings: default (published only, 400 otherwise), avatar upload/delete, unpublish default → 409 | ✅ | §4.3 |
| 4. Organizer picks and overrides; "Jak w grupie" inherits; non-organizer 403 | ✅ | §4.4 |
| 5. Same resolved scene on the term page, public view and search; group change reaches only inheriting terms | ✅ | §4.4 step 6, §4.5, §4.7 step 2 |
| 6. Seating for 0, n ≤ S and n > S; "+N" scroll and focus; viewer first | ✅ | §4.5 |
| 7. No scene anywhere → no section; only the organizer sees the hint | ✅ | §4.6 |
| 8. Avatar fallback chain on tiles | ✅ | §4.7 steps 2–3 |
| 9. Search grid 2/3/4 with four tile kinds | ✅ | §4.7 step 1 (statement budgets are covered by the test suite, not E2E) |
| 10. `layout_mode` gone from API and UI | ✅ | §4.8, §4.9 step 1 |
| 11. Production nginx image serves the plugin | ❌ | Not verifiable on the dev stack (dev Vite server used) |
| 12. Tests and lint | ✅ | Out of E2E scope (see `verification/test-suite-results.md`) |

## 10. Recommendations
- **Must fix before merge**: _None._
- **Should fix soon**: §5.3 M1 (host URL / reload returns to the list); §5.4 C1 (sidebar active state)
- **Nice-to-have**: §5.4 C2 (plural aria-label), §5.4 C3 (settings button styling, likely pre-existing), §5.4 C4 (section numbering), §5.4 C5 (double scroll), §5.4 C6 (hint placement)

## 11. Artifacts
- **Screenshots**: `verification/screenshots/` (34 app screenshots + 7 rendered mockups)
- **Visual-fidelity report**: `verification/visual-fidelity.md`
- **Console log dump**: inline in §6
- **Pre-migration DB dump**: `verification/local-predeploy.dump`

## 12. Conclusion
⚠️ GO WITH CAVEATS. Every user story and acceptance criterion that can be exercised on the dev stack works in a real browser: the admin editor with autosave and the guard, Settings, the organizer pickers, term-page seating and the hint, and the 4:5 search grid with the whole fallback chain. There are no Critical or Major findings. The one Minor gap (the editor route not reflected in the host URL) and six cosmetic points do not block use. Recommendation: merge, and track M1 and C1 as follow-ups; check the production nginx image during the runbook deploy.
