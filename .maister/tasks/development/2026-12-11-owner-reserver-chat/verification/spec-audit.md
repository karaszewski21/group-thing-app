# Spec Audit — Chat improvements (owner→reserver chat, TERM_ORG, block/report/ban, archive)

## TL;DR
- **Verdict: pass-with-concerns** (⚠️ Mostly Compliant). The spec covers all four requirement parts, the clarifications and the mockups. Most claims about the existing code check out.
- **Findings by severity: Critical 0 · High 1 · Medium 3 · Low 11.**
- **The High finding:** the new `EmailCategory.ADMIN_ALERTS` breaks the e-mail pipeline as written. Rendering raises a `KeyError` on `CATEGORY_LABELS`, the one-click unsubscribe writes a preference row that violates `ck_email_preferences_category`, and the frontend unsubscribe page cannot name the category. Admin report mails would never be delivered.
- **Mediums:** the owner path answers 403 before the item-visibility 404. The attendee-list „Napisz” also appears on withdrawn rows, where it always fails. The separate `/reopen` endpoint departs from the binding technical clarification; it is justified, but nobody has signed off on it.

## Key Decisions
- **The `/reopen` deviation is rated Medium only as a process issue; the design itself is sound.** The open call cannot reopen two kinds of thread. An owner's archived ITEM thread has no live reservation or proposal, and the open call answers 409 „Nie możesz zapytać o własną rzecz” (`conversations.py:65-66`). An organizer's TERM_ORG thread with an attendee who has since withdrawn gets 409 under requirement 5. One reopen function with two entry points keeps the clarification's semantics (`reopened_at`, every participant). Recommendation: accept it and record it in `technical-clarifications.md`.
- **The e-mail issue is rated High, not Critical.** Bells and the nav counter still alert admins, so the core flow survives. Still, one of the three alert channels that scope clarification I5 asks for would fail on every send.
- **The non-CONCURRENT `TERM_ORG` index and the lossy, unguarded downgrades are accepted.** They are consistent with the demo-code, no-back-compat rule.

## Open Questions / Risks
- Should `ADMIN_ALERTS` be unsubscribable? If yes, the CHECK, labels and frontend union must be extended in a migration. If no, the unsubscribe token and footer must be skipped for that category. See H1.
- Should a guest attendee (a profile without an account) get „Napisz” on the attendee list? A thread with a guest can never be read by them.
- May a person who has been blocked (`BLOCKED`) still report the blocker through the API? The UI hides the menu, but the server rules do not say.

---

## 1. Scope and method
- **Mode:** pre-implementation.
- **Inputs read:**
  - `implementation/spec.md`
  - `analysis/requirements.md`, `clarifications.md`, `scope-clarifications.md`, `technical-clarifications.md`
  - `analysis/design-context/INDEX.md`, with the copy extracted from 6 of the 12 mockups
  - the standards INDEX
- **Code verified:**
  - `src/backend/app/messaging/**`, `app/settings/**`, `app/email/{rules,service,rendering,links,router,models}.py`, `app/notifications/**`
  - `app/core/authorization_matrix.py`, `app/groups/{service,infrastructure/repository,application/public_view}.py`, `app/inventory/{service,models,application/reservations}.py`, `app/moderation/text_guard.py`
  - migrations 0071/0119/0121, `tests/test_module_boundaries.py`, `tests/test_app_settings_api.py`
  - frontend messaging, product, term, meetings, admin, email and layout files

