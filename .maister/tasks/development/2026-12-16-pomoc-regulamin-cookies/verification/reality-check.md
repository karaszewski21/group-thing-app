# Reality Check: Pomoc, Regulamin, Polityka cookies i okno zgody

**Date**: 2026-12-16
**Status**: ⚠️ Issues Found. The feature works end to end. It is not releasable on its own: the release gates (placeholders, lawyer review, paired carousel release) are still open.

## TL;DR
- **The feature really works.** I checked it on the running dev app (`next dev` on :5173 against the local backend) and did not rely on the unit tests alone. The box is in the first server HTML for an undecided visitor and missing once a choice is made, so it does not flash. "Odrzuć" writes `gooo_consent=1.0.0.<UTC date>` (365 days, `SameSite=Lax`). After that, maps on term and item pages show the placeholder and no `google.com/maps/embed` request goes out. Opening an item writes no `recently_viewed`. With "Funkcjonalne" turned on, opening an item writes it. Withdrawing the category on `/cookies` deletes it at once. "Pokaż mapę" loads one map and leaves the consent unchanged. "Zawsze pokazuj mapy" saves `1.1.0`.
- A guest gets `/account` (200) with "Konto", the guest card and Informacje. Its four links go to `/pomoc`, `/regulamin`, `/privacy` and `/cookies`, and the meta follows the choice ("Tylko niezbędne" → "Tylko ostatnio oglądane"). `/account/x` still answers 307 to the login page. `/pomoc`, `/regulamin` and `/cookies` render on the server with the right `h1`. No page has a `<footer>` and no app page requests Google Fonts: the font files come from `/_next/static/media/*.woff2`.
- Tests: the 23 targeted vitest files (389 tests) pass, `tsc --noEmit` is clean, and the backend slug tests pass (38).
- **Not verified live**: sharing the choice across Organization subdomains. The local dev setup has `APP_PUBLIC_BASE_URL` unset, so subdomains are off and the cookie is correctly host-only. That part is covered only by unit tests. `next build` was not run either.
- Verdict: **⚠️ functionally complete, not ready for production until the gates are closed.** I found no code defect that breaks the stated purpose. One edge case (W1 in the code review, a stale domain copy after a subdomain rollback) is worth a small fix.

## Key Decisions
- Most evidence comes from the live app, driven by Playwright in **separate browser contexts**, so it did not interfere with the parallel E2E run, plus `curl` against the SSR output. The unit tests were re-run as a second check.
- I treated "works for its purpose" as: consent is asked once, stored, honoured by maps and the carousel, can be changed from Konto and from `/cookies`, and a withdrawal takes effect at once. All of that was observed.
- I did not count the legal placeholders as a code gap. They are a documented release gate (R23). They do block production, though.

## Open Questions
- Will this task and the carousel task be pushed to `main` as one change? Production readiness reports that every push to `main` deploys automatically, so committing either task alone would break the release gate.
- Who fills the placeholders and runs the lawyer review, and when? Until that is done, `/regulamin` and `/cookies` say things like `[E-MAIL]` and `[DATA …]`.
- Should the cross-subdomain behaviour be smoke-tested on an `lvh.me` setup (`APP_PUBLIC_BASE_URL=http://lvh.me:5173`) before release? It is the one consent path not seen working live.

