# Reality Check (re-verification after fixes): Analityka zachowań użytkowników

## TL;DR
**Status: ⚠️ Issues Found. The code is ready to merge. Production enablement is still gated.**

| Gap | Status | Notes |
|---|---|---|
| G1 `/privacy` placeholders | Residual (planned gate) | 7 placeholders remain, across 6 kinds |
| G2 real-browser check | Residual | Phase 12 is next |
| G3 active-users delta across bases | **Resolved** (backend and frontend) | A narrower ramp effect remains (N1, Low) |
| G4 sources top 5 + „inne” | **Resolved** | The sum is kept and a test pins it |
| G5 group-stats 503 test | **Resolved** | The Organization 503 test also exists |
| G6 `did_work` | **Resolved** | Removed |

The purge-with-flag-off change is consistent with `/privacy` ("Pojedyncze zapisy usuwamy po 60 dniach") and with `architecture.md`. Before this change, switching the flag off would have stopped the purge, so the privacy promise now holds after a switch-off. The implementation spec and the feature-spec acceptance text still describe the old behaviour, where the job is not scheduled (N2, doc drift, Low).

New gaps: N1–N3, all Low. Nothing new blocks merge.

## Evidence base
- Full suites were not re-run (`skip_test_execution: true`). `verification/test-suite-results.md` reports:
  - backend 2600/2601 (the only failure is the known stale 0053 migration test);
  - vitest 2974/2974;
  - matcher 125/125;
  - tsc 0 errors;
  - mypy, ruff and eslint at or below baseline, with no findings in analytics files.
- I re-ran the targeted backend files myself: `test_admin_analytics.py`, `test_group_stats.py`, `test_analytics_rollup.py` and `test_analytics_end_to_end.py`. Result: **33 passed** in 145 s.

## Previous gaps

### G1: `/privacy` placeholders. Residual (deploy gate, by design)
`features/privacy/PrivacyView.tsx` still contains these placeholders:
- `[NAZWA ADMINISTRATORA]` and `[ADRES]` (line 21);
- `[E-MAIL]` (lines 22 and 100);
- `[OKRES]` (line 36);
- `[DOSTAWCA HOSTINGU]` (line 91);
- `[DATA OSTATNIEJ ZMIANY]` (line 112).

The runbook step 2 in `architecture.md:1283` keeps the gate: "never set `ANALYTICS_ENABLED=true` while the page still shows a placeholder". It now also notes how to verify `[OKRES]` (daemon.json, logrotate). The owner must fill these in. This is not a code gap.

### G2: real-browser verification. Residual
No browser evidence exists yet, and there is still no `visual-fidelity.md`. It moves to Phase 12, which should cover:
- one `page_view` per path change;
- `landing=true` only on a foreign or empty referrer;
- after login, the signup is credited to the pre-reload visit;
- the `keepalive` beacon goes through the `next dev` rewrite and through nginx;
- the footer is not covered by BottomNav on a phone viewport.

### G3: active-users delta across bases. Resolved
- **Backend.** `reads.py::_kpi` (lines 388–395) sets `delta_pct=None` for `active_users_7d` when `rows.basis[span.end] != rows.basis[span.previous_end]`.
  - Test: `test_admin_analytics.py:276–293` compares an events current period with an actions previous one and gets `active_users_7d.delta_pct is None`. `signups` still gets its delta (100.0). This test passed in my run.
- **Frontend.** `features/analytics/metrics.ts`:
  - `deltaArrow(null)` returns „—”;
  - `deltaSpeech(null)` returns „brak porównania” (screen readers);
  - `deltaTone(null)` returns `neutral`.
  - `AnalyticsPage.tsx::KpiTile` (lines 101–119) renders all three, so a null delta shows „— vs poprzednie N dni” in neutral colour.
- **Residual.** The UI test fixtures never pass a null KPI delta, so the „—” path in a tile is untested (see N3). The second-order ramp effect is N1.

### G4: sources top 5 + „inne”. Resolved
- `reads.py::_group_sources` (lines 633–651): once there are more than 6 entries after folding, it keeps the 5 largest named sources and sums the rest, plus the existing „inne”, into „inne”. The total is preserved.
- The Organization traffic read uses the same function (line 697).
- Test: `test_groupStats_moreThanSixSources_topFiveNamedRestInOther` asserts 5 named sources plus `inne` = 5+4+3+1, and that the sum equals the input.
- Cosmetic note: entries are ordered by size, so „inne” can come first (it does in that test). This matches the spec's "largest first" list, but the mockup's example shows „inne” last. Not a gap unless the owner wants „inne” pinned last.

### G5: group-stats 503 test. Resolved
- `test_group_stats.py:373` `test_groupStats_cancelledStatement_returns503` injects `57014` and expects 503.
- The Organization read also has `test_organizationStats_statementTimeout_returns503` (`test_organization_stats.py:587`).
- Both passed or are in the green suite.

### G6: `RollupResult.did_work`. Resolved
`grep did_work` finds nothing in `src/backend`. `RollupResult` now has only `days`, `cohorts` and `purged`.

## Purge with the flag off: does the end-to-end path match `/privacy` and the spec?
**What the code does:**
- `main.py:383–388` always schedules `_run_analytics_rollup`.
- The job calls `run_rollup(..., roll_up=settings.analytics_enabled)`.
- In `rollup.py::run_rollup`, the roll-up runs only when `roll_up` is true. A roll-up failure is rolled back, the purge then **always** runs, and the failure is re-raised afterwards.
- `_purge` deletes `analytics_events` older than 60 Warsaw days, in batches of at most 20 × 5,000, under the advisory lock with `SKIP LOCKED`. `analytics_daily` is never touched.
- With the flag off: the beacon writes nothing, the server events write nothing, and the reads return `enabled:false` / `traffic:null`.

