# Work Log

## 2026-12-11T10:47:58Z - Implementation Started

**Total Steps**: 94
**Task Groups**: G1 Database Layer, G2 Admin Settings API, G3 Admin-Alert E-mail Path, G4 Messaging Core, G5 Open Paths, G6 Chat Safety, G7 Admin Chat Moderation API, G8 Frontend API & Hooks, G9 Thread Page, G10 Inbox/Archive/Account, G11 Entry-Point Buttons, G12 Admin UI, G13 Architecture Docs, G14 Test Review
**Planned waves**: W1 G1 · W2 G2,G3,G4 · W3 G5 · W4 G6 · W5 G7 · W6 G8,G13 · W7 G9,G10,G11,G12 · W8 G14
**Task tracking**: TaskCreate/TaskUpdate unavailable — plan checkboxes and state are the tracker.

## Standards Reading Log

### Loaded Per Group
(Entries added as groups execute)

### Group 1: Database Layer
**From Implementation Plan**: backend/migrations.md, backend/models.md, backend/queries.md, testing/backend-testing.md, global/minimal-implementation.md, global/commenting.md
**From INDEX.md**: project/architecture.md (runbook conventions)
**Discovered**: migration templates 0107, 0119/0121, 0071

## Group 1 Complete (wave 1)
**Steps**: 1.1–1.7
**Tests**: 5 passed (test_chat_safety_migration.py, test_conversation_archive_migration.py); alembic head 0125
**Files**: alembic 0124_chat_safety_tables.py, 0125_conversation_archive_term_org.py; messaging/settings/notifications/email models; 2 migration tests
**Notes**: mypy 15 (baseline). Full `ruff check .` reports 58 pre-existing errors in untouched files (baseline 28 was stale) — use 58 as the G14 baseline. No exhaustiveness errors from TERM_ORG yet; G4 must handle it explicitly.

### Group 2: Admin Settings API
**From Implementation Plan**: backend/api.md, global/validation.md, global/error-handling.md, testing/backend-testing.md, global/minimal-implementation.md
**From INDEX.md**: backend/security.md (row 83 unchanged)

## Group 2 Complete (wave 2)
**Steps**: 2.1–2.4 · **Tests**: test_app_settings_api.py 21 passed · mypy 15 · ruff clean on changed files
**Files**: app/settings/schemas.py, app/settings/service.py, tests/test_app_settings_api.py
**Notes**: message_archive_days StrictInt required in PUT (full replace); range check after updated_at compare. Admin settings page will 400 until G8/G12 send the field — deploy backend + web together.

### Group 3: Admin-Alert E-mail Path
**From Implementation Plan**: backend/security.md, backend/time.md, global/error-handling.md, testing/backend-testing.md, global/minimal-implementation.md

## Group 3 Complete (wave 2)
**Steps**: 3.1–3.7 · **Tests**: email enqueue/rendering/sending + module boundaries 89 passed · mypy 15 · ruff clean
**Files**: app/email/rules.py, service.py, rendering.py, sending.py, templates/admin_alert.{html,txt}.j2, tests test_email_enqueue/rendering/sending
**Notes**: admin alert TRANSACTIONAL, no category/token/List-Unsubscribe; key chat_report:<reported>:<admin>:<send-window day>; quiet hours → 07:00. CHAT_REPORTED bells must use notifications_service.create_notifications (batch) with topic_id = reported party (for G6). Base footer text „Wiadomość o Twoim koncie…” shows on admin alerts — cosmetic follow-up.

### Group 4: Messaging Core
**From Implementation Plan**: backend/queries.md, backend/api.md, backend/models.md, backend/time.md, global/error-handling.md, testing/backend-testing.md, global/minimal-implementation.md
**From INDEX.md**: backend/security.md (reopen POST under row 54)

## Group 4 Complete (wave 2)
**Steps**: 4.1–4.9 · **Tests**: archive/inbox/repository 16 passed; inbox pinned 17 statements (+3), unread 8 (+1) · mypy 15 · ruff clean
**Files**: messaging settings_acl.py (new), repository.py, access.py (rewritten: read_only_reason, Scope, access_for), conversations.py, inbox.py (paged), messages.py, schemas.py, router.py, service.py; tests test_conversation_archive.py (new), test_conversation_inbox.py, test_messaging_repository.py
**Notes**: 7 existing tests outside G4's file list assert the old inbox list shape / response key sets (test_event_conversations.py, test_group_term_conversations.py, test_membership_characterisation.py, test_item_conversations.py) — assigned to G5. Renames: item_counterpart → access.counterpart_party_id; group/term/event_access → *_scope + access_for. Ban-on-create guard added to all existing open paths.

