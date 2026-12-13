# Code Review Report (re-verification #1)

## TL;DR
- Both previous warnings are fixed, and the fixes are correct and complete.
  - **W-1 (deadlock when two admins ban at once):** ban and dismiss now share one helper, `_lock_new_report`. It takes the reported person's Party row `FOR NO KEY UPDATE` first and the report `FOR UPDATE` second. No other code path locks a `chat_reports` row, so the lock order cannot be reversed anywhere. The report-insert and block paths lock only the reporter's Party and never a report row, so they cannot form a cycle with a ban.
  - **W-2 (500 on a crafted inbox cursor):** a timestamp with a timezone is now rejected with the 400, and a test covers it.
- 3 of the previous info items are fixed: I-4, I-8 and I-9. I-5 and I-6, which were not in the fix list, are also fixed.
- 5 info items remain: I-1, I-2 and I-7 are product decisions; I-3 and I-10 are small alignment items.
- No new critical issues or warnings. One new info item (N-1): a report filed while a ban is being committed stays NEW.
- `ruff` passes on `app/messaging` and the touched tests. `mypy` passes on `app/messaging` (24 files).

## Key Decisions
- I accept the extra unlocked read (`get_report_reported_party_id`) that runs before the Party lock. `reported_party_id` never changes, and the report is re-read under its own lock. A report missing at that point gives a 404 and an already resolved one gives the 409, so the extra statement is safe.
- `FOR NO KEY UPDATE` on `parties` follows `queries.md`: it does not conflict with the `FOR KEY SHARE` checks that inserting a report, block or ban takes on the foreign key. Inserting a report **against** the person being banned is therefore never blocked by the ban.
- The lock-order test (`test_banAndDismiss_lockReportedPartyBeforeReport`) checks the order of the SQL statements and does not run two bans at the same time. I accept that: it follows the existing lock-order tests, and the order is the actual guarantee.

## Open Questions
- **I-1:** should an organizer still be able to write in an existing TERM_ORG thread after the attendee withdraws? The code has not changed, so the product decision is still open.
- **I-3:** the spec says `ChatReportCountResponse {new}`, but the code says `{count}`. Which one should be updated?

## Risks
- Low: N-1 below. A report against a person who is being banned at that moment can stay NEW after the ban.
- Unchanged: report snapshots still have no retention rule (I-7). Account deletion will have to handle `chat_reports` and `chat_bans`.

---

**Date**: 2026-12-11
**Path**: uncommitted working tree, with a focus on the fix sites: `src/backend/app/messaging/application/admin_moderation.py`, `application/inbox.py`, `application/safety.py`, `infrastructure/repository.py`, `schemas.py`, `tests/test_chat_bans_admin.py`, `tests/test_conversation_archive.py`, `src/frontend/src/features/admin/SettingsPage.tsx`, `utils/appHelpers.ts`, `groups/application/memberships.py`
**Scope**: all
**Status**: ✅ Clean (no critical issues or warnings; info items only)

## Summary
- **Critical**: 0 issues
- **Warnings**: 0 issues (previously 2, both fixed)
- **Info**: 6 issues (5 remaining from before + 1 new)

## Status of the previous findings

