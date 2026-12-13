# Technical Clarifications (Phase 5A)

## TL;DR
The archive is computed on every read, not by a scheduled job. Admin report e-mails go through the existing e-mail outbox. Owner chat buttons appear only on the item page. Reporting is abuse-limited.

## Key Decisions
- Archive is computed on read. A conversation is archived when `greatest(last_message_at, reopened_at, created_at) < now − app_settings.message_archive_days`. There is no background job. A change of N applies immediately. Every open/get-or-create call, and the in-thread "Wznów rozmowę" button (which uses the same open call), sets `reopened_at = now`, so the conversation is writable and back in "Aktywne" for every participant. A new message then refreshes `last_message_at`. The user confirmed "liczone na bieżąco" and declined other archive semantics.
- Admin e-mail about a new report goes through the existing `email_messages` outbox. One notification (bell) plus one mail go to every ADMIN account, with at most one mail per reported person per Warsaw day (idempotency key). Quiet hours, caps and preferences apply as for other notification mail.
- "Napisz do odbiorcy" / "Napisz" per proposal appears only on the item page, not in "Moje rzeczy".
- A chat-banned account cannot file reports. A reporter may report a given person at most once per 24 h (409 with a Polish message).