## Risks
- **Release coupling**: `/cookies` names `recently_viewed`, so the pages are only true when they ship with the carousel. The carousel code is in the same working tree and already uses the consent API, and I watched the two work together live. The risk is in the process, not the code.
- **Auto-deploy on push** combined with the placeholders could publish draft legal text.
- **`next build` is unproven**: the dev server downloads and serves the `next/font` files, which is good evidence the font config is valid, but the production image build needs outbound HTTPS to Google Fonts.
- **Edge case W1** (the code review's first warning): with subdomains switched off after being on, a leftover `Domain=` copy of `gooo_consent` can shadow a new choice, because `readConsent` takes the first entry. Unlikely, but when it happens a withdrawal is silently ignored.

---

## 1. Reports reviewed
| Report | Verdict | Relevant to reality |
|---|---|---|
| `spec-audit.md` | pass with concerns | Its high finding (`recently_viewed` conflict) was resolved by the Funkcjonalne category (R24), and I confirmed that live |
| `completeness-report.md` | passed_with_issues | 62/62 steps checked; stale CHANGELOG footer line; dead re-export in `auth/session.ts` |
| `code-review-report.md` | ⚠️ 0 critical / 2 warnings | W1 duplicate-cookie shadowing; unguarded `decodeURIComponent` in `readConsent` |
| `pragmatic-review.md` | ✅ appropriate | no over-engineering |
| `production-readiness-report.md` | NO-GO now, GO after gates | gates + auto-deploy; placeholder grep in runbook step 3 cannot pass as written |
| `implementation-plan.md` | 71 checked, 0 open | — |

## 2. Claims vs reality
| Claim | Reality | Evidence |
|---|---|---|
| Box shows on the first visit, with no flash (R7, R9) | ✅ | `curl /pomoc` without a cookie: the box is in the SSR HTML. With `1.0.0.2026-12-16`: it is not |
| Cookie validity rules (R5) | ✅ | SSR shows the box for `1.0.0` (3 parts), `2.0.0.…` (wrong version) and the day after tomorrow (`…-12-18`). It hides it for tomorrow (`…-12-17`) and an old date (`2020-01-01`) |
| Write on user action only, `Path=/`, Lax, 365 days (R6) | ✅ | Before the click there was no `gooo_consent`. After "Odrzuć": `gooo_consent=1.0.0.2026-12-16`, `sameSite=Lax`, about 365 days |
| Box hidden after the choice, also after reload | ✅ | `boxAfterReject=0`, `boxAfterReload=0` |
| Map placeholder without consent (R11) | ✅ | Term and item pages: "Mapa Google jest ukryta", 0 embed iframes and no embed request before the click |
| "Pokaż mapę" loads one map and does not change the consent | ✅ | 1 iframe, cookie still `1.0.0` |
| "Zawsze pokazuj mapy" keeps the functional choice | ✅ | It saved `1.1.0` while functional was off |
| `recently_viewed` only with functional consent (R24) | ✅ | Rejected: no cookie after opening an item. Functional on: the cookie holds the item id |
| A withdrawal deletes `recently_viewed` at once (R8) | ✅ | Withdrawing in the sheet opened from `/cookies` removed the cookie and the consent became `1.0.0` |
| Guest `/account` with Informacje (R13, R14) | ✅ | `h1` "Konto", the 4 links listed above, meta "Tylko niezbędne" → "Tylko ostatnio oglądane", switches `true/aria-disabled`, `false`, `false` |
| Sub-paths stay protected | ✅ | `/account/x` → 307 `/login?returnTo=%2Faccount%2Fx` |
| `/cookies` card shows the live state | ✅ | "Mapy Google: wyłączone. Ostatnio oglądane rzeczy: włączone." |
| Pages exist (R1–R3) | ✅ | 200 with `h1` Pomoc / Regulamin / Polityka cookies |
| Footer removed (R17) | ✅ | No `<footer>` on 7 pages |
| Self-hosted fonts (R21) | ✅ in dev | `next/font` classes on `<html>`, `@font-face` from `../media/*.woff2`, 0 `fonts.googleapis`/`gstatic` references in the app HTML. The only Google font requests came from inside the consented map iframe |
| Reserved slugs (R22) | ✅ | backend `tests/test_organizations.py -k "reserved or slug"`: 38 passed; frontend `reservedSlugs`/`subdomains` tests pass |
| Shared across subdomains (R6, R8) | ⚠️ not observed | locally subdomains are off (`APP_PUBLIC_BASE_URL` unset), so the cookie was host-only, which is correct for that config. Covered by unit tests only |
| Inventory complete (R23 rule) | ✅ | Every `localStorage`/`sessionStorage` key in `src` (`auth_token`, `pendingActionSnooze:…`, `hint_…_dismissed:…`, `home.radius`, `home.location.declined`, `search.lastLocality`, `search-scroll`, `pendingJoinCode:…`) and every cookie (`auth_token`, `aj_google_nonce`, `gooo_consent`, `recently_viewed`) is listed on `/cookies`. `lib/documentCookie.ts` is the only `document.cookie` writer |

## 3. Critical gaps
None in the code.

## 4. Quality gaps
| Sev | Gap | Evidence | Impact |
|---|---|---|---|
| Medium | Stale domain copy can shadow a new choice once subdomains are turned off (code review W1) | `consentStore.ts` `saveConsent` expires the host-only copy only when `sharedCookieDomain()` is set; `readConsent` takes the first entry | A withdrawal could be ignored after a subdomain rollback. Rare |
| Low | `readConsent` calls `decodeURIComponent` without a guard (code review W2) | `consentStore.ts:31` | A malformed `%` value would throw during render. Only possible with a hand-crafted cookie |
| Low | CHANGELOG still mentions the footer link "Prywatność" | `CHANGELOG.md:38` | Docs only |
| Low | Runbook step 3 placeholder grep cannot pass as written (production readiness) | see that report | The operator may skip or misread the gate |

## 5. Integration
- **Carousel**: `recentlyViewedStore.ts` reads `RECENTLY_VIEWED_COOKIE`, writes through `lib/documentCookie.ts`, records only when `hasFunctionalConsent()` is true and re-reads on `subscribeConsent`. `ItemPage` records views and logout clears the list. I watched this work live (section 2).
- **Session**: `auth/session.ts` now writes through `documentCookie.ts`, and the session tests pass. Logout does not touch `gooo_consent`, as intended.
- **PendingActionsHost**: the box registers as an open sheet, an accepted design trade-off (spec audit L7).
- **Admin and OAuth2 consent page**: no box, which is out of scope by design.

## 6. Functional completeness
About 95%. Every user-visible requirement I could exercise locally works. What is left is the cross-subdomain sharing (not observable locally), the production build and the release gates.

## 7. Pragmatic action plan
| # | Task | Success criteria | Priority | Effort |
|---|---|---|---|---|
| 1 | Fill every placeholder and get the lawyer review (runbook steps 3–4) | No `[` placeholder left in `HelpView`, `TermsOfServiceView` or `CookiePolicyView` | Critical (release) | owner + lawyer |
| 2 | Ship with the carousel in one push, or hold both until ready (runbook step 1) | One deploy contains both tasks | Critical (release) | process |
| 3 | In `saveConsent`, also expire the parsed-apex domain copy when subdomains are off (as `expireDocumentCookie` already does), and guard `decodeURIComponent` | A test with a leftover domain copy shows the new choice winning | Medium | 30 min |
| 4 | Smoke-test on `lvh.me` with `APP_PUBLIC_BASE_URL` set: decide on the apex, open an Organization subdomain, and check that the box is gone and the `Domain=lvh.me` cookie is shared | No box on the subdomain | Medium | 20 min |
| 5 | Run `next build` with network access once before the VPS build | Build succeeds; fonts are in `.next/static/media` | Medium | 10 min |
| 6 | Fix the stale CHANGELOG line and the runbook placeholder grep | Docs accurate | Low | 10 min |

## 8. Completion verdict
**⚠️ Gaps.** The implementation actually does what the user asked: the OLX-style box, persistent consent in `gooo_consent`, maps behind consent, `recently_viewed` behind functional consent and deleted on withdrawal, a guest Konto with Informacje, the three legal pages, no footer, self-hosted fonts and reserved slugs. All of it was observed working in the running app. It should not go to production until actions 1–2 are done. Actions 3–5 are worth doing before release.
