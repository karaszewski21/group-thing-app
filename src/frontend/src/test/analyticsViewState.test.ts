import { describe, expect, it } from "vitest";
import type { AdminAnalyticsResponse } from "../api/analytics";
import {
  resolveAnalyticsView,
  type AnalyticsData,
  type AnalyticsReport,
  type AnalyticsView,
} from "../features/admin/analyticsViewState";

const DISABLED: AdminAnalyticsResponse = {
  enabled: false,
  period: null,
  computed_at: null,
  backfill: null,
  active_basis: null,
  kpis: null,
  active: null,
  funnel_activation: null,
  funnel_visit: null,
  visit_audience: null,
  market: null,
  traffic: null,
  search: null,
};

const PERIOD = { days: 30, from: "2026-11-13", to: "2026-12-12", previous_from: "2026-10-14", previous_to: "2026-11-12" };
const MARKET = {
  series: [],
  by_mode: { GIFT: { listed: 0, handovers: 0 }, SWAP: { listed: 0, handovers: 0 }, POINTS: { listed: 0, handovers: 0 } },
};

const NOT_COMPUTED: AdminAnalyticsResponse = { ...DISABLED, enabled: true, period: PERIOD };

const REPORT: AnalyticsReport = {
  period: PERIOD,
  computed_at: "2026-12-13T01:15:00",
  active_basis: "actions",
  kpis: [],
  active: null,
  funnel_activation: [],
  funnel_visit: null,
  visit_audience: null,
  market: MARKET,
  traffic: null,
  search: null,
};

const COMPLETE: AdminAnalyticsResponse = { ...REPORT, enabled: true, backfill: { done_days: 412, total_days: 412 } };

const BACKFILLING: AdminAnalyticsResponse = { ...COMPLETE, backfill: { done_days: 120, total_days: 412 } };

function input(overrides: Partial<AnalyticsData>): AnalyticsData {
  return { data: null, loading: false, stale: false, error: null, ...overrides };
}

describe("resolveAnalyticsView", () => {
  it.each<[string, AnalyticsData, AnalyticsView]>([
    ["first load", input({ loading: true }), { kind: "loading" }],
    ["query not started (not an admin yet)", input({}), { kind: "loading" }],
    ["first load failed", input({ error: "Brak dostępu" }), { kind: "error", message: "Brak dostępu" }],
    ["analytics off", input({ data: DISABLED }), { kind: "disabled" }],
    ["analytics off with a failed refresh", input({ data: DISABLED, error: "Błąd" }), { kind: "disabled" }],
    ["no rollup yet", input({ data: NOT_COMPUTED }), { kind: "empty" }],
    [
      "complete history",
      input({ data: COMPLETE }),
      { kind: "data", report: REPORT, backfill: null, refreshing: false },
    ],
    [
      "history still being counted",
      input({ data: BACKFILLING }),
      {
        kind: "data",
        report: REPORT,
        backfill: { done_days: 120, total_days: 412 },
        refreshing: false,
      },
    ],
    [
      "previous period shown while the next one loads",
      input({ data: COMPLETE, stale: true }),
      { kind: "data", report: REPORT, backfill: null, refreshing: true },
    ],
    [
      "a failed refresh keeps the loaded numbers",
      input({ data: COMPLETE, error: "Błąd sieci" }),
      { kind: "data", report: REPORT, backfill: null, refreshing: false },
    ],
  ])("%s", (_name, given, expected) => {
    expect(resolveAnalyticsView(given)).toEqual(expected);
  });
});
