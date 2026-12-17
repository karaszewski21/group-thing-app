# Completeness Report: „Ostatnio oglądane” carousel

## TL;DR
- Status: **passed_with_issues**. 0 critical, 3 warnings, 3 info.
- Plan: 34/34 steps (41/41 checkboxes) done, and the code exists for every group. The follow-up Group 8 (consent gate) is in the code and in the work-log, but `implementation-plan.md` does not record it.
- Standards: mostly compliant. One gap: the `export { sharedCookieDomain }` in `auth/session.ts` was added by this task and nothing imports it any more.
- Docs: the work-log, the architecture.md entry and the spec coordination note are all handled. The R-sections of the spec body still describe the state before the consent gate.

## Key Decisions
- Files belonging to the parallel consent task are not counted against this task: `lib/documentCookie.ts`, `features/consent/*`, the `session.ts` refactor onto `documentCookie`, `PlaceMapEmbed`, `organizations/slugs.py`, the `/cookies` pages and the consent runbook.
- The 4.7 deviation counts as justified: `panelSessionHydration.test.tsx` and `ssrSafety.test.tsx` got no mock or reset. It is logged in the work-log (L51), and neither file renders a cookie-reading `HomeFeed` in jsdom.
- Group 8 counts as legitimate, user-approved scope (work-log L36, L74). Its only gap is in the documentation.

## Open Questions / Risks
- **Release gate:** the carousel must ship in the same web image as the consent task (spec L242, architecture.md L682 and L1336). Process risk only; the code is in place.
- The architecture.md entry (L308) still says `sharedCookieDomain()` is "re-exported by `auth/session.ts`". That re-export is dead code. If it is removed, update the entry in the same change.

---

## 1. Plan Completion

| Group | Steps | Status | Code evidence (spot check) |
|---|---|---|---|
| 1 Backend batch read | 1.0–1.6 | ✅ | `app/search/application/search.py:1001-1035` `items_by_ids` (dedupe via `dict.fromkeys`, `SET LOCAL`, `users_acl`, `_items_select(...).where(item_id.in_)`, 57014 → `ITEMS_TIMED_OUT_MESSAGE` L105, request-order sort); `_product_results -> list[ProductResult]` L363-365; `router/items.py` (Query `min_length=1,max_length=20`, `set_personalised_cache_headers` after success, PUBLIC docstring); `router/__init__.py` includes both routers; `tests/test_recently_viewed_items.py` (8 tests incl. the parametrized 400 case and a 503 test); matrix test L808 |
| 2 Cookie store | 2.0–2.6 | ✅ | `features/home/recentlyViewedStore.ts` (UUID allowlist, dedupe/cap 20, 90-day Max-Age, `settleDuplicates` only in subscribe/refresh/write, cached snapshot, module-level `EMPTY` server snapshot, focus + visibilitychange); `test/recentlyViewedStore.test.ts` |
| 3 API + hook | 3.0–3.4 | ✅ | `api/recentlyViewed.ts` (`URLSearchParams.append`); `hooks/useRecentlyViewedItems.ts` (key `[RECENTLY_VIEWED_KEY, {ids, viewer}]`, `enabled`, no retry on 503, same-viewer `placeholderData`, `NO_ITEMS` fallback) |
| 4 Section + placement | 4.0–4.8 | ✅ | `RecentlyViewedSection.tsx` (switch on `view.kind`, `aria-labelledby`, h2, `type="button"` with `min-h-10`, strip `pt-1 pb-2 snap-x`, `-mx-4 px-4 scroll-px-4 md:…`, cells `w-37.5`/`md:w-46`, `aria-hidden` skeleton + `aria-busy`); `homeFeedViewState.ts:90-106` follows the M1 order exactly; `homeFeedClasses.ts`; `HomeFeed.tsx` inserts the section after `top`/location, `lead` removed, h2 only; `HomeView.tsx` sr-only h1 „Start” before the banner; `SearchSkeleton.tsx` exports `ItemTileSkeleton`; `AppPage.test.tsx` L795/825/3148 at level 2, L3149 exactly one h1 |
| 5 Record + logout | 5.0–5.4 | ✅ | `ItemPage.tsx` `recordId` from `view.item.id` (content, not owner, not deleted) in an effect before the switch; `AuthContext.tsx` `clearRecentlyViewed()` right after `resetAuth()`; tests in `ItemDetailPage.test.tsx`/`auth.test.tsx` |
| 6 Architecture docs | 6.0–6.2 | ✅ | `architecture.md` L308 under „## Search (`app/search/`)” |
| 7 Test review | 7.0–7.4 | ✅ | Added visibilitychange, non-UUID, placeholder-by-viewer, 503-vs-500 retry and card-href tests |
| 8 Consent gate (follow-up) | not in plan | ✅ in code | The store imports `lib/documentCookie` helpers and `RECENTLY_VIEWED_COOKIE`; `hasFunctionalConsent()` is checked on write and in `getSnapshot`; `subscribeConsent(refresh)` is in `subscribe`; `clearRecentlyViewed` works without consent; 3 new store tests (L179/194/205) |

Completion: 34/34 steps (100%). The test-suite results report 3094/3094 Vitest passes and 308/308 targeted backend passes, with mypy, ESLint and tsc at their baselines.

## 2. Standards Compliance

