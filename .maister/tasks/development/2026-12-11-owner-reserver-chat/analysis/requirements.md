# Requirements

## TL;DR
Four chat improvements:
1. The item owner can message the reserver and swap proposers.
2. A private 1:1 "pytanie o termin" chat with the organizer, available before RSVP; the organizer can also start one from the attendee list.
3. A personal block in 1:1 chats, a report to admin with a message snapshot, and an admin global chat ban with lists and alerts.
4. A read-only archive after N days (admin setting 7–365, default 90), computed on read and reopened by chat buttons, with a paginated inbox/archive and a new /account "Wiadomości" section.

## Key Decisions
- Every decision is listed in analysis/clarifications.md, analysis/scope-clarifications.md and analysis/technical-clarifications.md. Those files are binding.
- The mockups in analysis/design-context/ (INDEX.md) are binding for layout and copy.

## Initial description (user, Polish)
1) Właściciel nie ma czatu do osoby, która zarezerwowała rzecz — dostaje info „user XXX zarezerwował”, ale nie ma kontaktu z odbiorcą (odwrotny kierunek działa przez „Napisz do właściciela”).
2) Czat do właściciela terminu przed rezerwacją — trzeba się najpierw zapisać, żeby się odezwać; user chce dopytać o szczegóły.
3) Możliwość zablokowania konta — natarczywy user / bot; blokować na czacie i wysyłać do admina.
4) Archiwizacja wiadomości — liczba dni ustawiana w ustawieniach admina.

## Functional requirements
### 1. Owner → counterparty (ITEM)
- On the item page the owner (GIVER) sees "💬 Napisz do odbiorcy" in PartyReservationActions while a reservation is active. Every PROPOSED swap proposal row in SwapProposalList gets "💬 Napisz".
- The server opens or reuses the ITEM thread keyed (item, asker = counterparty, owner = me). It resolves the counterparty from `reservation_id` or `proposal_id`; the client never sends a party id. Allowed only for the item's owner with an active reservation or a PROPOSED proposal on that item. Owner-initiated opens are not limited by the new-ITEM-thread limiter.
- Owner-side ItemChatButton stays hidden.

### 2. Pre-RSVP organizer chat (new kind, e.g. TERM_ORG, ≤10 chars)
- A private 1:1 chat keyed (term_id, asker, owner = organizer at open time) with a partial unique index.
- Logged-in non-organizers who can see the term get "❓ Zapytaj organizatora" (before and after signup). It is hidden when the group has no active organizer.
- The organizer gets "Napisz" per row on TermAttendeesPage, which opens the same kind with asker = that attendee.
- When the organizer changes, the old thread becomes read-only ("Organizator się zmienił"), and "Zapytaj organizatora" opens a new thread with the new organizer.
- The shared TERM chat is unchanged. The inbox chip is "PYTANIE".

### 3. Block, report, ban
- A "⋯" menu appears only in 1:1 thread headers (ITEM, TERM_ORG): "🚫 Zablokuj {name}" (ConfirmDeleteDialog, danger) and "⚑ Zgłoś do administratora" (ModalSheet: reason NATARCZYWY / BOT / SPAM, optional comment via check_text, "Zablokuj też tę osobę" checkbox checked by default).
- A personal block is one-directional and chat-only. The blocked person cannot write in any 1:1 chat with the blocker and cannot open new 1:1 chats with them. Both sides see the thread read-only: the blocker sees "Zablokowałeś(aś) tę osobę. Odblokuj", the blocked person sees the neutral "Nie możesz już pisać w tej rozmowie." Reservations and proposals are not affected.
- /account → Wiadomości → "Zablokowane osoby" lists blocks with "Odblokuj".
- A report stores a snapshot of the reported person's last ~20 messages in that conversation, plus the reason, comment, reporter and conversation. Limits: one report per reporter→reported per 24 h, and banned accounts cannot report.
- Admin is alerted through a nav counter "Zgłoszenia (N)" (new reports), a bell notification for every ADMIN, and an e-mail through the outbox (≤1 per reported person per day).
- Admin "Zgłoszenia" queue (Nowe / Rozpatrzone): "Zablokuj na czacie" (creates a chat ban and resolves the report) or "Odrzuć".
- Admin "Zablokowane konta" list with "Odblokuj". A chat ban means the account cannot write anywhere (group chats included) or open new chats. It can still read, and its old messages remain. The banned account sees "Twoje konto ma zablokowaną możliwość pisania na czacie."

### 4. Archive and pagination
- `app_settings.message_archive_days` (default 90, CHECK 7–365), set in /admin/settings ("Archiwizuj rozmowy po (dniach bez wiadomości)", numeric text input per the validation standard).
- Computed archive applies to all kinds. Archived conversations are read-only (ReadOnlyReason ARCHIVED), are excluded from the inbox "Aktywne" and from the unread badge, and are listed in "Archiwum".
- Any chat open button (all kinds), and "Wznów rozmowę" in the archived thread, reopens the conversation by setting `reopened_at`.
- The inbox and archive API is cursor-paginated (N conversations per page, "Pokaż więcej") instead of loading everything.
- A new "Wiadomości" section in /account (features/account/AccountView.tsx) contains Wiadomości, Archiwum and Zablokowane osoby.

## Reusability
- Backend:
  - messaging access/read-only reasons (`access.py`)
  - `_insert_or_reselect`
  - scene blocking (`scenes/service.py set_user_scene_blocked`, admin router)
  - app_settings update flow (`settings/service.py`) with a named CHECK (template 0119)
  - notifications via ACL bridges
  - e-mail outbox `rules.KIND_RULES`
  - `check_text`
- Frontend:
  - ThreadPage maps
  - `useOpenConversation` GET_OR_CREATE
  - ConfirmDeleteDialog
  - ModalSheet
  - UserScenesPage/AdminTable
  - SettingsPage fieldset
  - PointsConfigPage numeric input

## Scope boundaries
- In scope: the 4 parts above, a paginated inbox, the /account section, admin reports/bans pages and the archive setting.
- Out of scope:
  - blocking in group chats
  - per-message reporting in group chats
  - ensure_no_contact_info on messages
  - a distributed rate limiter
  - "Napisz" in "Moje rzeczy"
  - hiding old messages of banned accounts

## Technical considerations
- Next migration 0124, next matrix row 93. Demo data, no back-compat needed. Schema revision(s) for new tables must be separate from column additions; add a migration test for each.
- New kind and read-only reasons must be added to every kind switch on both stacks.
- Pinned tests that change: ItemDetailPage.test.tsx:1050, the TermPage.test.tsx chat table, SETTINGS_KEYS, test_authorization_matrix.py.
