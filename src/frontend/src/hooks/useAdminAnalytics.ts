import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { getAdminAnalytics, type AdminAnalyticsResponse, type AnalyticsPeriodDays } from "../api/analytics";
import { extractProblemMessage } from "../api/problem";
import { useAuth } from "../auth/AuthContext";

/** Query-key prefix of the admin analytics report. */
export const ADMIN_ANALYTICS_KEY = "admin-analytics";

interface UseAdminAnalyticsResult {
  data: AdminAnalyticsResponse | null;
  loading: boolean;
  /** `data` is the previous period's while the chosen one loads. */
  stale: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/** The admin analytics for the last `period` days (ADMIN only); switching the
 * period keeps the previous numbers on screen until the new ones arrive. */
export function useAdminAnalytics(period: AnalyticsPeriodDays): UseAdminAnalyticsResult {
  const { permissions } = useAuth();
  const query = useQuery({
    queryKey: [ADMIN_ANALYTICS_KEY, period],
    queryFn: () => getAdminAnalytics(period),
    placeholderData: (previous) => previous,
    enabled: permissions.includes("ADMIN"),
  });
  const { refetch: queryRefetch } = query;
  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  return {
    data: query.data ?? null,
    loading: query.isPending,
    stale: query.isPlaceholderData,
    error: query.error ? extractProblemMessage(query.error) : null,
    refetch,
  };
}
