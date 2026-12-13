# Gap Analysis: Owner–reserver chat, pre-RSVP organizer chat, blocking/reporting, message archive

## TL;DR
The four parts do not depend on each other. Only (1) changes existing behaviour: it removes the `OwnItemConversationException` gate for owners who have a real counterparty. (2) to (4) add new capabilities: a 1:1 `TERM_ORG` kind, three new entities (`party_blocks`, `chat_reports`, `chat_bans`), and an archive rule driven by an `app_settings` value.

None of the new data has a usable lifecycle yet. Unblock, unban and "reopen an archived chat" each need their own UI path, or the feature leaves users stuck.

Seven product questions remain open (C1–C3 critical, I1–I6 important; see "Issues Requiring Decisions" below). The biggest ones are archiving group chats, reopening archived 1:1 chats, and what an admin may see when reviewing a report.

## Key Decisions
- **(1) reuses the ITEM thread.** The key is `(item, asker = reserver/proposer, owner = me)`, so the owner's thread and the reserver's "Napisz do właściciela" thread are the same row. The owner path requires an active reservation or a PROPOSED swap proposal from that party on the item. It is exempt from the new-thread limiter. The counterparty is resolved on the server from `reservation_id`/`proposal_id`; the DTOs do not expose the reserver's party id today.
- **(2) is a new kind `TERM_ORG` (8 characters, fits VARCHAR(10)).** The unique key is `(term_id, asker, owner = the current organizer at open time)`. The shared `TERM` chat and its RSVP gate stay unchanged. Because the owner is part of the key, a change of organizer naturally leads to a new thread (see C3 for what happens to the old one).
- **(3) is enforced as a new `ReadOnlyReason`** at both send checkpoints (`send_message` before moderation and under the lock) and in every 1:1 open path. GROUP/TERM/EVENT chats are not affected by a personal block. A global ban is enforced in every send and open path, for all kinds.
- **(4) archive state should be computed, not written by a job.** A chat is archived when `greatest(last_message_at, reopened_at, created_at) < now − N days`. This needs no scheduler job and no backfill, a change of N applies at once, and the inbox, unread count and send path all share one predicate. The trade-off is a `reopened_at` column (only if C2 = reopen) and possibly an index on `last_message_at`.
- **The project allows breaking changes.** It is demo code with no real data (memory), so there is no grandfathering of existing threads and no compatibility shims. Migration revisions start at 0124, and new authorization matrix rows start at 93.

## Open Questions / Risks
- **Many places switch on every conversation kind.** A new kind and two or three new read-only reasons touch every one of them: backend `resolve_access`, `_audience_filter`, `read_only_reason`, inbox labels; frontend `KIND_CHIP`, `LeadingVisual`, `CHAT_LABEL`, `HEADER_LINE`, `READ_ONLY_BANNER`, `GET_OR_CREATE`. Regression risk is medium.
- **Private chats between strangers grow.** (1) and (2) open 1:1 chats between people who don't know each other, but messages get no `ensure_no_contact_info` check, and the send limiter is in-memory and per process. This is noted, not proposed for scope.
- **Admins can't be notified today.** There is no channel for it, so reports reach them only through the admin list (see I5).
- **Reviewing a report means an admin reads private messages.** That is a privacy and GDPR concern (see C1).
- **The organizer is not always reachable.** A group with no active organizer (the leadership ended) has no one to receive a `TERM_ORG` thread. The "Zapytaj organizatora" button must be hidden in that case.

## Summary
- **Risk Level**: Medium-High
- **Estimated Effort**: High. Four parts: (1) Low, (2) Medium, (3) High, (4) Medium.
- **Detected Characteristics**: modifies_existing_code, creates_new_entities, involves_data_operations, ui_heavy

## Task Characteristics
- Has reproducible defect: no. "The owner cannot reply" is a missing capability, not a crash, although the copy "ustalcie szczegóły na czacie" in `term_item_listings._take_messages` promises a chat the owner cannot open.
- Modifies existing code: yes
- Creates new entities: yes
- Involves data operations: yes
- UI heavy: yes

## Gaps Identified

### Missing Features
- **The owner cannot start a chat with a reserver or a swap proposer.** `open_item_conversation` always makes the caller the asker and refuses the owner (`app/messaging/application/conversations.py:71-72`). On the frontend, `ItemChatButton` is hidden for `view.kind === "own"`. `PartyReservationActions` (GIVER) and `SwapProposalList` have no "Napisz" button.
- **There is no private chat with an organizer before signing up.** `term_access` (`app/messaging/application/access.py:59-73`) requires the organizer or an active attendance, and the `TERM` chat is shared (`uq_conversations_term_id`). No 1:1 kind is linked to a term.
- **Blocking, reporting and banning do not exist anywhere in the repository.** The only `blocked_at` is on `scene_templates`. Neither `ReadOnlyReason` (`schemas.py:15`, only `GROUP_DELETED`/`GROUP_PUBLIC`) nor `MessageResponse` carries a sender id, and the thread header has no action menu.
- **There is no message archive.** `AppSettings` has only `default_scene_template_id` and `meeting_avatar_key`. The inbox (`select_inbox_rows`) has no age filter, and there is no `/messages/archive` view.
- **/account has no "Wiadomości" section.** `AccountView.tsx` has the account, items and settings sections; messages are reachable only from the bottom-nav "Czat".

