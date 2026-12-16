import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { getAdminAccounts, type AdminAccountResponse } from "../api/adminAccounts";
import type { Page } from "../api/pagination";
import { extractProblemMessage } from "../api/problem";

const ADMIN_ACCOUNTS_KEY = "admin-accounts";
const NO_PAGE: Page<AdminAccountResponse> = { items: [], total: 0, page: 1, size: 0 };

interface UseAdminAccountsResult {
  data: Page<AdminAccountResponse>;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/** One page of registered accounts, newest first, matching `q`; the previous
 * page stays shown while the next one loads. */
export function useAdminAccounts(q: string, page: number): UseAdminAccountsResult {
  const query = useQuery({
    queryKey: [ADMIN_ACCOUNTS_KEY, q, page],
    queryFn: () => getAdminAccounts(q, page),
    placeholderData: keepPreviousData,
  });
  const { refetch: queryRefetch } = query;

  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  return {
    data: query.data ?? NO_PAGE,
    loading: query.isPending,
    error: query.error ? extractProblemMessage(query.error) : null,
    refetch,
  };
}
