import type {
  ActivationCohort,
  AdminAnalyticsResponse,
  AnalyticsKpi,
  AnalyticsMarket,
  AnalyticsPeriodRange,
} from "../../api/analytics";

/** A computed report: the always-present parts are non-null; the page-view
 * parts (`funnel_visit`, `visit_audience`, `traffic`, `search`, `active`) stay nullable. */
export interface AnalyticsReport
  extends Omit<AdminAnalyticsResponse, "enabled" | "backfill" | "period" | "computed_at" | "kpis" | "funnel_activation" | "market"> {
  period: AnalyticsPeriodRange;
  computed_at: string;
  kpis: AnalyticsKpi[];
  funnel_activation: ActivationCohort[];
  market: AnalyticsMarket;
}

/** What the page knows: the response (the previous period's while `stale`),
 * whether the first load is pending, and the last error. */
export interface AnalyticsData {
  data: AdminAnalyticsResponse | null;
  loading: boolean;
  stale: boolean;
  error: string | null;
}

export type AnalyticsView =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "disabled" }
  | { kind: "empty" }
  | {
      kind: "data";
      report: AnalyticsReport;
      /** Set while older days are still being counted. */
      backfill: { done_days: number; total_days: number } | null;
      /** The shown numbers are the previous period's while the chosen one loads. */
      refreshing: boolean;
    };

/** Loaded numbers win over a failed or pending refresh. */
export function resolveAnalyticsView({ data, stale, error }: AnalyticsData): AnalyticsView {
  if (data === null) return error !== null ? { kind: "error", message: error } : { kind: "loading" };
  if (!data.enabled) return { kind: "disabled" };
  const { backfill, period, computed_at, kpis, funnel_activation, market } = data;
  if (period === null || computed_at === null || kpis === null || funnel_activation === null || market === null) {
    return { kind: "empty" };
  }
  return {
    kind: "data",
    report: {
      period,
      computed_at,
      active_basis: data.active_basis,
      kpis,
      active: data.active,
      funnel_activation,
      funnel_visit: data.funnel_visit,
      visit_audience: data.visit_audience,
      market,
      traffic: data.traffic,
      search: data.search,
    },
    backfill: backfill !== null && backfill.done_days < backfill.total_days ? backfill : null,
    refreshing: stale,
  };
}
