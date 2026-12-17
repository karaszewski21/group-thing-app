# Pragmatic Review: „Ostatnio oglądane” carousel

## TL;DR
Status: ✅ Appropriate. The complexity fits the feature: one public batch read that reuses the search select, a cookie store, one query hook and one section component. There is no database, migration or new ACL.
No Critical or High findings. 1 Medium: dead re-export `export { sharedCookieDomain }` in `auth/session.ts`. 3 Low: unused `refetch`, a redundant host-only expiry in `recordView`, and a frontend test count above the 2–8 guideline.
Cleanup effort: about 5 minutes. Nothing blocks the merge.

## Key Decisions
- **The backend reuses `_items_select` + `_product_results`.** It does not build a new query or reuse `can_view_item`. Visibility, R12 listed-only and guest redaction come for free, and the read is one select whatever the number of ids. This is the simplest correct choice.
- **The response is a bare `list[ProductResult]` with no wrapper.** The caller already holds the ids and there is no paging, so this is right-sized.
- **The list is kept in a cookie, not localStorage.** This is justified by the subdomain requirement (C1). The duplicate-entry handling (`settleDuplicates`) adds complexity, but it mirrors the proven `auth/session.ts` approach and spec item R3/L4 requires it.
- **The small new modules each have a concrete reason:**
  - `homeFeedClasses.ts` exists because of the ESLint `only-export-components` rule.
  - `api/recentlyViewed.ts` exists because `api/search.ts` is factory-mocked in 5 test files.
  - `router/items.py` exists because `main.py` imports a single router.

  None of them is speculative.

## Open Questions / Risks
- `recentlyViewedStore` is coupled to the consent task (`features/consent/*`, `lib/documentCookie.ts`), which is still untracked. The two tasks have to land together, as the work log already notes.

---

## 1. Complexity Assessment
- **Project scale:** an early-stage product past MVP with a demo dataset ("no real data, no back-compat"). The codebase has a mature layered/ACL architecture, and this feature follows the existing conventions without adding new layers.
- **Size:**
  - Backend: about 40 LOC in the service and 35 LOC for the route, plus 4 lines in `__init__`.
  - Frontend: about 100 LOC for the store, 48 for the hook, 75 for the section, 30 for the resolver, 10 for the API module and 4 for the classes module.
  - Tests: 209 LOC backend and about 470 LOC frontend.
- **Complexity: Low to Medium**, appropriate. The only non-trivial part is the cookie store: domain/host-only duplicates, consent gating, and re-reading on focus/visibility because cookies fire no `storage` event. Each of those branches traces to a stated requirement (C1, R3/L4, R4, consent).

## 2. Key Issues Found

### Medium
**M1. Dead re-export of `sharedCookieDomain`.** Evidence: `src/frontend/src/auth/session.ts:3`, `export { sharedCookieDomain };`.
- Nothing imports `sharedCookieDomain` from `auth/session` any more. The store, the consent store and the tests all import it from `lib/documentCookie`. The re-export was added for this task's spec and became orphaned when the store switched to `lib/documentCookie` (work log, Group 8 note).
- The import on line 1 is still needed, because `setSession` (L84) and `reconcileSession` (L105) use the function internally.
- **Fix:** delete line 3 and keep the import.
- Effort: about 1 minute.

### Low
**L1. Unused `refetch` in `useRecentlyViewedItems`.** Evidence: `src/frontend/src/hooks/useRecentlyViewedItems.ts:36-45`.
- `RecentlyViewedSection` never calls `refetch`, and the section hides itself on error with no retry button.
- It is kept because the data-fetching standard prescribes app-shaped hook returns `{data, loading, error, refetch}`. Following the standard wins here, so keep it, though dropping it would be harmless.