### Incomplete Features
- **ITEM chat works from the reserver's side only.** The owner can answer only after the reserver writes first: the thread then shows up in the owner's inbox through `owner_party_id`.

### Behavioral Changes Needed
- `OwnItemConversationException` stays for a stranger-less open (the owner with no counterparty). A new owner path takes a counterparty.
- `send_message` and the open paths gain new refusals: BLOCKED, BANNED and ARCHIVED.
- The inbox and `sum_unread` exclude archived chats.

## User Journey Impact Assessment

| Dimension | Current | After | Assessment |
|-----------|---------|-------|------------|
| Reachability, owner→reserver | none; wait for the reserver to write | "Napisz do odbiorcy" at the reservation and at each proposal on the item page (optionally "Moje rzeczy") | ✅ |
| Reachability, question before RSVP | none; must sign up first | "Zapytaj organizatora" in the non-attendee branch of `TermSignUp`/`TermChats` | ✅ |
| Discoverability, block/report | n/a | "⋯" menu in the thread header, 6/10 (a standard pattern, but hidden behind a menu) | ⚠️ acceptable |
| Discoverability, archive | n/a | /account → Wiadomości → Archiwum, plus a link at the bottom of the inbox, 6/10 | ⚠️ add the inbox link |
| Discoverability, unblock | n/a | needs a "Zablokowane osoby" list; otherwise only via an archived or old thread, 2/10 | ❌ unless the list is added |
| Flow integration | — | Reservation notifications could link straight to the thread (`Notification.reservation_id` exists) | ✅ optional |
| Multi-persona (user / organizer / admin) | — | admin: reports queue plus ban list in the admin nav; organizer: gets `TERM_ORG` threads in the inbox | ⚠️ the admin has no alert (I5) |

## Data Lifecycle Analysis
These searches were run: `blocked_at|banned|disabled_at` across `app` found only scenes; the `NotificationKind` enum has no message or admin kinds; `AppSettings` columns were listed.

### Entity: TERM_ORG conversation (new)
| Op | Backend | UI | Access | Status |
|----|---------|----|--------|--------|
| CREATE | `POST /api/conversations/term-org` (new) | button | non-attendee branch of the term page | ❌ to build |
| READ | inbox plus `/{id}` (`_audience_filter` asker or owner) | ThreadPage plus all kind switches | inbox | ❌ to build |
| UPDATE/DELETE | n/a (messages only) | — | — | n/a |

### Entity: party_blocks (new)
| Op | Backend | UI | Access | Status |
|----|---------|----|--------|--------|
| CREATE | `PUT …/block` | "Zablokuj" in the thread "⋯" menu plus confirm dialog | thread header | ❌ to build |
| READ | the thread shows BLOCKED; list `GET /api/blocks` | banner plus a "Zablokowane osoby" list | /account → Wiadomości | ❌ the list is easy to forget |
| DELETE | `DELETE …/block` | "Odblokuj" on the banner and in the list | thread plus list | ❌ orphan risk without the list |

### Entity: chat_reports (new)
| Op | Backend | UI | Access | Status |
|----|---------|----|--------|--------|
| CREATE | `POST /api/conversations/{id}/report` (reason natarczywy/bot/spam, optional comment via `check_text`) | ModalSheet | thread "⋯" | ❌ to build |
| READ | ADMIN list, new matrix row | `/admin/reports` (template `UserScenesPage`) | admin nav | ❌ to build |
| UPDATE | resolve: dismiss or ban | buttons on the report row | admin | ❌ to build |

### Entity: chat_bans (global, new)
| Op | Backend | UI | Access | Status |
|----|---------|----|--------|--------|
| CREATE | `PUT /api/admin/chat-bans/{party}` | "Zablokuj w czacie" on a report | admin | ❌ to build |
| READ | enforced in send and open; admin list | "Zablokowane konta" filter or tab | admin | ❌ orphan risk without the list |
| DELETE | unban | "Odblokuj" | admin list | ❌ orphan risk without the list |

### Setting: message_archive_days (new column on the `app_settings` singleton)
CRUD via `/admin/settings`: the full-replace PUT, a range CHECK `ck_app_settings_message_archive_days_range`, a Polish 400, and the `SETTINGS_KEYS` test set. ❌ to build.

