# Scope Clarifications (Phase 2 decision gate)

## TL;DR
- Reports carry a snapshot of the reported person's last ~20 messages from that chat.
- Every conversation (1:1 and group/term/event) is archived read-only after N days without messages. "Napisz"/"Zapytaj"/chat buttons restore any of them.
- The inbox and archive lists are paginated, loading N conversations at a time.
- Personal blocks are chat-only and show a neutral message. Admin global chat bans have their own list.
- A pre-RSVP organizer chat becomes read-only when the organizer changes. The organizer can also start a private chat from the attendee list.
- Admins are alerted by a menu counter, a bell and an e-mail. Block and report are available in 1:1 chats only.

## Key Decisions
- C1 report-evidence: A — the report stores a copy of ~20 of the reported person's last messages from that conversation; the admin sees only those plus the reason and comment.
- C2 archive-reopen: A — clicking "Napisz"/"Zapytaj" (the open/get-or-create path) restores an archived chat and it becomes writable again; the N-day clock restarts.
- C3 archive-group-chats: user chose "Wszystkie na stałe", then clarified: ALL conversation kinds are archived after N days, and clicking the chat button reopens ANY kind (also GROUP/TERM/EVENT from the group/term/event page). In addition: do not load all conversations/messages at once — paginate the API (inbox and archive load N conversations per page, cursor or page based).
- I1 block-vs-reservations: A — a personal block affects chat only, not reservations or proposals.
- I2 block-visibility: A — the blocked person sees the neutral "Nie możesz już pisać w tej rozmowie". The blocker sees "Zablokowałeś tę osobę — Odblokuj". The chat is read-only for both.
- I3 global-ban-scope: A — a banned account cannot write anywhere (group chats included) or start chats, and can still read. Old messages stay. The admin lifts bans from a "Zablokowane konta" list.
- I4 term-org-organizer-change: A — the old chat turns read-only ("Organizator się zmienił"), and "Zapytaj organizatora" opens a new chat with the new organizer.
- I4b: YES — the organizer may start a private chat with an attendee: a "Napisz" button per row on the attendee list (TermAttendeesPage), the same TERM_ORG 1:1 kind keyed (term, asker = attendee, owner = organizer).
- I5 admin-report-alert: C — an admin menu counter "Zgłoszenia (N)", a bell notification for every admin, and an e-mail to admins.
- I6: block and report only in 1:1 chats (the "⋯" menu in the thread header). Defaults: archive after 90 days, settable 7–365; unread messages in archived chats do not count toward the badge.

## Scope expansions accepted
- A "Zablokowane osoby" list (unblock) in the new /account "Wiadomości" section, next to "Archiwum".
- An admin "Zablokowane konta" ban list plus a reports queue.
- Paginated inbox and archive API.
