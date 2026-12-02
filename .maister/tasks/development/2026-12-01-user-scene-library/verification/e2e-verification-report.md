# E2E Verification Report

## TL;DR
**Verdict: ✅ GO.** All 14 scenarios passed (2 with cosmetic issues), and there are no Critical, Major or Minor findings.
The main runtime risk did not occur. `/scenes/new` created exactly one draft (1 POST, 1 iframe insertion, the same iframe element after the address switched) through both the library link and a direct page load, and history back skips `/scenes/new`.
Blocking, falling through (term → group → admin default), deleting with detach, enforcing the limit (409 for 1 and 0), rejecting a foreign scene (400) and keeping a co-organizer's current scene all behave as the spec says, in the browser and in the API.
The 5 cosmetic findings concern accessibility and copy only.

## Key Decisions
- Spaces storage was reachable, so background and avatar uploads ran for real (200). The 409 path for storage being off was not exercised.
- Only one current leadership can exist per group (`uq_leaderships_active_group`), so the "co-organizer" case was simulated as a handover. The admin used `POST /api/leaderships` to move the group's leadership to another organizer and then back.
- The task's severity vocabulary maps to this template as follows: critical = Critical, warning = Major/Minor, info = Cosmetic.

## Open Questions / Risks
- Not verified at runtime: the `mcp:read`/`mcp:edit`-only 403 (no MCP token was minted), the concurrency races (AC6.4 and AC12.5 are covered by backend two-session tests), the first-term stepper draft, `beforeunload` on leaving the document, uploads over 15 MB, and the 409 with storage off.

## 1. Identifier
- **Task**: Sceny grupy, faza 3: biblioteka scen użytkownika (2026-12-01-user-scene-library)
- **Task path**: `.maister/tasks/development/2026-12-01-user-scene-library`
- **Spec**: `implementation/spec.md`
- **Date**: 2026-12-02
- **Git ref**: 14bdc5a + uncommitted working tree, branch `feature/group-scenes`
- **Tester**: e2e-test-verifier (maister)

## 2. Test Environment
| Field | Value |
|---|---|
| Base URL | http://localhost:5173 (Next dev) → backend uvicorn :8080 (DB at 0120 head), scenes plugin Vite :3005 |
| Browser | Playwright MCP Chromium |
| Viewport | 1366×900 desktop; 390×844 phone; the first editor screenshots were taken at the default ~512 px width |
| Auth context | Four fresh accounts: `e2e.sc3.{admin,org,member,other}.102650@example.com` (admin = ADMIN + PLUGIN_MANAGEMENT via SQL), plus anonymous contexts |
| Test data | Live dev DB. Places in Warszawa; groups „E2E SC3 Grupa A” (org) and „E2E SC3 Grupa Other” (other); term 2026-12-12 18:00; manifest re-registered (`scene.editor` → `/mine`, 200) |

## 3. Executive Summary
**Verdict**: ✅ GO

| Metric | Count |
|---|---|
| Scenarios planned | 14 |
| Scenarios executed | 14 |
| Passed | 14 |
| Failed | 0 |
| Blocked | 0 |
| Pass rate | 100% |
| Critical issues | 0 |
| Major issues | 0 |
| Minor issues | 0 |
| Cosmetic issues | 5 |

The library, the full-page editor host, the pickers, the admin block list and the limit setting all work end to end against the real backend and plugin.

The open runtime risk, a remounted iframe producing a second draft, was tested in two ways and did not occur:
- following the link: 1 POST, 1 iframe insertion, and the same marked element after `/scenes/<id>` was adopted;
- direct load of `/scenes/new`: 1 POST, 1 iframe.

Every Polish copy string checked matches the spec. The only findings are cosmetic: a duplicate accessible name, an editor hint that differs from the real tile fallback, an initial scroll offset inside the iframe on a phone, a blocked option that silently ignores clicks, and the pre-existing unstyled inputs on `/admin/settings`.

## 4. Verification Scenarios