**Completeness**: 0% today for the new entities, which is expected for new work. The plan above reaches 100% only if the "Zablokowane osoby" list and the admin ban list are in scope.
**Orphaned operations (risk)**: unblock without a list; admin unban without a list; archived 1:1 chat with no way to continue (C2).
**Missing touchpoints**: the reservation notification (`TERM_ITEM_LISTING_TAKEN`) links to the item, not the chat; the „Moje rzeczy” reservation row; the organizer attendee list (`TermAttendeesPage`, organizer→attendee; out of scope per clarification 2, see I4).

## Issues Requiring Decisions

### Critical
1. **C1 – What may the admin see when reviewing a report?** Without message content, the admin can't tell "spam/bot" from a disagreement.
   - A *(recommended)*: the report stores a snapshot of the reported person's last messages in that chat (e.g. 20), and the admin sees only those.
   - B: the admin sees only the reason and the reporter's comment.
   - C: the admin can open the whole chat.
2. **C2 – An archived 1:1 chat (item or organizer) when someone clicks "Napisz" again**, e.g. a new reservation of the same item months later. Because of the unique key, the same thread comes back read-only.
   - A *(recommended)*: clicking "Napisz" or "Zapytaj" restores the chat from the archive (`reopened_at`) and you can write again.
   - B: a "Wznów rozmowę" button in the archived chat.
   - C: it stays read-only forever (the user can't write about this item again).
3. **C3 – Are shared group chats (GROUP/TERM/EVENT) archived too?** A private group's chat after N quiet days would become read-only for everyone.
   - A *(recommended)*: only 1:1 chats (item and organizer) are archived; group chats stay as they are.
   - B: group chats are archived too, but the first new message from the group page restores them.
   - C: all chats are archived read-only, with no way back.

### Important
1. **I1 – Does a personal block also stop the blocked person reserving or proposing a swap for my items?**
   - A *(recommended)*: no, it covers chats only, as agreed; an owner can still decline a swap or cancel a reservation.
   - B: yes, a blocked person also cannot reserve or propose swaps for my items.
2. **I2 – What does the blocked person see?**
   - A *(recommended)*: a neutral "Nie możesz już pisać w tej rozmowie"; the blocker sees "Zablokowałeś tę osobę — Odblokuj", and the chat is read-only for both.
   - B: the blocked person sees explicitly "Ta osoba Cię zablokowała".
3. **I3 – Global chat ban scope.**
   - A *(recommended)*: the banned account cannot send in any chat (including group chats) or start new ones, can still read, and its old messages stay; the admin can lift the ban from a "Zablokowane konta" list.
   - B: same, and their old messages are also hidden.
   - C: no ban list; unbanning only from the report row.
4. **I4 – The organizer's private chat after the organizer changes.**
   - A *(recommended)*: the old chat stays readable but becomes read-only ("Organizator się zmienił"), and "Zapytaj organizatora" opens a new chat with the new organizer.
   - B: the old organizer keeps the chat and can still write.

   **Also:** may the organizer start a 1:1 chat with an attendee themselves (from the attendee list)? Default: no; only the user starts it (clarification 2).
5. **I5 – How does the admin learn about a new report?**
   - A *(recommended)*: a counter on "Zgłoszenia (N)" in the admin menu.
   - B: also a bell notification for every admin.
   - C: also an e-mail.
6. **I6 – Archive details.**
   - Default N = 90 days, allowed 7–365, no "off" value (recommended).
   - Unread messages in archived chats don't count toward the badge (recommended).
   - Report and block available only in 1:1 chats (recommended), or also via a "Zgłoś autora" option on each message in group chats (this needs the sender id in `MessageResponse`).

## Recommendations
- Deliver in the order 1 → 2 → 4 → 3. Each part ships on its own; part 3 is the largest.
- Add "Napisz do odbiorcy" and "Napisz do proponującego" as `useOpenAndNavigate` calls with the counterparty passed as `reservation_id` or `proposal_id`. Update `ItemDetailPage.test.tsx:1050` (it asserts the owner has no chat).
- Put "Wiadomości" on /account with the rows "Archiwum" and "Zablokowane osoby". Also add an "Archiwum" link at the bottom of the inbox.
- Put the admin pages in a new admin nav entry "Zgłoszenia" (Sidebar plus MobileDrawer), with a "Zablokowane konta" tab, following `UserScenesPage`.
- Optionally point the reservation and swap notifications' `link_path` at the item page's chat action. Out of scope unless requested.

## Risk Assessment
- **Complexity Risk**: high. That covers four features, 3–4 new tables or columns, a new kind, three new read-only reasons and two admin pages.
- **Integration Risk**: medium. Access is computed per request, so the new reasons slot in at the existing two checkpoints. The kind switches are the main hazard.
- **Regression Risk**: medium. Existing tests for messaging access and the inbox must keep passing. Changes to `test_app_settings_api.py` `SETTINGS_KEYS`, `TermPage.test.tsx:582-591` and `test_authorization_matrix.py` are expected.