| Standard | Applies? | Reasoning / result |
|---|---|---|
| global/error-handling.md | ✅ | 57014 → 503 with a Polish message, other DB errors re-raised; the frontend uses `extractProblemMessage`. Followed |
| global/validation.md | ✅ | Server-side `min_length`/`max_length` and UUID typing; UUID allowlist on cookie read and write. Followed |
| global/conventions.md | ✅ | The docs entry was added. Followed |
| global/coding-style.md | ✅ | Naming is consistent. Minor: the reflowed `HomeFeed` doc comment has one overlong line (info) |
| global/commenting.md | ✅ | Comments are explanatory, with no change-log comments. Followed |
| global/minimal-implementation.md | ✅ | No test-only reset and no pruning. **Gap:** the unused `export { sharedCookieDomain }` in `auth/session.ts:3` (warning) |
| backend/api.md | ✅ | Plural `/api/public/items`; cards are built in the service with storage passed in. Followed |
| backend/security.md | ✅ | PUBLIC row, `set_personalised_cache_headers` after success, matrix test case added. Followed |
| backend/queries.md | ✅ | One batched select, constant statement count (tested), `SET LOCAL` timeout. Followed |
| backend/models.md, migrations.md, jooq.md, time.md, plugin-auth.md | ❌ | No models, migrations, filter DSL, clock reads or plugins in scope |
| frontend/components.md | ✅ | Components-only `.tsx` (class constants moved to `homeFeedClasses.ts`), `features/home`, `useSyncExternalStore` + `getServerSnapshot`, pure discriminated resolver tested with `it.each`. Followed |
| frontend/data-fetching.md | ✅ | Hook in `src/hooks` over `src/api`, prefix-constant key, app-shaped return, stable fallback, no retry on 4xx/503. Followed |
| frontend/accessibility.md | ✅ | `section aria-labelledby`, h2 order, a single sr-only h1, real button, `aria-hidden` skeleton + `aria-busy`. Followed |
| frontend/css.md, responsive.md | ✅ | Tailwind tokens, mobile-first, `md:` overrides. Followed |
| testing/backend-testing.md | ✅ | Real DB, `count_queries`, exact key sets, `leaf_category_ids` per test, 2–8 tests. Followed |
| testing/frontend-testing.md | ✅ | Explicit Vitest imports, factory `vi.mock`, `createQueryWrapper`, `renderWithRoute`. Followed |

Totals: 25 standards checked, 16 applicable, 16 followed (1 with a warning-level gap).

## 3. Documentation Completeness

- **implementation-plan.md:** all 41 checkboxes are ticked and the file is intact. *Gap (warning, fixable):* Group 8 (consent gate) is not in the plan. It appears only in the work-log (L36, L74).
- **work-log.md:** has a start entry, one entry per group with standards, tests and files, the wave resolutions, the user decision on the coordination note (L36) and a completion entry (L68). The follow-up entry is at L74. *Gap (info):* the Group 8 entry lists no step ids, and it notes the dead `session.ts` re-export as a "candidate cleanup" without resolving it.
- **spec.md alignment:** R1–R10 are implemented as specified, and all eleven „Spec audit resolution” items are reflected in the code (M1 resolver order, M2 statement-count test, M3 narrowed type, L1 `min(ids,6)`, L3 `pt-1 pb-2`, L4 duplicate handling, L5 `min-h-10`, L8 banner order, L9 mock placement). The coordination note (L238-242) is satisfied: `lib/documentCookie.ts`, `RECENTLY_VIEWED_COOKIE`, `hasFunctionalConsent` and `subscribeConsent` are used, and the release gate is documented in architecture.md L682/L1336. *Gap (warning, fixable):* the spec body was not updated after the coordination note. The TL;DR, Key Decisions L9, Reusable Components L96 and Files modified L147 still say to export `sharedCookieDomain` from `auth/session.ts`, and R2–R4 do not mention the consent gate.
- **architecture.md:** one accurate entry (L308) covering the route, limits, statement count, cache headers, cookie attributes, recording and clearing rules, and the consent gate. It references the dead re-export (info).
- **User docs:** the spec requires none. The `/cookies` page text comes from the consent task.

## Issues

| # | Source | Severity | Description | Location | Fixable | Suggestion |
|---|---|---|---|---|---|---|
| 1 | standards | warning | The `export { sharedCookieDomain }` added by step 2.2 is unused after Group 8: the store, `consentStore` and the tests all import from `lib/documentCookie` | `src/frontend/src/auth/session.ts:3` | true | Remove the re-export and drop "re-exported by `auth/session.ts`" from architecture.md L308 |
| 2 | documentation | warning | The consent-gate follow-up (Group 8) is missing from the plan | `implementation/implementation-plan.md` | true | Append a „Task Group 8: Consent gate (follow-up)” section with checked steps |
| 3 | documentation | warning | The spec body still prescribes the `session.ts` export and leaves out the consent gate in R2–R4; only the appended coordination note describes the final design | `implementation/spec.md` L9, L96, L147, R2–R4 | true | Fold the coordination note into R2–R4 and Key Decisions, or mark the superseded lines |
| 4 | documentation | info | The Group 8 work-log entry has no step ids or timestamps for the individual steps | `implementation/work-log.md` L74-78 | true | Add step ids once the plan has Group 8 |
| 5 | documentation | info | architecture.md L308 points to the dead re-export | `.maister/docs/project/architecture.md:308` | true | Fix together with issue 1 |
| 6 | standards | info | One overlong line in the reflowed `HomeFeed` doc comment | `src/frontend/src/features/home/HomeFeed.tsx` ~L72 | true | Re-wrap the comment |
