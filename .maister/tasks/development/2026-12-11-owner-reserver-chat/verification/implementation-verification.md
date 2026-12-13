# Implementation Verification — Chat improvements (re-verification #2)

## TL;DR
⚠️ **Passed with Issues.** 0 critical, 3 warning, 12 info (after two fix rounds; was 0 / 9 / 14). None of the remaining warnings can be fixed in code.
All 12 selected fixes are confirmed resolved. Plan 108/108; tests 5495/5496 (only the stale migration-0053 test fails); static checks at baseline.
Code review is clean (0 warnings), the pragmatic review rates the change Appropriate, and all four user asks are solved end to end. Production: GO with mitigations.
Round 2 fixed the two runbook items (restore into an empty DB; keep `:previous`). Production re-check: GO with mitigations, 93%.

## Open Questions / Risks
- The visual deviations from the mockups still need the owner's sign-off.
- Nobody has clicked through the flows in a running app yet (Phase 12).
- Product items still open: no notification for new chat messages; the guest login hint is deferred; the organizer may keep writing to a withdrawn attendee (decided: keep).
- The archive applies immediately on deploy: threads idle more than 90 days become read-only.
- New untracked files (`admin_alert.*.j2`, `conversationKey.ts`, `NavCounter.tsx`, …) must go into the commit.

## Executive Summary
The fix round closed every selected issue, and each code fix has a targeted test. What remains is two runbook corrections found by the production re-check, the owner's visual sign-off, the E2E run, and product decisions that are already known.

## Implementation Plan Verification
Complete: 108/108 checkboxes. The fixes are present in the code (`completeness-report.md`).

## Test Suite Results
| Suite | Result |
|---|---|
| Backend pytest | 2493 passed, 1 failed (stale `test_migration0053_downgradeUpgrade_roundTrip`, pre-existing; +2 fix tests) |
| Matcher pytest | 125/125 |
| Frontend vitest | 2877/2877 (246 files; +7) |
| tsc / mypy / ruff / eslint | 0 / 15 / 58 / 39 — baseline |

## Standards Compliance
Compliant: 19 of 19 applicable standards are followed (the earlier `parseArchiveDays` gap is fixed with `parseWholeNumber`). Optional: `validation.md` could name `parseWholeNumber` as the general helper.

## Documentation Completeness
Complete: the work log has both fix sections, and its test line has been updated with the re-run. The runbook matches `deploy/remote-deploy.sh`, except for the two step 6/7 items below.

## Optional Reviews
| Review | Verdict | Report |
|---|---|---|
| Code review | Clean: 0 critical, 0 warning, 6 info | `code-review-report.md` |
| Pragmatic review | Appropriate: all 9 earlier findings fixed, 2 optional lows | `pragmatic-review.md` |
| Production readiness | GO with mitigations: 90%, 0 blockers | `production-readiness-report.md` |
| Reality check | Minor issues, about 97%; all 4 asks solved | `reality-check.md` |

