# Specification: Chat improvements — owner→reserver chat, pre-RSVP organizer chat, block/report/ban, archive

## TL;DR
- The item owner can open the existing ITEM thread with the person who reserved the item or with a swap proposer. The server resolves the other person from `reservation_id` or `proposal_id`.
- A new 1:1 kind, `TERM_ORG`, lets a user ask the term organizer a question before signing up. The organizer can also start one from the attendee list.
- Personal blocks (`party_blocks`), reports to the admin with a snapshot of the reported person's messages (`chat_reports`) and admin chat bans (`chat_bans`) all live in `app/messaging`. They are enforced as new read-only reasons.
- Archiving is computed on every read from `app_settings.message_archive_days`, with no job. Any open button, or `POST /{id}/reopen`, sets `reopened_at`. The inbox becomes cursor-paginated with Aktywne/Archiwum views, sorted by `greatest(last_message_at, reopened_at)`. `/account` gets a „Wiadomości” section.
- Admin report mails are system mails that cannot be switched off: TRANSACTIONAL stream, a new `admin_alert` template, no category, token, footer or preference row. They wait for 07:00 during quiet hours.

## Key Decisions
- **The owner→counterparty chat reuses the ITEM thread `(item, asker = counterparty, owner = item owner)`.** It is the same row the reserver opens with „Napisz do właściciela”. The request carries `reservation_id` or `proposal_id`, never a party id.
- **`TERM_ORG` (8 characters) is keyed `(term_id, asker, owner = organizer at open time)` and carries the term's `group_id`.** When the organizer changes, the old thread becomes read-only (`ORGANIZER_CHANGED`), and „Zapytaj organizatora” opens a new thread with the new organizer.
- **Read-only reasons are evaluated in one fixed order:** `CHAT_BANNED` → `GROUP_DELETED` → `GROUP_PUBLIC` → `ORGANIZER_CHANGED` → `BLOCKED_BY_ME` → `BLOCKED` → `ARCHIVED`. Because `ARCHIVED` comes last, "reason is ARCHIVED" means nothing else blocks writing. A reopen therefore never unlocks a chat that is blocked or banned.
- **Reopening is one function with two entry points:** every open/get-or-create call (all kinds), and a new kind-agnostic `POST /api/conversations/{id}/reopen` used by „Wznów rozmowę”. The second entry point exists because the open call cannot reach two kinds of thread: an owner's archived ITEM thread that has no live reservation left (the open call answers 409 „Nie możesz zapytać o własną rzecz”), and an organizer's TERM_ORG thread with an attendee who has since withdrawn. **This deviation from the technical clarification ("Wznów uses the same open call") was signed off by the user at the spec-audit gate (M3).** The semantics are unchanged: `reopened_at` is set for every participant.
- **Opening an existing 1:1 thread across a block or ban returns it (200) read-only and does not reopen it.** Creating a new thread across a block, or as a banned account, is a 409.
- **Blocks, reports and bans are tables owned by `app/messaging`, not a new module.** Admin routes go in `app/messaging/admin_router.py`. Admin bells and mail go through a new messaging `notifications_acl`. The setting is read through a Core table reference (`infrastructure/settings_acl.py`, like `app/scenes/infrastructure/settings_acl.py`), because `app.settings` may only be imported by `main.py`.
- **Admin alerts:** a new `NotificationKind.CHAT_REPORTED` bell goes to every ADMIN on every report.
  - **The mail cannot be unsubscribed from (user decision, H1).** It is a system mail: `stream = TRANSACTIONAL`, `category = NULL` (which satisfies `ck_email_messages_category_stream`), and a new code-only `EmailTemplate.ADMIN_ALERT` (`admin_alert`) with no unsubscribe footer, no token and no `List-Unsubscribe` header.
  - No `EmailCategory` is added. As a result `CATEGORY_LABELS`, `KIND_RULES`, `links._TOKEN_CATEGORIES`, `ck_email_preferences_category` and the frontend `unsubscribeToken.ts` all stay untouched, and no preference row can ever be written for it.
  - The idempotency key is `chat_report:<reported>:<admin>:<send-window day>`, so each admin gets at most one mail per reported person per day.
  - Quiet hours are kept by hand: a report made between 22:00 and 07:00 gets `send_after` = the next 07:00 Warsaw. Its day is the send-window day (`rules.want_match_day`), so the key matches the day the mail actually goes out (L3).
- **Banning from a report resolves every NEW report against that person.** „Odrzuć” dismisses only the one report.
- **Migrations:** `0124` adds the three new tables, and `0125` adds the columns plus the `TERM_ORG` index (tables and columns in separate revisions). Both have unguarded, lossy downgrades. The data is demo data, so there is no grandfathering.
- **Authorization matrix:** two new rows, 93 (PUT/DELETE `/api/conversations…` EDIT) and 94 (ADMIN `/api/admin/chat-(reports|bans)…`). Every other new route falls under rows 53/54.
- **Rate limit for `TERM_ORG`:** a `TERM_ORG` thread opened by the asker counts toward the existing new-thread limiter (20/h), as ITEM threads do. Threads opened by the owner or the organizer are exempt.
- **„Napisz” on the attendee list is offered only to active attendees who have an account (user decision, M2).** It is hidden on withdrawn rows and on guest profiles without an account. The server refuses both cases with 409.
- **A blocked person (`BLOCKED`) may still report the blocker through the API.** This is harmless: the report reaches only the admin, and the 24 h limit and the ban rule still apply. The UI hides the „⋯” menu in that state anyway.
- **A soft-deleted group's `TERM_ORG` open returns an existing thread read-only (`GROUP_DELETED`, 200), the same as TERM does.** With no existing thread it answers 404.

## Open Questions / Risks
- **Admin alert mail is outside the bell-mail controls.** As a TRANSACTIONAL row, it ignores the daily cap, suppressions, the e-mail-verified gate and the `EMAIL_NOTIFICATIONS_ENABLED` emergency stop. Only `EMAIL_ENABLED` stops it. This is accepted because the volume is bounded (≤ 1 per reported person per admin per day) and the recipients are staff. A stuck SENDING admin mail turns FAILED (`stuck_sending`) instead of being retried, like every TRANSACTIONAL row.
- **Every exhaustive kind and reason switch must change**, on both stacks (`access.py`, `inbox._to_row`, `_audience_filter`, `KIND_CHIP`, `LeadingVisual`, `CHAT_LABEL`, `HEADER_LINE`, `READ_ONLY_BANNER`, `GET_OR_CREATE`). The type checkers (mypy, `tsc` `Record<…>`) are the safety net.
- **Inbox and unread statement counts grow by a constant** (inbox +3: settings, my ban, blocks; unread +1: settings). The pinned `count_queries` tests are updated, and the counts stay constant in the number of rows.
- **The inbox cursor is keyset on `(activity_at, id)`, where `activity_at = greatest(last_message_at, reopened_at)`.** Rows only ever move up (a new message, a reopen) or out (into the archive). So while a user is paging, a row that moves above the cursor is *skipped* on later pages; it is never duplicated. It reappears at the top on the next 20 s poll, which refetches every loaded page. Accepted.
- **Account deletion is not built yet.** The new FKs to `parties` (`party_blocks`, `chat_reports`, `chat_bans`) have no ON DELETE action, the same as `scene_templates.owner_party_id`. Account deletion must handle them when it is built.
- **The send limiter is still per process.** `ensure_no_contact_info` is still not applied to messages (out of scope).
- **The admin reports list is capped at the 100 newest rows per status, with no pagination.** That is acceptable for the expected volume.

## Goal
Make 1:1 contact possible in both directions around reservations, swap proposals and terms. Give users and admins tools against pushy or automated accounts. Keep the inbox fast and tidy by archiving quiet conversations and paginating the inbox.

## User Stories
- As an item owner, I want to message the person who reserved my item, or who proposed a swap, so we can agree on the handover.
- As a user, I want to ask a term's organizer a question before I sign up, so I can decide whether to come.
- As an organizer, I want to message one attendee privately from the attendee list.
- As a user, I want to block a pushy person in a private chat, and optionally report them, so they stop writing to me.
- As an admin, I want to be alerted to reports, see what the reported person wrote, and ban an account from chat, or lift a ban later.
- As a user, I want old conversations to move to an archive I can still read and reopen, and I want the inbox to load in pages.
- As an admin, I want to set after how many quiet days conversations are archived.

## Core Requirements

