# Codebase Analysis Report

## TL;DR
- Messaging (`app/messaging`) has 4 conversation kinds (ITEM/GROUP/TERM/EVENT). There is no participants table: access is worked out on every request in `access.py`. ITEM threads are 1:1 and keyed by (item, asker, owner), and the asker is always the caller.
- (1) Owner→reserver chat is the smallest change. Add an owner-side open path that reuses the same ITEM key with asker = reserver. Today `OwnItemConversationException` is the only blocker.
- (2) Chat before RSVP needs a new 1:1 kind (e.g. `TERM_ORG`). `TERM` is a single shared chat for each term, and it is gated on attendance or organizer status.
- (3) Blocking and reporting don't exist anywhere. They need new tables and admin routes, and they should reuse the scene-blocking and moderation-queue patterns.
- (4) Archiving doesn't exist. It needs an `AppSettings` column, a scheduled job, and filters in the inbox, unread count and read-only paths.

## Key Decisions
- Reuse the ITEM conversation for owner→reserver (key `(item_id, asker=reserver, owner=me)`). Don't add a new kind. This keeps one thread per pair, whichever side opens it first.
- Add a new 1:1 kind for asking a term organizer before RSVP. Don't loosen access to the shared `TERM` chat, which would expose the attendee conversation to strangers.
- Model blocking as a per-party `party_blocks` table that is enforced through a new `ReadOnlyReason` (`BLOCKED`). In GROUP/TERM/EVENT chats a block can only hide messages; it cannot stop them.
- Put report review under the admin moderation area (`/api/moderation`, matrix row 65, or a new ADMIN row 93+). Follow the `UserScenesPage` admin list/queue template.
- Implement archiving as a soft `archived_at` set by a job, with the read-only reason `ARCHIVED`. Store N in the `app_settings` singleton with a named range CHECK. The job interval stays a plain constant, as the standard requires.

## Open Questions / Risks
- Product semantics for (1): may the owner message only the current reserver, or also swap proposers and past or cancelled reservers? Should the rate limit for new ITEM threads apply to owners?
- Semantics for (2): what happens to the pre-RSVP thread when the organizer changes, the group is soft-deleted or the term ends? Should it become read-only? Should anonymous users be sent to `AuthSheet`? Should private-circle terms be excluded?
- Semantics for (3): is a block mutual or one-way? Do reports cover accounts, messages or conversations? Is there an account-level ban? There is no ban concept and no admin notification channel today; admins only poll list pages.
- Semantics for (4): archive (hidden and read-only, restorable when a new message arrives?) or hard delete? Are GROUP/TERM/EVENT chats archived as a whole? Does this have GDPR implications?
- `ensure_no_contact_info` is not applied to messages today. Moving more 1:1 traffic between strangers may call for it.
- The send limiter is in memory and per process, so the limits are not shared across workers.
- A new kind touches every exhaustive kind switch, on the backend (access, responses, inbox labels, `_audience_filter`) and the frontend (`KIND_CHIP`, `LeadingVisual`, `CHAT_LABEL`, `HEADER_LINE`, `GET_OR_CREATE`). That makes regressions more likely.
- There is no index on `conversations.last_message_at`. The archive job may need one, built CONCURRENTLY in its own revision.

---

## Summary
The messaging bounded context is self-contained and reaches other modules through ACLs (`groups_acl`, `events_acl`, `inventory_acl`, `users_acl`, `organizations_acl`). Access is recomputed on open and again under a conversation lock on send, so blocking and archiving fit naturally as extra read-only reasons. Requirements 1 and 2 extend open/access paths. Requirements 3 and 4 are new capabilities, and they have clear templates in the codebase: scene blocking, the moderation queue, `app_settings`, `plans` range CHECKs, and the `sweep_superseded_media` batch job.

---

## Files Identified

### Primary Files (backend, `src/backend/`)

