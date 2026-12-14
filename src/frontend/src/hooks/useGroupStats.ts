import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { getGroupStats, type GroupStatsResponse } from "../api/groups";
import { extractProblemMessage, hasStatus } from "../api/problem";

/** Query-key prefix of a group's organizer stats. */
export const GROUP_STATS_KEY = "group-stats";

interface UseGroupStatsResult {
  data: GroupStatsResponse | null;
  denied: boolean;
  notFound: boolean;
  /** The server's message, also for a 403 (the page shows it). */
  error: string | null;
  loading: boolean;
  refetch: () => Promise<void>;
}

/** A group's stats for its organizer; a 403/404 is reported as `denied`/`notFound`. */
export function useGroupStats(groupId: string): UseGroupStatsResult {
  const query = useQuery({
    queryKey: [GROUP_STATS_KEY, groupId],
    queryFn: () => getGroupStats(groupId),
  });
  const { refetch: queryRefetch } = query;
  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  return {
    data: query.data ?? null,
    denied: hasStatus(query.error, 403),
    notFound: hasStatus(query.error, 404),
    error: query.error ? extractProblemMessage(query.error) : null,
    loading: query.isPending,
    refetch,
  };
}