### Part 1 — Owner → counterparty (ITEM)
1. `POST /api/conversations/item` takes an optional `reservation_id` or `proposal_id`; sending both is a 400. With either one, only the item's owner may call it. A non-owner first gets the visibility 404 (item deleted, or `can_view_item` false), and only then 403 (M1).
   - With a reservation: the reservation must be on this item and open (`PENDING`/`CONFIRMED`). The counterparty is the party of `reserved_by_user_id`.
   - With a proposal: it must be a `PROPOSED` proposal whose `listing_item_id` is this item. The counterparty is `proposer_party_id`.
   - The server opens or reuses the ITEM thread `(item, asker = counterparty, owner = me)`.
2. The owner open is exempt from the new-thread limiter. An owner call without a counterparty still answers 409 „Nie możesz zapytać o własną rzecz”.
3. UI, item page only:
   - „💬 Napisz do odbiorcy” in `PartyReservationActions`, when the new optional prop `ownerItemId` is set and `party.role === "GIVER"`. `PartyReservationActions` has no `viewer` prop. Only the `case "own"` render site in `features/product/blocks/ItemPickupActions.tsx` passes `ownerItemId`; the `"reserved"` site does not.
   - „💬 Napisz” on every row of `SwapProposalList` (a new `itemId` prop, passed from the same `"own"` case).
   - `ItemChatButton` stays hidden for the owner.

### Part 2 — Pre-RSVP organizer chat (TERM_ORG)
4. New kind `TERM_ORG`. A row carries `term_id`, the term's `group_id`, `asker_party_id` and `owner_party_id` (the organizer when the thread was opened). It has a partial unique index on `(term_id, asker_party_id, owner_party_id)`.
5. `POST /api/conversations/term-org {term_id, party_id?}` has two forms.
   - **Term unknown → 404.** **Soft-deleted group (L4):** the call returns the caller's newest existing `TERM_ORG` thread on this term (200, read-only `GROUP_DELETED`). Without `party_id` that means the caller as asker; with `party_id`, the caller as owner and `party_id` as asker. With no such thread → 404. Nothing is created and nothing is reopened. This matches TERM, which also returns an existing thread read-only.
   - **Without `party_id`, the caller is the asker.** On a live group it is refused in this order:
     1. group not PUBLIC and the caller not in the circle → 404
     2. no current organizer → 409 „Ta grupa nie ma teraz organizatora.”
     3. the caller is the organizer → 409 „Jesteś organizatorem tego terminu.”
   - **With `party_id`, the caller must be the current organizer** (else 403). Then, in order:
     1. `party_id` is the caller, or has no active (non-withdrawn) attendance on the term → 409 „Ta osoba nie jest zapisana na ten termin.”
     2. `party_id` is a guest profile without an account (`users.service.list_chat_profiles_by_party_ids` → `has_account` false) → 409 „Ta osoba nie ma konta — nie można do niej napisać.” (M2)
     - The thread is `(term, asker = party_id, owner = me)`, with no limiter.
6. Access to an existing `TERM_ORG` thread: the asker or the owner only, like ITEM.
   - It is read-only with `ORGANIZER_CHANGED` when `owner_party_id` is not the group's current organizer (no organizer counts as changed).
   - It is read-only with `GROUP_DELETED` when the group is soft-deleted.
7. In the inbox, `TERM_ORG` is visible to the asker and the owner. The chip is „PYTANIE”. The title is the group name, with `term_occurs_on` set.
8. UI:
   - Term page: „❓ Zapytaj organizatora” (with the copy „Masz pytanie przed zapisem? Napisz prywatnie do organizatora.” before signup). It shows for logged-in non-organizers who can see the term content, when `group.organizer_party_id !== null`, both before and after signup.
   - `TermAttendeesPage`: „Napisz” only on rows where `!is_organizer && !withdrawn && has_account` (M2). Withdrawn rows (refund cases) and guest profiles get no button. `TermAttendeeResponse` gains `has_account: bool` on both stacks (`groups/schemas.py`, `api/groups.ts`). It is read in the existing profile-name lookup of `groups/application/memberships.py::list_term_attendees` (`UserProfile.account_user_id IS NOT NULL`), so the statement count does not change.
   - The shared TERM chat is unchanged.

### Part 3 — Block, report, ban
9. **Personal block.** It is one-directional, chat-only and limited to the 1:1 kinds (ITEM, TERM_ORG).
   - `PUT /api/conversations/{id}/block` blocks this thread's counterpart (idempotent, 204). `DELETE` on the same path unblocks (idempotent, 204).
   - Reservations and proposals are unaffected.
10. **Effect of a block.** In every 1:1 thread between the two people, the blocker sees `BLOCKED_BY_ME` („Zablokowałeś(aś) tę osobę.” + „Odblokuj”). The blocked person sees `BLOCKED` („Nie możesz już pisać w tej rozmowie.”). Neither can send, and neither can create a new 1:1 thread with the other.
11. `GET /api/conversations/blocks` lists my blocks. `DELETE /api/conversations/blocks/{party_id}` unblocks from that list (idempotent, 204).
12. **Report.** `POST /api/conversations/{id}/report {reason, comment?, also_block}` reports a 1:1 thread's counterpart (201).
    - `reason` is one of `NATARCZYWY|BOT|SPAM`. `comment` is optional: trimmed, ≤ 500 characters, checked by `check_text(TextField.CHAT_REPORT_COMMENT)`. `also_block` defaults to true in the UI and is required in the API (`StrictBool`).
    - The report stores a JSONB snapshot of the reported person's last ≤ 20 messages in that thread (`[{body, created_at}]`, oldest first).
    - Allowed whatever the block state, including for a caller in `BLOCKED` (they are blocked by the counterpart). Only a ban stops it.
    - Refusals:
      - comment rejected by moderation → 400 (`TextField.CHAT_REPORT_COMMENT`, a new `MESSAGES` entry „Komentarz do zgłoszenia narusza zasady społeczności. Zmień go i spróbuj ponownie.”); the classifier unavailable → 503 (`ModerationUnavailable`, as for every `check_text` caller)
      - the reporter is banned → 409 with the ban text
      - a report by the same reporter against the same person in the last 24 h → 409 „Ta osoba została już przez Ciebie zgłoszona — administrator się tym zajmie.”
      - not a 1:1 thread → 409 „Zgłaszać można tylko rozmowy prywatne.”
13. **Admin alert on each report:**
    - a `CHAT_REPORTED` bell to every ADMIN account, „Nowe zgłoszenie na czacie: {name} — {reason label}.”, linking to `/admin/chat-reports`
    - at most one mail per admin per reported person per send-window day, through the outbox, as a non-unsubscribable system mail (see Notifications and e-mail). A report during quiet hours (22:00–07:00 Warsaw) is mailed at 07:00.
    - the admin nav counter „Zgłoszenia (N)”, where N is the number of NEW reports, read from `GET /api/admin/chat-reports/count` (L10)
14. **Admin queue** `/admin/chat-reports`, with tabs „Nowe (N)” and „Rozpatrzone”. Each row shows:
    - the reported person's name and the number of reports against them
    - the reason
    - the reporter and the comment (or „(bez komentarza)”)
    - the date
    - the snapshot
    - two actions:
      - „Zablokuj na czacie”: `POST /api/admin/chat-reports/{id}/ban` creates the ban and resolves every NEW report against that person as BANNED.
      - „Odrzuć”: `POST …/{id}/dismiss` resolves this report as DISMISSED.
    - Acting on a report that is already resolved → 409 „To zgłoszenie zostało już rozpatrzone.”
15. **Admin bans** `/admin/chat-bans`: a list with the account name, „Od” (the date), and „Powód / zgłoszenie” (the reason of the report that caused the ban, plus the report count). „Odblokuj” calls `DELETE /api/admin/chat-bans/{party_id}` (idempotent, 204). Footer copy: „Zablokowane konto może czytać rozmowy, ale nie może pisać ani zaczynać nowych. Jego wcześniejsze wiadomości zostają.”
16. **A banned account** (`CHAT_BANNED`, „Twoje konto ma zablokowaną możliwość pisania na czacie.”):
    - can read every chat it already has access to
    - cannot send in any kind, including GROUP, TERM and EVENT
    - cannot create any conversation (409 with the same text)
    - cannot report
    - keeps its old messages

### Part 4 — Archive, pagination, account section
17. `app_settings.message_archive_days`: an integer, default 90, `ck_app_settings_message_archive_days_range` 7–365.
    - It is part of the full-replace `GET`/`PUT /api/admin/settings` (a `StrictInt`).
    - An out-of-range value → 400 „Liczba dni do archiwizacji musi być od 7 do 365.”, checked after the `updated_at` compare.
