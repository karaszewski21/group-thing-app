# Implementation Verification — Organizer identity display

## TL;DR
- **Verdict: ⚠️ Passed with Issues** — 0 critical, 3 warning open (W3, W6, W7; W1, W2, W4, W5 fixed 2026-12-08), 9 info. Nothing blocks release (production readiness: GO).
- Plan 53/53 steps (100 %); backend 2325/2326 tests (the 1 failure is the pre-existing stale migration-0053 test); frontend 2561/2587 (26 baseline failures in 11 untouched files); 0 regressions.
- Headline: the rule "organizujesz lub wystawiasz → organizacja; przychodzisz jako gość → osoba" holds on every scoped entry path and name spot N1–N5; the one medium gap is outside scope — new swap bell/e-mail texts still name the proposer as a person.

## Key Decisions
- Uncommitted work that predates the task (skeletons, in-place owner-page editing, `public_view.py` organizer name) was not counted against it.
- Trade-offs the user accepted (owner redirected on items/meetings/groups, guest links via redirect, chat senders as persons, old `/<party-id>/event|term` links not redirected, ≤ 60 s shared-cache lag, client-only redirect) are not reported as defects.

## Open Questions / Risks
- W3: swap notification texts (`SWAP_PROPOSED`, `SWAP_WITHDRAWN`) name the person while the proposal list shows the Organization.
- resolved: W4 — the profile JSON now returns only own dates to visitors of an Organization owner.
- resolved: W5 — the earliest active OWNER membership wins, no 500.
- Is there a CDN in front of nginx? Only then does the ≤ 60 s redirect lag after founding/renaming apply.
- G2: redirects are proven only in vitest with a mocked router — covered by the E2E phase next.

## Executive summary
All eight task groups are implemented and checked against the code. The full suites show no regressions, all four optional reviews found no critical issues, and the deployment is low risk (no migration, image-only rollback in any order, backend before web). The remaining findings are small clean-ups, one out-of-scope wording gap and two pre-existing robustness/privacy notes.

## Implementation plan verification
53/53 steps checked, every group has code evidence (`completeness-report.md`). One recorded deviation: the items redirect skeleton reads „Ładowanie…” (shared `BlockSkeleton`), not „Wczytywanie…”.

## Test suite results
| Suite | Passed | Failed | Notes |
|---|---|---|---|
| Backend (full, 25 min) | 2325 | 1 | `test_migration0053_downgradeUpgrade_roundTrip` — pre-existing stale index name |
| Frontend (full) | 2561 | 26 | baseline files only: AppPage 7, EventPage 4, SearchView 3, extension-points 2, PublicLayout 2, SceneLibraryView 2, ScenePicker 2, foundation 1, GroupFormDescription 1, ParticipantItemsPreview 1, PendingActionsHost 1 |

Quality gates (from implementation): ruff 31 (≤ 34), mypy 15 (= 15), tsc 0, eslint 40 (baseline 39; extra finding `EventShowcase.tsx:23` from an earlier commit, outside this task).

## Standards compliance
Mostly compliant: 14 applicable standards followed; 2 coding-style gaps (W1, W2).

## Documentation completeness
Complete: `architecture.md` (owner items/meetings, profile, pages routes, new "Organization-first names" bullet) and `INDEX.md` updated; work-log complete. Pre-existing doc drift: Owner items counts omit POINTS; Routes bullet omits `GET /api/public/organizations/{slug}/groups`.

## Optional review results
| Review | Status | Critical | Warning | Info | Report |
|---|---|---|---|---|---|
| Code review | clean | 0 | 0 | 7 | `code-review-report.md` |
| Pragmatic review | appropriate | 0 | 2 (medium) | 5 (low) | `pragmatic-review.md` |
| Production readiness | GO with concerns | 0 | 3 | 1 | `production-readiness-report.md` |
| Reality check | ships with follow-ups | 0 | 1 (medium) | 3 (low) | `reality-check.md` |

Visual fidelity: not produced yet (E2E phase follows).