## 2. Claims verified as correct (evidence)
| Spec claim | Evidence |
|---|---|
| `_insert_or_reselect`, the `open_*` shape, `item_counterpart`, `OwnItemConversationException` | `app/messaging/application/conversations.py:42-58,180-196` |
| `Access`, `read_only_reason`, `resolve_access`, `term_access`, `_organizer_party_id` | `application/access.py:20-109` |
| The two send checkpoints, `_ensure_writable`, `_READ_ONLY_MESSAGES` | `application/messages.py:36-39,95-138` |
| `bump_last_message_at` (Core, sets `updated_at`), `_audience_filter`, `select_inbox_rows` (`INBOX_LIMIT = 100`, filters `last_message_at IS NOT NULL`), `sum_unread`, keyset `list_messages_page` | `infrastructure/repository.py:30,95-124,165-176,207-305` |
| The limiter is 20 new conversations per hour, per process | `application/send_limiter.py:24,40-52` |
| `ConversationKind` is VARCHAR(10) with no CHECK; `TERM_ORG` has 8 characters | `messaging/models.py:20-24,64-71` |
| `NotificationKind` column is 30 characters long and has no CHECK; `NotificationEntry.topic_id`; batched `create_notifications` | `notifications/models.py:37-68,79-81`; `notifications/service.py:40-122` |
| `_idempotency_key` and `want_match_key` template; `KIND_RULES`, `CATEGORY_DEFAULTS`, `VISIBLE_CATEGORIES` | `email/service.py:68-75`; `email/rules.py:28-63,124` |
| `email_messages.category` has no CHECK (VARCHAR(30)); `idempotency_key` is unique | `email/models.py:110,155-157` |
| Settings: lock, then `updated_at` compare (409), then `ValueError` 400; `extra="forbid"` full replace; `SETTINGS_KEYS` | `settings/service.py:89-107`; `settings/schemas.py:29-36`; `tests/test_app_settings_api.py:20` |
| Core-ref settings ACL template; `app.settings` imported only by `main.py` | `scenes/infrastructure/settings_acl.py`; `tests/test_module_boundaries.py:11,226` |
| `lock_party` uses `FOR NO KEY UPDATE` | `scenes/infrastructure/party_acl.py:12-15` |
| Rows 53/54 are GET READ / POST EDIT on `^/api/conversations(/.*)?$`; no PUT/DELETE row exists, so a new row 93 is needed; no `/api/admin` catch-all, so row 94 is needed | `core/authorization_matrix.py:242-243,298-329` |
| Reservation open statuses are `PENDING`/`CONFIRMED`; `reserved_by_user_id`; `inventory.service.get_reservation` is exported | `inventory/models.py:121-125,299`; `groups/infrastructure/visibility.py:33`; `inventory/service.py:67,114` |
| `SwapProposal.listing_item_id`/`proposer_party_id`, partial PROPOSED indexes | `groups/models.py:518-547` |
| A single current organizer per group; the organizer is the person party | `groups/infrastructure/repository.py:341-351`; `groups/application/circles.py:470-477` |
| Term-page visibility `can_view_content` = PUBLIC or `is_member`, which matches spec requirement 5 step 2 (`is_in_circle`) | `groups/application/public_view.py:404` |
| `organizer_party_id` is set whenever a leadership exists, so the frontend gate works | `groups/application/public_view.py:233-262`; `api/groups.ts:266` |
| Frontend: `ItemPartyReservationResponse.reservation_id` + `role`, `SwapProposalOfferResponse.id`, `GET_OR_CREATE`/`KIND_CHIP`/`HEADER_LINE`/`READ_ONLY_BANNER`/`CHAT_LABEL` exhaustive Records, `CONVERSATIONS_KEY`, `/messages` protected, admin nav in `Sidebar`/`MobileDrawer`, Chakra `UserScenesPage` | `api/itemActions.ts:40-49`; `api/termItemListings.ts:103-114`; `hooks/useOpenConversation.ts:22`; `features/messages/InboxPage.tsx:11`; `ThreadPage.tsx:19-33`; `hooks/useConversations.ts:6`; `routing/paths.ts:197`; `components/layout/Sidebar.tsx:71`; `MobileDrawer.tsx:109` |
| Migration templates: 0119 int column + named CHECK with `lock_timeout`; 0121 downgrade deleting mail and bells of a removed kind; 0071 kind-specific index | `alembic/versions/0119_user_scene_library.py:96-116`; `0121_multiple_swap_proposals.py:140-148`; `0071_event_conversations.py:45` |
| Existing test files to update exist | `tests/test_item_conversations.py`, `test_conversation_inbox.py`, `test_messaging_repository.py`, `test_authorization_matrix.py`; FE `ThreadPage.test.tsx`, `InboxPage.test.tsx`, `TermPage.test.tsx`, `TermAttendeesPage.test.tsx`, `SettingsPage.test.tsx`, `AccountView.test.tsx`, `threadViewState.test.ts`, `useConversations.test.tsx`, `useOpenConversation.test.tsx`, `ssrSafety.test.tsx` |
| Terms are never hard-deleted, so the `TERM_ORG` `term_id` FK without ON DELETE is safe | no `delete(Term)` in `app/groups` |

The requirements are covered: every item of requirements.md parts 1–4, scope decisions C1–C3, I1–I6 and all four technical clarifications map to spec requirements 1–23 and the API table. Copy was compared with 6 mockups (read-only states, thread menu, inbox/archive, admin queue, term ask, attendee list). Spec copy matches, apart from the notes in L7.

## 3. Critical issues
None.

## 4. Important gaps

### H1 — `EmailCategory.ADMIN_ALERTS` breaks mail rendering and unsubscribe (High)
**Spec reference:** Key Decision 16; "Notifications and e-mail"; data model note at spec line 227: "`EmailCategory.ADMIN_ALERTS` is code-only: `email_messages.category` has no CHECK, and no preference row is ever written for it."