**app/messaging/models.py**
- `ConversationKind` ITEM/GROUP/TERM/EVENT is a non-native VARCHAR(10), so a new kind name must be at most 10 characters.
- `Conversation` columns: `item_id`, `group_id`, `term_id`, `event_id`, `asker_party_id`, `owner_party_id`, `last_message_at`.
- Partial unique indexes for each kind. `Message.body` is at most 1000 characters. `ConversationRead` stores `last_read_at`.
- There are no archive, hidden or block columns.

**app/messaging/access.py**
- `read_only_reason()` (l.28) and `resolve_access` (l.88).
- ITEM: asker or owner only (l.88-97). GROUP (l.46-56). EVENT (l.76-85).
- TERM `term_access` (l.59-73) requires organizer (`is_in_circle(organizer_only=True, include_deleted=True)`) or `has_active_attendance`. This is the RSVP gate behind requirement 2.

**app/messaging/application/conversations.py**
- `open_item_conversation` (l.315-344): the caller is always the asker (l.338). The owner comes from `inventory_acl.get_owner_party_id`.
- `if owner == me: raise OwnItemConversationException` (l.323-324) is the blocker for requirement 1.
- Also: `can_view_item` (l.332), the rate limit (l.334/343) and the `_insert_or_reselect` race savepoint.
- `open_term_conversation` (l.369-389). `PublicGroupChatException` (l.362).

**app/messaging/application/messages.py**
- `send_message` (l.89-134) runs in this order:
  1. access check, then `_ensure_writable`
  2. trim, then limiter
  3. commit
  4. `check_text(MESSAGE_BODY)` (l.115)
  5. lock the conversation, then re-check access and writability (l.127-128)
  6. insert
- Steps 1 and 5 are where blocking and archiving would be enforced.

**app/messaging/router.py**
- Routes under `/api/conversations`: inbox, `unread-count`, POST `/item|/group|/term|/event`, GET `/{id}`, `/{id}/messages`, POST `/{id}/messages`, `/{id}/read`.

**app/messaging/schemas.py**
- `ReadOnlyReason` Literal (GROUP_DELETED/GROUP_PUBLIC) and the response shapes.

**app/messaging/infrastructure/repository.py**
- Finders (l.47-85), `lock_conversation_for_send` (l.129), `insert_message` (l.141).
- `_audience_filter` (l.204-240) is the inbox visibility for each kind.
- `select_inbox_rows` (l.261), `sum_unread` (l.291), `last_messages_for` (l.327).

**app/messaging/send_limiter.py**
- In memory: 30 messages/min and 20 new ITEM threads/hour, 429 when exceeded.

**app/settings/{models,schemas,service,router}.py**
- `AppSettings` singleton, full-replace update.
- `update_settings` (l.85-102): `updated_at` compare (409) first, then validation (Polish 400).
- ADMIN matrix row 83. This is where N days goes.

**app/main.py**
- Scheduler in the lifespan (l.268-352, AsyncIOScheduler, coalesce). Interval constants at l.91-102.
- Job templates: `_run_attendance_close` (l.110-117) and `_run_email_send` (l.173-191, the `TRANSACTION_CONFLICTS` warning).

**app/core/authorization_matrix.py**
- Rows 53 (GET READ) and 54 (POST EDIT) cover `^/api/conversations(/.*)?$`.
- PUT/DELETE routes and admin routes need new rows. The highest row is 92, so the next is 93.