### Group 5: Open Paths
**From Implementation Plan**: backend/models.md, backend/queries.md, backend/api.md, backend/security.md, global/error-handling.md, testing/backend-testing.md, global/minimal-implementation.md

## Group 5 Complete (wave 3)
**Steps**: 5.1–5.8 + G4 leftover test-shape fixes · **Tests**: 23 new/updated passed; regression 486 passed · mypy 15
**Files**: messaging conversations.py, access.py, repository.py (find_term_org_conversation, outside declared list), groups_acl.py, inventory_acl.py, schemas.py, router.py, service.py; groups service.py, schemas.py, application/memberships.py; tests test_item_conversations, test_term_org_conversations (new), test_term_attendees, test_event_conversations, test_group_term_conversations, test_membership_characterisation
**Notes**: block/ban refusal for new 1:1 threads already in _creatable_access; access_for treats an uncreated TERM_ORG thread as owned by the current organizer. memberships.py has 2 pre-existing E501 lines (not reformatted).

### Group 6: Chat Safety
**From Implementation Plan**: backend/security.md, backend/queries.md, backend/models.md, global/error-handling.md, global/validation.md, testing/backend-testing.md, global/minimal-implementation.md
**From INDEX.md**: backend/time.md

## Group 6 Complete (wave 4)
**Steps**: 6.1–6.8 · **Tests**: blocks/reports/matrix/boundaries 196 passed; regression 181 passed · mypy 15 · ruff 58 baseline
**Files**: messaging application/safety.py (new), infrastructure/notifications_acl.py (new), users_acl.py, repository.py, schemas.py, router.py, service.py; users/service.py; moderation/text_guard.py; core/authorization_matrix.py (row 93); tests test_chat_blocks.py, test_chat_reports.py (new), test_authorization_matrix.py
**Notes**: report under Party FOR NO KEY UPDATE lock; CHAT_REPORTED bells via create_notifications (topic_id = reported). ADMIN accounts without a profile get no bell.

### Group 7: Admin Chat Moderation API
**From Implementation Plan**: backend/security.md, backend/api.md, backend/queries.md, backend/models.md, global/error-handling.md, testing/backend-testing.md, global/minimal-implementation.md
**From INDEX.md**: backend/migrations.md (checked, no migration needed)

## Group 7 Complete (wave 5)
**Steps**: 7.1–7.6 · **Tests**: 177 passed; regression 272 passed · mypy 15 · ruff 58
**Files**: messaging application/admin_moderation.py (new), admin_router.py (new), repository.py, schemas.py, service.py; main.py; core/authorization_matrix.py (row 94); tests test_chat_bans_admin.py (new), test_chat_reports.py, test_authorization_matrix.py
**API**: GET /api/admin/chat-reports?status=NEW|RESOLVED → {items, counts{new,resolved}}; GET /count → {count}; POST /{id}/ban|dismiss 204 (404/409); GET /api/admin/chat-bans → list; DELETE /api/admin/chat-bans/{party_id} 204 idempotent.

### Group 13: Architecture Documentation and Runbook
**From Implementation Plan**: global/conventions.md, global/commenting.md, testing/backend-testing.md
**From INDEX.md**: existing runbook style (0121, 0122–0123); CLAUDE.md secrets rule

## Group 13 Complete (wave 6)
**Steps**: 13.1–13.4 · **Tests**: module boundaries + email enqueue 37 passed
**Files**: .maister/docs/project/architecture.md (chat-safety subsection, 0124–0125 runbook), .maister/docs/INDEX.md (summary); test_module_boundaries.py unchanged (no new importers)
**Notes**: Frontend paths in the doc come from the spec — re-check after G9–G12.

### Group 8: Frontend API and Hooks
**From Implementation Plan**: frontend/data-fetching.md, frontend/components.md, testing/frontend-testing.md, global/minimal-implementation.md
**From INDEX.md**: data-fetching leaf-module key rule

