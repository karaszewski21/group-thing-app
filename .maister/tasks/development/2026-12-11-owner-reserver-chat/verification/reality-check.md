# Reality Check (re-verification #1 after fixes): chat improvements

## TL;DR
- **Status: ⚠️ Issues Found, minor. Nothing blocks deployment.** All four of the user's asks are still solved end to end: the owner can chat with the reserver, a user can ask the term organizer before RSVP, users can block and report to the admin, and conversations archive after the number of days set in admin settings.
- **The fixes are in the code and tested.** I checked every fix listed at the end of `implementation/work-log.md` in the source. Each code fix has a test that targets it, and the suites pass: backend 2493 with the 1 known stale 0053 failure, matcher 125, frontend 2877, static checks at baseline. I read those results from `verification/test-suite-results.md` and did not re-run the suites.
- **Admin alert mail footer (previous R3): fixed.**
  - `app/email/templates/admin_alert.{html,txt}.j2` override `{% block footer %}` with „Powiadomienie dla administratorów {brand}, wysyłane niezależnie od ustawień powiadomień.”.
  - `base.*.j2` now wrap the footer in that block.
  - `test_renderAdminAlert_subjectCtaAndMessage_adminFooterNoUnsubscribe` checks both the HTML and the text part. It asserts the new copy is present, and that „Wiadomość o Twoim koncie”, „Wypisz się” and `unsubscribe` are absent.
- **What is still open:**
  - Nobody has run the flows in a real app (browser or running stack).
  - Three product decisions are still unmade: there is no notification for new chat messages, the mockup deviations are not signed off, and guests get no login hint.
  - One new small trade-off comes from the polling fix: the inbox stops polling once more than one page is loaded.

## Key Decisions
- I used `skip_test_execution: true` and read the results from `test-suite-results.md`. The run postdates the backend fixes: the backend went from 2491 to 2493 passing tests (+2), which matches the two new fix tests. So the work-log line "backend pytest NOT re-run" is out of date.
- I treat the mockup deviations and "no bell on chat messages" as decisions for the owner, not defects. That matches the previous check.
- I treat the inbox polling stop after „Wczytaj więcej” as acceptable. Any write invalidates the inbox, a remount refetches, and the header unread badge has its own query.

## Open Questions
1. **Notifications.** Should the first message of an owner→reserver or organizer→attendee thread ring a bell or send a mail? Today it only raises the header unread badge (`messages.py`: "A send writes no notification"; `MESSAGES` mail defaults to off).
2. **Mockup deviations.** Does the owner accept these?
   - The item-owner card keeps its existing labels, and the chat button uses an outline style.
   - The read-only banner shows its actions as small buttons.
   - The block dialog puts „Anuluj” first.
3. **Organizer after a withdrawal.** Should the organizer still be able to write in an existing TERM_ORG thread after the attendee has withdrawn? This was raised in the implementation verification and has not been decided.
4. **Guests.** Should anonymous visitors see a „Zapytaj organizatora” login nudge?

## Risks
- **No runtime check.** No e2e run happened and no `verification/visual-fidelity.md` exists. Problems with cookie auth, focus, layout or polling would only show up in a running app.
- **The new files are untracked.** The work is uncommitted. New files such as `admin_alert.*.j2`, `hooks/conversationKey.ts` and `components/layout/NavCounter.tsx` show as `??`. If one is left out of the commit, the build or the mail rendering breaks at runtime (`TemplateNotFound`).
- **Deploy coupling.** `PUT /api/admin/settings` now requires `message_archive_days`, so backend and web must ship together. `deploy/remote-deploy.sh` does start them together.
- **The archive applies at once.** Threads idle for more than 90 days become read-only on deploy. This is documented and fine for demo data.
- **Account deletion.** It must handle the `parties` FKs on `party_blocks`, `chat_reports` and `chat_bans`, which have no ON DELETE action. This is documented.

---