**Evidence:**
- **Rendering fails.** `app/email/rendering.py:69-73` reads `values["category_label"] = CATEGORY_LABELS[rule.category]` for every NOTIFICATION. `CATEGORY_LABELS` (`email/rules.py:65-68`) holds only RESERVATIONS and WANTS. Every `CHAT_REPORTED` mail would raise a `KeyError` at send time, retry and end FAILED.
- **Every notification mail gets an unsubscribe token.** `email/sending.py:414` calls `sign_unsubscribe(row.party_id, row.category)`. `links._TOKEN_CATEGORIES` is derived from `KIND_RULES` categories (`email/links.py:22`), so ADMIN_ALERTS would get a token.
- **Unsubscribing fails with a 500.** `email/router.py:154-168` writes `set_preference(db, party, target.category, False)` for scope `category`. `email_preferences` has `ck_email_preferences_category` with a fixed list that lacks ADMIN_ALERTS (`email/models.py:197-201`, migration `0110_email_tables.py:147-149`). The insert raises an IntegrityError and the endpoint answers 500. The spec's claim that no preference row is ever written is wrong.
- **The frontend cannot read the link.** `EMAIL_CATEGORY_LABELS` (`features/email/unsubscribeToken.ts:4-7`) and `parseUnsubscribeCategory` treat an ADMIN_ALERTS token as unreadable.

**Category:** Incorrect assumption about existing code / unimplementable as written.

**Severity:** High. The e-mail alert channel required by I5 and technical clarification 2 fails on every send. The planned test („two reports → one mail”) checks only enqueue, so it would not catch this.

**Recommendation:** pick one of two options.
- **(a) Make it a real category.** Add `CATEGORY_LABELS[ADMIN_ALERTS]` (for example „Powiadomienia administratora”). Extend `ck_email_preferences_category` in migration 0125 (the downgrade deletes those preference rows first). Add the frontend `EmailCategory` union and label.
- **(b) Make it non-unsubscribable.** Add the label but exclude ADMIN_ALERTS from `_TOKEN_CATEGORIES` and from the template's unsubscribe footer and `List-Unsubscribe` header.

Either way, add a rendering test for `CHAT_REPORTED`.

### M1 — Owner path answers 403 before the item-visibility 404 (Medium)
**Spec reference:** "Open paths → ITEM owner path" steps 1–5 ("The caller is not the owner → 403 … `can_view_item` is not needed").

**Evidence:**
- `standards/backend/models.md`: "every item path through `item_visibility.can_view_item`/`require_item_visible` first so hidden items 404 before 403/409".
- The existing non-owner path does check `groups_acl.can_view_item` (`conversations.py:75`).
- As written, a non-owner sending `reservation_id` for a PRIVATE or soft-deleted item they cannot see gets 403. That tells them the item exists.

**Category:** Incorrect (standards conformance).

**Recommendation:** when `reservation_id`/`proposal_id` is set and the caller is not the owner, run `can_view_item` (and the deleted check) first and answer 404, then 403.

### M2 — „Napisz” on withdrawn attendee rows always fails (Medium)
**Spec reference:** Requirement 8: „Napisz” on every attendee row except the organizer's own. Requirement 5: `party_id` must have an active attendance, else 409.

**Evidence:**
- `TermAttendeesPage` renders withdrawn rows (`features/meetings/TermAttendeesPage.tsx:341,378`: `attendee.withdrawn`, the refund cases).
- The organizer would see a button that always answers 409 „Ta osoba nie jest zapisana na ten termin.”.
- Guest profiles without an account (`users/service.py:175-190`, `has_account`) would get a thread they can never read.

**Category:** Ambiguous / incomplete.

**Recommendation:** hide „Napisz” when `attendee.withdrawn`. Decide whether guest attendees get it (hide, or 409 server-side).

### M3 — `POST /api/conversations/{id}/reopen` deviates from the technical clarification (Medium, process)
**Spec reference:** Key Decision 13; requirement 19; API table.

**Binding input:** `technical-clarifications.md`: „Wznów rozmowę” (which uses the same open call).

**Assessment:** the deviation is necessary. See Key Decisions above, with the evidence at `conversations.py:65-66` and requirement 5's attendee rule. It is minimal: one function, a matrix row 54 POST that already exists, and no new semantics. A small missing detail: the spec should say that `/reopen` on a non-archived or otherwise read-only conversation returns the unchanged response (it does, „no-op”), and that it is idempotent under concurrent calls (a plain UPDATE, fine).

**Recommendation:** record the decision in `technical-clarifications.md` (or get the user to confirm it), then accept.

