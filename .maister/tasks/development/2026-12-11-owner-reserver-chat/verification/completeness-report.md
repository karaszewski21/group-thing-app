# Implementation Completeness Report (re-verification #1 after fixes): chat improvements (owner→counterparty ITEM, TERM_ORG, block/report/ban, archive; migrations 0124–0125)

Date: 2026-12-11

## TL;DR
- **Status: passed_with_issues.** 0 critical, 1 warning, 6 info. The previous run had 0 critical, 2 warning and 6 info.
- **Both earlier findings are resolved:**
  - The local `parseArchiveDays` copy is gone. `SettingsPage.tsx:157` now calls the shared `parseWholeNumber(raw, min, max)` (`utils/appHelpers.ts:136`), and `parseCapacity` delegates to that same helper (`:130-131`). A table test covers it in `test/appHelpers.test.ts:17`.
  - The `"conversation"` key prefix now lives in the leaf module `hooks/conversationKey.ts`, which imports nothing. Both `useConversation.ts:6` and `useChatSafety.ts:15` import it.
- **Plan:** 108 of 108 checkboxes are ticked (100 %).
- **Standards:** compliant. The fixes add no new standards gap.
- **Documentation:** complete. The work log has both "Verification fixes" sections, and the 0124–0125 runbook in `architecture.md` now matches `deploy/remote-deploy.sh`.
- **The one open warning is not a code defect:** the visual deviations from the mockups still have no recorded sign-off from the owner.

## Key Decisions
- `parseWholeNumber` returns `null` for a blank field. The archive setting is required, so `SettingsPage.tsx:156-162` treats anything other than a number as invalid and blocks the save. I graded this as correct use of the shared helper's contract.
- The work log's backend section says "backend pytest NOT re-run — Docker Desktop was off". The later `verification/test-suite-results.md` (re-verification #1) does record a full backend run: 2493 passed, with 1 known stale failure. I took the test-suite report as the current evidence and logged the stale work-log line as info only.
- Lock order after fix #1: banning or dismissing locks the reported person's Party with `FOR NO KEY UPDATE`, then the report. Creating a report locks only the reporter's own Party (`safety.py:155`). Its insert takes `FOR KEY SHARE` on the reported Party, which does not conflict with `FOR NO KEY UPDATE`. I found no new deadlock path.

## Open Questions
- The visual deviations recorded for Groups 9 and 11 still need the owner to sign them off or have them aligned with the mockups:
  - The item-owner card keeps the existing labels instead of „Odebrał(a)” / „Anuluj”.
  - The banner actions are buttons, not links.
  - The block dialog shows „Anuluj” first.

## Risks
- Low. The fixes are small and covered by tests: 7 new frontend tests, and the timezone-aware cursor 400 test at `tests/test_conversation_archive.py:256`.
- The ruff count of 58, against the 28 noted in project memory, is still unconfirmed against a clean tree (info).

---

## 1. Plan Completion

| Metric | Value |
|---|---|
| Checkbox lines | 108 (94 steps + 14 group headers) |
| Checked / unchecked | 108 / 0 |
| Completion | 100 % |
| Status | Complete |

The spot checks for each group from the previous run still hold; the fixes removed or moved no planned file. Evidence for the fixes:

