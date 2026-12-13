# Implementation Plan: Chat improvements — owner→reserver chat, pre-RSVP organizer chat, block/report/ban, archive

## TL;DR
14 task groups, 94 steps, ~81 focused tests plus up to 10 gap tests. Backend first: the data layer (migrations 0124–0125 + models), then three independent groups (admin setting, admin-alert e-mail, messaging core: access/archive/paged inbox/reopen), then the open paths (ITEM owner + TERM_ORG), user safety (block/report) and admin moderation, which serialise because they share `app/messaging/router.py`/`schemas.py`.
Frontend starts with one API + hooks group, then four independent UI groups (thread page, inbox/account, entry-point buttons, admin pages), each bound to its mockups. Documentation runs beside the frontend API group; the last group reviews test gaps and runs the full suites against the recorded baselines.

## Key Decisions
- **Backend messaging work is split by use case but kept sequential** (core → open paths → block/report → admin) — every one of them edits `app/messaging/router.py` and `schemas.py`, so parallel groups would conflict; the split keeps each group to one subagent's size.
- **The admin setting API, the admin-alert e-mail path and the messaging core run in parallel** after the data layer — they touch disjoint files (`app/settings/*`, `app/email/*`, `app/messaging/*`).
- **The frontend API/hooks layer is its own group** so the four UI groups that follow edit disjoint files and can run together.
- **`settings_acl.py` lives in the messaging core group**, not the settings group: the archive predicate is its only reader, and the column itself comes from the data layer.
- **`has_account` on `TermAttendeeResponse` is built with the TERM_ORG open path** (same group), because the organizer-side 409 and the attendee-list flag share the same `has_account` lookup.
- **No commit, push or PR steps** — the user forbids commits without asking; the workflow's own verification and finalization phases follow this plan.

## Open Questions / Risks
- **Exhaustive switches break between groups.** Adding `ConversationKind.TERM_ORG`/new `ReadOnlyReason` values in Group 1/Group 4 makes mypy flag `inbox._to_row`, `_audience_filter`, `access.py` until Group 4 handles them; on the frontend `tsc` flags `KIND_CHIP`, `LeadingVisual`, `CHAT_LABEL`, `HEADER_LINE`, `READ_ONLY_BANNER`, `GET_OR_CREATE` until Groups 9–11 land. Group 8 adds minimal exhaustive entries so `tsc` stays green between groups; Groups 9/10 replace them with the final copy.
- **Pinned statement counts change by a constant** (inbox +3, unread +1). `test_conversation_inbox.py`/`test_messaging_repository.py` must be updated, not loosened.
- **Backend tests need Docker** (testcontainers). A group whose tests cannot run must report it rather than mark the step done.
- **Baselines must not grow:** mypy 15, ruff 28, eslint 39, 1 stale backend test.
- **Admin-alert mail ignores `EMAIL_NOTIFICATIONS_ENABLED`** (accepted in the spec); the runbook in Group 13 must say so. Configuration checks are presence-only — never print secret values.

## Overview
Total Steps: 94
Task Groups: 14 (13 implementation + 1 test review)
Expected Tests: ~81 from implementation groups (2–8 each) + up to 10 gap tests (~81–91 total)

## Implementation Steps

### Task Group 1: Database Layer (migrations 0124–0125 + models)
**Dependencies:** None
**Files to Modify:** src/backend/alembic/versions/0124_chat_safety_tables.py, src/backend/alembic/versions/0125_conversation_archive_term_org.py, src/backend/app/messaging/models.py, src/backend/app/settings/models.py, src/backend/app/notifications/models.py, src/backend/app/email/models.py, src/backend/tests/test_chat_safety_migration.py, src/backend/tests/test_conversation_archive_migration.py
**Estimated Steps:** 7

- [x] 1.0 Complete database layer
  - [x] 1.1 Write 4 focused migration tests
    - `test_chat_safety_migration.py`: downgrade to 0123 removes `party_blocks`/`chat_reports`/`chat_bans`, a `CHAT_REPORTED` bell and a SENT `admin_alert` `email_messages` row; `upgrade head` restores the tables (restore head + `engine.dispose()` in `finally`)
    - `test_conversation_archive_migration.py`: downgrade to 0124 deletes TERM_ORG conversations (messages/reads cascade, report `conversation_id` set NULL) and drops `reopened_at`/`message_archive_days`; upgrade restores default 90; CHECK rejects 6 and 366
  - [x] 1.2 Write `0124_chat_safety_tables.py` (template `0119_user_scene_library.py`)
    - `party_blocks` (`blocker_party_id`, `blocked_party_id`, `uq_party_blocks_blocker_party_id_blocked_party_id`, `ck_party_blocks_not_self`, `ix_party_blocks_blocked_party_id`)
    - `chat_reports` (reporter/reported FKs, `conversation_id` ON DELETE SET NULL, `reason` VARCHAR(20) + `ck_chat_reports_reason`, `comment` VARCHAR(500), `snapshot` JSONB NOT NULL, `status` VARCHAR(10) default NEW + `ck_chat_reports_status`, `resolved_at`, `resolved_by_party_id`, `ck_chat_reports_resolved`, `ck_chat_reports_not_self`, the three indexes)
    - `chat_bans` (`party_id`, `report_id` ON DELETE SET NULL, `created_by_party_id`, `uq_chat_bans_party_id`)
    - `BaseEntity` columns, `pk_`/`fk_` names, parties FKs with no ON DELETE action
  - [x] 1.3 Write the 0124 downgrade: delete every `CHAT_REPORTED` notification, then every `email_messages` row with `template = 'admin_alert'` in any status, then drop `chat_bans` → `chat_reports` → `party_blocks`
  - [x] 1.4 Write `0125_conversation_archive_term_org.py` with `SET LOCAL lock_timeout = '5s'`
    - `conversations.reopened_at` TIMESTAMP NULL
    - `app_settings.message_archive_days` INTEGER NOT NULL server default 90 + `ck_app_settings_message_archive_days_range` (7–365)
    - partial unique index `uq_conversations_term_id_asker_party_id_owner_party_id` WHERE `kind = 'TERM_ORG'` (not CONCURRENTLY)
    - downgrade: delete TERM_ORG conversations, drop index, CHECK, both columns
  - [x] 1.5 Add ORM models and enum values
    - `app/messaging/models.py`: `PartyBlock`, `ChatReport`, `ChatBan` (plain FK ids, no `relationship()`, string-backed `ChatReportReason`/`ChatReportStatus`), `Conversation.reopened_at`, `ConversationKind.TERM_ORG`
    - `app/settings/models.py`: `AppSettings.message_archive_days`
    - `app/notifications/models.py`: `NotificationKind.CHAT_REPORTED`; `app/email/models.py`: `EmailTemplate.ADMIN_ALERT = "admin_alert"`
  - [x] 1.6 Run `uv run --no-sync python -m mypy app` and confirm the only new errors are the exhaustive-switch gaps Group 4 closes (record them in the work log)
  - [x] 1.7 Ensure the 4 migration tests pass (run only these two files)