## Fix & Re-Verification History
| # | Issue | Fix | Re-check |
|---|---|---|---|
| 1 | Concurrent bans deadlock | `_lock_new_report` locks the reported Party `FOR NO KEY UPDATE` before the report | Resolved: no cycle with report/block paths; `test_banAndDismiss_lockReportedPartyBeforeReport` |
| 2 | tz-aware cursor → 500 | `decode_cursor` rejects `tzinfo` → 400 | Resolved: `test_inbox_timezoneAwareCursor_400` |
| 3 | Runbook vs prod deploy | Rewritten to the compose wrapper, restart policy and retag rollback | Resolved; 2 new step 6/7 concerns (see W1, W2) |
| 4 | `parseArchiveDays` duplicate | Shared `parseWholeNumber` | Resolved: table test |
| 5 | `CONVERSATION_KEY` twice | Leaf `hooks/conversationKey.ts` | Resolved |
| 6 | Nav badge duplicated | `NavCounter.tsx`, `red.600` token | Resolved |
| 10 | Admin alert account footer | `admin_alert.*.j2` override the footer block | Resolved: rendering test |
| 11 | Comment no schema bound | `max_length` in the schema; 500 checked in the service | Resolved |
| 12 | Bell text not fitted | `fit_notification_message` | Resolved |
| 13 | unban/dismiss not logged | Logs carry the admin party | Resolved |
| 14/16 | Cursor key, small duplications | Cursor from `activity_at`; `_open_item_thread`, `_outbox_row`, `send_window_day` | Resolved (pragmatic L1–L6) |
| 15 | Inline profile select | `repository.list_attendee_profiles_by_party_ids` | Resolved |
| W1 | Runbook restore half-restores | Step 8: restore into an empty DB, `--exit-on-error --single-transaction`, check 0123 | Resolved: production re-check 93% |
| W2 | `:previous` overwritten | Step 6: keep `:previous`, rebuild order | Resolved |
| 23 | Polling reloads all pages | Polls only while one page is loaded | Resolved; trade-off: no polling after „Wczytaj więcej” |

## Issues Requiring Attention
| # | Sev | Source | Issue | Location | Fixable |
|---|---|---|---|---|---|
| W1 ✅ resolved (round 2) | warning | production | Step 7 `pg_restore --clean` into a 0125 DB fails on `parties`/`conversations` (FKs from the 0124 tables) and half-restores; downgrade to 0123 or restore into an empty DB first, and fail on a non-zero exit | `architecture.md:1251` | yes (doc) |
| W2 ✅ resolved (round 2) | warning | production | `:previous` is overwritten by any re-run of `remote-deploy.sh`; warn not to re-run before the rollback decision, or rebuild from the pre-release commit | `architecture.md:1250` | yes (doc) |
| W3 | warning | completeness | Visual deviations from the mockups (Groups 9, 11) not signed off | `PartyReservationActions.tsx`, `ReadOnlyBanner.tsx` | owner |
| W4 | warning | reality | Not exercised in a running app | — | Phase 12 |
| W5 | warning | test_suite | Stale migration-0053 test (pre-existing) | `test_terms_circle_occurs_on_index_migration.py:43` | out of scope |
| I1 | info | code_review | A report filed during a ban stays NEW against an already banned person (harmless, can be dismissed) | `admin_moderation.py` | optional |
| I2 | info | code_review | Spec says the count shape is `{new}`, the code says `{count}` | spec / `admin_moderation` | spec update |
| I3 | info | code_review | Admin chat query keys omit `username` | frontend hooks | optional |
| I4 | info | code_review | No retention rule for report snapshots | `chat_reports` | product |
| I5 | info | code_review | Term attendees who are not circle members cannot use TERM_ORG (spec decision) | — | product |
| I6 | info | production | Admin alert mail ignores suppressions and the cap; limiter per process; no nginx limit on report/block; admin lists cap at 100 | various | accepted |
| I7 | info | production | Archive applies at once on deploy; backend + web must deploy together | deploy | accepted |
| I8 | info | reality | No notification for new chat messages | — | product |
| I9 | info | reality | Guest „Zapytaj organizatora” hint deferred; organizer may write to a withdrawn attendee (kept) | — | decided |
| I10 | info | reality | Untracked new files must be committed | git | commit time |
| I11 | info | completeness | `validation.md` names only `parseCapacity` | standards | optional |
| I12 | info | completeness | ADMIN without a profile gets no bell or mail | `safety.py` | accepted |

## Recommendations
1. Run Phase 12 E2E on the dev stack, including one admin alert mail in Mailpit.
2. Get the owner's sign-off on the visual deviations, and decide I2 (update the spec).

## Verification Checklist
- [x] Completeness checker
- [x] Test suite (full re-run)
- [x] Code review
- [x] Pragmatic review
- [x] Production readiness
- [x] Reality check
- [x] Production readiness re-check (round 2)
- [x] Report compiled (re-verification #2)