## 5. Minor discrepancies (Low)
1. **L1 — Wrong re-export claim.** The spec says `get_swap_proposal` is "re-exported via `app/groups/service.py`". It is not. It exists only in `groups/infrastructure/repository.py:1131` and is used internally (`term_item_listings.py:1226,1444`). The messaging `inventory_acl` also does not export `get_reservation` today (`messaging/infrastructure/inventory_acl.py:20-25`). Add both exports, through `groups/service.py` and the two messaging ACLs, to "New Components".
2. **L2 — Pagination risk is misdescribed.** With a descending keyset on `(last_message_at, id)`, a row that gets a new message while the user pages jumps above the cursor. It is *skipped* on later pages until a refetch; it is not duplicated. Also, a conversation reopened without a new message keeps its old `last_message_at`, so after „Wznów” it can land deep in „Aktywne” rather than on top. Either accept and document this, or order the active view by `greatest(last_message_at, reopened_at)`.
3. **L3 — Mail day ignores quiet hours.** The mail key uses the plain Warsaw date. Wants use `rules.want_match_day` (from 22:00 it counts as the next day). A report at 23:00 (mailed at 07:00, key D) followed by one at 08:00 (key D+1) sends two mails within an hour. Reuse the quiet-hours day shift.
4. **L4 — TERM_ORG open on a soft-deleted group.** Requirement 5 step 1 answers 404 when the group is soft-deleted, even if the caller's thread exists. That conflicts with the shared open shape ("If it exists … return 200") and with TERM, which returns an existing read-only thread. State which one applies.
5. **L5 — Leftover sent mails after downgrade.** The 0124 downgrade deletes only *unsent* `CHAT_REPORTED` mails. Sent or failed rows keep `category='ADMIN_ALERTS'`, which the old code's non-native `Enum` (`email/models.py:41-48,155`) cannot load (`LookupError`). Delete every `notification_kind='CHAT_REPORTED'` row, or document why it is safe.
6. **L6 — No `viewer` prop.** `PartyReservationActions` has no `viewer` prop (`features/product/PartyReservationActions.tsx:23-28`). The gate „viewer === OWN” has to come from the render site `ItemPickupActions.tsx:242-262` (case `"own"`) as a new prop.
7. **L7 — ThreadPage details.**
   - `showSender = conversation.kind !== "ITEM"` (`ThreadPage.tsx:92`) must also exclude TERM_ORG.
   - `HEADER_LINE` becomes exhaustive, but the mockups show a header line only for ARCHIVED („· w archiwum” suffix) and ORGANIZER_CHANGED (subtitle replaced). List the copy for every reason, or say which are blank.
   - The ORGANIZER_CHANGED banner copy („Organizator się zmienił — rozmowa jest tylko do odczytu.”) and the five `_READ_ONLY_MESSAGES` 409 texts are not stated in the spec.
   - The server rule for a report by a `BLOCKED` caller is undefined.
8. **L8 — Report error table incomplete.** The report API table omits 503 when `check_text` is unavailable (`text_guard.py:101-105`). The new `TextField.CHAT_REPORT_COMMENT` also needs a `MESSAGES` entry (`text_guard.py:42`).
9. **L9 — Notification kind union is not optional.** Spec line 352 says "If the frontend notification kind union lists kinds". It does (`api/notifications.ts:3-20`). Make `CHAT_REPORTED` a definite change.
10. **L10 — Nav counter cost.** The admin nav counter reuses `useAdminChatReports("NEW")`, which loads up to 100 rows with snapshots on every admin page, and no refresh interval is set. A count-only field or endpoint, or at least a stated `staleTime`/poll, would make it cheaper and clearer.
11. **L11 — `ItemDetailPage.test.tsx:1050` stays valid.** That test („own: … no reserve or chat”) has no `party_reservation` or proposals, so it remains correct. The new owner-button assertions need new fixtures or tests rather than a change to that one.

## 6. Clarification needed
- **H1:** should admin alerts be unsubscribable, or always-on?
- **M2:** should guest (account-less) attendees get „Napisz”?
- **L4:** should TERM_ORG open on a soft-deleted group return the existing read-only thread (as TERM does) or 404?
- **L7:** may a blocked person report the blocker through the API?
- **M3:** user sign-off on the `/reopen` endpoint.

## 7. Extra features (not in requirements)
- `POST /api/conversations/{id}/reopen` (M3; justified).
- `archive_after_days` on `ConversationResponse` and `InboxPage`, `term_id` and `counterpart_is_organizer` on summaries. These are supporting fields required by the mockups' copy and actions, so they are acceptable.

## 8. Recommendations (ordered)
1. Fix H1 in the spec: choose option (a) or (b), list the migration, label and frontend changes, and add a rendering test.
2. Amend the owner path to check visibility first (M1). Hide „Napisz” on withdrawn rows and decide on guests (M2).
3. Record the `/reopen` decision (M3).
4. Fold L1–L11 into the spec or the implementation plan. None of them blocks planning.
