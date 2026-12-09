import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { getAdminPlans, updateAdminPlans, type AdminPlan, type AdminPlansResponse, type AdminPlansUpdateRequest } from "../api/plans";
import { extractProblemMessage } from "../api/problem";
import { MY_PLAN_KEY } from "./myPlanKey";

/** Query-key prefix of the admin plans read. */
export const ADMIN_PLANS_KEY = "admin-plans";
const ADMIN_PLANS_QUERY_KEY = [ADMIN_PLANS_KEY] as const;
const EMPTY_PLANS: AdminPlan[] = [];

interface UseAdminPlansResult {
  data: AdminPlan[];
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  /** Saves both plans; rejects with the server's message (e.g. the 409 on a stale `updated_at`). */
  update: (request: AdminPlansUpdateRequest) => Promise<AdminPlansResponse>;
}

/** The plan limits (ADMIN only) and their save. */
export function useAdminPlans(): UseAdminPlansResult {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ADMIN_PLANS_QUERY_KEY, queryFn: getAdminPlans });
  const { refetch: queryRefetch } = query;

  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  const update = useCallback(
    async (request: AdminPlansUpdateRequest) => {
      let saved: AdminPlansResponse;
      try {
        saved = await updateAdminPlans(request);
      } catch (err) {
        throw new Error(extractProblemMessage(err));
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [ADMIN_PLANS_KEY] }),
        queryClient.invalidateQueries({ queryKey: [MY_PLAN_KEY] }),
      ]);
      return saved;
    },
    [queryClient],
  );

  return {
    data: query.data?.plans ?? EMPTY_PLANS,
    loading: query.isPending,
    error: query.error ? extractProblemMessage(query.error) : null,
    refetch,
    update,
  };
}
