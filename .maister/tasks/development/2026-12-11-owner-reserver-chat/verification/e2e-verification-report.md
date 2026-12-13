# E2E Verification Report

## TL;DR
- **Verdict: GO WITH CAVEATS.** I ran 12 scenarios in the browser and all 12 passed (2 with small cosmetic issues: 4.7 and 4.8). No Critical or Major issues.
- All four asks work end to end. (1) The owner opens the same ITEM thread as the person who reserved the item or proposed a swap. (2) A user can ask the organizer before signing up (TERM_ORG), and the organizer sees „Napisz” on the attendee list. (3) Block, report, ban and unban work, including the admin bell and the admin_alert mail in Mailpit. (4) Archive, paging and reopen work.
- One HTTP 500 appeared once on `GET /api/conversations/{id}/messages?after=…` while the thread was polling. I could not reproduce it (80 polls with 15 parallel sends gave 0 errors). Minor.
- The admin chat pages show unstyled Chakra buttons, and the ban confirm has an English „Cancel” button. The existing `/admin/user-scenes` page looks the same, so the styling problem is older than this feature.

## Open Questions / Risks
- **Minor:** the one-off 500 on the message poll (§5.3). The backend log was not reachable from this session, so the cause is unknown. Look at the uvicorn log around 2026-12-11 20:26:07 UTC.
- **Not exercised:** the quiet-hours path for the admin mail (a 07:00 Warsaw `send_after`). The report was made at 21:26 Warsaw, outside quiet hours, so the mail went out within about 17 s.
- **Not verifiable in the UI:** hiding „Napisz” on withdrawn and guest rows. A withdrawn row without payment is not listed at all, and no guest profile without an account existed.

## 1. Identifier
- **Task**: 2026-12-11-owner-reserver-chat (chat improvements: owner→reserver chat, pre-RSVP organizer chat, block/report/ban, archive)
- **Task path**: C:\Users\karas\Desktop\swaptime\group-thing-app\.maister\tasks\development\2026-12-11-owner-reserver-chat
- **Spec**: implementation/spec.md
- **Date**: 2026-12-11
- **Git ref**: d0219221 (main, uncommitted working tree)
- **Tester**: e2e-test-verifier (maister)

## 2. Test Environment
| Field | Value |
|---|---|
| Base URL | http://localhost:5173 (Next dev, proxies `/api` to uvicorn on :8080) |
| Browser | Playwright MCP Chromium (UA Chrome/158) |
| Viewport | 1280×900 |
| Auth context | 5 fresh accounts `e2e020621.{wlasciciel,rezerwujacy,proponujacy,pytajacy,admin}@example.com` (owner/organizer, reserver, swap proposer, asker, ADMIN). ADMIN was granted in the dev DB through `user_permissions`. |
| Test data | Live dev DB (alembic 0125). Items, reservation, proposal, group, term and RSVP were made through the API. 26 ITEM conversations were seeded and one TERM_ORG thread was aged in SQL for paging and archive. Mailpit at :8025. |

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

All four user asks work in the real app. The owner reaches the reserver's and the proposer's ITEM thread with one click, and the counterparty opens the very same thread id. TERM_ORG works before and after RSVP and from the organizer's attendee list. After an organizer change the old thread turns read-only, and „Zapytaj nowego organizatora” opens a new thread. Block, report (bell to every ADMIN plus a mail with no unsubscribe link), ban, unban and the read-only banners all match the spec copy. Archive validation, the Aktywne/Archiwum views, „Pokaż więcej” paging, the invalid-cursor 400 and both reopen paths work. The only functional doubt is one 500 on a poll that I could not reproduce.

## 4. Verification Scenarios

### 4.1 Owner → reserver chat („Napisz do odbiorcy”) — ✅ Passed
- **User story / acceptance criterion**: Part 1, req. 1–3. Success criterion "An owner with an open reservation … reaches the same thread".
- **Preconditions**: The owner has a GIFT item. The reserver took it (PERSONAL, PENDING).

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Owner opens the item page | „💬 Napisz do odbiorcy” next to „Anuluj rezerwację” | Present | ✅ |
| 2 | Owner clicks it | ITEM thread opened by `reservation_id`, header „Rozmowa z: {reserver}” | `/messages/66f80b75…`, header correct | ✅ |
| 3 | Owner sends a message. The reserver opens via `POST /item {item_id}` | Same thread id | 200, same id `66f80b75…` | ✅ |
| 4 | Reserver views the item page | No „Napisz do odbiorcy”; „Napisz do właściciela” stays | Buttons: „Potwierdzam przekazanie”, „Anuluj rezerwację”, „Napisz do właściciela” | ✅ |
| 5 | 1:1 thread shows no sender names | Sender names hidden (sr-only) | Visually hidden, only the avatar initials show | ✅ |

