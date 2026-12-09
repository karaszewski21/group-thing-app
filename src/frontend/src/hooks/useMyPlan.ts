import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { getMyPlan, type MyPlanResponse } from "../api/plans";
import { extractProblemMessage } from "../api/problem";
import { useAuth } from "../auth/AuthContext";
import { MY_PLAN_KEY } from "./myPlanKey";

interface UseMyPlanResult {
  data: MyPlanResponse | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/** The logged-in caller's plan: its limits, current usage and the upgrade
 * offer. The token is part of the key, so another account's plan never
 * shows, even briefly; nothing is read while logged out. */
export function useMyPlan(): UseMyPlanResult {
  const { token } = useAuth();
  const query = useQuery({
    queryKey: [MY_PLAN_KEY, token],
    queryFn: getMyPlan,
    enabled: token !== null,
  });
  const { refetch: refetchQuery } = query;
  const refetch = useCallback(async () => {
    await refetchQuery();
  }, [refetchQuery]);

  return {
    data: query.data ?? null,
    loading: token !== null && query.isPending,
    error: query.error ? extractProblemMessage(query.error) : null,
    refetch,
  };
}