## Group 8 Complete (wave 6)
**Steps**: 8.1–8.7 · **Tests**: 15 hook tests; full vitest 243 files / 2820 tests passed · tsc 0 · eslint 39 (baseline)
**Files**: api/conversations.ts, api/adminChat.ts (new), api/settings.ts, api/notifications.ts, api/groups.ts; hooks useConversations (infinite, per view), useOpenConversation (ChatTarget union), useChatSafety/useAdminChatReports/useAdminChatBans (new); routing/messagesPaths.ts (ARCHIVE_PATH, BLOCKED_PATH); temporary map entries in InboxPage/ThreadPage; outside list: SettingsPage.tsx (passes message_archive_days through) + fixture-only edits in 6 test files
**Notes**: admin count shape {count} (backend), not {new}. G12 must replace the SettingsPage pass-through with a real input. MyItemsViewCategory.test lists 14 NotificationKind members — G14 may extend to CHAT_REPORTED.

### Group 11: Entry-Point Buttons
**From Implementation Plan**: frontend/components.md, frontend/accessibility.md, frontend/css.md, frontend/data-fetching.md, testing/frontend-testing.md, global/minimal-implementation.md

## Group 11 Complete (wave 7)
**Steps**: 11.1–11.7 · **Tests**: ItemDetailPage/TermPage/TermAttendeesPage 170 passed (7 new) · eslint clean on files
**Files**: product PartyReservationActions.tsx, SwapProposalList.tsx, blocks/ItemPickupActions.tsx; terms blocks/TermChats.tsx; meetings TermAttendeesPage.tsx (TermAttendees.tsx in plan does not exist); 3 tests
**Visual**: term + attendee screens ✓; item owner screen ⚠ existing labels kept („Przyjmij”, „Potwierdzam przekazanie”, „Anuluj rezerwację”) and outline style for „Napisz do odbiorcy”.

### Group 9: Thread Page
**From Implementation Plan**: frontend/components.md, frontend/accessibility.md, frontend/css.md, frontend/data-fetching.md, testing/frontend-testing.md, global/minimal-implementation.md
**Discovered**: AddToCalendarButton.tsx menu-button pattern

## Group 9 Complete (wave 7)
**Steps**: 9.1–9.7 · **Tests**: ThreadPage + threadViewState 50 passed · eslint clean on files
**Files**: messages ThreadPage.tsx, threadViewState.ts, ThreadActionsMenu.tsx (new), ReportSheet.tsx (new), ReadOnlyBanner.tsx (new); 2 tests
**Visual**: thread-menu ✓, report-sheet ✓; thread-read-only ⚠ actions as small buttons (not inline links), ban banner on stage bg with danger text; block-confirm ⚠ shared dialog button order (Anuluj first).

### Group 10: Inbox, Archive, Account, Blocked
**From Implementation Plan**: frontend/components.md, frontend/accessibility.md, frontend/data-fetching.md, frontend/css.md, frontend/responsive.md, testing/frontend-testing.md, global/minimal-implementation.md
**Discovered**: renderToString splits interpolated text — build archive intro as one template string