## 1. Inputs reviewed
| Source | State |
|---|---|
| Previous `reality-check.md` | ⚠️, R1–R7, no Critical or High |
| `implementation-verification.md` | ⚠️, 9 warnings and 14 info items. The fix list was derived from it |
| `implementation/work-log.md`, "Verification fixes" (frontend and backend) | 4 frontend fixes and 8 backend/docs fixes |
| `test-suite-results.md` (re-verification #1) | passed_with_issues: backend 2493/1 (the stale 0053 test), matcher 125, frontend 2877/246 files, tsc 0, eslint 39, mypy 15, ruff 58. 0 regressions |
| `visual-fidelity.md` | Absent |

## 2. Fix verification (claim → code evidence)
| # | Claim | Evidence | Verdict |
|---|---|---|---|
| 1 | Concurrent bans of the same person no longer deadlock | `admin_moderation._lock_new_report` reads the reported party, then `repository.lock_party` (`with_for_update(key_share=True)`, i.e. `FOR NO KEY UPDATE`), then `lock_report`. It is used by both `ban_from_report` and `dismiss_report`, inside `mapped_transaction_conflicts`. Test: `test_banAndDismiss_lockReportedPartyBeforeReport`. The key-share lock does not block the `FOR KEY SHARE` FK checks of concurrent report inserts | ✅ |
| 2 | A timezone-aware cursor answers 400 | `inbox.decode_cursor`: `if activity_at.tzinfo is not None: raise ValueError(...)`, which is caught and turned into 400. Test: `test_inbox_timezoneAwareCursor_400` | ✅ |
| 3 | The runbook matches production deploy | The `architecture.md` 0124–0125 section reflects `restart: unless-stopped`, the compose wrapper, and the rollback order (downgrade with the new image → retag `:previous` → `:latest` → `up`). This matches `deploy/remote-deploy.sh` (lines 21, 34, 55) | ✅ |
| 4 | No duplicated parser | `SettingsPage.tsx` uses `parseWholeNumber(draft.archiveDays, 7, 365)`. `parseCapacity` delegates to it (`appHelpers.ts:131-136`) | ✅ |
| 5 | One query-key prefix | `hooks/conversationKey.ts` is imported by `useConversation.ts` and `useChatSafety.ts` | ✅ |
| 6 | Shared nav badge | `components/layout/NavCounter.tsx` is used by `Sidebar.tsx` and `MobileDrawer.tsx` | ✅ |
| 7 | Inbox polling refetches only one page | `useConversations.ts:39`: `refetchInterval` returns `false` once `pages.length > 1`. Test: `useConversations.test.tsx` | ✅ (trade-off: see R8) |
| 10 | Admin alert footer | The `admin_alert.*.j2` block override and the `base.*.j2` `{% block footer %}`, plus the rendering test described in the TL;DR | ✅ |
| 11 | Schema bound on the report comment | `schemas.py:167`: `Field(max_length=REPORT_COMMENT_RAW_MAX_LENGTH)`. The trimmed 500-character limit stays in the service | ✅ |
| 12 | Bell text fitted | `safety.py:170`: `clock.fit_notification_message(...)` | ✅ |
| 13 | Admin actor logged | `ban_from_report` and `dismiss_report` log `admin=%s`; the work log says `unban` does too | ✅ |
| 15 | Profiles through the repository | `memberships.py:147` → `repository.list_attendee_profiles_by_party_ids` | ✅ |

## 3. Per-ask reality (re-confirmed)
None of the fixes touched the ask paths except for hardening. The end-to-end chains from the previous check still hold.

| Ask | Chain | Status |
|---|---|---|
| 1. Owner ↔ reserver chat | `POST /api/conversations/item {reservation_id or proposal_id}` → visibility 404 before 403, 409 for an inactive leg → the same ITEM thread → „💬 Napisz do odbiorcy” (`PartyReservationActions`, GIVER) and „💬 Napisz” on each `SwapProposalList` row | ✅ Solved |
| 2. Ask the organizer before RSVP | `POST /api/conversations/term-org` (asker form without attendance; organizer form only for active attendees with an account; ORGANIZER_CHANGED banner) → `TermChats` „❓ Zapytaj organizatora” before and after RSVP, „Napisz” on `TermAttendeesPage` | ✅ Solved |
| 3. Block / report to admin | One-directional 1:1 blocks through `read_only_reason`. A report stores a 20-message snapshot, sends a `CHAT_REPORTED` bell to every ADMIN and enqueues an `admin_alert` mail (now with a staff footer). Admins have the queue, ban and dismiss (ban now serialised per person), the bans list and unban, and a nav counter | ✅ Solved |
| 4. Archive after N days (admin setting) | `app_settings.message_archive_days` (7–365, default 90) in `/admin/settings` (shared parser) → computed archive in access, inbox and unread → reopen on open or `POST /{id}/reopen` → Aktywne/Archiwum tabs with keyset paging (timezone-aware cursor → 400) | ✅ Solved |

## 4. Remaining gaps
| # | Severity | Gap | Evidence | Impact |
|---|---|---|---|---|
| R1 | Medium | No runtime or e2e verification of the 12 new or changed screens | no `visual-fidelity.md` | Real-app problems (cookie auth, focus, layout) would go undetected |
| R2 | Medium (product) | No bell or mail for new chat messages | `messages.py` docstring; `CATEGORY_DEFAULTS[MESSAGES]=False` | The reserver or attendee may miss the first message |
| R4 | Low (owner sign-off) | Visual deviations from the mockups | work log, groups 9 and 11 | Cosmetic |
| R7 | Low | Guests get no „Zapytaj organizatora” login nudge | `TermChats.tsx` `isLoggedIn` gate | A missed conversion point |
| R8 | Low (new) | After „Wczytaj więcej” the inbox stops polling, so new threads appear only after a write or a remount | `useConversations.ts:39` | A user who stays scrolled in the inbox does not see live updates. The header badge still updates |
| R9 | Low | The organizer may still write in an existing TERM_ORG thread after the attendee withdraws | implementation verification, open product questions | A policy question |

Closed since the previous check: R3 (footer), R5 (duplicate key), R6 (N-page polling), the deadlock and cursor warnings, the runbook mismatch, and the parser and badge duplication.

## 5. Functional completeness
**About 97%.** All stated behaviour is implemented and tested, and every fixable verification finding is closed. What remains is the runtime click-through (R1) and the owner's product and visual decisions.

## 6. Pragmatic action plan
| # | Task | Success criteria | Priority | Effort |
|---|---|---|---|---|
| 1 | Click through the flows on the dev stack. Cover owner „Napisz do odbiorcy” and the per-proposal „Napisz”; „Zapytaj organizatora” before and after RSVP; organizer „Napisz”; the ⋯ menu with block and report; admin ban, dismiss and unban with the counter; and archiving with the setting at 7 and an aged thread, then „Wznów”. Check one `admin_alert` mail in Mailpit | Every flow reaches its thread or the expected banner. The Mailpit mail shows the admin footer and no unsubscribe link. No console errors | High | 1–2 h |
| 2 | Decide R2, R4, R7 and R9 with the owner | Decisions recorded, with follow-up tasks if needed | Medium | 15–30 min |
| 3 | When committing, include all the untracked new files (`git status` shows no `??` under `src/`) | A clean build of the backend and web images; `admin_alert` renders in the image | High (at commit) | 5 min |
| 4 | Deploy backend and web together following the 0124–0125 runbook (`pg_dump` first) | `alembic current` shows 0125 (head); the admin settings save works | High (at deploy) | n/a |

## 7. Completion verdict
**⚠️ Complete, with minor gaps.** All four asks work end to end in the code and the tests. Every fix from the first verification round is present and covered by tests, including the admin-alert footer. What separates this from ✅ is a single click-through in the running app and the owner's product and visual decisions. No code defect blocks deployment.
