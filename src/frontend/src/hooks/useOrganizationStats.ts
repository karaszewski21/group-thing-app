import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import {
  getAdminOrganizationStats,
  getMyOrganizationStats,
  type OrganizationOwnerStats,
} from "../api/organizations";
import { extractProblemMessage } from "../api/problem";
import { useAuth } from "../auth/AuthContext";

export const ORGANIZATION_STATS_KEY = "organization-stats";

interface UseOrganizationStatsResult {
  data: OrganizationOwnerStats | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

function useStatsQuery(
  queryKey: readonly unknown[],
  queryFn: () => Promise<OrganizationOwnerStats>,
  enabled: boolean,
): UseOrganizationStatsResult {
  const query = useQuery({ queryKey, queryFn, enabled });
  const { refetch: refetchQuery } = query;
  const refetch = useCallback(async () => {
    await refetchQuery();
  }, [refetchQuery]);

  return {
    data: query.data ?? null,
    loading: enabled && query.isPending,
    error: query.error ? extractProblemMessage(query.error) : null,
    refetch,
  };
}

/** The owner's own Organization's stats. The token is part of the key, so
 * another account's numbers never show, even briefly. */
export function useMyOrganizationStats(enabled: boolean): UseOrganizationStatsResult {
  const { token } = useAuth();
  return useStatsQuery(
    [ORGANIZATION_STATS_KEY, "mine", token],
    getMyOrganizationStats,
    enabled && token !== null,
  );
}

/** One Organization's stats for an ADMIN viewer of its page. */
export function useAdminOrganizationStats(slug: string, enabled: boolean): UseOrganizationStatsResult {
  const { token } = useAuth();
  const read = useCallback(() => getAdminOrganizationStats(slug), [slug]);
  return useStatsQuery([ORGANIZATION_STATS_KEY, "admin", slug, token], read, enabled && token !== null);
}