| Fix | Evidence |
|---|---|
| Shared whole-number parser | `src/frontend/src/utils/appHelpers.ts:130-142`, `features/admin/SettingsPage.tsx:8,157-162`, `test/appHelpers.test.ts:17-27` |
| Conversation key leaf module | `src/frontend/src/hooks/conversationKey.ts`, `hooks/useConversation.ts:6,24`, `hooks/useChatSafety.ts:15,50` |
| NavCounter extraction | `components/layout/NavCounter.tsx` uses the token `red.600`, with `{" "}` outside the `sr-only` span. Imported by `Sidebar.tsx:3,43` and `MobileDrawer.tsx:12,60`. No `#DC2626` left in either file. |
| Inbox polling | `hooks/useConversations.ts:39` stops the interval after more than one page has loaded. Test: `test/useConversations.test.tsx`. |
| Ban/dismiss lock order (#1) | `app/messaging/application/admin_moderation.py:86-98` locks the Party, then the report, inside `mapped_transaction_conflicts` (`:103`, `:115`). |
| Timezone-aware cursor gives 400 (#2) | `app/messaging/application/inbox.py:76-87`. Test: `tests/test_conversation_archive.py:256`. |
| Runbook matches the deploy script (#3) | `architecture.md:1239-1251`: `remote-deploy.sh`, `restart: unless-stopped`, downgrade with the new image, then retag `:previous` → `:latest` |
| Admin-alert footer (#10) | `app/email/templates/admin_alert.{html,txt}.j2` override `{% block footer %}` („Powiadomienie dla administratorów…”) |
| Raw report comment cap (#11) | `app/messaging/schemas.py:167` `max_length=REPORT_COMMENT_RAW_MAX_LENGTH`; the docstring explains how it relates to the Polish 500 check |
| Bell text cap (#12) | `app/messaging/application/safety.py:170` `clock.fit_notification_message` |
| Admin actions logged (#13) | `admin_moderation.py:110,121,144` |
| Membership profiles read through the repository (#15) | `app/groups/application/memberships.py:147` → `repository.py:758` |

## 2. Standards Compliance

| Standard | Applies? | Reasoning | Result |
|---|---|---|---|
| global/error-handling.md | Yes | New writes; cursor decoding | Compliant. Report, ban, dismiss and unban run inside `mapped_transaction_conflicts`; a bad cursor answers 400 |
| global/validation.md | Yes | Admin numeric field; report comment | Compliant. Uses the one shared parser (`parseWholeNumber`, which `parseCapacity` delegates to); text input with numeric mode; server range CHECK 7–365. The earlier gap is closed |
| global/conventions.md | Yes | New files, docs | Compliant |
| global/coding-style.md | Yes | All code | Compliant. ruff, mypy and eslint at baseline |
| global/commenting.md | Yes | All code | Compliant. Docstrings explain the reasons (lock order, schema cap) and contain no change-log text |
| global/minimal-implementation.md | Yes | Fixes | Compliant. The generalised parser replaces a copy rather than adding a new abstraction |
| backend/api.md | Yes | New routes | Compliant |
| backend/models.md | Yes | 3 new entities | Compliant |
| backend/queries.md | Yes | Locks, inbox | Compliant. Party locks are `FOR NO KEY UPDATE` (`lock_party`), taken before the report row lock |
| backend/jooq.md | No | Filter-DSL services untouched | n/a |
| backend/migrations.md | Yes | 0124, 0125 | Compliant |
| backend/security.md | Yes | Matrix rows 93–94 | Compliant |
| backend/plugin-auth.md | No | No plugin touched | n/a |
| backend/time.md | Yes | Archive cutoff, bell text, cursor | Compliant. Naive-UTC cursor enforced; `fit_notification_message` now used |
| frontend/css.md | Yes | NavCounter | Compliant. The Chakra token replaces the hex literal |
| frontend/components.md | Yes | New component | Compliant. `NavCounter.tsx` exports only a component |
| frontend/accessibility.md | Yes | Counter, settings field | Compliant. The `sr-only` spacing rule is followed (separator outside the hidden span) |
| frontend/responsive.md | Yes | Panel pages | Compliant |
| frontend/data-fetching.md | Yes | Hooks | Compliant. A shared key prefix lives in a leaf module (the `myScenesKey.ts` pattern); invalidation is awaited |
| testing/backend-testing.md | Yes | New tests | Compliant |
| testing/frontend-testing.md | Yes | New tests | Compliant. Explicit vitest imports; table test |

Counts: 21 standards checked, 19 applicable, 19 followed. Gaps: none.

## 3. Documentation Completeness

| Artifact | Status | Notes |
|---|---|---|
| implementation-plan.md | Complete | All steps ticked, file intact |
| work-log.md | Complete (minor) | Has the completion entry and both "Verification fixes" sections (frontend; backend and docs). The backend section's "pytest NOT re-run" line is now out of date (info) |
| Spec alignment | Complete | Unchanged from the previous run; the fixes alter no requirement |
| architecture.md | Complete | Subsection at line 270; e-mail stream (578) describes `admin_alert` with no unsubscribe footer, which is still accurate; runbook at 1239–1251 updated to match the deploy script |
| INDEX.md | Complete | The 0124–0125 summary is present and matches the runbook (`remote-deploy.sh`, retag `gooo-*:previous`) |
| Secrets | Complete | No secret values; the runbook checks are read-only or presence-only |

## 4. Issues

| # | Source | Severity | Description | Location | Fixable | Suggestion |
|---|---|---|---|---|---|---|
| 1 | plan_completion | warning | Visual deviations from the mockups are still not signed off | `PartyReservationActions.tsx`, `ReadOnlyBanner.tsx`, work-log G9/G11 | true | Owner decides: accept or align |
| 2 | documentation | info | Work-log backend fix section says pytest was not re-run; `test-suite-results.md` later records 2493 passed / 1 known stale | `implementation/work-log.md` (last section) | true | Append a line with the re-run result |
| 3 | standards | info | `validation.md` names only `parseCapacity` as the shared parser; `parseWholeNumber(raw, min, max)` is now the general helper | `.maister/docs/standards/global/validation.md:31` | true | Suggest a standards update naming `parseWholeNumber` |
| 4 | standards | info | ADMIN accounts without a profile get no bell and no mail (accepted, documented) | `app/messaging/application/safety.py` | false | None |
| 5 | documentation | info | ruff baseline of 58 vs the noted 28 is still unconfirmed against a clean tree | project memory | true | Confirm and update the memory baseline |
| 6 | plan_completion | info | Plan named a non-existent `TermAttendees.tsx`; the work went into `TermAttendeesPage.tsx` | plan Group 11 | false | None |
| 7 | standards | info | Suggested new standard: update `routeManifest.test.ts`/`panelPages.ts` whenever a page is added under `src/app/` | work-log completion entry | true | Propose via `/maister:standards-update` |

Resolved since the previous run: the parser duplicate (`SettingsPage.tsx`), the duplicated `CONVERSATION_KEY`, and the admin-alert footer wording. The ungrounded timestamp info item was dropped.

Issue counts: critical 0 · warning 1 · info 6.
