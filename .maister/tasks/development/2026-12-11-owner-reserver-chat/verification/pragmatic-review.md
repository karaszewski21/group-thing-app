# Pragmatic Review — Re-verification #1 (owner/reserver chat, chat safety, TERM_ORG, archive)

## TL;DR
- **Status: ✅ Appropriate.** Every finding from the first review is resolved: M1 and M2, and also L1 through L7, including the Lows that were marked optional.
- **The fixes did not add over-engineering.** Each one replaced duplicated code with a single small helper. No new layers, files beyond the two leaf modules, or configuration.
- **There are no new Critical, High or Medium findings.** Two Low observations are noted below (N1, N2). Neither blocks release.

## Key Decisions
- **Same scale bar as the first review:** demo code, early stage but production-minded, with the existing ACL and boundary conventions treated as given.
- **Only the working-tree diff was re-checked.** That means the five fixes the caller named, plus the Lows that turned out to be fixed as well. Spec-level design choices were signed off and were not re-litigated.

## Open Questions
- None.

## Risks
- **The inbox stops polling after „Wczytaj więcej”.** `hooks/useConversations.ts` sets `refetchInterval` to `false` once more than one page is loaded. This is a deliberate trade-off, documented in the hook's docstring: an infinite query refetches every loaded page. While the user is paging through older threads, new incoming threads do not appear until something invalidates the list or the page remounts. This is acceptable at the current scale.

---

## 1. Prior findings: resolved or residual

| ID | Finding | Status | Evidence |
|---|---|---|---|
| M1 | Nav counter badge copied in Sidebar and MobileDrawer | **Resolved** | `src/frontend/src/components/layout/NavCounter.tsx` (one component, returns `null` for 0, uses the `red.600` token instead of the hex). `Sidebar.tsx:43` and `MobileDrawer.tsx:60` render `<NavCounter count={count} />` through a `count = 0` prop on the existing item components. |
| M2 | `"conversation"` key declared twice | **Resolved** | Leaf module `src/frontend/src/hooks/conversationKey.ts` (no imports), imported by `useConversation.ts:6` and `useChatSafety.ts:15`. This matches the `myScenesKey.ts` pattern in the standard. |
| L1 | Owner ITEM open path repeated the create flow | **Resolved** | `messaging/application/conversations.py:188` `_open_item_thread(..., asker, owner, before_create)` serves both paths. `_open_owner_item_conversation` is gone. See N1. |
| L2 | Ban looked up 3 times on the report path | **Resolved** | `safety.py:66` `_one_to_one_counterpart` now returns a 2-tuple `(me, counterpart)`. The ban is checked only in `_ensure_may_report`, once before moderation and once under the Party lock. Block and unblock no longer destructure placeholder values. |
| L3 | Two count queries for chat reports | **Resolved** | `repository.count_new_reports` was removed. `admin_moderation.count_new_reports` reuses `count_reports_by_resolution`. |
| L4 | Cursor activity value recomputed by hand | **Resolved** | `inbox.py:113` encodes `last.activity_at`, the value the SQL key selected. The cursor can no longer drift from the sort key. |
| L5 | `_admin_alert_row` duplicated `_notification_row` | **Resolved** | `email/service.py` has one `_outbox_row(..., stream, category, template, send_after)`. Both builders are now 8-line wrappers around it. |
| L6 | Wants-named helper used for chat reports | **Resolved** | Renamed to `rules.send_window_day`. No `want_match_day` references remain in `app/` or `tests/`. |
| L7 | Inline `select(UserProfile…)` in `memberships.py` | **Resolved** | `groups/infrastructure/repository.py` `list_attendee_profiles_by_party_ids` returns `party_id -> (display_name, has_account)`. `memberships.py:147` calls it. See N2. |
| (extra) | `parseCapacity` logic copied for the archive-days input | **Resolved** | `utils/appHelpers.ts:136` `parseWholeNumber(raw, min, max)`. `parseCapacity` delegates to it, and `features/admin/SettingsPage.tsx:157` uses it. It is covered by a table test in `test/appHelpers.test.ts`. |

## 2. Did the fixes add complexity?
- **NavCounter, conversationKey and parseWholeNumber** are each a minimal extraction: one component, one constant, and one function with three parameters. Nothing speculative was added.
- **`_outbox_row`** takes keyword parameters for exactly the 4 fields that differ between the two builders. This is the simplest form.
- **`_open_item_thread`** adds an optional `before_create` callback. This is the only fix with any indirection (see N1). It is justified, because the visibility check must run only when the thread is created: an existing thread stays openable after the item is deleted.
- **No new dependencies, configuration, environment variables or infrastructure.**

## 3. New observations (Low, optional)

**N1. `_open_item_thread` infers whether to rate-limit from its arguments.**
- **Evidence:** `conversations.py:198`. The limiter flag is set by `limited = me == asker`, and `before_create` is a closure that is used by one caller only.
- **Impact:** a reader has to work out that "the owner opening the thread is not rate-limited" from an equality check. The docstring does state it, so the cost is small.
- **Fix (optional):** none needed. If the function grows, an explicit `limited: bool` keyword would read more directly than the derived flag. Effort: 2 min.

**N2. The tuple fallback in `list_term_attendees` is looked up twice per row.**
- **Evidence:** `memberships.py`, `profiles.get(party_id, no_profile)[0]` and `[1]`.
- **Impact:** negligible. The pattern matches the existing `families.get(...)[0]` and `[1]` lines next to it, so it is consistent with the surrounding code.
- **Fix:** none needed.

## 4. Developer Experience, Requirements Alignment and Context Consistency
- **DX:** unchanged from the first review, apart from the friction that the fixes removed. The copy, colour and accessibility text of the nav badge now live in one place. The thread-header invalidation key cannot drift. The inbox cursor comes from SQL.
- **Requirements alignment:** the fixes added no features. Moving the attendee profiles into the repository keeps the `has_account` field that TERM_ORG requires (requirement for organizer writes to account holders only).
- **Context consistency:** no dead code was left by the fixes:
  - `want_match_day` has no remaining references.
  - The old `count_new_reports` repository function was removed.
  - `_open_owner_item_conversation` was removed.
  - `list_profile_names_by_party_ids` is still used by 6 other callers, so keeping it is correct.

## 5. Summary Statistics

| Metric | First review | Now |
|---|---|---|
| Duplicated nav-badge blocks | 2 × 23 lines | 1 component (36 lines incl. wrapper) |
| Declarations of the `"conversation"` key | 2 | 1 |
| ITEM thread create sequences | 2 | 1 |
| Outbox row builders | 2 (13 of 16 keys shared) | 1 shared core + 2 thin wrappers |
| Ban lookups per report request | 3 | 2 |
| Sources of the cursor activity value | SQL + Python re-derivation | SQL only |
| Open Medium findings | 2 | 0 |
| Open Low findings | 7 | 0 (2 new, optional) |

## 6. Conclusion
All of the first review's findings are resolved, and the fixes are proportionate extractions, not new abstractions. Nothing in the pragmatic dimension blocks commit or release. N1 and N2 are optional and need no action.