### 4.1 Guest access is gated — ✅ Passed
- **User story / acceptance criterion**: AC23.1 (PROTECTED_PREFIXES), AC4.2
- **Preconditions**: Anonymous browser context

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/scenes` as a guest | Redirect to login | `/login?returnTo=%2Fscenes` | ✅ |
| 2 | `GET /api/scenes` without a token | 401 | 401 „Authentication required” | ✅ |
| 3 | Log in from that page | Return to `/scenes` | Returned to `/scenes` | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/01-guest-scenes-redirect-login.png`
- **Acceptance criteria checklist**:
  - [x] Guest redirected to login
  - [x] API answers 401 to a guest

### 4.2 Library page, empty state and Konto entry — ✅ Passed
- **User story / acceptance criterion**: R18 (AC18.1, 18.2, 18.4, 18.6), AC23.2
- **Preconditions**: org logged in, 0 own scenes, limit 20

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/scenes` | „‹ Konto”, h1 „Sceny”, intro | All present, exact copy | ✅ |
| 2 | Look at „Moje sceny” | Counter „0 z 20”, empty info box and „＋ Nowa scena” → `/scenes/new` | As expected | ✅ |
| 3 | Look at „Systemowe” | Intro line, category sub-headings in order, read-only tiles (name + seat label) | Podstawowe / Przyjęcia / Wyjazdy i plener; no links | ✅ |
| 4 | Open `/account` | „Moje sceny” → `/scenes` right after „Moje terminy” | As expected, no meta | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/02-scenes-library-empty.png`, `screenshots/03-account-moje-sceny-link.png`
- **Acceptance criteria checklist**:
  - [x] AC18.1 header
  - [x] AC18.4 empty state
  - [x] AC18.6 Systemowe section
  - [x] AC23.2 Konto row

### 4.3 `/scenes/new` creates exactly one draft without remounting — ✅ Passed
- **User story / acceptance criterion**: AC19.3, AC19.3a, AC22.2, Assumption 2
- **Preconditions**: A MutationObserver installed before load records every iframe insertion; a request listener counts `POST /api/scenes`

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Click „＋ Nowa scena” on `/scenes` | The address becomes `/scenes/<uuid>` | `/scenes/df9cfb95-…` | ✅ |
| 2 | Count POSTs | 1 | 1 | ✅ |
| 3 | Count iframe insertions; mark the element after adoption and re-read it 5 s later | 1 insertion, the same element, `src` still `/mine/new` | 1 insertion, mark kept, `src` `…/mine/new#RENDER…`, title „Kreator sceny” | ✅ |
| 4 | `GET /api/scenes` | One draft „Nowa scena”, BASIC, `is_published:false`, `is_user_scene:true` | As expected | ✅ |
| 5 | Browser back | `/scenes`, not `/scenes/new` (replace) | `/scenes` | ✅ |
| 6 | Load `/scenes/new` directly | 1 POST, 1 iframe | 1 and 1 | ✅ |
| 7 | Reload `/scenes/<id>` | The frame opens `/mine/<id>` | `http://localhost:3005/mine/0fa9083b-…` | ✅ |

- **Issues observed**: 5.4-D4 (initial scroll inside the iframe at narrow width)
- **Evidence**: `screenshots/04-scene-new-adopted-id-editor.png`
- **Acceptance criteria checklist**:
  - [x] Single draft (AC22.2)
  - [x] iframe never remounted (AC19.3a)
  - [x] `replaceAddress` to `/scenes/<id>` (AC19.3)