### Related Files (backend)
- **app/groups/application/term_item_listings.py**: `_take` (l.900-985) sends `TERM_ITEM_LISTING_TAKEN` to the owner and `ITEM_RESERVED_FOR_PICKUP` to the taker, with `link_path = item_path`. `_take_messages` (l.859-878) tells the owner to „ustalcie szczegóły na czacie”, but the owner cannot open a chat. `SWAP_PROPOSED` (l.1135).
- **app/groups/application/reserved_by.py** (l.55-69): `ReservedByResponse {by_name, by_me}` exposes no party id.
- **app/inventory** (`create_reservation`, `Reservation.reserved_by_user_id`/`giver_user_id` are account user ids). Resolve the party with `users_acl.get_party_id_by_account_user_id`.
- **app/notifications/models.py** (l.37-68): `NotificationKind` has no message or admin kinds. `Notification.reservation_id` exists.
- **app/messaging/infrastructure/*_acl.py**, **app/groups/application/chat_audience.py**.
- **app/moderation/** (router, `ModerationDecision` audit log with subjects PHOTO/PRODUCT_TEXT/MEDIA, row 65). `rules.py:34 ensure_no_contact_info`. `text_guard.py:101 check_text` (a new `TextField` for the report reason).
- **app/scenes/models.py:90** `blocked_at`. **scenes/router.py** `admin_user_router` (l.37), list with blocked filter (l.116-126), PUT `{id}/blocked` (l.129-137). **scenes/service.py** `set_user_scene_blocked` (l.653-670, idempotent). This is the blocking template.
- **app/plans/models.py:45-50** (`ck_<table>_<col>_range`) and **plans/service.py:96-107** (Polish range messages).
- **app/media/service.py:188-224** `sweep_superseded_media`: `LIMIT … FOR UPDATE SKIP LOCKED` inside `DELETE … RETURNING`. This is the batch template for the archive job.
- **alembic/versions/0061_messaging.py**, **0071_event_conversations.py**, **0119_user_scene_library.py** (int column + CHECK template), **0122** (last `app_settings` change). The next revision is 0124.

### Primary Files (frontend, `src/frontend/src/`)
- **api/conversations.ts**: `ConversationKind` and `ReadOnlyReason` unions, `ConversationBase`. `counterpart_name` is set for ITEM only, and there is no counterpart party id. `MessageResponse` has no `sender_party_id`. Also `getOrCreate*` and `chatErrorMessage`.
- **hooks/useOpenConversation.ts**: `GET_OR_CREATE: Record<ConversationKind, fn>`. **hooks/useOpenAndNavigate.ts**.
- **features/messages/InboxPage.tsx**: `KIND_CHIP` (361), `LeadingVisual` (395, exhaustive), `previewSender` (419).
- **features/messages/ThreadPage.tsx**: `CHAT_LABEL` (19), `HEADER_LINE`/`READ_ONLY_BANNER` (25-33), `ThreadContent` (87-114), `ThreadHeader` (116-162). The header has no action menu, which is the place for "⋯ Zablokuj / Zgłoś". **threadViewState.ts** `resolveThreadView`.
- **features/product/PartyReservationActions.tsx**: "Zarezerwowane przez {buyerName}" (56-65). This is the best place for "Napisz do odbiorcy" when `role === GIVER`. **SwapProposalList** is the place for "Napisz do proponującego".
- **features/product/blocks/ItemChatButton.tsx**: hidden for `view.kind === "own"` (l.15).
- **api/itemActions.ts**: `ItemPartyReservationResponse` (36-49) has `reservation_id` but no counterparty id. `SwapProposalOfferResponse` has `proposer_party_id`.
- **features/terms/TermChats.tsx** (l.16, `showTermChat` requires attendee or organizer), **TermSignUp.tsx** (non-attendee branch 72-102), **termViewState.ts** (118-128). `PublicCircleResponse.organizer_party_id` is in `api/groups.ts` (248-266).
- **features/admin/SettingsPage.tsx** (`SettingsDraft` 92-98, `handleSubmit` 150-153), **api/settings.ts**, **hooks/useAppSettings.ts**. Numeric input templates: `PointsConfigPage.tsx`/`pointsConfigForm.ts`, `PlansPage.tsx`/`plansForm.ts`.
- **features/admin/UserScenesPage.tsx** + **hooks/useAdminUserScenes.ts**: the template for a reports queue. Nav: `Sidebar.tsx` (63-74) and `MobileDrawer.tsx` (82-109).

### Related Files (frontend)
- `features/product/ItemPage.tsx:26` (chat in context). `ItemPickupActions.tsx` (`showSection` 139-142, own case 242-261, "Piszę do" 623-627). `itemActionsViewState.ts` (own case 196-207). `ItemStatus.tsx:55-56`.
- `features/items/MyItemsView.tsx` (`decisionFor` 213-260), `ReservedItemsView.tsx` (footer 129-149).
- `features/meetings/TermAttendeesPage.tsx` (`TermHeadCard` 278-320, `TermAttendeeRow` 338+ with `party_id`).
- `NotificationBell.tsx`, which follows the server `link_path`, so no frontend change is needed for new link targets.
- `components/shared/ConfirmDeleteDialog.tsx` (block confirmation) and `ModalSheet.tsx` (report with reason).

---

## Current Functionality

### Key Components/Functions
- **open_item_conversation**: get-or-create, with the caller as the asker. Creating a thread about your own item is refused.
- **open_term_conversation / term_access**: one shared chat for each term, for the organizer plus active attendees.
- **resolve_access / read_only_reason**: computed for each request. Read-only reasons today are GROUP_DELETED and GROUP_PUBLIC.
- **send_message**: double access check (before and after moderation, the second under a lock). No notification or e-mail on a new message (`EmailCategory.MESSAGES` exists, but nothing produces it).
- **_audience_filter**: inbox visibility for each kind. For TERM it covers attended term ids or led groups.
- **load_settings / update_settings**: singleton, full replace, optimistic `updated_at`.

### Data Flow
1. The frontend calls `useOpenAndNavigate.open({kind, id})`.
2. This hits `POST /api/conversations/{kind}`, which runs access via the ACLs and then insert-or-reselect.
3. The thread route at `/messages/{id}` loads it, then `useThread` polls every 5 s.
4. On send: `POST /{id}/messages` → limiter → `check_text` → lock + re-check → insert, updating `last_message_at`.
5. Inbox: `GET /api/conversations` via `_audience_filter`, plus the unread sum (polled every 20 s).

Reservation flow: `POST /api/items/{id}/take` → `_take` → notifications to the owner and the taker. Only the taker gets a chat entry point, the "Napisz do właściciela" button.

---

## Dependencies

### Imports
- `groups_acl` (`has_active_attendance`, `is_in_circle`, `get_chat_audience_for_party`, `can_view_item`), `events_acl`, `inventory_acl` (`get_owner_party_id`), `users_acl` (`get_caller_party_id`, `get_party_id_by_account_user_id`), `organizations_acl`, moderation `check_text`, and the send limiter.

### Consumers
- **app/main.py**: router mount, and the scheduler where the new archive job will go.
- Frontend: InboxPage, ThreadPage, ItemChatButton/ItemPickupActions, TermChats, TermAttendeesPage, EventChat, GroupDetailsPage, the unread badge.

**Consumer Count**: about 10 files. **Impact Scope**: Medium-High. A new kind or new read-only reasons touch every exhaustive switch.

---

## Test Coverage

### Test Files
- Backend (`src/backend/tests/`): `test_conversation_messages.py` (helpers l.33-121: `_auth`, `_register`, `_create_inventory`, `_create_item`, `_item_thread`, `_send`, `_RejectingClassifier`), `test_item_conversations.py`, `test_group_term_conversations.py`, `test_event_conversations.py`, `test_conversation_inbox.py`, `test_messaging_repository.py`, `test_messaging_cross_context.py`, `test_message_send_limiter.py`, `test_messaging_migration.py`.
- Backend, also relevant: `test_app_settings_api.py` (`SETTINGS_KEYS` exact set l.20, 400/409/403 cases), `test_plans_migration.py`, `test_user_scene_migration.py`, `test_user_scene_blocking.py`, `test_media_sweep.py`, `test_term_attendance_close.py`, `test_authorization_matrix.py`. The `reset_message_limiter` autouse fixture is in `conftest.py:174`. Backdate with `update(Message).values(created_at=…)`.
- Frontend (`src/frontend/src/test/`): ThreadPage, threadViewState, InboxPage, MessageComposer, messagesRoutes, useThread, useConversations, useOpenConversation, chatErrorMessage, ItemDetailPage, itemActionsViewState, MyItemsView, ReservedItemsView, TermPage, termViewState, TermAttendeesPage, NotificationBell, SettingsPage, UserScenesPage, ConfirmDeleteDialog, themeTokenUsage.

### Coverage Assessment
- Messaging coverage is good, at both the integration and the view-state level.
- Tests that must change:
  - `ItemDetailPage.test.tsx:1050` asserts the owner has no chat.
  - `TermPage.test.tsx:582-591` is the chat entry-point table.
  - `test_app_settings_api.py` has the exact `SETTINGS_KEYS` set.
  - `OwnItemConversationException` tests will need updating.
- Gaps: no tests exist for blocking, reporting or retention, because the features don't exist.

---

## Coding Patterns

### Naming Conventions
- Backend: `snake_case` modules; `infrastructure/<other>_acl.py`; named constraints `pk_`/`fk_`/`ix_`/`uq_`/`ck_<table>_<col>_range`; Polish user-facing errors.
- Frontend: PascalCase components in `features/<domain>/`, `use*` hooks in `src/hooks/`, a pure `resolve…View()` in `*ViewState.ts`, and `api/*.ts` clients.

### Architecture Patterns
- Bounded contexts that talk only through ACLs. Access is computed, never stored. Optimistic locking with `updated_at` (409). `mapped_transaction_conflicts` for writes.
- Frontend: TanStack Query hooks, a discriminated view state, and the routing facade.
- Anti-patterns to avoid:
  - range validation in Pydantic
  - validating before the `updated_at` compare
  - configurable job intervals
  - caching settings
  - job `FOR UPDATE` without `SKIP LOCKED`
  - re-raising in jobs
  - cross-module imports
  - writing notifications directly
  - unnamed constraints
  - a table and a column in one revision
  - a participants table

---

## Complexity Assessment

| Factor | Value | Level |
|--------|-------|-------|
| File count | ~25 backend + ~25 frontend touched across 4 features | High |
| Dependencies | 5 ACLs + moderation + settings + scheduler | Medium |
| Consumers | ~10 | High |
| Test Coverage | Good for existing messaging; none for new features | Medium |

### Overall: Complex
The four requirements are independent. Requirement 1 is small (Low-Medium). Requirement 2 is moderate: a new kind touches every switch. Requirement 3 is the largest: new tables, enforcement in every kind, and an admin queue. Requirement 4 is moderate: a setting, a job and filters, plus migrations.

---

## Key Findings

### Strengths
- Access is re-checked under a lock on send, so new read-only reasons (BLOCKED/ARCHIVED) slot in cleanly.
- The ITEM unique key already makes owner- and reserver-opened threads the same thread.
- Ready templates exist for everything new: scene blocking, `app_settings` plus a CHECK, the media sweep job, and the admin list pages.

### Concerns
- The asymmetric copy already promises a chat ("ustalcie szczegóły na czacie") that the owner cannot open.
- No counterpart party id is exposed in reservation or conversation DTOs, so the owner-side open path must resolve it server-side (from `reservation_id` or the proposal).
- There is no admin notification mechanism for reports.
- The limiter is per process.

### Opportunities
- Fill `Notification.reservation_id` on `TERM_ITEM_LISTING_TAKEN` and offer an "open chat" link.
- Apply `ensure_no_contact_info` to messages (optional, a product decision).

---

## Impact Assessment
- **Primary changes**: `app/messaging/{models,access,schemas,router}.py`, `application/{conversations,messages}.py`, `infrastructure/repository.py`, `app/settings/*`, `app/main.py`, `app/core/authorization_matrix.py`, new migrations 0124+, and possibly `app/moderation/*` or a new reports module.
- **Related changes**: `term_item_listings.py` (notification copy and link), the `groups_acl`/`users_acl` additions; frontend `api/conversations.ts`, `useOpenConversation.ts`, `InboxPage.tsx`, `ThreadPage.tsx`, `threadViewState.ts`, `PartyReservationActions.tsx`, `SwapProposalList`, `TermChats.tsx`/`TermSignUp.tsx`, `SettingsPage.tsx`, a new admin reports page plus nav.
- **Test updates**: the test files listed above, plus new migration tests for each revision and new matrix rows in `test_authorization_matrix.py`.

### Risk Level: Medium-High
There are many exhaustive kind switches. Privacy and abuse semantics (blocking, what a stranger can see before RSVP) are open. Archiving changes data visibility. Several migrations are involved, with no image-only rollback.

---

## Recommendations

**Requirement 1, owner→reserver (modify existing):**
- Add an owner-side open path: either `POST /api/conversations/item` with an optional `counterpart` (`reservation_id` or `proposal_id`) or a separate endpoint.
- Validate that the caller is the owner (the giver) and that the counterpart has an active reservation or a pending swap proposal.
- Create the thread with asker = the reserver's party, resolved via `users_acl.get_party_id_by_account_user_id`.
- Skip or relax the new-thread rate limit for owners.
- Frontend: a "Napisz do odbiorcy" button in `PartyReservationActions` (GIVER) and in `SwapProposalList`, and optionally in "Moje rzeczy".
- Update the `ItemDetailPage` test.

**Requirement 2, ask the organizer before RSVP (new kind):**
- Add a `TERM_ORG`-style kind (≤ 10 characters) keyed `(term_id, asker, owner=organizer party)` with a partial unique index (a new revision).
- Access: the asker is any logged-in user who can view the term (public circle, or private member). The owner is a current organizer.
- Decide what happens when the organizer changes or the term ends; probably read-only.
- Extend every kind switch on both stacks.
- Frontend: an entry point in the non-attendee branch of `TermSignUp`/`TermChats`.

**Requirement 3, block and report (new capability):**
- New tables in their own revision: `party_blocks(blocker_party_id, blocked_party_id, created_at, uq pair)` and `user_reports(reporter, reported, conversation_id?, message_id?, reason ≤ N, status, resolved_at)`.
- Login routes `PUT`/`DELETE /api/conversations/{id}/block` and `POST /api/conversations/{id}/report`, which need new matrix rows. Pass the reason through `check_text` with a new `TextField`.
- Enforcement:
  - `ReadOnlyReason` BLOCKED in 1:1 kinds (ITEM, TERM_ORG), applied in both `send_message` checks and in the open paths.
  - Group, term and event chats can only hide messages.
- ADMIN reports queue modelled on `UserScenesPage`, with new ADMIN rows. An account-level ban is out of scope unless requested.

**Requirement 4, archiving (new capability):**
- Add `app_settings.message_archive_days` (int, server default, `ck_app_settings_message_archive_days_range`, Polish 400 in the service, wired into the full-replace request and response, `SettingsPage` and `test_app_settings_api.py` `SETTINGS_KEYS`).
- Add `conversations.archived_at` in a separate column revision. Build the `last_message_at` index CONCURRENTLY in its own revision if needed.
- Add an `_run_message_archive` job: a constant interval, batches using `SKIP LOCKED`, `load_settings` read on every run, one WARNING on conflicts, logged and never re-raised.
- Filter archived conversations out of the inbox and unread count and expose a read-only `ARCHIVED` reason. Decide whether a new message un-archives.

---

## Next Steps
Invoke the gap-analyzer. Resolve the product questions in "Open Questions / Risks" with the user, in Polish, before writing the specification. Consider splitting the work into four independently shippable parts in this order: 1 → 2 → 4 → 3.