## Group 10 Complete (wave 7)
**Steps**: 10.1–10.7 · **Tests**: InboxPage/AccountView/BlockedPeoplePage/ssrSafety 45 passed · eslint clean on files
**Files**: messages InboxPage.tsx, BlockedPeoplePage.tsx (new); account AccountView.tsx; routes messages/archive/page.tsx, messages/blocked/page.tsx (new); 4 tests
**Follow-up for G14**: features/panel/AppPage.tsx PanelSection matches threadPath(":conversationId") for /messages/archive and /messages/blocked → those pages lose the padded scroll wrapper; fix by excluding ARCHIVE_PATH/BLOCKED_PATH. PublicLayout hides search on all /messages/* (acceptable).

### Group 12: Admin UI
**From Implementation Plan**: frontend/components.md, frontend/accessibility.md, global/validation.md, frontend/data-fetching.md, testing/frontend-testing.md
**From INDEX.md**: utils/plural.ts pluralPl

## Group 12 Complete (wave 7)
**Steps**: 12.1–12.7 · **Tests**: ChatReportsPage/ChatBansPage/SettingsPage/Sidebar/MobileDrawer 31 passed · typecheck/eslint clean on files
**Files**: admin ChatReportsPage.tsx, ChatBansPage.tsx (new), SettingsPage.tsx; routes admin/(shell)/chat-reports, chat-bans; layout Sidebar.tsx, MobileDrawer.tsx; 5 tests
**Visual**: all 3 ✓ (reason badge uses full spec labels).
**Follow-up for G14**: SidebarAuthIntegration.test.tsx ADMIN case fails "No QueryClient set" — pass createQueryWrapper() (+ mock getChatReportCount).

### Group 14: Test Review & Gap Analysis
**From Implementation Plan**: testing/backend-testing.md, testing/frontend-testing.md, global/minimal-implementation.md

## Group 14 Complete (wave 8)
**Steps**: 14.1–14.6 · 4 gap tests added (3 backend, 1 frontend); follow-ups fixed (AppPage padding for archive/blocked, SidebarAuthIntegration QueryClient, NotificationKind list 15, architecture.md frontend bullet); route-manifest tests (routeManifest.test.ts, panelPages.ts) and AppPage /account links updated for the new pages.
**Files**: frontend AppPage.tsx, AppPage.test.tsx, SidebarAuthIntegration.test.tsx, MyItemsViewCategory.test.tsx, routeManifest.test.ts, panelPages.ts; backend test_chat_blocks.py, test_term_org_conversations.py, test_conversation_archive.py; architecture.md

## 2026-12-11T12:38:21Z - Implementation Complete

**Total Steps**: 94 completed (14 groups, 8 waves)
**Test Suite**: backend full pytest 2488 passed, 1 failed (known stale test_terms_circle_occurs_on_index_migration.py::test_migration0053_downgradeUpgrade_roundTrip, not from this feature); 3 later gap tests passed separately. Frontend full vitest 246 files / 2870 passed.
**Static checks**: mypy 15 (baseline), ruff 58 (pre-existing baseline; old note said 28), tsc 0, eslint 39 (baseline).
**Suggested standard**: when adding a page under src/app/, update src/test/routeManifest.test.ts and src/test/panelPages.ts in the same group.

## Verification fixes — frontend (2026-12-11)
- Shared whole-number parser: `utils/appHelpers.ts` gains `parseWholeNumber(raw, min, max)` (`parseCapacity` delegates to it); `features/admin/SettingsPage.tsx` drops its own `parseArchiveDays` and uses it with 7–365 (messages unchanged). Test: `test/appHelpers.test.ts` (`parseWholeNumber` table).
- Query-key prefix `"conversation"` moved to the leaf module `hooks/conversationKey.ts`, imported by `hooks/useConversation.ts` and `hooks/useChatSafety.ts`.
- Nav counter badge extracted to `components/layout/NavCounter.tsx` (Chakra token `red.600` instead of `#DC2626`), used by `Sidebar.tsx` and `MobileDrawer.tsx`.
- Inbox polling: `hooks/useConversations.ts` `refetchInterval` is a function that polls every 20 s only while one page is loaded; after „Wczytaj więcej” it stops (writes still invalidate, remount refetches), so no N-page refetch. Test: `test/useConversations.test.tsx`.
- Checks: vitest 246 files / 2877 passed, tsc 0, eslint 39 (baseline).

## Verification fixes — backend and docs (logged 2026-12-11T14:29Z; code from the previous session)
- #1 `admin_moderation._lock_new_report`: locks the reported person's Party (`FOR NO KEY UPDATE`) before the report, so two concurrent bans of the same person serialise instead of deadlocking.
- #2 `inbox.decode_cursor`: a timezone-aware timestamp → 400 (`INVALID_CURSOR_MESSAGE`).
- #3 0124–0125 runbook in `architecture.md` matches `deploy/remote-deploy.sh` (`restart: unless-stopped`, compose wrapper, rollback = downgrade with the new image, then retag `:previous` → `:latest`).
- #10 `admin_alert.{html,txt}.j2` overrides the footer („Powiadomienie dla administratorów…”).
- #11 `ReportRequest.comment` gets a raw `max_length` in the schema (500 after trim checked in the service).
- #12 `CHAT_REPORTED` bell text goes through `clock.fit_notification_message`.
- #13 `unban`/`dismiss_report` log the acting admin.
- #15 `memberships.py` reads profiles via `repository.list_attendee_profiles_by_party_ids`.
- Checks: mypy 15, ruff 58 (baseline); backend pytest re-run in re-verification #1: 2493 passed, 1 known stale (0053) failure; matcher 125; frontend 2877.

## Verification fixes — round 2 (2026-12-11)
- W1: 0124–0125 runbook restore (now step 8) restores into an empty database (`DROP DATABASE aj WITH (FORCE)` + `CREATE DATABASE`, `pg_restore --exit-on-error`, check `alembic_version` = 0123) instead of `pg_restore --clean` into the 0125 database.
- W2: new step 6 — keep `:previous` until the rollback is decided (no deploy re-run; rebuild from the pre-release commit if overwritten). Downgrade is now step 7; cross-references updated. Doc only.
- Round-2 re-check notes applied: step 1 dump wording, step 6 order (7 (a) before rebuild), step 8 `--single-transaction`.
