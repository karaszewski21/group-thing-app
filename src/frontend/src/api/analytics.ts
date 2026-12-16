import { readStoredToken } from "../auth/session";
import { api } from "./client";
import type { PageEntityType } from "../features/analytics/routeTemplate";
import { visitHeaders } from "../features/analytics/visit";

/** The `POST /api/visits` body; `referrer` and the UTM fields only on a landing. */
export interface PageViewBody {
  name: "page_view";
  visit_id: string;
  route: string;
  entity_type: PageEntityType | null;
  entity_id: string | null;
  entity_slug: string | null;
  landing: boolean;
  referrer?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
}

/** Sends one page view and forgets it: a plain `keepalive` fetch, not
 * `api.post` (whose 401 handling would end the session) and not a query —
 * the documented imperative exception, like `getGoogleNonce`. Every response
 * and error is ignored. */
export function sendPageView(body: PageViewBody): void {
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json", ...visitHeaders() };
    const token = readStoredToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    fetch("/api/visits", { method: "POST", keepalive: true, headers, body: JSON.stringify(body) }).catch(() => {});
  } catch {
    // Measurement never affects the page.
  }
}

export type AnalyticsPeriodDays = 7 | 30 | 90;

/** The KPI tiles' codes in display order; `visits` only once page views are collected. */
export type KpiCode =
  | "visits"
  | "signups"
  | "active_users_7d"
  | "items_listed"
  | "reservations_created"
  | "handovers"
  | "handover_hours_p50"
  | "reservations_cancelled";

/** `day` is a Warsaw date `YYYY-MM-DD`; `value` is null on a day without data
 * for a mean (the hand-over median). */
export interface AnalyticsSeriesPoint {
  day: string;
  value: number | null;
}

/** Counters are integers; `handover_hours_p50` values and `delta_pct` are
 * floats with one decimal; `delta_pct` is null when `previous` is 0. */
export interface AnalyticsKpi {
  code: KpiCode;
  value: number | null;
  previous: number | null;
  delta_pct: number | null;
  better: "up" | "down";
  series: AnalyticsSeriesPoint[];
}

export interface AnalyticsPeriodRange {
  days: number;
  from: string;
  to: string;
  previous_from: string;
  previous_to: string;
}

export interface ActivationSteps {
  signup: number;
  first_item: number;
  first_listing: number;
  first_reservation: number;
  first_handover: number;
}

/** A signup-week cohort; `in_progress` while 30 days from signup have not passed for all of it. */
export interface ActivationCohort {
  week_start: string;
  in_progress: boolean;
  steps: ActivationSteps;
}

/** Steps counted independently within one visit, so `signup` may exceed `auth_view`. */
export interface VisitAudience {
  guest: number;
  member: number;
}

export interface VisitFunnelSteps {
  landing: number;
  content_view: number;
  auth_view: number;
  signup: number;
}

export interface MarketDay {
  day: string;
  listed: number;
  reserved: number;
  handovers: number;
}

export interface ModeTotals {
  listed: number;
  handovers: number;
}

export interface AnalyticsMarket {
  series: MarketDay[];
  by_mode: { GIFT: ModeTotals; SWAP: ModeTotals; POINTS: ModeTotals };
}

/** `route` is a route template such as `/[slug]/product/[id]`; `source` a host,
 * a lowercased `utm_source`, `bezposrednio` or `inne`. */
export interface AnalyticsTraffic {
  top_routes: { route: string; landings: number; previous: number }[];
  top_sources: { source: string; visits: number; previous: number }[];
  campaigns: { campaign: string; visits: number }[];
}

export interface AnalyticsSearch {
  total: number;
  zero: number;
  top: { phrase: string; count: number }[];
  top_zero: { phrase: string; count: number }[];
}

/** Active people on the last day of the period. */
export interface ActiveUsers {
  dau: number;
  wau: number;
  mau: number;
  returning: number;
}

/** `GET /api/admin/analytics`. With analytics off only `enabled: false` is set
 * and every other field is null; `computed_at` (naive UTC) is null before the
 * first rollup. `funnel_visit`, `visit_audience`, `traffic`, `search` and `active` are null while
 * no day of the period has page views. */
export interface AdminAnalyticsResponse {
  enabled: boolean;
  period: AnalyticsPeriodRange | null;
  computed_at: string | null;
  backfill: { done_days: number; total_days: number } | null;
  active_basis: "actions" | "events" | null;
  kpis: AnalyticsKpi[] | null;
  active: ActiveUsers | null;
  funnel_activation: ActivationCohort[] | null;
  funnel_visit: { current: VisitFunnelSteps; previous: VisitFunnelSteps } | null;
  /** Visits whose landing page view was sent without (`guest`) or with (`member`) a login. */
  visit_audience: { current: VisitAudience; previous: VisitAudience } | null;
  market: AnalyticsMarket | null;
  traffic: AnalyticsTraffic | null;
  search: AnalyticsSearch | null;
}

/** The admin analytics for the last `period` days ending yesterday (ADMIN only). */
export function getAdminAnalytics(period: AnalyticsPeriodDays): Promise<AdminAnalyticsResponse> {
  return api.get(`/admin/analytics?period=${period}`);
}