- **Issues observed**: §5.3 (transient 500 on the poll in this thread), §5.4 (copy differs from the mockup)
- **Evidence**: `screenshots/01-owner-item-reserved.png`, `screenshots/04-after-report-blocked-by-me.png`, `screenshots/08-reserver-blocked-banner.png`
- **Acceptance criteria checklist**:
  - [x] Button only for the owner/GIVER
  - [x] Same thread the counterparty sees
  - [x] Not shown to the „reserved” viewer

### 4.2 Owner → swap proposer chat („💬 Napisz” per proposal) — ✅ Passed
- **User story / acceptance criterion**: Part 1, req. 1 (proposal), req. 3 (SwapProposalList).
- **Preconditions**: A SWAP item of the owner, with a PROPOSED proposal from the proposer.

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Owner opens the item page | A row with „Przyjmij”, „Odrzuć”, „💬 Napisz” (aria-label „Napisz do {name}”) | Present | ✅ |
| 2 | Clicks „💬 Napisz” | `POST /item {item_id, proposal_id}`, 201, thread with the proposer | 201, `/messages/151d5827…`, „Rozmowa z: E2E020621 Proponujacy” | ✅ |
| 3 | Proposer opens via `POST /item {item_id}` | Same id | 200, same id | ✅ |

- **Issues observed**: §5.4 (label „Przyjmij” vs the mockup's „Akceptuj”)
- **Evidence**: `screenshots/05-owner-swap-proposals.png`, `screenshots/06-owner-to-proposer-thread.png`
- **Acceptance criteria checklist**:
  - [x] One button per proposal
  - [x] Proposer thread reused

### 4.3 Owner-path API guards — ✅ Passed
- **User story / acceptance criterion**: Part 1, req. 1–2; API summary row `POST /api/conversations/item`.
- **Preconditions**: As 4.1 and 4.2.

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Both `reservation_id` and `proposal_id` | 400 „Podaj tylko jedno: rezerwację albo propozycję.” | 400, that text | ✅ |
| 2 | Non-owner with `proposal_id` on a visible item | 403 | 403 | ✅ |
| 3 | Owner without a counterparty | 409 „Nie możesz zapytać o własną rzecz” | 409, that text | ✅ |
| 4 | Owner, proposal of another item | 409 „Ta rezerwacja lub propozycja nie jest już aktywna.” | 409, that text | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: API responses (not screenshots), recorded in §8
- **Acceptance criteria checklist**:
  - [x] 400 both
  - [x] 403 non-owner
  - [x] 409 inactive / own item

### 4.4 Term page „❓ Zapytaj organizatora” (TERM_ORG) — ✅ Passed
- **User story / acceptance criterion**: Part 2, req. 4–8; `screen:term-ask-organizer`.
- **Preconditions**: A PUBLIC group with a future term. The asker is logged in and not signed up. The reserver is signed up.

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Asker opens the term page | „Organizator: {name}” card, hint „Masz pytanie przed zapisem? Napisz prywatnie do organizatora.”, „❓ Zapytaj organizatora”, „＋ Zapisz się” | All present | ✅ |
| 2 | Clicks „Zapytaj organizatora” | `POST /term-org {term_id}` → 201 TERM_ORG thread | 201, header „Wymianka … · pytanie o termin” / „Rozmowa z: … (organizator)” | ✅ |
| 3 | Sends a message, opens the inbox | Row with the „PYTANIE” chip and the group name | „❓ PYTANIE Wymianka E2E 020621” | ✅ |
| 4 | Signed-up user opens the term page | „💬 Czat terminu” next to „❓ Zapytaj organizatora” | Present | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/09-term-ask-organizer-pre-rsvp.png`, `screenshots/10-term-org-thread-asker.png`, `screenshots/11-inbox-asker-pytanie.png`, `screenshots/35-term-signed-up-ask-organizer.png`
- **Acceptance criteria checklist**:
  - [x] Shown before and after signup
  - [x] Inbox chip „PYTANIE”, title = group name
  - [x] Header „(organizator)” suffix

### 4.5 Organizer „Napisz” on the attendee list — ✅ Passed
- **User story / acceptance criterion**: Part 2, req. 5 (`party_id` form), req. 8; M2.
- **Preconditions**: The organizer is logged in. The reserver is an active attendee with an account. The proposer RSVPed and then withdrew.

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Open `/terms/{id}/attendees` | „Napisz” on the active attendee's row; no button on the organizer's row | Only „Napisz do E2E020621 Rezerwujacy” (plus „💬 Napisz do uczestników”) | ✅ |
| 2 | Click „Napisz” while the attendee is blocked | Inline `role="alert"` „Ta osoba jest zablokowana — odblokuj ją, aby napisać.” | 409, inline alert with that text | ✅ |
| 3 | Unblock, then click „Napisz” again | 201 TERM_ORG `(asker = attendee, owner = me)` | 201, thread „Rozmowa z: E2E020621 Rezerwujacy” | ✅ |
| 4 | Organizer's inbox | Both TERM_ORG threads with „PYTANIE”, plus the ITEM thread | Present | ✅ |

- **Issues observed**: _None observed._ A withdrawn row without payment is not listed, and no guest profile existed, so the hiding rules for those rows could not be shown in the UI.
- **Evidence**: `screenshots/12-attendees-napisz.png`, `screenshots/13-attendees-napisz-blocked-error.png`, `screenshots/17-organizer-term-org-thread.png`, `screenshots/18-inbox-organizer.png`
- **Acceptance criteria checklist**:
  - [x] Shown only for an active attendee with an account
  - [x] Server errors shown inline
  - [ ] Withdrawn and guest rows hidden (not verifiable with the available data)

### 4.6 Thread menu, report sheet, admin bell and mail — ✅ Passed
- **User story / acceptance criterion**: Part 3, req. 9–13; `screen:thread-menu`, `screen:report-sheet`.
- **Preconditions**: The owner is in the ITEM thread with the reserver. The reserver has sent 3 messages.

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Click „⋯” (`aria-label` „Więcej opcji”) | Menu „🚫 Zablokuj {name}” / „⚑ Zgłoś do administratora” | Exact | ✅ |
| 2 | Open „Zgłoś” | Sheet „Zgłoś {name}”, the explanation, 3 radios, the textarea placeholder, checkbox „Zablokuj też tę osobę” checked, focus inside the dialog | All true | ✅ |
| 3 | Choose SPAM, add a comment, submit | 201, the sheet closes, „Zablokowałeś(aś) tę osobę.” + „Odblokuj” (`also_block`) | 201, banner shown | ✅ |
| 4 | Report the same person again within 24 h (API) | 409 „Ta osoba została już przez Ciebie zgłoszona — administrator się tym zajmie.” | 409, that text | ✅ |
| 5 | Check bells and the outbox | `CHAT_REPORTED` bell per ADMIN; `admin_alert` rows TRANSACTIONAL, category NULL, key `chat_report:<reported>:<admin>:2026-12-11` | 13 bells, 13 rows, as specified | ✅ |
| 6 | Mailpit after the send job | „Nowe zgłoszenie na czacie”, CTA „Zobacz zgłoszenia” → `/admin/chat-reports`, no „Wypisz się”, no `List-Unsubscribe` header | 13 mails at 20:26:38Z; headers have no List-Unsubscribe or List-Id; footer „Powiadomienie dla administratorów Gooo, wysyłane niezależnie od ustawień powiadomień.” | ✅ |
| 7 | Admin opens the bell | „Nowe zgłoszenie na czacie: {name} — Spam lub oszustwo.”, links to `/admin/chat-reports` | Exact; the click navigates there | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/02-thread-menu.png`, `screenshots/03-report-sheet.png`, `screenshots/04-after-report-blocked-by-me.png`, `screenshots/07-admin-alert-mail.png`, `screenshots/20-admin-bell-chat-reported.png`
- **Acceptance criteria checklist**:
  - [x] Report reasons NATARCZYWY/BOT/SPAM, comment, `also_block`
  - [x] Bell for every ADMIN
  - [x] One mail per admin per reported person per day, no unsubscribe
  - [ ] Quiet-hours delay to 07:00 (not exercised, see §8)

### 4.7 Block confirm, blocked side, unblock — ⚠️ Passed with issues
- **User story / acceptance criterion**: Part 3, req. 9–11, 22; `component:block-confirm`, `screen:thread-read-only`, `screen:account-messages`.
- **Preconditions**: As above, plus the TERM_ORG thread organizer↔asker.

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Blocked person (reserver) opens the thread | „Nie możesz już pisać w tej rozmowie.”, no „⋯” menu, no composer | Exact | ✅ |
| 2 | Blocked person sends or opens a new 1:1 thread (API) | 409 „Nie możesz już pisać…” / „Nie możesz rozpocząć rozmowy z tą osobą.” | Exact | ✅ |
| 3 | Blocker sends (API) | 409 „Ta osoba jest zablokowana — odblokuj ją, aby napisać.” | Exact | ✅ |
| 4 | `/account` | „WIADOMOŚCI” section: 💬 Wiadomości, 🗄️ Archiwum, 🚫 Zablokowane osoby with count 1 | Rows exact; the following „Moje …” card has no heading (C-4) | ⚠️ |
| 5 | `/messages/blocked` → „Odblokuj” | Intro copy, „od 11 grudnia”, unblock 204, then „Nikogo nie blokujesz.” | Exact | ✅ |
| 6 | Menu „Zablokuj” in the TERM_ORG thread | Dialog „Zablokować {name}?” with the spec body, „Anuluj” / „Zablokuj” | Exact | ✅ |
| 7 | Confirm; open the menu again; press Esc | Banner shows; the menu has only „Zgłoś”; focus returns to „Więcej opcji” | Exact | ✅ |
| 8 | Banner „Odblokuj” | DELETE 204, composer back | Exact | ✅ |

- **Issues observed**: §5.4 C-4
- **Evidence**: `screenshots/08-reserver-blocked-banner.png`, `screenshots/14-account-messages-section.png`, `screenshots/15-blocked-people.png`, `screenshots/16-blocked-people-empty.png`, `screenshots/19-block-confirm.png`
- **Acceptance criteria checklist**:
  - [x] One-directional block, both sides read-only
  - [x] Reversible from the thread and from `/messages/blocked`
  - [x] Menu accessibility (aria-haspopup, Esc, focus return)

### 4.8 Admin reports queue — ⚠️ Passed with issues
- **User story / acceptance criterion**: Part 3, req. 13–14; `screen:admin-reports`.
- **Preconditions**: ADMIN logged in. One NEW report against the reserver (SPAM) and one against the asker (BOT, no comment).

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Nav | „Zgłoszenia” with a danger counter, then „Zablokowane konta” | Red badge „1” (sr „nowe zgłoszenie”) | ✅ |
| 2 | Queue row | Name, „1 zgłoszenie”, reason, reporter, comment, date, snapshot of the reported person's messages only | Exact; snapshot holds the reserver's 3 messages, not the owner's | ✅ |
| 3 | „Odrzuć” on the asker's report | 204, row moves to „Rozpatrzone” as „Odrzucone”; „(bez komentarza)” shown | Exact | ✅ |
| 4 | „Zablokuj na czacie” → confirm | 204; „Nowe (0)”, nav counter cleared; resolved as „Zablokowano” | Exact | ✅ |
| 5 | Act on a resolved report (API) | 409 „To zgłoszenie zostało już rozpatrzone.” | Exact | ✅ |
| 6 | Non-admin `GET /api/admin/chat-bans` | 403 | 403 | ✅ |
| 7 | Visual fidelity | Pill tabs, red „Zablokuj na czacie” button | Tabs and actions render as plain text; the confirm has „Cancel” in English | ⚠️ |

- **Issues observed**: §5.4 (unstyled admin buttons; English „Cancel”)
- **Evidence**: `screenshots/21-admin-chat-reports.png`, `screenshots/22-admin-ban-confirm.png`, `screenshots/23-admin-reports-resolved.png`
- **Acceptance criteria checklist**:
  - [x] Counter from the count endpoint
  - [x] Ban resolves NEW reports, dismiss resolves one
  - [x] Resolved → 409

### 4.9 Admin bans list and banned account — ✅ Passed
- **User story / acceptance criterion**: Part 3, req. 15–16; `screen:admin-banned`.
- **Preconditions**: The reserver is banned (from 4.8).

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | `/admin/chat-bans` | Title „Zablokowane konta (czat)”, row Konto / Od / „Spam lub oszustwo — 1 zgłoszenie”, footer note | Exact | ✅ |
| 2 | Banned user opens a TERM_ORG thread | Messages readable; danger banner „Twoje konto ma zablokowaną możliwość pisania na czacie.”; no menu or composer | Exact | ✅ |
| 3 | Banned user: send, report, open a TERM chat (API) | 409 with the ban text | Exact, all three | ✅ |
| 4 | Banned user opens an existing TERM_ORG | 200, existing thread read-only | 200 | ✅ |
| 5 | Admin „Odblokuj” | 204, „Brak zablokowanych kont” | Exact (no confirm dialog) | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/24-admin-chat-bans.png`, `screenshots/25-banned-user-thread.png`, `screenshots/26-admin-chat-bans-after-unban.png`
- **Acceptance criteria checklist**:
  - [x] A ban stops writing, creating and reporting; reading stays
  - [x] Unban from the list

### 4.10 Admin setting `message_archive_days` — ✅ Passed
- **User story / acceptance criterion**: Part 4, req. 17, 23; `screen:admin-settings-archive`.
- **Preconditions**: ADMIN on `/admin/settings`, value 90.

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Inspect the field | Fieldset „Wiadomości”, the label and hint as in spec, `type=text inputMode=numeric pattern=[0-9]*`, `aria-describedby` | Exact | ✅ |
| 2 | Enter 5, then 400 | `aria-invalid=true`, inline „Podaj liczbę od 7 do 365.”, save disabled | Exact | ✅ |
| 3 | Enter 7, save | PUT 200, `message_archive_days: 7` | Exact | ✅ |
| 4 | API PUT 5 with a fresh `updated_at` | 400 „Liczba dni do archiwizacji musi być od 7 do 365.” | Exact | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/27-admin-settings-archive-invalid.png`, `screenshots/28-admin-settings-archive-saved.png`
- **Acceptance criteria checklist**:
  - [x] Client validation
  - [x] Server validation

### 4.11 Inbox paging, archive view, reopen — ✅ Passed
- **User story / acceptance criterion**: Part 4, req. 18–21.
- **Preconditions**: Setting 7. The asker has 23 active ITEM threads and 4 archived ones (3 ITEM plus the aged TERM_ORG thread).

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | `/messages` | 20 rows and „Pokaż więcej” | 20 rows, the button present | ✅ |
| 2 | „Pokaż więcej” | `?view=active&cursor=…`, 3 more rows, no button after that | Exact | ✅ |
| 3 | API: invalid cursor | 400 „Nieprawidłowy kursor listy rozmów.” | Exact | ✅ |
| 4 | Unread count | Archived threads excluded | 23 (active only) | ✅ |
| 5 | „Archiwum” tab | `/messages/archive`, intro „Rozmowy bez nowych wiadomości od 7 dni. Są tylko do odczytu — przycisk „Napisz” przywraca rozmowę.”, 4 rows | Exact | ✅ |
| 6 | Open the archived TERM_ORG thread | Header „… (organizator) · w archiwum”, banner „Rozmowa jest w archiwum (brak wiadomości od 7 dni).” + „Wznów rozmowę”; send → 409 „Rozmowa jest w archiwum — wznów ją, aby napisać.” | Exact | ✅ |
| 7 | „Wznów rozmowę” | `/reopen` 200, composer back, thread at the top of „Aktywne” with no new message | Exact | ✅ |
| 8 | Reopen through the open call (ITEM `POST /item`) | 200, same id, no longer archived; then `/reopen` no-op 200 | Exact (archive 3 → 2) | ✅ |

- **Issues observed**: _None observed._ The user's brief said „Wczytaj więcej”; the spec and the UI both use „Pokaż więcej”.
- **Evidence**: `screenshots/29-inbox-active-page1.png`, `screenshots/30-inbox-archive.png`, `screenshots/31-archived-thread.png`, `screenshots/32-reopened-thread.png`
- **Acceptance criteria checklist**:
  - [x] 20 per page with a keyset cursor
  - [x] Archived threads out of the active view and the badge, in the archive view
  - [x] Reopen through „Wznów” and through the open call

### 4.12 Organizer change → ORGANIZER_CHANGED — ✅ Passed
- **User story / acceptance criterion**: Part 2, req. 6; read-only table row `ORGANIZER_CHANGED`.
- **Preconditions**: The owner's leadership was ended and the admin assigned as organizer, both through the API.

| # | Action | Expected | Actual | Status |
|---|---|---|---|---|
| 1 | Asker opens the old TERM_ORG thread | Header „Organizator się zmienił”, banner „Organizator się zmienił — rozmowa jest tylko do odczytu.” + „Zapytaj nowego organizatora” | Exact | ✅ |
| 2 | Click „Zapytaj nowego organizatora” | 201, new thread with the new organizer | 201, „Rozmowa z: E2E020621 Admin (organizator)” | ✅ |

- **Issues observed**: _None observed._
- **Evidence**: `screenshots/33-organizer-changed.png`, `screenshots/34-new-organizer-thread.png`
- **Acceptance criteria checklist**:
  - [x] Old thread read-only
  - [x] New thread with the new organizer

## 5. Discrepancies

### 5.1 Critical
_None observed._

### 5.2 Major
_None observed._

### 5.3 Minor
**M-1 — A one-off HTTP 500 on the thread message poll**
- **Spec requirement**: Part 4 / existing messaging. The thread view polls `GET /api/conversations/{id}/messages?after=` and should always answer 200.
- **Expected**: 200 `{items, has_more}`
- **Actual**: One `500 Internal Server Error` on `GET /api/conversations/66f80b75…/messages?after=e3aed030…` at about 20:26:07 UTC (browser console). This was about 10 s after the reserver sent 3 messages through the API, and before the report. The same request now answers 200. A stress run of 2×40 polls with 15 parallel sends gave 0 errors.
- **Evidence**: browser console log (`.playwright-mcp/console-2026-12-11T20-24-40-217Z.log`, entry at 87 073 ms); `screenshots/04-after-report-blocked-by-me.png` shows the thread working afterwards
- **Root cause hypothesis**: Unknown. Likely candidates are the reworked `resolve_access` in `app/messaging/application/access.py` (new ban, block and archive inputs, read on every poll) or `list_messages_page` in `app/messaging/infrastructure/repository.py`. The backend log was not reachable from this session.
- **User impact**: One poll fails silently, and the next 20 s poll recovers. Nothing visible to the user.
- **Recommended fix**: Look up the uvicorn traceback near 2026-12-11 20:26:07 UTC. If there is none, run the polling stress against the thread right after messages from the other party.
- **Workaround**: None needed (the poll retries).

### 5.4 Cosmetic
**C-1 — Admin chat pages render unstyled buttons**
- **Spec requirement**: `screen:admin-reports` / `screen:admin-banned`: pill tabs „Nowe (N)” / „Rozpatrzone” and a red „Zablokuj na czacie” button.
- **Expected**: Styled pill tabs and buttons as in the mockup
- **Actual**: Tabs, „Zablokuj na czacie”, „Odrzuć” and „Odblokuj” show as plain text. The reason chip is a pink text highlight. The existing `/admin/user-scenes` looks the same in this environment, so this is older Chakra styling, not new to this feature.
- **Evidence**: `screenshots/21-admin-chat-reports.png`, `screenshots/24-admin-chat-bans.png`, `screenshots/mockup-admin-kolejka-zg-osze.png`
- **Root cause hypothesis**: Chakra 3 recipes for Button and Badge are not applied in the admin shell (shared with `features/admin/UserScenesPage.tsx`). The new pages copy that pattern: `features/admin/ChatReportsPage.tsx`, `ChatBansPage.tsx`.
- **User impact**: Actions are harder to spot. They still work, are keyboard reachable and have the right accessible names.
- **Recommended fix**: Style the admin buttons as one cross-page fix, not in this feature.
- **Workaround**: None needed.

**C-2 — The ban confirm dialog mixes languages („Cancel”)**
- **Spec requirement**: The copy is Polish. The accessibility standard prefers `ConfirmDeleteDialog` over the Chakra `ConfirmDialog` with English „Cancel”.
- **Expected**: „Anuluj” / „Zablokuj”
- **Actual**: An alertdialog „Zablokować na czacie?” with the buttons „Cancel” / „Zablokuj”
- **Evidence**: `screenshots/22-admin-ban-confirm.png`
- **Root cause hypothesis**: `features/admin/ChatReportsPage.tsx` uses the shared Chakra `ConfirmDialog`, whose cancel label defaults to English. Other admin pages are English („Products”, „Block”), so the mix is admin-wide.
- **User impact**: Only admins see it, and it is cosmetic.
- **Recommended fix**: Pass a Polish cancel label, or use `ConfirmDeleteDialog`.
- **Workaround**: None needed.

**C-3 — Item owner view copy differs from the mockup**
- **Spec requirement**: `screen:item-owner-chat`: „💬 Napisz do odbiorcy” next to „Odebrał(a)” / „Anuluj”; per proposal „Akceptuj” / „Odrzuć” / „💬 Napisz”.
- **Expected**: The mockup labels
- **Actual**: „Napisz do odbiorcy” + „Anuluj rezerwację” (no „Odebrał(a)”, because the receiver confirms the handover in this app). Proposal actions are „Przyjmij” / „Odrzuć” / „💬 Napisz”. Only the new buttons belong to this feature; the other labels already existed.
- **Evidence**: `screenshots/01-owner-item-reserved.png`, `screenshots/05-owner-swap-proposals.png`, `screenshots/mockup-strona-rzeczy-widok-w-a-ciciela-rezerwacja-i-propozycje.png`
- **Root cause hypothesis**: The mockup used made-up labels for the existing controls (`features/product/PartyReservationActions.tsx`, `SwapProposalList.tsx`).
- **User impact**: None.
- **Recommended fix**: None. Align the mockup if needed.
- **Workaround**: None needed.

**C-4 — The headerless „Moje …” card reads as part of „WIADOMOŚCI” on /account**
- **Spec requirement**: `screen:account-messages`: a „Wiadomości” section *above* „Moje”. The mockup shows a „MOJE” section heading.
- **Expected**: „WIADOMOŚCI” card, then a „MOJE” heading over the Mój plan / Moje lokalizacje / … card
- **Actual**: The „Mój plan … Moje sceny” card has no heading, so it sits visually under „WIADOMOŚCI”.
- **Evidence**: `screenshots/14-account-messages-section.png`, `screenshots/mockup-konto-nowa-sekcja-wiadomo-ci-i-zablokowane-osoby.png`
- **Root cause hypothesis**: `features/account/AccountView.tsx` placed the new titled `ListCard` before an existing untitled card that used to follow „PROFIL”.
- **User impact**: Slightly confusing grouping. Every link works.
- **Recommended fix**: Give the following card a „MOJE” title, or move the „Wiadomości” card below it.
- **Workaround**: None needed.

## 6. Console & Network Errors
| Source (file:line) | Message | Frequency | Severity | Impact |
|---|---|---|---|---|
| `GET /api/conversations/{id}/messages?after=…` | 500 Internal Server Error | 1 | Minor | One silent poll failure (M-1) |
| `POST /api/conversations/term-org` | 409 Conflict | 1 | — (expected) | Block refusal, shown inline (scenario 4.5) |
| `GET /api/organizations/mine` | 404 Not Found | many | — (expected, existing) | Accounts without an Organization |
| `accounts.google.com/gsi/button` / GSI_LOGGER | 403, "origin is not allowed for the given client ID" | on each `/login` | — (environment) | Google sign-in not set up for the localhost origin |

## 7. Spec Alignment
- **Fully implemented**:
  - Owner → reserver and proposer ITEM chat with 400/403/409 guards
  - TERM_ORG from the term page (before and after RSVP) and from the attendee list
  - `ORGANIZER_CHANGED` with „Zapytaj nowego organizatora”
  - Block / unblock (thread, list, `/account` section)
  - Report sheet with the 24 h limit and `also_block`
  - CHAT_REPORTED bells and non-unsubscribable `admin_alert` mail (TRANSACTIONAL, category NULL, per-admin key)
  - Admin queue (count endpoint, dismiss, ban resolving NEW, resolved 409); admin bans list and unban
  - Banned account read-only for every kind and refused on create and report
  - `message_archive_days` 7–365 with client and server validation
  - Computed archive with the active and archived views, unread exclusion, cursor paging and invalid-cursor 400
  - Reopen through `/reopen` and through the open call; reopened thread sorts first
  - All read-only banners and header lines as in the spec copy table
- **Partially implemented**:
  - Admin page visuals (C-1, C-2)
  - /account section grouping (C-4)
- **Not implemented**:
  - _None observed._
- **Extra (unspecified) behavior**:
  - The ban action has a confirm dialog („Zablokować na czacie?”); the spec does not mention one.
  - The admin mail has an extra footer line „Powiadomienie dla administratorów Gooo, wysyłane niezależnie od ustawień powiadomień.”

## 8. Variances from Plan
- **Test data setup:**
  - Accounts, items, reservation (`/api/items/{id}/take`), proposal (`/propose`), group, term and RSVP were created through the API, not the UI.
  - ADMIN was granted with an SQL insert into `user_permissions`.
  - For paging and archive, 26 ITEM conversations (with one seeded message each) were inserted for the asker, and one TERM_ORG thread was aged by 10 days, directly in the dev DB.
- **Archive setting:** set to 7 through the UI for the test, then restored to 90 through the API.
- **Organizer change:** done with the admin leadership API. The owner was restored as organizer afterwards.
- **Quiet hours:** not exercised. The report was made at 21:26 Warsaw, so `send_after` was immediate and Mailpit received the mail at 20:26:38Z.
- **Existing admins affected:** the dev DB has 12 other ADMIN accounts. They also received the bell and the mail, as specified.
- **Leftover data:** a 2×40-poll stress run added 15 „stress N” messages to the admin↔asker TERM_ORG thread. The test accounts, reports (resolved) and threads remain in the dev DB.
- **Not verifiable in the UI:**
  - Hiding „Napisz” on withdrawn and guest rows (no such listed rows).
  - The soft-deleted group path (L4).

## 9. Evaluation Against Exit Criteria
| Criterion (from spec) | Status | Evidence |
|---|---|---|
| An owner with an open reservation or a PROPOSED proposal reaches the same thread the counterparty sees, in one click from the item page | ✅ | 4.1, 4.2: same thread ids |
| A logged-in non-organizer can message the organizer of a visible term before signing up; the organizer can message any attendee from the list; a change of organizer turns the old thread read-only and lets the asker open a new one | ✅ | 4.4, 4.5, 4.12 |
| In 1:1 chats a block stops writing and opening, and is reversible from the thread and `/messages/blocked`; every report reaches every admin as a bell and at most one mail per reported person per admin per day; a ban stops all writing and creating and can be lifted | ✅ | 4.6, 4.7, 4.8, 4.9 |
| Conversations quiet for N days leave the active inbox and the badge as soon as N changes; readable in the archive; writable again after an open or „Wznów rozmowę” | ✅ | 4.10, 4.11 |
| The inbox loads 20 conversations per page | ✅ | 4.11 (statement count not measured in the browser) |
| An admin-alert mail renders and sends with no unsubscribe link or header | ✅ | 4.6, `screenshots/07-admin-alert-mail.png` |
| All listed tests pass; no new lint or type issues | ✅ | Not part of this run; covered by `test-suite-results.md` |

## 10. Recommendations
- **Must fix before merge**: _None._
- **Should fix soon**: §5.3 M-1 (find the source of the one-off 500 in the backend log)
- **Nice-to-have**: §5.4 C-1 (admin button styling, a cross-page fix), §5.4 C-2 (Polish „Anuluj” in the ban confirm), §5.4 C-3 (align the mockup labels), §5.4 C-4 („MOJE” heading on /account)

## 11. Artifacts
- **Screenshots**: `verification/screenshots/` (47 files: 35 app screenshots `01-…` to `35-…`, plus 12 rendered mockups `mockup-*.png`)
- **Visual-fidelity report**: `verification/visual-fidelity.md`
- **Console log dump**: inline in §6

## 12. Conclusion
**GO WITH CAVEATS.** Every user ask and spec exit criterion I could exercise in the browser behaves as specified, with exact Polish copy, correct API status codes and the admin-alert mail delivered without unsubscribe. The caveats are one unreproduced 500 on a polling request (Minor) and cosmetic admin-page styling that is older than this feature. Recommendation: fix-then-merge is not required. Merge, and check the uvicorn log for the 20:26:07 UTC traceback as a follow-up.

## Orchestrator note on M-1 (backend log checked)
The uvicorn log of this E2E run (1252 lines) contains **no** 500 response and no traceback; every `GET …/66f80b75…/messages?after=e3aed030…` reached the backend and returned 200. The single 500 was produced by the Next dev server's `/api` rewrite proxy (dev-only), not by `access.py`/`repository.py`. M-1 is reclassified as a dev-environment artifact; no code change needed.