**Acceptance Criteria:**
- The 4 migration tests pass; `alembic upgrade head` reaches 0125
- Constraint and index names match the spec exactly
- Downgrades leave no `admin_alert` or `CHAT_REPORTED` rows behind

### Task Group 2: Admin Settings API (`message_archive_days`)
**Dependencies:** 1
**Files to Modify:** src/backend/app/settings/schemas.py, src/backend/app/settings/service.py, src/backend/tests/test_app_settings_api.py
**Estimated Steps:** 4

- [x] 2.0 Complete admin settings field
  - [x] 2.1 Write 3 focused tests in `test_app_settings_api.py`
    - `SETTINGS_KEYS` exact key set includes `message_archive_days` (default 90)
    - PUT with 6 / 366 → 400 „Liczba dni do archiwizacji musi być od 7 do 365.”; 30 → 200 and persisted
    - stale `updated_at` with an out-of-range value → 409 (compare before validate)
  - [x] 2.2 Add `message_archive_days: StrictInt` to `AppSettingsResponse` and `AppSettingsUpdateRequest`
  - [x] 2.3 Extend `update_settings`: lock → `updated_at` compare (409) → range check (Polish 400, wording style of `app/plans/service.py`) → write
  - [x] 2.4 Ensure the 3 settings tests pass (run only `test_app_settings_api.py`)

**Acceptance Criteria:**
- The 3 tests pass; full replace semantics unchanged for the other fields
- Server-side 7–365 enforced in both the API and the DB CHECK

### Task Group 3: Admin-Alert E-mail Path
**Dependencies:** 1
**Files to Modify:** src/backend/app/email/rules.py, src/backend/app/email/service.py, src/backend/app/email/rendering.py, src/backend/app/email/sending.py, src/backend/app/email/templates/admin_alert.html.j2, src/backend/app/email/templates/admin_alert.txt.j2, src/backend/tests/test_email_rendering.py, src/backend/tests/test_email_sending.py, src/backend/tests/test_email_enqueue.py
**Estimated Steps:** 7