### 4.4 Editor host: autosave, save status, Dane sceny, text check, navigation guard — ✅ Passed
- **User story / acceptance criterion**: AC19.1, AC19.4, AC19.5, AC22.3, R10
- **Preconditions**: The draft from 4.3, desktop 1366×900

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Look at the top bar | „‹ Sceny”, name, `role=status`, „Usuń scenę” | Present | ✅ |
| 2 | Look at the plugin's own mode | Dane sceny / Układ / Tło / Awatar sceny; no „Kolejność”/„Opublikowany”; hint „Nazwa i rola są sprawdzane…” | As expected; also has „Miejsca ręcznie” and an Edycja/Podgląd toggle (phase-1 editor) | ✅ |
| 3 | Edit the name to „Ognisko Org E2E”, the role to „gospodarz” and the total to 10 | Status „Zapisywanie…” → „Zapisano”; the h1 refreshes | Status sequence as expected; h1 „Ognisko Org E2E” | ✅ |
| 4 | Set the name to „Dzwon 600 700 800 kontakt” | PUT 400 with the contact-info message; status „Nie zapisano” | 400 „Nazwa i opis nie mogą zawierać danych kontaktowych…”; inline „Ponów”; status „Nie zapisano” | ✅ |
| 5 | Click „‹ Sceny” while the save has failed | UnsavedChangesDialog with the spec copy | „Odrzucić zmiany?” / „Zapis zmian w kreatorze jeszcze trwa albo się nie udał. Wyjście może je utracić.” / „Wróć do edycji” / „Wyjdź mimo to” | ✅ |
| 6 | „Wróć do edycji”, fix the name, „Ponów” | „Zapisano” | „Zapisano” | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/05-editor-desktop-autosaved.png`, `screenshots/07-editor-save-error-guard-dialog.png`
- **Acceptance criteria checklist**:
  - [x] AC19.1 top bar and save status
  - [x] AC19.4 navigation guard
  - [x] AC22.3 own-mode groups
  - [x] R10 text check

### 4.5 Background and avatar upload — ✅ Passed
- **User story / acceptance criterion**: R8, AC23.5
- **Preconditions**: Spaces reachable (the outcome is recorded below)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Upload an 800×1000 PNG as the background | POST 200, fit reset, „Zmień tło” | POST `/api/scenes/{id}/background` 200, then PUTs 200; the stage shows the image; button „Zmień tło” | ✅ |
| 2 | Upload a 400×400 PNG as the avatar | POST 200 | POST `/api/scenes/{id}/avatar` 200; `avatar_uploaded:true` | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/06-editor-background-avatar-uploaded.png`
- **Acceptance criteria checklist**:
  - [x] Uploads through the host allowlist
  - [x] `background_fit` reset after a new background