**Tests:**
- `test_analyticsOff_beaconJobAndAllThreeReads_noRowPurgeOnlyJobDisabledShapes` runs the real lifespan and covers the whole flag-off path:
  - the job is registered;
  - an event 61 days old is purged and the beacon's event is not written, so 0 events remain;
  - `analytics_daily` has 0 rows;
  - all three reads return disabled shapes.
- `test_runRollup_rollUpOff_purgesOnlyWritingNoRows` checks that with `roll_up=False` the result is `(0, 0, 1)`.
- `test_runRollup_dayFails_purgesThenReraises` checks that the purge runs before a roll-up failure is re-raised.

**Against `/privacy`:** it matches.
- "Pojedyncze zapisy usuwamy po 60 dniach; zostają tylko zbiorcze liczby" and "Wyszukiwane frazy przechowujemy do 60 dni" now hold even after the switch is turned off. Before this change they did not, because a switched-off job never purged.
- Fix 6 drops non-storable phrases at write time. That is stricter than the page's "pomijamy" (said of the statistics), so it does not contradict it.

**Against the spec and docs:**
- `architecture.md:655`, `:659`, `:1280` and runbook step 10 (`:1291`) all describe the new behaviour: the job is always scheduled and purges only while the flag is off.
- `feature-spec.md:32` says "nic nie jest zbierane ani przeliczane". That is still true, because the purge is neither collection nor recomputation.
- These texts are now stale (N2):
  - `implementation/spec.md` R3 (line 59): "registered only when `ANALYTICS_ENABLED`";
  - `implementation/spec.md` acceptance item 7 (line 547): "the job is not scheduled";
  - `feature-spec.md:653`: "zadanie nic nie robi".

  The code is right and these texts are wrong. Update or annotate them so the next reviewer does not flag the change as a regression.

## New gaps

| # | Severity | Gap | Evidence | Impact |
|---|---|---|---|---|
| N1 | Low | After enablement, the events-basis `active_users_7d` ramps up. The G3 guard compares the basis only at `end` and `previous_end`. | `rollup.py::_active_users` counts the 7-day window from page views and logins only, but for the first 6 days after tracking starts that window reaches back over days with no events. With a 7-day period, when `previous_end` is one of those first events days, both sides have basis `events` but the previous value is under-counted. | For about 6 days per period length after enablement, „Aktywni (7 dni)” can show a spurious ▲. The sparkline also mixes the two bases. This is a one-off transition artefact. Accept it and document it, or extend the guard to also null the delta when `previous_end < first_events_day + 6`. |
| N2 | Low (doc drift) | The spec texts still say the job is not scheduled when the flag is off. | `implementation/spec.md:59`, `:547`; `feature-spec.md:653` | A future reviewer or test author may "restore" the old behaviour and so break the 60-day promise after a switch-off. |
| N3 | Low | No UI test renders a null KPI delta. | `test/AnalyticsPage.test.tsx` fixtures (lines 37–43, 76) all use numeric deltas; no test asserts „—” or „brak porównania”. | The G3 frontend path is correct on reading but unpinned. One fixture with `kpi("active_users_7d", …, null)` asserting „—” and the sr-only „brak porównania” would close it. |

Not counted as gaps:
- „inne” ordered by size (see G4).
- If both the roll-up and the purge fail in one run, only the purge error is logged. The next run repeats both, so nothing is lost.

## Functional completeness
About **97%** of the scope (R1–R19) is implemented and tested. What remains:
- the owner's legal text (G1);
- the browser and production-nginx smoke checks (G2, runbook step 8);
- the Low items N1–N3.

## Pragmatic action plan

| # | Task | Success criterion | Priority | Effort |
|---|---|---|---|---|
| 1 | Owner fills in the `/privacy` placeholders, including `[OKRES]` matched to the real VPS log retention | No `[A-Z…]` placeholder left in `PrivacyView.tsx` | High (gate for the flag) | owner, ~1 h |
| 2 | Phase 12 browser smoke test in dev, with the flag on locally | One `page_view` per navigation; `landing` correct; signup credited to the pre-reload visit; no console errors; footer visible on a phone viewport | Medium | 1 h |
| 3 | Update `implementation/spec.md` R3 and acceptance item 7, and `feature-spec.md:653`, to "always scheduled; with the flag off, purge only" | The texts match `architecture.md:659` | Low | 10 min |
| 4 | Add an AnalyticsPage test with a null `active_users_7d` delta | It asserts „—” and „brak porównania” | Low | 15 min |
| 5 | Decide on the N1 ramp: accept and note it in the runbook, or null the delta while `previous_end` is within 6 days of the first events day | Decision recorded; if implemented, a backend test covers it | Low | 0–1 h |
| 6 | Production runbook steps 4–8 (host vhost copy, flag on, count-only log greps) | `/api/visits` absent from the host and stack logs; a burst gets 429 | High at rollout | 30 min |

## Completion verdict
**⚠️ Gaps, none blocking merge.**
- G3–G6 are resolved with code and tests, and I re-ran the targeted tests: 33/33 passed.
- The flag-off purge is a real improvement that makes `/privacy` true after a switch-off, and the end-to-end test through the real lifespan covers it.
- What remains:
  - the owner's privacy text (G1, the gate for `ANALYTICS_ENABLED=true`);
  - the Phase 12 browser check (G2);
  - three Low items: N1 the ramp artefact, N2 spec text drift, N3 a missing UI test.