- [x] 3.0 Complete admin-alert mail
  - [x] 3.1 Write 6 focused tests
    - `test_email_enqueue.py`: `quiet_send_after` + `chat_report_key` day at 21:59 / 22:00 / 06:59 / 07:00 (`freeze_local_now`); admin-alert rows written with `EMAIL_NOTIFICATIONS_ENABLED=false`, none with `EMAIL_ENABLED=false`; two items for the same reported person and admin on one send-window day → one row (23:00 and next-day 08:00 share the key, `send_after` 07:00)
    - `test_email_rendering.py`: `render(ADMIN_ALERT, …)` subject „Nowe zgłoszenie na czacie”, CTA „Zobacz zgłoszenia”, the message and „Ten mail dostają wszyscy administratorzy serwisu.”; no „Wypisz się” and no unsubscribe URL in HTML or text
    - `test_email_sending.py`: during quiet hours, an admin-alert row whose `send_after` has passed is sent by `run_send_batch` with a fake sender although the admin has an `ALL=false` preference; no `List-Unsubscribe`/`List-Id` header; row ends SENT
  - [x] 3.2 Add to `rules.py`: `CHAT_REPORT_KIND`, `AlertRule(subject, cta_label)`, `ADMIN_ALERT_RULES`, `chat_report_key(reported, admin, day)`, pure `quiet_send_after(local_dt)` (same day 07:00 before 07:00, next day 07:00 from 22:00)
  - [x] 3.3 Extend `service.enqueue_notification_emails`: kinds in `ADMIN_ALERT_RULES` build TRANSACTIONAL rows (`category NULL`, `template ADMIN_ALERT`, `notification_id`/`notification_kind`, payload `{message, link_path}`, `send_after` naive UTC, `expires_at = send_after + NOTIFICATION_TTL`, key from `want_match_day(local_now)`), gated only on `email_enabled`; other rows keep `_notifications_live()`; one `ON CONFLICT DO NOTHING` insert
  - [x] 3.4 Add the `ADMIN_ALERT` branch to `rendering.render` (subject/CTA from `ADMIN_ALERT_RULES[kind]`, never `CATEGORY_LABELS`/`_ACCOUNT_SUBJECTS`)
  - [x] 3.5 Create `templates/admin_alert.html.j2`/`.txt.j2` extending `base.*.j2` with the two paragraphs and `cta_url`, never setting `unsubscribe_url`
  - [x] 3.6 Add the `ADMIN_ALERT` branch to `sending._context` (`kind`, `message`, `link_path`, `link_url`, no token); confirm `_bind`'s TRANSACTIONAL branch and `_claim` need no change
  - [x] 3.7 Ensure the 6 e-mail tests pass (run only the three touched test files' new tests)

**Acceptance Criteria:**
- The 6 tests pass; `CATEGORY_LABELS`, `KIND_RULES`, `links._TOKEN_CATEGORIES`, `EmailCategory` unchanged
- No `app.email` import added outside the existing ACL path (boundary tests unchanged)

### Task Group 4: Messaging Core — read-only reasons, archive, paged inbox, reopen
**Dependencies:** 1
**Files to Modify:** src/backend/app/messaging/application/access.py, src/backend/app/messaging/application/inbox.py, src/backend/app/messaging/application/messages.py, src/backend/app/messaging/application/read_markers.py, src/backend/app/messaging/application/conversations.py, src/backend/app/messaging/infrastructure/repository.py, src/backend/app/messaging/infrastructure/settings_acl.py, src/backend/app/messaging/schemas.py, src/backend/app/messaging/router.py, src/backend/app/messaging/service.py, src/backend/tests/test_conversation_archive.py, src/backend/tests/test_conversation_inbox.py, src/backend/tests/test_messaging_repository.py
**Estimated Steps:** 9

- [x] 4.0 Complete messaging core
  - [x] 4.1 Write 8 focused tests in new `test_conversation_archive.py` (plus count updates)
    - backdated thread (`update(...).values(last_message_at=…, created_at=…)`) is out of `view=active` and the unread sum, in `view=archived`, send → 409 „Rozmowa jest w archiwum — wznów ją, aby napisać.”, GET reason `ARCHIVED`, mark-read still works
    - `POST /{id}/reopen` → writable, sorts first in active before any new message; on a non-archived thread → 200 unchanged
    - reopen via an existing open call (GROUP/ITEM get-or-create) sets `reopened_at`
    - changing `message_archive_days` applies on the next read
    - cursor pages of 20 + `next_cursor` null on the last page; invalid cursor → 400 „Nieprawidłowy kursor listy rozmów.”
    - a banned caller (row inserted directly in `chat_bans`) sees `CHAT_BANNED` and send 409 in a GROUP chat
    - statement count constant in row count (update the pinned numbers in `test_conversation_inbox.py`/`test_messaging_repository.py`: inbox +3, unread +1)
  - [x] 4.2 Create `infrastructure/settings_acl.py` (Core table read of `app_settings.message_archive_days`, template `app/scenes/infrastructure/settings_acl.py`)
  - [x] 4.3 Repository additions: `is_party_banned`, `block_direction(me, other)`, `block_directions(me, others)`, `insert_block … ON CONFLICT DO NOTHING`, `delete_block`, `reopen` (Core UPDATE of `reopened_at` + `updated_at`, pattern `bump_last_message_at`)
  - [x] 4.4 Rewrite `access.read_only_reason` as one pure function with the fixed order `CHAT_BANNED → GROUP_DELETED → GROUP_PUBLIC → ORGANIZER_CHANGED → BLOCKED_BY_ME → BLOCKED → ARCHIVED`; feed it from `resolve_access` (ban, block direction, current organizer for TERM_ORG, timestamps, cutoff); TERM_ORG access = asker or owner; EVENT/ITEM may now be read-only
  - [x] 4.5 Extend `messages._READ_ONLY_MESSAGES` with the five new 409 texts from the spec copy table (send re-check unchanged in shape)
  - [x] 4.6 Add the shared reopen helper in `conversations.py` (reopen only when the reason is `ARCHIVED`) and call it from every existing open/get-or-create path; add `POST /api/conversations/{id}/reopen` (kind-agnostic, 200 `ConversationResponse`, idempotent)
  - [x] 4.7 Paginate the inbox: `_audience_filter` gains `kind IN (ITEM, TERM_ORG)`; archive predicate `greatest(last_message_at, reopened_at, created_at) < cutoff` (negated for active, used by `sum_unread`); keyset on `activity_at = greatest(last_message_at, reopened_at)`, `id` DESC, `INBOX_PAGE_SIZE + 1`; opaque cursor encode/decode; batched ban + block lookups for the page; `_load_labels`/`_to_row` handle TERM_ORG (group name, `term_occurs_on`, `counterpart_name`, `counterpart_is_organizer`); remove `INBOX_LIMIT`
  - [x] 4.8 Schemas: `ConversationKind` + `ReadOnlyReason` values, `ConversationSummary.term_id`/`counterpart_is_organizer`, `ConversationResponse.archive_after_days`, `InboxPage`; router `GET /api/conversations?view=active|archived&cursor=`
  - [x] 4.9 Ensure the Group 4 tests pass (run `test_conversation_archive.py`, `test_conversation_inbox.py`, `test_messaging_repository.py` only) and mypy shows no new errors in `app/messaging`

**Acceptance Criteria:**
- The 8 tests pass; inbox and unread statement counts constant in row count
- Reason order exactly as specified; a reopen never unlocks a banned or blocked chat
- mypy exhaustiveness errors from Group 1 are gone

### Task Group 5: Open Paths — ITEM owner→counterparty and TERM_ORG
**Dependencies:** 4
**Files to Modify:** src/backend/app/messaging/application/conversations.py, src/backend/app/messaging/application/access.py, src/backend/app/messaging/infrastructure/groups_acl.py, src/backend/app/messaging/infrastructure/inventory_acl.py, src/backend/app/messaging/infrastructure/users_acl.py, src/backend/app/messaging/schemas.py, src/backend/app/messaging/router.py, src/backend/app/messaging/service.py, src/backend/app/groups/service.py, src/backend/app/groups/schemas.py, src/backend/app/groups/application/memberships.py, src/backend/tests/test_item_conversations.py, src/backend/tests/test_term_org_conversations.py, src/backend/tests/test_term_attendees.py
**Estimated Steps:** 8

- [x] 5.0 Complete open paths
  - [x] 5.1 Write 8 focused tests
    - `test_item_conversations.py`: owner via `reservation_id` gets the reserver's existing thread (same id); via `proposal_id`; non-owner 403 on a visible item and 404 on a PRIVATE item they cannot see; closed reservation / other item → 409 „Ta rezerwacja lub propozycja nie jest już aktywna.”; both ids → 400; owner open exempt from the limiter; owner with no counterparty still 409
    - `test_term_org_conversations.py`: asker before RSVP 201 and inbox row (chip data: kind TERM_ORG, group title, `term_occurs_on`); organizer self 409; no organizer 409; private non-member 404; organizer with an active attendee 201 / non-attendee or withdrawn 409 / guest profile without account 409; organizer change → `ORGANIZER_CHANGED` + new thread on next open; soft-deleted group → existing thread 200 `GROUP_DELETED`, none → 404
    - `test_term_attendees.py`: exact key set includes `has_account`, statement count unchanged
  - [x] 5.2 Exports (L1): re-export `get_swap_proposal` from `app/groups/service.py` and add it to the messaging `groups_acl.__all__`; add `get_reservation` (from `app.inventory.service`) to the messaging `inventory_acl.__all__`; expose `get_party_id_by_account_user_id`/`list_chat_profiles_by_party_ids` via `users_acl` if not already
  - [x] 5.3 `OpenItemConversationRequest` gains `reservation_id?`/`proposal_id?` (`extra="forbid"`, both → 400 „Podaj tylko jedno: rezerwację albo propozycję.”)
  - [x] 5.4 Implement the owner path in `open_item_conversation`: `find_item_including_deleted` (404) → non-owner: deleted or `can_view_item` false → 404, else 403 → resolve counterparty (reservation PENDING/CONFIRMED on this item → party of `reserved_by_user_id`; PROPOSED proposal with `listing_item_id` = item → `proposer_party_id`; unknown 404, inactive 409) → shared shape (existing → reopen if ARCHIVED; new → ban/block 409 → `_insert_or_reselect`), no limiter
  - [x] 5.5 Generalise the shared new-thread guard for both 1:1 kinds: banned caller 409 (ban text); block either way 409 („Ta osoba jest zablokowana — odblokuj ją, aby napisać.” / „Nie możesz rozpocząć rozmowy z tą osobą.”); existing 1:1 thread across a block/ban returned 200 read-only without reopening; generalise `item_counterpart` to ITEM and TERM_ORG
  - [x] 5.6 Implement `open_term_org_conversation` + `POST /api/conversations/term-org` (`OpenTermOrgConversationRequest {term_id, party_id?}`) with the requirement-5 refusal order, deleted-group rule, `group_id` copied from `circle_group_id`, asker path counted by the new-thread limiter (owner path exempt); route declared before `/{conversation_id}`
  - [x] 5.7 Add `has_account: bool` to `TermAttendeeResponse` and read `UserProfile.account_user_id IS NOT NULL` inside the existing profile lookup of `memberships.list_term_attendees` (no new statement)
  - [x] 5.8 Ensure the Group 5 tests pass (run the three test files only)

**Acceptance Criteria:**
- The 8 tests pass; 404-before-403 order holds on the owner path
- No party id is accepted for ITEM; TERM_ORG accepts `party_id` only from the current organizer
- Attendee list statement count unchanged

### Task Group 6: Chat Safety — personal block and report
**Dependencies:** 3, 5
**Files to Modify:** src/backend/app/messaging/application/safety.py, src/backend/app/messaging/infrastructure/notifications_acl.py, src/backend/app/messaging/infrastructure/users_acl.py, src/backend/app/messaging/infrastructure/repository.py, src/backend/app/messaging/schemas.py, src/backend/app/messaging/router.py, src/backend/app/messaging/service.py, src/backend/app/users/service.py, src/backend/app/moderation/text_guard.py, src/backend/app/core/authorization_matrix.py, src/backend/tests/test_chat_blocks.py, src/backend/tests/test_chat_reports.py, src/backend/tests/test_authorization_matrix.py
**Estimated Steps:** 8

- [x] 6.0 Complete block and report
  - [x] 6.1 Write 8 focused tests
    - `test_chat_blocks.py`: PUT block → blocker `BLOCKED_BY_ME`, other `BLOCKED`, both sends 409; new 1:1 open across the block 409 (both directions); `GET /blocks` lists it (newest first, name) and `DELETE /blocks/{party_id}` unblocks (idempotent 204); block on a GROUP thread 409 „Blokować można tylko w rozmowach prywatnych.”; reservations and group chat unaffected
    - `test_chat_reports.py`: snapshot holds ≤ 20 messages of the reported person only, oldest first; second report within 24 h 409; banned reporter 409; `also_block` creates the block; one bell per ADMIN + one admin-alert mail row per reported person per day; comment moderation 400 and `ModerationUnavailable` 503 (monkeypatched classifier); GROUP thread 409; a `BLOCKED` caller can still report 201
    - `test_authorization_matrix.py`: row 93 (PUT/DELETE `/api/conversations…` EDIT, no `mcp:*`) evaluated in first-match order
  - [x] 6.2 Add matrix row 93 `(_methods("PUT", "DELETE"), r"^/api/conversations(/.*)?$", ("EDIT",))` at the correct position
  - [x] 6.3 Add `users.service.list_admin_party_ids` and export it via the messaging `users_acl`; create `infrastructure/notifications_acl.py` around `create_notifications` (template `app/wants/infrastructure/notifications_acl.py`)
  - [x] 6.4 Add `TextField.CHAT_REPORT_COMMENT` + its `MESSAGES` entry „Komentarz do zgłoszenia narusza zasady społeczności. Zmień go i spróbuj ponownie.”
  - [x] 6.5 Create `application/safety.py`: block/unblock (1:1 only, idempotent), `list_blocks`, `unblock_party`, and the reason label dict for bells
  - [x] 6.6 Implement `report_conversation` with the spec transaction order: read access + trim/validate (≤ 500) → commit → `check_text` with no transaction → `mapped_transaction_conflicts`: lock reporter Party `FOR NO KEY UPDATE` → re-check ban and 24 h → snapshot select → insert report (+ block) → `CHAT_REPORTED` bells (`topic_id = reported_party_id`, `link_path="/admin/chat-reports"`, „Nowe zgłoszenie na czacie: {name} — {reason label}.”) → commit
  - [x] 6.7 Schemas (`ReportRequest` with `StrictBool also_block`, `BlockedPartyResponse`) and routes: `PUT`/`DELETE /{id}/block`, `POST /{id}/report` (201 `{id}`), `GET /blocks`, `DELETE /blocks/{party_id}` — literal routes before `/{conversation_id}`
  - [x] 6.8 Ensure the Group 6 tests pass (run the three test files only)

**Acceptance Criteria:**
- The 8 tests pass; Party lock is `FOR NO KEY UPDATE`
- Report rate rule and ban rule serialised under the Party lock
- Admin mail row is TRANSACTIONAL with `category NULL`

### Task Group 7: Admin Chat Moderation API
**Dependencies:** 6
**Files to Modify:** src/backend/app/messaging/application/admin_moderation.py, src/backend/app/messaging/admin_router.py, src/backend/app/messaging/schemas.py, src/backend/app/messaging/infrastructure/repository.py, src/backend/app/messaging/service.py, src/backend/app/main.py, src/backend/app/core/authorization_matrix.py, src/backend/tests/test_chat_bans_admin.py, src/backend/tests/test_chat_reports.py, src/backend/tests/test_authorization_matrix.py
**Estimated Steps:** 6

- [x] 7.0 Complete admin moderation
  - [x] 7.1 Write 6 focused tests
    - `test_chat_bans_admin.py`: ban from a report resolves every NEW report against that person as BANNED; dismiss resolves only one; acting on a resolved report 409 „To zgłoszenie zostało już rozpatrzone.”; banned account can read but not send in GROUP/TERM nor create; `DELETE /chat-bans/{party_id}` unbans (idempotent 204); non-admin 403
    - `test_chat_reports.py`: `GET /api/admin/chat-reports/count` returns the NEW count in one statement; list `status=NEW|RESOLVED` exact key set + `counts`, bad status 400
    - `test_authorization_matrix.py`: row 94 ADMIN for `/api/admin/chat-(reports|bans)…`
  - [x] 7.2 Add matrix row 94 `(None, r"^/api/admin/chat-(reports|bans)(/.*)?$", ("ADMIN",))`
  - [x] 7.3 Create `application/admin_moderation.py`: list reports (100 newest per status, `reports_against_count`, names, snapshot), count NEW, ban (`mapped_transaction_conflicts`: report `FOR UPDATE` → 409 if not NEW → `chat_bans ON CONFLICT (party_id) DO NOTHING` → resolve all NEW of the person), dismiss (lock same row, update one), list bans (reason of the causing report + count), unban
  - [x] 7.4 Schemas `ChatReportResponse`, `ChatReportList`, `ChatBanResponse`, `ChatReportCountResponse`
  - [x] 7.5 Create `admin_router.py` (template `app/scenes/router.py` `admin_user_router`; `/chat-reports/count` before `/chat-reports/{id}/…`) and include it in `app/main.py`
  - [x] 7.6 Ensure the Group 7 tests pass (run the three test files only)

**Acceptance Criteria:**
- The 6 tests pass; admin routes reachable only with ADMIN
- Ban resolves all NEW reports of that person in one transaction

### Task Group 8: Frontend API and Hooks Layer
**Dependencies:** 2, 7
**Files to Modify:** src/frontend/src/api/conversations.ts, src/frontend/src/api/adminChat.ts, src/frontend/src/api/settings.ts, src/frontend/src/api/notifications.ts, src/frontend/src/api/groups.ts, src/frontend/src/hooks/useConversations.ts, src/frontend/src/hooks/useOpenConversation.ts, src/frontend/src/hooks/useOpenAndNavigate.ts, src/frontend/src/hooks/useChatSafety.ts, src/frontend/src/hooks/useAdminChatReports.ts, src/frontend/src/hooks/useAdminChatBans.ts, src/frontend/src/hooks/useAppSettings.ts, src/frontend/src/routing/messagesPaths.ts, src/frontend/src/features/messages/InboxPage.tsx, src/frontend/src/features/messages/ThreadPage.tsx, src/frontend/src/test/useConversations.test.tsx, src/frontend/src/test/useOpenConversation.test.tsx
**Estimated Steps:** 7

- [x] 8.0 Complete frontend data layer
  - [x] 8.1 Write 6 focused tests
    - `useConversations.test.tsx`: `view=active` first page, `loadMore` appends the `next_cursor` page, `hasMore` false on null cursor, `archiveAfterDays` exposed, archived view keyed separately
    - `useOpenConversation.test.tsx`: ITEM with `reservationId` / `proposalId` sends the right body; `TERM_ORG` with and without `partyId`
  - [x] 8.2 `api/conversations.ts`: new kinds/reasons/fields, `InboxPageResponse`, `getConversations(view, cursor)`, `getOrCreateItemConversation(itemId, counterpart?)`, `getOrCreateTermOrgConversation(termId, partyId?)`, `reopenConversation`, `blockCounterpart`, `unblockCounterpart`, `reportConversation`, `getChatBlocks`, `unblockParty`; `api/notifications.ts` `CHAT_REPORTED`; `api/groups.ts` `has_account`; `api/settings.ts` `message_archive_days`
  - [x] 8.3 New `api/adminChat.ts`: reports list/count, ban, dismiss, bans list, unban
  - [x] 8.4 `ChatTarget` discriminated union + exhaustive `GET_OR_CREATE`; `useConversations(view)` on `useInfiniteQuery` keyed `[...CONVERSATIONS_KEY, username, view]`, 20 s poll refetching loaded pages, stable empty fallback
  - [x] 8.5 New hooks: `useChatSafety.ts` (block/unblock/report/reopen mutations + `useChatBlocks()`, awaiting invalidation of conversation, `conversations`, `chat-blocks`, unread prefixes), `useAdminChatReports.ts` (+ `useAdminChatReportCount`, admin-only `enabled`, `refetchInterval: 60_000`, key under `admin-chat-reports`), `useAdminChatBans.ts`; `useAppSettings` carries the field
  - [x] 8.6 `messagesPaths.ts`: `ARCHIVE_PATH`, `BLOCKED_PATH`; add minimal exhaustive `TERM_ORG`/reason entries to `InboxPage` `KIND_CHIP`/`LeadingVisual` and `ThreadPage` maps so `tsc` stays green (final copy lands in Groups 9/10)
  - [x] 8.7 Ensure the 6 hook tests pass and `npm run typecheck` is clean (run only the two hook test files)

**Acceptance Criteria:**
- The 6 tests pass; `tsc --noEmit` clean; types mirror the backend schemas exactly
- No ad hoc `useQuery` in components; keys use resource prefixes

### Task Group 9: Thread Page — header menu, block, report, read-only banners
**Dependencies:** 8
**Files to Modify:** src/frontend/src/features/messages/ThreadPage.tsx, src/frontend/src/features/messages/threadViewState.ts, src/frontend/src/features/messages/ThreadActionsMenu.tsx, src/frontend/src/features/messages/ReportSheet.tsx, src/frontend/src/features/messages/ReadOnlyBanner.tsx, src/frontend/src/test/ThreadPage.test.tsx, src/frontend/src/test/threadViewState.test.ts
**Visual References:**
- mockup: analysis/design-context/mockups/rozmowa-1-1-nag-wek-i-menu.html
  element: screen:thread-menu
  locator: `#mockup-content` block (from line ~260): phone top bar with avatar, title, „Rozmowa z: …” sub-line and the ⋯ kebab, open menu
  acceptance: „⋯” button with `aria-label="Więcej opcji"`, `aria-haspopup="menu"`, `aria-expanded`; menu items in order „🚫 Zablokuj {name}” (danger) then „⚑ Zgłoś do administratora”; TERM_ORG header „{group} · pytanie o termin” with sub-line „Rozmowa z: {name} (organizator)”; Esc closes and focus returns to the button
- mockup: analysis/design-context/mockups/rozmowa-stany-tylko-do-odczytu.html
  element: screen:thread-read-only
  locator: `#mockup-content` block (from line ~260): the five stacked banner variants above the composer
  acceptance: blocker banner „Zablokowałeś(aś) tę osobę.” + „Odblokuj”; blocked banner „Nie możesz już pisać w tej rozmowie.” with no ⋯ menu; archived „Rozmowa jest w archiwum (brak wiadomości od {N} dni).” + „Wznów rozmowę” and header suffix „· w archiwum”; organizer changed „Organizator się zmienił — rozmowa jest tylko do odczytu.” + „Zapytaj nowego organizatora”; ban text in danger tone with no action; composer hidden in every state
- mockup: analysis/design-context/mockups/zg-o-do-administratora-arkusz.html
  element: screen:report-sheet
  locator: `#mockup-content` `.sheet` (from line ~260)
  acceptance: title „Zgłoś {name}”, explanation „Administrator zobaczy powód, Twój opis i ostatnie wiadomości tej osoby z tej rozmowy.”, three radio cards in order „Natarczywe wiadomości” / „Bot / konto automatyczne” / „Spam lub oszustwo”, textarea „Opisz krótko, co się dzieje (opcjonalnie)”, checkbox „Zablokuj też tę osobę” checked by default, buttons „Wyślij zgłoszenie” / „Anuluj”; inline error keeps the sheet open
- mockup: analysis/design-context/mockups/zablokuj-potwierdzenie.html
  element: component:block-confirm
  locator: `#mockup-content` `.dialog` (line ~260)
  acceptance: `ConfirmDeleteDialog` `tone="danger"`, title „Zablokować {name}?”, body „Ta osoba nie będzie mogła do Ciebie pisać ani zaczynać nowych rozmów. Rezerwacje i zamiany działają jak dotąd. Odblokujesz ją w Konto → Wiadomości → Zablokowane osoby.”, buttons „Zablokuj” / „Anuluj”
**Estimated Steps:** 7

- [x] 9.0 Complete thread page
  - [x] 9.1 Write 8 focused tests
    - `threadViewState.test.ts`: `it.each` rows for `CHAT_BANNED`, `ORGANIZER_CHANGED`, `BLOCKED_BY_ME`, `BLOCKED`, `ARCHIVED` (readOnly carries the reason)
    - `ThreadPage.test.tsx`: ⋯ menu shown for ITEM/TERM_ORG, hidden for `BLOCKED`/`CHAT_BANNED` and group kinds, „Zablokuj” hidden for `BLOCKED_BY_ME`; block confirm calls the mutation; report sheet submit sends `{reason, comment, also_block: true}` and shows the inline error on failure; each banner's copy and action (Odblokuj / Wznów rozmowę / Zapytaj nowego organizatora); header lines per reason; no sender names in TERM_ORG
  - [x] 9.2 Make `HEADER_LINE` a `Record<NonNullable<ReadOnlyReason>, string | null>` and `READ_ONLY_BANNER` exhaustive with the spec copy table; `CHAT_LABEL` excludes both 1:1 kinds; `showSender = kind !== "ITEM" && kind !== "TERM_ORG"`
  - [x] 9.3 `ThreadHeader` renders TERM_ORG like ITEM with the „(organizator)” suffix and „ · w archiwum” suffix when archived
  - [x] 9.4 New `ThreadActionsMenu.tsx` (menu button pattern, Esc, focus return) opening the block `ConfirmDeleteDialog` and the report sheet
  - [x] 9.5 New `ReportSheet.tsx` on `ModalSheet` (focus trap, `useRegisterOpenSheet`, radio cards, textarea ≤ 500, checkbox default checked, inline `role="alert"` error)
  - [x] 9.6 New `ReadOnlyBanner.tsx` with the actions (unblock, reopen via `useChatSafety`, „Zapytaj nowego organizatora” → `open({kind:"TERM_ORG", id: term_id})` only when `counterpart_is_organizer`)
  - [x] 9.7 Ensure the Group 9 tests pass (run only the two test files)

**Acceptance Criteria:**
- The 8 tests pass
- Implementation matches each `acceptance` criterion of the four visual references above
- Keyboard: menu and sheet usable with Tab/Esc; focus returned to the opener

### Task Group 10: Inbox Pagination, Archive Tab, Account Section and Blocked People
**Dependencies:** 8
**Files to Modify:** src/frontend/src/features/messages/InboxPage.tsx, src/frontend/src/features/messages/BlockedPeoplePage.tsx, src/frontend/src/features/account/AccountView.tsx, src/frontend/src/app/(public)/(panel)/messages/archive/page.tsx, src/frontend/src/app/(public)/(panel)/messages/blocked/page.tsx, src/frontend/src/test/InboxPage.test.tsx, src/frontend/src/test/AccountView.test.tsx, src/frontend/src/test/BlockedPeoplePage.test.tsx, src/frontend/src/test/ssrSafety.test.tsx
**Visual References:**
- mockup: analysis/design-context/mockups/wiadomo-ci-lista-ze-stronicowaniem-i-archiwum.html
  element: screen:inbox-archive
  locator: `#mockup-content` block (from line ~260): pill tabs, conversation rows, „Pokaż więcej” button, archive variant with the intro line
  acceptance: pill tabs „Aktywne” (`/messages`) / „Archiwum” (`/messages/archive`) with the current tab marked (`aria-current`); TERM_ORG rows carry the „PYTANIE” chip; „Pokaż więcej” loads the next page and disappears on the last page; archive intro „Rozmowy bez nowych wiadomości od {N} dni. Są tylko do odczytu — przycisk „Napisz” przywraca rozmowę.”; existing empty/skeleton/error states kept
- mockup: analysis/design-context/mockups/konto-nowa-sekcja-wiadomo-ci-i-zablokowane-osoby.html
  element: screen:account-messages
  locator: `#mockup-content` block (from line ~260): account list with the new „Wiadomości” card, and the blocked-people list screen
  acceptance: „Wiadomości” section placed above „Moje” with rows in order „💬 Wiadomości” → `/messages`, „🗄️ Archiwum” → `/messages/archive`, „🚫 Zablokowane osoby” → `/messages/blocked` (meta = block count); blocked page copy „Te osoby nie mogą do Ciebie pisać ani zaczynać rozmów.”, each row initials avatar + name + „od {d MMMM}” (dayjs `pl`) + „Odblokuj”
**Estimated Steps:** 7

- [x] 10.0 Complete inbox and account surfaces
  - [x] 10.1 Write 7 focused tests
    - `InboxPage.test.tsx`: tabs and active tab; „PYTANIE” chip on a TERM_ORG row; „Pokaż więcej” calls `loadMore` and hides when `hasMore` is false; archive intro with N
    - `AccountView.test.tsx`: „Wiadomości” section rows, links and block count
    - `BlockedPeoplePage.test.tsx`: list with date and „Odblokuj” calling the mutation; empty state
    - `ssrSafety.test.tsx`: archive and blocked views render server-side with an `initialToken`
  - [x] 10.2 `InboxPage.tsx`: `view` prop (`active`|`archived`), pill tabs via the routing facade `Link`, final „PYTANIE” chip and TERM_ORG `LeadingVisual`, „Pokaż więcej” (busy state while `loadingMore`), archive intro
  - [x] 10.3 Thin routes `app/(public)/(panel)/messages/archive/page.tsx` and `messages/blocked/page.tsx` (static segments, client-only like the existing panel pages)
  - [x] 10.4 New `features/messages/BlockedPeoplePage.tsx` with `AccountSubPageHeader`, `Avatar` initials, dayjs from `utils/dayjs.ts`, `useChatBlocks` + unblock mutation
  - [x] 10.5 `AccountView.tsx`: new `ListCard` „Wiadomości” section above „Moje”, count from `useChatBlocks`
  - [x] 10.6 Verify `/messages/archive` and `/messages/blocked` need no `PROTECTED_PREFIXES` or reserved-slug change (both live under `/messages`)
  - [x] 10.7 Ensure the Group 10 tests pass (run only the four test files)

**Acceptance Criteria:**
- The 7 tests pass
- Implementation matches each `acceptance` criterion of the two visual references above

### Task Group 11: Entry-Point Buttons — item owner, term page, attendee list
**Dependencies:** 8
**Files to Modify:** src/frontend/src/features/product/PartyReservationActions.tsx, src/frontend/src/features/product/SwapProposalList.tsx, src/frontend/src/features/product/blocks/ItemPickupActions.tsx, src/frontend/src/features/terms/blocks/TermChats.tsx, src/frontend/src/features/meetings/TermAttendeesPage.tsx, src/frontend/src/features/meetings/TermAttendees.tsx, src/frontend/src/test/ItemDetailPage.test.tsx, src/frontend/src/test/TermPage.test.tsx, src/frontend/src/test/TermAttendeesPage.test.tsx
**Visual References:**
- mockup: analysis/design-context/mockups/strona-rzeczy-widok-w-a-ciciela-rezerwacja-i-propozycje.html
  element: screen:item-owner-chat
  locator: `#mockup-content` cards at lines ~262–267 („Zarezerwowane przez …” card and the two proposal cards)
  acceptance: in the reservation card „💬 Napisz do odbiorcy” sits next to „Odebrał(a)” / „Anuluj” (owner view, GIVER role only); each proposal card shows „Akceptuj”, „Odrzuć”, then a secondary „💬 Napisz”; an error shows inline with `role="alert"`; no owner chat button for the `"reserved"` viewer
- mockup: analysis/design-context/mockups/strona-terminu-pytanie-do-organizatora-przed-zapisem.html
  element: screen:term-ask-organizer
  locator: `#mockup-content` cards at lines ~262–266 (pre-signup organizer card and post-signup card)
  acceptance: before signup a card „Organizator: {name}” with „Masz pytanie przed zapisem? Napisz prywatnie do organizatora.” and a secondary „❓ Zapytaj organizatora”; after signup „❓ Zapytaj organizatora” sits next to „💬 Czat terminu”; hidden for the organizer, guests and when the group has no organizer
- mockup: analysis/design-context/mockups/lista-zapisanych-organizator-pisze-prywatnie.html
  element: screen:term-attendees-chat
  locator: `#mockup-content` attendee rows (from line ~260)
  acceptance: a small secondary „Napisz” at the end of each active attendee row with an account; none on the organizer's row, withdrawn (refund) rows or guest rows; the existing „💬 Napisz do uczestników” card unchanged
**Estimated Steps:** 7

- [x] 11.0 Complete entry-point buttons
  - [x] 11.1 Write 7 focused tests with typed fixtures (no `as` casts)
    - `ItemDetailPage.test.tsx`: owner with a GIVER `party_reservation` sees „💬 Napisz do odbiorcy” and clicking opens ITEM with `reservationId`; owner with proposals sees „💬 Napisz” per proposal with `proposalId`; `"reserved"` viewer gets no „Napisz do odbiorcy”; the existing line ~1050 test left unchanged
    - `TermPage.test.tsx`: chat table rows for „Zapytaj organizatora” (non-attendee with hint, attendee next to „Czat terminu”, organizer none, no organizer none)
    - `TermAttendeesPage.test.tsx`: „Napisz” on an active row with an account; none on organizer, withdrawn and guest rows
  - [x] 11.2 `PartyReservationActions`: optional `ownerItemId` prop, button when set and `party.role === "GIVER"`, via `useOpenAndNavigate`, inline `role="alert"` error
  - [x] 11.3 `SwapProposalList`: `itemId` prop and a secondary „💬 Napisz” per proposal after „Akceptuj”/„Odrzuć”
  - [x] 11.4 `ItemPickupActions`: pass `ownerItemId` and `itemId` only from the `case "own"` site
  - [x] 11.5 `TermChats`: pre-signup organizer card with the hint and „❓ Zapytaj organizatora”; after signup the button next to „💬 Czat terminu”; gate: logged in, not organizer, can see term content, `group.organizer_party_id !== null`
  - [x] 11.6 `TermAttendeeRow`: „Napisz” (needs `termId`) when `!is_organizer && !withdrawn && has_account`, opening `{kind: "TERM_ORG", id: termId, partyId}`
  - [x] 11.7 Ensure the Group 11 tests pass (run only the three test files)

**Acceptance Criteria:**
- The 7 tests pass
- Implementation matches each `acceptance` criterion of the three visual references above

### Task Group 12: Admin UI — reports queue, bans list, nav counter, archive setting
**Dependencies:** 8
**Files to Modify:** src/frontend/src/features/admin/ChatReportsPage.tsx, src/frontend/src/features/admin/ChatBansPage.tsx, src/frontend/src/features/admin/SettingsPage.tsx, src/frontend/src/app/admin/(shell)/chat-reports/page.tsx, src/frontend/src/app/admin/(shell)/chat-bans/page.tsx, src/frontend/src/components/layout/Sidebar.tsx, src/frontend/src/components/layout/MobileDrawer.tsx, src/frontend/src/test/ChatReportsPage.test.tsx, src/frontend/src/test/ChatBansPage.test.tsx, src/frontend/src/test/SettingsPage.test.tsx, src/frontend/src/test/Sidebar.test.tsx, src/frontend/src/test/MobileDrawer.test.tsx
**Visual References:**
- mockup: analysis/design-context/mockups/admin-kolejka-zg-osze.html
  element: screen:admin-reports
  locator: `#mockup-content` from line ~260: `.side` nav with the counter and `.main` reports table
  acceptance: nav „Zgłoszenia” with a danger-tone counter of NEW reports followed by „Zablokowane konta”; tabs „Nowe (N)” / „Rozpatrzone”; columns Zgłoszony (name + report count) / Powód / Zgłaszający / komentarz („(bez komentarza)” when empty) / Ostatnie wiadomości (kopia) in a scrollable snapshot box; actions „Zablokuj na czacie” and „Odrzuć” on NEW rows
- mockup: analysis/design-context/mockups/admin-zablokowane-konta.html
  element: screen:admin-banned
  locator: `#mockup-content` `.main` from line ~260
  acceptance: title „Zablokowane konta (czat)”; columns Konto / Od / Powód / zgłoszenie; „Odblokuj” per row; footer „Zablokowane konto może czytać rozmowy, ale nie może pisać ani zaczynać nowych. Jego wcześniejsze wiadomości zostają.”
- mockup: analysis/design-context/mockups/admin-ustawienia-archiwizacja-rozm-w.html
  element: screen:admin-settings-archive
  locator: `#mockup-content` `.main` Settings form from line ~260
  acceptance: fieldset „Wiadomości”, label „Archiwizuj rozmowy po (dniach bez wiadomości)”, hint „Od 7 do 365. Rozmowa w archiwum jest tylko do odczytu; przycisk „Napisz” ją przywraca.”, `type="text" inputMode="numeric" pattern="[0-9]*"`, inline error „Podaj liczbę od 7 do 365.” with `aria-invalid`/`aria-describedby`, existing „Zapisz” disabled while invalid
**Estimated Steps:** 7

- [x] 12.0 Complete admin UI
  - [x] 12.1 Write 8 focused tests
    - `ChatReportsPage.test.tsx`: NEW tab rows with snapshot and „(bez komentarza)”; „Zablokuj na czacie” / „Odrzuć” call the mutations; „Rozpatrzone” tab
    - `ChatBansPage.test.tsx`: rows and „Odblokuj”; footer copy
    - `SettingsPage.test.tsx`: archive field 6 shows the error and disables save; 30 sends `message_archive_days: 30`
    - `Sidebar.test.tsx` / `MobileDrawer.test.tsx`: counter from `useAdminChatReportCount` for admins; no counter when 0
  - [x] 12.2 New `ChatReportsPage.tsx` (Chakra, pattern `UserScenesPage.tsx`) with tabs, table and snapshot box
  - [x] 12.3 New `ChatBansPage.tsx` with table, „Odblokuj” and footer note
  - [x] 12.4 Thin routes `app/admin/(shell)/chat-reports/page.tsx` and `chat-bans/page.tsx`
  - [x] 12.5 `Sidebar` + `MobileDrawer`: nav items „Zgłoszenia” (counter) and „Zablokowane konta”
  - [x] 12.6 `SettingsPage`: „Wiadomości” fieldset with the numeric text input, shared parser (`parseCapacity`-style), inline error and payload field
  - [x] 12.7 Ensure the Group 12 tests pass (run only the five test files)

**Acceptance Criteria:**
- The 8 tests pass
- Implementation matches each `acceptance` criterion of the three visual references above

### Task Group 13: Architecture Documentation and Runbook
**Dependencies:** 2, 7
**Files to Modify:** .maister/docs/project/architecture.md, .maister/docs/INDEX.md, src/backend/tests/test_module_boundaries.py
**Estimated Steps:** 4

- [x] 13.0 Complete documentation
  - [x] 13.1 Write 2 focused checks: run `test_module_boundaries.py` and the email boundary/ACL tests to confirm no new forbidden importer of `app.settings`/`app.email` (extend the test only if a new messaging ACL must be listed)
  - [x] 13.2 `architecture.md`: chat safety / TERM_ORG / archive paragraph (tables, reason order, reopen, paged inbox, admin alerts, matrix rows 93–94)
  - [x] 13.3 `architecture.md`: 0124–0125 runbook — `pg_dump` first, backend before web, no image-only rollback past 0124, unguarded lossy `downgrade 0123` from the new image (blocks, reports, bans, TERM_ORG threads, `reopened_at`, the setting, every `CHAT_REPORTED` bell and `admin_alert` row), admin alerts stopped only by `EMAIL_ENABLED`; presence-only config checks; `INDEX.md` summary line
  - [x] 13.4 Ensure the boundary checks pass

**Acceptance Criteria:**
- Boundary tests pass; runbook covers every spec bullet; no secret values written

### Task Group 14: Test Review & Gap Analysis
**Dependencies:** 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13
**Files to Modify:** src/backend/tests/test_chat_*.py, src/backend/tests/test_conversation_*.py, src/backend/tests/test_term_org_conversations.py, src/frontend/src/test/*.test.ts, src/frontend/src/test/*.test.tsx
**Estimated Steps:** 6

- [x] 14.0 Review and fill critical gaps
  - [x] 14.1 Review the ~81 tests from Groups 1–13 against the spec's Testing Approach list
  - [x] 14.2 Analyse gaps for THIS feature only (e.g. reopen never unlocking a blocked chat, TERM_ORG limiter count, banned account creating a TERM_ORG, admin bell link)
  - [x] 14.3 Write up to 10 additional strategic tests
  - [x] 14.4 Run all feature tests (backend new/changed files + frontend new/changed files)
  - [x] 14.5 Run the full suites as the user requested: backend `uv run --no-sync python -m pytest` (Docker required), `npm run test` from `src/frontend`; only the 1 known stale backend test may fail
  - [x] 14.6 Run `uv run --no-sync python -m mypy app` (≤ 15), `uv run --no-sync python -m ruff check .` (≤ 28), `npm run typecheck` (0), `npm run lint` (≤ 39); fix any regression introduced by this feature

**Acceptance Criteria:**
- All feature tests pass; no more than 10 tests added
- Full suites green except the known stale test; baselines not exceeded

## Execution Order

1. Group 1: Database Layer (7 steps)
2. Group 2: Admin Settings API (4 steps, depends on 1)
3. Group 3: Admin-Alert E-mail Path (7 steps, depends on 1)
4. Group 4: Messaging Core (9 steps, depends on 1)
5. Group 5: Open Paths — ITEM owner + TERM_ORG (8 steps, depends on 4)
6. Group 6: Chat Safety — block and report (8 steps, depends on 3, 5)
7. Group 7: Admin Chat Moderation API (6 steps, depends on 6)
8. Group 8: Frontend API and Hooks Layer (7 steps, depends on 2, 7)
9. Group 9: Thread Page (7 steps, depends on 8)
10. Group 10: Inbox, Archive, Account, Blocked People (7 steps, depends on 8)
11. Group 11: Entry-Point Buttons (7 steps, depends on 8)
12. Group 12: Admin UI (7 steps, depends on 8)
13. Group 13: Architecture Documentation and Runbook (4 steps, depends on 2, 7)
14. Group 14: Test Review & Gap Analysis (6 steps, depends on all)

## Standards Compliance

Follow standards from `.maister/docs/standards/`:
- global/ — error-handling (`mapped_transaction_conflicts`, Polish messages), validation (numeric text input, server-side range), minimal-implementation (no new module, no job), commenting, coding-style
- backend/ — models (`BaseEntity`, named constraints, plain FK ids, string enums, 404-before-403 via `can_view_item`), migrations (tables and columns in separate revisions, `lock_timeout`, reverse-order downgrades, downgrade-then-upgrade test), queries (Party `FOR NO KEY UPDATE`, batched lookups, constant statement counts), security (matrix rows 93–94 first-match-wins, no `mcp:*`), api (plural nouns, limited nesting), time (naive UTC archive math, `clock.local_now()` for the mail day)
- frontend/ — components (thin routes, `features/`, routing facade), accessibility (`ModalSheet`, `ConfirmDeleteDialog`, `useRegisterOpenSheet`, menu keyboard), data-fetching (hooks in `src/hooks/`, prefix keys, awaited invalidation, stable empty fallbacks, `utils/dayjs.ts`), css (Tailwind tokens in panel views, Chakra in admin)
- testing/ — backend-testing (real PostgreSQL, exact key sets, `count_queries`, `freeze_local_now`), frontend-testing (`renderWithRoute`, `createQueryWrapper`, typed fixtures, explicit vitest imports)

## Notes

- Test-Driven: Each group starts with 2–8 tests
- Run Incrementally: Only new tests after each group; the full suites run once in Group 14
- Mark Progress: Check off steps as completed
- Reuse First: Prioritize existing components listed in the spec (`_insert_or_reselect`, `bump_last_message_at`, `UserScenesPage`, `ConfirmDeleteDialog`, `ModalSheet`, `useOpenAndNavigate`)
- No git commits: the user forbids commits without asking
- Secrets: any step touching configuration uses presence-only checks; never print or write secret values