## Issues requiring attention
| # | Sev | Source | Issue | Location | Fixable |
|---|---|---|---|---|---|
| W1 | warning | completeness, code, pragmatic | Private `owner_pages._account_profile` called from another module | `app/pages/application/organization_page.py:232` | yes — make it public |
| W2 | warning | completeness, code, pragmatic | `list_party_slugs` now returns `PartyLabel`; name stale | `app/messaging/infrastructure/organizations_acl.py:24` | yes — rename `list_party_labels` |
| W3 | warning | reality | New swap bell/e-mail texts name the proposer as a person | `app/groups/application/term_item_listings.py:1136, :1477` | yes — small, but outside the agreed five spots |
| W4 | warning | code (I-1) | Profile JSON still exposes an Organization owner's attended dates to visitors | `app/pages/application/owner_pages.py:347` | yes — `own_only` for non-`is_me` viewers when an Organization exists |
| W5 | warning | code (I-2), production | `get_own_organization` 500s on duplicate active OWNER memberships | `app/organizations/service.py:97-107` | yes — order + `limit(1)` like `get_owner_party_id` |
| W6 | warning | pragmatic (M2) | Organization-name rule spelled three ways inside `app.groups` | `term_item_listings._organization_names`, `reservation_context.py:287`, `swap_offers.party_public_refs` | yes — refactor |
| W7 | warning | production | No `limit_req` on the new PUBLIC party group routes (same as existing party routes) | `src/frontend/nginx.conf` `/api/` | platform-wide, not this task |
| I1 | info | code (I-7) | Eager dict default may `KeyError` for a profile-less lister with an Organization (unchanged behaviour) | `term_item_listings.py:822-824` | yes |
| I2 | info | code (I-5) | Personal context reads the owner profile even when the Organization name is used (also the 404 guard) | `reservation_context.py:287` | optional |
| I3 | info | code (I-4) | Items gate on any profile, meetings/groups require an account (pre-existing) | `owner_pages.py:301` | follow-up |
| I4 | info | completeness, reality | No suspended-Organization test for messaging N4, meetings, N1/N3/N5 | tests | yes |
| I5 | info | completeness | Redirect skeleton copy „Ładowanie…” vs „Wczytywanie…” | `BlockSkeleton` | yes |
| I6 | info | pragmatic (L2, L3) | Organization owner summary built 4×; redirect URLs from strings vs `routing/paths` helpers | pages, view states | optional |
| I7 | info | completeness | Pre-existing doc drift (POINTS counts, organization groups route) | `architecture.md` | yes |
| I8 | info | completeness | eslint 40 vs 39 from `EventShowcase.tsx:23` (earlier commit) | frontend | separate |
| I9 | info | reality (G4) | ~14 unrelated uncommitted frontend files in the tree — commit only this task's files | working tree | process |

## Recommendations
1. Quick, in-scope fixes: W1, W2, W5, I1 (≈ 20 lines, no behaviour change except no 500).
2. Decide W4 (privacy of attended dates in the profile JSON) and W3 (swap texts) — both small but change behaviour.
3. W6 refactor optional; I4 tests optional.
4. Run the E2E phase to confirm the redirects live (G2).

## Verification checklist
- [x] Completeness checker, test suite, code, pragmatic, production, reality — all reports on disk
- [x] 0 regressions in full suites
- [x] Overall status determined: passed with issues
- [ ] Visual fidelity — pending E2E (Phase 12)

## Fix & Re-Verification History
**Cycle 1 — 2026-12-08** (user chose W1, W2, W4, W5; light refresh instead of a full re-run)
| # | Fix | Evidence |
|---|---|---|
| W1 | `owner_pages.account_profile` made public; `organization_page.py:232` calls it | grep: no `_account_profile` left |
| W2 | messaging ACL `list_party_slugs` → `list_party_labels` (ACL, `conversations.py`, `inbox.py`) | inbox + item conversation tests pass |
| W4 | `get_party_profile`: `own_only=organization is not None and not is_me` | new `test_getPartyProfile_organizationOwnerAttendedDate_hiddenFromVisitorsShownToOwner` |
| W5 | `get_own_organization`: `order_by(created_at, id).limit(1)` | new `test_getPartyProfile_twoActiveOwnerMemberships_earliestOrganizationWins` |

Re-check: 80 passed (party profile, party groups, owner meetings, owner items, conversation inbox, item conversations, organizer page, module boundaries); ruff 31, mypy 15 (baselines). Full suites not re-run (user choice).
Open after cycle 1: W3, W6, W7 (follow-ups), I1–I9.
