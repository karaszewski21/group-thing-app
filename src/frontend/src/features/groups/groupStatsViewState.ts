import type { GroupStatsLast90Days, GroupStatsResponse, GroupStatsSource, GroupStatsTerm } from "../../api/groups";

/** The table shows at most this many past meetings. */
export const MAX_STATS_TERMS = 10;

export interface GroupStatsReport {
  group: { id: string; name: string };
  /** Past meetings, newest first, at most `MAX_STATS_TERMS`. */
  terms: GroupStatsTerm[];
  last_90_days: GroupStatsLast90Days;
  /** Empty before page views were collected. */
  sources: GroupStatsSource[];
}

/** What `useGroupStats` knows. */
export interface GroupStatsData {
  data: GroupStatsResponse | null;
  denied: boolean;
  notFound: boolean;
  error: string | null;
}

export type GroupStatsView =
  | { kind: "loading" }
  | { kind: "notFound" }
  | { kind: "forbidden"; message: string }
  | { kind: "error"; message: string }
  | { kind: "disabled" }
  | { kind: "empty"; group: { id: string; name: string } | null }
  | { kind: "data"; report: GroupStatsReport };

/** Loaded numbers win over a failed refresh. */
export function resolveGroupStatsView({ data, denied, notFound, error }: GroupStatsData): GroupStatsView {
  if (data === null) {
    if (notFound) return { kind: "notFound" };
    if (denied) return { kind: "forbidden", message: error ?? "" };
    return error !== null ? { kind: "error", message: error } : { kind: "loading" };
  }
  if (!data.enabled) return { kind: "disabled" };
  const { group, computed_at, terms, last_90_days } = data;
  if (group === null || computed_at === null || terms === null || last_90_days === null) {
    return { kind: "empty", group };
  }
  return {
    kind: "data",
    report: {
      group,
      terms: terms.slice(0, MAX_STATS_TERMS),
      last_90_days,
      sources: data.sources_90d ?? [],
    },
  };
}