### 4.6 „Usuń scenę” with usage counts and detach — ✅ Passed
- **User story / acceptance criterion**: AC19.6, R9 (AC9.2, 9.3, 9.4), AC2/outbox
- **Preconditions**: Scenes with no usage, with 1 term, and with 1 group + 1 term (the last one blocked)

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Delete an unused scene | Body „…nie jest nigdzie używana. Usunięcie jest nieodwracalne.” → 204 → `/scenes` with no 404 refetch | As expected; the only call was DELETE 204 | ✅ |
| 2 | Delete „Scena z pickera” (1 term) | „…jest używana w 1 terminie. Po usunięciu…” | Exact text; 204; the term's `scene_template_id` became null and it renders the group scene „Ognisko Org E2E” (its background shows on the public term page) | ✅ |
| 3 | PATCH the term with the deleted id (stale form) | 400 | 400 „Wybierz scenę systemową albo jedną ze swoich scen.”; `GET` 404 | ✅ |
| 4 | Delete the blocked „Ognisko Org E2E” (1 group + 1 term) | „…w 1 grupie i 1 terminie…”, 204 | Exact text; 204; group and term `scene_template_id` null, both render the admin default „Ognisko E2E”; one `storage.objects_delete` outbox row with the rendition keys | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/08-delete-dialog-unused.png`, `screenshots/22-delete-dialog-used-in-term.png`, `screenshots/23-term-falls-back-to-group-own-scene.png`, `screenshots/24-delete-blocked-scene-group-and-term.png`
- **Acceptance criteria checklist**:
  - [x] AC19.6 dialog bodies (unused, terms only, groups and terms)
  - [x] AC9.2 detach through the FK
  - [x] AC9.3 a blocked scene can be deleted
  - [x] AC9.4 stale id → 400

### 4.7 Group picker: sections, keyboard, draft round trip, assigning an own scene — ✅ Passed
- **User story / acceptance criterion**: R21 (AC21.1, 21.2, 21.2a, 21.5), R12
- **Preconditions**: org leads „E2E SC3 Grupa A”

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/groups/<id>/edit` | Radiogroup 1 labelled „Scena spotkań \| Moje sceny” (first option + own), the link, radiogroup 2 „Scena spotkań \| Systemowe” with „Systemowe · {kategoria}” headings | As expected | ✅ |
| 2 | Keyboard | ArrowDown moves inside group 1; Tab → link → group 2's tab stop; exactly one `aria-checked=true` | As expected | ✅ |
| 3 | Change name and description, follow „＋ Utwórz własną scenę”, rename the new scene, go back | Draft values kept; the new scene listed in „Moje sceny” | „E2E SC3 Grupa A draft” and the description kept; „Scena z pickera” listed | ✅ |
| 4 | Pick „Ognisko Org E2E” and save | PATCH 200 with the own scene | 200, `scene.name` „Ognisko Org E2E” | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/09-group-picker-sections.png`, `screenshots/10-group-picker-draft-kept-own-selected.png`
- **Acceptance criteria checklist**:
  - [x] AC21.1 order and titles
  - [x] AC21.2 plain link
  - [x] AC21.2a group draft survives
  - [x] AC21.5 two radiogroups and tab order

### 4.8 Term pickers (edit and add) with draft round trip — ✅ Passed
- **User story / acceptance criterion**: AC21.1, AC21.2a (`termEdit`, `termDraft`)
- **Preconditions**: Term 2026-12-12 in group A

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/terms/<id>/edit` | „Wygląd spotkania”, first option „Jak w grupie (…)”, Moje / Systemowe | „Jak w grupie (Ognisko Org E2E)”; sections as expected | ✅ |
| 2 | Set capacity 7, follow the link, go back | Capacity 7 kept; the new scene listed | Kept; „Nowa scena” listed | ✅ |
| 3 | Pick „Scena z pickera” and save | 200 | PATCH 200, capacity 7, scene „Scena z pickera” | ✅ |
| 4 | `/add/term`: pick group, place and capacity 9, follow the link, go back | Draft kept | Group, place and 9 kept | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/11-term-picker-draft-kept.png`, `screenshots/33-add-term-draft-kept.png`
- **Acceptance criteria checklist**:
  - [x] Term edit draft kept
  - [x] Add-term draft kept
  - [ ] First-term stepper draft (not exercised, see §8)

### 4.9 Foreign scenes and the co-organizer current-id exception — ✅ Passed
- **User story / acceptance criterion**: AC7.1, AC11.1, R12 (AC12.2, 12.3), AC21.4
- **Preconditions**: org owns „Ognisko Org E2E”, which is assigned to group A

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | other: PATCH own group with org's scene id | 400 | 400 „Wybierz scenę systemową albo jedną ze swoich scen.” | ✅ |
| 2 | other: POST a term with org's scene id | 400 | Same 400 | ✅ |
| 3 | other: `GET /api/scenes/{org's id}` | 404 „Nie znaleziono sceny.” | As expected | ✅ |
| 4 | admin: `GET /api/admin/scene-templates/{user scene id}` | 404 „Nie znaleziono szablonu sceny.” | As expected | ✅ |
| 5 | Hand leadership of group A to other; other opens the group edit | Foreign option selected at the top of „Moje sceny” with the tag „Scena innego organizatora” and the note | As expected, exact copy | ✅ |
| 6 | other saves the group unchanged | 200, scene kept | 200, `scene_template_id` unchanged | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/15-coorganizer-foreign-scene-option.png`
- **Acceptance criteria checklist**:
  - [x] AC12.3 keep a foreign current scene, no reuse
  - [x] AC21.4 foreign option and note
  - [x] AC7.1 and AC11.1 scope 404s

### 4.10 Rendering for other viewers (term page, search tiles) — ✅ Passed
- **User story / acceptance criterion**: AC7.4, R13, R14
- **Preconditions**: Group A on „Ognisko Org E2E” (background + avatar), the term on „Scena z pickera”

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Anonymous: open the term page | The own scene layout renders | 12-seat „Scena z pickera” layout; after its deletion the group scene's background renders (`scenes/df9cfb95…/background`) | ✅ |
| 2 | Anonymous: `/search?q=SC3&mode=events` | The group tile shows the own scene avatar | `<img>` from `scenes/df9cfb95…/avatar`; API `meta.scene_avatar` matches; no owner fields | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/13-term-page-anon-own-scene.png`, `screenshots/14-search-tiles-own-scene-avatar.png`, `screenshots/23-term-falls-back-to-group-own-scene.png`
- **Acceptance criteria checklist**:
  - [x] Own scene visible to other viewers
  - [x] Search tile uses `scene_columns` avatar

### 4.11 Admin user scenes: list, block, unblock, fall-through, owner read-only — ⚠️ Passed with issues
- **User story / acceptance criterion**: R15, R16, R13, AC7.3, AC8.3, AC12.4, AC18.3, AC19.7, AC21.3
- **Preconditions**: admin logged in; org has 3 user scenes

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/admin/user-scenes` | Heading, description, „All (3) / Active (3) / Blocked (0)” with `aria-pressed`; columns; nav „User scenes” after „Settings” | As expected | ✅ |
| 2 | Block „Ognisko Org E2E” | Confirm „Block this scene?” with the usage body | „„Ognisko Org E2E” by E2E Sc3 Org 102650 is used in 1 group. They will show the group or default scene instead. The owner sees it as blocked and cannot assign it.” → 200; counts 2/1 | ✅ |
| 3 | Check rendering | Group renders the admin default | Group resolved „Ognisko E2E”; search tile avatar = default template | ✅ |
| 4 | Owner PUT, DELETE avatar, assign to a term | 409, 409, 400 | 409 „Ta scena jest zablokowana przez administratora.” ×2; 400 on the term | ✅ |
| 5 | Owner saves the group that already points at the scene | 200 | 200 | ✅ |
| 6 | Owner `/scenes` and `/scenes/<id>` | Greyed tile with the tag; blocked card with no iframe; delete available | As expected, exact copy | ✅ |
| 7 | Owner group picker | Current blocked option greyed with the tag; the term picker hides it | As expected; after picking another option the blocked one silently ignores clicks | ⚠️ |
| 8 | Blocked filter, then Unblock | One row; Unblock applies at once with no dialog | As expected | ✅ |
| 9 | Block an already blocked scene, block a system id | Idempotent 200; 404 | 200; 404 | ✅ |
| 10 | Term blocked + group blocked | Term → admin default | Term resolved „Ognisko E2E” | ✅ |

- **Issues observed**: 5.4-D3
- **Evidence**: `screenshots/16-admin-user-scenes-list.png`, `screenshots/17-admin-block-confirm.png`, `screenshots/18-admin-after-block.png`, `screenshots/19-library-blocked-tile.png`, `screenshots/20-editor-blocked-card.png`, `screenshots/21-picker-own-blocked-current.png`
- **Acceptance criteria checklist**:
  - [x] AC15.1 and AC16.1 list and filters
  - [x] AC16.2 confirm copy; Unblock immediate
  - [x] AC15.3 idempotent; system id 404
  - [x] AC13.1 fall-through
  - [x] AC7.3 and AC8.3 409s
  - [x] AC19.7 blocked card
  - [x] AC21.3 greyed current option

### 4.12 Scene limit (admin setting, 409, library and picker at the limit) — ✅ Passed
- **User story / acceptance criterion**: R17, AC6.2, AC18.5, AC17.4
- **Preconditions**: org has 1 scene

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Look at the `/admin/settings` field | „Limit scen na użytkownika”, `type=text inputmode=numeric pattern=[0-9]*`, help text | As expected; help text exact | ✅ |
| 2 | Enter 101 | Inline alert „… ≤ 100.”, Save disabled | As expected | ✅ |
| 3 | Save 1 | 200 | 200 „Zapisano ustawienia.” | ✅ |
| 4 | Look at the default-scene help | Mentions that only system scenes can be the default | „Domyślną sceną może być tylko scena systemowa.” | ✅ |
| 5 | org `/scenes` at the limit | Warn box „Masz już 1 scenę — to limit…”; „＋ Nowa scena” `aria-disabled=true` + `aria-describedby`; click guarded | As expected; a click stays on `/scenes` | ✅ |
| 6 | Picker link at the limit | Plain link (no guard per spec) → plugin shows the 409 | `/scenes/new` → POST 409 → plugin `role=alert` with the server message; no draft | ✅ |
| 7 | Limit 0 | Text „Dodawanie własnych scen jest wyłączone.” (API and library) | As expected („1 z 0”) | ✅ |
| 8 | Restore 20 | 200 | 200 | ✅ |

- **Issues observed**: 5.4-D5 (pre-existing unstyled settings inputs)
- **Evidence**: `screenshots/25-admin-settings-limit-invalid.png`, `screenshots/26-admin-settings-limit-saved.png`, `screenshots/27-library-limit-reached.png`, `screenshots/28-scenes-new-at-limit-409.png`, `screenshots/29-library-limit-zero.png`
- **Acceptance criteria checklist**:
  - [x] AC17.1 and AC17.2 field and validation
  - [x] AC6.2 both 409 texts
  - [x] AC18.5 limit state
  - [x] AC17.4 default help

### 4.13 Phase-2 removal — ✅ Passed
- **User story / acceptance criterion**: R24 (AC24.8), AC22.1
- **Preconditions**: Working tree

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Grep tracked sources (`src/frontend/src`, `src/backend/app`, `src/backend/tests`, `plugins/scenes/src`) for the AC24.8 tokens and `SceneEditorModal` | No hits | No hits; the only matches are in `.next` dev build caches and `.pytest_cache` | ✅ |
| 2 | Look at the group and term edit UI | No customize UI | Only the picker | ✅ |
| 3 | Plugin `http://localhost:3005/customize` | No route | Renders nothing | ✅ |
| 4 | PUT with `is_published` | 400 (`extra=forbid`) | 400 „Extra inputs are not permitted” | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: inline (grep and HTTP output)
- **Acceptance criteria checklist**:
  - [x] AC24.8 grep clean
  - [x] AC22.1 `/customize` removed

### 4.14 Mobile spot check (390×844) — ⚠️ Passed with issues
- **User story / acceptance criterion**: Visual Design layout notes, AC22.3 phone tabs, AC19.9
- **Preconditions**: Phone viewport

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | `/scenes` | 2-up 4:5 tiles, 16 px gutter, no horizontal scroll | Tiles at 18–182 / 194–357 in a 375 px content width; no overflow | ✅ |
| 2 | Editor page | Full height, top bar, tabs Układ / Tło / Awatar / Dane | As expected; Dane tab works | ✅ |
| 3 | First load after `/scenes/new` at narrow width | Stage visible at the top | The iframe opened scrolled past the stage (later loads started at the top) | ⚠️ |

- **Issues observed**: 5.4-D4
- **Evidence**: `screenshots/30-mobile-scenes-library.png`, `screenshots/31-mobile-editor.png`, `screenshots/32-mobile-editor-dane-tab.png`, `screenshots/04-scene-new-adopted-id-editor.png`
- **Acceptance criteria checklist**:
  - [x] Phone tabs
  - [x] Full-height host page

## 5. Discrepancies

### 5.1 Critical
_None observed._

### 5.2 Major
_None observed._

### 5.3 Minor
_None observed._

### 5.4 Cosmetic

**D1 — The „＋ Nowa scena” tile has the same accessible name as the default draft**
- **Spec requirement**: AC18.2 (the first tile is „＋ Nowa scena”); Assumption 3 (the draft name is „Nowa scena”)
- **Expected**: A create link that screen-reader users can tell apart from the scene tiles
- **Actual**: The link's accessible name is „Nowa scena” (the ＋ is `aria-hidden`), so a library holding a fresh draft lists two links named „Nowa scena”. At the limit it becomes a button with the same name.
- **Evidence**: `screenshots/12-scenes-library-usage-tags.png`, `screenshots/19-library-blocked-tile.png`
- **Root cause hypothesis**: The glyph is hidden and there is no extra label
- **User impact**: Screen-reader users get an ambiguous list
- **Recommended fix**: Give the create tile an accessible name such as „Utwórz nową scenę”, or keep „＋” readable
- **Workaround**: The link target differs (`/scenes/new`)

**D2 — The editor hint about tiles without media does not match the real fallback**
- **Spec requirement**: AC18.2 (tiles use `SceneAvatar`), phase-1 fallback behaviour
- **Expected**: Consistent copy
- **Actual**: The plugin's „Awatar sceny” says „Bez tła i awatara kafelki pokazują znak Gooo.”, but own scenes without media show the admin meeting avatar (the ukulele photo) on library tiles
- **Evidence**: `screenshots/19-library-blocked-tile.png`, `screenshots/12-scenes-library-usage-tags.png`
- **Root cause hypothesis**: The copy predates the meeting-avatar setting
- **User impact**: A small mismatch between expectation and preview
- **Recommended fix**: Reword the hint (e.g. „pokazują awatar domyślny”), or leave it as is
- **Workaround**: None needed

**D3 — A blocked current option silently ignores clicks after the selection changes**
- **Spec requirement**: AC21.3 (selectable only while it is the value)
- **Expected**: The option is visibly and semantically not selectable once it is no longer the value
- **Actual**: After picking another scene, the greyed blocked option has no `aria-disabled` and clicking it does nothing silently. This matches the spec's rule but gives no feedback to assistive technology.
- **Evidence**: `screenshots/21-picker-own-blocked-current.png`
- **Root cause hypothesis**: A click guard without an ARIA state
- **User impact**: Low; only owners of a blocked scene in an open form are affected
- **Recommended fix**: Add `aria-disabled="true"` when the option is not the current value
- **Workaround**: Reload the form to return to the saved value

**D4 — The editor iframe sometimes opens scrolled past the stage at narrow widths**
- **Spec requirement**: AC22.3 phone layout
- **Expected**: The stage is visible at the top on the first render
- **Actual**: On the first `/scenes/new` → `/scenes/<id>` run at about 512 px width, the plugin's scroll container started partly scrolled down (stage cut off). A later direct load at 390 px started at the top.
- **Evidence**: `screenshots/04-scene-new-adopted-id-editor.png` vs `screenshots/31-mobile-editor.png`
- **Root cause hypothesis**: Focus or scroll restore inside the plugin after the `/mine/new` → `/mine/<id>` replace
- **User impact**: The user has to scroll up once
- **Recommended fix**: Scroll to the top after the in-plugin replace navigation
- **Workaround**: Scroll up

**D5 (pre-existing) — `/admin/settings` inputs and Save render unstyled in the dev host**
- **Spec requirement**: AC17.2 (styled like the featured-items field)
- **Expected**: Bordered inputs and a styled button
- **Actual**: Both the existing featured-items field and the new limit field render as plain text with an unstyled „Zapisz”. The new field matches the old one, so it meets the "styled like" requirement, but the page itself looks broken.
- **Evidence**: `screenshots/26-admin-settings-limit-saved.png`
- **Root cause hypothesis**: Pre-existing Chakra/Tailwind styling gap on the settings page, not introduced by this task
- **User impact**: Admin only, cosmetic
- **Recommended fix**: Track separately
- **Workaround**: The fields still work

## 6. Console & Network Errors
| Source (file:line) | Message | Frequency | Severity | Impact |
|---|---|---|---|---|
| accounts.google.com/gsi | 403 / „The given origin is not allowed for the given client ID” | Login page | Cosmetic | Local origin not registered for Google sign-in; unrelated |
| /api/organizations/mine | 404 | Every panel load | Cosmetic | Pre-existing probe for users without an Organization; unrelated |
| /api/auth/login | 401 | Once | Cosmetic | The tester's first login attempt used a wrong e-mail suffix |
| /api/scenes/{id} PUT | 400 | Once | Cosmetic | Expected; the deliberate text-check test (4.4) |
| /api/scenes POST | 409 | Once | Cosmetic | Expected; the limit test (4.12) |
| React DOM | „An iframe which has both allow-scripts and allow-same-origin … can escape its sandboxing” | Per editor mount | Cosmetic | The accepted same-origin sandbox risk from the architecture docs |

No unexpected errors. Notably, no `GET /api/scenes/{id}` 404 followed any delete.

## 7. Spec Alignment
- **Fully implemented**:
  - R4 (401 / 403 for a non-admin on the admin route);
  - R5–R9 at runtime;
  - R10;
  - R11 (admin and public scope);
  - R12 (assignability incl. current-id and blocked keep);
  - R13 (fall-through term → group → default);
  - R14 (no owner fields on public reads);
  - R15–R16;
  - R17;
  - R18;
  - R19 (incl. AC19.3a);
  - R21 (incl. AC21.2a for group edit, term edit and add term);
  - R22 (own mode, `/mine/new`, 409 alert, phone tabs);
  - R23 (route gate, Konto row, manifest `/mine`);
  - R24 (runtime and grep).
- **Partially implemented**: _None observed._ The items not exercised are listed in §8.
- **Not implemented**: _None observed._
- **Extra (unspecified) behavior**: The own-mode editor also shows the phase-1 „Miejsca ręcznie” section and the Edycja/Podgląd toggle. Both are harmless and consistent with the admin editor.

## 8. Variances from Plan
- The co-organizer case was simulated through an admin leadership handover (`POST /api/leaderships`), because only one active leadership per group is allowed. Leadership was handed back afterwards.
- These were not exercised:
  - the `mcp:*`-only 403 (AC4.2 part);
  - the concurrency races (AC6.4, AC12.5), which are covered by backend tests;
  - the first-term stepper draft (it needs an organizer without groups);
  - the `beforeunload` guard;
  - uploads over 15 MB;
  - the 409 with storage off;
  - the admin mobile drawer nav;
  - the „ + reszta {rest}” tile meta (no scene with rest > 0 was created).
- Test data was left in the dev DB:
  - the four `e2e.sc3.*.102650` accounts;
  - two groups and one term;
  - org's two „Nowa scena” drafts.
- `max_user_scenes` was restored to 20.

## 9. Evaluation Against Exit Criteria
| Criterion (from spec) | Status | Evidence |
|---|---|---|
| /scenes lists „Moje sceny” and „Systemowe”, with empty and limit states (R18) | ✅ | 4.2, 4.12 |
| /scenes/new creates one draft and adopts /scenes/<id> without reloading the frame (AC19.3a) | ✅ | 4.3 |
| Editor autosave, status and guard (AC19.1, 19.4) | ✅ | 4.4 |
| Delete shows usage counts and detaches (AC19.6, R9) | ✅ | 4.6 |
| Pickers offer Moje + Systemowe + link, and the drafts survive (R21) | ✅ | 4.7, 4.8 |
| Foreign scene rejected; co-organizer keeps the current scene (R12) | ✅ | 4.9 |
| Blocked scenes fall through and are read-only for the owner (R13, AC7.3) | ✅ | 4.11 |
| Admin block / unblock list (R15, R16) | ✅ | 4.11 |
| Admin limit with 409 messages (R17, AC6.2) | ✅ | 4.12 |
| Phase-2 artifacts removed (AC24.8) | ✅ | 4.13 |

## 10. Recommendations
- **Must fix before merge**: _None._
- **Should fix soon**: 5.4-D1 (accessible name of the create tile), 5.4-D3 (`aria-disabled` on the blocked non-current option)
- **Nice-to-have**: 5.4-D2 (editor hint copy), 5.4-D4 (scroll to the top after the plugin replace), 5.4-D5 (pre-existing settings styling, tracked separately)

## 11. Artifacts
- **Screenshots**: `verification/screenshots/` (38 files: 33 runtime captures plus 5 rendered mockups, `mockup-*.png`)
- **Visual-fidelity report**: `verification/visual-fidelity.md` (+ `visual-fidelity.html`)
- **Console log dump**: inline in §6

## 12. Conclusion
✅ GO. Every spec area tested in the browser behaves as specified, including the main runtime risk (a single draft and a stable iframe on `/scenes/new`), blocking with fall-through, deleting with detach, and the limit. The five findings are cosmetic, and one of them predates this task. Recommendation: merge, and pick up D1 and D3 as small follow-ups.