18. **Archive rule, computed on read for every kind:** a conversation is archived when `greatest(last_message_at, reopened_at, created_at) < utcnow − message_archive_days`. An archived conversation:
    - is read-only with `ARCHIVED`
    - is left out of the active inbox and of the unread badge
    - is listed in the archive view
    - is still readable, and can still be marked read
19. **Reopening sets `reopened_at = utcnow`** only when the conversation's reason is `ARCHIVED`. It happens through every open/get-or-create call, on any kind, and through `POST /api/conversations/{id}/reopen`. Reopen is idempotent: a no-op when the reason is not `ARCHIVED` (also when it is blocked, banned or otherwise read-only), and it returns the unchanged `ConversationResponse` (200). Concurrent calls are safe because it is a plain conditional UPDATE. Afterwards the conversation is writable and active for every participant, and it sorts to the top of „Aktywne” even before a new message.
20. **`GET /api/conversations?view=active|archived&cursor=`** returns `{items, next_cursor, archive_after_days}`.
    - 20 rows per page, ordered by `activity_at = greatest(last_message_at, reopened_at)` descending, then `id` descending. The keyset is on `(activity_at, id)` (L2). Rows without messages stay excluded (`last_message_at IS NOT NULL`, unchanged), so `activity_at` is never NULL.
    - `next_cursor` is opaque, or `null` on the last page. An invalid cursor → 400 „Nieprawidłowy kursor listy rozmów.”
    - It replaces the unpaged `INBOX_LIMIT = 100` list.
21. **Inbox UI:** tabs „Aktywne” (`/messages`) and „Archiwum” (`/messages/archive`), with „Pokaż więcej” to load the next page.
    - Archive tab intro: „Rozmowy bez nowych wiadomości od {N} dni. Są tylko do odczytu — przycisk „Napisz” przywraca rozmowę.”
    - Archived thread: header suffix „· w archiwum”, banner „Rozmowa jest w archiwum (brak wiadomości od {N} dni).” and „Wznów rozmowę”.
22. **`/account` gets a „Wiadomości” section** (in `AccountView`) with the rows „💬 Wiadomości” → `/messages`, „🗄️ Archiwum” → `/messages/archive` and „🚫 Zablokowane osoby” → `/messages/blocked` (meta: the block count).
    - `/messages/blocked` lists my blocks with the copy „Te osoby nie mogą do Ciebie pisać ani zaczynać rozmów.”, „od {date}” and „Odblokuj”.
23. **`/admin/settings` gets a „Wiadomości” fieldset:**
    - label „Archiwizuj rozmowy po (dniach bez wiadomości)”
    - hint „Od 7 do 365. Rozmowa w archiwum jest tylko do odczytu; przycisk „Napisz” ją przywraca.”
    - inline error „Podaj liczbę od 7 do 365.”
    - a numeric text input per the validation standard

## Visual Design
The mockups in `analysis/design-context/` are binding inputs. The implementation-planner will attach `Visual References` to the UI task groups. Fidelity: high (rendered HTML with project tokens). Copy is Polish and verbatim from the mockups.

| ID | Mockup | Component(s) | Key elements |
|----|--------|--------------|--------------|
| `screen:item-owner-chat` | `mockups/strona-rzeczy-widok-w-a-ciciela-rezerwacja-i-propozycje.html` | `features/product/PartyReservationActions.tsx`, `features/product/SwapProposalList.tsx` | „💬 Napisz do odbiorcy” next to „Odebrał(a)”/„Anuluj”; a secondary „💬 Napisz” per proposal after „Akceptuj”/„Odrzuć” |
| `screen:term-ask-organizer` | `mockups/strona-terminu-pytanie-do-organizatora-przed-zapisem.html` | `features/terms/blocks/TermChats.tsx` | „Organizator: {name}” card with the hint and a secondary „❓ Zapytaj organizatora”; after signup it sits next to „💬 Czat terminu” |
| `screen:term-attendees-chat` | `mockups/lista-zapisanych-organizator-pisze-prywatnie.html` | `features/meetings/TermAttendeesPage.tsx` (`TermAttendeeRow`) | small secondary „Napisz” at the end of each active row of an attendee with an account (not on withdrawn or guest rows) |
| `screen:thread-menu` | `mockups/rozmowa-1-1-nag-wek-i-menu.html` | `features/messages/ThreadPage.tsx` (`ThreadHeader`) + new `ThreadActionsMenu.tsx` | „⋯” button (`aria-label="Więcej opcji"`); menu „🚫 Zablokuj {name}” (danger) / „⚑ Zgłoś do administratora”; TERM_ORG header „{group} · pytanie o termin” / „Rozmowa z: {name} (organizator)” |
| `screen:thread-read-only` | `mockups/rozmowa-stany-tylko-do-odczytu.html` | `ThreadPage.tsx` (`READ_ONLY_BANNER` + new `ReadOnlyBanner` actions) | five banners: blocker + „Odblokuj”; blocked (no ⋯ menu); archived + „Wznów rozmowę”; organizer changed + „Zapytaj nowego organizatora”; admin ban (danger tone) |
| `screen:report-sheet` | `mockups/zg-o-do-administratora-arkusz.html` | new `features/messages/ReportSheet.tsx` on `components/shared/ModalSheet` | „Zgłoś {name}”, the explanation line, 3 radio cards („Natarczywe wiadomości” / „Bot / konto automatyczne” / „Spam lub oszustwo”), textarea „Opisz krótko, co się dzieje (opcjonalnie)”, checkbox „Zablokuj też tę osobę” (checked), „Wyślij zgłoszenie” / „Anuluj” |
| `component:block-confirm` | `mockups/zablokuj-potwierdzenie.html` | `components/shared/ConfirmDeleteDialog` (`tone="danger"`) | „Zablokować {name}?”, body „Ta osoba nie będzie mogła do Ciebie pisać ani zaczynać nowych rozmów. Rezerwacje i zamiany działają jak dotąd. Odblokujesz ją w Konto → Wiadomości → Zablokowane osoby.”, „Zablokuj” / „Anuluj” |
| `screen:inbox-archive` | `mockups/wiadomo-ci-lista-ze-stronicowaniem-i-archiwum.html` | `features/messages/InboxPage.tsx` | pill tabs „Aktywne” / „Archiwum”, „PYTANIE” chip, „Pokaż więcej”, the archive intro line |
| `screen:account-messages` | `mockups/konto-nowa-sekcja-wiadomo-ci-i-zablokowane-osoby.html` | `features/account/AccountView.tsx` (`ListCard`) + new `features/messages/BlockedPeoplePage.tsx` | „Wiadomości” section above „Moje”; blocked list with initials avatar, name, „od {d MMMM}”, „Odblokuj” |
| `screen:admin-reports` | `mockups/admin-kolejka-zg-osze.html` | new `features/admin/ChatReportsPage.tsx`; `components/layout/Sidebar.tsx` + `MobileDrawer.tsx` | nav „Zgłoszenia” with a danger counter, then „Zablokowane konta”; tabs „Nowe (N)” / „Rozpatrzone”; columns Zgłoszony / Powód / Zgłaszający / komentarz / Ostatnie wiadomości (kopia), with a scrollable snapshot box |
| `screen:admin-banned` | `mockups/admin-zablokowane-konta.html` | new `features/admin/ChatBansPage.tsx` | title „Zablokowane konta (czat)”, columns Konto / Od / Powód / zgłoszenie, „Odblokuj”, footer note |
| `screen:admin-settings-archive` | `mockups/admin-ustawienia-archiwizacja-rozm-w.html` | `features/admin/SettingsPage.tsx` | „Wiadomości” fieldset, numeric field, hint, error, existing „Zapisz” |

Layout and tokens: Tailwind tokens from `src/frontend/src/app/globals.css` (`primary`, `danger`, `danger-soft`, `stage`, `line`, `ink-soft`) in the panel views. The admin pages use Chakra like `UserScenesPage`.

## Reusable Components