**L2. Redundant host-only expiry in `recordView`.** Evidence: `src/frontend/src/features/home/recentlyViewedStore.ts:83-87`.
- `settleDuplicates()` runs first, then `if (domain) expireHostOnlyCookie()` runs again.
- The second call alone already covers the write path, because it expires any host-only copy whenever a domain is used. The first call only matters when it changes what `getSnapshot()` reads before the merge, and with a domain set the shared entry should win, so it does affect the result. The overlap is therefore small and partly intentional.
- **Optional:** add a one-line comment, or leave it. Negligible.

**L3. Frontend test count is above the 2–8 guideline.**
- `recentlyViewedStore.test.ts` has 12 tests. The hook file has 6 (plus `getItemsByIds`) and the section file has 5.
- Each store test pins a distinct rule (cap/order, garbage, domain write, clear, snapshot identity, focus, visibility, non-UUID, duplicate settle, the 3 consent cases), so they are not redundant. "Ignores an id that is not a UUID" overlaps with "drops garbage and invalid ids on read" and could be merged.
- The backend has 8 tests, within the guideline.

## 3. Developer Experience
- The new code follows the established patterns:
  - the view-state resolver in `homeFeedViewState.ts` with table tests;
  - the hook modelled on `useSearch`;
  - the `useSyncExternalStore` store modelled on `openSheets`/`snoozeStore`;
  - the route docstring naming the PUBLIC matrix row.

  A developer who knows the codebase will find nothing surprising.
- The ordering comment on `resolveRecentlyViewedView` explains why a disabled query is pending with placeholder data. That is a non-obvious rule, so the comment is warranted.
- The backend error message is specific to the feature (`ITEMS_TIMED_OUT_MESSAGE`) and does not reuse the search's "zawęź zapytanie".

## 4. Requirements Alignment
- Everything implemented matches spec R1–R10: recording conditions, list rules, domain cookie, SSR-safe store, batch read with constant statements, section states, placement, h2/sr-only h1, and clear on logout.
- There is no feature creep: no per-card ✕, no desktop arrows, no server-side history, no analytics event (all excluded by the spec).
- The consent gating is the only addition beyond the original spec. The user approved it (Group 8, Phase 8 gate) because of the parallel cookies task, and it is required for compliance, not speculative.

## 5. Context Consistency
- **Dead code:** `export { sharedCookieDomain }` in `session.ts` (M1). No other unused exports were found: `ItemTileSkeleton` is now exported and used by the section, and `RECENTLY_VIEWED_KEY` is used in the hook.
- **Removed prop:** `lead` was removed from `HomeFeedSection`. Its only use was the panel h1, which `HomeView` now renders as sr-only, so no half-state is left.
- **Error handling:** consistent with `search()` (the same `SET LOCAL` / `57014` → 503 shape).
- **Duplication:** `expireHostOnlyCookie` exists separately in the store and in `session.ts`, each for its own cookie name. This is acceptable as a two-line wrapper over `writeDocumentCookie`, and not worth abstracting.

## 6. Recommended Simplifications (priority)
1. **Remove the dead re-export.** `session.ts` line 3: delete `export { sharedCookieDomain };`. Impact: −1 line and one less misleading public entry point.
2. **(Optional) Merge the overlapping store tests.** Fold "ignores an id that is not a UUID" into "drops garbage and invalid ids on read". Impact: about −8 LOC.
3. **(Optional) Clarify `recordView`.** Add a comment on why `settleDuplicates()` precedes the snapshot read, or drop one of the two expiries after checking the duplicate-settle test. Impact: clarity only.

## 7. Summary Statistics
| Metric | Current | After simplifications |
|---|---|---|
| New production modules | 7 (1 backend route, 6 frontend) | 7 |
| Dead exports | 1 | 0 |
| Abstraction layers added | 0 | 0 |
| New dependencies / infrastructure | 0 | 0 |
| Store tests | 12 | 11 (optional) |

## 8. Conclusion
The implementation is proportionate and reuses existing building blocks well. The only action item is to delete the dead `sharedCookieDomain` re-export in `src/frontend/src/auth/session.ts:3` (about 1 minute). Everything else is optional polish.