| ID | Finding | Status | Evidence |
|---|---|---|---|
| W-1 | Two admins banning the same person at once can deadlock | **Resolved** | `admin_moderation.py:86-97` `_lock_new_report`: unlocked read of `reported_party_id`, then `repository.lock_party` (`with_for_update(key_share=True)` = `FOR NO KEY UPDATE`, `repository.py:316-322`), then `lock_report` (`FOR UPDATE`), then the status check (409). Both `ban_from_report` and `dismiss_report` use it inside `mapped_transaction_conflicts`. `lock_report` has no other caller, and no other code path locks a report row. `report_conversation` (`safety.py:155`) locks only the **reporter's** Party and then inserts. If the reporter is the person being banned, it waits on the same Party row and no cycle forms. If the reporter is someone else, the insert takes only `FOR KEY SHARE` on the reported person's Party, which is compatible. The block paths take no row locks. `unban` is a single-row DELETE, and its race with `INSERT … ON CONFLICT DO NOTHING` cannot deadlock. Test `test_chat_bans_admin.py:134-154` checks the order `parties → chat_reports` for both actions. The module docstring documents the order. |
| W-2 | A crafted inbox cursor with a timezone gave a 500 | **Resolved** | `inbox.py:76-87` raises the same `ValueError` when `tzinfo is not None`, and the router turns it into the 400 „Nieprawidłowy kursor listy rozmów.”. Test `test_conversation_archive.py:~255` sends `encode_cursor(datetime.now(UTC), …)`. |
| I-1 | Organizer can write in an existing TERM_ORG thread after the attendee withdraws | Residual (product decision) | `access.py::_one_to_one_scope` still checks only the participants. |
| I-2 | Term attendees who are not circle members cannot ask the organizer | Residual (spec decision) | Unchanged. |
| I-3 | Spec says `{new}`, the code says `{count}` | Residual | `schemas.py:219` `count`; the spec still says `{new: int}` (`implementation/spec.md:304`). |
| I-4 | `comment` had no length limit in the schema | **Resolved** | `schemas.py:154,167` `max_length=REPORT_COMMENT_RAW_MAX_LENGTH` (2000). The Polish 500-character check stays in `safety._clean_comment`, and `architecture.md:278` documents both limits. |
| I-5 | Archive-days parser duplicated the shared parser | **Resolved** | New `parseWholeNumber(raw, min, max)` in `utils/appHelpers.ts:136`. `parseCapacity` now delegates to it, `SettingsPage.tsx:157` uses it, and `appHelpers.test.ts` tests it. |
| I-6 | Query in the application layer instead of the repository | **Resolved** | `memberships.py:147` calls `repository.list_attendee_profiles_by_party_ids`. The inline `organizers` select next to it was there before this task. |
| I-7 | No retention rule for report snapshots | Residual (documentation and product) | `architecture.md` describes the snapshot but sets no retention rule. |
| I-8 | Admin actions only partly audited | **Resolved** | `dismiss_report` logs `report_id`/`admin`; `unban` logs `party`/`admin`. |
| I-9 | Bell text not capped with `fit_notification_message` | **Resolved** | `safety.py` builds the message with `clock.fit_notification_message(...)`. |
| I-10 | Admin query keys leave out `username`; loading state when not enabled | Residual | `useAdminChatReports.ts:40,81` and `useAdminChatBans.ts:26` keys unchanged. |

## Critical Issues
None.

## Warnings
None.

## Informational

### N-1 (new) A report filed while a ban is being committed stays NEW
- **Location**: `admin_moderation.py:100-110`, `safety.py:154-166`
- **Description**: the ban resolves the NEW reports with an `UPDATE … WHERE reported_party_id = P AND status = 'NEW'`. Under READ COMMITTED this does not see a report against P that another reporter inserts at the same moment (that path locks the reporter's Party, not P's). That report stays NEW after the ban and is listed in the NEW tab for a person who is already banned. Nothing is corrupted. An admin can dismiss it, and banning from it is idempotent (`ON CONFLICT DO NOTHING`).
- **Suggestion**: none needed. Optionally, the admin list could flag NEW reports whose reported person is already banned.
- **Fixable**: false (accepted race)

### Residual: I-1, I-2, I-3, I-7, I-10
These are unchanged from the previous report (see the table above). I-3 and I-10 are quick alignment fixes. I-1, I-2 and I-7 need an owner decision.

## Metrics
- Max function length (backend): unchanged; `open_term_org_conversation` ~68 lines. `_lock_new_report` is 12 lines.
- Max nesting depth: 3 (backend), 4 (JSX).
- Potential vulnerabilities: 0.
- N+1 query risks: 0. Ban and dismiss each add one constant statement (the unlocked read).
- Deadlock risks: 0 known. Every lock on a report row comes after the reported person's Party lock, and the insert paths take only `FOR KEY SHARE`, which is compatible with that lock.
- Static checks: `ruff check app/messaging` plus the two touched test files: all passed. `mypy app/messaging`: no issues (24 files).

## Prioritized Recommendations
1. I-1: confirm the product intent for organizer writes after an attendee withdraws.
2. I-3: align the spec with `{count}`, or rename the field.
3. I-10: add `username` to the admin chat query keys.
4. I-7: document a retention rule for snapshots together with the account-deletion follow-up.
5. N-1: optional. Flag stale NEW reports against people who are already banned.