### Existing Code to Leverage
**Backend**
- `app/messaging/application/conversations.py`: `_insert_or_reselect` (savepoint race), `open_*` structure, `_to_response`, `item_counterpart` (generalised to both 1:1 kinds), `OwnItemConversationException`.
- `app/messaging/application/access.py`: `Access`, `read_only_reason`, `resolve_access`, `term_access` (`_organizer_party_id`). These are extended, not replaced.
- `app/messaging/application/messages.py`: `send_message`'s two checkpoints and `_ensure_writable`. The new reasons come in through `resolve_access` with no extra call site. `_READ_ONLY_MESSAGES` is extended.
- `app/messaging/infrastructure/repository.py`:
  - `bump_last_message_at` is the pattern for the Core `reopened_at` update (sets `updated_at`).
  - `_audience_filter`, `select_inbox_rows` and `sum_unread` get the archive predicate and the cursor.
  - `list_messages_page` is the keyset pattern for the cursor.
- `app/messaging/application/send_limiter.py`: `check_new_conversation` / `record_new_conversation`.
- `app/scenes/infrastructure/settings_acl.py`: the Core table read template for `messaging/infrastructure/settings_acl.py`.
- `app/scenes/infrastructure/party_acl.py::lock_party`: the `FOR NO KEY UPDATE` Party lock template for the report path.
- `app/scenes/router.py` `admin_user_router` + `service.set_user_scene_blocked`: the admin list/block/unblock template.
- `app/settings/service.py::update_settings`: the order is lock, then compare `updated_at` (409), then validate (Polish 400). `app/plans/service.py` has the Polish range messages.
- `app/notifications/service.py::create_notifications` + `NotificationEntry.topic_id`: the batched bells with mail. They already pass `topic_id` through `notifications/infrastructure/email_acl.py::enqueue`, so the mail reaches `app/email` with no new importer of `app.email`, and the boundary test stays unchanged. `app/wants/infrastructure/notifications_acl.py` is the ACL template.
- `app/email/service.py::enqueue_notification_emails` / `_idempotency_key`, `rules.py` (`want_match_key`, `want_match_day`, `is_quiet`, `QUIET_HOURS_END`, `NOTIFICATION_TTL`), `rendering.py::render`, `sending.py::_context`/`_bind` (the TRANSACTIONAL branch: an address only), `senders.py::build_headers` (no unsubscribe headers without a token) and `templates/base.*.j2` (the footer only when `unsubscribe_url` is defined): the admin-alert mail path.
- `app/moderation/text_guard.py::check_text` / `TextField` + `MESSAGES`.
- `app/inventory/service.py::get_reservation` and `app/groups/infrastructure/repository.py::get_swap_proposal`, for the owner path. **Neither is reachable from messaging today (L1).** `get_swap_proposal` is not re-exported by `app/groups/service.py`, and the messaging `inventory_acl` does not export `get_reservation`. Both exports are listed under New Components.
- `app/users/service.py::list_chat_profiles_by_party_ids` (`has_account`) for the attendee-has-account check.
- `app/groups/service.py`: `is_in_circle`, `has_active_attendance`, `list_current_organizer_party_ids`, `get_term_any`, `get_group_including_deleted` (already in the messaging `groups_acl`).
- `app/db.py::mapped_transaction_conflicts`; `app/core/authorization_matrix.py`.
- Migration templates: `0119_user_scene_library.py` (int column + named CHECK), `0121_multiple_swap_proposals.py` (downgrade deleting bells and unsent mail of a removed kind), `0071_event_conversations.py` (kind-specific partial unique index and downgrade deleting the kind's rows).

**Frontend**
- `hooks/useOpenConversation.ts` (`GET_OR_CREATE`, `ChatTarget`) and `hooks/useOpenAndNavigate.ts`: every new „Napisz”/„Zapytaj” button goes through them.
- `features/messages/ThreadPage.tsx` maps, `threadViewState.ts::resolveThreadView`, `InboxPage.tsx` (`KIND_CHIP`, `LeadingVisual`, `InboxRowLink`, empty, skeleton and error states).
- `components/shared/ConfirmDeleteDialog.tsx`, `components/shared/ModalSheet.tsx`, `components/shared/trapFocus.ts`, `components/shared/openSheets.ts::useRegisterOpenSheet`, `components/shared/Avatar.tsx`.
- `features/account/AccountView.tsx` `ListCard`, and `AccountSubPageHeader.tsx` for `/messages/blocked`.
- `features/admin/UserScenesPage.tsx` + `hooks/useAdminUserScenes.ts` (admin table, filter tabs, mutations), `features/admin/SettingsPage.tsx` + `hooks/useAppSettings.ts`, the numeric input pattern from `PlansPage.tsx`/`plansForm.ts` and `utils/appHelpers.ts::parseCapacity`.
- `components/layout/Sidebar.tsx` / `MobileDrawer.tsx` nav items; `routing/messagesPaths.ts` (`INBOX_PATH`, `threadPath`).

### New Components Required
| New | Why existing code can't be reused |
|-----|-----------------------------------|
| Tables `party_blocks`, `chat_reports`, `chat_bans` + ORM models in `app/messaging/models.py` | No block, report or ban concept exists. The only `blocked_at` is on scene templates. |
| `conversations.reopened_at`, `app_settings.message_archive_days`, `TERM_ORG` unique index | The archive rule and the new kind need these. |
| `app/messaging/application/safety.py` (block/unblock/list, report, ban checks) and `application/admin_moderation.py` (queue, ban, dismiss, unban) | New use cases. `conversations.py` and `messages.py` stay focused. |
| `app/messaging/admin_router.py` | The ADMIN routes under `/api/admin/chat-*`. The `/api/conversations` router is login-only. |
| `messaging/infrastructure/settings_acl.py`, `notifications_acl.py` | The module boundary rules forbid importing `app.settings`, and bells must be written through an ACL. |
| `users.service.list_admin_party_ids` (exported via messaging `users_acl`) | Nothing lists the ADMIN parties today. |
| Exports: `get_swap_proposal` added to `app/groups/service.py` (re-export of the repository function) and to the messaging `groups_acl` `__all__`; `get_reservation` imported from `app.inventory.service` and added to the messaging `inventory_acl` `__all__` (L1) | The owner path needs both, and messaging may reach other contexts only through its ACLs. |
| `EmailTemplate.ADMIN_ALERT` + `templates/admin_alert.html.j2`/`.txt.j2` + `rules.ADMIN_ALERT_RULES` / `AlertRule(subject, cta_label)` / `chat_report_key` / `quiet_send_after` | The NOTIFICATION template always signs an unsubscribe token and reads `CATEGORY_LABELS`. A non-unsubscribable mail needs its own template with no category (H1). |
| `TermAttendeeResponse.has_account` | The attendee list must hide „Napisz” for guest profiles (M2). |
| `GET /api/admin/chat-reports/count` + `useAdminChatReportCount` | The nav counter shown on every admin page must not load the 100-row list with snapshots (L10). |
| FE `ThreadActionsMenu.tsx`, `ReportSheet.tsx`, `BlockedPeoplePage.tsx`, `features/admin/ChatReportsPage.tsx`, `ChatBansPage.tsx`, hooks `useChatSafety.ts`, `useAdminChatReports.ts`, `useAdminChatBans.ts`, `api/adminChat.ts` | These screens and mutations are new. They are composed from the shared dialog, sheet and table primitives listed above. |

## Technical Approach

### Data model (migrations)
**`0124_chat_safety_tables`** (new tables only; `BaseEntity` columns; named constraints)
- `party_blocks`
  - columns: `blocker_party_id`, `blocked_party_id` (FKs to `parties`)
  - constraints: `uq_party_blocks_blocker_party_id_blocked_party_id`, `ck_party_blocks_not_self` (`blocker_party_id <> blocked_party_id`)
  - indexes: `ix_party_blocks_blocked_party_id`
- `chat_reports`
  - columns:
    - `reporter_party_id`, `reported_party_id` (FKs to `parties`)
    - `conversation_id` (FK `conversations`, ON DELETE SET NULL, nullable)
    - `reason` VARCHAR(20) (`ck_chat_reports_reason` IN NATARCZYWY/BOT/SPAM)
    - `comment` VARCHAR(500) NULL
    - `snapshot` JSONB NOT NULL
    - `status` VARCHAR(10) DEFAULT 'NEW' (`ck_chat_reports_status` IN NEW/BANNED/DISMISSED)
    - `resolved_at` NULL
    - `resolved_by_party_id` NULL (FK `parties`)
  - constraints: `ck_chat_reports_resolved` (`(status = 'NEW') = (resolved_at IS NULL)`), `ck_chat_reports_not_self`
  - indexes: `ix_chat_reports_status_created_at`, `ix_chat_reports_reporter_party_id_reported_party_id_created_at`, `ix_chat_reports_reported_party_id`
- `chat_bans`
  - columns: `party_id` (FK `parties`), `report_id` (FK `chat_reports`, ON DELETE SET NULL, nullable), `created_by_party_id` (FK `parties`)
  - constraints: `uq_chat_bans_party_id`
- **Downgrade (L5):** delete every `CHAT_REPORTED` bell, then **every** `email_messages` row with `template = 'admin_alert'` (equivalently `notification_kind = 'CHAT_REPORTED'`) in **any** status, sent and failed included. The old code's non-native `EmailTemplate` and `NotificationKind` enums cannot load those values (`LookupError`), so no row may be left. Then drop the tables in reverse dependency order. The migration test asserts that a SENT admin-alert row is gone after the downgrade.

**`0125_conversation_archive_term_org`** (columns + index; `SET LOCAL lock_timeout = '5s'`)
- `conversations.reopened_at` TIMESTAMP NULL.
- `app_settings.message_archive_days` INTEGER NOT NULL server default 90 + `ck_app_settings_message_archive_days_range` (7–365).
- Partial unique index `uq_conversations_term_id_asker_party_id_owner_party_id` WHERE `kind = 'TERM_ORG'`. The table is small (demo data), so it is not built CONCURRENTLY.
- **Downgrade:** delete the `TERM_ORG` conversations (messages and reads cascade, report FKs are set NULL), then drop the index, the CHECK and both columns.

The kind and reason enums are non-native VARCHAR with no CHECK, so adding `TERM_ORG`/`CHAT_REPORTED` needs no schema change. `EmailTemplate.ADMIN_ALERT` is code-only too: `email_messages.template` is VARCHAR(50) with no CHECK. Admin-alert rows have `stream = 'TRANSACTIONAL'` and `category IS NULL`, which satisfies `ck_email_messages_category_stream`. No `EmailCategory` is added, so `email_preferences` and `ck_email_preferences_category` are untouched, and no unsubscribe token can name the mail.

### Read-only resolution (`access.py`)
- **One pure function decides the reason,** in this order: `CHAT_BANNED` (caller banned) → `GROUP_DELETED` → `GROUP_PUBLIC` (GROUP only) → `ORGANIZER_CHANGED` (TERM_ORG only) → `BLOCKED_BY_ME` → `BLOCKED` (1:1 kinds only) → `ARCHIVED`.
- **Inputs:** the kind, the group state, whether the caller is banned, the block direction between the caller and the counterpart, the current organizer, the conversation timestamps and the archive cutoff.
- **Callers:**
  - `resolve_access` (GET, send at both checkpoints, read, reopen)
  - the open paths
  - the inbox, through batched inputs: one ban lookup for the caller and one block lookup for all 1:1 counterparts on the page
- **EVENT and ITEM** stop being "never read-only": a ban, a block (ITEM) or the archive applies to them.
- **Copy for every reason (L7).** There is one table on each stack: `_READ_ONLY_MESSAGES` (the 409 on send) and the frontend `HEADER_LINE` / `READ_ONLY_BANNER`. `HEADER_LINE` becomes `Record<NonNullable<ReadOnlyReason>, string | null>`, where `null` keeps the normal subtitle.

  | Reason | 409 text on send (`_READ_ONLY_MESSAGES`) | Header line | Banner (+ action) |
  |---|---|---|---|
  | `GROUP_DELETED` | unchanged „Grupa usunięta — czat jest tylko do odczytu” | unchanged „Grupa usunięta” | unchanged |
  | `GROUP_PUBLIC` | unchanged | unchanged „Grupa publiczna” | unchanged |
  | `CHAT_BANNED` | „Twoje konto ma zablokowaną możliwość pisania na czacie.” | `null` | same text, danger tone, no action |
  | `ORGANIZER_CHANGED` | „Organizator się zmienił — rozmowa jest tylko do odczytu.” | „Organizator się zmienił” (replaces „Rozmowa z: …”) | „Organizator się zmienił — rozmowa jest tylko do odczytu.” + „Zapytaj nowego organizatora” |
  | `BLOCKED_BY_ME` | „Ta osoba jest zablokowana — odblokuj ją, aby napisać.” | `null` | „Zablokowałeś(aś) tę osobę.” + „Odblokuj” |
  | `BLOCKED` | „Nie możesz już pisać w tej rozmowie.” | `null` | „Nie możesz już pisać w tej rozmowie.” (no action, no „⋯” menu) |
  | `ARCHIVED` | „Rozmowa jest w archiwum — wznów ją, aby napisać.” | 1:1 kinds: „Rozmowa z: {name} · w archiwum”; group kinds: „W archiwum” (replaces the participant count) | „Rozmowa jest w archiwum (brak wiadomości od {N} dni).” + „Wznów rozmowę” |
- **Messaging repository additions:** `is_party_banned`, `block_direction(me, other)`, `block_directions(me, others)`, `insert_block … ON CONFLICT DO NOTHING`, `delete_block`, `reopen` (Core UPDATE of `reopened_at` + `updated_at`).

### Open paths
- **Shared shape for every kind:**
  1. Resolve access (404 before 403).
  2. Find the existing row.
  3. If it exists: when its reason is `ARCHIVED`, reopen it and commit; return 200 with the recomputed response.
  4. If it does not exist: a banned caller → 409; for 1:1 kinds, a block in either direction → 409. The caller is the blocker → „Ta osoba jest zablokowana — odblokuj ją, aby napisać.”; the caller is blocked → „Nie możesz rozpocząć rozmowy z tą osobą.”.
  5. Otherwise the limiter, where it applies, then `_insert_or_reselect` (201).
- **ITEM owner path** (when `reservation_id` or `proposal_id` is set). It follows the standard 404-before-403 order (M1):
  1. Load the item, soft-deleted included (`find_item_including_deleted`). Unknown → 404.
  2. Resolve the owner. When the caller is not the owner: the item is soft-deleted, or `groups_acl.can_view_item(item, me)` is false → 404 (the item's existence is not revealed); otherwise → 403.
  3. For the owner, resolve the counterparty through the messaging `inventory_acl.get_reservation` + `users_acl.get_party_id_by_account_user_id`, or `groups_acl.get_swap_proposal`. The id is unknown → 404.
  4. The reservation or proposal is on another item or not open → 409 „Ta rezerwacja lub propozycja nie jest już aktywna.”
  5. Then the shared shape applies, with no limiter.
- **TERM_ORG:** as requirement 5, including the soft-deleted-group rule (existing thread → 200 read-only, else 404). The new row copies the term's `circle_group_id` into `group_id`, so the inbox organizer lookup covers it.

### Inbox and unread
- **Audience filter:** `kind IN (ITEM, TERM_ORG) AND (asker = me OR owner = me)`, plus the existing GROUP, TERM and EVENT clauses.
- **Archive predicate:** `greatest(last_message_at, reopened_at, created_at) < cutoff`. PostgreSQL `GREATEST` ignores NULLs. `view=active` negates it. `sum_unread` uses the active predicate.
- **Sort key and cursor:** `activity_at = greatest(last_message_at, reopened_at)`, the same expression in both views. `next_cursor` encodes the last row's `activity_at` (ISO) and `id`, and the next page reads `(activity_at, id) < cursor`, ordered `activity_at DESC, id DESC`. The page reads `INBOX_PAGE_SIZE + 1` rows (20 + 1) to decide `next_cursor`. No new index: the audience filter already narrows the scan to the caller's own conversations.
- **Labels:** `_load_labels` adds TERM_ORG counterparts. `_to_row` handles TERM_ORG: title = group name, `term_occurs_on`, `counterpart_name`, `counterpart_is_organizer`.

### Response shape changes (`schemas.py`, mirrored in `api/conversations.ts`)
- `ConversationKind` gains `TERM_ORG`. `ReadOnlyReason` gains `CHAT_BANNED | ORGANIZER_CHANGED | BLOCKED_BY_ME | BLOCKED | ARCHIVED`.
- `ConversationSummary` gains:
  - `term_id: uuid | null` (TERM, TERM_ORG), used by „Zapytaj nowego organizatora”
  - `counterpart_is_organizer: bool` (TERM_ORG, true for the asker)
  - `counterpart_name`, which is now also set for TERM_ORG. For the asker it is the organizer's Organization name, else their profile name.
- `ConversationResponse` gains `archive_after_days: int`.
- **New `InboxPage {items: InboxRowResponse[], next_cursor: str | null, archive_after_days: int}`.**
- `OpenItemConversationRequest {item_id, reservation_id?: uuid, proposal_id?: uuid}` (`extra="forbid"`; both set → 400 „Podaj tylko jedno: rezerwację albo propozycję.”).
- `OpenTermOrgConversationRequest {term_id, party_id?: uuid}`.
- `ReportRequest {reason: Literal[...], comment: str | None, also_block: StrictBool}`.
- `BlockedPartyResponse {party_id, name, created_at}`.
- Admin: `ChatReportResponse {id, reported_party_id, reported_name, reports_against_count, reason, reporter_name, comment, status, created_at, resolved_at, snapshot: [{body, created_at}]}`, `ChatReportList {items, counts: {new, resolved}}`, `ChatBanResponse {party_id, name, created_at, reason: str | null, reports_against_count}`.
- `AppSettingsResponse` / `AppSettingsUpdateRequest` gain `message_archive_days`.
- `TermAttendeeResponse` (groups) gains `has_account: bool`. `ChatReportCountResponse {new: int}`.

### API summary
| Method | Path | Auth (matrix row) | Success | Notable errors |
|--------|------|-------------------|---------|----------------|
| GET | `/api/conversations?view=&cursor=` | READ (53) | 200 `InboxPage` | 400 cursor |
| POST | `/api/conversations/item` (+ `reservation_id`/`proposal_id`) | EDIT (54) | 201/200 | 400 both, 404 (unknown, or not visible to a non-owner) before 403 not owner, 409 inactive / own item / ban / block |
| POST | `/api/conversations/term-org` | EDIT (54) | 201/200 (200 read-only on a deleted group) | 403 not organizer, 404 (also a deleted group with no thread), 409 (no organizer, self, not an active attendee, no account, ban, block), 429 |
| POST | `/api/conversations/{id}/reopen` | EDIT (54) | 200 `ConversationResponse` | 403, 404 |
| PUT / DELETE | `/api/conversations/{id}/block` | EDIT (93) | 204 | 403, 404, 409 „Blokować można tylko w rozmowach prywatnych.” |
| POST | `/api/conversations/{id}/report` | EDIT (54) | 201 `{id}` | 400 comment moderation/length, 403, 404, 409 (banned, 24 h, not 1:1), 503 moderation unavailable |
| GET | `/api/conversations/blocks` | READ (53) | 200 `BlockedPartyResponse[]` (newest first) | — |
| DELETE | `/api/conversations/blocks/{party_id}` | EDIT (93) | 204 | — |
| GET | `/api/admin/chat-reports?status=NEW\|RESOLVED` | ADMIN (94) | 200 `ChatReportList` | 400 status |
| GET | `/api/admin/chat-reports/count` | ADMIN (94) | 200 `ChatReportCountResponse` (one `count(*)` statement) | — |
| POST | `/api/admin/chat-reports/{id}/ban` · `/dismiss` | ADMIN (94) | 204 | 404, 409 resolved |
| GET | `/api/admin/chat-bans` | ADMIN (94) | 200 `ChatBanResponse[]` | — |
| DELETE | `/api/admin/chat-bans/{party_id}` | ADMIN (94) | 204 | — |
| GET / PUT | `/api/admin/settings` (+ `message_archive_days`) | ADMIN (83) | 200 | 400 range, 409 stale |

- **Router:** literal routes (`/blocks`, `/term-org`) are declared before `/{conversation_id}`. In the admin router, `/chat-reports/count` is declared before `/chat-reports/{id}/…`.
- **Matrix row 93:** `(_methods("PUT", "DELETE"), r"^/api/conversations(/.*)?$", ("EDIT",))`.
- **Matrix row 94:** `(None, r"^/api/admin/chat-(reports|bans)(/.*)?$", ("ADMIN",))`.
- Neither row accepts `mcp:*` scopes.

### Transactions and lock order
- **Send:** unchanged (conversation row `FOR UPDATE` then re-check). The new reasons are evaluated inside the re-check.
- **Report:**
  1. Load access, validate and trim the comment, then commit the read transaction.
  2. `check_text`, with no transaction open.
  3. Inside `mapped_transaction_conflicts`, lock the reporter Party `FOR NO KEY UPDATE` (this serialises the 24 h check).
  4. Re-check the ban and the 24 h window.
  5. Select the snapshot.
  6. Insert the report and, optionally, the block.
  7. `create_notifications` for the admin parties.
  8. Commit.
- **Admin ban:** inside `mapped_transaction_conflicts`, lock the report row `FOR UPDATE` → status not NEW → 409 → insert `chat_bans … ON CONFLICT (party_id) DO NOTHING` → UPDATE every NEW report of `reported_party_id` to BANNED (`resolved_at`, `resolved_by_party_id`) → commit. Dismiss locks the same report row and updates only that row.
- **Block, unblock and unban** are single idempotent statements. Reopen is one Core UPDATE.

### Notifications and e-mail
- `NotificationKind.CHAT_REPORTED`, one `NotificationEntry` per admin party, `topic_id = reported_party_id`, `link_path = "/admin/chat-reports"`.
- **The admin alert is a non-unsubscribable system mail (H1, user decision).** It does not go through `KIND_RULES`. That table, `CATEGORY_LABELS`, `CATEGORY_DEFAULTS`, `VISIBLE_CATEGORIES`, `links._TOKEN_CATEGORIES` and `EmailCategory` are all unchanged.
- **`email/models.py`:** `EmailTemplate.ADMIN_ALERT = "admin_alert"` (code-only).
- **`email/rules.py`:**
  - `CHAT_REPORT_KIND = "CHAT_REPORTED"`
  - `AlertRule(subject, cta_label)` and `ADMIN_ALERT_RULES = {CHAT_REPORT_KIND: AlertRule("Nowe zgłoszenie na czacie", "Zobacz zgłoszenia")}`
  - `chat_report_key(reported_party_id, admin_party_id, day)` → `chat_report:<reported>:<admin>:<day>`
  - `quiet_send_after(local_dt)`: returns `local_dt` outside quiet hours, else the next 07:00 Warsaw (the same date before 07:00, the next date from 22:00). It is a pure function.
- **`email/service.py::enqueue_notification_emails`** (the batch path `create_notifications` already uses):
  - For an item whose kind is in `ADMIN_ALERT_RULES`, it builds an admin-alert row: `stream = TRANSACTIONAL`, `category = NULL`, `template = ADMIN_ALERT`, `notification_id`/`notification_kind` set, `payload {message, link_path}`, `send_after = quiet_send_after(local_now)` (as naive UTC) and `expires_at = send_after + NOTIFICATION_TTL`.
  - The key is `chat_report_key(topic_id, party_id, want_match_day(local_now))`. The send-window day equals the day of `send_after`, so a 23:00 report (mailed at 07:00 the next day) and an 08:00 report the next morning share one key (L3).
  - These rows are gated only on `settings.email_enabled`, like `enqueue_transactional`. The other bell rows keep `_notifications_live()`. All rows still go out in one `ON CONFLICT (idempotency_key) DO NOTHING` insert.
  - `stage_notification_email` (the single-bell path) is not used for this kind.
- **Rendering (`rendering.py::render`):** a branch for `ADMIN_ALERT` takes the subject and CTA from `ADMIN_ALERT_RULES[kind]`. It never reads `CATEGORY_LABELS` or `_ACCOUNT_SUBJECTS`.
- **Templates:** new `templates/admin_alert.html.j2`/`.txt.j2` extend `base.*.j2` with `paragraphs = [message, „Ten mail dostają wszyscy administratorzy serwisu.”]` and `cta_url = link_url`. They never set `unsubscribe_url`, so the base footer („Wypisz się z tej kategorii”) is not rendered.
- **Sending (`sending.py`):**
  - `_context` gets an `ADMIN_ALERT` branch: `kind`, `message`, `link_path`, `link_url`, and no `unsubscribe_token`. Without it, the account-mail `else` branch would raise `KeyError('token')`.
  - `build_headers` therefore adds no `List-Unsubscribe*` / `List-Id` headers.
  - `_bind` handles these rows on its existing TRANSACTIONAL branch: an address is enough, with no preference, suppression, verification or cap check.
  - `_claim` picks up TRANSACTIONAL rows also during quiet hours, so the delay comes only from `send_after`.
- **Bells:** the reason labels for the bell (Polish) are kept in one dict in `app/messaging/application/safety.py`. The frontend `NotificationKind` union in `api/notifications.ts` gains `CHAT_REPORTED` (a definite change, L9).

### Frontend
- **`api/conversations.ts`:**
  - the new kinds, reasons and fields
  - `getConversations(view, cursor)` → `InboxPageResponse`
  - `getOrCreateItemConversation(itemId, counterpart?)`, `getOrCreateTermOrgConversation(termId, partyId?)`
  - `reopenConversation`, `blockCounterpart`, `unblockCounterpart`, `reportConversation`, `getChatBlocks`, `unblockParty`
- **`api/adminChat.ts`** (new): reports list, ban, dismiss, bans list, unban. **`api/settings.ts`** gains `message_archive_days`.
- **`ChatTarget`** becomes a discriminated union:
  - ITEM with optional `reservationId`/`proposalId`
  - `TERM_ORG` with optional `partyId`
  - GROUP, TERM and EVENT by id
- `GET_OR_CREATE` stays an exhaustive `Record<ConversationKind, …>`.
- **`useConversations(view)`** moves to `useInfiniteQuery`, keyed `[...CONVERSATIONS_KEY, username, view]`. It returns `{data (flattened pages), archiveAfterDays, hasMore, loadMore, loadingMore, loading, error, refetch}` and keeps the 20 s poll, which refetches every loaded page.
- **`hooks/useChatSafety.ts`** holds the block/unblock/report/reopen mutations and `useChatBlocks()`. They invalidate the conversation, `conversations`, `chat-blocks` and unread prefixes.
- **`hooks/useAdminChatReports.ts`** and **`useAdminChatBans.ts`**, with admin-only `enabled`. **`useAdminChatReportCount()`** (L10) reads `GET /api/admin/chat-reports/count` for the `Sidebar`/`MobileDrawer` counter. It is admin-only `enabled`, uses the default `staleTime` and `refetchInterval: 60_000`, and its key sits under the `admin-chat-reports` prefix, so ban/dismiss invalidation refreshes it. **`useAppSettings`** carries the new field.
- **`threadViewState.ts`** is unchanged in shape (`readOnly` carries the reason). ThreadPage is extended:
  - `HEADER_LINE` and `READ_ONLY_BANNER` become exhaustive over the new reasons, with the copy from the table under "Read-only resolution".
  - `CHAT_LABEL` excludes both 1:1 kinds.
  - `showSender` becomes `kind !== "ITEM" && kind !== "TERM_ORG"` (both 1:1 kinds hide sender names; L7).
  - `ThreadHeader` renders TERM_ORG like ITEM, with the „(organizator)” suffix when `counterpart_is_organizer`.
  - It shows `ThreadActionsMenu` for 1:1 kinds unless the reason is `BLOCKED` or `CHAT_BANNED`. The „Zablokuj” item is hidden when `BLOCKED_BY_ME`.
  - Banner actions: „Odblokuj” (unblock), „Wznów rozmowę” (reopen), „Zapytaj nowego organizatora” (`open({kind:"TERM_ORG", id: term_id})`, only when `counterpart_is_organizer`).
- **Menu and sheet accessibility** follows the standard: a `<button aria-haspopup="menu" aria-expanded>`, Esc closes, focus returns. The report sheet traps focus and registers with `useRegisterOpenSheet`. The inline error stays open on failure.
- **New panel routes:** `app/(public)/(panel)/messages/archive/page.tsx` and `messages/blocked/page.tsx`. They are static segments, so they win over `[conversationId]`, and they need no new reserved slug. `messagesPaths` gains `ARCHIVE_PATH`/`BLOCKED_PATH`.
- **New admin routes:** `app/admin/(shell)/chat-reports/page.tsx` and `chat-bans/page.tsx`, plus nav items in `Sidebar` and `MobileDrawer`.
- **Owner buttons (L6):**
  - `PartyReservationActions` gains the optional prop `ownerItemId?: string`. It shows the button when `ownerItemId` is set and `party.role === "GIVER"`. Only the `case "own"` site in `features/product/blocks/ItemPickupActions.tsx` passes it (`view` item id); the `"reserved"` site is unchanged.
  - `SwapProposalList` gains `itemId: string` and adds one button per proposal.
  - Both use `useOpenAndNavigate` (`{kind: "ITEM", id, reservationId | proposalId}`) and show an inline `role="alert"` on error.
- **Term buttons:**
  - `TermChats` adds „❓ Zapytaj organizatora” under the gate in requirement 8, and the pre-signup hint card in the non-attendee branch.
  - `TermAttendeeRow` adds „Napisz” (needs `termId`) only when `!attendee.is_organizer && !attendee.withdrawn && attendee.has_account`.
- `api/notifications.ts` `NotificationKind` gains `CHAT_REPORTED`.
- No change to `features/email/unsubscribeToken.ts`: admin alerts carry no token.

### Documentation
- `architecture.md`: add the chat safety, `TERM_ORG` and archive paragraph, plus the 0124–0125 runbook:
  - `pg_dump` first
  - backend before web
  - no image-only rollback past 0124
  - unguarded lossy `downgrade 0123` from the new image, dropping blocks, reports, bans, `TERM_ORG` threads, `reopened_at`, the setting, every `CHAT_REPORTED` bell and every `admin_alert` mail row, whatever its status
  - admin alerts are TRANSACTIONAL: only `EMAIL_ENABLED` stops them, and `EMAIL_NOTIFICATIONS_ENABLED=false` does not
- `INDEX.md`: summary line.

## Implementation Guidance

### Testing Approach
- 2–8 focused tests per implementation step group. Test verification runs only the new and changed tests, not the entire suite.
- **Backend** (pytest, real PostgreSQL, `count_queries`, exact key sets, `freeze_local_now`/backdating via `update(...).values(created_at=…)`):
  - `test_item_conversations.py`
    - owner via `reservation_id` reuses the reserver's thread
    - via `proposal_id`
    - non-owner 403 on a visible item; 404 on a PRIVATE item they cannot see (M1)
    - inactive 409
    - both ids 400
    - owner exempt from the limiter
    - owner without a counterparty still 409
  - new `test_term_org_conversations.py`
    - asker before RSVP 201
    - organizer 409
    - no organizer 409
    - private non-member 404
    - organizer opens with an attendee / with a non-attendee or withdrawn attendee 409 / with a guest profile without an account 409
    - organizer change → `ORGANIZER_CHANGED` + a new thread
    - soft-deleted group: the existing thread 200 read-only `GROUP_DELETED`, no thread → 404
    - inbox `TERM_ORG` row
  - new `test_chat_blocks.py`
    - block → `BLOCKED_BY_ME`/`BLOCKED` and send 409
    - a new 1:1 open across the block 409
    - list and unblock by party
    - group chat and reservations unaffected
  - new `test_chat_reports.py`
    - snapshot ≤ 20 of the reported person's messages only
    - 24 h 409
    - banned reporter 409
    - `also_block`
    - a bell for each ADMIN + one queued mail per reported person per day (two reports → one row; a 23:00 report and an 08:00 report the next morning → one row, `send_after` 07:00)
    - comment moderation 400; moderation unavailable 503
    - not 1:1 409
    - a `BLOCKED` caller can still report 201
    - `count` endpoint returns the NEW count
  - email tests (H1, a rendering and send test, not only a queue test):
    - `test_email_rendering.py`: `render(ADMIN_ALERT, …)` gives the subject „Nowe zgłoszenie na czacie”, the CTA „Zobacz zgłoszenia” and the message, with no „Wypisz się” or unsubscribe URL in either part
    - `test_email_sending.py`: an admin-alert row is sent by `run_send_batch` with a fake sender during quiet hours once `send_after` has passed. The admin has an `ALL=false` preference row, and the mail still goes out. The outgoing headers have no `List-Unsubscribe`, and the row ends SENT.
    - `test_email_enqueue.py`: `quiet_send_after` and the key at 21:59 / 22:00 / 06:59 / 07:00 (`freeze_local_now`); admin-alert rows are written with `EMAIL_NOTIFICATIONS_ENABLED=false` and not with `EMAIL_ENABLED=false`
  - new `test_chat_bans_admin.py`
    - ban resolves all NEW, dismiss, resolved 409
    - banned cannot send in GROUP/TERM or create, but can read
    - unban
    - non-admin 403
  - new `test_conversation_archive.py`
    - archived after N days: out of active and unread, in archived, send 409
    - reopen via open and via `/reopen`
    - a setting change applies at once
    - cursor pages + invalid cursor 400; a reopened thread with no new message sorts first in „Aktywne”
    - `/reopen` on a non-archived thread → 200, unchanged
    - statement count constant
  - updated `test_conversation_inbox.py`, `test_messaging_repository.py` (paged shape, counts), `test_app_settings_api.py` (`SETTINGS_KEYS`, range 400, compare-first 409), `test_authorization_matrix.py` (rows 93–94), the attendee-list exact key-set assertion (`has_account`)
  - migration tests `test_chat_safety_migration.py` (0124; a SENT `admin_alert` row and a bell are gone after the downgrade) and `test_conversation_archive_migration.py` (0125): downgrade, then upgrade to head, deleted rows asserted
- **Frontend** (Vitest + Testing Library, `renderWithRoute`, `createQueryWrapper`, typed fixtures):
  - `threadViewState.test.ts`: `it.each` rows for the new reasons
  - `ThreadPage.test.tsx`: menu visibility per reason, block confirm, report sheet submit/error, banners and their actions
  - `InboxPage.test.tsx`: tabs, „PYTANIE”, „Pokaż więcej”, archive intro
  - `useConversations` / `useOpenConversation`: infinite pages, counterpart params, `TERM_ORG`
  - `ThreadPage.test.tsx` also covers the header lines per reason and no sender names in TERM_ORG
  - `ItemDetailPage.test.tsx`: the existing test at line ~1050 („own: … no reserve or chat”) has no reservation or proposals and stays as it is (L11). New tests with typed fixtures (an owner with a GIVER `party_reservation`; an owner with proposals) assert „💬 Napisz do odbiorcy” and „💬 Napisz” per proposal, and that the `"reserved"` viewer gets no „Napisz do odbiorcy”.
  - `TermPage.test.tsx` chat table: the „Zapytaj organizatora” rows
  - `TermAttendeesPage.test.tsx`: „Napisz” on an active row with an account; none on the organizer's row, a withdrawn row or a guest row
  - `Sidebar`/`MobileDrawer` counter from the count hook
  - `SettingsPage.test.tsx`: archive field validation and payload
  - `AccountView` „Wiadomości” section
  - new `BlockedPeoplePage`, `ChatReportsPage`, `ChatBansPage` tests
  - `ssrSafety.test.tsx` if new panel views render logged-in chrome

### Standards Compliance
- `standards/backend/models.md`: `BaseEntity`, named constraints, plain FK id columns with no `relationship()`, string-backed enums, naive UTC timestamps, and every item path through `can_view_item` first, so hidden items answer 404 before 403 (the owner path, M1).
- `standards/backend/migrations.md`: tables and columns in separate revisions, `lock_timeout`, reverse-order downgrades, a downgrade-then-upgrade test per revision.
- `standards/backend/queries.md`: Party locks `FOR NO KEY UPDATE`, batched lookups, constant statement counts.
- `standards/backend/security.md`: one matrix row per route family, tested, verified first-match-wins.
- `standards/backend/api.md`: plural nouns, limited nesting.
- `standards/global/error-handling.md`: `mapped_transaction_conflicts` (409 on 40P01/40001), Polish messages.
- `standards/backend/time.md`: naive UTC for archive math via `datetime.utcnow()`; the Warsaw day for the mail key via `clock.local_now()`.
- `standards/global/validation.md`: the numeric text input with `inputMode="numeric"`, a shared parser, `aria-invalid`/`aria-describedby`, and server-side range enforcement.
- `standards/frontend/components.md`: thin route files, feature code in `features/`, routing through the facade, a view state switched on `view.kind`.
- `standards/frontend/accessibility.md`: ModalSheet focus trap, `ConfirmDeleteDialog`, `useRegisterOpenSheet`, menu keyboard support.
- `standards/frontend/data-fetching.md`: hooks in `src/hooks/`, prefix keys, `await invalidateQueries`, stable empty fallbacks.
- `standards/testing/*`: 2–8 tests per feature, exact key sets, typed fixtures, no `as` casts.
- `standards/global/minimal-implementation.md`: no new module, no job, no direct-ban endpoint, no pagination on admin lists.

## Out of Scope
- Blocking in group chats, and reporting individual messages in GROUP/TERM/EVENT chats (no sender id is added to `MessageResponse`).
- `ensure_no_contact_info` on messages; a distributed rate limiter.
- „Napisz” in „Moje rzeczy” or other lists. Notification deep links into threads.
- Hiding a banned account's old messages; a direct admin ban without a report; bans that expire.
- A scheduled archive job or archive deletion; an "off" value for archiving.
- Pagination of the admin reports and bans lists.
- An e-mail preference or unsubscribe for admin alerts (they are always on, by user decision).

## Success Criteria
- An owner with an open reservation or a PROPOSED proposal reaches the same thread the counterparty sees, in one click from the item page.
- A logged-in non-organizer can message the organizer of a visible term before signing up. The organizer can message any attendee from the list. A change of organizer turns the old thread read-only and lets the asker open a new one.
- In 1:1 chats, a block stops the blocked person from writing to or opening chats with the blocker, and is reversible from both the thread and `/messages/blocked`. Every report reaches every admin as a bell, and at most as one mail per reported person per admin per day. A ban stops all writing and all chat creation for that account, and can be lifted from the bans list.
- Conversations quiet for N days (admin-set 7–365) leave the active inbox and the unread badge immediately when N changes. They are readable in the archive and writable again after any open or „Wznów rozmowę”.
- The inbox loads 20 conversations per page, with a constant number of SQL statements whatever the row count.
- All the listed backend and frontend tests pass. mypy, ruff, eslint and `tsc` add no new issues beyond the recorded baselines.
- An admin-alert mail renders and sends with no unsubscribe link or header, and never touches `email_preferences`.

## Audit resolution
Resolutions of the findings in `verification/spec-audit.md`.

| ID | Resolution |
|----|------------|
| H1 | User decision: admin alerts cannot be unsubscribed from. There is no `EmailCategory.ADMIN_ALERTS`. The mail is a TRANSACTIONAL row (`category NULL`) with a new code-only `EmailTemplate.ADMIN_ALERT` and its own templates: no footer, token, `List-Unsubscribe` or preference row. `CATEGORY_LABELS`, `_TOKEN_CATEGORIES`, `ck_email_preferences_category` and `unsubscribeToken.ts` are untouched, and the `_context`/`render` branches are specified. A rendering test and a send test have been added. |
| M1 | Owner path: unknown → 404; a non-owner gets 404 when the item is deleted or `can_view_item` is false, else 403. |
| M2 | User decision: „Napisz” only for active attendees with an account. `TermAttendeeResponse.has_account` is new, and the server also answers 409 for withdrawn or account-less parties. |
| M3 | User sign-off: `POST /api/conversations/{id}/reopen` stays, recorded as an accepted decision. It is a no-op (200, unchanged) when not archived and safe under concurrent calls. |
| L1 | Explicit exports: `get_swap_proposal` through `groups/service.py` + the messaging `groups_acl`; `get_reservation` through the messaging `inventory_acl`. |
| L2 | The risk is corrected: rows can be skipped, never duplicated, and the poll recovers them. Both views sort by `greatest(last_message_at, reopened_at)`, so a reopened thread comes first. |
| L3 | The key uses the send-window day (`want_match_day`), and quiet-hour reports get `send_after` = the next 07:00. The key's day is therefore the day the mail goes out. |
| L4 | TERM_ORG on a soft-deleted group: the existing thread → 200 read-only `GROUP_DELETED`, none → 404. This is consistent with TERM. |
| L5 | The 0124 downgrade deletes every `admin_alert` mail row in any status, plus every `CHAT_REPORTED` bell. The migration test asserts it. |
| L6 | `PartyReservationActions` gets the optional `ownerItemId` prop, passed only from the `"own"` case of `ItemPickupActions`. `SwapProposalList` gets `itemId`. |
| L7 | `showSender` excludes TERM_ORG. A full copy table covers the 409, header line and banner for every reason. A `BLOCKED` caller may report (harmless). |
| L8 | Report errors include 503 (moderation unavailable). `TextField.CHAT_REPORT_COMMENT` gets its `MESSAGES` entry. |
| L9 | `CHAT_REPORTED` is added to the frontend `NotificationKind`, as a definite change. |
| L10 | The nav counter uses `GET /api/admin/chat-reports/count` (one statement) via `useAdminChatReportCount`, with a 60 s refetch, instead of the list. |
| L11 | `ItemDetailPage.test.tsx:1050` stays. The owner buttons get new fixtures and tests. |
